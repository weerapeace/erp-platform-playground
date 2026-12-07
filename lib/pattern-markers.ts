/**
 * 🎯 Marker สำหรับวัดแพตเทิร์นกระดาษจากรูปถ่าย — สูตรบริสุทธิ์ ไม่มีหน้าจอ (สเปก BOM §5 · เจ้าของเลือก 2026-12-07 ข้อเสนอ 1)
 *
 *   marker = สี่เหลี่ยมดำ 6×6 ช่อง (ขอบดำ 1 ช่อง + ข้อมูล 4×4 ช่องข้างใน) · แต่ละตัวมีเลขไม่ซ้ำ (ID)
 *   reference ที่พิมพ์ได้ 3 แบบ (เลข ID บอกเองว่าเป็นแผ่นไหน ตำแหน่งไหน):
 *     · แผ่น A4  : ID 0–31  (8 แผ่น × 4 มุม) — ต่อกันได้หลายแผ่น แผ่นละ 1 ก้อนแข็ง
 *     · แผ่น A3  : ID 32–47 (4 แผ่น × 4 มุม)
 *     · การ์ด 10×10 ซม. : ID 48–63 (16 ใบ) — วางรอบชิ้น 4–8 ใบ ไม่ต้องเว้นระยะตายตัว
 *   ขนาดจริงมาจากเรขาคณิตของ marker ที่พิมพ์ 100% เท่านั้น — ไม่มี AI เดาขนาด
 *
 *   ⚠️ ห้ามแก้ตารางรหัส (MARKER_CODES / ลำดับการสุ่ม) และตำแหน่ง marker บนแผ่น — แผ่นที่พิมพ์ไปแล้วจะอ่านผิด
 *      (มีเทสต์ล็อกค่าไว้ใน lib/__tests__/pattern-markers.test.ts)
 *
 * ใช้ที่: lib/pattern-plane-fit (แก้มุมเอียง/เลนส์จาก marker) · components/pattern-studio/photo-modal · app/print/pattern-markers
 * คู่มือ: docs/pattern-to-bom.md
 */
export type MPt = [number, number];

// ───────────────────────── ตารางรหัส ─────────────────────────
const rot90 = (c: number): number => {   // หมุนตาราง 4×4 ตามเข็ม 90° (บิต r*4+c)
  let o = 0;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) if (c & (1 << (r * 4 + k))) o |= 1 << (k * 4 + (3 - r));
  return o;
};
const pop = (x: number): number => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
export const MARKER_COUNT = 64;
/** ระยะต่างขั้นต่ำระหว่างรหัส (รวมทุกการหมุน) — 4 = แก้บิตผิดได้ 1 บิต */
export const MARKER_MIN_DIST = 4;

function buildCodes(): number[] {
  const out: number[] = [], rots: number[][] = [];
  let s = 0x2f6b;   // ตัวสุ่มแบบตายตัว (LCG) — ห้ามเปลี่ยน
  for (let tries = 0; tries < 200000 && out.length < MARKER_COUNT; tries++) {
    s = (s * 1103515245 + 12345) >>> 0;
    const c = (s >>> 8) & 0xffff, b = pop(c);
    if (b < 5 || b > 11) continue;   // ขาว/ดำ สมดุล อ่านง่าย
    const r1 = rot90(c), r2 = rot90(r1), r3 = rot90(r2);
    if (pop(c ^ r1) < MARKER_MIN_DIST || pop(c ^ r2) < MARKER_MIN_DIST || pop(c ^ r3) < MARKER_MIN_DIST) continue;   // หมุนแล้วไม่ซ้ำตัวเอง
    if (rots.some((rs) => rs.some((x) => pop(x ^ c) < MARKER_MIN_DIST))) continue;
    out.push(c); rots.push([c, r1, r2, r3]);
  }
  return out;
}
/** รหัส 16 บิตของ marker แต่ละ ID (บิต r*4+c = ช่องแถว r คอลัมน์ c ข้างใน · 1 = ขาว) */
export const MARKER_CODES: number[] = buildCodes();

/** ตาราง 6×6 ของ marker (true = ดำ) — ใช้วาดแผ่นพิมพ์ */
export function markerGrid(id: number): boolean[][] {
  const code = MARKER_CODES[id] ?? 0;
  return Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => (r === 0 || c === 0 || r === 5 || c === 5 ? true : !(code & (1 << ((r - 1) * 4 + (c - 1)))))));
}

