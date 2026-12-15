/**
 * 🏪 แต่งหน้าร้าน — เวอร์ชันเดียว (docs/storefront-designer.md)
 *
 * GET    /api/storefront-designs/[id]   ข้อมูลเต็ม + แคมเปญที่ผูก + ประวัติการบันทึก 30 ครั้งล่าสุด
 * PATCH  /api/storefront-designs/[id]   body = ช่องที่แก้ { name, name_en, design_date, brand_id, campaign_id, blocks, platforms_done, note, cover_r2_key, status }
 *        status: "live" = ตั้งเป็นใช้อยู่ (ตัวเดิมของแบรนด์เดียวกันเปลี่ยนเป็น "old" เอง)
 *        { restore: true } = กู้จากถังขยะ · { restore_history_id } = กู้บล็อกจากประวัติ (บล็อกปัจจุบันถูกจดลงประวัติก่อน)
 * DELETE /api/storefront-designs/[id]   ย้ายลงถังขยะ (deleted_at) — กู้ได้
 *
 * แก้บล็อกทุกครั้ง: จดบล็อก "ก่อนแก้" ลง erp_storefront_design_history (เก็บ 30 ครั้งล่าสุด) + audit log (changes: auditDiff)
 * สิทธิ์: ดู tasks.view · แก้ tasks.edit · ลบ tasks.delete
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditChangeMeta } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { sanitizeBlocks, isStorefrontPlatform } from "@/lib/storefront-blocks";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const TABLE = "erp_storefront_designs";
const HISTORY = "erp_storefront_design_history";
const KEEP_HISTORY = 30;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
type Ctx = { params: Promise<{ id: string }> };
type Row = Record<string, unknown> & { id: string; name: string; status: string; brand_id: string | null; blocks: unknown; deleted_at: string | null };
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

async function loadRow(id: string): Promise<Row | null> {
  const { data } = await supabaseAdmin().from(TABLE).select("*").eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

async function snapshot(row: Row, actor: { id: string | null; name: string | null }) {
  const admin = supabaseAdmin();
  await admin.from(HISTORY).insert({ design_id: row.id, blocks: row.blocks ?? [], name: row.name, saved_by: actor.id, saved_by_name: actor.name });
  const { data: old } = await admin.from(HISTORY).select("id").eq("design_id", row.id).order("saved_at", { ascending: false }).range(KEEP_HISTORY, KEEP_HISTORY + 50);
  const ids = ((old ?? []) as { id: string }[]).map((r) => r.id);
  if (ids.length) await admin.from(HISTORY).delete().in("id", ids);
}

export async function GET(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(TABLE)
    .select("*, brand:brands!brand_id(name, color), campaign:erp_creative_campaigns!campaign_id(name, start_date, end_date)")
    .eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });
  if (!data) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const r = data as Record<string, unknown>;
  const brand = one(r.brand as { name?: string; color?: string | null } | null);
  const camp = one(r.campaign as { name?: string; start_date?: string | null; end_date?: string | null } | null);
  const { data: hist } = await admin.from(HISTORY).select("id, name, saved_by_name, saved_at, blocks").eq("design_id", id).order("saved_at", { ascending: false }).limit(KEEP_HISTORY);
  return NextResponse.json({
    data: {
      id: String(r.id), name: String(r.name ?? ""), name_en: (r.name_en as string) ?? null,
      design_date: String(r.design_date ?? ""), status: String(r.status ?? "draft"),
      brand_id: (r.brand_id as string) ?? null, brand_label: brand?.name ?? null,
      campaign_id: (r.campaign_id as string) ?? null, campaign_label: camp?.name ?? null,
      campaign_start: camp?.start_date ?? null, campaign_end: camp?.end_date ?? null,
      blocks: sanitizeBlocks(r.blocks),
      platforms_done: (r.platforms_done && typeof r.platforms_done === "object" ? r.platforms_done : {}) as Record<string, boolean>,
      note: (r.note as string) ?? null, cover_r2_key: (r.cover_r2_key as string) ?? null,
      created_by_name: (r.created_by_name as string) ?? null,
      updated_at: String(r.updated_at ?? ""), deleted_at: (r.deleted_at as string) ?? null,
    },
    history: ((hist ?? []) as { id: string; name: string | null; saved_by_name: string | null; saved_at: string; blocks: unknown }[])
      .map((h) => ({ id: h.id, name: h.name, saved_by_name: h.saved_by_name, saved_at: h.saved_at, block_count: Array.isArray(h.blocks) ? h.blocks.length : 0 })),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const before = await loadRow(id);
  if (!before) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));

  // ── กู้จากถังขยะ ──
  if (body.restore === true) {
    // กู้แล้วเป็น "ร่าง" เสมอ (กันชนกับตัวที่ใช้อยู่ของแบรนด์เดียวกัน)
    const patch = { deleted_at: null, status: before.status === "live" ? "old" : before.status, updated_by: actor.id, updated_at: new Date().toISOString() };
    const { error } = await admin.from(TABLE).update(patch).eq("id", id);
    if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });
    await writeAudit(admin, { action: "restore", entityType: TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { label: before.name } });
    return NextResponse.json({ ok: true });
  }

  const patch: Record<string, unknown> = {};
  const text = (k: string, max: number) => { if (k in body) patch[k] = typeof body[k] === "string" && (body[k] as string).trim() ? (body[k] as string).trim().slice(0, max) : null; };
  if ("name" in body) patch.name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : before.name;
  text("name_en", 200); text("note", 2000); text("cover_r2_key", 500);
  if ("design_date" in body && typeof body.design_date === "string" && DATE_RE.test(body.design_date)) patch.design_date = body.design_date;
  for (const k of ["brand_id", "campaign_id"] as const) if (k in body) patch[k] = typeof body[k] === "string" && UUID_RE.test(body[k] as string) ? body[k] : null;
  if ("platforms_done" in body && body.platforms_done && typeof body.platforms_done === "object") {
    const pd: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(body.platforms_done as Record<string, unknown>)) if (isStorefrontPlatform(k)) pd[k] = v === true;
    patch.platforms_done = pd;
  }

  let restoredFrom: string | null = null;
  if (typeof body.restore_history_id === "string" && UUID_RE.test(body.restore_history_id)) {
    const { data: h } = await admin.from(HISTORY).select("id, blocks").eq("id", body.restore_history_id).eq("design_id", id).maybeSingle();
    if (!h) return NextResponse.json({ error: "ไม่พบประวัตินี้" }, { status: 404 });
    patch.blocks = sanitizeBlocks((h as { blocks: unknown }).blocks);
    restoredFrom = (h as { id: string }).id;
  } else if ("blocks" in body) patch.blocks = sanitizeBlocks(body.blocks);

  if ("status" in body && ["draft", "live", "old"].includes(String(body.status))) patch.status = body.status;
  const brandAfter = ("brand_id" in patch ? patch.brand_id : before.brand_id) as string | null;
  if (patch.status === "live" && before.status !== "live") {
    // ตัวที่ใช้อยู่ของแบรนด์เดียวกัน → เวอร์ชันเก่า (ใช้อยู่ได้ทีละอันต่อแบรนด์)
    let dq = admin.from(TABLE).update({ status: "old", updated_by: actor.id }).eq("status", "live").is("deleted_at", null).neq("id", id);
    dq = brandAfter ? dq.eq("brand_id", brandAfter) : dq.is("brand_id", null);
    const { error: de } = await dq;
    if (de) return NextResponse.json({ error: friendlyDbError(de.message) }, { status: 500 });
  }

  if (!Object.keys(patch).length) return NextResponse.json({ ok: true });
  const blocksChanged = "blocks" in patch && JSON.stringify(patch.blocks) !== JSON.stringify(sanitizeBlocks(before.blocks));
  if (blocksChanged) await snapshot(before, actor);

  patch.updated_by = actor.id;
  patch.updated_at = new Date().toISOString();
  const { error } = await admin.from(TABLE).update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });

  const { updated_by: _u, updated_at: _t, ...forAudit } = patch;
  void _u; void _t;
  const meta = auditChangeMeta(before, forAudit, { opaque: ["blocks", "platforms_done"] });
  if (meta.changes?.length || meta.changed_fields?.length || meta.changed_detail?.length) {
    await writeAudit(admin, {
      action: patch.status === "live" && before.status !== "live" ? "set_live" : restoredFrom ? "restore_version" : "update",
      entityType: TABLE, entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { label: before.name, ...meta, ...(restoredFrom ? { history_id: restoredFrom } : {}), ...(blocksChanged ? { block_count: (patch.blocks as unknown[]).length } : {}) },
    });
  }
  return NextResponse.json({ ok: true, updated_at: patch.updated_at });
}

export async function DELETE(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const before = await loadRow(id);
  if (!before) return NextResponse.json({ error: "ไม่พบเวอร์ชันนี้" }, { status: 404 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const { error } = await admin.from(TABLE).update({ deleted_at: new Date().toISOString(), updated_by: actor.id }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });
  await writeAudit(admin, { action: "delete", entityType: TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { label: before.name, soft: true } });
  return NextResponse.json({ ok: true });
}
