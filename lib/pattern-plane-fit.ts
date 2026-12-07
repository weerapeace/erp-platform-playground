/**
 * 📐 แก้มุมเอียง + เลนส์โค้ง จาก marker หลายตัว — สูตรบริสุทธิ์ ไม่มีหน้าจอ (สเปก BOM §5 · เจ้าของเลือก 2026-12-07 ข้อเสนอ 1+2)
 *
 *   รับ marker ที่ตรวจเจอ (lib/pattern-markers) → หา "การบิดภาพ" (homography) ที่ส่งรูป → พื้นโต๊ะ (ซม.)
 *     · แต่ละแผ่น/การ์ด = ก้อนแข็ง 1 ก้อน (รู้ตำแหน่ง marker บนแผ่นแน่นอน แต่ไม่รู้ว่าวางแผ่นไว้ตรงไหน หมุนเท่าไร)
 *       → หาตำแหน่ง+มุมของแต่ละก้อนพร้อมกับการบิดภาพ (สลับรอบจนนิ่ง) — ไม่ต้องวางการ์ดห่างกันตายตัว
 *     · เลนส์โค้ง (ขอบรูปป่อง/บุ๋ม): ค่า k1 แบบรัศมี — ลองหลายค่า เลือกค่าที่ทำให้ marker ทุกตัวกลับเป็นสี่เหลี่ยมจริงที่สุด
 *       (ใช้เมื่อ marker กระจายพอ ≥ 3 ก้อน ไม่งั้นข้าม)
 *   ขนาดมาจากเรขาคณิตล้วน (ไม่มี AI) · ตรวจคุณภาพ: ความละเอียด · ครอบคลุม · คลาดที่มุม marker → ไม่ผ่าน = ให้ถ่ายใหม่
 *
 * ใช้ที่: components/pattern-studio/photo-modal (กล่อง "ตรวจ marker อัตโนมัติ") · เทสต์ lib/__tests__/pattern-markers.test.ts
 */
import { groupKey, markerHome, placeCorners, type Detected, type MPt } from "@/lib/pattern-markers";

export type Lens = { k1: number; cx: number; cy: number; norm: number };
export type PlaneFit = {
  /** รูป (หลังแก้เลนส์) → พื้น (ซม.) */ H: number[];
  /** พื้น → รูป (หลังแก้เลนส์) */ Hinv: number[];
  lens: Lens;
  /** คลาดที่มุม marker หลังแก้ (ซม.) */ rms: number; max: number;
  /** จุดอ้างอิงบนพื้น (ซม.) ของทุกมุม marker + ตำแหน่ง marker บนพื้น (เอาไว้ลบออกจากรูป/ตรวจครอบคลุม) */
  refPts: MPt[]; markerQuads: { id: number; quad: MPt[] }[];
  groups: number; markers: number;
  /** ความละเอียด: จุดภาพต่อ มม. บริเวณกลาง marker */ pxPerMm: number;
  /** ใช้แก้เลนส์ไหม (marker กระจายพอ) */ lensFitted: boolean;
};

// ───────── เครื่องมือเลข ─────────
export const hApply = (H: number[], [x, y]: MPt): MPt => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
export function inv3(m: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
function solveN(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** ทำให้จุดอยู่รอบ 0 ขนาดเฉลี่ย √2 (ช่วยให้แก้สมการแม่น) */
function normT(P: MPt[]): number[] {
  const mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length;
  const d = P.reduce((a, p) => a + Math.hypot(p[0] - mx, p[1] - my), 0) / P.length || 1, s = Math.SQRT2 / d;
  return [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1];
}
const mul3 = (A: number[], B: number[]): number[] => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));
/** การบิดภาพจาก ≥4 คู่จุด แบบกำลังสองน้อยสุด (src → dst) */
export function homographyLS(src: MPt[], dst: MPt[]): number[] | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const Ts = normT(src), Td = normT(dst), s = src.map((p) => hApply(Ts, p)), d = dst.map((p) => hApply(Td, p));
  const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0)), Atb = new Array(8).fill(0);
  const add = (row: number[], v: number) => { for (let i = 0; i < 8; i++) { Atb[i] += row[i] * v; for (let j = 0; j < 8; j++) AtA[i][j] += row[i] * row[j]; } };
  s.forEach(([x, y], i) => { const [u, v] = d[i]; add([x, y, 1, 0, 0, 0, -u * x, -u * y], u); add([0, 0, 0, x, y, 1, -v * x, -v * y], v); });
  const h = solveN(AtA, Atb); if (!h) return null;
  const Hn = [...h, 1], Tdi = inv3(Td); if (!Tdi) return null;
  const H = mul3(Tdi, mul3(Hn, Ts)), k = H[8] || 1;
  return H.map((v) => v / k);
}

