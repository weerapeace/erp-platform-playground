/**
 * 🎨 แต่งรูปแบบไม่ทำลายต้นฉบับ (ของกลาง · เจ้าของเลือก widget แผงแต่งรูป รอบ 4 แบบ B · 2026-12-14)
 *   เก็บเป็น "ค่าตั้ง" บนชิ้นงาน (PhotoLook) ไม่แก้ไฟล์รูป → ย้อน/รีเซ็ต/ดูต้นฉบับได้เสมอ
 *   วาดด้วยสูตรเดียวทั้งบนจอ · หน้าพิมพ์ · แปลงเป็น PNG (CSS filter + SVG filter ในตัว ไม่มีลิงก์ภายนอก)
 *
 * เอฟเฟกต์ (แบบ Photoshop): สี/ความสด (Hue/Sat) · สว่าง/คอนทราสต์ · เส้นโค้ง (Curves 3 จุด) · อุณหภูมิสี (อุ่น/เย็น + เขียว/ม่วง)
 *   · ความคม (Unsharp) · ทับสี · ทับไล่สี · ขอบมืด (Vignette) · เกรนฟิล์ม (Noise)
 *   · เส้นขอบ (Stroke) · เงาตกกระทบ · เรืองแสงรอบนอก · เบลอ · โหมดผสม · กลับบน-ล่าง  (ความทึบ/กลับซ้าย-ขวา อยู่ที่ชิ้นงานเอง)
 *   รอบ 2 (2026-12-14): เพิ่ม temp/tint/sharp/grain/vignette — ค่าเก่าไม่มีช่องพวกนี้ = หน้าตาเดิมทุกอย่าง
 * ชุดสำเร็จรูป (PRESETS) + ความแรง 0-100% · ค่าที่ผู้ใช้ปรับเอง (adj) บวกทับชุด
 * หน่วยระยะ = มม. ของชิ้นงาน → ตอนวาดแปลงเป็น px ด้วย pxPerMm ของที่วาด (จอ = ซูม · พิมพ์ = 96/25.4 · PNG = ความคม)
 * ตัวแผง = components/photo-fx-panel · คู่มือ docs/photo-fx.md · เทสต์ lib/__tests__/photo-fx.test.ts
 */

import { cleanFxLut, lutFitOf, lutPrims, type FxLut } from "@/lib/photo-lut";
export type { FxLut } from "@/lib/photo-lut";

export const BLEND_MODES = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "hue", "saturation", "color", "luminosity"] as const;
export type BlendMode = (typeof BLEND_MODES)[number];
export const BLEND_LABEL: Record<BlendMode, [string, string]> = {
  normal: ["ปกติ", "Normal"], multiply: ["คูณ (เข้มขึ้น)", "Multiply"], screen: ["สว่างขึ้น", "Screen"], overlay: ["ซ้อนทับ", "Overlay"],
  darken: ["เลือกที่เข้ม", "Darken"], lighten: ["เลือกที่สว่าง", "Lighten"], "color-dodge": ["เร่งสว่าง", "Color dodge"], "color-burn": ["เร่งเข้ม", "Color burn"],
  "hard-light": ["แสงแข็ง", "Hard light"], "soft-light": ["แสงนุ่ม", "Soft light"], difference: ["ต่างสี", "Difference"],
  hue: ["เฉดสี", "Hue"], saturation: ["ความสด", "Saturation"], color: ["สี", "Color"], luminosity: ["ความสว่าง", "Luminosity"],
};

export interface FxOverlay { color: string; amount: number; blend: BlendMode }
export interface FxGradient { from: string; to: string; angle: number; amount: number; blend: BlendMode }
/** pos: ไม่มี/out = ด้านนอก (แบบเดิม) · in = ด้านใน · center = กึ่งกลาง · fill = ไล่สี (color → to ตามมุม) · opacity 0-100 (ไม่มี = 100) */
export interface FxStroke { color: string; size: number; pos?: "out" | "in" | "center"; fill?: { to: string; angle: number }; opacity?: number }
export interface FxShadow { color: string; x: number; y: number; blur: number; amount: number }
export interface FxGlow { color: string; size: number; amount: number }
/** จุดบนเส้นโค้ง [เข้า, ออก] 0-255 เรียงตามเข้า */
export type CurvePt = [number, number];
export type CurveChannel = "rgb" | "r" | "g" | "b";
/** เส้นโค้ง: pts มี = ใช้จุด (รอบ 3 · แยกช่องสีได้) · ไม่มี = lo/mid/hi แบบเดิม */
export interface FxCurve { lo: number; mid: number; hi: number; pts?: Partial<Record<CurveChannel, CurvePt[]>> }
/** ระดับแสง (Levels) 0-255 · gamma 0.1-9.99 (1 = กลาง) */
export interface FxLevels { inBlack: number; inWhite: number; gamma: number; outBlack: number; outWhite: number }
/** ความคม: amount 0-100 · radius มม. (เล็ก = เส้นคมละเอียด · ใหญ่ = ชัดทั้งภาพ) */
export interface FxSharp { amount: number; radius: number }
/** เกรนฟิล์ม: amount 0-100 · size 0.5-3 (ขนาดเม็ด) · color = เม็ดมีสี (ไม่ใส่ = ขาวดำ) */
export interface FxGrain { amount: number; size: number; color?: boolean }
/** ขอบมืด: amount 0-100 · size 0-100 (ใหญ่ = วงกว้าง ขอบมืดน้อยลง) · soft 0-100 · color (ขาว = ขอบสว่าง) */
export interface FxVignette { amount: number; size: number; soft: number; color: string }
/** ค่าเอฟเฟกต์ (ไม่มี = ไม่ใช้ · null ใน adj = ปิดของที่ชุดสำเร็จรูปใส่มา) */
export interface FxFields {
  hue?: number; sat?: number; light?: number; bright?: number; contrast?: number;
  /** อุณหภูมิสี -100 (เย็น) … 100 (อุ่น) · tint -100 (เขียว) … 100 (ม่วง) */
  temp?: number; tint?: number;
  /** โทนสีแบบหนัง (LUT · รอบ 6) — ทำก่อนทุกอย่างในส่วน SVG */
  lut?: FxLut | null;
  curve?: FxCurve | null; levels?: FxLevels | null; sharp?: FxSharp | null; grain?: FxGrain | null; vignette?: FxVignette | null; overlay?: FxOverlay | null; gradient?: FxGradient | null; stroke?: FxStroke | null;
  shadow?: FxShadow | null; glow?: FxGlow | null;
  /** มม. */
  blur?: number; blend?: BlendMode; flipY?: boolean;
}
export type FxObjKey = "lut" | "curve" | "levels" | "sharp" | "grain" | "vignette" | "overlay" | "gradient" | "stroke" | "shadow" | "glow";
export type FxNumKey = "hue" | "sat" | "light" | "bright" | "contrast" | "temp" | "tint" | "blur";

/** ค่าที่เก็บบนชิ้นงาน */
export interface PhotoLook {
  preset?: PresetKey;
  /** ความแรงชุดสำเร็จรูป 0-100 (ไม่มี = 100) */
  amt?: number;
  adj?: FxFields;
  /** ยางลบ: orig = รูปต้นฉบับ (คืนได้) · mask = รูปหน้ากาก (ขาว = เก็บ · ใส = ลบ) ไว้แก้ต่อ */
  erase?: { orig: string; mask: string };
  /** รอบ 3: ชิ้นปรับที่ซ้อนเพิ่มบนชั้นหลัก · [0] = ล่างสุด (ทำงานก่อน) · ตัวท้าย = บนสุด */
  pieces?: FxPiece[];
}

