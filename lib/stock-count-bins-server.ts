/**
 * ปิดรอบนับ → แผนอัปเดต "ของในช่อง" (⚠️ server เท่านั้น · supabaseAdmin)
 *   อ่านบรรทัดนับแบบครบเท่านั้น (strict — อ่านไม่ครบ = ไม่ทำแผน กันลบของในช่องผิด) + ผังจริง (แปลงรหัสช่อง) + ของในกล่อง
 *   กติกา pure: lib/stock-count-bins.ts · ฐานข้อมูล: erp_stock_count_apply_bins(p_bins)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { floorBinIndex, type WhBuilding, type WhFloor, type WhFloorItem, type WhRack, type WhBoxLine } from "@/lib/warehouse-layout";
import { binSyncPlan, holderKey, type BinPlanLine, type BinSpot } from "@/lib/stock-count-bins";

type Admin = ReturnType<typeof supabaseAdmin>;

export async function buildBinSyncPlan(admin: Admin, countId: string) {
  const lines = await fetchAllPages<BinPlanLine>((from, to) =>
    admin.from("erp_stock_count_lines").select("product_id, new_item_id, location_code, counted_qty").eq("count_id", countId).order("id").range(from, to), { strict: true });
  if (!lines.some((l) => l.location_code && l.counted_qty != null)) return { bins: [], unmapped: [], boxed: 0 };
  const [b, f, r, it, bx] = await Promise.all([
    admin.from("erp_wh_buildings").select("*").is("deleted_at", null),
    admin.from("erp_wh_floors").select("*").is("deleted_at", null),
    fetchAllPages<WhRack>((a, z) => admin.from("erp_wh_racks").select("*").is("deleted_at", null).order("id").range(a, z), { strict: true }),
    fetchAllPages<WhFloorItem & { parked?: boolean }>((a, z) => admin.from("erp_wh_floor_items").select("*").is("deleted_at", null).order("id").range(a, z), { strict: true }),
    fetchAllPages<{ rack_id: string | null; level: number | null; bin: number | null; contents: WhBoxLine[] | null }>((a, z) =>
      admin.from("erp_wh_boxes").select("rack_id, level, bin, contents").is("deleted_at", null).not("rack_id", "is", null).order("id").range(a, z), { strict: true }),
  ]);
  if (b.error || f.error) throw new Error("อ่านผังคลังไม่สำเร็จ");
  const tree = { racks: (r as WhRack[]).filter((x) => !x.parked), items: it.filter((x) => !x.parked) };
  const index = new Map<string, BinSpot>();
  for (const building of (b.data ?? []) as WhBuilding[])
    for (const floor of ((f.data ?? []) as WhFloor[]).filter((x) => x.building_id === building.id))
      for (const [code, hit] of floorBinIndex(tree, building, floor))
        index.set(code, { floor_id: hit.holder.floor_id, rack_id: hit.holder.kind === "rack" ? hit.holder.id : null, item_id: hit.holder.kind === "item" ? hit.holder.id : null, level: hit.level, bin: hit.bin });
  // ของในกล่องที่วางในช่อง (กล่องเก็บที่เก็บไว้ที่ rack_id = id ที่เก็บ ทั้งชั้นวางและตู้)
  const boxQty = new Map<string, number>();
  for (const x of bx) {
    if (!x.rack_id || !x.level || !x.bin) continue;
    for (const c of x.contents ?? []) if (c.sku_id) {
      const k = `${holderKey({ rack_id: x.rack_id, item_id: null, level: Number(x.level), bin: Number(x.bin) })}|${c.sku_id}`;
      boxQty.set(k, (boxQty.get(k) ?? 0) + (Number(c.qty) || 0));
    }
  }
  return binSyncPlan(lines, (code) => index.get(code) ?? null, boxQty);
}
