/**
 * 👁 ตัวหนังสือแต่งอ่านออกไหม — ดูสีจริงของพื้นหลังใต้ตัวหนังสือ ไม่ใช่เดาจากสีที่เลือก (Creative Studio)
 *   ใช้ตอนวาดภาพตัวอย่าง (preview-render.ts · album-strip.tsx) · ปุ่มแก้อยู่ใน lettering-section.tsx
 */
import { EDGE_COLORS, LETTERING_COLORS, type Edge } from "@/lib/studio-lettering";

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
/** hard = อ่านยาก · art/bg = ความสว่าง 0–1 ของตัวหนังสือและพื้นตรงนั้น */
export type Legibility = { hard: boolean; art: number; bg: number };
const MIN = 2, TOO_MANY = 0.35;
const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const lumOf = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const hexLum = (h: string) => { const n = parseInt(h.slice(1), 16); return lumOf(n >> 16, (n >> 8) & 255, n & 255); };
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** art กับ bg ขนาดเท่ากัน (bg = พื้นก่อนวางตัวหนังสือ) · ไม่มีตัวหนังสือ = null
 *  เดินตามขอบตัวอักษร: สีที่ต่างจากพื้นที่สุดในระยะใกล้ขอบต้องต่างพอ (ขอบขาว/เส้นขอบจึงนับว่าช่วยได้) */
export function legibility(art: Pixels, bg: Pixels): Legibility | null {
  const { width: w, height: h, data: a } = art, L = new Float32Array(w * h).fill(-1), all: number[] = [];
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < w * h; i++) if (a[i * 4 + 3] > 140) { L[i] = lumOf(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]); all.push(L[i]); const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (all.length < 12) return null;
  const r = Math.max(1, Math.round(Math.min(w, h) * 0.03));
  let n = 0, low = 0, sumB = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x;
    if (L[i] < 0 || bg.data[i * 4 + 3] < 200) continue;
    if (x > 0 && x < w - 1 && y > 0 && y < h - 1 && L[i - 1] >= 0 && L[i + 1] >= 0 && L[i - w] >= 0 && L[i + w] >= 0) continue;
    const b = lumOf(bg.data[i * 4], bg.data[i * 4 + 1], bg.data[i * 4 + 2]); let best = 1;
    for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) { const k = L[v * w + u]; if (k >= 0) best = Math.max(best, ratio(k, b)); }
    n++; sumB += b; if (best < MIN) low++;
  }
  if (!n) return null;
  all.sort((p, q) => p - q);
  const at = (p: number) => all[Math.min(all.length - 1, Math.floor(all.length * p))];
  // ป้ายทึบ (ป้ายราคา คูปอง ตรา): คำอ่านจากสีในป้ายเอง ไม่เกี่ยวกับพื้นหลัง
  const plate = all.length / ((x1 - x0 + 1) * (y1 - y0 + 1)) > 0.6 && ratio(at(0.08), at(0.92)) >= 2.5;
  return { hard: !plate && low / n > TOO_MANY, art: at(0.5), bg: sumB / n };
}
/** ขอบสีไหนช่วยได้: ตัวอ่อนใส่ขอบเข้ม ตัวเข้มใส่ขอบอ่อน */
export const edgeFor = (x: Legibility): Edge => (ratio(x.art, hexLum(EDGE_COLORS.dark)) >= ratio(x.art, hexLum(EDGE_COLORS.light)) ? "dark" : "light");
/** สีที่อ่านออกบนพื้นนี้: แดงก่อน (สีแบรนด์ของแบบส่วนใหญ่) แล้วครีม ดำ · ไม่มีตัวไหนถึงเกณฑ์ = ตัวที่ต่างสุด */
export function colorFor(x: Legibility): (typeof LETTERING_COLORS)[number] {
  const list = ["#c4161c", "#fff6e3", "#1a1412"].map((v) => LETTERING_COLORS.find((c) => c.value === v)).filter((c): c is (typeof LETTERING_COLORS)[number] => !!c).map((c) => ({ c, k: ratio(hexLum(c.hex), x.bg) }));
  return (list.find((y) => y.k >= 4) ?? list.sort((p, q) => q.k - p.k)[0]).c;
}