// ─── ชิ้นปรับซ้อน (รอบ 3 · เจ้าของเลือกแบบ A: รายการชั้นแต่งด้านบน) ───
export const PIECE_KINDS = ["hueSat", "bc", "curve", "levels", "lut", "temp", "sharp", "grain", "vignette", "blur", "overlay", "gradient", "stroke", "shadow", "glow"] as const;
export type FxPieceKind = (typeof PIECE_KINDS)[number];
/** ช่องของค่าแต่ละชนิดชิ้น */
export const PIECE_FIELDS: Record<FxPieceKind, (keyof FxFields)[]> = {
  hueSat: ["hue", "sat", "light"], bc: ["bright", "contrast"], curve: ["curve"], levels: ["levels"], lut: ["lut"], temp: ["temp", "tint"],
  sharp: ["sharp"], grain: ["grain"], vignette: ["vignette"], blur: ["blur"], overlay: ["overlay"], gradient: ["gradient"],
  stroke: ["stroke"], shadow: ["shadow"], glow: ["glow"],
};
/** มาสก์ของชิ้น (session C เป็นคนทำตัวแก้) — src = รูปในคลัง PNG ขนาดเท่ารูป · ทึบ = โดน · ใส = ไม่โดน */
export interface FxMask { src: string; invert?: true; off?: true }
export interface FxPiece {
  id: string;
  kind: FxPieceKind;
  /** เฉพาะช่องของ kind นั้น */
  fx: FxFields;
  hidden?: true;
  /** 0-100 (ไม่มี = 100) */
  opacity?: number;
  /** ชื่อที่ผู้ใช้ตั้ง (ไม่มี = ชื่อชนิด) */
  name?: string;
  mask?: FxMask;
}
export const newPieceId = () => `p${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** ช่วงค่าที่แผงใช้ (และตัวทำความสะอาด) */
export const FX_RANGE = {
  hue: [-180, 180], sat: [-100, 100], light: [-100, 100], bright: [-100, 100], contrast: [-100, 100], temp: [-100, 100], tint: [-100, 100],
  sharpRadius: [0.1, 3], grainSize: [0.5, 3],
  curve: [-100, 100], amount: [0, 100], stroke: [0, 5], offset: [-10, 10], shadowBlur: [0, 10], glow: [0, 10], blur: [0, 5], angle: [0, 360],
} as const;

export const FX_DEFAULTS = {
  curve: { lo: 0, mid: 0, hi: 0 } as FxCurve,
  lut: { key: "b:tealOrange", amt: 80 } as FxLut,
  levels: { inBlack: 0, inWhite: 255, gamma: 1, outBlack: 0, outWhite: 255 } as FxLevels,
  sharp: { amount: 40, radius: 0.5 } as FxSharp,
  grain: { amount: 25, size: 1 } as FxGrain,
  vignette: { amount: 40, size: 50, soft: 50, color: "#000000" } as FxVignette,
  overlay: { color: "#f472b6", amount: 40, blend: "color" } as FxOverlay,
  gradient: { from: "#fde68a", to: "#f472b6", angle: 135, amount: 60, blend: "color" } as FxGradient,
  stroke: { color: "#ffffff", size: 1 } as FxStroke,
  shadow: { color: "#000000", x: 0.6, y: 0.8, blur: 1.5, amount: 40 } as FxShadow,
  glow: { color: "#fde047", size: 2, amount: 70 } as FxGlow,
};

// ─── ชุดสำเร็จรูป ───
export const PRESET_KEYS = [
  "sticker", "soft", "gold", "vintage", "pastel", "bw", "neon", "silver",
  // รอบ 6 (เจ้าของเลือก 2026-12-14 ข้อ 4) — ชุดที่ใช้เอฟเฟกต์ใหม่ (เกรน · ขอบมืด · เส้นโค้ง · ระดับแสง · LUT · เส้นขอบไล่สี)
  "cleanWhite", "crisp", "floatShadow", "filmGrain", "fadedFilm", "cinema", "pop", "morning", "bwSoft", "bwFilm", "sticker2", "goldLine",
] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];
/** หมวดชุดสำเร็จรูป (แท็บในโหมดง่าย) · all = ทุกชุด */
export const PRESET_CATS = [
  { key: "all", th: "ทั้งหมด", en: "All" },
  { key: "product", th: "สินค้า", en: "Product" },
  { key: "film", th: "ฟิล์ม", en: "Film" },
  { key: "vivid", th: "สดใส", en: "Vivid" },
  { key: "bw", th: "ขาวดำ", en: "B&W" },
  { key: "card", th: "การ์ด/สติกเกอร์", en: "Card/Sticker" },
] as const;
export type PresetCat = (typeof PRESET_CATS)[number]["key"];
const CON_PTS: CurvePt[] = [[0, 0], [64, 44], [192, 212], [255, 255]];
export const PRESETS: Record<PresetKey, { th: string; en: string; cat: Exclude<PresetCat, "all">; fx: FxFields }> = {
  sticker: { cat: "card", th: "สติกเกอร์ขอบขาว", en: "White sticker", fx: { stroke: { color: "#ffffff", size: 1.2 }, shadow: { color: "#000000", x: 0.3, y: 0.5, blur: 1, amount: 35 } } },
  soft: { cat: "product", th: "เงานุ่ม", en: "Soft shadow", fx: { shadow: { color: "#000000", x: 0.6, y: 1, blur: 2.2, amount: 40 } } },
  gold: { cat: "card", th: "ทองอุ่น", en: "Warm gold", fx: { contrast: 10, gradient: { from: "#fbe7a1", to: "#b8862b", angle: 135, amount: 90, blend: "color" }, shadow: { color: "#5b3a00", x: 0.3, y: 0.5, blur: 0.8, amount: 30 } } },
  vintage: { cat: "film", th: "วินเทจ", en: "Vintage", fx: { sat: -35, hue: 12, contrast: -10, curve: { lo: 30, mid: 5, hi: -15 }, overlay: { color: "#c8a165", amount: 20, blend: "multiply" } } },
  pastel: { cat: "vivid", th: "ชมพูพาสเทล", en: "Pastel pink", fx: { bright: 10, sat: -20, overlay: { color: "#f9a8d4", amount: 45, blend: "soft-light" } } },
  bw: { cat: "bw", th: "ขาวดำ", en: "Black & white", fx: { sat: -100, contrast: 15 } },
  neon: { cat: "vivid", th: "นีออน", en: "Neon", fx: { sat: 40, bright: 10, glow: { color: "#ff4fd8", size: 2, amount: 85 } } },
  silver: { cat: "card", th: "เงินเงา", en: "Shiny silver", fx: { sat: -100, contrast: 15, gradient: { from: "#f8fafc", to: "#94a3b8", angle: 160, amount: 70, blend: "color" }, shadow: { color: "#334155", x: 0.3, y: 0.5, blur: 0.8, amount: 30 } } },
  cleanWhite: { cat: "product", th: "สินค้าขาวสะอาด", en: "Clean white", fx: { bright: 6, contrast: 6, levels: { inBlack: 6, inWhite: 240, gamma: 1.05, outBlack: 0, outWhite: 255 }, sharp: { amount: 30, radius: 0.4 } } },
  crisp: { cat: "product", th: "คมชัดขายของ", en: "Crisp product", fx: { sat: 8, contrast: 10, sharp: { amount: 55, radius: 0.6 } } },
  floatShadow: { cat: "product", th: "ลอยมีเงา", en: "Floating shadow", fx: { shadow: { color: "#000000", x: 0, y: 1.6, blur: 3, amount: 35 } } },
  filmGrain: { cat: "film", th: "ฟิล์มเกรน", en: "Film grain", fx: { lut: { key: "b:warmFilm", amt: 80 }, grain: { amount: 30, size: 1.2 }, vignette: { amount: 25, size: 60, soft: 60, color: "#000000" } } },
  fadedFilm: { cat: "film", th: "ฟิล์มซีด", en: "Faded film", fx: { lut: { key: "b:faded", amt: 90 }, grain: { amount: 15, size: 1 } } },
  cinema: { cat: "film", th: "หนังส้ม-ฟ้า", en: "Cinematic", fx: { lut: { key: "b:tealOrange", amt: 100 }, vignette: { amount: 35, size: 50, soft: 50, color: "#000000" } } },
  pop: { cat: "vivid", th: "สดใสป๊อป", en: "Pop", fx: { sat: 35, contrast: 8, curve: { lo: 0, mid: 0, hi: 0, pts: { rgb: CON_PTS } } } },
  morning: { cat: "vivid", th: "แดดเช้า", en: "Morning sun", fx: { lut: { key: "b:golden", amt: 70 }, bright: 5 } },
  bwSoft: { cat: "bw", th: "ขาวดำนุ่ม", en: "Soft B&W", fx: { sat: -100, curve: { lo: 0, mid: 0, hi: 0, pts: { rgb: [[0, 30], [128, 132], [255, 238]] } }, grain: { amount: 10, size: 1 } } },
  bwFilm: { cat: "bw", th: "ขาวดำฟิล์ม", en: "B&W film", fx: { lut: { key: "b:bwStrong", amt: 100 }, grain: { amount: 35, size: 1.4 }, vignette: { amount: 30, size: 55, soft: 55, color: "#000000" } } },
  sticker2: { cat: "card", th: "สติกเกอร์ 2 ชั้น", en: "Double sticker", fx: { stroke: { color: "#ffffff", size: 1.2 }, glow: { color: "#ec4899", size: 0.6, amount: 100 }, shadow: { color: "#000000", x: 0.3, y: 0.5, blur: 1, amount: 30 } } },
  goldLine: { cat: "card", th: "เส้นขอบทอง", en: "Gold outline", fx: { stroke: { color: "#fbe7a1", size: 0.8, fill: { to: "#b8862b", angle: 135 } }, shadow: { color: "#5b3a00", x: 0.2, y: 0.4, blur: 0.6, amount: 25 } } },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r2 = (n: number) => Math.round(n * 100) / 100;
const HEX = /^#[0-9a-f]{6}$/i;
const NUM_KEYS: FxNumKey[] = ["hue", "sat", "light", "bright", "contrast", "temp", "tint", "blur"];
const OBJ_KEYS: FxObjKey[] = ["lut", "curve", "levels", "sharp", "grain", "vignette", "overlay", "gradient", "stroke", "shadow", "glow"];
const numRange = (k: FxNumKey): readonly [number, number] => (k === "blur" ? FX_RANGE.blur : FX_RANGE[k]);

/** ชุดสำเร็จรูปที่ความแรง t (0-1) — ตัวเลขเลื่อนเข้าหาค่ากลาง · สีคงเดิม */
export function scaleFx(f: FxFields, t: number): FxFields {
  const k = clamp(t, 0, 1.5);
  if (k <= 0) return {};
  const out: FxFields = {};
  for (const n of NUM_KEYS) if (typeof f[n] === "number") out[n] = r2(f[n]! * k);
  if (f.curve) {
    out.curve = { lo: r2(f.curve.lo * k), mid: r2(f.curve.mid * k), hi: r2(f.curve.hi * k) };
    if (f.curve.pts) {
      const pts: Partial<Record<CurveChannel, CurvePt[]>> = {};
      for (const [ch, arr] of Object.entries(f.curve.pts) as [CurveChannel, CurvePt[]][]) pts[ch] = arr.map(([x, y]) => [x, Math.round(x + (y - x) * k)] as CurvePt);
      out.curve.pts = pts;
    }
  }
  if (f.lut) out.lut = { ...f.lut, amt: Math.round(clamp(f.lut.amt * k, 0, 100)) };
  if (f.levels) {
    const l = f.levels;
    out.levels = { inBlack: Math.round(l.inBlack * k), inWhite: Math.round(255 - (255 - l.inWhite) * k), gamma: r2(1 + (l.gamma - 1) * k), outBlack: Math.round(l.outBlack * k), outWhite: Math.round(255 - (255 - l.outWhite) * k) };
  }
  if (f.sharp) out.sharp = { ...f.sharp, amount: r2(clamp(f.sharp.amount * k, 0, 100)) };
  if (f.grain) out.grain = { ...f.grain, amount: r2(clamp(f.grain.amount * k, 0, 100)) };
  if (f.vignette) out.vignette = { ...f.vignette, amount: r2(clamp(f.vignette.amount * k, 0, 100)) };
  if (f.overlay) out.overlay = { ...f.overlay, amount: r2(clamp(f.overlay.amount * k, 0, 100)) };
  if (f.gradient) out.gradient = { ...f.gradient, amount: r2(clamp(f.gradient.amount * k, 0, 100)) };
  if (f.stroke) out.stroke = { ...f.stroke, size: r2(f.stroke.size * k) };
  if (f.shadow) out.shadow = { ...f.shadow, amount: r2(clamp(f.shadow.amount * k, 0, 100)) };
  if (f.glow) out.glow = { ...f.glow, amount: r2(clamp(f.glow.amount * k, 0, 100)) };
  if (f.blend) out.blend = f.blend;
  if (f.flipY) out.flipY = true;
  return out;
}

/** รวมชุด + ค่าที่ปรับเอง: ตัวเลขบวกกัน · เอฟเฟกต์ที่เป็นก้อน = ของที่ปรับเองชนะ (null = ปิด) */
export function combineFx(a: FxFields, b: FxFields | undefined): FxFields {
  if (!b) return { ...a };
  const out: FxFields = {};
  for (const n of NUM_KEYS) {
    const v = (a[n] ?? 0) + (b[n] ?? 0);
    const [lo, hi] = numRange(n);
    if (v) out[n] = r2(clamp(v, lo, hi));
  }
  for (const k of OBJ_KEYS) {
    const v = k in b ? b[k] : a[k];
    if (v) (out as Record<string, unknown>)[k] = v;
  }
  const blend = b.blend ?? a.blend;
  if (blend && blend !== "normal") out.blend = blend;
  const flipY = b.flipY ?? a.flipY;
  if (flipY) out.flipY = true;
  return out;
}

/** ค่าสุดท้ายที่ใช้วาด */
export function resolveLook(look: PhotoLook | null | undefined): FxFields {
  if (!look) return {};
  const base = look.preset && PRESETS[look.preset] ? scaleFx(PRESETS[look.preset].fx, (look.amt ?? 100) / 100) : {};
  return combineFx(base, look.adj);
}

/** มีเอฟเฟกต์ที่เห็นผลไหม */
export function hasFx(f: FxFields): boolean {
  if (NUM_KEYS.some((n) => !!f[n])) return true;
  if (f.lut && f.lut.amt > 0 && lutFitOf(f.lut)) return true;
  if (curveOn(f.curve)) return true;
  if (levelsOn(f.levels)) return true;
  if (f.sharp && f.sharp.amount > 0) return true;
  if (f.grain && f.grain.amount > 0) return true;
  if (f.vignette && f.vignette.amount > 0) return true;
  if (f.overlay && f.overlay.amount > 0) return true;
  if (f.gradient && f.gradient.amount > 0) return true;
  if (f.stroke && f.stroke.size > 0) return true;
  if (f.shadow && f.shadow.amount > 0) return true;
  if (f.glow && f.glow.amount > 0 && f.glow.size > 0) return true;
  return !!(f.blend && f.blend !== "normal") || !!f.flipY;
}
export function isEmptyLook(look: PhotoLook | null | undefined): boolean {
  return !look || (!hasFx(resolveLook(look)) && !look.erase && !look.pieces?.length);
}

// ─── เส้นโค้งแบบจุด + ระดับแสง ───
const isIdentityPts = (p: CurvePt[] | undefined) => !p || p.length < 2 || (p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 255 && p[1][1] === 255);
function curveOn(c: FxCurve | null | undefined): boolean {
  if (!c) return false;
  if (c.pts) return (["rgb", "r", "g", "b"] as CurveChannel[]).some((k) => !isIdentityPts(c.pts![k]));
  return !!(c.lo || c.mid || c.hi);
}
function levelsOn(l: FxLevels | null | undefined): boolean {
  return !!l && (l.inBlack !== 0 || l.inWhite !== 255 || l.gamma !== 1 || l.outBlack !== 0 || l.outWhite !== 255);
}
/** ค่าที่ x บนเส้นโค้งผ่านจุด (โมโนโทนคิวบิก — ไม่พุ่งเกินจุด) · คืน 0-255 */
export function curveAt(pts: CurvePt[], x: number): number {
  const p = pts;
  if (!p.length) return x;
  if (x <= p[0][0]) return p[0][1];
  if (x >= p[p.length - 1][0]) return p[p.length - 1][1];
  const n = p.length;
  const d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let i = 0;
  while (x > p[i + 1][0]) i++;
  const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h;
  const t2 = t * t, t3 = t2 * t;
  const y = (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  return clamp(y, 0, 255);
}
/** ค่าเดิม lo/mid/hi → จุด (แปลงตอนเปิดแก้ในตัวแก้จุด) */
export function legacyCurvePts(c: FxCurve | null | undefined): CurvePt[] {
  if (!c || c.pts) return c?.pts?.rgb ?? [[0, 0], [255, 255]];
  return curveTable(c).split(" ").map((v, i) => [Math.round(i * 255 / 4), Math.round(Number(v) * 255)] as CurvePt);
}
const TABLE_N = 32;
function ptsTable(c: FxCurve, ch: "r" | "g" | "b"): string {
  const rgb = c.pts?.rgb, one = c.pts?.[ch];
  const out: string[] = [];
  for (let i = 0; i <= TABLE_N; i++) {
    let v = (i / TABLE_N) * 255;
    if (one && !isIdentityPts(one)) v = curveAt(one, v);
    if (rgb && !isIdentityPts(rgb)) v = curveAt(rgb, v);
    out.push(String(Math.round((v / 255) * 1000) / 1000));
  }
  return out.join(" ");
}
function levelsTable(l: FxLevels): string {
  const out: string[] = [];
  const span = Math.max(1, l.inWhite - l.inBlack), g = clamp(l.gamma, 0.1, 9.99);
  for (let i = 0; i <= TABLE_N; i++) {
    const x = (i / TABLE_N) * 255;
    const v = Math.pow(clamp((x - l.inBlack) / span, 0, 1), 1 / g);
    out.push(String(Math.round(((l.outBlack + v * (l.outWhite - l.outBlack)) / 255) * 1000) / 1000));
  }
  return out.join(" ");
}
/** จุดดำ/ขาวอัตโนมัติจากกราฟแสง (ตัด 0.5% หัว-ท้าย) · hist = จำนวนพิกเซลต่อช่อง (กี่ช่องก็ได้ ครอบ 0-255) */
export function autoLevels(hist: number[]): FxLevels {
  const total = hist.reduce((a, b) => a + b, 0);
  const lv = { ...FX_DEFAULTS.levels };
  if (!total) return lv;
  const cut = total * 0.005, bin = 256 / hist.length;
  let acc = 0, lo = 0, hi = hist.length - 1;
  for (let i = 0; i < hist.length; i++) { acc += hist[i]; if (acc > cut) { lo = i; break; } }
  acc = 0;
  for (let i = hist.length - 1; i >= 0; i--) { acc += hist[i]; if (acc > cut) { hi = i; break; } }
  lv.inBlack = clamp(Math.round(lo * bin), 0, 250);
  lv.inWhite = clamp(Math.round((hi + 1) * bin) - 1, lv.inBlack + 4, 255);
  return lv;
}

// ─── วาด ───
const hexA = (hex: string, a: number) => {
  const h = HEX.test(hex) ? hex : "#000000";
  return `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${r2(clamp(a, 0, 1))})`;
};
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function curveTable(c: FxCurve): string {
  const v = [0 + c.lo / 100 * 0.25, 0.25 + c.lo / 100 * 0.15, 0.5 + c.mid / 100 * 0.2, 0.75 + c.hi / 100 * 0.15, 1 + c.hi / 100 * 0.25];
  return v.map((x) => r2(clamp(x, 0, 1))).join(" ");
}
/** รูปไล่สี (SVG data URL) ขนาด 4×4 — กล่องชิ้นงานอยู่ช่วง 1-3 (ขอบเขตฟิลเตอร์กว้างกว่าชิ้น 50% ทุกด้าน) */
function gradientDataUrl(g: FxGradient): string {
  const a = (g.angle * Math.PI) / 180, sx = Math.sin(a), cy = -Math.cos(a);
  const L = Math.abs(sx) + Math.abs(cy);
  const x1 = r2(2 - sx * L), y1 = r2(2 - cy * L), x2 = r2(2 + sx * L), y2 = r2(2 + cy * L);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" preserveAspectRatio="none" width="4" height="4"><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${g.from}"/><stop offset="1" stop-color="${g.to}"/></linearGradient><rect width="4" height="4" fill="url(#g)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** ขอบมืด (SVG data URL 4×4 เหมือนไล่สี) — วงรีตามสัดส่วนชิ้น · กลางใส ขอบเป็นสี */
function vignetteDataUrl(v: FxVignette): string {
  const r = r2(1 + clamp(v.size, 0, 100) / 100 * 0.9);              // รัศมีที่เป็นสีเต็ม (ครึ่งชิ้น = 1 · มุมชิ้น ≈ 1.41)
  const inner = r2(clamp(1 - (0.12 + clamp(v.soft, 0, 100) / 100 * 0.78), 0, 0.95));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" preserveAspectRatio="none" width="4" height="4"><radialGradient id="v" gradientUnits="userSpaceOnUse" cx="2" cy="2" r="${r}"><stop offset="${inner}" stop-color="${v.color}" stop-opacity="0"/><stop offset="1" stop-color="${v.color}" stop-opacity="${r2(clamp(v.amount, 0, 100) / 100)}"/></radialGradient><rect width="4" height="4" fill="url(#v)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
/** ตัวคูณสี [แดง, เขียว, น้ำเงิน] ของอุณหภูมิ/โทน (ใช้ทั้งตัววาดและหลอดดูดสีจุดขาว) */
export function tempGains(temp: number, tint: number): [number, number, number] {
  const t = clamp(temp, -100, 100) / 100, m = clamp(tint, -100, 100) / 100;
  return [r2(1 + t * 0.18), r2(1 - m * 0.15), r2(1 - t * 0.18)];
}
/**
 * หลอดดูดสี "จุดนี้ควรเป็นสีขาว/เทา" → อุณหภูมิ/โทนที่ทำให้จุดนั้นเป็นกลาง
 *   hex = สีที่เห็นบนจอตอนนี้ (มีอุณหภูมิเดิม cur ปนอยู่แล้ว → ถอดออกก่อนคำนวณ)
 */
export function neutralizeTemp(hex: string, cur: { temp?: number; tint?: number } = {}): { temp: number; tint: number } | null {
  if (!HEX.test(hex)) return null;
  const [gr, gg, gb] = tempGains(cur.temp ?? 0, cur.tint ?? 0);
  const R = parseInt(hex.slice(1, 3), 16) / gr, G = parseInt(hex.slice(3, 5), 16) / gg, B = parseInt(hex.slice(5, 7), 16) / gb;
  if (R + B <= 0 || G <= 0) return null;
  const t = clamp((B - R) / (0.18 * (R + B)), -1, 1);
  const L = R * (1 + t * 0.18);
  const m = clamp((1 - L / G) / 0.15, -1, 1);
  return { temp: Math.round(t * 100), tint: Math.round(m * 100) };
}

/** ส่วน SVG ของค่าแต่ง (เส้นโค้ง → ระดับแสง → อุณหภูมิ → คม → ทับสี → ไล่สี → ขอบมืด → เกรน → เส้นขอบ) · t = ท้ายชื่อ result (ชั้นหลัก "" = เหมือนเดิมทุกตัวอักษร) */
function svgChain(f: FxFields, start: string, px: (mm: number) => number, pxPerMm: number, t: string): { p: string[]; cur: string } {
  const p: string[] = [];
  let cur = start;
  if (f.lut) {
    const l = lutPrims(f.lut, cur, t);
    if (l) { p.push(l.markup); cur = l.out; }
  }
  if (curveOn(f.curve)) {
    const c = f.curve!;
    const [tr, tg, tb] = c.pts ? [ptsTable(c, "r"), ptsTable(c, "g"), ptsTable(c, "b")] : [curveTable(c), curveTable(c), curveTable(c)];
    p.push(`<feComponentTransfer in="${cur}" result="cv${t}"><feFuncR type="table" tableValues="${tr}"/><feFuncG type="table" tableValues="${tg}"/><feFuncB type="table" tableValues="${tb}"/></feComponentTransfer>`);
    cur = `cv${t}`;
  }
  if (levelsOn(f.levels)) {
    const tv = levelsTable(f.levels!);
    p.push(`<feComponentTransfer in="${cur}" result="lv${t}"><feFuncR type="table" tableValues="${tv}"/><feFuncG type="table" tableValues="${tv}"/><feFuncB type="table" tableValues="${tv}"/></feComponentTransfer>`);
    cur = `lv${t}`;
  }
  if (f.temp || f.tint) {
    const [gr, gg, gb] = tempGains(f.temp ?? 0, f.tint ?? 0);
    p.push(`<feColorMatrix in="${cur}" type="matrix" values="${gr} 0 0 0 0 0 ${gg} 0 0 0 0 0 ${gb} 0 0 0 0 0 1 0" result="tm${t}"/>`);
    cur = `tm${t}`;
  }
  if (f.sharp && f.sharp.amount > 0) {
    // Unsharp mask: ภาพ + (ภาพ − ภาพเบลอ) × แรง · รัศมีเป็น มม. → px ตามขนาดที่วาด (จอ/พิมพ์/PNG คมเท่ากันตามสัดส่วน)
    const a = r2(f.sharp.amount / 100 * 1.5);
    p.push(`<feGaussianBlur in="${cur}" stdDeviation="${Math.max(0.3, px(f.sharp.radius))}" result="sb${t}"/><feComposite in="${cur}" in2="sb${t}" operator="arithmetic" k1="0" k2="${r2(1 + a)}" k3="${-a}" k4="0" result="sp${t}"/>`);
    cur = `sp${t}`;
  }
  if (f.overlay && f.overlay.amount > 0) {
    const o = f.overlay;
    p.push(`<feFlood flood-color="${o.color}" flood-opacity="${r2(o.amount / 100)}" result="ovf${t}"/><feComposite in="ovf${t}" in2="${cur}" operator="in" result="ovm${t}"/><feBlend in="ovm${t}" in2="${cur}" mode="${o.blend}" result="ov${t}"/>`);
    cur = `ov${t}`;
  }
  if (f.gradient && f.gradient.amount > 0) {
    const g = f.gradient;
    p.push(`<feImage href="${escAttr(gradientDataUrl(g))}" preserveAspectRatio="none" result="gi${t}"/><feComposite in="gi${t}" in2="${cur}" operator="in" result="gm${t}"/><feComponentTransfer in="gm${t}" result="ga${t}"><feFuncA type="linear" slope="${r2(g.amount / 100)}"/></feComponentTransfer><feBlend in="ga${t}" in2="${cur}" mode="${g.blend}" result="gr${t}"/>`);
    cur = `gr${t}`;
  }
  if (f.vignette && f.vignette.amount > 0) {
    p.push(`<feImage href="${escAttr(vignetteDataUrl(f.vignette))}" preserveAspectRatio="none" result="vi${t}"/><feComposite in="vi${t}" in2="${cur}" operator="in" result="vm${t}"/><feBlend in="vm${t}" in2="${cur}" mode="normal" result="vg${t}"/>`);
    cur = `vg${t}`;
  }
  if (f.grain && f.grain.amount > 0) {
    // เม็ดเกรนขนาด size × 0.15 มม. → ความถี่คิดเป็น px ของที่วาด · seed คงที่ = ลายเดิมทุกครั้ง
    const g = f.grain;
    const freq = Math.round(clamp(1 / (Math.max(0.5, g.size) * 0.15 * pxPerMm), 0.02, 2) * 1000) / 1000;
    const A = r2(clamp(g.amount, 0, 100) / 100 * 0.9);
    const m = g.color ? `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 ${A}` : `1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 ${A}`;
    p.push(`<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7" result="gn${t}"/><feColorMatrix in="gn${t}" type="matrix" values="${m}" result="gc${t}"/><feComposite in="gc${t}" in2="${cur}" operator="in" result="gk${t}"/><feBlend in="gk${t}" in2="${cur}" mode="overlay" result="gg${t}"/>`);
    cur = `gg${t}`;
  }
  if (f.stroke && f.stroke.size > 0 && (f.stroke.pos && f.stroke.pos !== "out" || f.stroke.fill || f.stroke.opacity !== undefined)) {
    const r = strokeMarkup(f.stroke, cur, px, t);
    p.push(r.markup);
    cur = r.out;
  } else if (f.stroke && f.stroke.size > 0) {
    p.push(`<feMorphology in="${cur}" operator="dilate" radius="${Math.max(0.3, px(f.stroke.size))}" result="dl${t}"/><feFlood flood-color="${f.stroke.color}" result="sf${t}"/><feComposite in="sf${t}" in2="dl${t}" operator="in" result="st${t}"/><feMerge result="sm${t}"><feMergeNode in="st${t}"/><feMergeNode in="${cur}"/></feMerge>`);
    cur = `sm${t}`;
  }
  return { p, cur };
}

