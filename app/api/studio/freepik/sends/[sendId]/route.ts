/**
 * 🎨 Creative Studio รอบ 13 — ชิ้น Freepik 1 ชิ้นในคิว Photoshop
 * PATCH  /api/studio/freepik/sends/<id> { action: claim|done|fail|cancel|requeue|restore, machine?, error? } → { data: FreepikSend, url? }
 *   claim (แผง) = รับงาน + ขอลิงก์ดาวน์โหลดใหม่จาก Freepik ตอนนั้น (ไม่บันทึกลิงก์ · ไม่เก็บไฟล์) · log ศูนย์ AI freepik.search
 *   requeue = ส่งซ้ำ · restore = กู้จากถังขยะ
 * DELETE /api/studio/freepik/sends/<id> → ถังขยะ (deleted_at) · กู้ได้
 * สิทธิ์ studio.edit · audit studio_freepik_<action> (changes จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { logServiceUse } from "@/lib/paid-services-server";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { FREEPIK_SENDS_TABLE, canSendAction, freepikDownloadApi, isFreepikFileUrl, isStalePlacing, type SendAction, type SendStatus } from "@/lib/creative-studio-freepik";
import { FREEPIK_THB_PER_DOWNLOAD, freepikApiKey, freepikGate } from "@/lib/creative-studio-freepik-server";
import { cleanMachine } from "@/lib/creative-studio-ps";
import { loadFreepikSends } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;
type Ctx = { params: Promise<{ sendId: string }> };
type Row = { id: string; status: SendStatus; freepik_id: string; kind: "icon" | "png"; claimed_at: string | null; error: string | null; deleted_at: string | null };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const ACTIONS: (SendAction | "restore")[] = ["claim", "done", "fail", "cancel", "requeue", "restore"];

async function load(ctx: Ctx) {
  const { sendId } = await ctx.params;
  if (!isUuid(sendId)) return null;
  const { data } = await supabaseAdmin().from(FREEPIK_SENDS_TABLE).select("id, status, freepik_id, kind, claimed_at, error, deleted_at").eq("id", sendId).maybeSingle();
  return (data as Row | null) ?? null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const action = b.action as SendAction | "restore";
  if (!ACTIONS.includes(action)) return bad(t("คำสั่งไม่ถูกต้อง", "The command is not valid"));
  const row = await load(ctx);
  if (!row) return bad(t("ไม่พบชิ้นนี้", "Item not found"), 404);
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }

  if (action === "restore") {
    if (!row.deleted_at) return NextResponse.json({ data: (await loadFreepikSends(admin, { ids: [row.id] }))[0] ?? null, error: null });
    const { error } = await admin.from(FREEPIK_SENDS_TABLE).update({ deleted_at: null, updated_at: now }).eq("id", row.id);
    if (error) return bad(t("กู้คืนไม่สำเร็จ", "Could not restore"), 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: FREEPIK_SENDS_TABLE, entityId: row.id, metadata: { changes: auditDiff({ deleted_at: row.deleted_at }, { deleted_at: null }) } });
    return NextResponse.json({ data: (await loadFreepikSends(admin, { ids: [row.id] }))[0] ?? null, error: null });
  }
  if (row.deleted_at) return bad(t("ชิ้นนี้อยู่ในถังขยะ — กู้คืนก่อน", "This item is in the trash — restore it first"), 409);
  const can = runInLang(reqLang(request), () => canSendAction(row.status, action, { stale: isStalePlacing(row.status, row.claimed_at) }));
  if (!can.ok) return bad(can.error, 409);

  let url: string | null = null;
  if (action === "claim") {
    const reason = await freepikGate(request);
    if (reason) return bad(reason, 409);
    try {
      const r = await fetch(freepikDownloadApi(row.freepik_id, row.kind), { headers: { "x-freepik-api-key": freepikApiKey() }, signal: AbortSignal.timeout(15000), cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { data?: { url?: string } } | null;
      const u = String(j?.data?.url ?? "");
      if (!r.ok || !isFreepikFileUrl(u)) {
        await logServiceUse("freepik.search", { ok: false, error: `download ${r.status}`, userId: uid });
        return bad(r.status === 403 || r.status === 402 ? t("บัญชี Freepik ไม่มีสิทธิ์ดาวน์โหลดชิ้นนี้ (อาจเป็น Premium หรือโควตาหมด)", "The Freepik account cannot download this item (it may be Premium or the quota is used up)") : t("ขอลิงก์ดาวน์โหลดจาก Freepik ไม่สำเร็จ ลองใหม่", "Could not get a download link from Freepik. Try again"), 502);
      }
      url = u;
      await logServiceUse("freepik.search", { costThb: FREEPIK_THB_PER_DOWNLOAD, ok: true, userId: uid });
    } catch (e) {
      console.error("[studio/freepik claim]", e);
      return bad(t("ขอลิงก์ดาวน์โหลดจาก Freepik ไม่สำเร็จ ลองใหม่", "Could not get a download link from Freepik. Try again"), 502);
    }
  }

  const patch: Record<string, unknown> = { status: can.to, updated_at: now };
  if (action === "claim") { patch.claimed_by = uid; patch.claimed_at = now; patch.machine = cleanMachine(b.machine); patch.error = null; }
  if (action === "fail") patch.error = String(b.error ?? "").slice(0, 300) || "ไม่สำเร็จ";
  if (action === "requeue") { patch.error = null; patch.claimed_at = null; patch.claimed_by = null; patch.machine = null; }
  const { error } = await admin.from(FREEPIK_SENDS_TABLE).update(patch).eq("id", row.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  await writeAuditFor(request, admin, { action: `studio_freepik_${action}`, entityType: FREEPIK_SENDS_TABLE, entityId: row.id, metadata: { freepik_id: row.freepik_id, changes: auditDiff({ status: row.status, error: row.error }, { status: can.to, error: (patch.error as string | null | undefined) ?? row.error }) } });
  return NextResponse.json({ data: (await loadFreepikSends(admin, { ids: [row.id] }))[0] ?? null, url, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const row = await load(ctx);
  if (!row) return bad(t("ไม่พบชิ้นนี้", "Item not found"), 404);
  if (row.deleted_at) return NextResponse.json({ data: { id: row.id }, error: null });
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin().from(FREEPIK_SENDS_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", row.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, supabaseAdmin(), { action: "studio_freepik_delete", entityType: FREEPIK_SENDS_TABLE, entityId: row.id, metadata: { freepik_id: row.freepik_id, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
