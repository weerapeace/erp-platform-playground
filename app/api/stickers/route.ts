/**
 * คลังสติกเกอร์กลาง (lib/stickers · components/sticker-library)
 * GET  /api/stickers?q=&kind=&category=&origin=&brand=&offset=&limit=&trash=1 → { data, total, counts, categories, ready }   สิทธิ์ assets.view
 * POST (form) file=PNG/WEBP/JPG ภาพนิ่ง · vector=SVG? · lottie=JSON? · name · name_en · category · brand_id · origin · origin_page · force=1
 *      ไฟล์ซ้ำ (เนื้อหาเดียวกัน) และไม่ได้ส่ง force → { duplicate: StickerRow | null, library_asset } ไม่เพิ่มให้ ให้หน้าจอถามก่อน   สิทธิ์ assets.upload
 * POST (json) { asset_id, … } → ทำไฟล์ที่อยู่ในคลังแล้วให้เป็นสติกเกอร์ (ไม่อัปซ้ำ)
 * ลบ/กู้คืน = /api/assets/<id> (ถังขยะกลาง) · แก้ชื่อ/หมวด/ชุดสี = /api/stickers/<id>
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor } from "@/lib/audit";
import { isR2Configured, r2DeleteObject, r2PutObject } from "@/lib/r2";
import { sanitizeSvg } from "@/lib/svg-recolor";
import { sanitizeLottie } from "@/lib/lottie-recolor";
import { attachTags } from "@/app/api/assets/shared";
import { STICKER_TABLE, STICKER_TAG, cleanStickerCategory, cleanStickerName, cleanStickerOrigin, cleanStickerPage, filterStickers } from "@/lib/stickers";
import { isMissingTable, loadStickers, sha256Hex } from "@/lib/sticker-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;
const IMG_MAX = 4 * 1024 * 1024, PART_MAX = 1024 * 1024;
const EXT: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const NOT_READY = "คลังสติกเกอร์ยังไม่เปิดใช้ (รอเตรียมฐานข้อมูล)";

function isImage(b: Uint8Array, type: string): boolean {
  if (type === "image/png") return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (type === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8;
  return String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP";
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 60)), offset = Math.max(0, Number(sp.get("offset")) || 0);
  try {
    const all = await loadStickers(supabaseAdmin(), { trash: sp.get("trash") === "1" });
    const g = (k: string) => sp.get(k) ?? "";
    const { rows, counts, categories } = filterStickers(all, { q: g("q").slice(0, 100), kind: g("kind"), category: g("category"), origin: g("origin"), brand: g("brand") });
    return NextResponse.json({ data: rows.slice(offset, offset + limit), total: rows.length, counts, categories, ready: true, error: null });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ data: [], total: 0, counts: { all: 0, lottie: 0, svg: 0, png: 0 }, ready: false, error: null });
    console.error("[stickers]", e);
    return NextResponse.json({ data: [], total: 0, error: "โหลดสติกเกอร์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
  const admin = supabaseAdmin();
  let me: string | null = null, email: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); me = user?.id ?? null; email = user?.email ?? null; } catch { /* ไม่มีตัวตน */ }
  const { error: probe } = await admin.from(STICKER_TABLE).select("asset_id").limit(1);
  if (probe) return isMissingTable(probe) ? bad(NOT_READY, 503) : bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 503);

  // ── ไฟล์ที่อยู่ในคลังแล้ว → ทำเป็นสติกเกอร์ ──
  if (!(request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    let b: Record<string, unknown>;
    try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
    const id = String(b.asset_id ?? "");
    if (!UUID.test(id)) return bad("ไม่พบไฟล์", 404);
    const { data: a } = await admin.from("assets").select("id, asset_type, vector_r2_key, checksum, status").eq("id", id).maybeSingle();
    const asset = a as { id: string; asset_type: string; vector_r2_key: string | null; checksum: string | null; status: string } | null;
    if (!asset || asset.status !== "active") return bad("ไม่พบไฟล์", 404);
    if (asset.asset_type !== "image") return bad("ทำเป็นสติกเกอร์ได้เฉพาะไฟล์รูป");
    const { error } = await admin.from(STICKER_TABLE).upsert({
      asset_id: id, category: cleanStickerCategory(b.category), name_en: cleanStickerName(b.name_en) || null, has_svg: !!asset.vector_r2_key,
      origin: "library", origin_page: cleanStickerPage(b.origin_page), source_checksum: asset.checksum, created_by: me,
    }, { onConflict: "asset_id", ignoreDuplicates: true });
    if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "create", entityType: STICKER_TABLE, entityId: id, metadata: { from_library: true } });
    return NextResponse.json({ data: (await loadStickers(admin, { ids: [id] }))[0] ?? null, error: null });
  }

  if (!(await isR2Configured())) return bad("ยังไม่ได้ตั้งค่าที่เก็บไฟล์ (R2)", 503);
  let form: FormData;
  try { form = await request.formData(); } catch { return bad("ไฟล์ไม่ถูกต้อง"); }
  const file = form.get("file");
  if (!(file instanceof File)) return bad("ยังไม่ได้เลือกไฟล์");
  const ext = EXT[file.type];
  if (!ext) return bad("ภาพนิ่งต้องเป็น PNG / WEBP / JPG");
  if (file.size > IMG_MAX) return bad("รูปใหญ่เกิน 4 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isImage(bytes, file.type)) return bad("ไฟล์นี้ไม่ใช่รูปจริง");
  const part = async (k: string) => {
    const f = form.get(k);
    if (!(f instanceof File) || !f.size) return null;
    if (f.size > PART_MAX) throw new Error("ไฟล์ SVG / Lottie ใหญ่เกิน 1 MB");
    return f.text();
  };
  let svg: string | null = null, lottie: string | null = null;
  try {
    const s = await part("vector"); svg = s ? sanitizeSvg(s) : null;
    if (svg && !/<svg[\s>]/i.test(svg)) return bad("ไฟล์ SVG นี้อ่านไม่ได้");
    const l = await part("lottie");
    if (l) { const c = sanitizeLottie(l); if (!c.ok) return bad(c.error); lottie = c.json; }
  } catch (e) { return bad((e as Error).message); }

  const name = cleanStickerName(form.get("name")) || cleanStickerName(file.name.replace(/\.[^.]+$/, "")) || "สติกเกอร์";
  const brandRaw = String(form.get("brand_id") ?? "");
  const brandId = UUID.test(brandRaw) ? brandRaw : null;
  const checksum = await sha256Hex(bytes);
  const sourceChecksum = lottie || svg ? await sha256Hex((lottie ?? svg)!) : checksum;

  // ── เตือนไฟล์ซ้ำ (ข้อเสนอ 9) ──
  if (form.get("force") !== "1") {
    const { data: same } = await admin.from(STICKER_TABLE).select("asset_id, assets!inner(status)").eq("source_checksum", sourceChecksum).eq("assets.status", "active").limit(1);
    let hit = ((same ?? [])[0] as { asset_id: string } | undefined)?.asset_id ?? null;
    if (!hit) {
      const { data: lib } = await admin.from("assets").select("id").eq("checksum", checksum).eq("status", "active").eq("asset_type", "image").limit(1);
      hit = ((lib ?? [])[0] as { id: string } | undefined)?.id ?? null;
    }
    if (hit) {
      const [row] = await loadStickers(admin, { ids: [hit] });
      const { data: a } = await admin.from("assets").select("id, title, r2_key").eq("id", hit).maybeSingle();
      return NextResponse.json({ data: null, duplicate: row ?? null, library_asset: a, error: null });
    }
  }

  const base = `library/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const keys = { png: `${base}.${ext}`, svg: svg ? `${base}-vec.svg` : null, lottie: lottie ? `${base}-anim.json` : null };
  const enc = new TextEncoder();
  const cleanup = () => Promise.allSettled([keys.png, keys.svg, keys.lottie].filter((k): k is string => !!k).map((k) => r2DeleteObject(k)));
  try {
    await Promise.all([
      r2PutObject(keys.png, bytes, file.type),
      ...(keys.svg ? [r2PutObject(keys.svg, enc.encode(svg!), "image/svg+xml")] : []),
      ...(keys.lottie ? [r2PutObject(keys.lottie, enc.encode(lottie!), "application/json")] : []),
    ]);
  } catch { await cleanup(); return bad("อัปโหลดไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }

  const size = (k: string) => { const n = Math.round(Number(form.get(k))); return n > 0 && n < 20000 ? n : null; };
  const { data: ins, error } = await admin.from("assets").insert({
    title: name, file_name: `${name.replace(/[\\/:*?"<>|]+/g, "_")}.${ext}`, r2_key: keys.png, vector_r2_key: keys.svg, asset_type: "image", content_type: file.type, ext,
    size_bytes: file.size, width: size("width"), height: size("height"), checksum, uploaded_by: email, status: "active", source: "upload", full_file: true, brand_id: brandId,
  }).select("id").single();
  if (error || !ins) { await cleanup(); return bad("บันทึกข้อมูลไฟล์ไม่สำเร็จ", 500); }
  const id = (ins as { id: string }).id;
  const row = {
    asset_id: id, category: cleanStickerCategory(form.get("category")), name_en: cleanStickerName(form.get("name_en")) || null, lottie_r2_key: keys.lottie, has_svg: !!keys.svg,
    origin: cleanStickerOrigin(form.get("origin")), origin_page: cleanStickerPage(form.get("origin_page")), source_checksum: sourceChecksum, created_by: me,
  };
  const { error: e2 } = await admin.from(STICKER_TABLE).insert(row);
  if (e2) {
    await admin.from("assets").delete().eq("id", id);   // แถวที่เพิ่งสร้างในคำขอนี้เอง
    await cleanup();
    return bad("บันทึกสติกเกอร์ไม่สำเร็จ กรุณาลองใหม่", 500);
  }
  await attachTags(admin, id, [STICKER_TAG]);
  await writeAuditFor(request, admin, { action: "create", entityType: STICKER_TABLE, entityId: id, metadata: { name, category: row.category, origin: row.origin, origin_page: row.origin_page, svg: !!svg, lottie: !!lottie } });
  return NextResponse.json({ data: (await loadStickers(admin, { ids: [id] }))[0] ?? null, error: null });
}