/** เส้นขอบแบบใหม่ (รอบ 3): ด้านใน/กึ่งกลาง/ด้านนอก · ไล่สี · ความทึบ */
function strokeMarkup(s: FxStroke, cur: string, px: (mm: number) => number, t: string): { markup: string; out: string } {
  const w = Math.max(0.3, px(s.size));
  const pos = s.pos ?? "out";
  const op = r2(clamp(s.opacity ?? 100, 0, 100) / 100);
  const paint = s.fill
    ? `<feImage href="${escAttr(gradientDataUrl({ from: s.color, to: s.fill.to, angle: s.fill.angle, amount: 100, blend: "normal" }))}" preserveAspectRatio="none" result="sf${t}"/>`
    : `<feFlood flood-color="${s.color}" result="sf${t}"/>`;
  let ring: string;
  if (pos === "out") ring = `<feMorphology in="${cur}" operator="dilate" radius="${w}" result="sr${t}"/>`;
  else if (pos === "in") ring = `<feMorphology in="${cur}" operator="erode" radius="${w}" result="se${t}"/><feComposite in="${cur}" in2="se${t}" operator="out" result="sr${t}"/>`;
  else {
    const h = Math.max(0.3, r2(w / 2));
    ring = `<feMorphology in="${cur}" operator="dilate" radius="${h}" result="sd${t}"/><feMorphology in="${cur}" operator="erode" radius="${h}" result="se${t}"/><feComposite in="sd${t}" in2="se${t}" operator="out" result="sr${t}"/>`;
  }
  const fade = op < 1 ? `<feComponentTransfer in="st${t}" result="so${t}"><feFuncA type="linear" slope="${op}"/></feComponentTransfer>` : "";
  const sv = op < 1 ? `so${t}` : `st${t}`;
  const merge = pos === "out"
    ? `<feMerge result="sm${t}"><feMergeNode in="${sv}"/><feMergeNode in="${cur}"/></feMerge>`
    : `<feMerge result="sm${t}"><feMergeNode in="${cur}"/><feMergeNode in="${sv}"/></feMerge>`;
  return { markup: `${ring}${paint}<feComposite in="sf${t}" in2="sr${t}" operator="in" result="st${t}"/>${fade}${merge}`, out: `sm${t}` };
}

