/**
 * 🎞️ โทนสีแบบหนัง (LUT) ของแผงแต่งรูป — รอบ 6 (เจ้าของเลือก 2026-12-14 ข้อ 1-4)
 *   วาดด้วย SVG filter ตัวเดียวกับเอฟเฟกต์อื่น (จอ / ใบพิมพ์ / PNG สีตรงกัน · ใช้กับข้อความได้ด้วย)
 *   รูปแบบ: เมทริกซ์สี 3×4 → ตารางโทนต่อช่อง (แดง/เขียว/น้ำเงิน 17 จุด)
 *   - ชุดในระบบ 36 ตัว แยก 6 ประเภท (BUILTIN_LUTS · LUT_CATS) ออกแบบเป็นรูปแบบนี้ตรง ๆ = ตรง 100%
 *   - ไฟล์ .cube ที่อัปโหลด → fitCube() แปลงเป็นรูปแบบนี้ (ใกล้เคียง · บอกค่าคลาดเคลื่อน) · LUT ที่เปลี่ยนเฉพาะบางสีจะไม่ตรงเป๊ะ
 *   ค่าที่เก็บบนชิ้นงาน = { key, amt } (+ fit ของไฟล์ที่อัปโหลด ฝังไว้ → วาดได้ทุกที่ไม่ต้องโหลดคลัง)
 * ไม่ import อะไรจาก lib/photo-fx (photo-fx เป็นฝ่าย import ตัวนี้) · เทสต์ lib/__tests__/photo-fx.test.ts
 */
import { tr } from "@/lib/lang";

/** เมทริกซ์ 3×4 (แถว แดง/เขียว/น้ำเงิน: [×แดง ×เขียว ×น้ำเงิน +ค่าคงที่]) + ตารางโทนต่อช่อง (0-1) */
export interface LutFit { m: number[]; t: { r: number[]; g: number[]; b: number[] } }
/** ค่าบนชิ้นงาน: key = "b:<ชุดในระบบ>" หรือ "u:<id ในคลัง>" · amt 0-100 */
export interface FxLut { key: string; amt: number; fit?: LutFit }

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const TN = 17;

type Pt = [number, number];
/** เส้นผ่านจุด (0-255) แบบนุ่ม — ใช้สร้างตารางของชุดในระบบ */
function smooth(pts: Pt[], x: number): number {
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let i = 0;
  while (x > pts[i + 1][0]) i++;
  const a = pts[i], b = pts[i + 1], t = (x - a[0]) / Math.max(1, b[0] - a[0]);
  return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t));
}
type Spec = { sat?: number; gains?: [number, number, number]; all?: Pt[]; r?: Pt[]; g?: Pt[]; b?: Pt[] };
/** สร้างชุดในระบบจาก ความสด + ตัวคูณสี + เส้นโค้งรวม/ต่อช่อง */
function makeLut(s: Spec): LutFit {
  const sat = s.sat ?? 1, [gr, gg, gb] = s.gains ?? [1, 1, 1];
  const w = [0.2126, 0.7152, 0.0722];
  const row = (c: number, gain: number) => [0, 1, 2].map((j) => r3(gain * ((j === c ? sat : 0) + (1 - sat) * w[j]))).concat(0);
  const tab = (ch?: Pt[]) => Array.from({ length: TN }, (_, i) => {
    let v = (i / (TN - 1)) * 255;
    if (ch) v = smooth(ch, v);
    if (s.all) v = smooth(s.all, v);
    return r3(clamp(v, 0, 255) / 255);
  });
  return { m: [...row(0, gr), ...row(1, gg), ...row(2, gb)], t: { r: tab(s.r), g: tab(s.g), b: tab(s.b) } };
}

