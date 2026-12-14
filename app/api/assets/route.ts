/**
 * GET  /api/assets   — รายการไฟล์ในคลัง (ค้น/ฟิลเตอร์ชนิด/อัลบั้ม/แท็ก/สถานะ)
 * POST /api/assets   — อัปโหลดไฟล์เข้าคลัง (multipart) + กันไฟล์ซ้ำด้วย checksum
 *
 * ใช้ของกลาง: guardApi (สิทธิ์) · supabaseAdmin · r2PutObject · writeAudit
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { r2PutObject, r2HeadSize, isR2Configured } from "@/lib/r2";
import { printPreviewProblem } from "@/lib/print-file-policy";
import { sanitizeSvg } from "@/lib/svg-recolor";
import { detectAssetType, extOf, sha256Hex, ASSET_MAX_BYTES } from "@/lib/assets";
import {
  type AssetRow, buildRow, sanitizeToken, loadTags, loadUsageCounts, attachTags, rowOf, actorId,
  normalizeSizes, normalizeCodes, normalizePrintItems,
} from "./shared";

/** parse JSON อย่างปลอดภัย (form ส่ง sizes/parent_sku_codes มาเป็น JSON string) */
function safeJson(s: string): unknown { try { return JSON.parse(s); } catch { return null; } }

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type AssetListResponse = { data: AssetRow[]; total: number; error: string | null };

