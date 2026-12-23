/**
 * 🧊 กระเป๋า 3D ของวางผ้า (รอบ 2 "เลเยอร์ + 3D" · เจ้าของเลือก 2026-12-12: โมเดลจาก CLO3D + ทรงอัตโนมัติ + ข้อเสนอ 1-6)
 *   กติกากลาง (ไม่ผูกหน้าจอ · มีเทสต์ lib/__tests__/fabric-lay-3d.test.ts)
 *
 *   - โมเดลจาก CLO3D (.glb) → เบราว์เซอร์อ่าน แยกชิ้น ย่อ แล้วเก็บเป็นไฟล์ "รูปทรงล้วน" (.json ≤ ~1.5MB) ใน R2
 *     ค่าที่แบบตัดเก็บ = defaults.model3d (Lay3d) — ไม่ต้องเพิ่มคอลัมน์ · ทุก API ที่อ่านแบบตัดส่ง defaults อยู่แล้ว (ลูกค้าเห็นด้วย)
 *   - จับคู่ "ชิ้นในโมเดล ↔ ชิ้นแบบตัด": ชื่อก่อน (แบบตัดอ่านจาก DXF ของ CLO ชื่อตรงกันอยู่แล้ว) → ไม่ตรงชื่อ = เดาจากพื้นที่ (ให้คนยืนยัน)
 *   - หน่วยในไฟล์ (ม./ซม./มม./นิ้ว) เดาจากพื้นที่รวมเทียบแบบตัด → บอก % ที่ต่างให้คนเห็น
 *   - ไม่มีโมเดล = ทรงกล่องอัตโนมัติจากขนาดชิ้น (boxLayout)
 */
import { cleanDrapeParams, type DrapeParams } from "@/lib/bag-drape";
import { cleanCloseParams, type CloseParams } from "@/lib/bag-close";
import { dropUnused, simplifyMesh } from "./mesh-simplify";
import { FINISHES_3D, MATERIALS_3D, cleanFill, isLining, letterOf, polyArea, pieceLocal, texScale, type HwFinish, type LayFill, type LayPiece, type Look3d, type SurfaceKey } from "@/lib/fabric-lay";

/** วัสดุของผิวในภาพ 3D: rough 0..1 · metal 0..1 · bright = คูณสี (1 = เดิม) */
export type Mat3d = { rough: number; metal: number; bright: number; /** ลายผิว (นูน/ทอ) ของชิ้นสีพื้น — วาดใน components/fabric-lay/surface-tex */ surface?: SurfaceKey; /** ขนาดลายผิว (1 = ขนาดตั้งต้นใน surface-tex) */ scale?: number };
export const DEFAULT_MAT: Mat3d = { rough: 0.82, metal: 0, bright: 1 };
/** กลุ่มวัสดุ → วัสดุ 3D · ความเงา (ตั้งเอง หรือตามผิว) 0 = ด้านสุด 100 = เงาสุด · ความสว่าง -50..50 = คูณสี 0.5..1.5 */
export function look3dMat(l: Look3d | null | undefined): Mat3d {
  if (!l) return DEFAULT_MAT;
  const gloss = lookGloss(l);
  return { rough: Math.round((1 - 0.85 * (gloss / 100)) * 100) / 100, metal: 0, bright: 1 + (l.bright ?? 0) / 100, ...(l.mat && l.tex ? { surface: l.tex, scale: texScale(l) / 100 } : {}) };
}
/** ความเงาที่ใช้จริง: ตั้งเอง → ตามลายผิว → ตามผิวเดิม → ผ้าทั่วไป 18 */
export function lookGloss(l: Look3d | null | undefined): number {
  const tex = MATERIALS_3D.find((m) => m.key === l?.mat)?.tex.find((x) => x.key === l?.tex);
  return l?.gloss ?? tex?.gloss ?? FINISHES_3D.find((f) => f.key === l?.finish)?.gloss ?? 18;
}
/** ผิวอะไหล่ → วัสดุ 3D (โลหะ) · รมดำ = สีเข้มลง */
export function hwMat(f: HwFinish | null | undefined): Mat3d {
  if (f === "matte") return { rough: 0.55, metal: 1, bright: 1 };
  if (f === "antique") return { rough: 0.5, metal: 0.85, bright: 0.6 };
  return { rough: 0.22, metal: 1, bright: 1 };
}

