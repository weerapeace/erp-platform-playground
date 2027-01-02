/**
 * 🔤 ตัวหนังสือแต่งแบนเนอร์ 1 ชิ้น
 * PATCH multipart { file, line1, line2, style_key, color, updated_at } แก้ชุดที่พิมพ์เอง (วาดใหม่ทั้งรูป)
 * PATCH JSON { action: "check" | "uncheck" | "restore" } · { action: "edit", line1, line2, updated_at } แก้คำที่จดไว้ของรูป AI (ก่อนตรวจ)
 *   check = มีคนยืนยันว่าสะกดถูก → ทีมเห็น + เข้าคลังรูป แท็ก "Studio type" · uncheck = ถอนกลับ
 * DELETE → ถังขยะ · ?hard=1 ลบถาวร (studio.manage) — งาน Photoshop ที่ส่งไปแล้วเก็บสำเนาไว้เอง ไฟล์รูปไม่ถูกลบ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_MANAGE, isUuid } from "@/lib/creative-studio";
import { LETTERINGS_TABLE, canLettering, cleanHero, cleanLettering, letteringWords, type LetteringAction } from "@/lib/studio-lettering";
import { loadLetterings, outOfLibrary, putLetteringPng, toLibrary } from "@/lib/studio-lettering-server";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ letteringId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const ACTIONS: LetteringAction[] = ["check", "uncheck", "restore", "edit"];
const RACE: [string, string] = ["ตัวหนังสือนี้เพิ่งถูกแก้โดยคนอื่น โหลดใหม่แล้วลองอีกครั้ง", "Someone else just edited this lettering. Reload and try again"];
async function load(ctx: Ctx) {
  const { letteringId } = await ctx.params;
  return isUuid(letteringId) ? (await loadLetterings(supabaseAdmin(), { ids: [letteringId] }))[0] ?? null : null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const x = await load(ctx);
  if (!x) return bad(t("ไม่พบตัวหนังสือนี้", "Lettering not found"), 404);
  const form = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
  let b: Record<string, unknown>, file: File | null = null;
  try {
    if (form) { const f = await request.formData(), v = f.get("file"); file = v instanceof File ? v : null; b = Object.fromEntries(f.entries()); b.action = "edit"; }
    else b = (await request.json()) ?? {};
  } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const action = ACTIONS.find((a) => a === b.action);
  if (!action) return bad(t("คำสั่งไม่ถูกต้อง", "The command is not valid"));
  if (!canLettering(x, action)) return bad(x.deleted_at ? t("ชิ้นนี้อยู่ในถังขยะ กู้คืนก่อน", "This item is in the trash. Restore it first") : action === "edit" ? t("คำนี้ตรวจแล้ว ยกเลิกการตรวจก่อนจึงแก้ได้", "This lettering has been checked. Undo the check before editing") : t("ทำรายการนี้ไม่ได้ในตอนนี้", "This cannot be done right now"), 409);
  const admin = supabaseAdmin(), uid = await requestUserId(request), now = new Date().toISOString();
  const patch: Record<string, unknown> = {};
  if (action === "restore") {
    Object.assign(patch, { is_active: true, deleted_at: null });
    if (x.kind === "ai" && x.checked_at && !(await toLibrary(admin, x, uid))) return bad(t("เปิดรูปในคลังรูปกลับไม่สำเร็จ กรุณาลองใหม่", "Could not open the image in the image library again. Please try again"), 500);
  } else if (action === "check") {
    const asset = await toLibrary(admin, x, uid);
    if (!asset) return bad(t("เก็บเข้าคลังรูปไม่สำเร็จ กรุณาลองใหม่", "Could not save to the image library. Please try again"), 500);
    Object.assign(patch, { checked_at: now, checked_by: uid, asset_id: asset });
  } else if (action === "uncheck") {
    await outOfLibrary(admin, x); Object.assign(patch, { checked_at: null, checked_by: null });
  } else {
    if (b.updated_at !== x.updated_at) return bad(t(...RACE), 409);
    if (x.kind === "typed") {
      const r = runInLang(reqLang(request), () => cleanLettering(b));
      if (!r.ok) return bad(r.error);
      if (!file) return bad(t("ไม่พบรูปตัวหนังสือ ลองใหม่อีกครั้ง", "Lettering image not found. Please try again"));
      if (file.size > 4 * 1024 * 1024) return bad(t("รูปใหญ่เกิน 4 MB", "The image is larger than 4 MB"));
      const p = await putLetteringPng(new Uint8Array(await file.arrayBuffer()), t);
      if ("error" in p) return bad(p.error);
      Object.assign(patch, r.input, { r2_key: p.key, width: p.w, height: p.h });
    } else {
      const r = runInLang(reqLang(request), () => cleanHero(b));
      if (!r.ok) return bad(r.error);
      Object.assign(patch, { line1: r.input.line1, line2: r.input.line2 });
    }
  }
  const { data, error } = await admin.from(LETTERINGS_TABLE).update({ ...patch, updated_by: uid, updated_at: now }).eq("id", x.id).eq("updated_at", x.updated_at).select("id");
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  if (!data?.length) return bad(t(...RACE), 409);
  await writeAuditFor(request, admin, { action: action === "restore" ? "restore" : "update", entityType: LETTERINGS_TABLE, entityId: x.id, metadata: { words: letteringWords(x), lettering_action: action, ...auditChangeMeta(x as unknown as Record<string, unknown>, patch) } });
  return NextResponse.json({ data: (await loadLetterings(admin, { ids: [x.id] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const x = await load(ctx);
  if (!x) return bad(t("ไม่พบตัวหนังสือนี้", "Lettering not found"), 404);
  const admin = supabaseAdmin(), now = new Date().toISOString(), hard = new URL(request.url).searchParams.get("hard") === "1";
  if (hard && !(await apiCan(request, STUDIO_MANAGE))) return bad(t("ลบถาวรได้เฉพาะหัวหน้า", "Only managers can delete permanently"), 403);
  if (hard && !x.deleted_at) return bad(t("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", "Move it to the trash first, then delete permanently"), 409);
  const { error } = hard ? await admin.from(LETTERINGS_TABLE).delete().eq("id", x.id) : await admin.from(LETTERINGS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", x.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  if (!hard) await outOfLibrary(admin, x);
  await writeAuditFor(request, admin, { action: hard ? "delete" : "archive", entityType: LETTERINGS_TABLE, entityId: x.id, metadata: { words: letteringWords(x), kind: x.kind, ...(hard ? { hard: true, before: x } : {}) } });
  return NextResponse.json({ data: { id: x.id }, error: null });
}
