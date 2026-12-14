/**
 * GET    /api/assets/[id]  — รายละเอียดไฟล์ + "ถูกใช้ที่ไหนบ้าง"
 * PATCH  /api/assets/[id]  — แก้ชื่อ/คำอธิบาย/อัลบั้ม/แท็ก  หรือ  กู้คืนจากถังขยะ ({ restore:true })
 * DELETE /api/assets/[id]  — ย้ายลงถังขยะ (soft delete) — บล็อกถ้ายัง "ถูกใช้อยู่"
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditChangeMeta } from "@/lib/audit";
import { driveConfigured, driveTrashFolder, parseDriveFolderId } from "@/lib/google-drive";
import { type AssetDetail, type AssetUsage, type AssetSize, rowOf, attachTags, actorId, loadCollectionIds, setCollections, normalizeSizes, normalizeCodes, normalizePrintItems } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ---- GET ----
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const { id } = await ctx.params;

  const admin = supabaseAdmin();
  const { data, error } = await admin.from("assets").select("*").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ data: null, error: error.message }, { status: 500 });
  if (!data)  return NextResponse.json({ data: null, error: "ไม่พบไฟล์" }, { status: 404 });

  const base = await rowOf(admin, data as Parameters<typeof rowOf>[1]);
  const { data: u } = await admin.from("asset_usages")
    .select("module, record_id, record_label, field, created_at").eq("asset_id", id)
    .order("created_at", { ascending: false });

  const collection_ids = await loadCollectionIds(admin, id);
  const brand_id = ((data as { brand_id?: string | null }).brand_id) ?? null;   // ใช้จัดโฟลเดอร์ Drive ตามแบรนด์เดิม
  const detail: AssetDetail = { ...base, usages: (u ?? []) as AssetUsage[], collection_ids, brand_id };
  return NextResponse.json({ data: detail, error: null });
}

// ---- PATCH ----
/** ประเภทที่ผู้ใช้เปลี่ยนเองได้ — ประเภทอื่น (odoo_product/sample/content ฯลฯ) มาจากระบบ ห้ามเปลี่ยน */
const CHANGEABLE_SOURCES = ["upload", "artwork", "print"] as const;

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.edit");
  if (denied) return denied;
  const { id } = await ctx.params;

  let body: {
    title?: string; description?: string | null; collection_id?: string | null;
    collection_ids?: string[]; tags?: string[]; restore?: boolean;
    master_path?: string | null; master_url?: string | null; artwork_type?: string | null; keywords?: string | null;
    sizes?: AssetSize[]; parent_sku_codes?: string[]; artwork_types?: string[]; print_type?: string | null; print_items?: unknown;
    source?: string; full_file?: boolean;
  };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const admin = supabaseAdmin();

  // กู้คืนจากถังขยะ
  if (body.restore) {
    const { error } = await admin.from("assets").update({ status: "active", trashed_at: null, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(admin, { action: "restore", entityType: "asset", entityId: id, actorId: await actorId(request) });
    const { data } = await admin.from("assets").select("*").eq("id", id).maybeSingle();
    return NextResponse.json({ data: data ? await rowOf(admin, data as Parameters<typeof rowOf>[1]) : null, error: null });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.title !== undefined)         patch.title = String(body.title).trim();
  if (body.description !== undefined)   patch.description = body.description;
  if (body.collection_id !== undefined) patch.collection_id = body.collection_id || null;
  if (body.master_path !== undefined)   patch.master_path = body.master_path || null;
  if (body.master_url !== undefined)    patch.master_url = body.master_url || null;
  if (body.artwork_types !== undefined) {   // ชนิด m2m — เก็บทั้งลิสต์ + sync artwork_type = ตัวแรก
    const types = normalizeCodes(body.artwork_types);
    patch.artwork_types = types;
    patch.artwork_type = types[0] ?? null;
  } else if (body.artwork_type !== undefined) {
    patch.artwork_type = body.artwork_type || null;
    patch.artwork_types = body.artwork_type ? [body.artwork_type] : [];
  }
  if (body.print_type !== undefined) patch.print_type = body.print_type || null;   // ประเภทงานพิมพ์ (DTF/UV/…)
  if (body.keywords !== undefined)      patch.keywords = body.keywords || null;
  if (body.sizes !== undefined)            patch.sizes = normalizeSizes(body.sizes);
  if (body.parent_sku_codes !== undefined) patch.parent_sku_codes = normalizeCodes(body.parent_sku_codes);
  if (body.print_items !== undefined)      patch.print_items = normalizePrintItems(body.print_items);
  if (body.full_file !== undefined)        patch.full_file = !!body.full_file;
  // เปลี่ยนประเภทไฟล์ (รูปทั่วไป / Artwork / ไฟล์พิมพ์) — ย้อนได้ด้วยการเปลี่ยนกลับ · จดประวัติจากอะไรเป็นอะไร
  if (body.source !== undefined) {
    const next = String(body.source);
    if (!CHANGEABLE_SOURCES.includes(next as (typeof CHANGEABLE_SOURCES)[number]))
      return NextResponse.json({ error: "ประเภทไฟล์ไม่ถูกต้อง" }, { status: 400 });
    const { data: cur } = await admin.from("assets").select("source, asset_type").eq("id", id).maybeSingle();
    if (!cur) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
    if (cur.source !== next) {
      if (!CHANGEABLE_SOURCES.includes(String(cur.source) as (typeof CHANGEABLE_SOURCES)[number]))
        return NextResponse.json({ error: "ไฟล์ประเภทนี้เปลี่ยนไม่ได้" }, { status: 400 });
      // Artwork/ไฟล์พิมพ์ ต้องเป็นรูป (ไฟล์พิมพ์ PDF/EPS/AI อยู่ Drive — lib/print-file-policy)
      if (next !== "upload" && cur.asset_type !== "image")
        return NextResponse.json({ error: "เปลี่ยนเป็น Artwork / ไฟล์พิมพ์ได้เฉพาะไฟล์รูป" }, { status: 400 });
      patch.source = next;
      // รูปทั่วไปเป็นไฟล์จริงขนาดเต็มเสมอ → ย้ายไป Artwork/พิมพ์ก็ยังเป็นไฟล์จริง
      if (cur.source === "upload" && body.full_file === undefined) patch.full_file = true;
    }
  }

  // ค่าเดิมไว้จด "จากอะไรเป็นอะไร" ในประวัติ (ช่องที่แก้ + อัลบั้มเป็นชื่อ)
  const patchKeys = Object.keys(patch).filter((k) => k !== "updated_at");
  const [{ data: beforeRow }, beforeCols] = await Promise.all([
    patchKeys.length ? admin.from("assets").select(patchKeys.join(",")).eq("id", id).maybeSingle() : Promise.resolve({ data: null }),
    Array.isArray(body.collection_ids) ? loadCollectionIds(admin, id) : Promise.resolve([] as string[]),
  ]);

  const { error } = await admin.from("assets").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // แท็ก: แทนที่ทั้งชุด
  if (Array.isArray(body.tags)) {
    await admin.from("asset_tag_map").delete().eq("asset_id", id);
    await attachTags(admin, id, body.tags);
  }

  // อัลบั้ม: แทนที่ทั้งชุด (asset อยู่ได้หลายอัลบั้ม)
  if (Array.isArray(body.collection_ids)) await setCollections(admin, id, body.collection_ids);

  const meta: Record<string, unknown> = { ...auditChangeMeta(beforeRow as Record<string, unknown> | null, Object.fromEntries(patchKeys.map((k) => [k, patch[k]]))) };
  if (Array.isArray(body.collection_ids)) {
    const after = [...new Set(body.collection_ids.filter(Boolean))];
    const added = after.filter((c) => !beforeCols.includes(c)), removed = beforeCols.filter((c) => !after.includes(c));
    if (added.length || removed.length) {
      const { data: names } = await admin.from("asset_collections").select("id, name").in("id", [...added, ...removed]);
      const nm = new Map(((names ?? []) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
      const label = (ids: string[]) => ids.map((c) => nm.get(c) ?? c).join(", ");
      const albumChange = { field: "albums", label: "อัลบั้ม", old: label(beforeCols), new: label(after) };
      meta.changes = [...((meta.changes as unknown[]) ?? []), albumChange];
      meta.albums_added = added.map((c) => nm.get(c) ?? c);
      meta.albums_removed = removed.map((c) => nm.get(c) ?? c);
    }
  }
  await writeAudit(admin, { action: "update", entityType: "asset", entityId: id, actorId: await actorId(request), metadata: meta });

  const { data } = await admin.from("assets").select("*").eq("id", id).maybeSingle();
  return NextResponse.json({ data: data ? await rowOf(admin, data as Parameters<typeof rowOf>[1]) : null, error: null });
}

// ---- DELETE (→ ถังขยะ) ----
export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "assets.delete");
  if (denied) return denied;
  const { id } = await ctx.params;

  const admin = supabaseAdmin();
  const wantDrive = new URL(request.url).searchParams.get("drive") === "1";   // ลบโฟลเดอร์ Drive ด้วยไหม (ผู้ใช้ติ๊ก)

  // กันลบไฟล์ที่ยังถูกใช้อยู่ (offer sheet/แคมเปญ/สินค้า ฯลฯ)
  const { count } = await admin.from("asset_usages").select("id", { count: "exact", head: true }).eq("asset_id", id);
  if ((count ?? 0) > 0)
    return NextResponse.json(
      { error: `ลบไม่ได้ — ไฟล์นี้ถูกใช้อยู่ ${count} ที่ กรุณาเอาออกจากที่ใช้งานก่อน` }, { status: 409 });

  // ทิ้งโฟลเดอร์ใน Drive ลงถังขยะ Drive (best-effort — กู้คืนได้ ไม่ลบถาวร) ก่อนย้าย asset ลงถังขยะ
  let driveTrashed = false;
  if (wantDrive) {
    const { data: a } = await admin.from("assets").select("master_url").eq("id", id).maybeSingle();
    const fid = parseDriveFolderId((a?.master_url as string) ?? "");
    if (fid && driveConfigured()) { try { driveTrashed = await driveTrashFolder(fid); } catch { driveTrashed = false; } }
  }

  const { error } = await admin.from("assets")
    .update({ status: "trashed", trashed_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAudit(admin, { action: "delete", entityType: "asset", entityId: id, actorId: await actorId(request), metadata: { drive_trashed: driveTrashed } });
  return NextResponse.json({ ok: true, driveTrashed, error: null });
}
