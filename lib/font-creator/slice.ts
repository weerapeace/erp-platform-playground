/**
 * สร้างฟอนต์เอง — ตัดรูปแผ่นตัวอักษรจาก ChatGPT ลงช่องตามลำดับ (pure · ทำงานกับข้อมูลพิกเซล)
 *   1) หาเส้นตาราง: หาขอบเนื้อหา → แบ่งเท่า ๆ กันตามจำนวนคอลัมน์/แถว → ขยับไปทับเส้นเทาที่เจอจริงใกล้ ๆ
 *   2) ตัดแต่ละช่อง (เว้นขอบ) → ลบเส้นตารางที่ติดมา → ได้รูปขาวดำของตัวนั้น + กรอบหมึก
 */
import type { RawImage } from "@/lib/vector-editor/trace";

export type Grid = { xs: number[]; ys: number[] };
export type Rect = { x: number; y: number; w: number; h: number };

const lumAt = (img: RawImage, x: number, y: number) => {
  const i = (y * img.width + x) * 4, a = img.data[i + 3] / 255;
  return (0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]) * a + 255 * (1 - a);
};

/** หาเส้นตาราง cols × rows · margin = ตัดขอบนอกเพิ่ม (สัดส่วนของรูป 0–0.2) */
export function detectGrid(img: RawImage, cols: number, rows: number, opts: { margin?: { top?: number; right?: number; bottom?: number; left?: number } } = {}): Grid {
  const W = img.width, H = img.height, LINE = 236;
  // ขอบเนื้อหา (ทุกอย่างที่ไม่ขาว)
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  const step = Math.max(1, Math.floor(Math.min(W, H) / 600));
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (lumAt(img, x, y) < LINE) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const m = opts.margin ?? {};
  x0 = Math.max(x0, Math.round((m.left ?? 0) * W)); x1 = Math.min(x1, Math.round(W - 1 - (m.right ?? 0) * W));
  y0 = Math.max(y0, Math.round((m.top ?? 0) * H)); y1 = Math.min(y1, Math.round(H - 1 - (m.bottom ?? 0) * H));
  const colDark = (x: number) => { let n = 0, t = 0; for (let y = y0; y <= y1; y += step) { t++; if (lumAt(img, x, y) < LINE) n++; } return t ? n / t : 0; };
  const rowDark = (y: number) => { let n = 0, t = 0; for (let x = x0; x <= x1; x += step) { t++; if (lumAt(img, x, y) < LINE) n++; } return t ? n / t : 0; };
  const snap = (lo: number, hi: number, k: number, dark: (v: number) => number) => {
    const span = (hi - lo) / k, out: number[] = [];
    for (let i = 0; i <= k; i++) {
      const exp = Math.round(lo + span * i);
      const r = Math.round(span * (i === 0 || i === k ? 0.12 : 0.22));
      let best = exp, bestV = 0;
      for (let v = Math.max(0, exp - r); v <= Math.min((dark === colDark ? W : H) - 1, exp + r); v++) { const d = dark(v); if (d > bestV) { bestV = d; best = v; } }
      out.push(bestV >= 0.45 ? best : exp);
    }
    // ต้องเรียงจากน้อยไปมาก
    for (let i = 1; i < out.length; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] + 1;
    return out;
  };
  return { xs: snap(x0, x1, cols, colDark), ys: snap(y0, y1, rows, rowDark) };
}

/** กรอบของช่องที่ i (ซ้าย→ขวา บน→ล่าง) */
export function cellRect(grid: Grid, i: number): Rect {
  const cols = grid.xs.length - 1;
  const c = i % cols, r = Math.floor(i / cols);
  const x = grid.xs[c], y = grid.ys[r];
  return { x, y, w: Math.max(1, grid.xs[c + 1] - x), h: Math.max(1, (grid.ys[r + 1] ?? y + 1) - y) };
}

/**
 * ตัดช่อง → รูปขาวดำของตัวนั้น (หมึก = ดำ) + กรอบหมึก · inset = เว้นขอบช่อง (สัดส่วน) กันเส้นตาราง
 *   ลบคอลัมน์/แถวที่มืดยาวเกือบเต็มช่อง (เส้นตารางที่ติดมา) · คืน null ถ้าช่องว่าง
 */
export function cutCell(img: RawImage, rect: Rect, opts: { inset?: number; threshold?: number } = {}): { image: RawImage; ink: Rect } | null {
  const ins = Math.round(Math.min(rect.w, rect.h) * (opts.inset ?? 0.05));
  const X = Math.max(0, rect.x + ins), Y = Math.max(0, rect.y + ins);
  const w = Math.max(1, Math.min(img.width - X, rect.w - ins * 2)), h = Math.max(1, Math.min(img.height - Y, rect.h - ins * 2));
  const th = opts.threshold ?? 140;
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = lumAt(img, X + x, Y + y) < th ? 1 : 0;
  // เส้นตารางที่หลุดเข้ามา = แถว/คอลัมน์ที่มืด ≥ 85%
  for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) n += ink[y * w + x]; if (n >= w * 0.85) for (let x = 0; x < w; x++) ink[y * w + x] = 0; }
  for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) n += ink[y * w + x]; if (n >= h * 0.85) for (let y = 0; y < h; y++) ink[y * w + x] = 0; }
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  // เผื่อขอบ 4px รอบหมึก ให้ตัวแปลงเส้นจับขอบได้เนียน
  const P = 4, ow = x1 - x0 + 1 + P * 2, oh = y1 - y0 + 1 + P * 2;
  const data = new Uint8ClampedArray(ow * oh * 4).fill(255);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ink[y * w + x]) {
    const o = ((y - y0 + P) * ow + (x - x0 + P)) * 4;
    data[o] = data[o + 1] = data[o + 2] = 0;
  }
  return { image: { data, width: ow, height: oh }, ink: { x: X + x0, y: Y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

/** รูปทั้งรูปเป็นตัวเดียว (อัปรูปเอง / รูป AI) */
export function cutWhole(img: RawImage, threshold = 140) {
  return cutCell(img, { x: 0, y: 0, w: img.width, h: img.height }, { inset: 0.01, threshold });
}
