/**
 * 🪞 พลิกตึก / พลิกชั้น แบบกระจก (2026-12-26 · เจ้าของเลือก "พลิกตึก แบบ A + ข้อเสนอ 1, 3, 4") — คู่มือ docs/warehouse-layout-3d.md
 *   axis "x" = สลับซ้าย-ขวา · "y" = สลับหน้า-หลัง · พลิกซ้ำแกนเดิม = กลับที่เดิม
 *   พลิกตำแหน่งและทิศของทุกชิ้น · ไม่แตะ id รหัส ของในช่อง และแผนก (ของอยู่ชั้นวางเดิม ช่องเดิม)
 *   ⚠️ เพิ่มช่องข้อมูลที่มีซ้าย/ขวา/ทิศในผังเมื่อไหร่ ต้องมาเพิ่มที่นี่ด้วย
 */
import { doorEdge, floorNeighbor, normAng, partsOnFloor, partStyle, rectsOverlap, stairFlights, stairGeom, stairRoomDoor, upperStairClash,
  type DoorSwing, type StairCfg, type WheelCfg, type WhFloor, type WhFloorItem, type WhFloorPart, type WhFloorZone, type WhLayoutTree, type WhRack } from "@/lib/warehouse-layout";
import type { StackAlign } from "@/lib/warehouse-stack";
import type { FlowStep } from "@/lib/warehouse-flow";
import { stepRot } from "@/lib/warehouse-flow-station";

export type MirrorAxis = "x" | "y";
export const isMirrorAxis = (v: unknown): v is MirrorAxis => v === "x" || v === "y";
type Size = { width: number; depth: number };
type Rect = Size & { pos_x: number; pos_y: number };
const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
const spot = <T extends Rect>(r: T, s: Size, ax: MirrorAxis): T => (ax === "x" ? { ...r, pos_x: r3(s.width - r.pos_x - r.width) } : { ...r, pos_y: r3(s.depth - r.pos_y - r.depth) });

