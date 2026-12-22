/**
 * 🪑 Furniture Studio — สูตรกลางออกแบบเฟอร์นิเจอร์แผ่นไม้ (ไฟล์เดียว ห้ามคำนวณซ้ำในหน้าจอ)
 *   generateParts  : แบบ (FurnDoc) → ชิ้นไม้ทุกแผ่น (ขนาด ตำแหน่ง 3D ทิศดึงแยก ขั้นที่ใส่) + แก้ทีละแผ่น/แผ่นที่เพิ่มเอง
 *   assemblySteps  : ขั้นตอนประกอบ (ชิ้นที่ใส่ + อุปกรณ์ที่ใช้ในขั้นนั้น)
 *   cutList        : รายการตัดไม้ (รวมชิ้นขนาดเดียวกัน) · packSheets : จัดชิ้นลงแผ่นเต็ม (ตัดตรงแบบเลื่อยแผ่น)
 *   hardwareList / costSummary : อุปกรณ์ + ต้นทุน (ราคาเริ่มต้นแก้ได้ต่อแบบ)
 *   หน่วย มม. · แกน x = กว้าง (กลาง 0) · y = สูง (พื้น 0) · z = ลึก (กลาง 0, + = ด้านหน้า)
 *   ใช้ที่: app/misc/furniture-studio/* · เทสต์ lib/__tests__/furniture-studio.test.ts · คู่มือ docs/furniture-studio.md
 */

export type Txt = { th: string; en: string };
export type Vec3 = [number, number, number];

/** สิทธิ์ (supabase/migrations/202702231000_furniture_studio.sql) */
export const FURNITURE_STUDIO_VIEW = "furniture_studio.view";
export const FURNITURE_STUDIO_EDIT = "furniture_studio.edit";

export type FurnKind = "cabinet" | "shelf" | "wardrobe" | "drawers" | "table";
export type PartMaterial = "board" | "back" | "solid";
export type FinishId = "oak" | "walnut" | "white" | "grey" | "birch" | "black";

/** แก้ทีละแผ่น (ข้อ 4) — เลื่อน/เปลี่ยนขนาด/ซ่อน ทับค่าที่สูตรสร้าง */
export type PartOverride = { dx?: number; dy?: number; dz?: number; sx?: number; sy?: number; sz?: number; hidden?: boolean };
/** แผ่นที่ผู้ใช้เพิ่มเอง */
export type CustomPart = { id: string; name: string; size: Vec3; pos: Vec3; material: PartMaterial; step: number };

export type FurnDoc = {
  v: 1;
  kind: FurnKind;
  W: number; H: number; D: number;
  /** ความหนาไม้หลัก / แผ่นหลัง */
  T: number; backT: number;
  shelves: number;
  doors: 0 | 1 | 2;
  drawers: number;
  /** ความสูงขา (0 = วางพื้น) */
  legH: number;
  finish: FinishId;
  overrides: Record<string, PartOverride>;
  custom: CustomPart[];
  sheet: { w: number; h: number };
  kerf: number;
  /** ราคาที่แก้เองต่อแบบ (key = รหัสอุปกรณ์ หรือ sheet-<หนา> / band / solid-leg) */
  prices: Record<string, number>;
};

export type FurnPart = {
  id: string;
  code: string;
  name: Txt;
  size: Vec3;
  pos: Vec3;
  /** ทิศดึงแยก (exploded view) */
  dir: Vec3;
  step: number;
  material: PartMaterial;
  /** ความยาวขอบที่ต้องปิดขอบ (มม.) */
  bandMm: number;
  custom?: boolean;
  edited?: boolean;
};

export const KINDS: { id: FurnKind; th: string; en: string }[] = [
  { id: "cabinet", th: "ตู้มีบานประตู", en: "Cabinet with doors" },
  { id: "shelf", th: "ชั้นวางโล่ง", en: "Open shelf" },
  { id: "wardrobe", th: "ตู้เสื้อผ้า", en: "Wardrobe" },
  { id: "drawers", th: "ตู้ลิ้นชัก", en: "Chest of drawers" },
  { id: "table", th: "โต๊ะ", en: "Table" },
];

export const FINISHES: { id: FinishId; th: string; en: string; color: string; line: string; grain: boolean }[] = [
  { id: "oak", th: "ลายโอ๊ค", en: "Oak", color: "#c8a27a", line: "#a8835c", grain: true },
  { id: "walnut", th: "ลายวอลนัท", en: "Walnut", color: "#7a5236", line: "#5e3d27", grain: true },
  { id: "birch", th: "ไม้อัดเบิร์ช", en: "Birch plywood", color: "#e3cfa6", line: "#c9b285", grain: true },
  { id: "white", th: "เมลามีนขาว", en: "White melamine", color: "#f3f2ee", line: "#dcdad3", grain: false },
  { id: "grey", th: "เมลามีนเทา", en: "Grey melamine", color: "#a9aaa6", line: "#8f908c", grain: false },
  { id: "black", th: "เมลามีนดำ", en: "Black melamine", color: "#2f2f2f", line: "#1d1d1d", grain: false },
];