// ───────────────────────── แผ่นพิมพ์ ─────────────────────────
export type RefKind = "a4" | "a3" | "card";
export type MarkerPlace = { id: number; x: number; y: number; size: number };   // มุมซ้ายบน + ขนาด (ซม.) ในพื้นที่ของ "ก้อนแข็ง" นั้น
export type RefSheet = { kind: RefKind; index: number; w: number; h: number; markers: MarkerPlace[] };
export const REF_LABEL: Record<RefKind, string> = { a4: "แผ่น A4", a3: "แผ่น A3", card: "การ์ด 10×10 ซม." };
export const SHEET_COUNT: Record<RefKind, number> = { a4: 8, a3: 4, card: 16 };
const SHEET_SPEC: Record<Exclude<RefKind, "card">, { w: number; h: number; size: number; margin: number; base: number }> = {
  a4: { w: 21, h: 29.7, size: 4, margin: 1.5, base: 0 },
  a3: { w: 29.7, h: 42, size: 5, margin: 1.5, base: 32 },
};
const CARD = { w: 10, h: 10, size: 8, base: 48 };

/** แผ่นอ้างอิงแผ่นที่ index (เริ่ม 0) */
export function refSheet(kind: RefKind, index: number): RefSheet {
  if (kind === "card") {
    const o = (CARD.w - CARD.size) / 2;
    return { kind, index, w: CARD.w, h: CARD.h, markers: [{ id: CARD.base + index, x: o, y: o, size: CARD.size }] };
  }
  const s = SHEET_SPEC[kind], m = s.margin, z = s.size;
  const pos: MPt[] = [[m, m], [s.w - m - z, m], [s.w - m - z, s.h - m - z], [m, s.h - m - z]];
  return { kind, index, w: s.w, h: s.h, markers: pos.map(([x, y], k) => ({ id: s.base + index * 4 + k, x, y, size: z })) };
}
/** ID → แผ่นไหน + ตำแหน่งบนแผ่น (ID นอกช่วง = null) */
export function markerHome(id: number): { kind: RefKind; index: number; place: MarkerPlace } | null {
  if (!(id >= 0 && id < MARKER_COUNT)) return null;
  const kind: RefKind = id < 32 ? "a4" : id < 48 ? "a3" : "card";
  const index = kind === "a4" ? Math.floor(id / 4) : kind === "a3" ? Math.floor((id - 32) / 4) : id - 48;
  const place = refSheet(kind, index).markers.find((p) => p.id === id)!;
  return { kind, index, place };
}
/** 4 มุมของ marker ในพื้นที่แผ่น (ซม.) เรียง ซ้ายบน ขวาบน ขวาล่าง ซ้ายล่าง */
export const placeCorners = (p: MarkerPlace): MPt[] => [[p.x, p.y], [p.x + p.size, p.y], [p.x + p.size, p.y + p.size], [p.x, p.y + p.size]];
/** คีย์ก้อนแข็ง — marker ในแผ่นเดียวกันอยู่ก้อนเดียวกัน · การ์ดแต่ละใบเป็นก้อนของตัวเอง */
export const groupKey = (id: number): string => { const h = markerHome(id); return h ? `${h.kind}-${h.index}` : `x-${id}`; };

// ───────────────────────── ตรวจหา marker ในรูป ─────────────────────────
export type Detected = { id: number; corners: MPt[]; /** ความต่างดำ/ขาว 0–255 */ contrast: number; /** จำนวนบิตที่แก้ */ fixed: number };

/** สมการบิดภาพ (homography) จาก 4 คู่จุด → 9 ค่า (h33 = 1) */
function homog4(src: MPt[], dst: MPt[]): number[] | null {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return [...A.map((r, i) => r[8] / r[i]), 1];
}
const hApply = (H: number[], x: number, y: number): MPt => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
const bilinear = (g: ArrayLike<number>, w: number, h: number, x: number, y: number): number => {
  const x0 = Math.max(0, Math.min(w - 2, Math.floor(x))), y0 = Math.max(0, Math.min(h - 2, Math.floor(y)));
  const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0)), i = y0 * w + x0;
  return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
};