// ---- GET ----
export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const search       = (sp.get("search") ?? "").trim();
  const type         = sp.get("type");
  const collectionId = sp.get("collection_id");
  // หลายอัลบั้มพร้อมกัน (อัลบั้มแม่ + อัลบั้มย่อยทั้งต้น · ตัวเลือกรูปติ๊ก "รวมอัลบั้มย่อย") — คั่นด้วย ,
  const collectionIdList = (sp.get("collection_ids") ?? "").split(",").map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300);
  const tag          = sp.get("tag");
  // หลายแท็ก (คั่นด้วย ,) + tag_mode = any (มีแท็กใดก็ได้ · ค่าเริ่ม) | all (ต้องมีทุกแท็ก) — แถบแท็กเลือกได้หลายอัน
  const tagList      = (sp.get("tags") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 10);
  const tagModeAll   = sp.get("tag_mode") === "all";
  const status       = sp.get("status") ?? "active";
  const source       = sp.get("source") ?? "upload";   // upload | odoo_product | artwork | all
  const artworkType  = sp.get("artwork_type");
  const printType    = sp.get("print_type");   // กรองตามประเภทงานพิมพ์ (source=print)
  const limit  = Math.min(Number(sp.get("limit") ?? 60) || 60, 200);
  const offset = Number(sp.get("offset") ?? 0) || 0;
  // ย่อไซส์: sort=size_desc = ใหญ่สุดก่อน · min_mb = เฉพาะไฟล์ที่ใหญ่กว่า X MB (components/asset-library/resize-tools)
  const sizeDesc = sp.get("sort") === "size_desc";
  const minMb = Math.max(0, Number(sp.get("min_mb") ?? 0) || 0);
  const hasFolder = sp.get("has_folder") === "1";   // เฉพาะที่มีโฟลเดอร์ Drive แล้ว (master_url มี /folders/)
  const folder    = (sp.get("folder") ?? "").replace(/[^a-zA-Z0-9_-]/g, "");   // เฉพาะรูปในโฟลเดอร์ Drive นี้ (folder id)
  const byKey     = (sp.get("key") ?? "").trim();   // หา 1 รายการจาก r2_key (ตัวอัปโหลดกลาง → เลือกไฟล์ที่เพิ่งอัป)
  const byId      = (sp.get("id") ?? "").trim();
  // ชิ้น PNG ที่แยกจากไฟล์ต้นฉบับนี้ (ตัวแยกชิ้น) — หน้ารายละเอียดโชว์ "ชิ้นพี่น้อง"
  const fromSource = (sp.get("source_asset_id") ?? "").trim();
  // หลายรายการจาก id (คั่นด้วย ,) — ตัวเลือกไฟล์กลางดึงรูปที่เลือกจากแท็บ SAMPLE Images ครั้งเดียว · สูงสุด 200
  const idsRaw    = (sp.get("ids") ?? "").trim();
  const byIds     = idsRaw ? idsRaw.split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 200) : [];
  if (idsRaw && !byIds.length)
    return NextResponse.json({ data: [], total: 0, error: null } satisfies AssetListResponse);

  const admin = supabaseAdmin();

  // 🗂 อัลบั้มอัตโนมัติ (ที่มาตอนอัป / หน้าที่ใช้ / ยังไม่ถูกใช้) — กรองในฐานข้อมูลด้วย erp_asset_auto_list (ทะเบียน lib/asset-auto-groups)
  const autoKind = sp.get("auto_kind");
  if ((autoKind === "folder" || autoKind === "usage" || autoKind === "unused") && status === "active" && !search) {
    const listOf = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-zA-Z0-9_:-]{1,80}$/.test(s)).slice(0, 60);
    const folders = listOf(sp.get("auto_folders"));
    const modules = listOf(sp.get("auto_modules"));
    const sub = (sp.get("auto_sub") ?? "").trim().slice(0, 200) || null;
    const args = {
      p_source: source, p_hide_customer: !(await apiCan(request, "customer_files.view")),
      p_kind: autoKind, p_folders: folders.length ? folders : null, p_modules: modules.length ? modules : null, p_sub: sub,
      p_type: type || null, p_min_bytes: minMb > 0 ? Math.round(minMb * 1024 * 1024) : null, p_size_desc: sizeDesc,
      p_tag_ids: tagList.length ? tagList : null, p_limit: limit, p_offset: offset,
    };
    const first = await admin.rpc("erp_asset_auto_list", args);
    if (first.error) return NextResponse.json({ data: [], total: 0, error: first.error.message } satisfies AssetListResponse, { status: 500 });
    const hit = (first.data ?? []) as { id: string; total: number }[];
    let total = Number(hit[0]?.total ?? 0);
    // เลยหน้าสุดท้าย (เช่นเพิ่งลบ) → ถามจำนวนรวมอีกครั้ง ให้หน้าจอเด้งกลับหน้าที่มีจริง
    if (!hit.length && offset > 0) {
      const again = await admin.rpc("erp_asset_auto_list", { ...args, p_limit: 1, p_offset: 0 });
      total = Number(((again.data ?? []) as { total: number }[])[0]?.total ?? 0);
    }
    const ids = hit.map((r) => r.id);
    if (!ids.length) return NextResponse.json({ data: [], total, error: null } satisfies AssetListResponse);
    const { data: rowsRaw, error: rowsErr } = await admin.from("assets").select("*").in("id", ids);
    if (rowsErr) return NextResponse.json({ data: [], total: 0, error: rowsErr.message } satisfies AssetListResponse, { status: 500 });
    const order = new Map(ids.map((id, i) => [id, i]));
    const rowsA = ((rowsRaw ?? []) as unknown as Parameters<typeof buildRow>[0][]).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    const tagsA = await loadTags(admin, ids);
    const usageA = await loadUsageCounts(admin, ids);
    return NextResponse.json({ data: rowsA.map((r) => buildRow(r, tagsA.get(r.id) ?? [], usageA.get(r.id) ?? 0)), total, error: null } satisfies AssetListResponse);
  }

  // ฟิลเตอร์ตามแท็ก → กรองในฐานข้อมูล (join asset_tag_map) — ไม่ดึงรายการ id มาก่อน (แท็กใหญ่ >1,000 ไฟล์เคยได้ไม่ครบ)
  let tagIds: string[] = tagList;
  if (!tagIds.length && tag) {
    const { data: tg } = /^[0-9a-f-]{36}$/i.test(tag)
      ? await admin.from("asset_tags").select("id").eq("id", tag).maybeSingle()
      : await admin.from("asset_tags").select("id").eq("name", tag).maybeSingle();
    if (!tg?.id) return NextResponse.json({ data: [], total: 0, error: null } satisfies AssetListResponse);
    tagIds = [tg.id as string];
  }
  // any = join เดียว tag_id in (...) · all = join แยกต่อแท็ก (ต้องเจอครบทุกตัว)
  const tagJoins = !tagIds.length ? [] : tagModeAll ? tagIds.map((id, i) => ({ alias: `tg${i}`, ids: [id] })) : [{ alias: "tg0", ids: tagIds }];
  const tagSelect = tagJoins.map((j) => `${j.alias}:asset_tag_map!inner(tag_id)`).join(",");

  // ฟิลเตอร์ตามอัลบั้ม → asset อยู่ได้หลายอัลบั้ม (ผ่าน asset_collection_map)
  let collAssetIds: string[] | null = null;
  if (collectionIdList.length || (collectionId && collectionId !== "none")) {
    const base = admin.from("asset_collection_map").select("asset_id");
    const { data: cm } = collectionIdList.length ? await base.in("collection_id", collectionIdList) : await base.eq("collection_id", collectionId!);
    collAssetIds = [...new Set((cm ?? []).map((m) => (m as { asset_id: string }).asset_id))];
    if (collAssetIds.length === 0)
      return NextResponse.json({ data: [], total: 0, error: null } satisfies AssetListResponse);
  }

  const listCols: string = tagSelect ? `*,${tagSelect}` : "*";   // string ธรรมดา (ไม่ให้ตัวอ่าน select ของ supabase-js เดา type จาก alias)
  let q = admin.from("assets").select(listCols, { count: "exact" }).eq("status", status);
  for (const j of tagJoins) q = j.ids.length === 1 ? q.eq(`${j.alias}.tag_id`, j.ids[0]) : q.in(`${j.alias}.tag_id`, j.ids);
  if (source !== "all") q = q.eq("source", source);
  // ไฟล์จากลูกค้า (ข้อมูลส่วนตัวลูกค้า) — เห็นเฉพาะคนที่มีสิทธิ์ customer_files.view
  if ((source === "all" || source === "customer_file") && !(await apiCan(request, "customer_files.view"))) q = q.neq("source", "customer_file");
  // ชนิด artwork (jsonb) — ต้องส่งเป็น JSON string '["x"]' ไม่ใช่ JS array (ไม่งั้น supabase-js ส่ง '{x}' แล้ว jsonb parse พัง)
  if (artworkType) q = q.contains("artwork_types", JSON.stringify([artworkType]));
  if (printType) q = q.eq("print_type", printType);
  if (type) q = q.eq("asset_type", type);
  if (/^[0-9a-f-]{36}$/i.test(fromSource)) q = q.eq("source_asset_id", fromSource);
  // ✂️ ไฟล์ที่ตัวแยกชิ้นใช้ได้: ตัวไฟล์เป็น ai/eps/pdf/svg/psd หรือมีลิงก์ต้นฉบับใน Google Drive (ระบบดึงมาเอง)
  if (sp.get("split_ok") === "1") q = q.or("ext.in.(ai,eps,pdf,svg,psd),master_url.ilike.*drive.google.com*");
  if (byKey) q = q.eq("r2_key", byKey);
  if (byId) q = q.eq("id", byId);
  if (byIds.length) q = q.in("id", byIds);
  if (collectionId === "none") q = q.is("collection_id", null);
  if (collAssetIds) q = q.in("id", collAssetIds);
  if (hasFolder) q = q.like("master_url", "%/folders/%");   // มีโฟลเดอร์ Drive แล้วเท่านั้น
  if (folder) q = q.like("master_url", `%/folders/${folder}%`);   // เฉพาะรูปในโฟลเดอร์ Drive นี้
  if (search) {
    const tokens = search.split(/\s+/).map(sanitizeToken).filter(Boolean) as string[];
    // id ที่แนบใน URL ต้องไม่เกิน ~250 ตัวรวมทุกคำ (ทดสอบ 2026-12-13: ~300 id ≈ 11KB ผ่าน · ~1,000 id ≈ 36KB → 400 ทั้งการค้น)
    const idCap = Math.max(50, Math.floor(250 / Math.max(1, tokens.length)));
    for (const t of tokens) {
      // เสริม: หา asset ที่ token ตรงกับ Parent SKU / ชนิด artwork / แท็ก (jsonb + m2m ผ่าน RPC)
      let rpcIds: string[] = [];
      try {
        const { data: hit } = await admin.rpc("search_asset_ids", { tok: t });
        rpcIds = (hit ?? []).map((x: { asset_id: string }) => x.asset_id);
      } catch { /* ค้นหาเสริมล้มเหลว → ใช้แค่ค้นข้อความปกติ */ }
      // เสริม: หา asset จาก "ที่ใช้งาน" (asset_usages.record_label เช่น "เว็บ Louis Montini · TTM130-05")
      // รูปหน้าร้านเว็บชื่อไฟล์เป็นเลข (5.jpg) ไม่มีรหัสสินค้า → ไม่งั้นค้นรหัสแล้วไม่เจอ (เจ้าของแจ้ง 2026-12-13)
      let usedIds: string[] = [];
      if (t.length >= 3) {
        try {
          const { data: used } = await admin.from("asset_usages").select("asset_id").ilike("record_label", `%${t}%`).limit(1000);
          usedIds = ((used ?? []) as { asset_id: string | null }[]).map((u) => u.asset_id).filter(Boolean) as string[];
        } catch { /* ค้นจากที่ใช้งานล้มเหลว → ข้าม */ }
      }
      // รวม (ไม่ซ้ำ) สลับกันสองแหล่ง ให้ทั้งรูปตามรหัส Parent และรูปที่ใช้งานอยู่ได้ที่ก่อนชนเพดาน
      const extraIds: string[] = []; const seen = new Set<string>();
      for (let i = 0; extraIds.length < idCap && (i < rpcIds.length || i < usedIds.length); i++) {
        for (const id of [rpcIds[i], usedIds[i]]) if (id && !seen.has(id) && extraIds.length < idCap) { seen.add(id); extraIds.push(id); }
      }
      const orParts = [`title.ilike.%${t}%`, `file_name.ilike.%${t}%`, `description.ilike.%${t}%`, `keywords.ilike.%${t}%`];
      if (extraIds.length) orParts.push(`id.in.(${extraIds.join(",")})`);
      q = q.or(orParts.join(","));
    }
  }
  if (minMb > 0) q = q.gt("size_bytes", Math.round(minMb * 1024 * 1024));
  if (sizeDesc) q = q.order("size_bytes", { ascending: false, nullsFirst: false });
  q = q.order("created_at", { ascending: false }).range(offset, offset + limit - 1);

  const { data, count, error } = await q;
  if (error)
    return NextResponse.json({ data: [], total: 0, error: error.message } satisfies AssetListResponse, { status: 500 });

  const rows = (data ?? []) as unknown as Parameters<typeof buildRow>[0][];
  const ids = rows.map((r) => r.id);
  const tagsByAsset  = await loadTags(admin, ids);
  const usageByAsset = await loadUsageCounts(admin, ids);
  const out = rows.map((r) => buildRow(r, tagsByAsset.get(r.id) ?? [], usageByAsset.get(r.id) ?? 0));

  return NextResponse.json({ data: out, total: count ?? out.length, error: null } satisfies AssetListResponse);
}