export const SHEET_PRESETS: { id: string; th: string; en: string; w: number; h: number }[] = [
  { id: "1220x2440", th: "1220 × 2440 มม. (4×8 ฟุต)", en: "1220 × 2440 mm (4×8 ft)", w: 1220, h: 2440 },
  { id: "1830x2440", th: "1830 × 2440 มม.", en: "1830 × 2440 mm", w: 1830, h: 2440 },
  { id: "2070x2800", th: "2070 × 2800 มม.", en: "2070 × 2800 mm", w: 2070, h: 2800 },
];

export function defaultDoc(kind: FurnKind = "cabinet"): FurnDoc {
  const base: FurnDoc = {
    v: 1, kind, W: 800, H: 900, D: 400, T: 18, backT: 6, shelves: 1, doors: 2, drawers: 0, legH: 0,
    finish: "oak", overrides: {}, custom: [], sheet: { w: 1220, h: 2440 }, kerf: 4, prices: {},
  };
  if (kind === "shelf") return { ...base, H: 1200, D: 300, shelves: 3, doors: 0 };
  if (kind === "wardrobe") return { ...base, W: 1000, H: 1900, D: 580, shelves: 1, doors: 2, legH: 80 };
  if (kind === "drawers") return { ...base, W: 800, H: 800, D: 450, shelves: 0, doors: 0, drawers: 4, legH: 80 };
  if (kind === "table") return { ...base, W: 1200, H: 750, D: 600, T: 25, shelves: 0, doors: 0 };
  return base;
}

export const round = (n: number, d = 0) => { const k = 10 ** d; return Math.round(n * k) / k; };
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** ตรวจค่าก่อนสร้างชิ้น — คืนข้อความที่ต้องแก้ (ว่าง = ใช้ได้) */
export function docIssues(d: FurnDoc): Txt[] {
  const out: Txt[] = [];
  if (!(d.W >= 200 && d.W <= 3000)) out.push({ th: "ความกว้างต้องอยู่ระหว่าง 200–3000 มม.", en: "Width must be 200–3000 mm" });
  if (!(d.H >= 200 && d.H <= 2800)) out.push({ th: "ความสูงต้องอยู่ระหว่าง 200–2800 มม.", en: "Height must be 200–2800 mm" });
  if (!(d.D >= 150 && d.D <= 1200)) out.push({ th: "ความลึกต้องอยู่ระหว่าง 150–1200 มม.", en: "Depth must be 150–1200 mm" });
  if (!(d.T >= 9 && d.T <= 40)) out.push({ th: "ความหนาไม้ต้องอยู่ระหว่าง 9–40 มม.", en: "Board thickness must be 9–40 mm" });
  if (d.kind !== "table" && d.legH >= d.H - 4 * d.T) out.push({ th: "ขาสูงเกินไปเมื่อเทียบกับความสูงตู้", en: "Legs are too tall for this height" });
  if (d.kind === "drawers" && !(d.drawers >= 1 && d.drawers <= 8)) out.push({ th: "จำนวนลิ้นชักต้องอยู่ระหว่าง 1–8", en: "Drawers must be 1–8" });
  if (d.sheet.w < 300 || d.sheet.h < 300) out.push({ th: "ขนาดแผ่นไม้เล็กเกินไป", en: "Sheet size is too small" });
  return out;
}

const tx = (th: string, en: string): Txt => ({ th, en });

type Raw = Omit<FurnPart, "code" | "edited">;