/** เปลือกนูนของจุด (monotone chain) — ตามเข็มนาฬิกาเมื่อ y ลง */
function hull(P: MPt[]): MPt[] {
  const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: MPt, a: MPt, b: MPt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: MPt[] = [], up: MPt[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const area = (q: MPt[]): number => { let a = 0; for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; } return a / 2; };

/** 4 มุมจากเปลือกนูน: คู่ที่ไกลกันสุด + จุดไกลเส้นสุดแต่ละฝั่ง → เรียงตามเข็ม (y ลง) */
function quadFromHull(H: MPt[]): MPt[] | null {
  if (H.length < 4) return null;
  let a = 0, c = 0, best = -1;
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) { const d = (H[i][0] - H[j][0]) ** 2 + (H[i][1] - H[j][1]) ** 2; if (d > best) { best = d; a = i; c = j; } }
  const A = H[a], C = H[c], side = (p: MPt) => (C[0] - A[0]) * (p[1] - A[1]) - (C[1] - A[1]) * (p[0] - A[0]);
  let b = -1, d = -1, bs = 0, ds = 0;
  H.forEach((p, i) => { const s = side(p); if (s > bs) { bs = s; b = i; } if (s < ds) { ds = s; d = i; } });
  if (b < 0 || d < 0) return null;
  const q: MPt[] = [A, H[b], C, H[d]];
  return area(q) < 0 ? [q[0], q[3], q[2], q[1]] : q;
}

/** ขยับขอบ 4 ด้านให้ตรงรอยต่อดำ-ขาวจริง (ละเอียดกว่าจุดภาพ) → มุมใหม่ */
function refineQuad(g: ArrayLike<number>, w: number, h: number, q: MPt[]): MPt[] {
  const lines: { p: MPt; d: MPt }[] = [];
  const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
  for (let s = 0; s < 4; s++) {
    const A = q[s], B = q[(s + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 4) return q;
    const tx = (B[0] - A[0]) / L, ty = (B[1] - A[1]) / L;
    let nx = -ty, ny = tx;
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    if ((cx - mx) * nx + (cy - my) * ny > 0) { nx = -nx; ny = -ny; }   // ชี้ออกนอก marker
    const reach = Math.max(2, Math.min(6, L / 12)), pts: MPt[] = [];
    for (let t = 0.12; t <= 0.881; t += 0.04) {
      const bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      let bestG = 0, bestO = 0;
      for (let o = -reach; o <= reach; o += 0.25) {
        const g1 = bilinear(g, w, h, bx + nx * (o + 0.5), by + ny * (o + 0.5)), g0 = bilinear(g, w, h, bx + nx * (o - 0.5), by + ny * (o - 0.5));
        const gr = g1 - g0;   // ข้างนอกสว่างกว่า
        if (gr > bestG) { bestG = gr; bestO = o; }
      }
      if (bestG > 8) pts.push([bx + nx * bestO, by + ny * bestO]);
    }
    if (pts.length < 5) return q;
    // เส้นตรงผ่านจุด (ค่าเฉลี่ย + ทิศหลัก)
    const mxp = pts.reduce((a, p) => a + p[0], 0) / pts.length, myp = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let sxx = 0, sxy = 0, syy = 0; for (const [x, y] of pts) { sxx += (x - mxp) ** 2; sxy += (x - mxp) * (y - myp); syy += (y - myp) ** 2; }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    lines.push({ p: [mxp, myp], d: [Math.cos(th), Math.sin(th)] });
  }
  const out: MPt[] = [];
  for (let s = 0; s < 4; s++) {   // มุม s = ด้าน (s-1) ตัดด้าน s
    const l1 = lines[(s + 3) % 4], l2 = lines[s];
    const den = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
    if (Math.abs(den) < 1e-6) return q;
    const t = ((l2.p[0] - l1.p[0]) * l2.d[1] - (l2.p[1] - l1.p[1]) * l2.d[0]) / den;
    const p: MPt = [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t];
    if (Math.hypot(p[0] - q[s][0], p[1] - q[s][1]) > Math.max(4, Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / 6)) return q;
    out.push(p);
  }
  return out;
}

/** อ่านตาราง 6×6 ภายใน 4 มุม → ID + มุมเรียงตาม marker (มุม 0 = ซ้ายบนของ marker) */
function decode(g: ArrayLike<number>, w: number, h: number, q: MPt[]): Detected | null {
  const H = homog4([[0, 0], [6, 0], [6, 6], [0, 6]], q); if (!H) return null;
  const cell: number[][] = [];
  for (let r = 0; r < 6; r++) { const row: number[] = []; for (let c = 0; c < 6; c++) {
    let s = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const [x, y] = hApply(H, c + 0.3 + a * 0.2, r + 0.3 + b * 0.2); s += bilinear(g, w, h, x, y); }
    row.push(s / 9); } cell.push(row); }
  const border: number[] = [], inner: number[] = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) (r === 0 || c === 0 || r === 5 || c === 5 ? border : inner).push(cell[r][c]);
  const bMean = border.reduce((a, v) => a + v, 0) / border.length, top = Math.max(...inner);
  if (top - bMean < 40) return null;
  const thr = (bMean + top) / 2;
  if (border.filter((v) => v < thr).length < 18) return null;
  let code = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (cell[r + 1][c + 1] >= thr) code |= 1 << (r * 4 + c);
  // ตารางที่อ่าน = marker หมุนไป k ครั้ง (ตามเข็ม) → หมุนกลับหา ID
  let best: { id: number; k: number; d: number } | null = null, cur = code;
  for (let k = 0; k < 4; k++) {
    for (let id = 0; id < MARKER_CODES.length; id++) { const d = pop(MARKER_CODES[id] ^ cur); if (d <= 1 && (!best || d < best.d)) best = { id, k, d }; }
    cur = rot90(cur);
  }
  if (!best) return null;
  // หมุนตารางที่อ่าน k ครั้งตามเข็ม = ได้ marker ตรง → มุมซ้ายบนของ marker = มุมที่ k ของรูป (นับทวนกลับ)
  const corners = [0, 1, 2, 3].map((i) => q[(i + 4 - best!.k) % 4]);
  return { id: best.id, corners, contrast: Math.round(top - bMean), fixed: best.d };
}