/** ทิศ (rot ทีละ 90° + มุมเอียงของชิ้นติดล้อ): สลับซ้าย-ขวา = -θ · สลับหน้า-หลัง = 180-θ */
function turn(rot: number, ang: number, ax: MirrorAxis): { rot: number; ang: number; swap: boolean } {
  const t = Math.round(((((ax === "x" ? 0 : 180) - rot * 90 - ang) % 360) + 360) % 360 * 10) / 10;
  const k = Math.floor(t / 90) % 4;
  return { rot: k, ang: normAng(t - k * 90), swap: (k - rot) % 2 !== 0 };
}
function posed<T extends Rect & { rot?: number; wheels?: WheelCfg | null }>(p: T, s: Size, ax: MirrorAxis): T {
  const at = spot(p, s, ax), t = turn(p.rot ?? 0, p.wheels?.ang ?? 0, ax);
  const out = t.swap ? { ...at, pos_x: r3(at.pos_x + p.width / 2 - p.depth / 2), pos_y: r3(at.pos_y + p.depth / 2 - p.width / 2), width: p.depth, depth: p.width } : at;
  if (p.rot != null) out.rot = t.rot;
  if (p.wheels) {
    const { ang: _a, home, ...rest } = p.wheels; void _a;
    out.wheels = { ...rest, ...(t.ang ? { ang: t.ang } : {}) };
    if (home) {
      const h = posed({ pos_x: home.x, pos_y: home.y, width: home.w, depth: home.d, rot: home.rot ?? 0, wheels: { ang: home.ang ?? 0 } }, s, ax);
      out.wheels.home = { x: h.pos_x, y: h.pos_y, w: h.width, d: h.depth, ...(p.rot != null && h.rot ? { rot: h.rot } : {}), ...(h.wheels.ang ? { ang: h.wheels.ang } : {}) };
    }
  }
  return out;
}
const ALIGN: Record<MirrorAxis, Partial<Record<StackAlign, StackAlign>>> = { x: { left: "right", right: "left" }, y: { front: "back", back: "front" } };
const mirrorRack = (r: WhRack, s: Size, ax: MirrorAxis): WhRack => {
  const n = r.parked ? { ...r } : posed(r, s, ax);   // ที่พักข้างตึกไม่ใช่ส่วนของผัง — ไม่ขยับ
  return r.stack_align ? { ...n, stack_align: ALIGN[ax][r.stack_align] ?? r.stack_align } : n;
};
const mirrorItem = (x: WhFloorItem, s: Size, ax: MirrorAxis): WhFloorItem => (x.parked ? x : posed(x, s, ax));
function mirrorZone(z: WhFloorZone, s: Size, ax: MirrorAxis): WhFloorZone {
  const n = spot(z, s, ax), alongX = z.width >= z.depth;
  if (z.kind === "aisle" && (z.style === "fwd" || z.style === "back") && alongX === (ax === "x")) n.style = z.style === "fwd" ? "back" : "fwd";
  return n;
}
function mirrorStair(p: WhFloorPart, ax: MirrorAxis): StairCfg | null {
  const g = stairGeom(p), c: StairCfg = { ...(p.stair ?? {}) }, st = partStyle(p);
  if (g.vertical === (ax === "y")) { if (c.rev) delete c.rev; else c.rev = true; }   // พลิกตามแนวขึ้น = ขึ้นจากอีกฝั่ง
  if (st === "landing") c.turn = g.turn === "l" ? "r" : "l";                         // ซ้าย/ขวามองจากคนเดินขึ้น = สลับเสมอ
  const door = st === "landing" || st === "straight" ? stairRoomDoor(p) : null;
  if (door && door.side !== "end") c.doorSide = door.side === "l" ? "r" : "l";
  else if (door && c.doorPos != null && (door.flight.dir[0] === "x") !== (ax === "x")) c.doorPos = r3(1 - c.doorPos);
  return Object.keys(c).length ? c : null;
}
export function mirrorPart(p: WhFloorPart, s: Size, ax: MirrorAxis): WhFloorPart {
  const n = spot(p, s, ax);
  // สีผนังภายใน: a = ด้านเหนือ/ตะวันตก · b = ด้านใต้/ตะวันออก
  if (p.kind === "wall" && p.paint && (p.width >= p.depth) === (ax === "y")) n.paint = { ...(p.paint.b ? { a: p.paint.b } : {}), ...(p.paint.a ? { b: p.paint.a } : {}) };
  if (p.kind === "stairs") n.stair = mirrorStair(p, ax);
  if (p.kind === "door" && p.swing) {
    // พลิกตามแนวผนัง = บานพับย้ายข้าง · พลิกข้ามผนัง = เปิดอีกฝั่ง (ริมตึก "เข้าใน" ยังเข้าในเหมือนเดิม)
    const side = p.swing.slice(0, -1), hinge = p.swing.slice(-1), along = (p.width >= p.depth) === (ax === "x");
    n.swing = (along ? `${side}${hinge === "1" ? "2" : "1"}` : doorEdge(p, s.width, s.depth) ? p.swing : `${side === "in" ? "out" : "in"}${hinge}`) as DoorSwing;
  }
  return n;
}
function mirrorFloor(f: WhFloor, ax: MirrorAxis): WhFloor {
  const w = f.wall_paint; if (!w) return f;
  const [a, b] = ax === "x" ? (["e", "w"] as const) : (["n", "s"] as const), { [a]: wa, [b]: wb, ...rest } = w;
  return { ...f, wall_paint: { ...rest, ...(wb ? { [a]: wb } : {}), ...(wa ? { [b]: wa } : {}) } };
}

