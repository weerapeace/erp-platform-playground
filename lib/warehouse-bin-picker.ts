/**
 * กติกาตัวเลือกช่องจากผังคลัง 3D (pure · ใช้ทั้งป๊อป components/warehouse-bin-picker และเทสต์)
 *   เจ้าของเลือก 2026-12-07 (สเปกนับสต๊อก ข้อ 1 + ภาคผนวก B · แบบ A + ข้อเสนอ 1-5)
 *   - floorSpots     ทุกช่องของชั้น เรียงตามทางเดินนับ (ที่เก็บ → ระดับล่างขึ้นบน → ช่องซ้ายไปขวา)
 *   - goodsAt        ของในช่อง: วางตรง + ในกล่อง + ผลนับรอบนี้ (รูป ชื่อ ยอดล่าสุด)
 *   - binFill        ช่องเต็ม/ใกล้เต็ม (ข้อเสนอ 3): ปริมาตรกล่อง ≥ 90% หรือมีสินค้าเกิน 3 ชนิด · ไม่ต้องกรอกอะไรเพิ่ม
 *   - emptySpots     ช่องว่าง (เสนอให้วางสินค้าใหม่) · เรียงช่องใกล้ช่องปัจจุบันก่อน
 *   - nextUncounted  ช่องถัดไปที่ยังไม่นับ (ข้อเสนอ 4)
 *   - searchSpots    ค้นสินค้า → ช่องที่มีสินค้านั้น (ไฮไลต์ในผัง)
 * สีสถานะรอบนับ (ยังไม่นับ/กำลังนับ/นับแล้ว/ต่างมาก) ใช้ binCountStatus ใน lib/warehouse-layout ตัวเดียวกับหน้าผังคลัง
 */
import {
  holdersOfFloor, holderBinsAt, holderBinCode, holderIdOf, rackLevelHeights,
  type WhBinCountStatus, type WhBinItem, type WhBox, type WhBuilding, type WhCountLineLite, type WhFloor, type WhHolder, type WhLayoutTree,
} from "./warehouse-layout";

export type BinSpot = { code: string; holder: WhHolder; level: number; bin: number; floorId: string };
type TreeLite = Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">;

const up = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();

/** ชั้นที่มีที่เก็บของโซนสต็อกนี้ · ไม่ส่งโซน หรือโซนนี้ยังไม่มีบนผัง = ทุกชั้นที่มีที่เก็บ */
export function zoneFloors(tree: TreeLite, warehouseId?: string | null): { floor: WhFloor; building: WhBuilding; zoneMatch: boolean }[] {
  const all = tree.floors.map((f) => ({ floor: f, building: tree.buildings.find((b) => b.id === f.building_id)! }))
    .filter((x) => x.building && holdersOfFloor(tree, x.floor.id).length > 0);
  const mine = warehouseId ? all.filter((x) => holdersOfFloor(tree, x.floor.id).some((h) => h.warehouse_id === warehouseId)) : [];
  return (mine.length ? mine : all).map((x) => ({ ...x, zoneMatch: mine.length > 0 }));
}

/** ทุกช่องของชั้น เรียงตามเดินนับ · ส่งโซน = เฉพาะที่เก็บของโซนนั้น (ถ้าโซนนั้นมีบนชั้นนี้) */
export function floorSpots(tree: TreeLite, building: Pick<WhBuilding, "code">, floor: Pick<WhFloor, "id" | "name">, warehouseId?: string | null): BinSpot[] {
  const prefix = `${building.code}-${floor.name}-`;
  let hs = holdersOfFloor(tree, floor.id);
  if (warehouseId && hs.some((h) => h.warehouse_id === warehouseId)) hs = hs.filter((h) => h.warehouse_id === warehouseId);
  const out: BinSpot[] = [];
  for (const h of hs)
    for (let level = 1; level <= h.levels; level++)
      for (let bin = 1; bin <= holderBinsAt(h, level); bin++) out.push({ code: holderBinCode(prefix, h, level, bin), holder: h, level, bin, floorId: floor.id });
  return out;
}

export type BinGoods = { key: string; code: string; name: string; qty: number; unit?: string | null; image_url?: string | null; source: "bin" | "box" | "count"; by?: string | null };

const inBin = (s: BinSpot) => (it: Pick<WhBinItem, "rack_id" | "item_id" | "level" | "bin">) => holderIdOf(it) === s.holder.id && it.level === s.level && it.bin === s.bin;
const boxInBin = (s: BinSpot) => (b: Pick<WhBox, "rack_id" | "level" | "bin">) => b.rack_id === s.holder.id && b.level === s.level && b.bin === s.bin;

/** ของในช่อง: วางตรง → ในกล่อง → ผลนับรอบนี้ที่ช่องนี้ (ยอดที่นับ = ยอดล่าสุด) */
export function goodsAt(s: BinSpot, binItems: WhBinItem[], boxes: WhBox[], lines: (WhCountLineLite & { product_name?: string | null })[] = []): BinGoods[] {
  const out: BinGoods[] = [];
  for (const it of binItems.filter(inBin(s))) out.push({ key: `b:${it.id}`, code: it.code, name: it.name, qty: Number(it.qty) || 0, unit: it.unit, image_url: it.image_url, source: "bin" });
  for (const b of boxes.filter(boxInBin(s))) for (const [i, l] of (b.contents ?? []).entries()) out.push({ key: `x:${b.id}:${i}`, code: l.code, name: `${l.name} (กล่อง ${b.code})`, qty: Number(l.qty) || 0, unit: l.unit, image_url: l.image_url, source: "box" });
  const code = up(s.code);
  for (const [i, l] of lines.entries()) {
    if (up(l.location_code) !== code || l.counted_qty == null) continue;
    out.push({ key: `c:${l.product_id ?? l.new_item_id ?? i}`, code: l.product_sku ?? "-", name: l.product_name ?? "", qty: Number(l.counted_qty) || 0, source: "count", by: l.counted_by ? l.counted_by.split("@")[0] : null });
  }
  return out;
}

