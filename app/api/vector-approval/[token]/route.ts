/**
 * Vector Editor เซสชัน 11 — หน้าลูกค้า (ไม่ต้องล็อกอิน · ตรวจด้วยโทเคน HMAC ในลิงก์)
 *   GET              → ข้อมูลลิงก์ (ชื่องาน · หมายเหตุ · สถานะ · ต้องใส่รหัสไหม) — ใส่รหัสผ่าน header x-pin
 *   GET ?img=1       → รูปตัวอย่าง (PNG จาก Drive · ไม่เก็บแคช) — ต้องผ่านรหัสเหมือนกัน (?pin=)
 *   POST { decision:"approve"|"changes", name, comment, pin } → บันทึกผลครั้งเดียว (ตอบแล้วแก้ไม่ได้ ต้องให้ทีมส่งลิงก์ใหม่)
 *     อนุมัติ → สถานะงานของไฟล์เป็น "ลูกค้ายืนยันแล้ว" (ของกลาง job-status) · ทุกผล → audit log
 *   ลิงก์หมดอายุ / ยกเลิก / ไฟล์ถูกลบ → 410 พร้อมข้อความภาษาคน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import { driveAccessToken } from "@/lib/google-drive";
import { VECTOR_APPROVAL_SELECT, pinOk, verifyVectorApproval } from "@/lib/vector-editor/approval-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ token: string }> };
type Row = { id: string; file_id: string; mockup_version_id: string | null; title: string | null; note: string | null; status: string; customer_name: string | null; customer_comment: string | null; decided_at: string | null; expires_at: string; pin_hash: string | null; watermark: boolean; allow_download: boolean; view_count: number; cancelled_at: string | null };
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status, headers: { "Cache-Control": "no-store" } });

async function load(token: string) {
  const v = verifyVectorApproval(token);
  if (!v) return { e: err("ลิงก์นี้หมดอายุหรือไม่ถูกต้อง — ขอลิงก์ใหม่จากทีมงาน", 410) };
  const admin = supabaseAdmin();
  const { data } = await admin.from("erp_vector_approvals").select(VECTOR_APPROVAL_SELECT).eq("id", v.id).maybeSingle();
  const r = data as unknown as Row | null;
  if (!r || r.cancelled_at) return { e: err("ลิงก์นี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากทีมงาน", 410) };
  const { data: f } = await admin.from("erp_vector_files").select("id, name, deleted_at, job_status").eq("id", r.file_id).maybeSingle();
  const file = f as { id: string; name: string; deleted_at: string | null; job_status: string | null } | null;
  if (!file || file.deleted_at) return { e: err("งานนี้ไม่เปิดให้ดูแล้ว — ติดต่อทีมงาน", 410) };
  return { admin, r, file };
}

export async function GET(request: NextRequest, { params }: Params): Promise<Response> {
  const { token } = await params;
  const x = await load(token);
  if ("e" in x) return x.e!;
  const { admin, r, file } = x;
  const sp = request.nextUrl.searchParams;
  const pin = request.headers.get("x-pin") ?? sp.get("pin");
  if (!pinOk(r.pin_hash, pin)) return NextResponse.json({ data: { needPin: true, title: r.title || "แบบงาน" }, error: null }, { headers: { "Cache-Control": "no-store" } });

  if (sp.get("img") === "1") {
    if (!r.mockup_version_id) return err("ไม่มีรูปตัวอย่าง", 404);
    const { data: mv } = await admin.from("erp_vector_file_versions").select("drive_file_id").eq("id", r.mockup_version_id).maybeSingle();
    const did = (mv as { drive_file_id: string } | null)?.drive_file_id;
    if (!did) return err("ไม่มีรูปตัวอย่าง", 404);
    const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(did)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${await driveAccessToken()}` } });
    if (!dl.ok || !dl.body) return err("โหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
    return new Response(dl.body, { headers: {
      "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": r.allow_download ? `inline; filename="design.png"` : "inline",
    } });
  }

  await admin.from("erp_vector_approvals").update({ view_count: (r.view_count ?? 0) + 1, last_viewed_at: new Date().toISOString() }).eq("id", r.id);
  return NextResponse.json({ data: {
    needPin: false, title: r.title || file.name, note: r.note, status: r.status, customer_name: r.customer_name, customer_comment: r.customer_comment,
    decided_at: r.decided_at, expires_at: r.expires_at, watermark: r.watermark, allow_download: r.allow_download,
  }, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, { params }: Params): Promise<Response> {
  const { token } = await params;
  const x = await load(token);
  if ("e" in x) return x.e!;
  const { admin, r, file } = x;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  if (!pinOk(r.pin_hash, b.pin)) return err("รหัสไม่ถูกต้อง", 403);
  if (r.status !== "pending") return err("ตอบลิงก์นี้ไปแล้ว — ถ้าต้องการเปลี่ยน ติดต่อทีมงานให้ส่งลิงก์ใหม่", 409);
  const decision = b.decision === "approve" ? "approved" : b.decision === "changes" ? "changes" : null;
  if (!decision) return err("เลือก อนุมัติ หรือ ขอแก้");
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const comment = typeof b.comment === "string" ? b.comment.trim().slice(0, 2000) : "";
  if (decision === "changes" && !comment) return err("บอกสิ่งที่อยากให้แก้ด้วยนะคะ");
  const now = new Date().toISOString();
  // ตอบได้ครั้งเดียว: อัปเดตเฉพาะตอนยัง pending (กันกดซ้ำพร้อมกัน)
  const { data: upd } = await admin.from("erp_vector_approvals").update({ status: decision, customer_name: name || null, customer_comment: comment || null, decided_at: now }).eq("id", r.id).eq("status", "pending").select("id").maybeSingle();
  if (!upd) return err("ตอบลิงก์นี้ไปแล้ว", 409);
  await writeAudit(admin, { action: decision === "approved" ? "vector.approval_approved" : "vector.approval_changes", entityType: "erp_vector_files", entityId: file.id, actorId: null, actorName: `ลูกค้า${name ? ` (${name})` : ""}`,
    metadata: { name: file.name, approval_id: r.id, comment: comment || null, changes: auditDiff({ status: "pending" }, { status: decision }) } }).catch(() => {});
  if (decision === "approved" && file.job_status !== "production" && file.job_status !== "confirmed") {
    await admin.from("erp_vector_files").update({ job_status: "confirmed", job_status_at: now, job_status_by_name: `ลูกค้า${name ? ` (${name})` : ""}` }).eq("id", file.id);
    await writeAudit(admin, { action: "vector.job_status", entityType: "erp_vector_files", entityId: file.id, actorId: null, actorName: "ลูกค้า (ลิงก์อนุมัติ)",
      metadata: { name: file.name, changes: [{ field: "job_status", old: file.job_status, new: "confirmed" }] } }).catch(() => {});
  }
  return NextResponse.json({ data: { status: decision }, error: null }, { headers: { "Cache-Control": "no-store" } });
}