function carcass(d: FurnDoc): Raw[] {
  const p: Raw[] = [];
  const { W, D, T } = d;
  const y0 = d.kind === "table" ? 0 : d.legH;
  const bodyH = d.H - y0;
  const iw = W - 2 * T;
  // แผ่นล่าง/บน อยู่ระหว่างแผ่นข้าง
  p.push({ id: "bottom", name: tx("แผ่นล่าง", "Bottom panel"), size: [iw, T, D], pos: [0, y0 + T / 2, 0], dir: [0, -1, 0], step: 1, material: "board", bandMm: iw });
  p.push({ id: "side-l", name: tx("แผ่นข้างซ้าย", "Left side"), size: [T, bodyH, D], pos: [-W / 2 + T / 2, y0 + bodyH / 2, 0], dir: [-1, 0, 0], step: 2, material: "board", bandMm: bodyH });
  p.push({ id: "side-r", name: tx("แผ่นข้างขวา", "Right side"), size: [T, bodyH, D], pos: [W / 2 - T / 2, y0 + bodyH / 2, 0], dir: [1, 0, 0], step: 2, material: "board", bandMm: bodyH });
  p.push({ id: "top", name: tx("แผ่นบน", "Top panel"), size: [iw, T, D], pos: [0, y0 + bodyH - T / 2, 0], dir: [0, 1, 0], step: 3, material: "board", bandMm: iw });
  const innerBot = y0 + T, innerTop = y0 + bodyH - T;
  const ih = innerTop - innerBot;
  const shelfD = D - 20;
  if (d.kind === "drawers") {
    const n = clamp(Math.round(d.drawers), 1, 8);
    const slot = ih / n;
    const runnerGap = 13;                     // รางข้างละ 12.5 มม.
    const bw = iw - 2 * runnerGap;            // กว้างกล่องลิ้นชัก (นอก)
    const bd = Math.max(150, D - 50);
    for (let i = 0; i < n; i++) {
      const cy = innerBot + slot * (i + 0.5);
      const fh = slot - 4;
      const bh = Math.max(60, slot - 40);
      const by = cy - fh / 2 + 15 + bh / 2;
      const k = i + 1;
      const step = 6;
      p.push({ id: `dr${k}-side-l`, name: tx(`ลิ้นชัก ${k} ข้างซ้าย`, `Drawer ${k} left side`), size: [T, bh, bd], pos: [-bw / 2 + T / 2, by, D / 2 - bd / 2], dir: [-0.6, 0, 1], step, material: "board", bandMm: bd });
      p.push({ id: `dr${k}-side-r`, name: tx(`ลิ้นชัก ${k} ข้างขวา`, `Drawer ${k} right side`), size: [T, bh, bd], pos: [bw / 2 - T / 2, by, D / 2 - bd / 2], dir: [0.6, 0, 1], step, material: "board", bandMm: bd });
      p.push({ id: `dr${k}-back`, name: tx(`ลิ้นชัก ${k} แผ่นหลัง`, `Drawer ${k} back`), size: [bw - 2 * T, bh, T], pos: [0, by, D / 2 - bd + T / 2], dir: [0, 0, 0.5], step, material: "board", bandMm: bw - 2 * T });
      p.push({ id: `dr${k}-bottom`, name: tx(`ลิ้นชัก ${k} พื้น`, `Drawer ${k} base`), size: [bw - 2 * T, d.backT, bd - T], pos: [0, by - bh / 2 + 10, D / 2 - bd / 2 + T / 2], dir: [0, -0.6, 1], step, material: "back", bandMm: 0 });
      p.push({ id: `dr${k}-front`, name: tx(`ลิ้นชัก ${k} หน้าบาน`, `Drawer ${k} front`), size: [W - 4, fh, T], pos: [0, cy, D / 2 + T / 2 + 1], dir: [0, 0, 1.4], step: 7, material: "board", bandMm: 2 * (W - 4 + fh) });
    }
  } else {
    const n = clamp(Math.round(d.shelves), 0, 8);
    const wardrobe = d.kind === "wardrobe";
    for (let i = 1; i <= n; i++) {
      // ตู้เสื้อผ้า: ชั้นวางของอยู่ช่วงบน (เหนือราวแขวน) · แบบอื่นแบ่งเท่ากัน
      const y = wardrobe ? innerTop - (ih * 0.18 * i) / n : innerBot + (ih * i) / (n + 1);
      p.push({ id: `shelf${i}`, name: tx(`ชั้นวาง ${i}`, `Shelf ${i}`), size: [iw - 2, T, shelfD], pos: [0, y, -10 + 0], dir: [0, 0, 1], step: 4, material: "board", bandMm: iw - 2 });
    }
  }
  // แผ่นหลังตีทับด้านหลัง
  p.push({ id: "back", name: tx("แผ่นหลัง", "Back panel"), size: [W, bodyH, d.backT], pos: [0, y0 + bodyH / 2, -D / 2 - d.backT / 2], dir: [0, 0, -1], step: 5, material: "back", bandMm: 0 });
  if ((d.kind === "cabinet" || d.kind === "wardrobe") && d.doors > 0) {
    const n = d.doors;
    const gap = 3;
    const dw = (W - gap * (n + 1)) / n;
    const dh = bodyH - 4;
    for (let i = 0; i < n; i++) {
      const cx = -W / 2 + gap + dw / 2 + i * (dw + gap);
      const k = n === 1 ? "" : i === 0 ? tx(" ซ้าย", " left").th : tx(" ขวา", " right").th;
      const ke = n === 1 ? "" : i === 0 ? " left" : " right";
      p.push({ id: `door${i + 1}`, name: tx(`บานประตู${k}`, `Door${ke}`), size: [dw, dh, T], pos: [cx, y0 + bodyH / 2, D / 2 + T / 2 + 1], dir: [n === 2 ? (i === 0 ? -0.5 : 0.5) : 0, 0, 1.4], step: 6, material: "board", bandMm: 2 * (dw + dh) });
    }
  }
  return p;
}

