/**
 * /api/promo-video/library — คลังของแต่งของสตูดิโอวิดีโอโปรโมท (lib/promo-video/element-library.ts · docs/promo-video.md)
 *   GET (?trash=1 = ถังขยะ) → { items, cats } — tasks.view · ชิ้น "เฉพาะฉัน" เห็นแค่เจ้าของ
 *   POST { action, ... } — tasks.edit · ทุกคำสั่งลง audit
 *     create { kind, name, name_en?, image_key, svg?, loop?, w?, h?, scope?, cat_id?, source? }
 *     update { id, ...field }   (ชิ้น "เฉพาะฉัน" แก้ได้แค่เจ้าของ)
 *     delete { id } → ลงถังขยะ · restore { id }
 *     cat_create { kind, name, name_en? } · cat_update { id, name?, name_en?, sort_order? } · cat_delete { id } (ชิ้นในหมวดย่อยกลับไปอยู่ "ทั้งหมด") · cat_restore { id }
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { isUuid } from "@/lib/promo-video/server";
import { LIB_CATS, LIB_CAT_SELECT, LIB_ITEMS, LIB_ITEM_SELECT, LIB_MAX_ITEMS, cleanLibCat, cleanLibItem } from "@/lib/promo-video/element-library";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const trash = request.nextUrl.searchParams.get("trash") === "1";
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  let qi = admin.from(LIB_ITEMS).select(LIB_ITEM_SELECT).order("updated_at", { ascending: false }).limit(LIB_MAX_ITEMS);
  qi = trash ? qi.not("deleted_at", "is", null) : qi.is("deleted_at", null);
  qi = actor.id ? qi.or(`scope.eq.team,created_by.eq.${actor.id}`) : qi.eq("scope", "team");
  let qc = admin.from(LIB_CATS).select(LIB_CAT_SELECT).order("sort_order").order("created_at").limit(500);
  qc = trash ? qc : qc.is("deleted_at", null);
  const [i, c] = await Promise.all([qi, qc]);
  if (i.error || c.error) return bad("โหลดคลังของแต่งไม่สำเร็จ กรุณาลองใหม่", 500);
  return NextResponse.json({ data: { items: i.data ?? [], cats: c.data ?? [] }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const action = String(b.action ?? "");
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const who = { updated_by: actor.id, updated_by_name: actor.name };
  const now = new Date().toISOString();

  // ── หมวดย่อย ──
  if (action.startsWith("cat_")) {
    if (action === "cat_create") {
      const { patch, error } = cleanLibCat(b, true); if (error) return bad(error);
      const { data, error: e } = await admin.from(LIB_CATS).insert({ ...patch, ...who, created_by: actor.id, created_by_name: actor.name }).select(LIB_CAT_SELECT).single();
      if (e || !data) return bad("สร้างหมวดย่อยไม่สำเร็จ", 500);
      await writeAuditFor(request, admin, { action: "create", entityType: LIB_CATS, entityId: data.id, metadata: { name: patch.name, kind: patch.kind } });
      return NextResponse.json({ data, error: null });
    }
    if (!isUuid(b.id)) return bad("ไม่พบหมวดย่อยนี้", 404);
    const { data: before } = await admin.from(LIB_CATS).select(LIB_CAT_SELECT).eq("id", b.id).maybeSingle();
    if (!before) return bad("ไม่พบหมวดย่อยนี้", 404);
    if (action === "cat_update") {
      const { patch, error } = cleanLibCat(b, false); if (error) return bad(error);
      const { data, error: e } = await admin.from(LIB_CATS).update({ ...patch, ...who, updated_at: now }).eq("id", b.id).select(LIB_CAT_SELECT).single();
      if (e || !data) return bad("บันทึกหมวดย่อยไม่สำเร็จ", 500);
      const changes = auditDiff(before as Record<string, unknown>, patch);
      if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: LIB_CATS, entityId: b.id, metadata: { name: before.name, changes } });
      return NextResponse.json({ data, error: null });
    }
    if (action === "cat_delete" || action === "cat_restore") {
      const del = action === "cat_delete";
      const { error: e } = await admin.from(LIB_CATS).update(del ? { deleted_at: now, deleted_by: actor.id, deleted_by_name: actor.name } : { deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", b.id);
      if (e) return bad(del ? "ลบหมวดย่อยไม่สำเร็จ" : "กู้คืนไม่สำเร็จ", 500);
      await writeAuditFor(request, admin, { action: del ? "delete" : "restore", entityType: LIB_CATS, entityId: b.id, metadata: { name: before.name, soft: true } });
      return NextResponse.json({ data: { id: b.id }, error: null });
    }
    return bad("ไม่รู้จักคำสั่งนี้");
  }

  // ── ชิ้น ──
  if (action === "create") {
    const { patch, error } = cleanLibItem(b, true); if (error) return bad(error);
    const { data, error: e } = await admin.from(LIB_ITEMS).insert({ ...patch, ...who, created_by: actor.id, created_by_name: actor.name }).select(LIB_ITEM_SELECT).single();
    if (e || !data) return bad("บันทึกเข้าคลังไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "create", entityType: LIB_ITEMS, entityId: data.id, metadata: { name: patch.name, kind: patch.kind, scope: patch.scope } });
    return NextResponse.json({ data, error: null });
  }
  if (!isUuid(b.id)) return bad("ไม่พบชิ้นนี้", 404);
  const { data: before } = await admin.from(LIB_ITEMS).select(LIB_ITEM_SELECT).eq("id", b.id).maybeSingle();
  if (!before || (before.scope === "me" && before.created_by !== actor.id)) return bad("ไม่พบชิ้นนี้", 404);
  if (action === "update") {
    if (before.deleted_at) return bad("ชิ้นนี้อยู่ในถังขยะ — กู้คืนก่อนแก้", 409);
    const { patch, error } = cleanLibItem(b, false); if (error) return bad(error);
    const { data, error: e } = await admin.from(LIB_ITEMS).update({ ...patch, ...who, updated_at: now }).eq("id", b.id).select(LIB_ITEM_SELECT).single();
    if (e || !data) return bad("บันทึกไม่สำเร็จ", 500);
    const { svg: _s, ...shown } = patch; void _s;
    const changes = auditDiff(before as Record<string, unknown>, shown);
    if ("svg" in patch) changes.push(...auditDiff({ svg: before.svg ? "มีโค้ดภาพเส้น" : "-" }, { svg: patch.svg ? "แก้โค้ดภาพเส้น" : "-" }));
    if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: LIB_ITEMS, entityId: b.id, metadata: { name: before.name, changes } });
    return NextResponse.json({ data, error: null });
  }
  if (action === "delete" || action === "restore") {
    const del = action === "delete";
    const { error: e } = await admin.from(LIB_ITEMS).update(del ? { deleted_at: now, deleted_by: actor.id, deleted_by_name: actor.name } : { deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", b.id);
    if (e) return bad(del ? "ลบไม่สำเร็จ" : "กู้คืนไม่สำเร็จ", 500);
    await writeAuditFor(request, admin, { action: del ? "delete" : "restore", entityType: LIB_ITEMS, entityId: b.id, metadata: { name: before.name, soft: true } });
    return NextResponse.json({ data: { id: b.id }, error: null });
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}