/** ประเภทของโทน (เจ้าของเลือกแบบ A 2027-01-02: กดประเภทแล้วเห็นครบทุกโทนในประเภทนั้น) */
export const LUT_CATS = [{ key: "bright", th: "สว่างใส", en: "Bright" }, { key: "warm", th: "อุ่น", en: "Warm" }, { key: "cool", th: "เย็น", en: "Cool" }, { key: "film", th: "ฟิล์ม", en: "Film" }, { key: "rich", th: "เข้มหรู", en: "Rich" }, { key: "bw", th: "ขาวดำ", en: "Black & white" }] as const;
export type LutCat = (typeof LUT_CATS)[number]["key"];
/** ลำดับ = ลำดับที่โชว์ · ห้ามเปลี่ยนชื่อ key (ชิ้นงานเก่าอ้างถึง) */
export const BUILTIN_LUT_KEYS = [
  "clean", "pastel", "korean", "morning", "milk", "sweetPink",
  "gold", "golden", "caramel", "brick", "honey", "coffee",
  "cool", "sky", "mint", "winter", "deepSea", "violet",
  "softFilm", "warmFilm", "coolFilm", "faded", "polaroid", "greenFilm",
  "luxe", "tealOrange", "night", "wine", "emerald", "chocolate",
  "bwStrong", "bwSoft", "bwBright", "bwWarm", "sepia", "silver",
] as const;
export type BuiltinLutKey = (typeof BUILTIN_LUT_KEYS)[number];
export const BUILTIN_LUTS: Record<BuiltinLutKey, { cat: LutCat; th: string; en: string; fit: LutFit }> = {
  clean: { cat: "bright", th: "ขาวคลีน", en: "Clean white", fit: makeLut({ sat: 0.96, all: [[0, 6], [128, 150], [225, 250], [255, 255]] }) },
  pastel: { cat: "bright", th: "พาสเทล", en: "Pastel", fit: makeLut({ sat: 0.62, gains: [1.03, 1, 1.01], all: [[0, 52], [128, 160], [255, 250]] }) },
  korean: { cat: "bright", th: "ใสแบบเกาหลี", en: "Korean clear", fit: makeLut({ sat: 0.94, gains: [1.02, 1, 1.03], all: [[0, 20], [128, 152], [255, 254]] }) },
  morning: { cat: "bright", th: "แดดเช้า", en: "Morning light", fit: makeLut({ sat: 1.04, gains: [1.05, 1.02, 0.94], all: [[0, 14], [128, 146], [255, 255]] }) },
  milk: { cat: "bright", th: "นมสด", en: "Milky", fit: makeLut({ sat: 0.78, gains: [1.02, 1.01, 0.98], all: [[0, 40], [128, 158], [255, 254]] }) },
  sweetPink: { cat: "bright", th: "หวานชมพู", en: "Sweet pink", fit: makeLut({ sat: 0.96, gains: [1.06, 0.97, 1.02], all: [[0, 22], [128, 146], [255, 253]] }) },
  gold: { cat: "warm", th: "อุ่นทอง", en: "Golden warm", fit: makeLut({ sat: 1.06, gains: [1.07, 1.01, 0.86], all: [[0, 4], [128, 134], [255, 254]] }) },
  golden: { cat: "warm", th: "แดดเย็น", en: "Golden hour", fit: makeLut({ sat: 1.1, gains: [1.1, 1.02, 0.82], all: [[0, 8], [128, 136], [255, 252]] }) },
  caramel: { cat: "warm", th: "คาราเมล", en: "Caramel", fit: makeLut({ sat: 0.82, gains: [1.08, 0.98, 0.8], all: [[0, 14], [128, 128], [255, 246]] }) },
  brick: { cat: "warm", th: "ส้มอิฐ", en: "Brick orange", fit: makeLut({ sat: 1.08, gains: [1.12, 0.95, 0.82], all: [[0, 2], [128, 122], [255, 250]] }) },
  honey: { cat: "warm", th: "น้ำผึ้ง", en: "Honey", fit: makeLut({ sat: 1.12, gains: [1.07, 1.03, 0.76], all: [[0, 10], [128, 138], [255, 254]] }) },
  coffee: { cat: "warm", th: "กาแฟ", en: "Coffee", fit: makeLut({ sat: 0.58, gains: [1.05, 0.96, 0.84], all: [[0, 10], [128, 114], [255, 238]] }) },
  cool: { cat: "cool", th: "เย็นคม", en: "Cool & crisp", fit: makeLut({ sat: 0.94, gains: [0.92, 1, 1.08], all: [[0, 0], [64, 54], [192, 204], [255, 255]] }) },
  sky: { cat: "cool", th: "ฟ้าใส", en: "Clear sky", fit: makeLut({ sat: 1.04, gains: [0.95, 1.02, 1.08], all: [[0, 10], [128, 144], [255, 255]] }) },
  mint: { cat: "cool", th: "มิ้นต์", en: "Mint", fit: makeLut({ sat: 0.88, gains: [0.94, 1.05, 1.01], all: [[0, 20], [128, 144], [255, 253]] }) },
  winter: { cat: "cool", th: "หน้าหนาว", en: "Winter", fit: makeLut({ sat: 0.6, gains: [0.96, 1, 1.07], all: [[0, 10], [128, 136], [255, 254]] }) },
  deepSea: { cat: "cool", th: "ทะเลลึก", en: "Deep sea", fit: makeLut({ sat: 0.92, gains: [0.82, 1, 1.08], all: [[0, 2], [128, 110], [255, 244]] }) },
  violet: { cat: "cool", th: "ม่วงหมอก", en: "Violet haze", fit: makeLut({ sat: 0.84, gains: [1.02, 0.93, 1.09], all: [[0, 26], [128, 134], [255, 246]] }) },
  softFilm: { cat: "film", th: "ฟิล์มนุ่ม", en: "Soft film", fit: makeLut({ sat: 0.84, gains: [1.02, 1, 0.97], all: [[0, 30], [128, 136], [255, 240]] }) },
  warmFilm: { cat: "film", th: "ฟิล์มอุ่น", en: "Warm film", fit: makeLut({ sat: 0.9, gains: [1.06, 1, 0.9], all: [[0, 18], [128, 132], [255, 244]] }) },
  coolFilm: { cat: "film", th: "ฟิล์มเย็น", en: "Cool film", fit: makeLut({ sat: 0.85, gains: [0.93, 1, 1.07], all: [[0, 12], [128, 126], [255, 246]] }) },
  faded: { cat: "film", th: "ซีดเก่า", en: "Faded", fit: makeLut({ sat: 0.7, gains: [1.03, 1, 0.95], all: [[0, 42], [128, 128], [255, 226]] }) },
  polaroid: { cat: "film", th: "โพลารอยด์", en: "Polaroid", fit: makeLut({ sat: 0.95, r: [[0, 28], [128, 140], [255, 252]], g: [[0, 20], [128, 134], [255, 246]], b: [[0, 42], [128, 124], [255, 216]] }) },
  greenFilm: { cat: "film", th: "ฟิล์มเขียว", en: "Green film", fit: makeLut({ sat: 0.86, r: [[0, 14], [128, 122], [255, 244]], g: [[0, 26], [128, 136], [255, 248]], b: [[0, 20], [128, 116], [255, 226]] }) },
  luxe: { cat: "rich", th: "เข้มหรู", en: "Dark & luxe", fit: makeLut({ sat: 0.94, gains: [1.02, 1, 0.97], all: [[0, 0], [64, 38], [128, 108], [192, 192], [255, 250]] }) },
  tealOrange: { cat: "rich", th: "ส้ม-ฟ้าแบบหนัง", en: "Teal & orange", fit: makeLut({ sat: 1.12, r: [[0, 0], [64, 52], [192, 214], [255, 255]], g: [[0, 6], [128, 126], [255, 248]], b: [[0, 24], [64, 82], [192, 176], [255, 232]] }) },
  night: { cat: "rich", th: "กลางคืน", en: "Night", fit: makeLut({ sat: 0.7, gains: [0.75, 0.86, 1.1], all: [[0, 0], [128, 92], [255, 212]] }) },
  wine: { cat: "rich", th: "ไวน์แดง", en: "Red wine", fit: makeLut({ sat: 1, r: [[0, 10], [128, 128], [255, 250]], g: [[0, 0], [128, 92], [255, 234]], b: [[0, 8], [128, 102], [255, 236]] }) },
  emerald: { cat: "rich", th: "มรกต", en: "Emerald", fit: makeLut({ sat: 0.94, r: [[0, 0], [128, 92], [255, 236]], g: [[0, 10], [128, 118], [255, 246]], b: [[0, 8], [128, 104], [255, 234]] }) },
  chocolate: { cat: "rich", th: "ช็อกโกแลต", en: "Chocolate", fit: makeLut({ sat: 0.66, r: [[0, 14], [128, 114], [255, 244]], g: [[0, 4], [128, 96], [255, 228]], b: [[0, 0], [128, 80], [255, 208]] }) },
  bwStrong: { cat: "bw", th: "ขาวดำเข้ม", en: "Strong B&W", fit: makeLut({ sat: 0, all: [[0, 0], [70, 40], [185, 216], [255, 255]] }) },
  bwSoft: { cat: "bw", th: "ขาวดำนุ่ม", en: "Soft B&W", fit: makeLut({ sat: 0, all: [[0, 26], [128, 138], [255, 240]] }) },
  bwBright: { cat: "bw", th: "ขาวดำสว่าง", en: "Bright B&W", fit: makeLut({ sat: 0, all: [[0, 8], [128, 162], [255, 255]] }) },
  bwWarm: { cat: "bw", th: "ขาวดำอุ่น", en: "Warm B&W", fit: makeLut({ sat: 0, gains: [1.04, 1, 0.93], all: [[0, 10], [128, 130], [255, 250]] }) },
  sepia: { cat: "bw", th: "ซีเปีย", en: "Sepia", fit: makeLut({ sat: 0, gains: [1.1, 0.96, 0.74], all: [[0, 22], [128, 134], [255, 246]] }) },
  silver: { cat: "bw", th: "เงิน", en: "Silver", fit: makeLut({ sat: 0.14, gains: [0.98, 1, 1.03], all: [[0, 4], [64, 56], [192, 212], [255, 255]] }) },
};
/** ประเภทของโทนในระบบจากค่า key ("b:…") · ไม่ใช่ชุดในระบบ = null */
export const lutCatOf = (key: string): LutCat | null => { const k = key.startsWith("b:") ? key.slice(2) : ""; return (BUILTIN_LUT_KEYS as readonly string[]).includes(k) ? BUILTIN_LUTS[k as BuiltinLutKey].cat : null; };
export const lutsInCat = (cat: LutCat): BuiltinLutKey[] => BUILTIN_LUT_KEYS.filter((k) => BUILTIN_LUTS[k].cat === cat);