/** ชิ้น 1 ชิ้นในโมเดล · piece = รหัสชิ้นแบบตัด ("none" = ไม่ใช่ผ้า → สีอะไหล่ · "fabric" = ผ้าที่ไม่มีชิ้นแบบตัด → ใช้ fill) · ไม่มี = ยังไม่จับคู่ (สีเทา) */
export type Lay3dMesh = {
  name: string;
  piece?: string;
  /** piece = "fabric": ชิ้นนี้ทำจากอะไร (ผ้าลาย = ปูลายต่อเนื่อง ไม่นับเป็นชิ้นที่วาง · สีพื้น · กลุ่มวัสดุ) · เจ้าของเลือก 2026-12-17 */
  fill?: LayFill;
  /** ชื่อชิ้นแบบตัด (ใช้หาชิ้นไซส์อื่นที่ชื่อเดียวกัน) */
  pname?: string;
  /** หมุนผ้าบนชิ้น ×90° */
  rot?: 0 | 1 | 2 | 3;
  flip?: boolean;
  /** พื้นที่ผิว ซม.² (หลังแปลงหน่วย) */
  area: number;
  /** จับคู่จาก: ชื่อ · ขนาด (เดา ให้คนยืนยัน) · คนเลือกเอง */
  by?: "name" | "area" | "user";
  /** โมเดลตอนเปิด: ชิ้นเดียวกับชิ้นที่เท่าไรของโมเดลตอนปิด (สีที่ตั้งให้ผ้าไม่มีชิ้นแบบตัดใช้ร่วมกัน) */
  same?: number;
};
export type Lay3d = {
  /** R2 key ของไฟล์รูปทรง (.json) */
  file: string;
  /** ชื่อไฟล์ต้นฉบับ */
  src: string;
  /** ขนาดไฟล์ที่เก็บ (ไบต์) */
  bytes: number;
  /** ขนาดไฟล์ต้นฉบับ (ไบต์) */
  srcBytes?: number;
  /** หน่วยในไฟล์ → ซม. (100 = เมตร) */
  scale: number;
  /** พื้นที่รวมต่างจากแบบตัดกี่ % */
  diff?: number;
  tris?: number;
  meshes: Lay3dMesh[];
  at?: string;
  /** โมเดลตอนเปิดกระเป๋า (ไม่บังคับ · 2026-12-22) — ปุ่ม "เปิดกระเป๋า" บน 3D ค่อย ๆ เปลี่ยนภาพไปตัวนี้ · จับคู่ชิ้นของตัวเอง */
  open?: Lay3d;
  /** ทรงหลังปล่อยทิ้งตัว (2026-12-22) — file = ไฟล์รูปทรงชุดเดียวกัน (ชิ้นลำดับเดียวกัน) · on = ใช้ทรงนี้ทุกที่ (กระดานวาง/หน้าลูกค้า) · ทรงเดิมยังอยู่ที่ file ของโมเดล */
  drape?: Lay3dDrape;
  /** ท่าปิดปากกระเป๋า (2026-12-23) — ทรงหลักยังเป็นทรงเปิด · เล่นด้วยปุ่ม/แถบเลื่อนบนจอ 3D ทุกหน้า */
  close?: Lay3dClose;
};
/** base = ไฟล์รูปทรงที่ใช้คำนวณ (ทรงเปลี่ยน = ต้องทำใหม่) · first = เปิดหน้ามาเห็นตอนปิดก่อน */
export type Lay3dClose = { file: string; base: string; on: boolean; first?: boolean; params: CloseParams; at?: string };
export type Lay3dDrape = { file: string; on: boolean; params: DrapeParams; at?: string; /** ดัดด้วยมือ (แท็บดัดทรง) */ hand?: boolean };
/** ไฟล์รูปทรงที่ต้องโชว์: ทรงทิ้งตัว (ถ้าเปิดใช้) หรือทรงเดิมจาก CLO */
export const shapeFile = (m: Pick<Lay3d, "file" | "drape">): string => (m.drape?.on && m.drape.file ? m.drape.file : m.file);
/** ท่าปิดที่ใช้ได้ตอนนี้: เปิดใช้อยู่ · ทำจากทรงที่โชว์อยู่ · ไม่มีโมเดลเปิด/ปิดจาก CLO (มีแล้วใช้ของ CLO) */
export const closeOf = (m: Pick<Lay3d, "file" | "drape" | "close" | "open"> | null | undefined): Lay3dClose | null => (m?.close?.on && !m.open && m.close.base === shapeFile(m) ? m.close : null);
export const MAX_3D_MESHES = 120;
/** piece ของชิ้นที่เป็นผ้าแต่ไม่มีชิ้นแบบตัดให้จับคู่ (ผ้าซับ · หนังขอบ ฯลฯ) */
export const MESH_FABRIC = "fabric";
/** ชิ้นที่ตั้งเองโดยไม่ผูกชิ้นแบบตัด (ไม่ใช่ผ้า / ผ้าไม่มีชิ้น) */
export const isOwnMesh = (m: Pick<Lay3dMesh, "piece"> | null | undefined) => m?.piece === "none" || m?.piece === MESH_FABRIC;
/** ผ้าของชิ้นที่ไม่มีชิ้นแบบตัด (ไม่ได้ตั้ง = ผ้าลาย) */
export const meshFill = (m: Pick<Lay3dMesh, "fill">): LayFill => m.fill ?? { kind: "fabric" };
export const MODEL3D_TARGET_BYTES = 1_500_000;
export const MODEL3D_ACCEPT = ".glb,.gltf,model/gltf-binary";
const KEY = /^[A-Za-z0-9._/:%?=&-]{1,600}$/;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const num = (v: unknown, lo: number, hi: number): number | null => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

export function clean3d(raw: unknown, inner = false): Lay3d | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const file = String(o.file ?? "");
  const scale = num(o.scale, 1e-6, 1e6);
  if (!KEY.test(file) || !scale || !Array.isArray(o.meshes)) return null;
  const meshes: Lay3dMesh[] = [];
  for (const r of o.meshes.slice(0, MAX_3D_MESHES)) {
    const q = (r ?? {}) as Record<string, unknown>;
    const m: Lay3dMesh = { name: String(q.name ?? "").slice(0, 80), area: num(q.area, 0, 1e7) ?? 0 };
    const pc = String(q.piece ?? "");
    if (pc === "none" || ID.test(pc)) m.piece = pc;
    if (pc === MESH_FABRIC) { const fl = cleanFill(q.fill); if (fl && fl.kind !== "fabric") m.fill = fl; }
    if (typeof q.pname === "string" && q.pname.trim()) m.pname = q.pname.trim().slice(0, 80);
    const rot = Number(q.rot); if (rot === 1 || rot === 2 || rot === 3) m.rot = rot;
    if (q.flip === true) m.flip = true;
    if (q.by === "name" || q.by === "area" || q.by === "user") m.by = q.by;
    const sm = num(q.same, 0, MAX_3D_MESHES); if (sm != null && Number.isInteger(sm)) m.same = sm;
    meshes.push(m);
  }
  const out: Lay3d = { file, src: String(o.src ?? "").slice(0, 120), bytes: num(o.bytes, 0, 1e9) ?? 0, scale, meshes };
  const sb = num(o.srcBytes, 0, 1e10); if (sb != null) out.srcBytes = sb;
  const d = num(o.diff, 0, 1e6); if (d != null) out.diff = Math.round(d * 10) / 10;
  const tr = num(o.tris, 0, 1e8); if (tr != null) out.tris = Math.round(tr);
  if (typeof o.at === "string") out.at = o.at.slice(0, 40);
  if (o.drape && typeof o.drape === "object") {
    const dr = o.drape as Record<string, unknown>, f = String(dr.file ?? "");
    if (KEY.test(f)) out.drape = { file: f, on: dr.on !== false, params: cleanDrapeParams(dr.params), ...(dr.hand === true ? { hand: true } : {}), ...(typeof dr.at === "string" ? { at: dr.at.slice(0, 40) } : {}) };
  }
  if (!inner && o.close && typeof o.close === "object") {
    const c = o.close as Record<string, unknown>, f = String(c.file ?? ""), b = String(c.base ?? "");
    if (KEY.test(f) && KEY.test(b)) out.close = { file: f, base: b, on: c.on !== false, ...(c.first === true ? { first: true } : {}), params: cleanCloseParams(c.params), ...(typeof c.at === "string" ? { at: c.at.slice(0, 40) } : {}) };
  }
  if (!inner && o.open) { const op = clean3d(o.open, true); if (op) out.open = op; }
  return out;
}

/** โมเดลตอนเปิด: ชิ้นที่ขนาดเท่าชิ้นของโมเดลตอนปิด (±5%) และลำดับในไฟล์ใกล้กัน = ชิ้นเดียวกัน → ใช้คู่เดิม (ชิ้น · ผ้า · หมุน · กลับด้าน)
 *  ชิ้นที่มีแค่ตอนเปิด (เช่น ผ้าซับด้านใน) = ใช้ผลจับคู่จากรูปร่างของไฟล์ใหม่ */
