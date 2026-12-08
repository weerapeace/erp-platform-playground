/**
 * POST /api/debt-cards/[id]/unpay — ยกเลิกการจ่ายบัตร / หนี้อื่นที่บันทึกไป (คืนยอดค้าง)
 * body { amount, restore_paid_date? } → หักออกจาก "จ่ายแล้ว" · คืนวันที่จ่ายเดิม · สถานะคิดใหม่ (กติกา lib/debt-cards reverseCardPayment)
 *
 * ใช้ที่: ยกเลิกการตัดยอดจากสลิป (/payconfirm · lib/payconfirm-server) — คู่กับ POST /api/debt-cards/[id]/pay
 * สิทธิ์ loan_contracts.edit (เหมือนปุ่มจ่าย) · audit ทุกครั้ง (ก่อน/หลัง) · กันกดซ้อนแบบเดียวกับ /pay
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { reverseCardPayment } from "@/lib/debt-cards";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.edit");
  if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ data: null, error: "ไม่พบบัตรนี้" }, { status: 404 });

  let body: { amount?: unknown; restore_paid_date?: unknown; reason?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }

  const admin = supabaseAdmin();
  const { data: row, error: readErr } = await admin.from("debt_cards")
    .select("id, card_name, statement_balance, paid_amount, paid_date, status, is_active").eq("id", id).maybeSingle();
  if (readErr) return NextResponse.json({ data: null, error: "โหลดข้อมูลบัตรไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  if (!row) return NextResponse.json({ data: null, error: "ไม่พบบัตรนี้" }, { status: 404 });

  const restore = typeof body.restore_paid_date === "string" && body.restore_paid_date ? body.restore_paid_date : null;
  const r = reverseCardPayment(row, Number(body.amount), restore);
  if (!r.ok) return NextResponse.json({ data: null, error: r.error }, { status: 400 });

  const { data: upd, error } = await admin.from("debt_cards")
    .update({ ...r.patch, updated_at: new Date().toISOString() })
    .eq("id", id).filter("paid_amount", row.paid_amount == null ? "is" : "eq", row.paid_amount ?? null).select("id");
  if (error) return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  if (!upd?.length) return NextResponse.json({ data: null, error: "มีคนบันทึกบัตรนี้พร้อมกัน — โหลดหน้าใหม่แล้วลองอีกครั้ง" }, { status: 409 });

  const before = { paid_amount: row.paid_amount, paid_date: row.paid_date, status: row.status };
  await writeAuditFor(request, admin, {
    action: "unpay", entityType: "debt_cards", entityId: id,
    metadata: {
      what: "ยกเลิกการจ่ายบัตร/หนี้ (คืนยอดค้าง)", card: row.card_name, amount: Number(body.amount),
      reason: typeof body.reason === "string" ? body.reason.slice(0, 300) : null,
      before, after: r.patch, changes: auditDiff(before, r.patch),
    },
  });
  return NextResponse.json({ data: r.patch, error: null });
}