/** ภาพเทา → marker ทั้งหมดที่อ่านได้ (ID ซ้ำ = เก็บตัวที่ชัดกว่า) */
export function detectMarkers(gray: ArrayLike<number>, w: number, h: number, opts: { minSidePx?: number } = {}): Detected[] {
  const n = w * h; if (!(w > 20 && h > 20) || gray.length < n) return [];
  const minSide = opts.minSidePx ?? 18;
  // 1) แบ่งดำ/ขาวแบบเทียบกับค่าเฉลี่ยรอบ ๆ (ทนแสงไม่เท่ากัน)
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
  const rad = Math.max(8, Math.round(Math.min(w, h) / 24)), dark = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - rad), y1 = Math.min(h, y + rad + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - rad), x1 = Math.min(w, x + rad + 1);
      const sum = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      if (gray[y * w + x] < sum / ((x1 - x0) * (y1 - y0)) - 10) dark[y * w + x] = 1;
    }
  }
  // 2) แยกกลุ่มจุดดำที่ติดกัน
  const lab = new Int32Array(n), stack = new Int32Array(n), found = new Map<number, Detected>();
  let next = 0;
  for (let i0 = 0; i0 < n; i0++) {
    if (!dark[i0] || lab[i0]) continue;
    next++; let sp = 0, cnt = 0; stack[sp++] = i0; lab[i0] = next;
    const rowMin = new Map<number, number>(), rowMax = new Map<number, number>();
    let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i / w) | 0; cnt++;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      const a = rowMin.get(y); if (a === undefined || x < a) rowMin.set(y, x);
      const b = rowMax.get(y); if (b === undefined || x > b) rowMax.set(y, x);
      if (x > 0 && dark[i - 1] && !lab[i - 1]) { lab[i - 1] = next; stack[sp++] = i - 1; }
      if (x < w - 1 && dark[i + 1] && !lab[i + 1]) { lab[i + 1] = next; stack[sp++] = i + 1; }
      if (y > 0 && dark[i - w] && !lab[i - w]) { lab[i - w] = next; stack[sp++] = i - w; }
      if (y < h - 1 && dark[i + w] && !lab[i + w]) { lab[i + w] = next; stack[sp++] = i + w; }
    }
    const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
    if (bw < minSide || bh < minSide || bw > w * 0.6 || bh > h * 0.6 || bw > 4 * bh || bh > 4 * bw) continue;
    const fill = cnt / (bw * bh); if (fill < 0.25 || fill > 0.97) continue;
    const pts: MPt[] = [];
    rowMin.forEach((x, y) => { pts.push([x, y], [x, y + 1]); });
    rowMax.forEach((x, y) => { pts.push([x + 1, y], [x + 1, y + 1]); });
    const hl = hull(pts), q0 = quadFromHull(hl); if (!q0) continue;
    const qa = area(q0), ha = Math.abs(area(hl));
    if (!(qa > 0) || qa / ha < 0.85) continue;
    const q = refineQuad(gray, w, h, q0), d = decode(gray, w, h, q) ?? decode(gray, w, h, q0);
    if (!d) continue;
    const old = found.get(d.id);
    if (!old || d.fixed < old.fixed || (d.fixed === old.fixed && d.contrast > old.contrast)) found.set(d.id, d);
  }
  return [...found.values()].sort((a, b) => a.id - b.id);
}

