/**
 * ทาสีผนัง คลัง 3D (รอบ 4b · 2026-12-10 · เจ้าของเลือก "ทาสีผนัง · ข้อเสนอ 1-7")
 *   เก็บสีติดกับผนังแต่ละด้าน — ไม่ใช่โซนพื้น (kind paint) และไม่สร้างของกันเดิน
 *   - ผนังภายใน/เสา: คอลัมน์ `paint` ของ erp_wh_floor_parts → { a, b } (a = ด้านเหนือ/ตะวันตก · b = ด้านใต้/ตะวันออก · เสา = a ทุกด้าน)
 *   - ผนังรอบตึก: คอลัมน์ `wall_paint` ของ erp_wh_floors → { n|s|e|w: { i = ด้านในห้อง, o = ด้านนอกตึก } }
 *   ลวดลาย (กระเบื้อง/อิฐ/ไม้/ปูน) วาดจากโค้ดใน engine (ไม่โหลดไฟล์รูป)
 */
import type { WhFloor, WhFloorPart } from "@/lib/warehouse-layout";

export type PaintFinish = "paint" | "tile" | "brick" | "wood" | "concrete";
export const PAINT_FINISHES: { key: PaintFinish; th: string; en: string }[] = [
  { key: "paint", th: "สีทา", en: "Paint" },
  { key: "tile", th: "กระเบื้อง", en: "Tile" },
  { key: "brick", th: "อิฐโชว์", en: "Exposed brick" },
  { key: "wood", th: "ไม้", en: "Wood" },
  { key: "concrete", th: "ปูนเปลือย", en: "Bare concrete" },
];
/** สีพื้นฐาน (ข้อเสนอ: สีเร็ว) */
export const BASIC_PAINT = ["#FFFFFF", "#F5F0E6", "#E7E5E4", "#A8A29E", "#57534E", "#1F2937", "#FDE68A", "#FCA5A5", "#93C5FD", "#86EFAC", "#C4B5FD", "#B45309"];

/** สีด้านหนึ่ง: c = สี (สองสี = ครึ่งบน) · c2 = ครึ่งล่าง · sh = ความสูงเส้นแบ่ง (ม.) */
export type PaintSpec = { c: string; f?: PaintFinish; c2?: string; sh?: number };
export type PartPaint = { a?: PaintSpec; b?: PaintSpec };
export type PerimFace = "n" | "s" | "e" | "w";
export type FloorPaint = Partial<Record<PerimFace, { i?: PaintSpec; o?: PaintSpec }>>;
/** ด้านผนังที่คลิก: ผนังรอบตึก seg = "edge:n" ... face i/o · ผนังภายใน/เสา seg = id ชิ้น face a/b */
export type WallFace = { seg: string; face: "a" | "b" | "i" | "o" };

export const SPLIT_H = [0.3, 2.5] as const;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const FIN = new Set(PAINT_FINISHES.map((x) => x.key));

export function cleanPaintSpec(v: unknown): PaintSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.c !== "string" || !HEX.test(o.c)) return undefined;
  const out: PaintSpec = { c: o.c.toUpperCase() };
  if (typeof o.f === "string" && FIN.has(o.f as PaintFinish) && o.f !== "paint") out.f = o.f as PaintFinish;
  if (typeof o.c2 === "string" && HEX.test(o.c2)) {
    out.c2 = o.c2.toUpperCase();
    const sh = Number(o.sh);
    out.sh = Math.round(Math.min(SPLIT_H[1], Math.max(SPLIT_H[0], Number.isFinite(sh) ? sh : 1.0)) * 100) / 100;
  }
  return out;
}
export function cleanPartPaint(v: unknown): PartPaint | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, a = cleanPaintSpec(o.a), b = cleanPaintSpec(o.b);
  return a || b ? { ...(a ? { a } : {}), ...(b ? { b } : {}) } : null;
}
export function cleanFloorPaint(v: unknown): FloorPaint | null {
  if (!v || typeof v !== "object") return null;
  const out: FloorPaint = {};
  for (const s of ["n", "s", "e", "w"] as const) {
    const f = (v as Record<string, unknown>)[s] as Record<string, unknown> | undefined;
    if (!f || typeof f !== "object") continue;
    const i = cleanPaintSpec(f.i), o = cleanPaintSpec(f.o);
    if (i || o) out[s] = { ...(i ? { i } : {}), ...(o ? { o } : {}) };
  }
  return Object.keys(out).length ? out : null;
}