type Pieces = { floors: WhFloor[]; racks: WhRack[]; zones: WhFloorZone[]; parts: WhFloorPart[]; items: WhFloorItem[] };
/** พลิกทุกชิ้นในชุด (ชั้นทั้งหมดต้องเป็นของตึกขนาดเดียวกัน) */
export const mirrorPieces = <T extends Pieces>(t: T, s: Size, ax: MirrorAxis): T => ({
  ...t, floors: t.floors.map((f) => mirrorFloor(f, ax)), racks: t.racks.map((r) => mirrorRack(r, s, ax)), zones: t.zones.map((z) => mirrorZone(z, s, ax)),
  parts: t.parts.map((p) => mirrorPart(p, s, ax)), items: t.items.map((x) => mirrorItem(x, s, ax)),
});
/** พลิกตึกเดิม (floorId = null) หรือชั้นเดียว · พลิกชั้นเดียว: เสาที่ทะลุหลายชั้นอยู่ที่เดิม (ไม่งั้นชั้นอื่นเลื่อนตาม) */
export function mirrorTree(tree: WhLayoutTree, buildingId: string, floorId: string | null, ax: MirrorAxis): WhLayoutTree {
  const b = tree.buildings.find((v) => v.id === buildingId); if (!b) return tree;
  const ids = new Set(tree.floors.filter((f) => f.building_id === b.id && (!floorId || f.id === floorId)).map((f) => f.id));
  const on = <T extends { floor_id: string }>(list: T[], fn: (x: T) => T) => list.map((x) => (ids.has(x.floor_id) ? fn(x) : x));
  return {
    ...tree, floors: tree.floors.map((f) => (ids.has(f.id) ? mirrorFloor(f, ax) : f)),
    racks: on(tree.racks, (r) => mirrorRack(r, b, ax)), zones: on(tree.zones, (z) => mirrorZone(z, b, ax)),
    parts: on(tree.parts, (p) => (floorId && p.span ? p : mirrorPart(p, b, ax))), items: on(tree.items, (x) => mirrorItem(x, b, ax)),
  };
}
export type FloorClash = { /** ชั้นที่มีของทับ */ floor: string; what: "stairs" | "column"; name: string };
/** หลังพลิกชั้นเดียว: ของทับช่องบันได/เสาทะลุชั้นตรงไหนบ้าง (เตือน ไม่ห้าม) */
export function floorClashes(tree: WhLayoutTree, floorId: string): FloorClash[] {
  const out: FloorClash[] = [], me = tree.floors.find((f) => f.id === floorId); if (!me) return out;
  for (const lower of [floorNeighbor(tree, floorId, -1), me]) {
    const up = lower && floorNeighbor(tree, lower.id, 1); if (!lower || !up) continue;
    for (const p of tree.parts) if (p.floor_id === lower.id && p.kind === "stairs") { const n = upperStairClash(tree, lower.id, p); if (n) out.push({ floor: up.name, what: "stairs", name: n }); }
  }
  const cols = partsOnFloor(tree, floorId).filter((p) => p.kind === "column" && p.span);
  for (const r of tree.racks) if (r.floor_id === floorId && !r.parked && cols.some((c) => rectsOverlap(c, r))) out.push({ floor: me.name, what: "column", name: r.code });
  for (const x of tree.items) if (x.floor_id === floorId && !x.parked && !x.elev && cols.some((c) => rectsOverlap(c, x))) out.push({ floor: me.name, what: "column", name: x.label || "" });
  return out;
}
/** จุดงาน Workflow พลิกตามผัง (floors = ชั้นที่พลิก → ขนาดตึก) */
export function mirrorSteps(steps: FlowStep[], floors: Map<string, Size>, ax: MirrorAxis): FlowStep[] {
  return steps.map((s) => { const f = floors.get(s.floor_id); return f ? { ...spot(s, f, ax), rot: turn(stepRot(s, f), 0, ax).rot } : s; });
}
/** ทิศที่บันไดขึ้นไปถึง (ภาพตัวอย่าง) */
export const stairUp = (p: WhFloorPart) => { const f = stairFlights(p).flights; return f[f.length - 1]?.dir ?? "y+"; };