// ───────────────────────── แผ่นพิมพ์เป็น SVG (หน่วย มม. = พิมพ์ 100% ได้ขนาดจริง) ─────────────────────────
/** SVG 1 หน้า (A4 หรือ A3) ขนาดจริง — แผ่น A4/A3 = 1 แผ่นต่อหน้า · การ์ด = 4 ใบต่อหน้า A4 (เริ่มที่ใบ index) */
export function refSheetSvg(kind: RefKind, index: number): string {
  const mm = (v: number) => Math.round(v * 1000) / 100;   // ซม. → มม.
  const box = (p: MarkerPlace, ox: number, oy: number) => {
    const g = markerGrid(p.id), c = p.size / 6; let s = "";
    g.forEach((row, r) => row.forEach((on, k) => { if (on) s += `<rect x="${mm(ox + p.x + k * c)}" y="${mm(oy + p.y + r * c)}" width="${mm(c) + 0.02}" height="${mm(c) + 0.02}"/>`; }));
    return s;
  };
  const ruler = (x: number, y: number) => {   // ไม้บรรทัด 10 ซม. ไว้ตรวจว่าพิมพ์ 100%
    let s = `<line x1="${mm(x)}" y1="${mm(y)}" x2="${mm(x + 10)}" y2="${mm(y)}" stroke="#000" stroke-width="0.3"/>`;
    for (let i = 0; i <= 10; i++) s += `<line x1="${mm(x + i)}" y1="${mm(y)}" x2="${mm(x + i)}" y2="${mm(y - (i % 5 === 0 ? 0.4 : 0.2))}" stroke="#000" stroke-width="0.2"/>`;
    return s + `<text x="${mm(x + 10.3)}" y="${mm(y)}" font-size="3" font-family="sans-serif">10 ซม. — วัดด้วยไม้บรรทัด ต้องตรง</text>`;
  };
  if (kind === "card") {
    const W = 21, H = 29.7, cells: string[] = [];
    for (let k = 0; k < 4; k++) {
      const i = index + k; if (i >= SHEET_COUNT.card) break;
      const sh = refSheet("card", i), ox = 0.5 + (k % 2) * 10, oy = 2 + Math.floor(k / 2) * 10;
      cells.push(`<rect x="${mm(ox)}" y="${mm(oy)}" width="${mm(10)}" height="${mm(10)}" fill="none" stroke="#999" stroke-width="0.2" stroke-dasharray="1.5 1"/>${box(sh.markers[0], ox, oy)}<text x="${mm(ox + 0.3)}" y="${mm(oy + 9.85)}" font-size="2.4" font-family="sans-serif" fill="#666">การ์ด #${i + 1} · ID ${sh.markers[0].id}</text>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 10}mm" height="${H * 10}mm" viewBox="0 0 ${W * 10} ${H * 10}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${cells.join("")}</g><text x="5" y="10" font-size="3.4" font-family="sans-serif">การ์ด marker 10×10 ซม. — ตัดตามเส้นประ ติดแผ่นแข็ง วางรอบชิ้น 4–8 ใบ · พิมพ์ขนาดจริง 100% (ไม่ย่อให้พอดีหน้า)</text>${ruler(2, 24)}</svg>`;
  }
  const sh = refSheet(kind, index);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sh.w * 10}mm" height="${sh.h * 10}mm" viewBox="0 0 ${sh.w * 10} ${sh.h * 10}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${sh.markers.map((p) => box(p, 0, 0)).join("")}</g><text x="${mm(sh.w / 2)}" y="${mm(sh.h / 2)}" text-anchor="middle" font-size="5" font-family="sans-serif" fill="#999">${REF_LABEL[kind]} #${index + 1}</text><text x="${mm(sh.w / 2)}" y="${mm(sh.h / 2) + 7}" text-anchor="middle" font-size="3" font-family="sans-serif" fill="#999">พิมพ์ 100% · วางชิ้นงานบนแผ่น/ระหว่างแผ่น · ต่อหลายแผ่นได้ (เลขแผ่นห้ามซ้ำ)</text>${ruler(sh.w / 2 - 5, sh.h - 7)}</svg>`;
}
