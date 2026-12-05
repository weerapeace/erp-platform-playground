/**
 * ค่าธรรมเนียมแยกแพลตฟอร์ม "ช่วงก่อนหน้า" (ยาวเท่ากัน) — GET /api/platform-profit/fees?from=&to=&platform_id=&brand_id= (สิทธิ์ platform_orders.view)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.2 · ข้อเสนอ 6): แท็บ "ค่าธรรมเนียมแยกตามแพลตฟอร์ม" เทียบ ▲▼ กับช่วงก่อน
 *   ช่วงปัจจุบันคิดจากแถวต่อร้านของ /api/platform-profit อยู่แล้ว (หน้าเว็บรวมเอง) → API นี้คิดแค่ช่วงก่อน · ไม่โหลดต้นทุน (ไม่มีตัวเลขต้นทุน/กำไร)
 *   โหลดเฉพาะตอนเปิดแท็บ · สูตร = lib/order-profit-calc ตัวเดียวกัน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { aggregateProfit } from "@/lib/order-profit-calc";
import { computeProfit, parseProfitFilters, previousRange } from "@/lib/platform-profit-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const f = parseProfitFilters(new URL(request.url).searchParams);
  const prev = previousRange(f.from, f.to);
  const admin = supabaseAdmin();
  try {
    const { rows } = await computeProfit(admin, { ...f, ...prev }, { withCost: false });
    const platforms = aggregateProfit(rows, (r) => r.platform).map((g) => ({
      key: g.key, orders: g.orders, sales: g.sales, ded: g.ded, dedReal: g.dedReal, salesReal: g.salesReal, byCat: g.byCat,
      feeReal: g.feeReal, feeEst: g.feeEst, feeUnknown: g.feeUnknown, feePending: g.feePending, feePartial: g.feePartial, dedEst: g.dedEst,
      otherPrice: g.otherPrice, otherUnexplained: g.otherUnexplained,
    }));
    return NextResponse.json({ prev, platforms, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/platform-profit/fees]", e);
    return NextResponse.json({ error: "โหลดช่วงก่อนหน้าไม่สำเร็จ" }, { status: 503 });
  }
}