function table(d: FurnDoc): Raw[] {
  const { W, H, D, T } = d;
  const leg = 50, inset = 30, apronH = 80, apronT = 20;
  const legH = H - T;
  const lx = W / 2 - inset - leg / 2, lz = D / 2 - inset - leg / 2;
  const p: Raw[] = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
    p.push({ id: `leg${i + 1}`, name: tx(`ขาโต๊ะ ${i + 1}`, `Leg ${i + 1}`), size: [leg, legH, leg], pos: [sx * lx, legH / 2, sz * lz], dir: [sx, 0, sz], step: 1, material: "solid", bandMm: 0 });
  });
  const ay = legH - apronH / 2;
  const longL = 2 * lx - leg, shortL = 2 * lz - leg;
  p.push({ id: "apron-f", name: tx("คานหน้า", "Front rail"), size: [longL, apronH, apronT], pos: [0, ay, lz], dir: [0, 0, 1], step: 1, material: "solid", bandMm: 0 });
  p.push({ id: "apron-b", name: tx("คานหลัง", "Back rail"), size: [longL, apronH, apronT], pos: [0, ay, -lz], dir: [0, 0, -1], step: 1, material: "solid", bandMm: 0 });
  p.push({ id: "apron-l", name: tx("คานซ้าย", "Left rail"), size: [apronT, apronH, shortL], pos: [-lx, ay, 0], dir: [-1, 0, 0], step: 1, material: "solid", bandMm: 0 });
  p.push({ id: "apron-r", name: tx("คานขวา", "Right rail"), size: [apronT, apronH, shortL], pos: [lx, ay, 0], dir: [1, 0, 0], step: 1, material: "solid", bandMm: 0 });
  p.push({ id: "tabletop", name: tx("หน้าโต๊ะ", "Tabletop"), size: [W, T, D], pos: [0, H - T / 2, 0], dir: [0, 1, 0], step: 2, material: "board", bandMm: 2 * (W + D) });
  return p;
}

function partCode(i: number): string {
  let s = "", n = i;
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}

/** ชิ้นไม้ทั้งหมดของแบบนี้ (รวมแก้ทีละแผ่น + แผ่นที่เพิ่มเอง · ไม่รวมแผ่นที่ซ่อน) */
export function generateParts(d: FurnDoc, opts: { includeHidden?: boolean } = {}): FurnPart[] {
  const raw = d.kind === "table" ? table(d) : carcass(d);
  for (const c of d.custom) {
    raw.push({ id: c.id, name: { th: c.name || "แผ่นเพิ่มเอง", en: c.name || "Custom panel" }, size: [...c.size] as Vec3, pos: [...c.pos] as Vec3, dir: [0, 0, 1], step: c.step, material: c.material, bandMm: 0, custom: true });
  }
  const out: FurnPart[] = [];
  raw.forEach((r) => {
    const o = d.overrides[r.id];
    if (o?.hidden && !opts.includeHidden) return;
    const size: Vec3 = [o?.sx ?? r.size[0], o?.sy ?? r.size[1], o?.sz ?? r.size[2]].map((v) => Math.max(1, round(v, 1))) as Vec3;
    const pos: Vec3 = [r.pos[0] + (o?.dx ?? 0), r.pos[1] + (o?.dy ?? 0), r.pos[2] + (o?.dz ?? 0)].map((v) => round(v, 1)) as Vec3;
    const edited = !!o && (o.dx || o.dy || o.dz || o.sx != null || o.sy != null || o.sz != null || o.hidden) ? true : undefined;
    out.push({ ...r, size, pos, code: "", edited });
  });
  out.forEach((p, i) => { p.code = partCode(i); });
  return out;
}

// ─── อุปกรณ์ (ข้อ 3) ───
export type HardwareId = "confirmat" | "shelf-pin" | "back-nail" | "hinge" | "handle" | "runner" | "foot" | "rail" | "rail-bracket" | "leg-bolt" | "top-clip" | "wood-screw" | "dowel";
export const HARDWARE: Record<HardwareId, { th: string; en: string; unit: Txt; price: number }> = {
  confirmat: { th: "สกรูยึดโครง (Confirmat 7×50)", en: "Confirmat screw 7×50", unit: tx("ตัว", "pcs"), price: 2 },
  dowel: { th: "เดือยไม้ 8×30", en: "Wood dowel 8×30", unit: tx("ตัว", "pcs"), price: 0.5 },
  "shelf-pin": { th: "หมุดรับชั้น", en: "Shelf pin", unit: tx("ตัว", "pcs"), price: 1 },
  "back-nail": { th: "ตะปูยิงแผ่นหลัง", en: "Back panel nail", unit: tx("ตัว", "pcs"), price: 0.2 },
  hinge: { th: "บานพับถ้วย 35 มม.", en: "35 mm cup hinge", unit: tx("ตัว", "pcs"), price: 45 },
  handle: { th: "มือจับ", en: "Handle", unit: tx("ชิ้น", "pcs"), price: 60 },
  runner: { th: "รางลิ้นชัก (คู่)", en: "Drawer runner (pair)", unit: tx("คู่", "pairs"), price: 180 },
  foot: { th: "ขาปรับระดับ", en: "Adjustable foot", unit: tx("ตัว", "pcs"), price: 25 },
  rail: { th: "ราวแขวนเสื้อ", en: "Hanging rail", unit: tx("เส้น", "pcs"), price: 120 },
  "rail-bracket": { th: "ตัวยึดราวแขวน", en: "Rail bracket", unit: tx("ตัว", "pcs"), price: 20 },
  "leg-bolt": { th: "ชุดน็อตยึดขาโต๊ะ", en: "Leg bolt set", unit: tx("ชุด", "sets"), price: 35 },
  "top-clip": { th: "ตัวยึดหน้าโต๊ะ", en: "Tabletop clip", unit: tx("ตัว", "pcs"), price: 5 },
  "wood-screw": { th: "สกรูไม้ 4×30", en: "Wood screw 4×30", unit: tx("ตัว", "pcs"), price: 0.5 },
};