/** fit ที่ใช้วาดจริง (ฝังมา หรือ ชุดในระบบ) · ไม่รู้จัก = null */
export function lutFitOf(l: FxLut | null | undefined): LutFit | null {
  if (!l) return null;
  if (l.fit) return l.fit;
  const k = l.key.startsWith("b:") ? l.key.slice(2) : "";
  return (BUILTIN_LUT_KEYS as readonly string[]).includes(k) ? BUILTIN_LUTS[k as BuiltinLutKey].fit : null;
}

/** SVG primitives ของ LUT (เมทริกซ์ → ตาราง → ผสมตามความแรง) */
export function lutPrims(l: FxLut, cur: string, t: string): { markup: string; out: string } | null {
  const fit = lutFitOf(l);
  if (!fit || !(l.amt > 0)) return null;
  const m = fit.m;
  const mv = `${m[0]} ${m[1]} ${m[2]} 0 ${m[3]} ${m[4]} ${m[5]} ${m[6]} 0 ${m[7]} ${m[8]} ${m[9]} ${m[10]} 0 ${m[11]} 0 0 0 1 0`;
  let markup = `<feColorMatrix in="${cur}" type="matrix" values="${mv}" result="lm${t}"/><feComponentTransfer in="lm${t}" result="lt${t}"><feFuncR type="table" tableValues="${fit.t.r.join(" ")}"/><feFuncG type="table" tableValues="${fit.t.g.join(" ")}"/><feFuncB type="table" tableValues="${fit.t.b.join(" ")}"/></feComponentTransfer>`;
  let out = `lt${t}`;
  const a = clamp(l.amt, 0, 100) / 100;
  if (a < 1) {
    markup += `<feComposite in="lt${t}" in2="${cur}" operator="arithmetic" k1="0" k2="${r3(a)}" k3="${r3(1 - a)}" k4="0" result="la${t}"/>`;
    out = `la${t}`;
  }
  return { markup, out };
}

