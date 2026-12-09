/**
 * แปลงรูปเป็นเส้น — ส่วนเตรียมภาพ (ไม่ใช้ AI) + หลายสี + พรีเซ็ต + เตือนคุณภาพ (ของกลาง · Vector Editor เซสชัน 8)
 *   ต่อยอดจาก lib/vector-editor/trace.ts (vtracer ขาวดำ) — vtracer รุ่น wasm มีแต่ตัวแปลงขาวดำ
 *   หลายสี = ลดสีเหลือ N สี (k-means) → แปลงทีละชั้นแบบ "ซ้อนชั้น" (ชั้นล่างรวมพื้นที่ชั้นบนไว้ด้วย → ไม่มีรอยแตกระหว่างสี)
 *
 *   resizeRaw / median3 / dropBackground / quantize   เตรียมภาพ (pure · เทสต์ได้ใน Node)
 *   traceRaster(img, settings, onStep)                  ทั้งกระบวนการ → { layers, svg, stats }
 *   qualityWarnings(img, result, settings)              ข้อความเตือนเป็นภาษาคน
 *   TRACE_PRESETS                                       โลโก้ขาวดำ · โลโก้สี · ลายเส้น · ตัวอักษร · ภาพหลายสี
 * ใช้ที่: app/design/vector/trace/*
 */
import { contoursToPathD, traceImage, type Contour, type RawImage } from "@/lib/vector-editor/trace";

export type TraceMode = "mono" | "color";
export type TraceSettings = {
  mode: TraceMode;
  /** สีเดียว: ความมืดที่นับเป็นหมึก 0–255 */
  threshold: number;
  /** สีเดียว: หมึกสว่างบนพื้นเข้ม */
  invert: boolean;
  /** หลายสี: จำนวนสี 2–12 (รวมพื้นหลัง) */
  colors: number;
  /** ทิ้งจุดเล็กกว่ากี่ px (หลังขยาย/ย่อ) */
  speckle: number;
  /** ความเรียบ 0–100: มาก = โค้งเนียน มุมน้อย */
  smooth: number;
  /** โค้ง (spline) หรือเส้นตรงหักมุม (polygon) */
  curve: "spline" | "polygon";
  /** ลบพื้นหลัง (สีที่ติดขอบรูปมากที่สุด) */
  dropBg: boolean;
  /** ขยายรูปเล็ก ×2 ก่อนแปลง (ไม่ใช้ AI · ช่วยให้ขอบเนียน) */
  upscale: boolean;
  /** ลดจุดรบกวน (median 3×3 · ช่วยรูป JPG) */
  denoise: boolean;
};

export type TracePreset = { key: string; th: string; hint: string; s: TraceSettings };
const base: TraceSettings = { mode: "mono", threshold: 140, invert: false, colors: 4, speckle: 4, smooth: 50, curve: "spline", dropBg: true, upscale: true, denoise: false };
export const TRACE_PRESETS: TracePreset[] = [
  { key: "logo-mono", th: "โลโก้ขาวดำ", hint: "โลโก้/ตราปั๊มสีเดียว · ขอบคม", s: { ...base } },
  { key: "logo-color", th: "โลโก้สี", hint: "โลโก้ 2–6 สี พื้นเรียบ", s: { ...base, mode: "color", colors: 5, speckle: 6 } },
  { key: "lineart", th: "ลายเส้น", hint: "สเก็ตช์/ลายเส้นปากกา · เก็บรายละเอียด", s: { ...base, threshold: 160, speckle: 2, smooth: 35 } },
  { key: "text", th: "ตัวอักษร", hint: "ข้อความ/ตัวพิมพ์ · มุมคม", s: { ...base, smooth: 25, speckle: 3 } },
  { key: "photo", th: "ภาพหลายสี", hint: "ภาพวาด/การ์ตูนหลายสี (ภาพถ่ายจริงได้ผลไม่ดี)", s: { ...base, mode: "color", colors: 10, speckle: 8, smooth: 60, denoise: true, dropBg: false } },
];
export const DEFAULT_PRESET = TRACE_PRESETS[0];