export type HwLine = { id: HardwareId; qty: number; step: number };

function hingesPerDoor(h: number) { return h <= 900 ? 2 : h <= 1600 ? 3 : 4; }

/** อุปกรณ์ต่อขั้น (นับจากชิ้นที่ยังแสดงอยู่) */
export function hardwareByStep(d: FurnDoc, parts: FurnPart[]): HwLine[] {
  const has = (id: string) => parts.some((p) => p.id === id);
  const out: HwLine[] = [];
  const add = (id: HardwareId, qty: number, step: number) => { if (qty > 0) out.push({ id, qty: Math.round(qty), step }); };
  if (d.kind === "table") {
    const legs = parts.filter((p) => p.id.startsWith("leg")).length;
    add("leg-bolt", legs, 1);
    add("dowel", parts.filter((p) => p.id.startsWith("apron")).length * 4, 1);
    if (has("tabletop")) { add("top-clip", 8, 2); add("wood-screw", 8, 2); }
  } else {
    const perJoint = d.D <= 400 ? 2 : 3;
    const sides = parts.filter((p) => p.id === "side-l" || p.id === "side-r").length;
    if (d.legH > 0) add("foot", 4, 1);
    if (has("bottom")) add("confirmat", sides * perJoint, 2);
    if (has("top")) add("confirmat", sides * perJoint, 3);
    add("shelf-pin", parts.filter((p) => p.id.startsWith("shelf")).length * 4, 4);
    const back = parts.find((p) => p.id === "back");
    if (back) add("back-nail", (2 * (back.size[0] + back.size[1])) / 150, 5);
    const doors = parts.filter((p) => p.id.startsWith("door"));
    doors.forEach((dr) => { add("hinge", hingesPerDoor(dr.size[1]), 6); add("handle", 1, 6); });
    if (d.kind === "wardrobe") { add("rail", 1, 4); add("rail-bracket", 2, 4); }
    const fronts = parts.filter((p) => /^dr\d+-front$/.test(p.id));
    if (fronts.length) {
      add("wood-screw", parts.filter((p) => /^dr\d+-(side|back|bottom)/.test(p.id)).length * 4, 6);
      add("runner", fronts.length, 7);
      add("handle", fronts.length, 7);
      add("wood-screw", fronts.length * 4, 7);
    }
  }
  // แผ่นที่เพิ่มเอง: สกรูไม้ 4 ตัวต่อแผ่น
  parts.filter((p) => p.custom).forEach((p) => add("wood-screw", 4, p.step));
  // รวมรายการซ้ำในขั้นเดียวกัน
  const m = new Map<string, HwLine>();
  for (const l of out) { const k = `${l.step}:${l.id}`; const e = m.get(k); if (e) e.qty += l.qty; else m.set(k, { ...l }); }
  return [...m.values()];
}

export function hardwareList(d: FurnDoc, parts: FurnPart[]): { id: HardwareId; qty: number; price: number; total: number }[] {
  const m = new Map<HardwareId, number>();
  for (const l of hardwareByStep(d, parts)) m.set(l.id, (m.get(l.id) ?? 0) + l.qty);
  return [...m.entries()].map(([id, qty]) => { const price = priceOf(d, id); return { id, qty, price, total: round(qty * price, 2) }; });
}