export function carryMatches(base: Lay3dMesh[], next: Lay3dMesh[]): { meshes: Lay3dMesh[]; carried: number } {
  const used = new Set<number>();
  let carried = 0;
  const meshes = next.map((m, i) => {
    let best = -1, bd = Infinity;
    base.forEach((b, j) => {
      if (used.has(j) || !(b.area > 0) || !(m.area > 0)) return;
      const r = Math.abs(m.area - b.area) / b.area;
      if (r > 0.05) return;
      const d = Math.abs(j - i) + r * 10;
      if (d < bd) { bd = d; best = j; }
    });
    if (best < 0) return m;
    used.add(best); carried++;
    const b = base[best], n: Lay3dMesh = { name: m.name, area: m.area, same: best };
    if (b.piece) n.piece = b.piece;
    if (b.pname) n.pname = b.pname;
    if (b.fill) n.fill = b.fill;
    if (b.rot) n.rot = b.rot;
    if (b.flip) n.flip = true;
    if (b.by) n.by = b.by;
    return n;
  });
  return { meshes, carried };
}

/** ชื่อชิ้นจาก CLO มักมีท้าย เช่น "Front_1" "Front.001" "Front_Mesh" "Front (2)" → ตัดออก */
export function meshBaseName(raw: string): string {
  return raw.trim()
    .replace(/[_\s-]*(mesh|matshape|shape|geometry|geo|primitive)\d*$/i, "")
    .replace(/[_\s.-]*\(?\d{1,3}\)?$/, "")
    .replace(/[_\s.-]+$/, "")
    .trim();
}

/** พื้นที่ผิวเย็บของชิ้น (ซม.²) × จำนวนที่ตัด */
export const pieceSewArea = (p: Pick<LayPiece, "shape" | "holes" | "allow">): number => {
  const l = pieceLocal(p, false);
  return Math.abs(polyArea(l.sew.length ? l.sew : l.cut));
};

const UNITS = [100, 1, 0.1, 2.54];
/** เดาหน่วยไฟล์: พื้นที่ในไฟล์ (หน่วย²) เทียบพื้นที่แบบตัด (ซม.²) → ตัวคูณที่ใกล้สุด + ต่างกันกี่ % */
export function unitScale(fileArea: number, pieceArea: number): { scale: number; diff: number } {
  if (!(fileArea > 0) || !(pieceArea > 0)) return { scale: 100, diff: 0 };
  const f = Math.sqrt(pieceArea / fileArea);
  let best = UNITS[0];
  for (const u of UNITS) if (Math.abs(Math.log(u / f)) < Math.abs(Math.log(best / f))) best = u;
  const diff = (Math.abs(fileArea * best * best - pieceArea) / pieceArea) * 100;
  return { scale: best, diff: Math.round(diff * 10) / 10 };
}

/** เดาหน่วยจากขนาดกระเป๋า (ด้านยาวสุดในหน่วยไฟล์) เมื่อยังไม่มีชิ้นแบบให้เทียบ · กระเป๋า ≈ 40 ซม. · ไม่เดานิ้ว (CLO ส่งออก ม./ซม./มม.) */
export function unitFromSpan(span: number): number {
  if (!(span > 0)) return 100;
  let best = 100;
  for (const u of [100, 1, 0.1]) if (Math.abs(Math.log((span * u) / 40)) < Math.abs(Math.log((span * best) / 40))) best = u;
  return best;
}

/**
 * ชั้นตามของ CLO (ผิวใน = พื้นที่เท่าชั้นก่อนหน้า · ขอบหนา = เล็กกว่า 3% ของชั้นหลัก 1–2 ชั้นก่อนหน้า) โดยไม่สนว่าจับคู่แล้วหรือยัง
 *   ใช้กันชั้นตามไปแย่งชิ้นแบบตอนเดาจากพื้นที่ (เจ้าของเจอ 2026-12-17: ขอบแผงหน้าแย่งชิ้นเล็ก) · ไฟล์ที่ไม่ใช่แบบ CLO (ชั้นตามน้อยกว่า 40%) = ไม่มีชั้นตาม
 */
export function layerFollowers(meshes: Pick<Lay3dMesh, "area">[]): boolean[] {
  // ขอบหนา = เล็กกว่า 8% ของผิว (หูหิ้ว/สายแคบ ขอบใหญ่ถึง 6% · เดิม 3% ทำให้ B-50 ไม่ผ่านเกณฑ์ไฟล์ CLO · 2026-12-17)
  const EDGE = 0.08;
  const out = meshes.map(() => false);
  const same = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) < 0.06;
  meshes.forEach((m, i) => {
    if (i > 0 && !out[i - 1] && same(m.area, meshes[i - 1].area)) { out[i] = true; return; }
    for (const j of [i - 1, i - 2]) if (j >= 0 && !out[j] && meshes[j].area > 0 && m.area < meshes[j].area * EDGE) { out[i] = true; return; }
  });
  // ไฟล์ CLO จริง = มีชุด 3 ชั้น (ผิว · ผิวใน · ขอบเล็ก) เรียงกันเยอะ · ไฟล์ทั่วไปที่มีชิ้นซ้าย/ขวาขนาดเท่ากันติดกัน ≠ CLO
  let tri = 0;
  for (let i = 0; i + 2 < meshes.length; i++) if (same(meshes[i].area, meshes[i + 1].area) && meshes[i + 2].area < meshes[i].area * EDGE) { tri++; i += 2; }
  const live = meshes.filter((m) => m.area > 0).length;
  return tri * 3 >= live * 0.4 ? out : meshes.map(() => false);
}

/** ชื่อ → ชิ้น: ตัวอักษร (A, B…) · ชื่อตรง · ชื่อมีคำนี้ */
function byName(name: string, pieces: Pick<LayPiece, "id" | "name">[]): string | null {
  const r = meshBaseName(name).toLowerCase();
  if (!r || /^(pattern|piece|object|node|mesh)[_\s-]*\d*$/i.test(r)) return null;
  const eq = pieces.find((p) => p.name.trim().toLowerCase() === r);
  if (eq) return eq.id;
  const lt = pieces.findIndex((_, i) => letterOf(i).toLowerCase() === r);
  if (lt >= 0) return pieces[lt].id;
  const inc = pieces.find((p) => p.name.trim().length >= 2 && (p.name.toLowerCase().includes(r) || r.includes(p.name.trim().toLowerCase())));
  return inc?.id ?? null;
}

/**
 * จับคู่ชิ้นในโมเดลกับชิ้นแบบตัด · fileAreas = พื้นที่แต่ละชิ้นในหน่วยไฟล์
 *   1) ชื่อ  2) เดาหน่วยจากคู่ที่ชื่อตรง (ไม่มี = พื้นที่รวม)  3) ที่เหลือเดาจากพื้นที่ใกล้สุด (ชิ้นตัด ×2 รับได้ 2 ชิ้น) · ต่างเกิน 35% = ไม่เดา
 */
