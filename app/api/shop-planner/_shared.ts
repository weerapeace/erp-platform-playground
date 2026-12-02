/** 🛋️ แอปจัดร้าน — ของใช้ร่วมของ API /api/shop-planner/* */
import { NextResponse } from "next/server";
import { areaStats, cleanPlanData, planSummary } from "@/lib/shop-planner";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** แถวรายการผัง: ตัด data ผังเต็มออก เหลือสรุป (ขนาดห้อง · จำนวนชิ้น · ราคารวม) ให้หน้ารายการเบา */
export function planListRow(row: Record<string, unknown>) {
  const { data, ...rest } = row;
  const c = cleanPlanData(data);
  const room = c.ok ? c.data.room : { w: 0, d: 0, h: 0 };
  const sum = c.ok ? planSummary(c.data) : { totalQty: 0, totalPrice: 0 };
  return { ...rest, room, item_count: c.ok ? c.data.items.length : 0, total_price: sum.totalPrice, area: c.ok ? areaStats(c.data).room : 0 };
}
export const LIB_COLS = "id, name, model_ref, model_name, w, d, h, color, model_color, levels, price, created_by, updated_by, created_at, updated_at, deleted_at";