/** เงาแบบ CSS drop-shadow ในรูป SVG (blur ของ CSS = 2 × stdDeviation) */
function dropPrim(cur: string, dx: number, dy: number, blurPx: number, col: string, op: number, t: string): { markup: string; out: string } {
  return {
    markup: `<feGaussianBlur in="${cur}" stdDeviation="${r2(blurPx / 2)}" result="db${t}"/><feOffset in="db${t}" dx="${dx}" dy="${dy}" result="do${t}"/><feFlood flood-color="${col}" flood-opacity="${r2(op)}" result="dc${t}"/><feComposite in="dc${t}" in2="do${t}" operator="in" result="ds${t}"/><feMerge result="dm${t}"><feMergeNode in="ds${t}"/><feMergeNode in="${cur}"/></feMerge>`,
    out: `dm${t}`,
  };
}

export type LookRenderOpts = {
  /** ขนาดชิ้นที่วาด (px) — ต้องมีถึงจะวางมาสก์ได้ */
  sizePx?: { w: number; h: number };
  /** ที่อยู่รูปมาสก์ที่วาดได้ในหน้านั้น (PNG ส่งออก = data URL) · ไม่ส่ง = ไม่ใช้มาสก์ (session C เป็นคนต่อ) */
  maskHref?: (m: FxMask, piece: FxPiece) => string | null;
};