export const TRACE_MAX_SIDE = 2000;
export const TRACE_SMALL_SIDE = 600;

/* ───────── เตรียมภาพ ───────── */

/** ย่อ/ขยายแบบ bilinear (pure) */
export function resizeRaw(img: RawImage, w: number, h: number): RawImage {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (w === img.width && h === img.height) return img;
  const out = new Uint8ClampedArray(w * h * 4);
  const sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const fy = Math.min(img.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(img.height - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(img.width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(img.width - 1, x0 + 1), tx = fx - x0;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        const a = img.data[(y0 * img.width + x0) * 4 + c], b = img.data[(y0 * img.width + x1) * 4 + c];
        const d = img.data[(y1 * img.width + x0) * 4 + c], e = img.data[(y1 * img.width + x1) * 4 + c];
        out[o + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** ลดจุดรบกวน: median 3×3 ต่อช่องสี (pure) */
export function median3(img: RawImage): RawImage {
  const { width: w, height: h, data } = img;
  const out = new Uint8ClampedArray(data.length);
  const v = new Array<number>(9);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx));
        v[k++] = data[(yy * w + xx) * 4 + c];
      }
      v.sort((a, b) => a - b);
      out[o + c] = v[4];
    }
    out[o + 3] = data[o + 3];
  }
  return { data: out, width: w, height: h };
}

/** ผสมพิกเซลโปร่งใสกับพื้นขาว (ให้ทุกขั้นถัดไปเห็นสีเดียวกับที่ตาเห็น) */
export function flattenAlpha(img: RawImage): RawImage {
  const out = new Uint8ClampedArray(img.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = img.data[i + 3] / 255;
    out[i] = img.data[i] * a + 255 * (1 - a); out[i + 1] = img.data[i + 1] * a + 255 * (1 - a); out[i + 2] = img.data[i + 2] * a + 255 * (1 - a); out[i + 3] = 255;
  }
  return { data: out, width: img.width, height: img.height };
}

/** ภาพโปร่งใสไหม (มีพิกเซลโปร่งเกิน 1%) */
export function hasTransparency(img: RawImage): boolean {
  let n = 0;
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 250) n++;
  return n > img.width * img.height * 0.01;
}

export type Palette = { colors: [number, number, number][]; index: Uint8Array; counts: number[] };

/** ลดสีเหลือ k สี ด้วย k-means (สุ่มแบบกำหนดผล · เริ่มจาก k-means++ แบบไล่ไกลสุด) — pure */
export function quantize(img: RawImage, k: number, iters = 8): Palette {
  const n = img.width * img.height;
  k = Math.max(2, Math.min(16, Math.round(k)));
  // ตัวอย่างพิกเซลไม่เกิน ~40k จุด (เร็ว)
  const step = Math.max(1, Math.floor(n / 40000));
  const sample: number[] = [];
  for (let p = 0; p < n; p += step) sample.push(p);
  const px = (p: number): [number, number, number] => [img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]];
  const d2 = (a: readonly number[], b: readonly number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const cent: [number, number, number][] = [px(sample[0])];
  const best = sample.map((p) => d2(px(p), cent[0]));
  while (cent.length < k) {
    let bi = 0;
    for (let i = 1; i < best.length; i++) if (best[i] > best[bi]) bi = i;
    if (best[bi] === 0) break; // สีจริงน้อยกว่า k
    const c = px(sample[bi]);
    cent.push(c);
    sample.forEach((p, i) => { const d = d2(px(p), c); if (d < best[i]) best[i] = d; });
  }
  for (let it = 0; it < iters; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    for (const p of sample) {
      const c = px(p);
      let bi = 0, bd = Infinity;
      for (let j = 0; j < cent.length; j++) { const d = d2(c, cent[j]); if (d < bd) { bd = d; bi = j; } }
      const s = sum[bi]; s[0] += c[0]; s[1] += c[1]; s[2] += c[2]; s[3]++;
    }
    cent.forEach((c, j) => { const s = sum[j]; if (s[3]) { c[0] = s[0] / s[3]; c[1] = s[1] / s[3]; c[2] = s[2] / s[3]; } });
  }
  const index = new Uint8Array(n);
  const counts = cent.map(() => 0);
  for (let p = 0; p < n; p++) {
    const c = px(p);
    let bi = 0, bd = Infinity;
    for (let j = 0; j < cent.length; j++) { const d = d2(c, cent[j]); if (d < bd) { bd = d; bi = j; } }
    index[p] = bi; counts[bi]++;
  }
  return { colors: cent.map((c) => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])] as [number, number, number]), index, counts };
}