export const isPerim = (seg: string): seg is `edge:${PerimFace}` => seg.startsWith("edge:");
export const perimSide = (seg: string) => seg.slice(5) as PerimFace;
/** ผนังรอบตึก: ด้านใน = ฝั่งไหนของกล่องผนัง (a = ฝั่งค่าน้อย · b = ฝั่งค่ามาก) */
export const PERIM_INNER: Record<PerimFace, "a" | "b"> = { n: "b", s: "a", w: "b", e: "a" };

export function faceSpec(floor: Pick<WhFloor, "wall_paint"> | undefined, parts: Pick<WhFloorPart, "id" | "paint">[], f: WallFace): PaintSpec | undefined {
  if (isPerim(f.seg)) return floor?.wall_paint?.[perimSide(f.seg)]?.[f.face === "o" ? "o" : "i"];
  const p = parts.find((x) => x.id === f.seg);
  return p?.paint?.[f.face === "b" ? "b" : "a"];
}

/** ใส่สี (null = ล้างสี) ให้หลายด้านพร้อมกัน → คืน wall_paint ใหม่ของชั้น + paint ใหม่ของชิ้นที่เปลี่ยน */
export function applyPaint(floor: Pick<WhFloor, "wall_paint">, parts: Pick<WhFloorPart, "id" | "paint">[], faces: WallFace[], spec: PaintSpec | null): { wall_paint: FloorPaint | null; parts: Map<string, PartPaint | null> } {
  const wp: FloorPaint = JSON.parse(JSON.stringify(floor.wall_paint ?? {}));
  const pp = new Map<string, PartPaint>();
  for (const f of faces) {
    if (isPerim(f.seg)) {
      const s = perimSide(f.seg), k = f.face === "o" ? "o" : "i";
      const cur = { ...(wp[s] ?? {}) };
      if (spec) cur[k] = spec; else delete cur[k];
      if (cur.i || cur.o) wp[s] = cur; else delete wp[s];
    } else {
      const base = pp.get(f.seg) ?? { ...(parts.find((x) => x.id === f.seg)?.paint ?? {}) };
      const k = f.face === "b" ? "b" : "a";
      if (spec) base[k] = spec; else delete base[k];
      pp.set(f.seg, base);
    }
  }
  const out = new Map<string, PartPaint | null>();
  for (const [id, v] of pp) out.set(id, v.a || v.b ? v : null);
  return { wall_paint: Object.keys(wp).length ? wp : null, parts: out };
}

