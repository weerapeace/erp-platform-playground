/**
 * วาดผนัง/ราวกั้นเป็นกล่อง (ผังโกดัง 3D · เจ้าของเลือกแบบ A + ข้อเสนอ 1-5 · 2026-12-29)
 * ลากมุมถึงมุม → 4 ด้าน · ด้านที่ทับผนังรอบตึก/ผนังเดิม = ใช้ของเดิม (ไม่สร้างซ้อน) · ใส่ประตูให้ได้ 1 ด้าน
 * ฟังก์ชันล้วน ไม่แตะจอ/ฐานข้อมูล — ภาพตัวอย่างตอนลากกับของที่บันทึกจริงใช้ผลลัพธ์ชุดเดียวกัน
 */
import { PART_DEFAULT, WALL_T, type DoorSwing } from "./warehouse-layout";

type Rect = { pos_x: number; pos_y: number; width: number; depth: number };
export const BOX_SIDES = ["n", "s", "w", "e"] as const;
export type BoxSide = (typeof BOX_SIDES)[number];
/** ด้านที่สั้นกว่านี้ = ยังไม่นับเป็นกล่อง (วาดเป็นเส้นตรงแทน) */
export const BOX_MIN = 0.5;
/** ประตูที่ใส่ให้: ปกติ 1 ม. · ด้านสั้น ย่อได้ถึง 0.7 ม. */
const DOOR_W = PART_DEFAULT.door.w, DOOR_MIN = 0.7, DOOR_EDGE = 0.1;
const E = 1e-6;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export type BoxPiece = { side: BoxSide; rect: Rect };
export type BoxPlan = {
  /** แนวกึ่งกลางผนัง 4 ด้าน (หลังดูดเข้าผนังเดิมแล้ว) */
  x0: number; y0: number; x1: number; y1: number;
  w: number; d: number; area: number;
  /** ชิ้นใหม่ที่ต้องสร้าง */
  pieces: BoxPiece[];
  /** ด้านที่มีของเดิมอยู่แล้วทั้งด้าน */
  shared: BoxSide[];
};
const isH = (s: BoxSide) => s === "n" || s === "s";

/**
 * @param lines ผนัง (หรือราวกั้น) เดิมบนชั้นนี้ที่ใช้ร่วมได้
 * @param t ความหนาของที่วาด · tol ใกล้ของเดิมแค่ไหนถึงถือว่าแนวเดียวกัน (ม.)
 */