/** สีพื้นหลัง = สีที่ติดขอบรูปมากที่สุด (ดัชนีใน palette) */
export function backgroundIndex(pal: Palette, w: number, h: number): number {
  const c = pal.colors.map(() => 0);
  for (let x = 0; x < w; x++) { c[pal.index[x]]++; c[pal.index[(h - 1) * w + x]]++; }
  for (let y = 0; y < h; y++) { c[pal.index[y * w]]++; c[pal.index[y * w + w - 1]]++; }
  let bi = 0;
  c.forEach((v, i) => { if (v > c[bi]) bi = i; });
  return bi;
}

export const hex = (c: readonly number[]) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/* ───────── แปลง ───────── */

export type TraceLayer = { color: string; d: string; paths: number; nodes: number; area: number };
export type TraceResult = {
  layers: TraceLayer[]; width: number; height: number; svg: string;
  stats: { paths: number; nodes: number; colors: number; ms: number; scale: number };
};

const countNodes = (cs: Contour[]) => cs.reduce((n, c) => n + c.segs.length, 0);
function maskOf(w: number, h: number, on: (p: number) => boolean): RawImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) { const v = on(p) ? 0 : 255; data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = v; data[p * 4 + 3] = 255; }
  return { data, width: w, height: h };
}
function traceOpts(s: TraceSettings) {
  const t = Math.max(0, Math.min(100, s.smooth)) / 100;
  return { mode: s.curve, cornerDeg: 30 + t * 80, lengthThreshold: 2.5 + t * 6, spliceDeg: 30 + t * 40, filterSpeckle: Math.max(0, Math.round(s.speckle)) };
}

/** เตรียมภาพตามตั้งค่า → ภาพที่จะแปลง + มาตราส่วน (ภาพที่แปลง ÷ ภาพต้นฉบับ) */
export function prepareRaster(img: RawImage, s: TraceSettings): { img: RawImage; scale: number } {
  let out = flattenAlpha(img);
  const long = Math.max(img.width, img.height);
  let scale = 1;
  if (long > TRACE_MAX_SIDE) scale = TRACE_MAX_SIDE / long;
  else if (s.upscale && long < TRACE_SMALL_SIDE * 1.5) scale = Math.min(2, TRACE_MAX_SIDE / long);
  if (scale !== 1) out = resizeRaw(out, img.width * scale, img.height * scale);
  if (s.denoise) out = median3(out);
  return { img: out, scale };
}

/**
 * รูป → เส้นทั้งชุด (หน่วยในผลลัพธ์ = พิกเซลของรูปต้นฉบับ)
 *   สีเดียว: 1 ชั้นสีดำ (หรือขาวถ้า invert) · หลายสี: ชั้นละสี เรียงจากพื้นที่มาก→น้อย ซ้อนแบบไม่มีรอยแตก
 */
