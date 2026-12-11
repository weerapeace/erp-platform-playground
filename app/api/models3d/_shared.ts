/** คลังโมเดล 3D กลาง — ของใช้ร่วมของ API /api/models3d/* (ราคา · ที่ใช้ · ของตัวเอง) */
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { usesFromPlans, type Model3dUse } from "@/lib/models3d";

export const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Admin = ReturnType<typeof supabaseAdmin>;

/** ราคาเห็นเฉพาะคนมีสิทธิ์ดูผังจัดร้าน (กติกาเดียวกับแอปจัดร้าน) */
export async function priceAccess(request: NextRequest) {
  const [view, edit] = await Promise.all([apiCan(request, "shop_planner.view"), apiCan(request, "shop_planner.edit")]);
  return { view, edit };
}
export function stripPrice<T extends Record<string, unknown>>(row: T, canView: boolean): T {
  if (canView) return row;
  const { price: _p, ...rest } = row; void _p;
  return rest as T;
}

/** ที่ใช้ของแต่ละไฟล์โมเดล: แผนร้าน + ชั้นในคลัง 3D (นับสดจากข้อมูลจริงทุกครั้ง) */
export async function usesOf(admin: Admin, refs: string[]): Promise<Map<string, Model3dUse[]>> {
  const set = new Set(refs.filter(Boolean));
  const out = new Map<string, Model3dUse[]>();
  if (!set.size) return out;
  const [plans, items] = await Promise.all([
    admin.from("shop_plans").select("id, name, data").is("deleted_at", null).limit(2000),
    admin.from("erp_wh_floor_items").select("ref, floor_id").eq("kind", "model").in("ref", [...set]).is("deleted_at", null).limit(5000),
  ]);
  for (const [r, list] of usesFromPlans((plans.data ?? []) as { id: string; name: string; data: unknown }[], set)) out.set(r, list);
  const rows = (items.data ?? []) as { ref: string; floor_id: string }[];
  if (rows.length) {
    const fids = [...new Set(rows.map((x) => x.floor_id))];
    const { data: floors } = await admin.from("erp_wh_floors").select("id, name, building_id, erp_wh_buildings(name, site_id)").in("id", fids);
    const fm = new Map(((floors ?? []) as unknown as { id: string; name: string; building_id: string; erp_wh_buildings: { name: string; site_id: string } | null }[]).map((f) => [f.id, f]));
    const seen = new Set<string>();
    for (const x of rows) {
      const k = `${x.ref}|${x.floor_id}`; if (seen.has(k)) continue; seen.add(k);
      const f = fm.get(x.floor_id); if (!f) continue;
      const b = f.erp_wh_buildings;
      const list = out.get(x.ref) ?? [];
      list.push({ kind: "warehouse", id: f.id, label: `${b?.name ?? ""} · ${f.name}`.trim(), href: `/inventory/layout?site=${b?.site_id ?? ""}&b=${f.building_id}&f=${f.id}` });
      out.set(x.ref, list);
    }
  }
  return out;
}