/** สีที่ใช้ในชั้นนี้ (ไม่ซ้ำ · เรียงตามที่ใช้บ่อย) */
export function usedPaintColors(floor: Pick<WhFloor, "wall_paint"> | undefined, parts: Pick<WhFloorPart, "paint">[]): string[] {
  const n = new Map<string, number>();
  const add = (s?: PaintSpec) => { if (!s) return; for (const c of [s.c, s.c2]) if (c) n.set(c, (n.get(c) ?? 0) + 1); };
  for (const v of Object.values(floor?.wall_paint ?? {})) { add(v?.i); add(v?.o); }
  for (const p of parts) { add(p.paint?.a); add(p.paint?.b); }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** ทั้งห้องในคลิกเดียว (ข้อเสนอ 1): ไล่พื้นที่ว่างจากด้านที่คลิก (ผนัง + ประตู/หน้าต่าง = ขอบห้อง) → ทุกด้านผนัง/เสาที่หันเข้าห้องนั้น */
export function roomFaces(parts: Pick<WhFloorPart, "id" | "kind" | "pos_x" | "pos_y" | "width" | "depth">[], W: number, D: number, start: WallFace, cell = 0.2): WallFace[] {
  const nx = Math.max(1, Math.ceil(W / cell)), ny = Math.max(1, Math.ceil(D / cell));
  const block = new Uint8Array(nx * ny);
  const walls = parts.filter((p) => p.kind === "wall" || p.kind === "door" || p.kind === "window" || p.kind === "column");
  const mark = (x0: number, y0: number, x1: number, y1: number) => {
    for (let j = Math.max(0, Math.floor(y0 / cell)); j < Math.min(ny, Math.ceil(y1 / cell)); j++)
      for (let i = Math.max(0, Math.floor(x0 / cell)); i < Math.min(nx, Math.ceil(x1 / cell)); i++) block[j * nx + i] = 1;
  };
  for (const p of walls) mark(p.pos_x, p.pos_y, p.pos_x + p.width, p.pos_y + p.depth);
  // จุดเริ่ม = ห่างจากด้านที่คลิกเข้าไปในห้อง 1 ช่อง
  const sp = facePoints(start, parts, W, D, cell)[0];
  if (!sp) return [start];
  const at = (x: number, y: number) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i >= 0 && j >= 0 && i < nx && j < ny ? j * nx + i : -1; };
  const seen = new Uint8Array(nx * ny);
  const s0 = at(sp.x, sp.y);
  if (s0 < 0 || block[s0]) return [start];
  const q = [s0]; seen[s0] = 1;
  while (q.length) {
    const k = q.pop()!, i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const m = b * nx + a;
      if (!seen[m] && !block[m]) { seen[m] = 1; q.push(m); }
    }
  }
  const inRoom = (f: WallFace) => facePoints(f, parts, W, D, cell).some((pt) => { const k = at(pt.x, pt.y); return k >= 0 && seen[k] === 1; });
  const out: WallFace[] = [];
  for (const s of ["n", "s", "e", "w"] as const) { const f: WallFace = { seg: `edge:${s}`, face: "i" }; if (inRoom(f)) out.push(f); }
  for (const p of parts) {
    if (p.kind === "wall") for (const face of ["a", "b"] as const) { const f: WallFace = { seg: p.id, face }; if (inRoom(f)) out.push(f); }
    else if (p.kind === "column") { const f: WallFace = { seg: p.id, face: "a" }; if (inRoom(f)) out.push(f); }
  }
  return out.length ? out : [start];
}
/** จุดตัวอย่างในห้อง ที่อยู่ติดด้านผนังนั้น (ห่างผนังครึ่งช่อง+) */
function facePoints(f: WallFace, parts: Pick<WhFloorPart, "id" | "kind" | "pos_x" | "pos_y" | "width" | "depth">[], W: number, D: number, cell: number): { x: number; y: number }[] {
  const off = cell * 0.75, out: { x: number; y: number }[] = [];
  const along = (x0: number, x1: number, fn: (t: number) => { x: number; y: number }) => { const L = x1 - x0, n = Math.max(1, Math.ceil(L / cell)); for (let k = 0; k < n; k++) out.push(fn(x0 + ((k + 0.5) / n) * L)); };
  if (isPerim(f.seg)) {
    const s = perimSide(f.seg);
    if (s === "n") along(0, W, (t) => ({ x: t, y: off })); else if (s === "s") along(0, W, (t) => ({ x: t, y: D - off }));
    else if (s === "w") along(0, D, (t) => ({ x: off, y: t })); else along(0, D, (t) => ({ x: W - off, y: t }));
    return out;
  }
  const p = parts.find((x) => x.id === f.seg);
  if (!p) return out;
  if (p.kind === "column") {
    along(p.pos_x, p.pos_x + p.width, (t) => ({ x: t, y: p.pos_y - off })); along(p.pos_x, p.pos_x + p.width, (t) => ({ x: t, y: p.pos_y + p.depth + off }));
    along(p.pos_y, p.pos_y + p.depth, (t) => ({ x: p.pos_x - off, y: t })); along(p.pos_y, p.pos_y + p.depth, (t) => ({ x: p.pos_x + p.width + off, y: t }));
    return out;
  }
  const horiz = p.width >= p.depth;
  if (horiz) along(p.pos_x, p.pos_x + p.width, (t) => ({ x: t, y: f.face === "a" ? p.pos_y - off : p.pos_y + p.depth + off }));
  else along(p.pos_y, p.pos_y + p.depth, (t) => ({ x: f.face === "a" ? p.pos_x - off : p.pos_x + p.width + off, y: t }));
  return out;
}

/** ชื่อด้านผนังสำหรับประวัติ/แจ้งผล */
export function faceLabel(f: WallFace, t: (th: string, en: string) => string): string {
  if (isPerim(f.seg)) {
    const s = perimSide(f.seg), side = { n: t("หลัง", "back"), s: t("หน้า", "front"), w: t("ซ้าย", "left"), e: t("ขวา", "right") }[s];
    return f.face === "o" ? t(`ผนังรอบตึกด้าน${side} (ด้านนอก)`, `Outer wall ${side} (outside)`) : t(`ผนังรอบตึกด้าน${side}`, `Outer wall ${side}`);
  }
  return t("ผนัง/เสา", "Wall / column");
}