// ─── ขั้นตอนประกอบ (ข้อ 2) ───
const STEP_TITLE: Record<string, Record<number, Txt>> = {
  carcass: {
    1: tx("วางแผ่นล่าง", "Lay down the bottom panel"),
    2: tx("ยึดแผ่นข้างทั้งสองเข้ากับแผ่นล่าง", "Fix both sides to the bottom"),
    3: tx("ปิดด้วยแผ่นบน", "Close with the top panel"),
    4: tx("ใส่ชั้นวาง", "Fit the shelves"),
    5: tx("ยิงแผ่นหลัง (ช่วยให้ตู้ได้ฉาก)", "Nail on the back panel (squares the cabinet)"),
    6: tx("ติดบานประตู + บานพับ + มือจับ", "Hang the doors, hinges and handles"),
    7: tx("ใส่ลิ้นชัก", "Fit the drawers"),
    8: tx("ติดแผ่นเพิ่มเติม", "Fit the extra panels"),
  },
  drawers: {
    6: tx("ประกอบกล่องลิ้นชัก", "Assemble the drawer boxes"),
    7: tx("ติดรางลิ้นชัก ใส่ลิ้นชัก + หน้าบาน + มือจับ", "Fit runners, drawers, fronts and handles"),
  },
  table: {
    1: tx("ประกอบขาโต๊ะกับคานรอบ", "Join the legs and rails"),
    2: tx("วางหน้าโต๊ะแล้วยึดด้วยตัวยึด", "Place the tabletop and fix it with clips"),
    3: tx("ติดแผ่นเพิ่มเติม", "Fit the extra panels"),
  },
};

export type AsmStep = { n: number; title: Txt; partIds: string[]; hardware: { id: HardwareId; qty: number }[] };

export function assemblySteps(d: FurnDoc, parts: FurnPart[]): AsmStep[] {
  const hw = hardwareByStep(d, parts);
  const nums = [...new Set(parts.map((p) => p.step))].sort((a, b) => a - b);
  const set = d.kind === "table" ? "table" : "carcass";
  return nums.map((n, i) => ({
    n: i + 1,
    title: (d.kind === "drawers" && STEP_TITLE.drawers[n]) || STEP_TITLE[set][n] || tx(`ขั้นที่ ${n}`, `Step ${n}`),
    partIds: parts.filter((p) => p.step === n).map((p) => p.id),
    hardware: hw.filter((h) => h.step === n).map(({ id, qty }) => ({ id, qty })),
  }));
}

// ─── รายการตัดไม้ (ข้อ 1) ───
export type CutRow = { key: string; codes: string[]; name: Txt; L: number; W: number; T: number; qty: number; material: PartMaterial; bandMm: number };

/** ขนาดตัดของชิ้น: ด้านบางสุด = ความหนา · L = ด้านยาว · W = ด้านกว้าง */
export function cutDims(p: FurnPart): { L: number; W: number; T: number } {
  const s = [...p.size].sort((a, b) => b - a);
  return { L: round(s[0], 1), W: round(s[1], 1), T: round(s[2], 1) };
}

export function cutList(parts: FurnPart[]): CutRow[] {
  const m = new Map<string, CutRow>();
  for (const p of parts) {
    const { L, W, T } = cutDims(p);
    // รวมชิ้นซ้าย/ขวา/ลำดับ ที่ขนาดเท่ากัน (ชั้นวาง 1, 2 → ชั้นวาง)
    const base = p.name.th.replace(/\s*\d+/g, "").replace(/\s*(ซ้าย|ขวา)/g, "").replace(/\s+/g, " ").trim();
    const en0 = p.name.en.replace(/\s*\d+/g, "").replace(/\b(left|right)\b\s*/gi, "").replace(/\s+/g, " ").trim();
    const baseEn = en0.charAt(0).toUpperCase() + en0.slice(1);
    const key = `${p.material}|${L}|${W}|${T}|${base}`;
    const e = m.get(key);
    if (e) { e.qty++; e.codes.push(p.code); e.bandMm += p.bandMm; }
    else m.set(key, { key, codes: [p.code], name: { th: base, en: baseEn }, L, W, T, qty: 1, material: p.material, bandMm: p.bandMm });
  }
  return [...m.values()].sort((a, b) => (a.material === b.material ? b.L * b.W - a.L * a.W : a.material.localeCompare(b.material)));
}

// ─── จัดชิ้นลงแผ่นเต็ม (ตัดตรงแบบเลื่อยแผ่น · guillotine) ───
export type PackPiece = { code: string; label: string; w: number; h: number };
export type Placed = PackPiece & { x: number; y: number; rot: boolean };
export type PackedSheet = { T: number; material: PartMaterial; placed: Placed[]; usedArea: number };
export type PackResult = { sheets: PackedSheet[]; tooBig: PackPiece[]; wastePct: number };
type Rect = { x: number; y: number; w: number; h: number };

/**
 * จัดชิ้นลงแผ่น — แต่ละแผ่นตัดได้ด้วยการตัดตรงทะลุ (guillotine) · หมุนได้ถ้า grain = false
 *   margin = ขอบเศษรอบแผ่น (ตัดขอบทิ้ง) · kerf = ความหนาใบเลื่อย
 */
