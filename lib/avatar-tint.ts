/**
 * avatar-tint — เปลี่ยนสีชิ้นส่วนตัวละครจิบิ (ของกลาง components/avatar-maker)
 * ทำงานกับ pixel RGBA ของ canvas โดยตรง · ไม่มี DOM · เทสต์ได้ใน node
 *   tintHair  ผม (รูปเทา → ไล่เฉดตามสีที่เลือก ตัดเส้นขอบเข้มไว้)
 *   tintSkin  ผิว (เลื่อนสีผิวจากโทนเดิมไปโทนใหม่ เส้นขอบคงเดิม)
 *   tintCloth ชุด/ตา/หมวก (ระบายเฉพาะส่วนเทา · ส่วนที่มีสีจัด/ขาวจัด/ดำจัดคงเดิม)
 *   tintFlat  สีเรียบทั้งชิ้น (คิ้ว)
 */
type RGB = [number, number, number];
const O: RGB = [78, 52, 46];
const SK: RGB = [253, 228, 216];
export const hexToRgb = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t) as RGB;
type Px = Uint8ClampedArray | Uint8Array;

function ramp(C: RGB, m: number): [number, RGB][] {
  const lc = (C[0] + C[1] + C[2]) / 3;
  if (lc < 70) C = mix(C, [235, 238, 245], 0.14);
  const dark = mix(C, [18, 12, 14], 0.5), light = mix(C, [255, 255, 255], 0.25);
  return [[60, O], [m - 75, dark], [m, C], [m + 40, light]];
}
function at(st: [number, RGB][], l: number): RGB | null {
  if (l <= st[0][0]) return null;
  for (let k = 1; k < st.length; k++) {
    if (l <= st[k][0]) { const [l0, c0] = st[k - 1], [l1, c1] = st[k]; return mix(c0, c1, (l - l0) / (l1 - l0)); }
  }
  return st[st.length - 1][1];
}

export function tintHair(p: Px, hex: string) {
  const hs = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 200) continue;
    const r = p[i], g = p[i + 1], b = p[i + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) < 20) { const l = ((r + g + b) / 3) | 0; if (l > 120) hs[l]++; }
  }
  let tot = 0; for (const v of hs) tot += v;
  let acc = 0, m = 200;
  for (let l = 0; l < 256; l++) { acc += hs[l]; if (acc >= tot * 0.6) { m = l; break; } }
  m = Math.max(150, Math.min(215, m));
  const st = ramp(hexToRgb(hex), m);
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const c = at(st, (p[i] + p[i + 1] + p[i + 2]) / 3);
    if (c) { p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; }
  }
}

export function tintSkin(p: Px, hex: string) {
  const T = hexToRgb(hex);
  const D = SK.map((v, i) => v - O[i]) as RGB, DD = D[0] * D[0] + D[1] * D[1] + D[2] * D[2];
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const r = p[i], g = p[i + 1], b = p[i + 2];
    if (r > 205 && r - b > 26 && g < 215) {
      p[i] = Math.min(255, r * T[0] / SK[0]); p[i + 1] = Math.min(255, g * T[1] / SK[1]); p[i + 2] = Math.min(255, b * T[2] / SK[2]);
      continue;
    }
    const v = [r - O[0], g - O[1], b - O[2]];
    const a = (v[0] * D[0] + v[1] * D[1] + v[2] * D[2]) / DD;
    if (a < 0.08 || (r - b) < 22 * Math.min(a, 1) || g > r) continue;
    const ac = Math.min(a, 1.06);
    const q = [O[0] + D[0] * ac, O[1] + D[1] * ac, O[2] + D[2] * ac];
    if (Math.hypot(r - q[0], g - q[1], b - q[2]) > 24) continue;
    const src = [r, g, b];
    for (let c = 0; c < 3; c++) p[i + c] = Math.max(0, Math.min(255, O[c] + (T[c] - O[c]) * ac + (src[c] - q[c])));
  }
}

export function tintCloth(d: Px, hex: string, w = 362) {
  const n = d.length / 4, keep = new Uint8Array(n), amb = new Uint8Array(n);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i], b = d[i + 1], e = d[i + 2], l = (a + b + e) / 3, s = Math.max(a, b, e) - Math.min(a, b, e);
    if (s > 24 || l > 224 || l < 60) keep[i / 4] = 1;
    if (s >= 12 && s <= 40 && l >= 60 && l <= 224) amb[i / 4] = 1;
  }
  // ช่วงกำกวม (สีอ่อน ๆ) → ตัดสินตามเพื่อนบ้านส่วนใหญ่ กันลายจุดด่าง
  const k2 = keep.slice(), R = 5;
  for (let p = 0; p < n; p++) {
    if (!amb[p] || !d[p * 4 + 3]) continue;
    const x = p % w, y = (p / w) | 0;
    let c1 = 0, t = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const q = (y + dy) * w + x + dx;
      if (q < 0 || q >= n || !amb[q]) continue;
      t++; c1 += keep[q];
    }
    k2[p] = c1 * 2 > t ? 1 : 0;
  }
  const o = Uint8Array.from(d);
  tintHair(d, hex);
  for (let i = 0; i < n; i++) if (k2[i]) { d[i * 4] = o[i * 4]; d[i * 4 + 1] = o[i * 4 + 1]; d[i * 4 + 2] = o[i * 4 + 2]; }
}

export function tintFlat(d: Px, hex: string) {
  const C = hexToRgb(hex).map((v) => v * 0.9);
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = C[0]; d[i + 1] = C[1]; d[i + 2] = C[2]; }
}

/** ซ่อนผมที่โผล่เหนือ/ข้างหมวกทรงครอบ (hat = alpha ของหมวก, hair = pixel ผม · ขนาด w×h) */
/** ลบพิกเซลตั้งแต่แถว y ลงไป (ชุดแทนทั้งตัว: ไม่วาดตัวเปล่าใต้คอ) */
export function clipBelow(px: Px, y: number, w = 362) {
  for (let i = Math.max(0, y) * w * 4 + 3; i < px.length; i += 4) px[i] = 0;
}
export function clipHairUnderHat(hair: Px, hat: Px, w = 362, h = 620) {
  const A = (x: number, y: number) => hat[(y * w + x) * 4 + 3] > 40;
  let x0 = -1, x1 = -1; const bot: number[] = [];
  for (let x = 0; x < w; x++) {
    let top = -1, bt = -1;
    for (let y = 0; y < h; y++) if (A(x, y)) { if (top < 0) top = y; bt = y; }
    bot[x] = bt;
    if (top < 0) continue;
    if (x0 < 0) x0 = x; x1 = x;
    for (let y = 0; y < top; y++) hair[(y * w + x) * 4 + 3] = 0;
  }
  if (x0 < 0) return;
  for (let x = Math.max(0, x0 - 30); x < x0; x++) for (let y = 0; y < bot[x0] - 6; y++) hair[(y * w + x) * 4 + 3] = 0;
  for (let x = x1 + 1; x < Math.min(w, x1 + 31); x++) for (let y = 0; y < bot[x1] - 6; y++) hair[(y * w + x) * 4 + 3] = 0;
}