export function matchMeshes(meshes: { name: string; area: number }[], pieces: LayPiece[], span = 0): { meshes: Lay3dMesh[]; scale: number; diff: number } {
  const ids = meshes.map((m) => byName(m.name, pieces));
  const pa = new Map(pieces.map((p) => [p.id, pieceSewArea(p)]));
  let fa = 0, pA = 0;
  ids.forEach((id, i) => { if (id) { fa += meshes[i].area; pA += pa.get(id) ?? 0; } });
  if (!fa) { fa = meshes.reduce((s, m) => s + m.area, 0); pA = pieces.filter((p) => !p.skip).reduce((s, p) => s + (pa.get(p.id) ?? 0) * Math.max(1, p.count), 0); }
  const { scale, diff } = pA > 0 || !(span > 0) ? unitScale(fa, pA) : { scale: unitFromSpan(span), diff: 0 };   // ยังไม่มีชิ้นแบบ = เดาจากขนาดกระเป๋า (เดิมเดา 100 = พื้นที่เกินจริง 10,000 เท่า)
  const follow = layerFollowers(meshes);
  const left = new Map(pieces.map((p) => [p.id, Math.max(1, p.count)]));
  ids.forEach((id) => { if (id) left.set(id, (left.get(id) ?? 1) - 1); });
  const out: Lay3dMesh[] = meshes.map((m, i) => {
    const area = Math.round(m.area * scale * scale * 10) / 10;
    const id = ids[i];
    const p = id ? pieces.find((x) => x.id === id) : null;
    return p ? { name: m.name, area, piece: p.id, pname: p.name, by: "name" } : { name: m.name, area };
  });
  // เดาจากพื้นที่: ชิ้นใหญ่ก่อน
  const order = out.map((m, i) => i).filter((i) => !out[i].piece && !follow[i]).sort((a, b) => out[b].area - out[a].area);
  for (const i of order) {
    let best: LayPiece | null = null, err = Infinity;
    for (const p of pieces) {
      if ((left.get(p.id) ?? 0) <= 0) continue;
      const a = pa.get(p.id) ?? 0; if (!a) continue;
      const e = Math.abs(out[i].area - a) / a;
      if (e < err) { err = e; best = p; }
    }
    if (best && err <= 0.35) {
      out[i] = { ...out[i], piece: best.id, pname: best.name, by: "area" };
      left.set(best.id, (left.get(best.id) ?? 1) - 1);
    }
  }
  return { meshes: out, scale, diff };
}

/** ชั้น i กับ j เป็นผิว 2 ด้านของผ้าผืนเดียวกันได้ไหม (ดูจากตำแหน่ง) · ไม่ส่ง = ดูแค่พื้นที่ */
export type PairCheck = (i: number, j: number) => boolean;
const anyPair: PairCheck = () => true;
/**
 * ผิวคู่จริงต้องอยู่ที่เดียวกัน (กรอบรอบชิ้นต่างกันไม่เกิน 5% ของขนาดชิ้น)
 *   กันชิ้นซ้าย/ขวาขนาดเท่ากันที่เรียงติดกันในไฟล์ ถูกมองเป็นผิวใน แล้วโดนซ่อนไปข้างหนึ่ง (เจ้าของเจอที่ Kelly 20 · 2026-12-23)
 */
export function pairByPlace(shapes: { pos: ArrayLike<number> }[]): PairCheck {
  const boxes = shapes.map(({ pos }) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < pos.length; k++) { const a = k % 3; if (pos[k] < b[a]) b[a] = pos[k]; if (pos[k] > b[a + 3]) b[a + 3] = pos[k]; }
    return b;
  });
  return (i, j) => {
    const a = boxes[i], b = boxes[j];
    if (!a || !b || !Number.isFinite(a[0]) || !Number.isFinite(b[0])) return true;   // ไม่มีรูปทรงให้เทียบ = ดูแค่พื้นที่
    const size = Math.max(Math.hypot(a[3] - a[0], a[4] - a[1], a[5] - a[2]), Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]));
    return a.every((v, k) => Math.abs(v - b[k]) <= size * 0.05);
  };
}

/**
 * ชั้นคู่ของ CLO: ไฟล์ส่งออกแต่ละชิ้นเป็น 3 ชั้นเรียงกัน = ผิวนอก · ผิวใน (ห่าง ~1 มม. พื้นที่เท่ากัน) · ขอบหนา (เล็กมาก)
 *   ชั้นที่ยังไม่จับคู่ แต่อยู่ติดกับชั้นที่จับแล้ว → ใช้ชิ้นเดียวกัน (ไม่งั้นผิวเทาซ้อนผิวผ้า = ลายด่างขาว z-fighting · เจ้าของเจอ 2026-12-15)
 *   คืนค่า = เลขชั้นหลักที่ตาม (null = ไม่ใช่ชั้นคู่)
 */
export function meshTwins(meshes: Pick<Lay3dMesh, "piece" | "area">[], pair: PairCheck = anyPair): (number | null)[] {
  const out: (number | null)[] = meshes.map(() => null);
  const real = (j: number) => j >= 0 && j < meshes.length && !!meshes[j].piece && meshes[j].piece !== "none";
  const same = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) < 0.06;
  // ผิวใน: พื้นที่เท่ากับชั้นข้าง ๆ ที่จับแล้ว
  meshes.forEach((m, i) => {
    if (m.piece) return;
    for (const j of [i - 1, i + 1]) if (real(j) && same(m.area, meshes[j].area) && pair(i, j)) { out[i] = j; return; }
  });
  // ขอบหนา: ชิ้นเล็กต่อท้าย (ไม่เกิน 2 ชั้นถัดจากชั้นหลัก)
  meshes.forEach((m, i) => {
    if (m.piece || out[i] != null) return;
    for (const j of [i - 1, i - 2]) {
      const base = j >= 0 ? (real(j) ? j : out[j]) : null;
      if (base != null && m.area < meshes[base].area * 0.03) { out[i] = base; return; }
    }
  });
  return out;
}

/** สัดส่วนสามเหลี่ยมที่หันออกจากจุด c (0–1) — ใช้เลือกผิวนอกของผิวคู่ CLO */
export function outwardShare(pos: ArrayLike<number>, idx: ArrayLike<number>, c: [number, number, number]): number {
  let out = 0, n = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[d] - pos[a], wy = pos[d + 1] - pos[a + 1], wz = pos[d + 2] - pos[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const gx = (pos[a] + pos[b] + pos[d]) / 3 - c[0], gy = (pos[a + 1] + pos[b + 1] + pos[d + 1]) / 3 - c[1], gz = (pos[a + 2] + pos[b + 2] + pos[d + 2]) / 3 - c[2];
    if (nx * gx + ny * gy + nz * gz >= 0) out++;
    n++;
  }
  return n ? out / n : 0;
}

/**
 * ผิวคู่ของ CLO = ผ้าผืนเดียวกัน 2 ด้าน (ตำแหน่งเดียวกันเป๊ะ · หันหน้าคนละทาง: ผิวนอกหันออก ผิวในหันเข้า — วัดจากไฟล์จริง 2026-12-15)
 *   ทั้งคู่จับกับชิ้นแล้ว = "front" → ตัวประกอบเลือกผิวที่หันออก (outwardShare) โชว์ 2 ด้าน อีกตัวซ่อน
 *     (โชว์ด้านเดียวไม่ได้: ไฟล์จริงมีสามเหลี่ยมกลับด้านปน ~16% = เป็นรู · เจ้าของเจอ 2026-12-15 รอบ 3)
 *   ตัวหนึ่งยังไม่จับ/ไม่ใช่ผ้า = ซ่อนตัวนั้น ("hide") ตัวที่จับแล้วโชว์ 2 ด้าน · ไม่ใช่คู่ = null
 */