/** ชิ้นปรับซ้อน → ฟิลเตอร์ที่ 2 ต่อท้ายชั้นหลัก · ชิ้นละช่วง: ค่าแต่ง → ผสมกับก่อนหน้าตามความทึบ/มาสก์ */
export function renderPieces(pieces: readonly FxPiece[] | undefined, uid: string, pxPerMm: number, opts: LookRenderOpts = {}): { defs: string; filter?: string } {
  const live = (pieces ?? []).filter((pc) => !pc.hidden && hasFx(pc.fx));
  if (!live.length) return { defs: "" };
  const px = (mm: number) => r2(mm * pxPerMm);
  const p: string[] = [];
  let cur = "SourceGraphic";
  live.forEach((pc, i) => {
    const t = `_${i}`, f = pc.fx, start = cur;
    let c = start;
    if (f.hue) { p.push(`<feColorMatrix in="${c}" type="hueRotate" values="${r2(f.hue)}" result="hu${t}"/>`); c = `hu${t}`; }
    if (f.sat) { p.push(`<feColorMatrix in="${c}" type="saturate" values="${r2(1 + f.sat / 100)}" result="sa${t}"/>`); c = `sa${t}`; }
    const br = r2((1 + (f.light ?? 0) / 100) * (1 + (f.bright ?? 0) / 100));
    if (br !== 1) { p.push(`<feComponentTransfer in="${c}" result="br${t}"><feFuncR type="linear" slope="${br}"/><feFuncG type="linear" slope="${br}"/><feFuncB type="linear" slope="${br}"/></feComponentTransfer>`); c = `br${t}`; }
    if (f.contrast) {
      const k = r2(1 + f.contrast / 100), b = r2(0.5 - 0.5 * k);
      p.push(`<feComponentTransfer in="${c}" result="ct${t}"><feFuncR type="linear" slope="${k}" intercept="${b}"/><feFuncG type="linear" slope="${k}" intercept="${b}"/><feFuncB type="linear" slope="${k}" intercept="${b}"/></feComponentTransfer>`);
      c = `ct${t}`;
    }
    const ch = svgChain(f, c, px, pxPerMm, t);
    p.push(...ch.p);
    c = ch.cur;
    if (f.shadow && f.shadow.amount > 0) { const d = dropPrim(c, px(f.shadow.x), px(f.shadow.y), px(f.shadow.blur), f.shadow.color, f.shadow.amount / 100, `${t}a`); p.push(d.markup); c = d.out; }
    if (f.glow && f.glow.amount > 0 && f.glow.size > 0) {
      const d1 = dropPrim(c, 0, 0, px(f.glow.size * 0.4), f.glow.color, f.glow.amount / 100, `${t}b`);
      const d2 = dropPrim(d1.out, 0, 0, px(f.glow.size), f.glow.color, f.glow.amount / 100, `${t}c`);
      p.push(d1.markup, d2.markup);
      c = d2.out;
    }
    if (f.blur) { p.push(`<feGaussianBlur in="${c}" stdDeviation="${px(f.blur)}" result="bl${t}"/>`); c = `bl${t}`; }
    const op = clamp(pc.opacity ?? 100, 0, 100) / 100;
    const mh = pc.mask && !pc.mask.off && opts.sizePx && opts.maskHref ? opts.maskHref(pc.mask, pc) : null;
    if (mh && opts.sizePx) {
      const fa = pc.mask!.invert ? `slope="${r2(-op)}" intercept="${r2(op)}"` : `slope="${r2(op)}"`;
      p.push(`<feImage href="${escAttr(mh)}" x="0" y="0" width="${r2(opts.sizePx.w)}" height="${r2(opts.sizePx.h)}" preserveAspectRatio="none" result="mi${t}"/><feComponentTransfer in="mi${t}" result="mw${t}"><feFuncA type="linear" ${fa}/></feComponentTransfer><feComposite in="${c}" in2="mw${t}" operator="in" result="ma${t}"/><feComposite in="${start}" in2="mw${t}" operator="out" result="mb${t}"/><feComposite in="ma${t}" in2="mb${t}" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="mx${t}"/>`);
      c = `mx${t}`;
    } else if (op < 1) {
      p.push(`<feComposite in="${c}" in2="${start}" operator="arithmetic" k1="0" k2="${r2(op)}" k3="${r2(1 - op)}" k4="0" result="mx${t}"/>`);
      c = `mx${t}`;
    }
    cur = c;
  });
  return { defs: `<filter id="${uid}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${p.join("")}</filter>`, filter: `url(#${uid})` };
}

