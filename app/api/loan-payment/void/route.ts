/**
 * POST /api/loan-payment/void — ยกเลิกใบจ่ายเงินกู้ 1 ใบ (คืนยอดงวดผ่อน)
 * body { payment_id, reason? } → loan_payments.is_active = false
 *   trigger trg_loan_payments_after → loan_contract_reallocate ตัดยอดเข้างวดใหม่ทั้งสัญญา (ใบนี้ไม่ถูกนับ = งวดกลับเป็นค้าง)
 *   ไม่ลบแถวจริง (เก็บประวัติ · กู้คืนได้ที่ฐานข้อมูล)
 *
 * ใช้ที่: ยกเลิกการตัดยอดจากสลิป (/payconfirm · lib/payconfirm-server) — คู่กับ POST /api/loan-payment/record
 * สิทธิ์ loan_payments.create (คนที่บันทึกจ่ายได้ ยกเลิกใบที่บันทึกได้) · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_payments.create");
  if (denied) return denied;

  let body: { payment_id?: unknown; reason?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const id = typeof body.payment_id === "string" ? body.payment_id : "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบใบจ่ายนี้" }, { status: 404 });

  const admin = supabaseAdmin();
  const { data: row, error: readErr } = await admin.from("loan_payments")
    .select("id, loan_contract_id, total_paid, payment_date, is_active").eq("id", id).maybeSingle();
  if (readErr) return NextResponse.json({ error: "โหลดใบจ่ายไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  if (!row) return NextResponse.json({ error: "ไม่พบใบจ่ายนี้" }, { status: 404 });
  if (row.is_active === false) return NextResponse.json({ ok: true, already: true, error: null });

  const { error } = await admin.from("loan_payments").update({ is_active: false }).eq("id", id).eq("is_active", true);
  if (error) return NextResponse.json({ error: "ยกเลิกใบจ่ายไม่สำเร็จ: " + error.message }, { status: 500 });

  await writeAuditFor(request, admin, {
    action: "loan_payment.void", entityType: "loan_payments", entityId: id,
    metadata: {
      what: "ยกเลิกใบจ่ายเงินกู้ (คืนยอดงวดผ่อน)", contract_id: row.loan_contract_id, amount: row.total_paid, payment_date: row.payment_date,
      reason: typeof body.reason === "string" ? body.reason.slice(0, 300) : null,
      changes: auditDiff({ is_active: true }, { is_active: false }),
    },
  });
  return NextResponse.json({ ok: true, error: null });
}