export async function traceRaster(src: RawImage, s: TraceSettings, onStep?: (msg: string, pct: number) => void): Promise<TraceResult> {
  const t0 = Date.now();
  onStep?.("เตรียมภาพ", 5);
  const { img, scale } = prepareRaster(src, s);
  const { width: w, height: h } = img;
  const inv = 1 / scale;
  const layers: TraceLayer[] = [];
  const opts = traceOpts(s);
  const toLayer = (color: string, cs: Contour[], area: number): TraceLayer => {
    const scaled = cs.map((c) => ({ start: { x: c.start.x * inv, y: c.start.y * inv }, segs: c.segs.map((g) => scaleSeg(g, inv)) }));
    return { color, d: contoursToPathD(scaled), paths: cs.length, nodes: countNodes(cs), area };
  };

  if (s.mode === "mono") {
    onStep?.("แปลงเป็นเส้น", 30);
    const lum = (p: number) => 0.299 * img.data[p * 4] + 0.587 * img.data[p * 4 + 1] + 0.114 * img.data[p * 4 + 2];
    const mask = maskOf(w, h, (p) => (s.invert ? lum(p) > 255 - s.threshold : lum(p) < s.threshold));
    const r = await traceImage(mask, opts);
    let area = 0; for (let p = 0; p < w * h; p++) if (mask.data[p * 4] === 0) area++;
    if (r.contours.length) layers.push(toLayer(s.invert ? "#ffffff" : "#000000", r.contours, area));
    if (!s.dropBg && s.invert) layers.unshift({ color: "#000000", d: `M0 0H${src.width}V${src.height}H0Z`, paths: 1, nodes: 4, area: w * h });
  } else {
    onStep?.("ลดสี", 15);
    const pal = quantize(img, s.colors);
    const bg = backgroundIndex(pal, w, h);
    // เรียงชั้นจากพื้นที่มาก → น้อย (พื้นหลังอยู่ล่างสุดเสมอ)
    const order = pal.colors.map((_, i) => i).filter((i) => pal.counts[i] > 0).sort((a, b) => (a === bg ? -1 : b === bg ? 1 : pal.counts[b] - pal.counts[a]));
    const rank = new Map(order.map((ci, r) => [ci, r]));
    const start = s.dropBg ? 1 : 0;
    for (let r = start; r < order.length; r++) {
      onStep?.(`แปลงสีที่ ${r + 1 - start}/${order.length - start}`, 20 + Math.round((75 * (r - start)) / Math.max(1, order.length - start)));
      const ci = order[r];
      // ซ้อนชั้น: ชั้นนี้ = พิกเซลสีนี้ + ทุกสีที่อยู่ชั้นบน (ชั้นพื้นหลังเต็มภาพ)
      const mask = r === 0 ? maskOf(w, h, () => true) : maskOf(w, h, (p) => (rank.get(pal.index[p]) ?? 0) >= r);
      const res = r === 0 ? { contours: [{ start: { x: 0, y: 0 }, segs: [{ t: "L", x: w, y: 0 }, { t: "L", x: w, y: h }, { t: "L", x: 0, y: h }, { t: "L", x: 0, y: 0 }] }] as Contour[] } : await traceImage(mask, opts);
      if (res.contours.length) layers.push(toLayer(hex(pal.colors[ci]), res.contours, pal.counts[ci]));
    }
  }
  onStep?.("เสร็จ", 100);
  const result: TraceResult = {
    layers, width: src.width, height: src.height, svg: "",
    stats: { paths: layers.reduce((n, l) => n + l.paths, 0), nodes: layers.reduce((n, l) => n + l.nodes, 0), colors: layers.length, ms: Date.now() - t0, scale },
  };
  result.svg = buildTraceSvg(result);
  return result;
}

function scaleSeg(g: Contour["segs"][number], k: number): Contour["segs"][number] {
  if (g.t === "L") return { t: "L", x: g.x * k, y: g.y * k };
  if (g.t === "Q") return { t: "Q", x1: g.x1 * k, y1: g.y1 * k, x: g.x * k, y: g.y * k };
  return { t: "C", x1: g.x1 * k, y1: g.y1 * k, x2: g.x2 * k, y2: g.y2 * k, x: g.x * k, y: g.y * k };
}

const esc = (s: string) => s.replace(/[<&>"]/g, (c) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" })[c] as string);