/** วาดค่าแต่งทั้งก้อน (ชั้นหลัก + ชิ้นซ้อน) — ตัววาดทุกที่ใช้ตัวนี้ · การ์ดเก่าไม่มีชิ้นซ้อน = id/ผลเหมือนเดิมทุกตัวอักษร */
export function renderLook(look: PhotoLook | null | undefined, elId: string, pxPerMm: number, opts: LookRenderOpts = {}): FxRender {
  const fin = resolveLook(look);
  const live = (look?.pieces ?? []).filter((pc) => !pc.hidden && hasFx(pc.fx));
  const uid = fxUid(elId, pxPerMm, fxKey(fin) + (live.length ? `_${fxKey(live)}` : ""));
  const base = renderFx(fin, uid, pxPerMm);
  if (!live.length) return base;
  const pc = renderPieces(live, `${uid}_p`, pxPerMm, opts);
  return { ...base, filter: [base.filter, pc.filter].filter(Boolean).join(" ") || undefined, defs: base.defs + pc.defs };
}

export type FxRender = {
  /** CSS filter (ไม่มี = ไม่ใส่) */
  filter?: string;
  /** CSS mix-blend-mode */
  blend?: BlendMode;
  flipY?: boolean;
  /** <filter> สำหรับวางใน <svg width=0 height=0> ข้างชิ้นงาน ("" = ไม่ต้อง) */
  defs: string;
};