export function planBox(a: { x: number; y: number }, b: { x: number; y: number }, o: { W: number; D: number; t: number; lines: Rect[]; tol?: number }): BoxPlan | null {
  const { W, D, t, lines } = o, tol = Math.min(0.3, Math.max(0.1, o.tol ?? 0.15));
  if (Math.abs(a.x - b.x) < BOX_MIN - E || Math.abs(a.y - b.y) < BOX_MIN - E) return null;
  const at: Record<BoxSide, number> = { w: Math.min(a.x, b.x), e: Math.max(a.x, b.x), n: Math.min(a.y, b.y), s: Math.max(a.y, b.y) };
  const raw = { ...at }, edge: Partial<Record<BoxSide, boolean>> = {};
  // ชิด/เลยผนังรอบตึก → ใช้ผนังรอบตึก
  for (const [s, v, out] of [["w", 0, -1], ["n", 0, -1], ["e", W, 1], ["s", D, 1]] as const) if ((at[s] - v) * out >= -tol - E) { at[s] = v; edge[s] = true; }
  if (at.e - at.w < BOX_MIN - E || at.s - at.n < BOX_MIN - E) return null;
  // ผนังเดิมแนวเดียวกันที่ทาบด้านนี้อยู่ (ยาวเกินแค่มุม) → ขยับแนวไปตรงผนังนั้น
  const onSide = (s: BoxSide) => {
    const h = isH(s), lo = h ? raw.w : raw.n, hi = h ? raw.e : raw.s;
    return lines.filter((r) => (r.width >= r.depth) === h)
      .map((r) => ({ c: h ? r.pos_y + r.depth / 2 : r.pos_x + r.width / 2, th: h ? r.depth : r.width, a: h ? r.pos_x : r.pos_y, b: h ? r.pos_x + r.width : r.pos_y + r.depth }))
      .filter((l) => Math.abs(l.c - raw[s]) <= tol + E && Math.min(l.b, hi) - Math.max(l.a, lo) > WALL_T + E)
      .sort((p, q) => Math.abs(p.c - raw[s]) - Math.abs(q.c - raw[s]));
  };
  const cover: Record<BoxSide, { a: number; b: number; th: number }[]> = { n: [], s: [], w: [], e: [] };
  for (const s of BOX_SIDES) {
    if (edge[s]) continue;
    const l = onSide(s); if (!l.length) continue;
    at[s] = r3(l[0].c);
    cover[s] = l.filter((x) => Math.abs(x.c - l[0].c) < 0.05);
  }
  if (at.e - at.w < BOX_MIN - E || at.s - at.n < BOX_MIN - E) return null;
  const pieces: BoxPiece[] = [], shared: BoxSide[] = [];
  for (const s of BOX_SIDES) {
    if (edge[s]) { shared.push(s); continue; }
    const h = isH(s), p: BoxSide = h ? "w" : "n", q: BoxSide = h ? "e" : "s";
    // ปลายด้าน: ชิดผนังรอบตึก = ถึงขอบพื้น · ชนของเดิม = ถึงผิวของเดิม · มุมใหม่ = แนวนอนกินมุม แนวตั้งหยุดที่ผิว (ไม่ทับกัน)
    const end = (c: BoxSide, dir: 1 | -1) => {
      if (edge[c]) return at[c];
      const old = cover[c].find((v) => v.a <= at[s] + t / 2 + E && v.b >= at[s] - t / 2 - E);
      return at[c] - dir * (old ? old.th / 2 : h ? -t / 2 : t / 2);
    };
    let free: [number, number][] = [[end(p, -1), end(q, 1)]];
    for (const c of cover[s]) free = free.flatMap(([x, y]): [number, number][] => (c.b <= x + E || c.a >= y - E ? [[x, y]] : [[x, Math.min(y, c.a)], [Math.max(x, c.b), y]]));
    // ของเดิมที่ขวางเต็มความหนา: ที่ปลาย = หยุดที่ผิว (ไม่ทับมุมห้องเดิม) · กลางทาง = ราวกั้นเว้นช่วงผนังให้ (ผนังวาดผ่านได้เหมือนวาดเส้น)
    for (const r of lines) {
      const c0 = h ? r.pos_y : r.pos_x, c1 = c0 + (h ? r.depth : r.width), u = h ? r.pos_x : r.pos_y, v = u + (h ? r.width : r.depth);
      if (c0 > at[s] - t / 2 + 0.01 || c1 < at[s] + t / 2 - 0.01) continue;
      free = free.flatMap(([x, y]): [number, number][] => {
        if (v <= x + E || u >= y - E) return [[x, y]];
        if (u <= x + E) return [[v, y]];
        if (v >= y - E) return [[x, u]];
        return t < WALL_T - E ? [[x, u], [v, y]] : [[x, y]];
      });
    }
    free = free.filter(([x, y]) => y - x >= Math.max(0.2, t) - E);
    if (!free.length) { shared.push(s); continue; }
    for (const [x, y] of free) pieces.push({ side: s, rect: h ? { pos_x: r3(x), pos_y: r3(at[s] - t / 2), width: r3(y - x), depth: t } : { pos_x: r3(at[s] - t / 2), pos_y: r3(x), width: t, depth: r3(y - x) } });
  }
  const w = r3(at.e - at.w), d = r3(at.s - at.n);
  return { x0: at.w, y0: at.n, x1: at.e, y1: at.s, w, d, area: Math.round(w * d * 10) / 10, pieces, shared };
}

/** ประตูกลางผนังใหม่ที่ยาวสุดของด้านนั้น · ด้านนั้นใช้ผนังเดิม/สั้นเกิน = null · ทิศแนะนำ: เปิดเข้าห้องก่อน แล้วค่อยเปิดออก */
export function boxDoor(plan: BoxPlan, side: BoxSide): { rect: Rect; swings: DoorSwing[] } | null {
  const h = isH(side), len = (r: Rect) => (h ? r.width : r.depth);
  const wall = plan.pieces.filter((p) => p.side === side).map((p) => p.rect).sort((a, b) => len(b) - len(a))[0];
  if (!wall) return null;
  const L = Math.min(DOOR_W, Math.floor((len(wall) - WALL_T * 2 - DOOR_EDGE) * 10 + E) / 10);
  if (L < DOOR_MIN - E) return null;
  const from = r3((h ? wall.pos_x : wall.pos_y) + (len(wall) - L) / 2);
  return { rect: h ? { ...wall, pos_x: from, width: L } : { ...wall, pos_y: from, depth: L }, swings: side === "n" || side === "w" ? ["in1", "out1"] : ["out1", "in1"] };
}