// ─── วาดลงพิกเซล (ตัวแก้เทมเพลต Photoshop) ───
const at01 = (tb: number[], v: number) => { const p = clamp(v, 0, 1) * (tb.length - 1), a = Math.min(tb.length - 2, Math.floor(p)), f = p - a; return tb[a] * (1 - f) + tb[a + 1] * f; };
/** รวมความแรงเข้าในสูตร → เมทริกซ์ + ตารางชุดเดียว (Photoshop = Channel Mixer + Curves ใช้เลขชุดนี้เป๊ะ · เมทริกซ์ปัดเป็น % เต็มเพราะ Photoshop รับเท่านั้น) */
export function bakeLut(l: FxLut | null | undefined): LutFit | null {
  const fit = lutFitOf(l);
  if (!l || !fit || !(l.amt > 0)) return null;
  const a = clamp(l.amt, 0, 100) / 100, m = fit.m, N = 9, pct = (v: number) => Math.round(clamp(v, -2, 2) * 100) / 100;
  const mix = (x: number[], ch: number) => x[ch] * (1 - a) + a * at01([fit.t.r, fit.t.g, fit.t.b][ch], m[ch * 4] * x[0] + m[ch * 4 + 1] * x[1] + m[ch * 4 + 2] * x[2] + m[ch * 4 + 3]);
  const data: number[] = [];
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const x = [r / (N - 1), g / (N - 1), b / (N - 1)]; data.push(mix(x, 0), mix(x, 1), mix(x, 2)); }
  // เต็มแรง: ใช้สูตรตรง ๆ · ผสม: เมทริกซ์ผสมกับของเดิม แล้วหาตารางใหม่ให้พอดี
  const mm = a === 1 ? m.map(pct) : fitCube({ kind: "3d", size: N, min: [0, 0, 0], max: [1, 1, 1], data }).fit.m.map(pct);
  const tabs = a === 1 ? fit.t : tablesFor(mm, data, N);
  return { m: mm, t: tabs };
}
/** ตารางต่อช่องที่ใกล้ค่าเป้าหมายที่สุด เมื่อเมทริกซ์ตายตัวแล้ว (แก้ส่วนที่ยังคลาดซ้ำจนนิ่ง — เฉลี่ยรอบเดียวเพี้ยนเพราะจุดตัวอย่างกระจุก) */
function tablesFor(m: number[], data: number[], N: number): LutFit["t"] {
  const one = (ch: number) => {
    const n = N * N * N, at: number[] = [], fr: number[] = [];
    for (let k = 0; k < n; k++) {
      const r = (k % N) / (N - 1), g = (Math.floor(k / N) % N) / (N - 1), b = Math.floor(k / N / N) / (N - 1);
      const p = clamp(m[ch * 4] * r + m[ch * 4 + 1] * g + m[ch * 4 + 2] * b + m[ch * 4 + 3], 0, 1) * (TN - 1), i = Math.min(TN - 2, Math.floor(p));
      at.push(i); fr.push(p - i);
    }
    const tab = Array.from({ length: TN }, (_, i) => i / (TN - 1));
    for (let go = 0; go < 24; go++) {
      const sum = new Array<number>(TN).fill(0), wt = new Array<number>(TN).fill(0);
      for (let k = 0; k < n; k++) { const i = at[k], f = fr[k], e = data[k * 3 + ch] - tab[i] * (1 - f) - tab[i + 1] * f; sum[i] += e * (1 - f); wt[i] += 1 - f; sum[i + 1] += e * f; wt[i + 1] += f; }
      const known = sum.flatMap((v, i) => (wt[i] > 1e-6 ? [[i, v / wt[i]] as const] : []));
      for (let i = 0; i < TN; i++) {   // จุดที่ไม่มีตัวอย่าง = ขยับตามข้าง ๆ
        const hi = known.find(([x]) => x >= i) ?? known[known.length - 1], lo = known.reduce((q, x) => (x[0] <= i ? x : q), known[0]);
        tab[i] += hi[0] === lo[0] ? lo[1] : lo[1] + ((hi[1] - lo[1]) * (i - lo[0])) / (hi[0] - lo[0]);
      }
    }
    return tab.map((v) => r3(clamp(v, 0, 1)));
  };
  return { r: one(0), g: one(1), b: one(2) };
}
/** ทาสูตรลงพิกเซล RGBA */
export function applyLutFit(px: Uint8ClampedArray, f: LutFit): void {
  const m = f.m, tab = [f.t.r, f.t.g, f.t.b].map((tb) => Uint8ClampedArray.from({ length: 256 }, (_, i) => at01(tb, i / 255) * 255)), k = [m[3] * 255, m[7] * 255, m[11] * 255];
  const c = new Uint8ClampedArray(3);
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    c[0] = m[0] * r + m[1] * g + m[2] * b + k[0]; c[1] = m[4] * r + m[5] * g + m[6] * b + k[1]; c[2] = m[8] * r + m[9] * g + m[10] * b + k[2];
    px[i] = tab[0][c[0]]; px[i + 1] = tab[1][c[1]]; px[i + 2] = tab[2][c[2]];
  }
}
/** จุดเส้นโค้ง 0-255 ต่อช่อง สำหรับ Curves ของ Photoshop */
export const lutCurves = (f: LutFit) => { const line = (tb: number[]): [number, number][] => [0, 32, 64, 96, 128, 160, 192, 224, 255].map((x) => [x, Math.round(at01(tb, x / 255) * 255)]); return { r: line(f.t.r), g: line(f.t.g), b: line(f.t.b) }; };