/** แปลงค่าเป็นสิ่งที่ใส่ใน CSS/HTML · uid = id ฟิลเตอร์ (ต้องไม่ซ้ำในหน้า) · pxPerMm = px ต่อ มม. ของที่วาด */
export function renderFx(f: FxFields, uid: string, pxPerMm: number): FxRender {
  if (!hasFx(f)) return { defs: "" };
  const px = (mm: number) => r2(mm * pxPerMm);
  const parts: string[] = [];
  if (f.hue) parts.push(`hue-rotate(${r2(f.hue)}deg)`);
  if (f.sat) parts.push(`saturate(${r2(1 + f.sat / 100)})`);
  const br = (1 + (f.light ?? 0) / 100) * (1 + (f.bright ?? 0) / 100);
  if (br !== 1) parts.push(`brightness(${r2(br)})`);
  if (f.contrast) parts.push(`contrast(${r2(1 + f.contrast / 100)})`);
  // ส่วนที่ต้องใช้ SVG filter
  const { p } = svgChain(f, "SourceGraphic", px, pxPerMm, "");
  const defs = p.length ? `<filter id="${uid}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${p.join("")}</filter>` : "";
  if (defs) parts.push(`url(#${uid})`);
  if (f.shadow && f.shadow.amount > 0) parts.push(`drop-shadow(${px(f.shadow.x)}px ${px(f.shadow.y)}px ${px(f.shadow.blur)}px ${hexA(f.shadow.color, f.shadow.amount / 100)})`);
  if (f.glow && f.glow.amount > 0 && f.glow.size > 0) {
    const c = hexA(f.glow.color, f.glow.amount / 100);
    parts.push(`drop-shadow(0 0 ${px(f.glow.size * 0.4)}px ${c})`, `drop-shadow(0 0 ${px(f.glow.size)}px ${c})`);
  }
  if (f.blur) parts.push(`blur(${px(f.blur)}px)`);
  return { filter: parts.length ? parts.join(" ") : undefined, blend: f.blend && f.blend !== "normal" ? f.blend : undefined, flipY: !!f.flipY, defs };
}

/** id ฟิลเตอร์ที่ไม่ชนกัน (ชิ้นเดียวกันวาดหลายขนาดในหน้าเดียว เช่น ตัวออกแบบ + รูปตัวอย่าง) */
export const fxUid = (elId: string, pxPerMm: number, tag = "") => `pfx_${elId.replace(/[^\w-]/g, "")}_${Math.round(pxPerMm * 100)}${tag ? `_${tag}` : ""}`;
/** ลายนิ้วมือสั้นของค่าแต่ง — ใส่ท้าย id กันชนเมื่อแม่แบบที่ทำสำเนากันมี id ชิ้นซ้ำแต่แต่งต่างกัน (ใบพิมพ์หลายใบ · รายการรูปตัวอย่าง) */
export function fxKey(f: unknown): string {
  const s = JSON.stringify(f);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/** svg ห่อ defs (กว้าง/สูง 0 · ห้าม display:none ไม่งั้นฟิลเตอร์ไม่ทำงาน) */
export const fxDefsSvg = (defs: string) => (defs ? `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">${defs}</svg>` : "");

// ─── ทำความสะอาดค่าจากที่เก็บ ───
const num = (v: unknown, lo: number, hi: number): number | undefined => (typeof v === "number" && Number.isFinite(v) ? r2(clamp(v, lo, hi)) : undefined);
const color = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
const blendOf = (v: unknown): BlendMode => ((BLEND_MODES as readonly unknown[]).includes(v) ? (v as BlendMode) : "normal");
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

/** จุดเส้นโค้ง: เลข 0-255 · เรียงตามเข้า · เข้าซ้ำตัดทิ้ง · 2-16 จุด · ช่องที่เป็นเส้นตรงตัดทิ้ง */
function cleanPts(raw: unknown): FxCurve["pts"] | undefined {
  const r = obj(raw);
  if (!r) return undefined;
  const out: Partial<Record<CurveChannel, CurvePt[]>> = {};
  for (const ch of ["rgb", "r", "g", "b"] as CurveChannel[]) {
    const a = r[ch];
    if (!Array.isArray(a)) continue;
    const pts = a
      .filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === "number" && Number.isFinite(v)))
      .map(([x, y]) => [Math.round(clamp(x, 0, 255)), Math.round(clamp(y, 0, 255))] as CurvePt)
      .sort((p1, p2) => p1[0] - p2[0])
      .filter((q, i, arr) => i === 0 || q[0] !== arr[i - 1][0])
      .slice(0, 16);
    if (pts.length >= 2 && !isIdentityPts(pts)) out[ch] = pts;
  }
  return Object.keys(out).length ? out : undefined;
}

