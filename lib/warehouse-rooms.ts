/**
 * คลัง 3D — ห้องตัวอย่างทั้งห้อง วางลง "ร่าง" ทีเดียว (2026-12-26 · เจ้าของเลือก "ผังห้องเย็บจากรูปจริง แบบ B")
 *   ใช้กับร่างเท่านั้น (ปุ่ม "ห้องตัวอย่าง" ข้างปุ่มทดลองวางผัง) — ผังจริงไม่เปลี่ยนจนกว่าจะกด "ใช้ผังนี้จริง"
 *   ของเดิมในชั้น: ชั้นวาง/ตู้/โต๊ะ = ย้ายไปที่พัก (ของข้างในอยู่ครบ) · ของที่พักไม่ได้ (โคม ราวกั้น ของบนโต๊ะ ติดผนัง) = ไม่อยู่ในร่าง
 *   โครงเดิม: ผนัง เสา ประตู ช่องโล่ง คงไว้ · หน้าต่าง + บันไดในชั้นนี้ แทนด้วยของห้อง (บันไดของชั้นล่างเป็นของชั้นล่าง ไม่แตะ)
 *   เพิ่มห้องใหม่ = เพิ่มรายการใน WH_ROOMS ที่เดียว · หมุน r ตามกติกา lib/warehouse-presets · คู่มือ docs/warehouse-layout-3d.md
 */
import { MOUNT_KIND, WH_CAT_BY_KEY, CEIL_H, type SeatKind } from "@/lib/warehouse-catalog";
import { canParkItem, cleanItem, cleanPart, cleanZone, ITEM_DEF, itemFits, parkSpot, partFits, type WhFloorItem, type WhFloorPart, type WhFloorSnapshot, type WhItemKind, type WhRack } from "@/lib/warehouse-layout";

/** k = รหัสในคลังวัตถุ หรือชนิดวัตถุเดิม · cx/cy = จุดกลาง (ม.) · w/d/h = ขนาดเอง (ก่อนหมุน) · on = วางบนโต๊ะสูงเท่านี้ */
type RoomPiece = { k: string; cx: number; cy: number; r?: number; w?: number; d?: number; h?: number; on?: number; c?: string; seat?: SeatKind };
type RoomWindow = { side: "n" | "w" | "e"; at: number; len: number };
export type WhRoom = { key: string; th: string; en: string; w: number; d: number; pieces: RoomPiece[]; windows: RoomWindow[]; /** เสาตามรูป (มุมซ้ายบน · 0.4 ม.) — ใส่เฉพาะชั้นที่ยังไม่มีเสา */ columns?: { x: number; y: number }[]; stairwell?: { x: number; y: number; w: number; d: number; th: string; en: string } };

const WALK = "mc-walk", FLAT = "desk-sewing", T82 = 0.82;
const sew = (cx: number, cy: number, r: number, k = FLAT): RoomPiece => ({ k, cx, cy, r, seat: "plastic" });
const table = (cx: number, cy: number, w: number, d: number, h: number): RoomPiece => ({ k: "wh-receive", cx, cy, w, d, h, c: "#CDBF9F" });
const pile = (cx: number, cy: number, on: number, c: string, w = 0.5, d = 0.35, h = 0.2): RoomPiece => ({ k: "dt-pile", cx, cy, on, c, w, d, h });
const carton = (cx: number, cy: number, c = "#E8E4D8", h = 0.45): RoomPiece => ({ k: "wh-carton", cx, cy, c, h });