export function meshSides(meshes: Pick<Lay3dMesh, "piece" | "area">[], pair: PairCheck = anyPair): ("front" | "hide" | null)[] {
  const out: ("front" | "hide" | null)[] = meshes.map(() => null);
  const real = (m: Pick<Lay3dMesh, "piece">) => !!m.piece && m.piece !== "none";
  for (let i = 1; i < meshes.length; i++) {
    const a = meshes[i - 1], b = meshes[i];
    if (out[i - 1] || !(a.area > 0 && b.area > 0) || Math.abs(a.area - b.area) / Math.max(a.area, b.area) >= 0.06 || !pair(i - 1, i)) continue;
    if (real(a) && real(b)) { out[i - 1] = "front"; out[i] = "front"; }
    else if (real(a)) out[i] = "hide";
    else if (real(b)) out[i - 1] = "hide";
    else if (a.piece === "none" && b.piece !== "none") out[i] = "hide";
    // ทั้งคู่ยังไม่จับ = ปล่อยปกติ (โชว์สีเทาให้รู้ว่ายังไม่จับ)
  }
  return out;
}

/**
 * ชั้นที่ต้องดันลึก (ผิวคู่ทับกันห่าง ~1 มม.): ของคู่ที่ติดกัน พื้นที่เท่ากัน → ตัวที่ "ด้อยกว่า" อยู่ล่าง
 *   ด้อยกว่า = ยังไม่จับ < ไม่ใช่ผ้า < จับกับชิ้นแล้ว · เท่ากัน = พื้นที่เล็กกว่า (ผิวใน)
 *   กันลายด่างเมื่อผิวในถูกจับกับชิ้นอื่น (เช่น ผิวในของหน้า → ก้น) — ผิวที่ชนะโชว์ด้านนอก (เจ้าของเจอ 2026-12-15 รอบ 2)
 */
export function meshUnder(meshes: Pick<Lay3dMesh, "piece" | "area">[]): boolean[] {
  const out = meshes.map(() => false);
  const rank = (m: Pick<Lay3dMesh, "piece">) => (!m.piece ? 0 : m.piece === "none" ? 1 : 2);
  for (let i = 1; i < meshes.length; i++) {
    const a = meshes[i - 1], b = meshes[i];
    if (out[i - 1] || !(a.area > 0 && b.area > 0) || Math.abs(a.area - b.area) / Math.max(a.area, b.area) >= 0.06) continue;
    const loseB = rank(b) < rank(a) || (rank(b) === rank(a) && b.area <= a.area);
    out[loseB ? i : i - 1] = true;
  }
  return out;
}

/**
 * จับคู่ใหม่จากรูปทรง (ปุ่ม "จับคู่อัตโนมัติ" ในป๊อป · เจ้าของขอ 2026-12-15)
 *   เก็บคู่ที่คนเลือกเอง / ตรงชื่อ / "ไม่ใช่ผ้า" ไว้ · ที่เหลือเดาใหม่ด้วย พื้นที่ + สัดส่วนกว้าง:ยาว (หมุน 90° ก็นับ) · ชิ้นตัด ×2 รับได้ 2 ชิ้น
 *   ห่างเกินไป (คะแนน > 0.45) = ไม่เดา · คืนค่า meshes ใหม่ + จำนวนที่เดาได้
 */
export function rematchByShape(meshes: Lay3dMesh[], aspects: (number | null)[], pieces: LayPiece[]): { meshes: Lay3dMesh[]; guessed: number } {
  const keep = (m: Lay3dMesh) => isOwnMesh(m) || (m.piece && (m.by === "user" || m.by === "name"));
  const out: Lay3dMesh[] = meshes.map((m) => {
    if (keep(m)) return m;
    const n: Lay3dMesh = { ...m }; delete n.piece; delete n.pname; delete n.by; delete n.rot; return n;
  });
  const twin = meshTwins(out);   // ผิวใน/ขอบของชิ้นที่จับแล้ว = ไม่ต้องเดา
  const follow = layerFollowers(out);   // ผิวใน/ขอบของชิ้นที่ยังไม่จับ = ไม่เดาเหมือนกัน (ไม่งั้นแย่งชิ้นแบบ)
  const left = new Map(pieces.filter((p) => !p.skip).map((p) => [p.id, Math.max(1, p.count)]));
  for (const m of out) if (m.piece && left.has(m.piece)) left.set(m.piece, (left.get(m.piece) ?? 1) - 1);
  const info = new Map(pieces.map((p) => { const b = sewBox(p); return [p.id, { a: pieceSewArea(p), w: b.w, h: b.h }]; }));
  const cand: { i: number; p: LayPiece; s: number }[] = [];
  out.forEach((m, i) => {
    if (m.piece || !(m.area > 0) || twin[i] != null || follow[i]) return;
    const asp = aspects[i];
    for (const p of pieces) {
      const q = info.get(p.id); if (!q || !q.a || !left.has(p.id)) continue;
      const ea = Math.abs(Math.log(m.area / q.a));
      const pa = q.w / Math.max(q.h, 1e-6);
      const es = asp && asp > 0 ? Math.min(Math.abs(Math.log(asp / pa)), Math.abs(Math.log(asp * pa))) : 0.2;
      cand.push({ i, p, s: ea + 0.6 * es });
    }
  });
  cand.sort((a, b) => a.s - b.s);
  let guessed = 0;
  for (const c of cand) {
    if (c.s > 0.45) break;
    if (out[c.i].piece || (left.get(c.p.id) ?? 0) <= 0) continue;
    const q = info.get(c.p.id)!, asp = aspects[c.i];
    const rot = asp ? guessRot(asp, 1, q.w, q.h) : 0;
    out[c.i] = { ...out[c.i], piece: c.p.id, pname: c.p.name, by: "area", ...(rot ? { rot } : {}) };
    left.set(c.p.id, (left.get(c.p.id) ?? 1) - 1);
    guessed++;
  }
  return { meshes: out, guessed };
}

/** ชิ้นเล็กมาก (ด้าย · ป้าย · ฝีเข็ม) = พื้นที่ต่ำกว่า pct% ของทั้งหมด และยังไม่ได้ตั้ง */
export function tinyMeshes(meshes: Pick<Lay3dMesh, "area" | "piece">[], pct = 1): number[] {
  const total = meshes.reduce((s, m) => s + (m.area || 0), 0);
  if (!total) return [];
  return meshes.map((m, i) => (!m.piece && (m.area || 0) < (total * pct) / 100 ? i : -1)).filter((i) => i >= 0);
}