export function cleanFxFields(raw: unknown): FxFields | undefined {
  const r = obj(raw);
  if (!r) return undefined;
  const out: FxFields = {};
  for (const n of NUM_KEYS) { const [lo, hi] = numRange(n); const v = num(r[n], lo, hi); if (v) out[n] = v; }
  const A = FX_RANGE.amount;
  const objOrNull = <T,>(k: FxObjKey, make: (o: Record<string, unknown>) => T) => { if (r[k] === null) (out as Record<string, unknown>)[k] = null; else { const o = obj(r[k]); if (o) (out as Record<string, unknown>)[k] = make(o); } };
  if (r.lut === null) out.lut = null; else { const l = cleanFxLut(r.lut); if (l) out.lut = l; }
  objOrNull("curve", (o) => { const c: FxCurve = { lo: num(o.lo, -100, 100) ?? 0, mid: num(o.mid, -100, 100) ?? 0, hi: num(o.hi, -100, 100) ?? 0 }; const pts = cleanPts(o.pts); if (pts) c.pts = pts; return c; });
  objOrNull("levels", (o) => { const ib = num(o.inBlack, 0, 250) ?? 0, ob = num(o.outBlack, 0, 255) ?? 0; return { inBlack: Math.round(ib), inWhite: Math.round(num(o.inWhite, ib + 4, 255) ?? 255), gamma: num(o.gamma, 0.1, 9.99) ?? 1, outBlack: Math.round(ob), outWhite: Math.round(num(o.outWhite, 0, 255) ?? 255) }; });
  objOrNull("sharp", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, radius: num(o.radius, ...FX_RANGE.sharpRadius) ?? FX_DEFAULTS.sharp.radius }));
  objOrNull("grain", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, size: num(o.size, ...FX_RANGE.grainSize) ?? 1, ...(o.color === true ? { color: true } : {}) }));
  objOrNull("vignette", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, size: num(o.size, 0, 100) ?? 50, soft: num(o.soft, 0, 100) ?? 50, color: color(o.color, "#000000") }));
  objOrNull("overlay", (o) => ({ color: color(o.color, FX_DEFAULTS.overlay.color), amount: num(o.amount, A[0], A[1]) ?? 0, blend: blendOf(o.blend) }));
  objOrNull("gradient", (o) => ({ from: color(o.from, FX_DEFAULTS.gradient.from), to: color(o.to, FX_DEFAULTS.gradient.to), angle: num(o.angle, 0, 360) ?? 0, amount: num(o.amount, A[0], A[1]) ?? 0, blend: blendOf(o.blend) }));
  objOrNull("stroke", (o) => {
    const st: FxStroke = { color: color(o.color, "#ffffff"), size: num(o.size, ...FX_RANGE.stroke) ?? 0 };
    if (o.pos === "in" || o.pos === "center") st.pos = o.pos;
    const fl = obj(o.fill);
    if (fl && typeof fl.to === "string" && HEX.test(fl.to)) st.fill = { to: fl.to.toLowerCase(), angle: num(fl.angle, 0, 360) ?? 0 };
    const op = num(o.opacity, 0, 100);
    if (op !== undefined && op < 100) st.opacity = op;
    return st;
  });
  objOrNull("shadow", (o) => ({ color: color(o.color, "#000000"), x: num(o.x, ...FX_RANGE.offset) ?? 0, y: num(o.y, ...FX_RANGE.offset) ?? 0, blur: num(o.blur, ...FX_RANGE.shadowBlur) ?? 0, amount: num(o.amount, A[0], A[1]) ?? 0 }));
  objOrNull("glow", (o) => ({ color: color(o.color, "#ffffff"), size: num(o.size, ...FX_RANGE.glow) ?? 0, amount: num(o.amount, A[0], A[1]) ?? 0 }));
  const b = blendOf(r.blend);
  if (b !== "normal") out.blend = b;
  if (r.flipY === true) out.flipY = true;
  return Object.keys(out).length ? out : undefined;
}

/** isSrc = ตัวเช็กที่อยู่รูป (ของผู้เรียก เช่น okSrc ของการ์ด) */
export function cleanPhotoLook(raw: unknown, isSrc: (s: unknown) => string | null): PhotoLook | undefined {
  const r = obj(raw);
  if (!r) return undefined;
  const out: PhotoLook = {};
  if ((PRESET_KEYS as readonly unknown[]).includes(r.preset)) { out.preset = r.preset as PresetKey; const a = num(r.amt, 0, 100); if (a !== undefined && a !== 100) out.amt = a; }
  const adj = cleanFxFields(r.adj);
  if (adj) out.adj = adj;
  const e = obj(r.erase);
  if (e) { const orig = isSrc(e.orig), mask = isSrc(e.mask); if (orig && mask) out.erase = { orig, mask }; }
  if (Array.isArray(r.pieces)) {
    const seen = new Set<string>();
    const pieces: FxPiece[] = [];
    for (const raw of r.pieces.slice(0, 24)) {
      const o = obj(raw);
      if (!o || !(PIECE_KINDS as readonly unknown[]).includes(o.kind)) continue;
      const kind = o.kind as FxPieceKind;
      const all = cleanFxFields(o.fx) ?? {};
      const fx: FxFields = {};
      for (const k of PIECE_FIELDS[kind]) if (all[k] !== undefined && all[k] !== null) (fx as Record<string, unknown>)[k] = all[k];
      let id = typeof o.id === "string" && /^[\w-]{1,24}$/.test(o.id) ? o.id : newPieceId();
      while (seen.has(id)) id = newPieceId();
      seen.add(id);
      const pc: FxPiece = { id, kind, fx };
      if (o.hidden === true) pc.hidden = true;
      const op = num(o.opacity, 0, 100);
      if (op !== undefined && op < 100) pc.opacity = op;
      if (typeof o.name === "string" && o.name.trim()) pc.name = o.name.trim().slice(0, 60);
      const m = obj(o.mask);
      const src = m ? isSrc(m.src) : null;
      if (m && src) pc.mask = { src, ...(m.invert === true ? { invert: true as const } : {}), ...(m.off === true ? { off: true as const } : {}) };
      pieces.push(pc);
    }
    if (pieces.length) out.pieces = pieces;
  }
  return Object.keys(out).length ? out : undefined;
}

/** ค่าที่คัดลอก/บันทึกเป็น "ชุดของฉัน" (ตัดยางลบออก — ยางลบผูกกับรูปนั้นรูปเดียว) */
export function lookForCopy(look: PhotoLook | null | undefined): PhotoLook | undefined {
  if (!look) return undefined;
  const { erase: _e, pieces, ...rest } = look;
  void _e;
  // มาสก์ผูกกับรูปนั้นรูปเดียว → ตัดออกตอนคัดลอก (ชิ้นยังอยู่ครบ)
  const out: PhotoLook = pieces?.length ? { ...rest, pieces: pieces.map(({ mask: _m, ...pc }) => { void _m; return pc; }) } : rest;
  return Object.keys(out).length ? out : undefined;
}