export const WH_ROOMS: WhRoom[] = [
  // วางจากรูปถ่ายโรงงาน 5 รูป (2026-12-26) — ระยะกะจากรูป ไม่ใช่ค่าที่วัดจริง
  { key: "sewing-8x24", th: "ห้องเย็บกระเป๋า (ตามรูปจริง)", en: "Bag sewing room (from photos)", w: 8, d: 24,
    windows: [{ side: "n", at: 1.7, len: 1.6 }, { side: "n", at: 5, len: 1.6 }, { side: "e", at: 1.6, len: 2 }, { side: "e", at: 6.3, len: 2 }, { side: "e", at: 12.4, len: 2.2 }, { side: "e", at: 16.9, len: 2 }],
    columns: [{ x: 7.6, y: 4.2 }, { x: 7.6, y: 10.7 }, { x: 7.6, y: 15.6 }],
    stairwell: { x: 0, y: 7.7, w: 3, d: 4, th: "ช่องบันได (ตามรูป)", en: "Stairwell (from photos)" },
    pieces: [
      ...[1.1, 2.75, 4.4].flatMap((y, j) => [0.75, 2.3, 4.5, 6.1].map((x, i) => sew(x, y, 2, (i + j) % 4 === 3 ? "mc-cylinder" : (i + j) % 4 === 1 ? WALK : FLAT))),
      sew(0.95, 6.6, 2, WALK), sew(2.45, 6.6, 2, WALK), sew(4.6, 6.3, 1), sew(7.1, 6.55, 1), sew(7.1, 7.95, 1),
      { k: "mc-pattern", cx: 5.5, cy: 8.45, r: 3, seat: "plastic" },
      { k: "mc-gluebench", cx: 4.5, cy: 10.1, seat: "none" }, { k: "mc-gluebench", cx: 4.6, cy: 11.4, r: 2, seat: "none" },
      sew(3.3, 13.3, 2, WALK), sew(2, 13.3, 0, WALK), sew(1.1, 18.95, 1), sew(1.1, 20.35, 1),
      table(6.85, 10.6, 1.2, 2.4, T82), table(6.85, 13, 1.2, 2.4, T82), { k: "wh-dryrack", cx: 7.55, cy: 15.15 },
      table(2.6, 16.6, 2, 1.2, 0.8), table(2.6, 17.8, 2, 1.2, 0.8), table(7.2, 17.55, 1.2, 1.9, 0.8), table(7.2, 19.45, 1.2, 1.9, 0.8),
      ...[17.1, 17.7, 18.3, 19.1].map((y): RoomPiece => ({ k: "mc-handpress", cx: 7.2, cy: y, r: 1, on: 0.8 })),
      { k: "shelf-steel", cx: 4.55, cy: 23.7, w: 1.7, d: 0.5, r: 2 }, { k: "wh-rollpile", cx: 1.75, cy: 23.2 },
      pile(2, 16.6, 0.8, "#4F7A45", 0.5, 0.35, 0.3), pile(2.9, 16.7, 0.8, "#5D8A4A", 0.5, 0.35, 0.3), pile(2.7, 17.9, 0.8, "#E9DFA8", 0.8, 0.55, 0.06),
      pile(6.85, 13.4, T82, "#7F9A80", 0.9, 1.2, 0.24), pile(6.85, 9.9, T82, "#EEEEEC", 0.7, 0.5, 0.18), pile(6.85, 11.1, T82, "#A6273A", 0.7, 0.4, 0.06),
      ...([[5.4, 13.3, "#D9C59A"], [5.4, 13.85, "#D9C59A"], [4.7, 13.5, "#D9C59A"], [4.7, 14.25, "#CFA066"], [5.6, 14.75, "#C23A4D"], [4.8, 16.4], [4.8, 17.1], [5.5, 17.1], [4.7, 18.8], [5.4, 19.2], [4.5, 20.4], [5.3, 20.8], [3.7, 20.7], [5.8, 9.75], [5.8, 11.3, "#C9476F"], [3.45, 5.5]] as [number, number, string?][]).map(([x, y, c]) => carton(x, y, c)),
      { k: "ut-fan-stand", cx: 4.05, cy: 12.4, c: "#7FC3DF" }, { k: "ut-fan-stand", cx: 5.9, cy: 15.9, c: "#4FA866" }, { k: "ut-fan-stand", cx: 4, cy: 17.2, c: "#67B7C4" }, { k: "ut-fan-stand", cx: 5.7, cy: 7.1, c: "#E4E4E0" },
      { k: "ut-aircooler", cx: 0.5, cy: 17, r: 3 }, { k: "ut-fan-ceil", cx: 4.3, cy: 4 }, { k: "ut-fan-ceil", cx: 4.3, cy: 16.5 },
      ...[2.6, 6].flatMap((x) => Array.from({ length: 8 }, (_, i): RoomPiece => ({ k: "lamp_rail", cx: x, cy: 0.8 + 2.75 * (i + 0.5), r: 1 }))),
      { k: "railing", cx: 1.55, cy: 7.65, w: 3.1, c: "#3B3B39" }, { k: "railing", cx: 3.05, cy: 9.75, w: 3.9, r: 1, c: "#3B3B39" },
    ] },
];
/** ห้องตัวอย่างที่ใส่ชั้นนี้ได้ (พื้นที่ใหญ่พอ) */
export const roomsFor = (W: number, D: number) => WH_ROOMS.filter((r) => W >= r.w - 0.01 && D >= r.d - 0.01);

