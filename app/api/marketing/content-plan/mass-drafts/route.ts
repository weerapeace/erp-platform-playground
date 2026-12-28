/**
 * ดราฟต์ของแผน Mass (แผนที่ทำค้าง) — /api/marketing/content-plan/mass-drafts
 * GET          → { data: MassDraftRow[] } (ไม่ส่งเนื้อแผน · รวมที่ลบใน 30 วันไว้กู้คืน)
 * GET ?id=     → { data: MassDraftFull }
 * POST { action: "save", id?, rev?, name, brand_id, data, post_count, ready_count, status? }   rev ไม่ตรง = 409 (มีคนอื่นแก้ไปแล้ว)
 *      { action: "rename", id, name } | { action: "copy", id, name? } | { action: "remove" | "restore", id }
 * กติกาเดียวกับโหมดทดลอง (lib/marketing/mass-drafts applyDraftAction) · สิทธิ์: ดู tasks.view · เขียน tasks.create · ลบ = เก็บไว้ก่อน
 * ตารางยังไม่ถูกสร้าง (migration 202702282300) = 503 code "not_ready" → หน้าจอบอกว่ายังไม่เปิดใช้ ส่วนอื่นใช้ได้ปกติ
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { isUuid } from "@/lib/marketing/sku-list";
import { DRAFT_CONFLICT, draftCount, draftName, draftSaveError, type MassDraftRow } from "@/lib/marketing/mass-drafts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const T = "content_mass_drafts";
const COLS = "id, name, brand_id, rev, post_count, ready_count, status, created_by_name, updated_by_name, created_at, updated_at, deleted_at";
const bad = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ data: null, error, ...extra }, { status });
type DbErr = { code?: string; message: string };
const dbFail = (e: DbErr) => (e.code === "42P01" || e.code === "PGRST205"
  ? bad("ที่เก็บดราฟต์ยังไม่เปิดใช้", 503, { code: "not_ready" })
  : bad("เซฟหรือโหลดดราฟต์ไม่สำเร็จ กรุณาลองใหม่", 500));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    if (!isUuid(id)) return bad("ไม่พบดราฟต์นี้แล้ว", 404);
    const { data, error } = await admin.from(T).select(`${COLS}, data`).eq("id", id).maybeSingle();
    if (error) return dbFail(error);
    return data ? NextResponse.json({ data, error: null }) : bad("ไม่พบดราฟต์นี้แล้ว", 404);
  }
  const { data, error } = await admin.from(T).select(COLS)
    .or(`deleted_at.is.null,deleted_at.gte.${new Date(Date.now() - 30 * 86400000).toISOString()}`)
    .order("updated_at", { ascending: false }).limit(200);
  if (error) return dbFail(error);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(b.action ?? "");
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let who: string | null = user?.email ?? null;
  if (user?.id) {
    const { data: pf } = await admin.from("user_profiles").select("display_name, username").eq("id", user.id).maybeSingle();
    const p = pf as { display_name: string | null; username: string | null } | null;
    who = p?.display_name || p?.username || who;
  }
  const now = new Date().toISOString();
  const by = { updated_by: user?.id ?? null, updated_by_name: who, updated_at: now };
  const mini = (r: MassDraftRow | null) => (r ? { name: r.name, brand_id: r.brand_id, post_count: r.post_count, ready_count: r.ready_count, status: r.status, deleted: !!r.deleted_at } : {});
  const audit = (act: string, old: MassDraftRow | null, next: MassDraftRow) =>
    writeAudit(admin, { action: act, entityType: "content_mass_draft", entityId: next.id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: next.name, changes: auditDiff(mini(old), mini(next)) } });

  if (action === "save") {
    const err = draftSaveError(b);
    if (err) return bad(err);
    const row = { name: draftName(b.name), brand_id: isUuid(b.brand_id) ? b.brand_id : null, data: b.data, post_count: draftCount(b.post_count), ready_count: draftCount(b.ready_count), status: b.status === "done" ? "done" : "open", ...by };
    if (!b.id) {
      const { data, error } = await admin.from(T).insert({ ...row, created_by: user?.id ?? null, created_by_name: who }).select(COLS).single();
      if (error) return dbFail(error);
      await audit("create", null, data as MassDraftRow);
      return NextResponse.json({ data, error: null });
    }
    if (!isUuid(b.id)) return bad("ไม่พบดราฟต์นี้แล้ว", 404);
    const { data: old, error: oErr } = await admin.from(T).select(COLS).eq("id", b.id).maybeSingle();
    if (oErr) return dbFail(oErr);
    if (!old) return bad("ไม่พบดราฟต์นี้แล้ว", 404);
    const was = old as MassDraftRow;
    const rev = Number(b.rev);
    // เทียบเลขเซฟในคำสั่งเดียวกับที่เขียน — สองคนเซฟพร้อมกัน คนหลังไม่ทับ
    const { data, error } = was.deleted_at || !Number.isInteger(rev) ? { data: null, error: null }
      : await admin.from(T).update({ ...row, rev: rev + 1 }).eq("id", b.id).eq("rev", rev).is("deleted_at", null).select(COLS).maybeSingle();
    if (error) return dbFail(error);
    if (!data) return bad(was.deleted_at ? "ดราฟต์นี้ถูกลบไปแล้ว" : DRAFT_CONFLICT, 409, { code: "conflict", updated_by_name: was.updated_by_name });
    // เซฟอัตโนมัติถี่ — จดประวัติเฉพาะเมื่อชื่อ/แบรนด์/จำนวน/สถานะเปลี่ยน
    if (JSON.stringify(mini(was)) !== JSON.stringify(mini(data as MassDraftRow))) await audit("update", was, data as MassDraftRow);
    return NextResponse.json({ data, error: null });
  }

  if (!isUuid(b.id)) return bad("ไม่พบดราฟต์นี้แล้ว", 404);
  const { data: old, error: oErr } = await admin.from(T).select(`${COLS}${action === "copy" ? ", data" : ""}`).eq("id", b.id).maybeSingle();
  if (oErr) return dbFail(oErr);
  if (!old) return bad("ไม่พบดราฟต์นี้แล้ว", 404);
  const was = old as unknown as MassDraftRow & { data?: unknown };
  if (action === "copy") {
    const { data, error } = await admin.from(T).insert({
      name: draftName(b.name) || draftName(`${was.name} (สำเนา)`), brand_id: was.brand_id, data: was.data, post_count: was.post_count, ready_count: was.ready_count,
      created_by: user?.id ?? null, created_by_name: who, ...by,
    }).select(COLS).single();
    if (error) return dbFail(error);
    await audit("create", null, data as MassDraftRow);
    return NextResponse.json({ data, error: null });
  }
  const patch = action === "rename" ? { name: draftName(b.name) } : action === "remove" ? { deleted_at: now } : action === "restore" ? { deleted_at: null } : null;
  if (!patch) return bad("คำสั่งไม่ถูกต้อง");
  if ("name" in patch && !patch.name) return bad("ใส่ชื่อดราฟต์ก่อน");
  const { data, error } = await admin.from(T).update({ ...patch, ...by, rev: was.rev + 1 }).eq("id", b.id).select(COLS).single();
  if (error) return dbFail(error);
  await audit(action === "remove" ? "delete" : action === "restore" ? "restore" : "update", was, data as MassDraftRow);
  return NextResponse.json({ data, error: null });
}