/** เกณฑ์ช่องเต็ม (ข้อเสนอ 3) */
export const FILL_RULE = { fullPct: 90, nearPct: 70, maxKinds: 3 } as const;
export type BinFill = { kinds: number; volPct: number | null; state: "ok" | "near" | "full" };

/** ปริมาตรช่อง (ลบ.ม.) — เฉพาะชั้นวาง (ตู้ไม่มีขนาดช่องแยก) */
function binVolume(s: BinSpot, tree: Pick<WhLayoutTree, "racks">): number | null {
  if (s.holder.kind !== "rack") return null;
  const r = tree.racks.find((x) => x.id === s.holder.id);
  if (!r) return null;
  const along = r.width >= r.depth;
  const len = (along ? r.width : r.depth) / Math.max(1, r.bins), other = along ? r.depth : r.width;
  const h = rackLevelHeights(r)[s.level - 1] ?? 0;
  const v = len * other * h;
  return v > 0 ? v : null;
}

/** ช่องเต็มไหม: กล่องกินที่ ≥ 90% หรือสินค้าเกิน 3 ชนิด = เต็ม · ≥ 70% หรือครบ 3 ชนิด = ใกล้เต็ม
 *  ของที่ไม่อยู่ในกล่องไม่มีขนาด → คิดจากจำนวนชนิดอย่างเดียว */
export function binFill(s: BinSpot, tree: Pick<WhLayoutTree, "racks">, binItems: WhBinItem[], boxes: WhBox[], lines: WhCountLineLite[] = []): BinFill {
  const kinds = new Set<string>();
  for (const g of goodsAt(s, binItems, boxes, lines)) if (g.qty > 0) kinds.add(up(g.code));
  const vol = binVolume(s, tree);
  const used = boxes.filter(boxInBin(s)).reduce((sum, b) => sum + (b.w_cm * b.d_cm * b.h_cm) / 1e6, 0);
  const volPct = vol && used > 0 ? Math.round((used / vol) * 100) : null;
  const state = (volPct ?? 0) >= FILL_RULE.fullPct || kinds.size > FILL_RULE.maxKinds ? "full"
    : (volPct ?? 0) >= FILL_RULE.nearPct || kinds.size === FILL_RULE.maxKinds ? "near" : "ok";
  return { kinds: kinds.size, volPct, state };
}

/** ช่องว่างจริง: ไม่มีของวาง ไม่มีกล่อง ไม่มีผลนับรอบนี้ (ยอด > 0) · เรียง ที่เก็บเดียวกับช่องปัจจุบันก่อน แล้วตามลำดับเดินนับ */
export function emptySpots(spots: BinSpot[], binItems: WhBinItem[], boxes: WhBox[], lines: WhCountLineLite[] = [], current?: string | null): BinSpot[] {
  const used = new Set<string>();
  for (const l of lines) if (l.location_code && Number(l.counted_qty) > 0) used.add(up(l.location_code));
  const free = spots.filter((s) => !used.has(up(s.code)) && !binItems.some(inBin(s)) && !boxes.some(boxInBin(s)));
  const cur = current ? spots.find((s) => up(s.code) === up(current)) : undefined;
  if (!cur) return free;
  const idx = (s: BinSpot) => spots.indexOf(s);
  return [...free].sort((a, b) => Number(b.holder.id === cur.holder.id) - Number(a.holder.id === cur.holder.id) || Math.abs(idx(a) - idx(cur)) - Math.abs(idx(b) - idx(cur)));
}

/** ช่องถัดไปที่ยังไม่นับ (ไม่นับซ้ำช่องที่คนอื่นกำลังนับ) · หลังช่องปัจจุบันก่อน หมดแล้ววนกลับต้น · นับครบ = null */
export function nextUncounted(spots: BinSpot[], status: Map<string, WhBinCountStatus>, current?: string | null): BinSpot | null {
  if (!spots.length) return null;
  const at = current ? spots.findIndex((s) => up(s.code) === up(current)) : -1;
  for (let i = 1; i <= spots.length; i++) {
    const s = spots[(at + i + spots.length) % spots.length];
    if (at >= 0 && s === spots[at]) continue;
    if (!status.has(up(s.code))) return s;
  }
  return null;
}

/** ค้นสินค้า (รหัส/ชื่อ) → ช่องที่มีสินค้านั้น (ของในช่อง + กล่อง + ผลนับรอบนี้) */
export function searchSpots(spots: BinSpot[], q: string, binItems: WhBinItem[], boxes: WhBox[], lines: (WhCountLineLite & { product_name?: string | null })[] = []): BinSpot[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hit = (code: string, name: string) => { const t = `${code} ${name}`.toLowerCase(); return words.every((w) => t.includes(w)); };
  return spots.filter((s) => goodsAt(s, binItems, boxes, lines).some((g) => hit(g.code, g.name)));
}