export function packGroup(pieces: PackPiece[], sheet: { w: number; h: number }, kerf: number, grain: boolean, margin = 10): { sheets: Placed[][]; tooBig: PackPiece[] } {
  const SW = sheet.w - 2 * margin, SH = sheet.h - 2 * margin;
  const fits = (p: PackPiece, r: Rect, rot: boolean) => (rot ? p.h <= r.w && p.w <= r.h : p.w <= r.w && p.h <= r.h);
  const tooBig: PackPiece[] = [];
  const todo = [...pieces].sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
  const sheets: { free: Rect[]; placed: Placed[] }[] = [];
  for (const p of todo) {
    const full: Rect = { x: 0, y: 0, w: SW, h: SH };
    if (!fits(p, full, false) && (grain || !fits(p, full, true))) { tooBig.push(p); continue; }
    let best: { s: number; r: number; rot: boolean; score: number } | null = null;
    sheets.forEach((sh, si) => sh.free.forEach((r, ri) => {
      for (const rot of grain ? [false] : [false, true]) {
        if (!fits(p, r, rot)) continue;
        const pw = rot ? p.h : p.w, ph = rot ? p.w : p.h;
        const score = Math.min(r.w - pw, r.h - ph);   // best short side fit
        if (!best || score < best.score) best = { s: si, r: ri, rot, score };
      }
    }));
    if (!best) { sheets.push({ free: [full], placed: [] }); best = { s: sheets.length - 1, r: 0, rot: !fits(p, full, false), score: 0 }; }
    const b = best as { s: number; r: number; rot: boolean };
    const sh = sheets[b.s];
    const r = sh.free[b.r];
    const pw = b.rot ? p.h : p.w, ph = b.rot ? p.w : p.h;
    sh.placed.push({ ...p, x: r.x + margin, y: r.y + margin, rot: b.rot });
    // แบ่งที่ว่างที่เหลือ 2 ชิ้น (ตัดตามแนวที่เหลือยาวกว่า)
    const rw = r.w - pw - kerf, rh = r.h - ph - kerf;
    const splitH = rw < rh;   // ตัดแนวนอนก่อน = แถบล่างกว้างเต็ม
    const a: Rect = splitH ? { x: r.x + pw + kerf, y: r.y, w: rw, h: ph } : { x: r.x + pw + kerf, y: r.y, w: rw, h: r.h };
    const c: Rect = splitH ? { x: r.x, y: r.y + ph + kerf, w: r.w, h: rh } : { x: r.x, y: r.y + ph + kerf, w: pw, h: rh };
    sh.free.splice(b.r, 1, ...[a, c].filter((q) => q.w > 20 && q.h > 20));
  }
  return { sheets: sheets.map((s) => s.placed), tooBig };
}

/** จัดชิ้นทุกความหนา/วัสดุ (ไม้แผ่นเท่านั้น · ไม้จริง = ไม่จัดลงแผ่น) */
export function packSheets(d: FurnDoc, parts: FurnPart[]): PackResult {
  const grain = FINISHES.find((f) => f.id === d.finish)?.grain ?? false;
  const groups = new Map<string, { T: number; material: PartMaterial; pieces: PackPiece[] }>();
  for (const p of parts) {
    if (p.material === "solid") continue;
    const { L, W, T } = cutDims(p);
    const k = `${p.material}|${T}`;
    const g = groups.get(k) ?? { T, material: p.material, pieces: [] };
    // ลายไม้วิ่งตามด้านยาวของแผ่น (h = ยาวตามแผ่น)
    g.pieces.push({ code: p.code, label: p.name.th, w: W, h: L });
    groups.set(k, g);
  }
  const sheets: PackedSheet[] = [];
  const tooBig: PackPiece[] = [];
  for (const g of groups.values()) {
    const r = packGroup(g.pieces, d.sheet, d.kerf, grain && g.material === "board");
    tooBig.push(...r.tooBig);
    for (const placed of r.sheets) sheets.push({ T: g.T, material: g.material, placed, usedArea: placed.reduce((s, q) => s + q.w * q.h, 0) });
  }
  const total = sheets.length * d.sheet.w * d.sheet.h;
  const used = sheets.reduce((s, x) => s + x.usedArea, 0);
  return { sheets, tooBig, wastePct: total ? round((1 - used / total) * 100, 1) : 0 };
}

// ─── ราคา / ต้นทุน ───
export const DEFAULT_PRICES: Record<string, number> = {
  "sheet-board": 950,   // ไม้แผ่นหลัก 1 แผ่น (ราคาเริ่มต้น แก้ได้)
  "sheet-back": 320,    // แผ่นหลังบาง 1 แผ่น
  band: 12,             // ปิดขอบ ต่อเมตร
  "solid-m": 90,        // ไม้จริง (ขา/คาน) ต่อเมตร
};
export function priceOf(d: FurnDoc, key: string): number {
  const v = d.prices[key];
  if (typeof v === "number" && v >= 0) return v;
  if (key in HARDWARE) return HARDWARE[key as HardwareId].price;
  return DEFAULT_PRICES[key] ?? 0;
}