const r3 = (v: number) => Math.round(v * 1000) / 1000;
function pieceItem(p: RoomPiece, floorId: string, id: string): WhFloorItem {
  const cat = WH_CAT_BY_KEY[p.k], def = ITEM_DEF[p.k as WhItemKind], base = cat ?? def, rot = (p.r ?? 0) % 4, odd = rot % 2 === 1;
  const w = p.w ?? base.w, d = p.d ?? base.d, h = p.h ?? base.h, fw = odd ? d : w, fd = odd ? w : d;
  const elev = p.on ?? (cat?.mount === "ceiling" ? CEIL_H - h : def?.light?.elev ?? 0);
  return { ...cleanItem({ kind: cat ? MOUNT_KIND[cat.mount] : (p.k as WhItemKind), pos_x: p.cx - fw / 2, pos_y: p.cy - fd / 2, width: fw, depth: fd, height: h, elev: r3(elev), rot,
    color: (p.c ?? base.color).toUpperCase(), levels: cat?.lv?.[2] ?? 1, bins: 1, ref: cat?.key ?? null, bin_cfg: p.seat ? { seat: p.seat } : null }), id, floor_id: floorId };
}

export type RoomResult = { snapshot: WhFloorSnapshot; placed: number; skipped: number; parked: number; left: number };
/**
 * วางห้องลงผังร่าง · skipped = ชิ้นที่ชนผนัง/เสา/ประตูเดิม (ไม่วาง) · parked = ของเดิมที่ไปที่พัก · left = ของเดิมที่ไม่อยู่ในร่าง
 * ช่องบันไดที่มาจากชั้นล่างไม่นับว่าชน (ห้องวาดตามรูป บันไดชั้นล่างอาจยังวาดไม่ตรง) — ผู้เรียกใช้ roomOverHole เตือนเอง
 */
export function applyRoom(real: WhFloorSnapshot, room: WhRoom, W: number, D: number, floorId: string, id: () => string, t: (th: string, en: string) => string): RoomResult {
  const parkedNow: { id: string; pos_x: number; pos_y: number; width: number; depth: number }[] = [...real.racks, ...(real.items ?? [])].filter((x) => x.parked);
  let parked = 0, left = 0, skipped = 0;
  const park = <X extends WhRack | WhFloorItem>(x: X): X => {
    if (x.parked) return x;
    const s = parkSpot(x.width, x.depth, parkedNow, W, D), n = { ...x, parked: true, pos_x: s.x, pos_y: s.y }; parkedNow.push(n); parked++; return n;
  };
  const racks = real.racks.map(park), old = (real.items ?? []).filter((x) => { const ok = !!x.parked || canParkItem(x); if (!ok) left++; return ok; }).map(park);
  const parts: WhFloorPart[] = real.parts.filter((p) => p.kind !== "window" && p.kind !== "stairs");
  if (!parts.some((p) => p.kind === "column")) for (const c of room.columns ?? []) {
    const p: WhFloorPart = { ...cleanPart({ kind: "column", pos_x: c.x, pos_y: c.y, width: 0.4, depth: 0.4 }), id: id(), floor_id: floorId };
    if (partFits(p, parts, [], W, D)) parts.push(p); else skipped++;
  }
  for (const w of room.windows) {
    const horiz = w.side === "n", p: WhFloorPart = { ...cleanPart({ kind: "window", style: "sliding", pos_x: horiz ? w.at : w.side === "w" ? -0.2 : W, pos_y: horiz ? -0.2 : w.at, width: horiz ? w.len : 0.2, depth: horiz ? 0.2 : w.len, sill_h: 0.95, height: 1.5 }), id: id(), floor_id: floorId };
    if (partFits(p, parts, [], W, D)) parts.push(p); else skipped++;
  }
  const items: WhFloorItem[] = [];
  for (const p of room.pieces) { const x = pieceItem(p, floorId, id()); if (itemFits(x, items, [], parts, W, D)) items.push(x); else skipped++; }
  const s = room.stairwell, zones = [...real.zones];
  if (s) zones.push({ ...cleanZone({ kind: "nogo", label: t(s.th, s.en), pos_x: s.x, pos_y: s.y, width: s.w, depth: s.d }), id: id(), floor_id: floorId });
  return { snapshot: { racks, zones, parts, items: [...old, ...items] }, placed: items.length, skipped, parked, left };
}
/** ของตั้งพื้นที่อยู่บนช่องบันไดของชั้นล่าง (บันไดในระบบวาดไม่ตรงกับห้อง) */
export function roomOverHole(items: WhFloorItem[], holes: { pos_x: number; pos_y: number; width: number; depth: number }[]): number {
  return items.filter((x) => !x.parked && x.elev < 0.1 && holes.some((h) => x.pos_x < h.pos_x + h.width && x.pos_x + x.width > h.pos_x && x.pos_y < h.pos_y + h.depth && x.pos_y + x.depth > h.pos_y)).length;
}