// ───────── เลนส์ ─────────
export const lensFor = (w: number, h: number, k1 = 0): Lens => ({ k1, cx: w / 2, cy: h / 2, norm: Math.hypot(w, h) / 2 });
/** จุดในรูปจริง (โค้ง) → จุดที่แก้เลนส์แล้ว */
export function undistort(L: Lens, [x, y]: MPt): MPt {
  if (!L.k1) return [x, y];
  const dx = (x - L.cx) / L.norm, dy = (y - L.cy) / L.norm, f = 1 + L.k1 * (dx * dx + dy * dy);
  return [L.cx + dx * f * L.norm, L.cy + dy * f * L.norm];
}
/** จุดที่แก้แล้ว → จุดในรูปจริง (ย้อน undistort ด้วยการวนเข้าหา) */
export function distort(L: Lens, [x, y]: MPt): MPt {
  if (!L.k1) return [x, y];
  const ux = (x - L.cx) / L.norm, uy = (y - L.cy) / L.norm;
  let dx = ux, dy = uy;
  for (let i = 0; i < 12; i++) { const f = 1 + L.k1 * (dx * dx + dy * dy); dx = ux / f; dy = uy / f; }
  return [L.cx + dx * L.norm, L.cy + dy * L.norm];
}

// ───────── หาก้อนแข็ง (หมุน+เลื่อน ไม่ยืด) ─────────
function rigidFit(local: MPt[], world: MPt[]): { c: number; s: number; tx: number; ty: number } {
  const n = local.length;
  const lx = local.reduce((a, p) => a + p[0], 0) / n, ly = local.reduce((a, p) => a + p[1], 0) / n;
  const wx = world.reduce((a, p) => a + p[0], 0) / n, wy = world.reduce((a, p) => a + p[1], 0) / n;
  let sc = 0, ss = 0;
  local.forEach(([x, y], i) => { const ax = x - lx, ay = y - ly, bx = world[i][0] - wx, by = world[i][1] - wy; sc += ax * bx + ay * by; ss += ax * by - ay * bx; });
  const th = Math.atan2(ss, sc), c = Math.cos(th), s = Math.sin(th);
  return { c, s, tx: wx - (c * lx - s * ly), ty: wy - (s * lx + c * ly) };
}

type Corr = { group: string; id: number; local: MPt[]; img: MPt[] };

function fitFixedLens(cs: Corr[], lens: Lens): { H: number[]; world: Map<string, (p: MPt) => MPt>; rms: number; max: number } | null {
  const groups = [...new Set(cs.map((c) => c.group))];
  const byG = new Map(groups.map((g) => [g, cs.filter((c) => c.group === g)]));
  const und = (c: Corr) => c.img.map((p) => undistort(lens, p));
  // ก้อนแรก = ก้อนที่มีจุดมากสุด เป็นกรอบอ้างอิง (ตำแหน่งตามแผ่นนั้น)
  groups.sort((a, b) => byG.get(b)!.length - byG.get(a)!.length);
  const g0 = byG.get(groups[0])!;
  let H = homographyLS(g0.flatMap(und), g0.flatMap((c) => c.local)); if (!H) return null;
  const pose = new Map<string, (p: MPt) => MPt>([[groups[0], (p: MPt) => p]]);
  for (let it = 0; it < 8; it++) {
    for (const g of groups.slice(1)) {
      const items = byG.get(g)!, loc = items.flatMap((c) => c.local), wld = items.flatMap((c) => und(c).map((p) => hApply(H!, p)));
      const r = rigidFit(loc, wld); pose.set(g, ([x, y]) => [r.c * x - r.s * y + r.tx, r.s * x + r.c * y + r.ty]);
    }
    const src: MPt[] = [], dst: MPt[] = [];
    cs.forEach((c) => { const f = pose.get(c.group)!; und(c).forEach((p, i) => { src.push(p); dst.push(f(c.local[i])); }); });
    const H2 = homographyLS(src, dst); if (!H2) return null;
    H = H2;
  }
  let se = 0, mx = 0, n = 0;
  cs.forEach((c) => { const f = pose.get(c.group)!; und(c).forEach((p, i) => { const q = hApply(H!, p), t = f(c.local[i]), e = Math.hypot(q[0] - t[0], q[1] - t[1]); se += e * e; mx = Math.max(mx, e); n++; }); });
  return { H, world: pose, rms: Math.sqrt(se / n), max: mx };
}