// ─── ทำความสะอาด ───
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function cleanLutFit(raw: unknown): LutFit | undefined {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o.m) || o.m.length !== 12 || !o.m.every(isNum)) return undefined;
  const tt = o.t && typeof o.t === "object" ? (o.t as Record<string, unknown>) : null;
  if (!tt) return undefined;
  const tab = (v: unknown) => (Array.isArray(v) && v.length >= 2 && v.length <= 33 && v.every(isNum) ? v.map((x) => r3(clamp(x, 0, 1))) : null);
  const r = tab(tt.r), g = tab(tt.g), b = tab(tt.b);
  if (!r || !g || !b) return undefined;
  return { m: (o.m as number[]).map((x) => r3(clamp(x, -4, 4))), t: { r, g, b } };
}
export function cleanFxLut(raw: unknown): FxLut | undefined {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || typeof o.key !== "string" || !/^[bu]:[\w-]{1,40}$/.test(o.key)) return undefined;
  const amt = isNum(o.amt) ? Math.round(clamp(o.amt, 0, 100)) : 100;
  const fit = cleanLutFit(o.fit);
  const l: FxLut = { key: o.key, amt, ...(fit ? { fit } : {}) };
  return lutFitOf(l) ? l : undefined;
}

// ─── ไฟล์ .cube ───
export type CubeFile = { title?: string; kind: "3d" | "1d"; size: number; min: [number, number, number]; max: [number, number, number]; data: number[] };
/** อ่านไฟล์ .cube (Adobe/Resolve) · ผิดรูปแบบ = โยน Error ข้อความภาษาไทย/อังกฤษ */
export function parseCube(text: string): CubeFile {
  let size = 0, kind: "3d" | "1d" = "3d", title: string | undefined;
  let min: [number, number, number] = [0, 0, 0], max: [number, number, number] = [1, 1, 1];
  const data: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const up = line.toUpperCase();
    if (up.startsWith("TITLE")) { title = line.replace(/^TITLE\s*/i, "").replace(/^"|"$/g, "").trim() || undefined; continue; }
    if (up.startsWith("LUT_3D_SIZE")) { size = parseInt(line.split(/\s+/)[1], 10); kind = "3d"; continue; }
    if (up.startsWith("LUT_1D_SIZE")) { size = parseInt(line.split(/\s+/)[1], 10); kind = "1d"; continue; }
    if (up.startsWith("DOMAIN_MIN")) { const v = line.split(/\s+/).slice(1, 4).map(Number); if (v.length === 3 && v.every(Number.isFinite)) min = v as [number, number, number]; continue; }
    if (up.startsWith("DOMAIN_MAX")) { const v = line.split(/\s+/).slice(1, 4).map(Number); if (v.length === 3 && v.every(Number.isFinite)) max = v as [number, number, number]; continue; }
    if (/^[A-Z_]+(\s|$)/.test(up)) continue;   // คีย์อื่นที่ไม่รู้จัก
    const v = line.split(/\s+/).map(Number);
    if (v.length >= 3 && v.slice(0, 3).every(Number.isFinite)) data.push(v[0], v[1], v[2]);
  }
  if (!size || size < 2 || size > 256) throw new Error(tr("ไฟล์ .cube ไม่มีขนาด LUT (LUT_3D_SIZE)", "Not a valid .cube file (no LUT_3D_SIZE)"));
  const need = (kind === "3d" ? size ** 3 : size) * 3;
  if (data.length < need) throw new Error(tr(`ไฟล์ .cube ข้อมูลไม่ครบ (${data.length / 3}/${need / 3} จุด)`, `Incomplete .cube file (${data.length / 3}/${need / 3} points)`));
  return { title, kind, size, min, max, data: data.slice(0, need) };
}