export type CostLine = { key: string; name: Txt; qty: number; unit: Txt; price: number; total: number };
export function costSummary(d: FurnDoc, parts: FurnPart[], pack: PackResult = packSheets(d, parts)): { lines: CostLine[]; total: number } {
  const lines: CostLine[] = [];
  const boardSheets = pack.sheets.filter((s) => s.material === "board").length;
  const backSheets = pack.sheets.filter((s) => s.material === "back").length;
  const push = (key: string, name: Txt, qty: number, unit: Txt) => { if (qty > 0) { const price = priceOf(d, key); lines.push({ key, name, qty: round(qty, 2), unit, price, total: round(qty * price, 2) }); } };
  push("sheet-board", tx(`ไม้แผ่น ${d.T} มม.`, `${d.T} mm board`), boardSheets, tx("แผ่น", "sheets"));
  push("sheet-back", tx(`แผ่นหลัง ${d.backT} มม.`, `${d.backT} mm back panel`), backSheets, tx("แผ่น", "sheets"));
  const bandM = parts.reduce((s, p) => s + p.bandMm, 0) / 1000;
  push("band", tx("ปิดขอบ", "Edge banding"), Math.ceil(bandM * 1.1), tx("เมตร", "m"));
  const solidM = parts.filter((p) => p.material === "solid").reduce((s, p) => s + cutDims(p).L, 0) / 1000;
  push("solid-m", tx("ไม้จริง (ขา/คาน)", "Solid wood (legs/rails)"), round(solidM * 1.1, 1), tx("เมตร", "m"));
  for (const h of hardwareList(d, parts)) lines.push({ key: h.id, name: { th: HARDWARE[h.id].th, en: HARDWARE[h.id].en }, qty: h.qty, unit: HARDWARE[h.id].unit, price: h.price, total: h.total });
  return { lines, total: round(lines.reduce((s, l) => s + l.total, 0), 2) };
}

/** ทำความสะอาดแบบที่อ่านจากที่เก็บ (กันค่าเสีย/รุ่นเก่า) */
export function cleanDoc(x: unknown): FurnDoc {
  const o = (x && typeof x === "object" ? x : {}) as Partial<FurnDoc>;
  const kind = KINDS.some((k) => k.id === o.kind) ? (o.kind as FurnKind) : "cabinet";
  const base = defaultDoc(kind);
  const num = (v: unknown, def: number) => (typeof v === "number" && Number.isFinite(v) ? v : def);
  return {
    ...base,
    W: num(o.W, base.W), H: num(o.H, base.H), D: num(o.D, base.D), T: num(o.T, base.T), backT: num(o.backT, base.backT),
    shelves: num(o.shelves, base.shelves), doors: ([0, 1, 2] as const).includes(o.doors as 0) ? (o.doors as 0 | 1 | 2) : base.doors,
    drawers: num(o.drawers, base.drawers), legH: num(o.legH, base.legH),
    finish: FINISHES.some((f) => f.id === o.finish) ? (o.finish as FinishId) : base.finish,
    overrides: o.overrides && typeof o.overrides === "object" ? o.overrides : {},
    custom: Array.isArray(o.custom) ? o.custom.filter((c) => c && Array.isArray(c.size) && Array.isArray(c.pos)) : [],
    sheet: o.sheet && typeof o.sheet === "object" ? { w: num(o.sheet.w, 1220), h: num(o.sheet.h, 2440) } : base.sheet,
    kerf: num(o.kerf, base.kerf),
    prices: o.prices && typeof o.prices === "object" ? o.prices : {},
  };
}

/** สรุปความต่างของแบบ 2 ชุดเป็นภาษาคน (ลง audit log) */
export function docDiffText(a: FurnDoc | null, b: FurnDoc): string[] {
  if (!a) return ["สร้างแบบ"];
  const out: string[] = [];
  if (a.kind !== b.kind) out.push(`แบบ ${a.kind} → ${b.kind}`);
  for (const k of ["W", "H", "D", "T", "backT", "shelves", "doors", "drawers", "legH", "kerf"] as const) if (a[k] !== b[k]) out.push(`${k} ${a[k]} → ${b[k]}`);
  if (a.finish !== b.finish) out.push(`ผิว ${a.finish} → ${b.finish}`);
  if (a.sheet.w !== b.sheet.w || a.sheet.h !== b.sheet.h) out.push(`แผ่นเต็ม ${a.sheet.w}×${a.sheet.h} → ${b.sheet.w}×${b.sheet.h}`);
  if (JSON.stringify(a.overrides) !== JSON.stringify(b.overrides)) out.push(`แก้ทีละแผ่น ${Object.keys(b.overrides).length} แผ่น`);
  if (JSON.stringify(a.custom) !== JSON.stringify(b.custom)) out.push(`แผ่นที่เพิ่มเอง ${a.custom.length} → ${b.custom.length}`);
  if (JSON.stringify(a.prices) !== JSON.stringify(b.prices)) out.push("แก้ราคาต่อหน่วย");
  return out.length ? out : ["ไม่มีการเปลี่ยนแปลง"];
}
