/**
 * ความพร้อมวัตถุดิบของทุกใบสั่งผลิต — /api/mo/material-readiness  (เฟส 1 ของโมดูล "เตรียมของ")
 * GET → { summary, mos[], missing[] }
 *   • mos[]     = ใบสั่งผลิตที่ยังไม่จบ + % ความพร้อม + สถานะ (พร้อม/กำลังเตรียม/รอของ/ติดของหลัก)
 *   • missing[] = อันดับวัตถุดิบที่ขาด (รวมทุกใบ) → รู้ว่าควรซื้ออะไรก่อน
 *   • summary   = ตัวเลขหัวแดชบอร์ด
 * ระดับความสำคัญมาจาก material_groups.criticality (critical / required / consumable)
 *   - critical ไม่ครบ = "ติดของหลัก" (ผลิตไม่ได้) · consumable ไม่นับใน % (ของสิ้นเปลือง)
 * ของกลาง: guardApi(products.view) + supabaseAdmin
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadMaterialReadiness } from "@/lib/mo-material-readiness-server";

export type { Criticality, ReadinessLine, ReadinessMo, Incoming, MissingRow } from "@/lib/mo-material-readiness-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const r = await loadMaterialReadiness(supabaseAdmin());
  return NextResponse.json({ ...r, error: null });
}