/** แก้สมการ 4×4 (Gaussian elimination) */
function solve4(A: number[][], y: number[]): number[] {
  const M = A.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-9;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[4] / (M[i][i] || 1e-9));
}

/** แปลง .cube → LutFit · err = ค่าคลาดเคลื่อนเฉลี่ย (หน่วย 0-255) */
export function fitCube(c: CubeFile): { fit: LutFit; err: number } {
  const norm = (v: number, ch: number) => clamp((v - c.min[ch]) / Math.max(1e-6, c.max[ch] - c.min[ch]), 0, 1);
  if (c.kind === "1d") {
    const tab = (ch: number) => Array.from({ length: TN }, (_, i) => {
      const x = (i / (TN - 1)) * (c.size - 1), a = Math.floor(x), b = Math.min(c.size - 1, a + 1), f = x - a;
      return r3(clamp(c.data[a * 3 + ch] * (1 - f) + c.data[b * 3 + ch] * f, 0, 1));
    });
    return { fit: { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], t: { r: tab(0), g: tab(1), b: tab(2) } }, err: 0 };
  }
  const N = c.size, step = Math.max(1, Math.round((N - 1) / 16));
  const xs: [number, number, number][] = [], ys: [number, number, number][] = [];
  for (let b = 0; b < N; b += step) for (let g = 0; g < N; g += step) for (let r = 0; r < N; r += step) {
    const i = (r + g * N + b * N * N) * 3;
    xs.push([r / (N - 1), g / (N - 1), b / (N - 1)]);
    ys.push([norm(c.data[i], 0), norm(c.data[i + 1], 1), norm(c.data[i + 2], 2)]);
  }
  const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const B = [0, 1, 2].map(() => [0, 0, 0, 0]);
  xs.forEach((x, k) => {
    const v = [x[0], x[1], x[2], 1];
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) A[i][j] += v[i] * v[j]; for (let ch = 0; ch < 3; ch++) B[ch][i] += v[i] * ys[k][ch]; }
  });
  const beta = [0, 1, 2].map((ch) => solve4(A, B[ch]));
  const pred = (x: [number, number, number], ch: number) => clamp(beta[ch][0] * x[0] + beta[ch][1] * x[1] + beta[ch][2] * x[2] + beta[ch][3], 0, 1);
  const tabs = [0, 1, 2].map((ch) => {
    const sum = new Array<number>(TN).fill(0), wt = new Array<number>(TN).fill(0);
    xs.forEach((x, k) => {
      const p = pred(x, ch) * (TN - 1), a = Math.floor(p), f = p - a;
      sum[a] += ys[k][ch] * (1 - f); wt[a] += 1 - f;
      if (a + 1 < TN) { sum[a + 1] += ys[k][ch] * f; wt[a + 1] += f; }
    });
    const out = sum.map((s, i) => (wt[i] > 1e-6 ? s / wt[i] : NaN));
    for (let i = 0; i < TN; i++) if (Number.isNaN(out[i])) {   // ช่องว่าง = เติมจากข้าง ๆ
      let lo = i - 1, hi = i + 1;
      while (lo >= 0 && Number.isNaN(out[lo])) lo--;
      while (hi < TN && Number.isNaN(out[hi])) hi++;
      out[i] = lo >= 0 && hi < TN ? out[lo] + ((out[hi] - out[lo]) * (i - lo)) / (hi - lo) : lo >= 0 ? out[lo] : hi < TN ? out[hi] : i / (TN - 1);
    }
    return out.map((v) => r3(clamp(v, 0, 1)));
  });
  const look = (tb: number[], v: number) => { const p = v * (TN - 1), a = Math.min(TN - 2, Math.floor(p)), f = p - a; return tb[a] * (1 - f) + tb[a + 1] * f; };
  let e = 0;
  xs.forEach((x, k) => { for (let ch = 0; ch < 3; ch++) e += Math.abs(look(tabs[ch], pred(x, ch)) - ys[k][ch]); });
  const m = beta.flatMap((row) => row.map(r3));
  return { fit: { m, t: { r: tabs[0], g: tabs[1], b: tabs[2] } }, err: Math.round((e / (xs.length * 3)) * 255 * 10) / 10 };
}

// ─── คลังกลาง (ui_config key LUT_LIBRARY_KEY · อ่าน products.view · แก้ products.edit · audit ที่ /api/ui-config) ───
export const LUT_LIBRARY_KEY = "photo_fx_luts";
export interface LutLibItem { id: string; name: string; name_en?: string; fit: LutFit; err: number; deleted_at?: string }
export function cleanLutLibrary(raw: unknown): LutLibItem[] {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const items = o && Array.isArray(o.items) ? o.items : [];
  return items.flatMap((x): LutLibItem[] => {
    const it = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
    const fit = it ? cleanLutFit(it.fit) : undefined;
    if (!it || !fit || typeof it.id !== "string" || !/^[\w-]{1,40}$/.test(it.id) || typeof it.name !== "string") return [];
    return [{
      id: it.id, name: it.name.slice(0, 60), fit, err: isNum(it.err) ? it.err : 0,
      ...(typeof it.name_en === "string" && it.name_en.trim() ? { name_en: it.name_en.slice(0, 60) } : {}),
      ...(typeof it.deleted_at === "string" ? { deleted_at: it.deleted_at } : {}),
    }];
  }).slice(0, 60);
}
