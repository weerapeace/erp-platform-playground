/**
 * GET /api/payconfirm/payables — รายการต้องจ่ายทั้งหมดที่จับคู่กับสลิปได้ (ป๊อป "ดูบิลค้างทั้งหมด")
 *   ใช้ตัวคิดเดียวกับหน้ากระแสเงินสด (lib/cashflow-server loadCashflow) → ยอดตรงกัน
 *   คืนเฉพาะแหล่งในทะเบียน PAY_TARGETS (lib/payconfirm) · สิทธิ์ cashflow.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadPayables } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  try {
    const events = await loadPayables(supabaseAdmin());
    const rows = events
      .map((e) => ({ id: e.id, source: e.source, ref: e.ref, party: e.party, amount: e.amount, date: e.date, href: e.href ?? null, companyId: e.companyId ?? null }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return NextResponse.json({ rows, error: null });
  } catch {
    return NextResponse.json({ rows: [], error: "โหลดรายการต้องจ่ายไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