/** ชิ้นของกระเป๋าใบนี้ (ไซส์นี้): รหัสตรง → ชื่อตรง */
export function meshPiece(m: Pick<Lay3dMesh, "piece" | "pname">, pieces: LayPiece[]): LayPiece | null {
  if (!m.piece || isOwnMesh(m)) return null;
  return pieces.find((p) => p.id === m.piece) ?? (m.pname ? pieces.find((p) => (p.rawName ?? p.name) === m.pname) ?? null : null);
}

/** ชิ้นที่ 2 ของชิ้นเดียวกัน (เช่น ข้าง ×2) = ผ้าจากชิ้นที่วางเป็น copy 1 */
export function meshCopies(meshes: Pick<Lay3dMesh, "piece" | "pname">[]): number[] {
  const seen = new Map<string, number>();
  return meshes.map((m) => { const k = m.piece && !isOwnMesh(m) ? m.piece : ""; if (!k) return 0; const n = seen.get(k) ?? 0; seen.set(k, n + 1); return n; });
}

/** ด้านยาว/สั้นของ UV ไม่ตรงกับชิ้น (ตั้ง ↔ นอน) → หมุน 90° ให้เอง */
export function guessRot(uvW: number, uvH: number, pieceW: number, pieceH: number): 0 | 1 {
  if (!(uvW > 0 && uvH > 0 && pieceW > 0 && pieceH > 0)) return 0;
  const a = uvW / uvH, b = pieceW / pieceH;
  return Math.abs(Math.log(a / b)) > Math.abs(Math.log(a * b)) + 0.15 ? 1 : 0;
}

// ───────── ทรงกล่องอัตโนมัติ (ไม่มีโมเดล) ─────────
export type BoxFace = "front" | "back" | "left" | "right" | "bottom";
export type BoxLayout = { w: number; h: number; d: number; faces: { face: BoxFace; piece: LayPiece; copy: number }[]; handles: LayPiece[] };
const sewBox = (p: LayPiece) => { const l = pieceLocal(p, false); const P = l.sew.length ? l.sew : l.cut; const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };

/** กล่องจากชิ้น: หน้า/หลัง = ใหญ่สุด · ข้าง/ก้น = ความลึก · ไม่มีชิ้นข้าง = ลึก 1/4 ของกว้าง */
export function boxLayout(pieces: LayPiece[]): BoxLayout | null {
  const body = pieces.filter((p) => !isLining(p) && !["handle", "strap", "pocket"].includes(p.part));   // ชั้นซับ = ด้านในกล่อง (bag3d-build)
  if (!body.length) return null;
  const big = [...body].sort((a, b) => pieceSewArea(b) - pieceSewArea(a));
  const front = body.find((p) => p.part === "front") ?? big[0];
  const back = body.find((p) => p.part === "back") ?? (front.count >= 2 ? front : big.find((p) => p !== front) ?? front);
  const fb = sewBox(front);
  const side = body.find((p) => p.part === "side");
  const bottom = body.find((p) => p.part === "bottom");
  const sb = side ? sewBox(side) : null, bb = bottom ? sewBox(bottom) : null;
  const d = Math.max(2, Math.min(fb.w, bb ? Math.min(bb.w, bb.h) : sb ? Math.min(sb.w, sb.h) : fb.w / 4));
  const faces: BoxLayout["faces"] = [{ face: "front", piece: front, copy: 0 }, { face: "back", piece: back, copy: back === front ? 1 : 0 }];
  if (side) { faces.push({ face: "left", piece: side, copy: 0 }, { face: "right", piece: side, copy: side.count >= 2 ? 1 : 0 }); }
  if (bottom) faces.push({ face: "bottom", piece: bottom, copy: 0 });
  return { w: fb.w, h: fb.h, d, faces, handles: pieces.filter((p) => p.part === "handle").slice(0, 2) };
}

// ───────── ไฟล์รูปทรง (.json) ─────────
export type RawMesh = { name: string; pos: Float32Array; uv: Float32Array | null; idx: Uint32Array };
export type ShapeMesh = { name: string; pos: Float32Array; uv: Float32Array; idx: Uint32Array; uvBox: [number, number] };
type PackedMesh = { name: string; n: number; p: string; u: string; i: string; i32?: 1; ub: [number, number] };
export type PackedModel = { v: 1; unit: "cm"; box: [number, number, number, number, number, number]; meshes: PackedMesh[] };