/** marker ที่เจอ + ขนาดรูป → การแก้รูป (null = marker ไม่พอ) */
export function fitPlane(dets: Detected[], w: number, h: number, opts: { lens?: boolean } = {}): PlaneFit | null {
  const cs: Corr[] = [];
  for (const d of dets) { const home = markerHome(d.id); if (!home) continue; cs.push({ group: groupKey(d.id), id: d.id, local: placeCorners(home.place), img: d.corners }); }
  if (!cs.length) return null;
  const groups = new Set(cs.map((c) => c.group)).size;
  // marker กระจายพอไหม — มุม marker ต้องห่างจากกลางรูปหลายระยะ ถึงจะแยก "เลนส์โค้ง" ออกจาก "มุมเอียง" ได้
  const L0 = lensFor(w, h, 0), radii = cs.flatMap((c) => c.img.map(([x, y]) => Math.hypot(x - L0.cx, y - L0.cy) / L0.norm));
  const spread = groups >= 3 && cs.length >= 3 && Math.max(...radii) - Math.min(...radii) > 0.35;
  const lensOn = opts.lens !== false && spread;
  let best = fitFixedLens(cs, L0), bestK = 0;
  if (!best) return null;
  if (lensOn) {
    // หาค่า k1 ที่คลาดน้อยสุด (ค้นแบบตัดครึ่งทองคำ ช่วง -0.35..0.35)
    const score = (k: number) => fitFixedLens(cs, lensFor(w, h, k))?.rms ?? Infinity;
    let a = -0.35, b = 0.35; const gr = (Math.sqrt(5) - 1) / 2;
    let c = b - gr * (b - a), d = a + gr * (b - a), fc = score(c), fd = score(d);
    for (let i = 0; i < 28; i++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = score(c); } else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = score(d); } }
    const k = (a + b) / 2, f = fitFixedLens(cs, lensFor(w, h, k));
    if (f && f.rms < best.rms * 0.9) { best = f; bestK = k; }
  }
  const lens = lensFor(w, h, bestK);
  // หมุนพื้นให้แนวนอนตรงกับแนวนอนของรูป (การ์ดใบแรกอาจวางเอียง — ไม่ให้ชิ้นออกมาเอียงตาม)
  const c0 = undistort(lens, [w / 2, h / 2]), a0 = hApply(best.H, c0), a1 = hApply(best.H, [c0[0] + 10, c0[1]]);
  const ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]), ca = Math.cos(-ang), sa = Math.sin(-ang);
  const R = [ca, -sa, 0, sa, ca, 0, 0, 0, 1], rot = ([x, y]: MPt): MPt => [ca * x - sa * y, sa * x + ca * y];
  const Hr = mul3(R, best.H), Hinv = inv3(Hr); if (!Hinv) return null;
  const refPts: MPt[] = [], markerQuads: { id: number; quad: MPt[] }[] = [];
  cs.forEach((c) => { const f = best!.world.get(c.group)!, q = c.local.map((p) => rot(f(p))); refPts.push(...q); markerQuads.push({ id: c.id, quad: q }); });
  // ความละเอียดตรงกลาง marker: ระยะ 1 ซม. บนพื้น = กี่จุดภาพ
  const cx = refPts.reduce((a, p) => a + p[0], 0) / refPts.length, cy = refPts.reduce((a, p) => a + p[1], 0) / refPts.length;
  const p0 = distort(lens, hApply(Hinv, [cx, cy])), px = distort(lens, hApply(Hinv, [cx + 1, cy])), py = distort(lens, hApply(Hinv, [cx, cy + 1]));
  const pxPerMm = Math.min(Math.hypot(px[0] - p0[0], px[1] - p0[1]), Math.hypot(py[0] - p0[0], py[1] - p0[1])) / 10;
  return { H: Hr, Hinv, lens, rms: best.rms, max: best.max, refPts, markerQuads, groups, markers: cs.length, pxPerMm, lensFitted: bestK !== 0 };
}