/**
 * SVG ที่ส่งเข้าตัวแก้ไข/ดาวน์โหลด · ref = ใส่รูปต้นฉบับเป็นชั้นอ้างอิงล่างสุด (จาง · ซ่อนตอนพิมพ์ได้ในตัวแก้ไข)
 *   ขนาดจริงคิดที่ 300 DPI (1 px = 25.4/300 มม.) — ผู้ใช้ปรับขนาดจริงต่อในตัวแก้ไข
 */
export function buildTraceSvg(r: Pick<TraceResult, "layers" | "width" | "height">, opts: { title?: string; refDataUrl?: string | null } = {}): string {
  const mm = (px: number) => Math.round(((px * 25.4) / 300) * 100) / 100;
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${mm(r.width)}mm" height="${mm(r.height)}mm" viewBox="0 0 ${r.width} ${r.height}">`,
    opts.title ? `  <title>${esc(opts.title)}</title>` : null,
    opts.refDataUrl ? `  <g id="ref-image" data-name="รูปอ้างอิง (ต้นฉบับ)" opacity="0.35"><image x="0" y="0" width="${r.width}" height="${r.height}" xlink:href="${opts.refDataUrl}"/></g>` : null,
    `  <g id="traced" data-name="เส้นที่แปลง">`,
    ...r.layers.map((l, i) => `    <path id="trace-${i + 1}" fill="${l.color}" fill-rule="nonzero" d="${l.d}"/>`),
    `  </g>`,
    `</svg>`,
  ];
  return lines.filter((x) => x !== null).join("\n") + "\n";
}

/* ───────── เตือนคุณภาพ ───────── */

export type TraceWarning = { level: "info" | "warn"; text: string };
export function qualityWarnings(src: RawImage, r: TraceResult | null, s: TraceSettings): TraceWarning[] {
  const out: TraceWarning[] = [];
  const long = Math.max(src.width, src.height);
  if (long < 300) out.push({ level: "warn", text: `รูปเล็กมาก (${src.width}×${src.height} px) — เส้นจะหยาบ ถ้ามีรูปใหญ่กว่านี้ให้ใช้รูปนั้น` });
  else if (long < TRACE_SMALL_SIDE) out.push({ level: "info", text: `รูปค่อนข้างเล็ก (${src.width}×${src.height} px)${s.upscale ? " — ระบบขยาย ×2 ให้ก่อนแปลงแล้ว" : " — ลองเปิด \"ขยายรูปเล็ก\""}` });
  if (long > TRACE_MAX_SIDE) out.push({ level: "info", text: `รูปใหญ่ — ย่อเหลือด้านยาว ${TRACE_MAX_SIDE} px ก่อนแปลง (เร็วขึ้น เส้นยังคม)` });
  if (!r) return out;
  if (r.stats.paths === 0) out.push({ level: "warn", text: "ไม่ได้เส้นเลย — ลองเลื่อนค่า \"ความเข้มของหมึก\" หรือสลับ \"หมึกสว่างบนพื้นเข้ม\"" });
  if (r.stats.nodes > 20000) out.push({ level: "warn", text: `จุดเยอะมาก (${r.stats.nodes.toLocaleString()} จุด) — ไฟล์หนัก แก้ยาก · ลองเพิ่ม "ทิ้งจุดเล็ก" หรือ "ความเรียบ"${s.mode === "color" ? " หรือลดจำนวนสี" : ""}` });
  else if (r.stats.paths > 1500) out.push({ level: "warn", text: `ชิ้นเล็ก ๆ เยอะ (${r.stats.paths.toLocaleString()} ชิ้น) — อาจเป็นจุดรบกวนจากรูป JPG · ลองเปิด "ลดจุดรบกวน"` });
  if (s.mode === "color" && r.layers.some((l) => l.area < src.width * src.height * 0.002 * r.stats.scale ** 2)) out.push({ level: "info", text: "มีสีที่ใช้น้อยมาก — อาจเป็นสีขอบที่เกิดจากการเบลอ ลองลดจำนวนสีลง 1-2 สี" });
  return out;
}
