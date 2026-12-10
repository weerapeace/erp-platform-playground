/**
 * Vector Editor เซสชัน 11 — ลิงก์อนุมัติลูกค้าของไฟล์ (พนักงาน)
 *   GET  → รายการลิงก์ของไฟล์ (ล่าสุดก่อน) พร้อม url (สร้างจากโทเคน) · vector.view
 *   POST { action:"create", mockup_file_name, version_id?, title?, note?, expires_days?, pin?, watermark?, allow_download? } · vector.edit
 *   POST { action:"cancel"|"restore", approval_id } — ยกเลิกลิงก์ (ไม่ลบ · ย้อนได้) · vector.edit
 *   POST { action:"send-line", approval_id } — ส่งลิงก์ทาง "ไลน์บริษัท" หาคนที่ผูกกับร้านลูกค้าของไฟล์ (ส่งแล้วดึงกลับไม่ได้ · หน้าจอต้องยืนยันก่อน) · vector.edit
 *   ทุกการเปลี่ยน → audit log (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { isUuid } from "@/lib/vector-editor/server";
import { VECTOR_APPROVAL_SELECT, hashPin, signVectorApproval, vectorApprovalUrl } from "@/lib/vector-editor/approval-server";
import { loadLineConfig, linePushRaw } from "@/lib/line-send";
import { companyBot } from "@/lib/line-company-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ id: string }> };
type Row = Record<string, unknown> & { id: string; expires_at: string; pin_hash: string | null; cancelled_at: string | null };
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
type Admin = ReturnType<typeof supabaseAdmin>;

async function lineTargets(admin: Admin, fileId: string): Promise<{ token: string | null; users: string[] }> {
  const { data: f } = await admin.from("erp_vector_files").select("customer_id").eq("id", fileId).maybeSingle();
  const cid = (f as { customer_id: string | null } | null)?.customer_id;
  if (!cid) return { token: null, users: [] };
  const { data: links } = await admin.from("line_customer_links").select("line_user_id").eq("partner_id", cid).eq("status", "linked");
  const users = ((links ?? []) as { line_user_id: string }[]).map((l) => l.line_user_id);
  if (!users.length) return { token: null, users };
  const bot = companyBot(await loadLineConfig(admin));
  return { token: bot?.token ?? null, users };
}

function view(r: Row, canLine: boolean) {
  const { pin_hash, ...rest } = r;
  return { ...rest, has_pin: !!pin_hash, url: r.cancelled_at ? null : vectorApprovalUrl(signVectorApproval(r.id, new Date(r.expires_at))), can_line: canLine };
}

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_vector_approvals").select(VECTOR_APPROVAL_SELECT).eq("file_id", id).order("created_at", { ascending: false }).limit(50);
  if (error) return err("โหลดลิงก์อนุมัติไม่สำเร็จ", 500);
  const lt = await lineTargets(admin, id).catch(() => ({ token: null, users: [] as string[] }));
  return NextResponse.json({ data: ((data ?? []) as unknown as Row[]).map((r) => view(r, !!lt.token && lt.users.length > 0)), error: null });
}

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const { data: file } = await admin.from("erp_vector_files").select("id, name, deleted_at").eq("id", id).maybeSingle();
  const f = file as { id: string; name: string; deleted_at: string | null } | null;
  if (!f) return err("ไม่พบไฟล์", 404);
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

  if (b.action === "create") {
    if (f.deleted_at) return err("ไฟล์อยู่ในถังขยะ — กู้คืนก่อน");
    const name = str(b.mockup_file_name, 300);
    if (!name) return err("ยังไม่มีรูปตัวอย่าง");
    const { data: mv } = await admin.from("erp_vector_file_versions").select("id").eq("file_id", id).eq("kind", "export").eq("file_name", name).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!mv) return err("หารูปตัวอย่างที่เพิ่งอัปไม่เจอ — ลองใหม่");
    const days = Math.min(90, Math.max(1, Math.round(Number(b.expires_days) || 14)));
    const pin = str(b.pin, 20);
    const row = {
      file_id: id, version_id: isUuid(String(b.version_id ?? "")) ? String(b.version_id) : null, mockup_version_id: (mv as { id: string }).id,
      title: str(b.title, 120), note: str(b.note, 1000), expires_at: new Date(Date.now() + days * 86400_000).toISOString(),
      pin_hash: pin ? hashPin(pin) : null, watermark: b.watermark !== false, allow_download: b.allow_download === true,
      created_by: actor.id, created_by_name: actor.name,
    };
    const { data, error } = await admin.from("erp_vector_approvals").insert(row).select(VECTOR_APPROVAL_SELECT).single();
    if (error || !data) return err("สร้างลิงก์ไม่สำเร็จ", 500);
    const r = data as unknown as Row;
    await writeAudit(admin, { action: "vector.approval_create", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { name: f.name, approval_id: r.id, expires_days: days, pin: !!pin, watermark: row.watermark, allow_download: row.allow_download } });
    const lt = await lineTargets(admin, id).catch(() => ({ token: null, users: [] as string[] }));
    return NextResponse.json({ data: view(r, !!lt.token && lt.users.length > 0), error: null });
  }

  const aid = String(b.approval_id ?? "");
  if (!isUuid(aid)) return err("ไม่พบลิงก์");
  const { data: cur } = await admin.from("erp_vector_approvals").select(VECTOR_APPROVAL_SELECT).eq("id", aid).eq("file_id", id).maybeSingle();
  const c = cur as unknown as Row | null;
  if (!c) return err("ไม่พบลิงก์", 404);

  if (b.action === "cancel" || b.action === "restore") {
    const next = b.action === "cancel" ? new Date().toISOString() : null;
    const { data, error } = await admin.from("erp_vector_approvals").update({ cancelled_at: next }).eq("id", aid).select(VECTOR_APPROVAL_SELECT).single();
    if (error || !data) return err("บันทึกไม่สำเร็จ", 500);
    await writeAudit(admin, { action: b.action === "cancel" ? "vector.approval_cancel" : "vector.approval_restore", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { name: f.name, approval_id: aid, changes: auditDiff({ cancelled_at: c.cancelled_at }, { cancelled_at: next }) } });
    return NextResponse.json({ data: view(data as unknown as Row, false), error: null });
  }

  if (b.action === "send-line") {
    if (c.cancelled_at) return err("ลิงก์นี้ถูกยกเลิกแล้ว");
    if (new Date(c.expires_at).getTime() < Date.now()) return err("ลิงก์หมดอายุแล้ว — สร้างลิงก์ใหม่");
    const lt = await lineTargets(admin, id);
    if (!lt.users.length) return err("ร้านลูกค้าของไฟล์นี้ยังไม่ได้ผูกไลน์ — ผูกที่ศูนย์ไลน์บริษัทก่อน หรือคัดลอกลิงก์ส่งเอง");
    if (!lt.token) return err("ยังไม่ได้ตั้งบอทไลน์บริษัท — ตั้งที่ /admin/line ก่อน");
    const url = vectorApprovalUrl(signVectorApproval(c.id, new Date(c.expires_at)));
    const text = `แบบงาน "${(c.title as string | null) || f.name}" พร้อมให้ตรวจแล้วค่ะ\nกดดูและอนุมัติ/ขอแก้ได้ที่ลิงก์นี้\n${url}${c.pin_hash ? "\n(ต้องใส่รหัสที่ทีมงานแจ้ง)" : ""}`;
    let sent = 0;
    const errors: string[] = [];
    for (const u of lt.users) {
      const r = await linePushRaw(lt.token, u, [{ type: "text", text }]);
      if (r.ok) sent++; else errors.push(r.error ?? "ส่งไม่สำเร็จ");
    }
    if (sent) await admin.from("erp_vector_approvals").update({ sent_line_at: new Date().toISOString(), sent_line_by_name: actor.name }).eq("id", aid);
    await writeAudit(admin, { action: "vector.approval_send_line", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { name: f.name, approval_id: aid, sent, failed: errors.length } });
    if (!sent) return err(`ส่งไลน์ไม่สำเร็จ: ${errors[0] ?? ""}`, 502);
    return NextResponse.json({ data: { sent }, error: null });
  }
  return err("ไม่รู้จักคำสั่ง");
}