// ---- POST (upload) ----
export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.upload");
  if (denied) return denied;
  if (!(await isR2Configured()))
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่าที่เก็บไฟล์ (R2)" }, { status: 503 });

  let form: FormData;
  try { form = await request.formData(); }
  catch { return NextResponse.json({ error: "ต้องเป็น multipart/form-data" }, { status: 400 }); }

  // ไฟล์ใหญ่ (> 4 MB · เพดาน Vercel) ส่งตรงเข้า R2 ก่อนแล้วส่งแค่ r2_key มา (lib/asset-upload · putAssetFile)
  const preKey = String(form.get("r2_key") ?? "").trim();
  const upFile = form.get("file") as File | null;
  let file: { name: string; type: string; size: number } | null = upFile;
  let preUploaded = false;
  if (!file && preKey) {
    if (!/^library-full\/[a-zA-Z0-9._/-]+$/.test(preKey) || preKey.includes("..")) return NextResponse.json({ error: "ไฟล์นี้ลงคลังทางนี้ไม่ได้" }, { status: 400 });
    const { count: used } = await supabaseAdmin().from("assets").select("id", { count: "exact", head: true }).eq("r2_key", preKey);
    if ((used ?? 0) > 0) return NextResponse.json({ error: "ไฟล์นี้อยู่ในคลังแล้ว" }, { status: 409 });
    const size = await r2HeadSize(preKey);   // HEAD เท่านั้น (ห้าม GET แล้ว cancel บน Vercel — ค้าง)
    if (size == null) return NextResponse.json({ error: "ไม่พบไฟล์ในที่เก็บไฟล์ (อาจอัปไม่สำเร็จ)" }, { status: 404 });
    const ct = String(form.get("content_type") ?? "");
    if (!/^image\/(png|jpeg|webp)$/.test(ct)) return NextResponse.json({ error: "ไฟล์ใหญ่รับเฉพาะรูป PNG / JPG / WebP" }, { status: 400 });
    const nm = String(form.get("file_name") ?? "").trim().slice(0, 200) || preKey.split("/").pop() || preKey;
    file = { name: nm, type: ct, size };
    preUploaded = true;
  }
  if (!file) return NextResponse.json({ error: "ต้องแนบไฟล์" }, { status: 400 });
  if (file.size > ASSET_MAX_BYTES)
    return NextResponse.json({ error: `ไฟล์ใหญ่เกิน ${Math.round(ASSET_MAX_BYTES / 1024 / 1024)}MB` }, { status: 400 });

  const title        = String(form.get("title") ?? "").trim() || file.name;
  // อัลบั้ม: รับหลายอัน (collection_ids = JSON array) หรืออันเดียว (collection_id เดิม) — เก็บผ่าน asset_collection_map (m2m)
  const collectionIdsRaw = String(form.get("collection_ids") ?? "").trim();
  let collectionIds: string[];
  if (collectionIdsRaw) {
    const parsed = safeJson(collectionIdsRaw);
    collectionIds = Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
  } else {
    collectionIds = form.get("collection_id") ? [String(form.get("collection_id"))] : [];
  }
  const collectionId = collectionIds[0] ?? null;   // อัลบั้มหลัก (sync ลง assets.collection_id ให้ฟิลเตอร์ "ไม่อยู่อัลบั้ม" ทำงาน)
  const actor        = form.get("actor") ? String(form.get("actor")) : null;
  const widthRaw     = form.get("width")  ? Number(form.get("width"))  : NaN;
  const heightRaw    = form.get("height") ? Number(form.get("height")) : NaN;
  const tagsRaw      = String(form.get("tags") ?? "").trim();
  const tagNames     = tagsRaw ? tagsRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const source       = String(form.get("source") ?? "upload").trim() || "upload";
  // ชนิด: รับหลายอัน (artwork_types = JSON array) หรืออันเดียว (artwork_type เดิม) — artwork_type = ตัวแรก (backward-compat)
  const artworkTypesRaw = normalizeCodes(safeJson(String(form.get("artwork_types") ?? "")));
  const singleType   = form.get("artwork_type") ? String(form.get("artwork_type")).trim() : "";
  const artworkTypes = artworkTypesRaw.length ? artworkTypesRaw : (singleType ? [singleType] : []);
  const artworkType  = artworkTypes[0] ?? null;
  const printType    = String(form.get("print_type") ?? "").trim() || null;   // ประเภทงานพิมพ์ (เฉพาะ source='print')
  const printItems   = normalizePrintItems(safeJson(String(form.get("print_items") ?? "")));   // Artwork ในแผ่น + จำนวน
  const masterPath   = form.get("master_path") ? String(form.get("master_path")) : null;
  const masterUrl    = form.get("master_url")  ? String(form.get("master_url"))  : null;
  const keywords     = form.get("keywords")    ? String(form.get("keywords"))    : null;
  const sizes        = normalizeSizes(safeJson(String(form.get("sizes") ?? "")));            // หลายไซส์ (artwork)
  const parentCodes  = normalizeCodes(safeJson(String(form.get("parent_sku_codes") ?? "")));  // Parent SKU ที่ใช้
  const brandId      = form.get("brand_id") ? String(form.get("brand_id")) : null;
  // ไฟล์ที่ส่งมา = ไฟล์จริงขนาดเต็ม (ไม่ได้ย่อ) → ป้าย "ไฟล์จริงในคลัง" · รูปทั่วไปเป็นไฟล์จริงเสมอ
  const fullFile     = String(form.get("full_file") ?? "") === "1" || source === "upload";
  const srcRaw       = String(form.get("source_asset_id") ?? "").trim();
  const sourceAssetId = /^[0-9a-f-]{36}$/i.test(srcRaw) ? srcRaw : null;   // PNG ที่แยกจากไฟล์ต้นฉบับนี้             // แบรนด์ของ artwork

  // 🎨 SVG เวกเตอร์คู่กับ PNG (ตัวแยกชิ้น / เปลี่ยนสี) — เก็บข้างกันใน R2 ไม่ใช่ไฟล์แยกในคลัง
  const vecFile = form.get("vector") as File | null;
  const vecText = vecFile && typeof vecFile === "object" && vecFile.size > 0 && vecFile.size <= 2 * 1024 * 1024 ? sanitizeSvg(await vecFile.text()) : null;
  // ไม่ใช่ SVG / ใหญ่เกิน = ไม่เก็บเวกเตอร์ แต่ยังเก็บ PNG (ไม่ให้ทั้งชิ้นล้ม)
  const vector = vecText && /<svg[\s>]/i.test(vecText) ? vecText : null;
  const putVector = async (base: string) => {
    if (!vector) return null;
    const k = `${base.replace(/\.[^./]+$/, "")}-vec.svg`;
    await r2PutObject(k, new TextEncoder().encode(vector), "image/svg+xml");
    return k;
  };

  const admin  = supabaseAdmin();
  const buffer = upFile && !preUploaded ? await upFile.arrayBuffer() : null;   // ไฟล์ใหญ่ที่ส่งตรงเข้า R2 แล้ว = ไม่มีเนื้อไฟล์ที่นี่
  // หมวดงานพิมพ์: R2 เก็บได้แค่รูปตัวอย่าง — PDF/EPS/AI ต้องไป Google Drive (lib/print-file-policy)
  if (source === "print") {
    const bad = printPreviewProblem(file.name, file.type, buffer ? new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)) : undefined);
    if (bad) return NextResponse.json({ error: bad.th }, { status: 400 });
  }
  const checksum = buffer ? await sha256Hex(buffer) : null;

  // กันไฟล์ซ้ำ — ถ้าไฟล์เดิม (เนื้อหาเดียวกัน) ยังอยู่ในคลัง ใช้ตัวเดิม ไม่เก็บซ้ำ
  // (ยกเว้น artwork = บัตรแยกเสมอ แม้รูปตัวอย่างซ้ำ เพราะ path/ชนิดต่างกัน)
  const dupRes = (source === "artwork" || source === "print" || !checksum)
    ? { data: null as Record<string, unknown> | null }
    : await admin.from("assets").select("*").eq("checksum", checksum).eq("status", "active").limit(1).maybeSingle();
  const dup = dupRes.data;
  if (dup) {
    // ไฟล์ซ้ำแต่ยังไม่มีเวกเตอร์ → เติมให้ (PNG เดิมจากรอบก่อนที่ยังไม่ได้เก็บ SVG)
    if (vector && !dup.vector_r2_key) {
      try { const vk = await putVector(String(dup.r2_key)); if (vk) { await admin.from("assets").update({ vector_r2_key: vk }).eq("id", dup.id as string); dup.vector_r2_key = vk; } } catch { /* PNG ยังใช้ได้ */ }
    }
    if (tagNames.length) await attachTags(admin, dup.id as string, tagNames);
    for (const cid of collectionIds) await admin.from("asset_collection_map").upsert({ asset_id: dup.id as string, collection_id: cid }, { onConflict: "asset_id,collection_id", ignoreDuplicates: true });
    return NextResponse.json({ data: await rowOf(admin, dup as Parameters<typeof rowOf>[1]), duplicate: true, error: null });
  }

  const ext       = extOf(file.name);
  const assetType = detectAssetType(file.type, file.name);
  const rand      = Math.random().toString(36).slice(2, 8);
  const r2Key     = preUploaded ? preKey : `library/${Date.now()}-${rand}${ext ? "." + ext : ""}`;

  try {
    if (buffer) await r2PutObject(r2Key, new Uint8Array(buffer), file.type || "application/octet-stream");
  } catch (err: unknown) {
    return NextResponse.json(
      { error: "อัปโหลดไฟล์ไม่สำเร็จ: " + (err instanceof Error ? err.message : "") }, { status: 500 });
  }

  let vectorKey: string | null = null;
  try { vectorKey = await putVector(r2Key); } catch { vectorKey = null; }   // เก็บเวกเตอร์ไม่ได้ = ยังได้ PNG

  const { data: ins, error } = await admin.from("assets").insert({
    title, file_name: file.name, r2_key: r2Key, asset_type: assetType,
    content_type: file.type || null, ext: ext || null, size_bytes: file.size,
    width:  Number.isFinite(widthRaw)  ? widthRaw  : null,
    height: Number.isFinite(heightRaw) ? heightRaw : null,
    checksum, collection_id: collectionId, uploaded_by: actor, status: "active",
    source, artwork_type: artworkType, artwork_types: artworkTypes, print_type: printType, print_items: printItems, master_path: masterPath, master_url: masterUrl, keywords,
    sizes, parent_sku_codes: parentCodes, brand_id: brandId, source_asset_id: sourceAssetId, vector_r2_key: vectorKey, full_file: fullFile,
  }).select("*").single();
  if (error || !ins)
    return NextResponse.json({ error: "บันทึกข้อมูลไฟล์ไม่สำเร็จ: " + (error?.message ?? "") }, { status: 500 });

  if (tagNames.length) await attachTags(admin, ins.id as string, tagNames);
  for (const cid of collectionIds) await admin.from("asset_collection_map").upsert({ asset_id: ins.id as string, collection_id: cid }, { onConflict: "asset_id,collection_id", ignoreDuplicates: true });

  await writeAudit(admin, {
    action: "create", entityType: "asset", entityId: ins.id as string,
    actorId: await actorId(request), actorName: actor,
    metadata: { file_name: file.name, asset_type: assetType, size_bytes: file.size, ...(vectorKey ? { vector: true } : {}) },
  });

  return NextResponse.json({ data: await rowOf(admin, ins as Parameters<typeof rowOf>[1]), duplicate: false, error: null });
}