function b64(u8: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function unb64(s: string): Uint8Array {
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
export function triArea(pos: Float32Array, idx: Uint32Array): number {
  let a = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i = idx[t] * 3, j = idx[t + 1] * 3, k = idx[t + 2] * 3;
    const ux = pos[j] - pos[i], uy = pos[j + 1] - pos[i + 1], uz = pos[j + 2] - pos[i + 2];
    const vx = pos[k] - pos[i], vy = pos[k + 1] - pos[i + 1], vz = pos[k + 2] - pos[i + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}

/** UV ของชิ้นเป็น 0–1 ในกรอบตัวเอง (ทิศรูป: v ลง) · ไม่มี UV = ฉายลงระนาบหลักของชิ้น */
export function normUv(pos: Float32Array, uv: Float32Array | null): { uv: Float32Array; w: number; h: number } {
  const n = pos.length / 3;
  let src = uv;
  if (!src || src.length !== n * 2) {
    // ระนาบหลัก: แกนที่ช่วงกว้างสุด 2 แกน
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
    const ax = [0, 1, 2].sort((a, b) => (hi[b] - lo[b]) - (hi[a] - lo[a]));
    const [a, b] = ax[0] === 1 || ax[1] === 1 ? [ax.find((k) => k !== 1)!, 1] : [ax[0], ax[1]];
    src = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { src[i * 2] = pos[i * 3 + a]; src[i * 2 + 1] = -pos[i * 3 + b]; }
  }
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) { u0 = Math.min(u0, src[i * 2]); u1 = Math.max(u1, src[i * 2]); v0 = Math.min(v0, src[i * 2 + 1]); v1 = Math.max(v1, src[i * 2 + 1]); }
  const w = u1 - u0 || 1, h = v1 - v0 || 1;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { out[i * 2] = (src[i * 2] - u0) / w; out[i * 2 + 1] = (src[i * 2 + 1] - v0) / h; }
  return { uv: out, w, h };
}

/** ลดจุด (รวมจุดที่อยู่ในช่องตารางเดียวกัน) · cell = ขนาดช่อง (หน่วยเดียวกับ pos) */
export function decimate(pos: Float32Array, uv: Float32Array, idx: Uint32Array, cell: number): { pos: Float32Array; uv: Float32Array; idx: Uint32Array } {
  if (!(cell > 0)) return { pos, uv, idx };
  const n = pos.length / 3, map = new Uint32Array(n), keyTo = new Map<string, number>();
  const P: number[] = [], U: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] / cell)},${Math.round(pos[i * 3 + 1] / cell)},${Math.round(pos[i * 3 + 2] / cell)}`;
    let j = keyTo.get(k);
    if (j === undefined) { j = P.length / 3; keyTo.set(k, j); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); U.push(uv[i * 2], uv[i * 2 + 1]); }
    map[i] = j;
  }
  const I: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = map[idx[t]], b = map[idx[t + 1]], c = map[idx[t + 2]];
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  return { pos: new Float32Array(P), uv: new Float32Array(U), idx: new Uint32Array(I) };
}

/** เก็บเป็นไฟล์เล็ก: ตำแหน่ง 16 บิตในกรอบโมเดล · UV 16 บิต · scale = หน่วยไฟล์ → ซม. */
export function packModel(meshes: ShapeMesh[], scale: number): PackedModel {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) for (let i = 0; i < m.pos.length; i++) { const k = i % 3, v = m.pos[i] * scale; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
  const span = [0, 1, 2].map((k) => hi[k] - lo[k] || 1);
  return {
    v: 1, unit: "cm", box: [lo[0], lo[1], lo[2], span[0], span[1], span[2]],
    meshes: meshes.map((m) => {
      const n = m.pos.length / 3, p = new Uint16Array(n * 3), u = new Uint16Array(n * 2);
      for (let i = 0; i < n * 3; i++) { const k = i % 3; p[i] = Math.round(((m.pos[i] * scale - lo[k]) / span[k]) * 65535); }
      for (let i = 0; i < n * 2; i++) u[i] = Math.round(Math.min(1, Math.max(0, m.uv[i])) * 65535);
      const i32 = n > 65535;
      const ix = i32 ? new Uint32Array(m.idx) : new Uint16Array(m.idx);
      return { name: m.name, n, p: b64(new Uint8Array(p.buffer)), u: b64(new Uint8Array(u.buffer)), i: b64(new Uint8Array(ix.buffer)), ...(i32 ? { i32: 1 as const } : {}), ub: m.uvBox };
    }),
  };
}

export function unpackModel(j: PackedModel): ShapeMesh[] {
  if (!j || j.v !== 1 || !Array.isArray(j.meshes)) throw new Error("bad model file");
  const [x0, y0, z0, sx, sy, sz] = j.box, lo = [x0, y0, z0], span = [sx, sy, sz];
  return j.meshes.map((m) => {
    const pb = unb64(m.p), ub = unb64(m.u), ib = unb64(m.i);
    const p = new Uint16Array(pb.buffer, pb.byteOffset, pb.byteLength / 2), u = new Uint16Array(ub.buffer, ub.byteOffset, ub.byteLength / 2);
    const pos = new Float32Array(p.length), uv = new Float32Array(u.length);
    for (let i = 0; i < p.length; i++) { const k = i % 3; pos[i] = (p[i] / 65535) * span[k] + lo[k]; }
    for (let i = 0; i < u.length; i++) uv[i] = u[i] / 65535;
    const idx = m.i32 ? new Uint32Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.byteLength)) : Uint32Array.from(new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2));
    return { name: m.name, pos, uv, idx, uvBox: m.ub };
  });
}

/** ย่อจนไฟล์ไม่เกินเป้า: ไม่ย่อ → จำกัดสามเหลี่ยมต่อชิ้น (ชิ้นที่ละเอียดเกินเท่านั้นที่ถูกย่อ · เก็บรูปทรง) → สุดท้ายจริง ๆ ค่อยรวมช่องตาราง */
export function shrinkToTarget(meshes: ShapeMesh[], scale: number, target = MODEL3D_TARGET_BYTES): { packed: PackedModel; json: string; tris: number; cell: number } {
  const make = (ms: ShapeMesh[], cell: number) => { const packed = packModel(ms, scale); return { packed, json: JSON.stringify(packed), tris: ms.reduce((n, m) => n + m.idx.length / 3, 0), cell }; };
  // ประมาณขนาดก่อน (จุดละ 10 ไบต์ · สามเหลี่ยมละ 6 ไบต์ · base64) — ไม่ต้องสร้างไฟล์จริงทุกรอบ
  const guess = (ms: ShapeMesh[]) => ms.reduce((n, m) => n + ((m.pos.length / 3) * 10 + m.idx.length * 2) * (4 / 3) + 90, 0);
  let cur = meshes.map((m) => ({ ...m, ...dropUnused(m) })), last = make(cur, 0);   // ไม่ตัดชิ้นที่ว่างทิ้ง — ลำดับต้องตรงกับ meshes ของแบบตัด
  if (last.json.length <= target) return last;
  for (const cap of [12000, 8000, 5000, 3000, 1800, 1000]) {
    cur = cur.map((m) => ({ ...m, ...simplifyMesh(m, cap) }));
    if (cap > 1000 && guess(cur) > target * 1.02) continue;
    last = make(cur, 0);
    if (last.json.length <= target) return last;
  }
  for (const cellCm of [0.3, 0.5, 0.8, 1.2, 2, 3]) {
    last = make(cur.map((m) => ({ ...m, ...decimate(m.pos, m.uv, m.idx, cellCm / scale) })), cellCm);
    if (last.json.length <= target) return last;
  }
  return last;
}

/** อัปไฟล์เดิมซ้ำ (จำนวนชิ้นและพื้นที่ตรงกันทุกชิ้น) → เก็บการจับคู่/ค่าที่ตั้งไว้ · ไฟล์คนละตัว = null */
export function keepMatches(old: Lay3dMesh[] | null | undefined, next: Lay3dMesh[]): Lay3dMesh[] | null {
  if (!old?.length || old.length !== next.length) return null;
  if (!old.every((o, i) => Math.abs((o.area || 0) - (next[i].area || 0)) <= Math.max(0.5, (o.area || 0) * 0.01))) return null;
  return old.map((o, i) => ({ ...o, area: next[i].area }));
}

// ───────── รูปทรงกล่องอัตโนมัติเป็นจุด/สามเหลี่ยม (ซม. · แกน y ขึ้น · ด้านหน้าหัน +z) ─────────
export type GeoPart = { key: string; piece: LayPiece | null; copy: number; pos: Float32Array; uv: Float32Array; idx: Uint32Array };
/** แผ่นสี่เหลี่ยม: มุม a (ซ้ายบนของรูป) · ไปขวา = ex · ลงล่าง = ey */
function quad(a: number[], ex: number[], ey: number[], seg = 8): { pos: Float32Array; uv: Float32Array; idx: Uint32Array } {
  const n = seg + 1, pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / seg, v = j / seg, k = j * n + i;
    for (let c = 0; c < 3; c++) pos[k * 3 + c] = a[c] + ex[c] * u + ey[c] * v;
    uv[k * 2] = u; uv[k * 2 + 1] = v;
    if (i < seg && j < seg) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
  }
  return { pos, uv, idx: new Uint32Array(idx) };
}
/** หูหิ้วโค้ง (ครึ่งวงรีท่อกลม) เหนือขอบบน */
function handleArc(cx: number, top: number, z: number, span: number, rise: number, r: number): { pos: Float32Array; uv: Float32Array; idx: Uint32Array } {
  const S = 24, R = 8, P: number[] = [], U: number[] = [], I: number[] = [];
  for (let s = 0; s <= S; s++) {
    const a = Math.PI * (s / S), x = cx - Math.cos(a) * span / 2, y = top + Math.sin(a) * rise;
    const tx = Math.sin(a) * span / 2, ty = Math.cos(a) * rise, tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl, ny = tx / tl;   // ตั้งฉากกับทางเดินในระนาบ xy
    for (let k = 0; k <= R; k++) {
      const b = (2 * Math.PI * k) / R;
      P.push(x + nx * Math.cos(b) * r, y + ny * Math.cos(b) * r, z + Math.sin(b) * r);
      U.push(s / S, k / R);
    }
  }
  for (let s = 0; s < S; s++) for (let k = 0; k < R; k++) { const a = s * (R + 1) + k, b = a + R + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  return { pos: new Float32Array(P), uv: new Float32Array(U), idx: new Uint32Array(I) };
}
export function boxGeometry(L: BoxLayout): GeoPart[] {
  const { w, h, d } = L, x0 = -w / 2, z0 = d / 2;
  const out: GeoPart[] = [];
  for (const f of L.faces) {
    const g = f.face === "front" ? quad([x0, h, z0], [w, 0, 0], [0, -h, 0])
      : f.face === "back" ? quad([-x0, h, -z0], [-w, 0, 0], [0, -h, 0])
      : f.face === "left" ? quad([x0, h, -z0], [0, 0, d], [0, -h, 0])
      : f.face === "right" ? quad([-x0, h, z0], [0, 0, -d], [0, -h, 0])
      : quad([x0, 0, z0], [w, 0, 0], [0, 0, -d]);
    out.push({ key: f.face, piece: f.piece, copy: f.copy, ...g });
  }
  L.handles.forEach((p, i) => {
    const z = i === 0 ? z0 * 0.98 : -z0 * 0.98;
    out.push({ key: `handle${i}`, piece: p, copy: 0, ...handleArc(0, h, z, w * 0.45, Math.min(h * 0.45, w * 0.35), Math.max(0.6, Math.min(1.4, w / 40))) });
  });
  if (L.handles.length === 1) out.push({ key: "handle1", piece: L.handles[0], copy: L.handles[0].count >= 2 ? 1 : 0, ...handleArc(0, h, -z0 * 0.98, w * 0.45, Math.min(h * 0.45, w * 0.35), Math.max(0.6, Math.min(1.4, w / 40))) });
  return out;
}

/** หมุน/พลิก UV ของชิ้น (รอบกลาง 0.5) */
export function turnUv(uv: Float32Array, rot = 0, flip = false): Float32Array {
  if (!rot && !flip) return uv;
  const out = new Float32Array(uv.length);
  for (let i = 0; i < uv.length; i += 2) {
    let u = uv[i], v = uv[i + 1];
    if (flip) u = 1 - u;
    for (let r = 0; r < rot; r++) { const t = u; u = 1 - v; v = t; }
    out[i] = u; out[i + 1] = v;
  }
  return out;
}

// ── แสง · โทนสี ของภาพ 3D (เจ้าของขอ 2026-12-13 · ข้อ 1,2,3,4,6) ──
/** dx,dy = ทิศไฟเทียบจอ (-1..1 · 0,0 = ส่องหน้าตรง · dy ลบ = ไฟจากด้านบน) · power/amb 0..2 / 0..1 · kelvin 2700–9000 · flat = สีจริง (ไม่มีแสงเงา) */
export type Light3d = { preset: string; dx: number; dy: number; power: number; amb: number; kelvin: number; shadow: boolean; flat: boolean; bg: Bg3d };
export type Bg3d = "white" | "grey" | "wood" | "linen";
export const BG3D: Record<Bg3d, { th: string; en: string; color: string; css: string }> = {
  white: { th: "ขาว", en: "White", color: "#ffffff", css: "#ffffff" },
  grey: { th: "เทาอ่อน", en: "Light grey", color: "#eef1f5", css: "#eef1f5" },
  wood: { th: "ไม้", en: "Wood", color: "#c9a57c", css: "repeating-linear-gradient(90deg,#c9a57c 0 22px,#bf9a70 22px 26px,#cfac84 26px 52px,#c29d73 52px 55px)" },
  linen: { th: "ผ้าลินิน", en: "Linen", color: "#ebe4d6", css: "repeating-linear-gradient(0deg,rgba(0,0,0,.035) 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,rgba(0,0,0,.03) 0 1px,transparent 1px 3px),#ebe4d6" },
};
export const LIGHT_PRESETS: Record<string, { th: string; en: string; v: Omit<Light3d, "preset" | "bg"> }> = {
  studio: { th: "สตูดิโอ", en: "Studio", v: { dx: -0.45, dy: -0.5, power: 1, amb: 0.45, kelvin: 5500, shadow: true, flat: false } },
  warm: { th: "แดดอุ่น", en: "Warm sun", v: { dx: 0.6, dy: -0.4, power: 1.2, amb: 0.35, kelvin: 3600, shadow: true, flat: false } },
  room: { th: "ไฟห้อง", en: "Room light", v: { dx: 0, dy: -0.8, power: 0.8, amb: 0.6, kelvin: 3000, shadow: true, flat: false } },
  flat: { th: "สีจริง", en: "True colour", v: { dx: 0, dy: 0, power: 0, amb: 1, kelvin: 6500, shadow: false, flat: true } },
};
export const DEFAULT_LIGHT: Light3d = { preset: "studio", ...LIGHT_PRESETS.studio.v, bg: "grey" };
const clampN = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export function cleanLight(raw: unknown): Light3d {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, d = DEFAULT_LIGHT;
  let dx = clampN(o.dx, -1, 1, d.dx), dy = clampN(o.dy, -1, 1, d.dy);
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  return {
    preset: typeof o.preset === "string" && (o.preset in LIGHT_PRESETS || o.preset === "custom") ? o.preset : d.preset,
    dx, dy, power: clampN(o.power, 0, 2, d.power), amb: clampN(o.amb, 0, 1, d.amb), kelvin: Math.round(clampN(o.kelvin, 2700, 9000, d.kelvin)),
    shadow: typeof o.shadow === "boolean" ? o.shadow : d.shadow, flat: o.flat === true, bg: typeof o.bg === "string" && o.bg in BG3D ? (o.bg as Bg3d) : d.bg,
  };
}
/** สีของแสงตามอุณหภูมิ (เคลวิน) → [r,g,b] 0..1 (สูตร Tanner Helland) · 6500K ≈ ขาว */
export function kelvinRgb(k: number): [number, number, number] {
  const t = clampN(k, 1000, 40000, 6500) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  const c = (v: number) => Math.min(255, Math.max(0, v)) / 255;
  return [c(r), c(g), c(b)];
}
