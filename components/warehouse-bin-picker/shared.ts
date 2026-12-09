"use client";

/**
 * ส่วนเบาของตัวเลือกช่องจากผังคลัง 3D — ไม่ดึงตัววาด 3D มาด้วย (หน้าที่แค่มีปุ่ม "ช่องถัดไป" ไม่หนักขึ้น)
 *   loadWarehouseLayout   โหลดผังคลัง (จำไว้ 1 นาที ใช้ร่วมกับป๊อป)
 *   findNextUncountedBin  ช่องถัดไปที่ยังไม่นับของคลังนี้ (ข้อเสนอ 4)
 *   useCountDiffRule      เกณฑ์ "ต่างมาก" จำต่อคน (ใช้ร่วม: ป๊อปเลือกช่อง + แผงนับสต๊อกในหน้าผังคลัง)
 * ป๊อปเต็ม = ./index (WarehouseBinPickerModal)
 */
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { binCountStatus, cleanDiffRule, COUNT_DIFF_DEFAULT, type CountDiffRule, type WhCountLineLite, type WhLayoutResponse, type WhLayoutTree } from "@/lib/warehouse-layout";
import { floorSpots, nextUncounted, zoneFloors, type BinSpot } from "@/lib/warehouse-bin-picker";

let cache: { at: number; p: Promise<WhLayoutResponse> } | null = null;
export function loadWarehouseLayout(force = false): Promise<WhLayoutResponse> {
  if (!force && cache && Date.now() - cache.at < 60_000) return cache.p;
  const p = apiFetch("/api/inventory/layout").then(async (res) => {
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || "โหลดผังคลังไม่ได้ ลองใหม่อีกครั้ง");
    return j as WhLayoutResponse;
  });
  cache = { at: Date.now(), p };
  p.catch(() => { if (cache?.p === p) cache = null; });
  return p;
}

/** หน้าที่โหลดผังไว้แล้ว (หรือหน้าทดลองข้อมูลจำลอง) ส่งให้ใช้ต่อได้เลย ไม่ต้องโหลดซ้ำ */
export function primeWarehouseLayout(d: WhLayoutResponse) { cache = { at: Date.now(), p: Promise.resolve(d) }; }

export const layoutTreeOf = (d: WhLayoutResponse): WhLayoutTree => ({ sites: d.sites, buildings: d.buildings, floors: d.floors, racks: d.racks, zones: d.zones, parts: d.parts ?? [], items: d.items ?? [] });

/** ทุกช่องของคลัง (ทุกชั้น) เรียงตามเดินนับ */
export function zoneSpots(tree: WhLayoutTree, warehouseId?: string | null): BinSpot[] {
  return zoneFloors(tree, warehouseId).flatMap((f) => floorSpots(tree, f.building, f.floor, warehouseId));
}

/** ช่องถัดไปที่ยังไม่นับ · total 0 = คลังนี้ยังไม่มีบนผัง · code null + total > 0 = นับครบแล้ว */
/** holders = เฉพาะที่เก็บในส่วนนับของฉัน (ปุ่ม "ส่วนของฉัน") · ไม่ส่ง/ว่าง = ทุกช่องของคลัง */
export async function findNextUncountedBin(o: { warehouseId?: string | null; lines: WhCountLineLite[]; current?: string | null; rule?: CountDiffRule; holders?: string[] | null }): Promise<{ code: string | null; total: number; left: number }> {
  const tree = layoutTreeOf(await loadWarehouseLayout());
  const only = o.holders?.length ? new Set(o.holders) : null;
  const spots = zoneSpots(tree, o.warehouseId).filter((s) => !only || only.has(s.holder.id));
  const status = binCountStatus(o.lines, { rule: o.rule });
  const left = spots.filter((s) => !status.has(s.code.toUpperCase())).length;
  return { code: nextUncounted(spots, status, o.current)?.code ?? null, total: spots.length, left };
}

export function useCountDiffRule(): [CountDiffRule, (v: CountDiffRule) => void] {
  return useUserPref<CountDiffRule>("stock_count_diff_rule", COUNT_DIFF_DEFAULT, cleanDiffRule);
}