// ───────── ตรวจคุณภาพ ─────────
export type QualityCheck = { key: "markers" | "res" | "err" | "cover" | "redundant"; ok: boolean; warn?: boolean; text: string };
export const PHOTO_TOL_DEFAULT_MM = 1.0;
export const MIN_PX_PER_MM = 2;

const inPoly = ([x, y]: MPt, P: MPt[]): boolean => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
function hullOf(P: MPt[]): MPt[] {
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cr = (o: MPt, a: MPt, b: MPt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: MPt[] = [], up: MPt[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/** กรอบ marker ทั้งหมดบนพื้น (เปลือกนูน) */
export const refHull = (f: PlaneFit): MPt[] => hullOf(f.refPts);

/**
 * ตรวจว่ารูปใช้วัดได้ไหม · pieceBoxes = กรอบชิ้นงานบนพื้น (ซม.) ถ้ามี — ต้องอยู่ในวง marker
 * ไม่ผ่านข้อไหน = แนะนำให้ถ่ายใหม่ (หรือคลิกมุมเอง)
 */
export function photoQuality(f: PlaneFit | null, opts: { tolMm?: number; pieceBoxes?: { x: number; y: number; w: number; h: number }[] } = {}): { ok: boolean; checks: QualityCheck[] } {
  const tol = opts.tolMm ?? PHOTO_TOL_DEFAULT_MM, out: QualityCheck[] = [];
  if (!f) return { ok: false, checks: [{ key: "markers", ok: false, text: "ไม่เจอ marker ในรูป — ถ่ายให้เห็นแผ่น/การ์ด marker ชัด ๆ ไม่ย้อนแสง หรือใช้ \"คลิก 4 มุม\" แทน" }] };
  out.push({ key: "markers", ok: f.markers >= 2, text: f.markers >= 2 ? `เจอ marker ${f.markers} ตัว (${f.groups} แผ่น/ใบ)` : "เจอ marker แค่ 1 ตัว — ต้องอย่างน้อย 2 ตัว ถึงจะตรวจความคลาดได้" });
  out.push({ key: "res", ok: f.pxPerMm >= MIN_PX_PER_MM, warn: f.pxPerMm >= MIN_PX_PER_MM && f.pxPerMm < MIN_PX_PER_MM * 1.5,
    text: `ความละเอียด ${f.pxPerMm.toFixed(1)} จุด/มม. (ต้อง ≥ ${MIN_PX_PER_MM})${f.pxPerMm < MIN_PX_PER_MM ? " — ถ่ายใกล้ขึ้น หรือใช้รูปเต็มความละเอียด" : ""}` });
  const redundant = f.markers * 4 * 2 > 8 + 3 * (f.groups - 1) + 2;
  out.push({ key: "redundant", ok: redundant, warn: !redundant, text: redundant ? "มี marker เกินพอให้ตรวจกันเอง" : "marker น้อยเกินจะตรวจกันเอง — เพิ่มแผ่น/การ์ดอีกใบ" });
  const maxMm = f.max * 10;
  out.push({ key: "err", ok: maxMm <= tol, text: `คลาดที่มุม marker สูงสุด ${maxMm.toFixed(2)} มม. (เกณฑ์ ${tol} มม.)${f.lensFitted ? " · แก้เลนส์โค้งแล้ว" : ""}${maxMm > tol ? " — ชิ้น/แผ่นอาจไม่ราบ หรือการ์ดงอ ถ่ายใหม่ให้ตั้งฉาก" : ""}` });
  const H = refHull(f);
  if (opts.pieceBoxes?.length) {
    const outside = opts.pieceBoxes.filter((b) => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].some((p) => !inPoly(p as MPt, H)));
    out.push({ key: "cover", ok: outside.length === 0, text: outside.length ? `${outside.length} ชิ้นยื่นออกนอกวง marker — ขยับ marker ให้ล้อมชิ้น` : "ชิ้นงานอยู่ในวง marker ทั้งหมด" });
  } else {
    let a = 0; for (let i = 0; i < H.length; i++) { const [x1, y1] = H[i], [x2, y2] = H[(i + 1) % H.length]; a += x1 * y2 - x2 * y1; }
    const okC = f.groups >= 2 && Math.abs(a) / 2 > 150;
    out.push({ key: "cover", ok: okC, warn: !okC, text: okC ? `วง marker ครอบพื้นที่ ${Math.round(Math.abs(a) / 2)} ซม²` : "marker อยู่กระจุกที่เดียว — วางให้ล้อมรอบชิ้นงาน" });
  }
  return { ok: out.every((c) => c.ok || c.warn), checks: out };
}

// ───────── สร้างรูปมองตรง ─────────
/** กรอบที่จะเก็บ (ซม.) = วง marker + ขอบเผื่อ */
export function keepBox(f: PlaneFit, marginCm = 3): { x: number; y: number; w: number; h: number } {
  const xs = f.refPts.map((p) => p[0]), ys = f.refPts.map((p) => p[1]);
  const x = Math.min(...xs) - marginCm, y = Math.min(...ys) - marginCm;
  return { x, y, w: Math.max(...xs) + marginCm - x, h: Math.max(...ys) + marginCm - y };
}
/**
 * รูปเทา (รูปจริง) → รูปมองตรงจากด้านบน ขนาด box (ซม.) ที่ cmPerPx · ทาสี marker เป็นสีกระดาษ (ไม่ให้ถูกลอกเป็นชิ้น)
 * cmPerPx ไม่ใส่ = เลือกเองให้ด้านยาว ≤ maxSide และไม่ละเอียดเกินรูปจริง
 */
export function rectifyPlane(gray: ArrayLike<number>, w: number, h: number, f: PlaneFit, opts: { box?: { x: number; y: number; w: number; h: number }; cmPerPx?: number; maxSide?: number; eraseMarkers?: boolean } = {}): { gray: Uint8Array; w: number; h: number; cmPerPx: number; box: { x: number; y: number; w: number; h: number } } {
  const box = opts.box ?? keepBox(f), maxSide = opts.maxSide ?? 1600;
  const cmPerPx = opts.cmPerPx ?? Math.max(box.w / maxSide, box.h / maxSide, 1 / (f.pxPerMm * 10));
  const W = Math.max(1, Math.round(box.w / cmPerPx)), Hh = Math.max(1, Math.round(box.h / cmPerPx)), out = new Uint8Array(W * Hh);
  const quads = opts.eraseMarkers === false ? [] : f.markerQuads.map((m) => {   // ขยาย 6% กันขอบดำค้าง
    const cx = m.quad.reduce((a, p) => a + p[0], 0) / 4, cy = m.quad.reduce((a, p) => a + p[1], 0) / 4;
    return m.quad.map(([x, y]) => [cx + (x - cx) * 1.12, cy + (y - cy) * 1.12] as MPt);
  });
  // สีกระดาษ = ค่าสว่างรอบ marker (ค่ากลาง)
  let paper = 255;
  if (quads.length) {
    const s: number[] = [];
    quads.forEach((q) => q.forEach(([x, y]) => { const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4; const [ix, iy] = distort(f.lens, hApply(f.Hinv, [cx + (x - cx) * 1.25, cy + (y - cy) * 1.25])); if (ix >= 0 && iy >= 0 && ix < w - 1 && iy < h - 1) s.push(gray[Math.round(iy) * w + Math.round(ix)]); }));
    if (s.length) { s.sort((a, b) => a - b); paper = s[Math.floor(s.length / 2)]; }
  }
  for (let r = 0; r < Hh; r++) for (let c = 0; c < W; c++) {
    const P: MPt = [box.x + (c + 0.5) * cmPerPx, box.y + (r + 0.5) * cmPerPx];
    if (quads.length && quads.some((q) => inPoly(P, q))) { out[r * W + c] = paper; continue; }
    const [x, y] = distort(f.lens, hApply(f.Hinv, P));
    if (x < 0 || y < 0 || x > w - 1 || y > h - 1) { out[r * W + c] = 255; continue; }
    const x0 = Math.min(w - 2, Math.floor(x)), y0 = Math.min(h - 2, Math.floor(y)), fx = x - x0, fy = y - y0, i = y0 * w + x0;
    out[r * W + c] = Math.round((gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + w] * (1 - fx) + gray[i + w + 1] * fx) * fy);
  }
  return { gray: out, w: W, h: Hh, cmPerPx, box };
}
/** จุดบนพื้น (ซม.) → จุดในรูปมองตรงที่ได้จาก rectifyPlane */
export const planeToRect = (p: MPt, box: { x: number; y: number }, cmPerPx: number): MPt => [(p[0] - box.x) / cmPerPx, (p[1] - box.y) / cmPerPx];
