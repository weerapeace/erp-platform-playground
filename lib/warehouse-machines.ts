/**
 * 🪡 เครื่องจักรในผัง 3D (2026-12-26) — เก้าอี้ของเครื่อง · วางเป็นแถว · เปลี่ยนชนิด (ตัวคำนวณล้วน)
 *   เก้าอี้ = ส่วนหนึ่งของเครื่อง (bin_cfg.seat) ไม่ใช่ของแยกชิ้น → ย้าย/หมุน/ก๊อป/พลิก/ลบ ไปกับเครื่องเสมอ
 *   null (ของที่วางก่อนมีฟีเจอร์นี้) = ไม่วาดเก้าอี้ · "none" = เจ้าของเลือกยืนทำ
 */
import { catSeatable, MOUNT_KIND, WH_CAT_BY_KEY, WH_CATALOG, type SeatKind } from "@/lib/warehouse-catalog";
import { canPlace, isRaisedWallItem, itemBaseSize, itemBlockers, itemFits, rotatePieces, structureBlockers, type WhFloorItem, type WhFloorPart } from "@/lib/warehouse-layout";

export const MACHINES = WH_CATALOG.filter((c) => c.cat === "machine" && c.mount !== "desk");
export const isMachine = (ref: unknown): ref is string => typeof ref === "string" && MACHINES.some((c) => c.key === ref);
/** แถวละ/จำนวนแถวสูงสุด · ช่องข้างเครื่อง · ช่องระหว่างแถว (นั่ง = ถอยเก้าอี้ลุกได้) */
export const ROW_MAX = 20, ROWS_MAX = 5, SIDE_GAP = 0.1;
export const rowAisle = (seat: SeatKind | null | undefined) => (seat && seat !== "none" ? 0.8 : 0.6);
export type RowSpec = { n: number; rows: number };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** กรอบรวมของแถว (ก่อนหมุน) */
export const rowSize = (w: number, d: number, r: RowSpec, seat?: SeatKind | null) => ({ w: r3(w * r.n + SIDE_GAP * (r.n - 1)), d: r3(d * r.rows + rowAisle(seat) * (r.rows - 1)) });
/** ที่ของแต่ละเครื่องในกรอบ หลังหมุน rot (มุมกรอบ = 0,0) */
export function rowPieces(w: number, d: number, r: RowSpec, rot: number, seat?: SeatKind | null) {
  const s = rowSize(w, d, r, seat), list: { pos_x: number; pos_y: number; width: number; depth: number; rot: number }[] = [];
  for (let j = 0; j < r.rows; j++) for (let i = 0; i < r.n; i++) list.push({ pos_x: r3(i * (w + SIDE_GAP)), pos_y: r3(j * (d + rowAisle(seat))), width: w, depth: d, rot: 0 });
  return rotatePieces(list, s.w, s.d, rot).pieces;
}

/** ที่ตั้งเก้าอี้หน้าเครื่อง (พิกัดผัง) · ไม่มีเก้าอี้ = null */
export function seatRect(it: Pick<WhFloorItem, "kind" | "pos_x" | "pos_y" | "width" | "depth" | "rot" | "ref" | "bin_cfg">) {
  const k = it.bin_cfg?.seat; if (!k || k === "none" || !catSeatable(it.ref)) return null;
  const D = 0.55, W = Math.min(0.5, itemBaseSize(it as WhFloorItem).w), cx = it.pos_x + it.width / 2, cy = it.pos_y + it.depth / 2;
  if (it.rot === 1) return { pos_x: it.pos_x - D, pos_y: cy - W / 2, width: D, depth: W };
  if (it.rot === 2) return { pos_x: cx - W / 2, pos_y: it.pos_y - D, width: W, depth: D };
  if (it.rot === 3) return { pos_x: it.pos_x + it.width, pos_y: cy - W / 2, width: D, depth: W };
  return { pos_x: cx - W / 2, pos_y: it.pos_y + it.depth, width: W, depth: D };
}
/** เก้าอี้ชนของอื่น/ผนัง/ออกนอกพื้น (เตือนอย่างเดียว ไม่ห้ามวาง) */
export function seatBlocked(it: WhFloorItem, items: WhFloorItem[], racks: { pos_x: number; pos_y: number; width: number; depth: number }[], parts: WhFloorPart[], W: number, D: number): boolean {
  const r = seatRect(it); if (!r) return false;
  return !canPlace(r, [...racks, ...structureBlockers(parts, W, D), ...itemBlockers(items.filter((x) => x.id !== it.id && x.elev < 1.2 && !isRaisedWallItem(x)))], W, D);
}

/** เปลี่ยนเป็นเครื่องอื่น: อยู่ที่เดิม หันทางเดิม ขนาดจริงของเครื่องใหม่ · ที่ไม่พอ = ขยับหาไม่เกิน 0.6 ม. · ไม่มีที่ = null */
export function swapMachine(it: WhFloorItem, key: string, items: WhFloorItem[], racks: { pos_x: number; pos_y: number; width: number; depth: number }[], parts: WhFloorPart[], W: number, D: number): WhFloorItem | null {
  const c = WH_CAT_BY_KEY[key]; if (!isMachine(key)) return null;
  const odd = it.rot % 2 === 1, width = odd ? c.d : c.w, depth = odd ? c.w : c.d, old = it.ref ? WH_CAT_BY_KEY[it.ref] : undefined;
  const seat: SeatKind = it.bin_cfg?.seat ?? (c.seat ? "back" : "none");
  // สีที่ตั้งเองคงไว้ · สีเดิมของเครื่องเก่า = ใช้สีของเครื่องใหม่
  const color = it.color && old && it.color.toUpperCase() !== old.color.toUpperCase() ? it.color : c.color.toUpperCase();
  const base: WhFloorItem = { ...it, kind: MOUNT_KIND[c.mount], ref: key, width, depth, height: c.h, elev: 0, color, levels: 1, bins: 1, bin_cfg: { seat, ...(it.bin_cfg?.who ? { who: it.bin_cfg.who } : {}) } };
  const x0 = it.pos_x + (it.width - width) / 2, y0 = it.pos_y + (it.depth - depth) / 2, tries: [number, number][] = [];
  for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) tries.push([a / 10, b / 10]);
  tries.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  for (const [dx, dy] of tries) { const n = { ...base, pos_x: r3(x0 + dx), pos_y: r3(y0 + dy) }; if (n.pos_x >= 0 && n.pos_y >= 0 && itemFits(n, items, racks, parts, W, D)) return n; }
  return null;
}
