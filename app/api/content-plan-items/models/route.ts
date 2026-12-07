/**
 * 📌 รุ่นสินค้า: ยอดขาย 30 วัน + สต็อก + มีแผนโปรโมทหรือยัง (กล่อง "รุ่นที่ยังไม่มีแผน" ในหน้าวางแผน)
 *
 * GET /api/content-plan-items/models?from=YYYY-MM-DD&to=YYYY-MM-DD&brand_id=&sort=best|slow|stock&without_plan=1&limit=15
 *     → { rows, window_days, total_models }   (ไม่มีต้นทุน/ราคาทุน — ดูได้ทุกคนที่เห็นงาน creative)
 *
 * ของกลาง: lib/model-sales-stock-server (ตัวเดียวกับเครื่องมือ AI model_sales_stock / models_without_plan) · guardApi tasks.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isDateKey } from "@/lib/content-plan-items";
import { loadModelSalesStock, type ModelSort } from "@/lib/model-sales-stock-server";
import { bkkToday } from "@/lib/content-plan-items-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const today = bkkToday();
  const from = isDateKey(sp.get("from")) ? (sp.get("from") as string) : today;
  const to = isDateKey(sp.get("to")) ? (sp.get("to") as string) : from;
  const sortRaw = sp.get("sort");
  const sort: ModelSort = sortRaw === "slow" || sortRaw === "stock" ? sortRaw : "best";
  try {
    const r = await loadModelSalesStock(supabaseAdmin(), {
      brandId: sp.get("brand_id") || null, sort, limit: Number(sp.get("limit")) || 15,
      planFrom: from, planTo: to < from ? from : to, withoutPlanOnly: sp.get("without_plan") === "1",
    });
    return NextResponse.json({ rows: r.rows, window_days: r.window_days, total_models: r.total_models, error: null });
  } catch {
    return NextResponse.json({ rows: [], window_days: 30, total_models: 0, error: "โหลดยอดขาย/สต็อกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
