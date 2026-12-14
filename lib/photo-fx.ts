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
export interface FxStroke { color: string; size: number }
export interface FxShadow { color: string; x: number; y: number; blur: number; amount: number }
export interface FxGlow { color: string; size: number; amount: number }
export interface FxCurve { lo: number; mid: number; hi: number }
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
  curve?: FxCurve | null; sharp?: FxSharp | null; grain?: FxGrain | null; vignette?: FxVignette | null; overlay?: FxOverlay | null; gradient?: FxGradient | null; stroke?: FxStroke | null;
  shadow?: FxShadow | null; glow?: FxGlow | null;
  /** มม. */
  blur?: number; blend?: BlendMode; flipY?: boolean;
}
export type FxObjKey = "curve" | "sharp" | "grain" | "vignette" | "overlay" | "gradient" | "stroke" | "shadow" | "glow";
export type FxNumKey = "hue" | "sat" | "light" | "bright" | "contrast" | "temp" | "tint" | "blur";

/** ค่าที่เก็บบนชิ้นงาน */
export interface PhotoLook {
  preset?: PresetKey;
  /** ความแรงชุดสำเร็จรูป 0-100 (ไม่มี = 100) */
  amt?: number;
  adj?: FxFields;
  /** ยางลบ: orig = รูปต้นฉบับ (คืนได้) · mask = รูปหน้ากาก (ขาว = เก็บ · ใส = ลบ) ไว้แก้ต่อ */
  erase?: { orig: string; mask: string };
}

/** ช่วงค่าที่แผงใช้ (และตัวทำความสะอาด) */
export const FX_RANGE = {
  hue: [-180, 180], sat: [-100, 100], light: [-100, 100], bright: [-100, 100], contrast: [-100, 100], temp: [-100, 100], tint: [-100, 100],
  sharpRadius: [0.1, 3], grainSize: [0.5, 3],
  curve: [-100, 100], amount: [0, 100], stroke: [0, 5], offset: [-10, 10], shadowBlur: [0, 10], glow: [0, 10], blur: [0, 5], angle: [0, 360],
} as const;

export const FX_DEFAULTS = {
  curve: { lo: 0, mid: 0, hi: 0 } as FxCurve,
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
export const PRESET_KEYS = ["sticker", "soft", "gold", "vintage", "pastel", "bw", "neon", "silver"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];
export const PRESETS: Record<PresetKey, { th: string; en: string; fx: FxFields }> = {
  sticker: { th: "สติกเกอร์ขอบขาว", en: "White sticker", fx: { stroke: { color: "#ffffff", size: 1.2 }, shadow: { color: "#000000", x: 0.3, y: 0.5, blur: 1, amount: 35 } } },
  soft: { th: "เงานุ่ม", en: "Soft shadow", fx: { shadow: { color: "#000000", x: 0.6, y: 1, blur: 2.2, amount: 40 } } },
  gold: { th: "ทองอุ่น", en: "Warm gold", fx: { contrast: 10, gradient: { from: "#fbe7a1", to: "#b8862b", angle: 135, amount: 90, blend: "color" }, shadow: { color: "#5b3a00", x: 0.3, y: 0.5, blur: 0.8, amount: 30 } } },
  vintage: { th: "วินเทจ", en: "Vintage", fx: { sat: -35, hue: 12, contrast: -10, curve: { lo: 30, mid: 5, hi: -15 }, overlay: { color: "#c8a165", amount: 20, blend: "multiply" } } },
  pastel: { th: "ชมพูพาสเทล", en: "Pastel pink", fx: { bright: 10, sat: -20, overlay: { color: "#f9a8d4", amount: 45, blend: "soft-light" } } },
  bw: { th: "ขาวดำ", en: "Black & white", fx: { sat: -100, contrast: 15 } },
  neon: { th: "นีออน", en: "Neon", fx: { sat: 40, bright: 10, glow: { color: "#ff4fd8", size: 2, amount: 85 } } },
  silver: { th: "เงินเงา", en: "Shiny silver", fx: { sat: -100, contrast: 15, gradient: { from: "#f8fafc", to: "#94a3b8", angle: 160, amount: 70, blend: "color" }, shadow: { color: "#334155", x: 0.3, y: 0.5, blur: 0.8, amount: 30 } } },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r2 = (n: number) => Math.round(n * 100) / 100;
const HEX = /^#[0-9a-f]{6}$/i;
const NUM_KEYS: FxNumKey[] = ["hue", "sat", "light", "bright", "contrast", "temp", "tint", "blur"];
const OBJ_KEYS: FxObjKey[] = ["curve", "sharp", "grain", "vignette", "overlay", "gradient", "stroke", "shadow", "glow"];
const numRange = (k: FxNumKey): readonly [number, number] => (k === "blur" ? FX_RANGE.blur : FX_RANGE[k]);

/** ชุดสำเร็จรูปที่ความแรง t (0-1) — ตัวเลขเลื่อนเข้าหาค่ากลาง · สีคงเดิม */
export function scaleFx(f: FxFields, t: number): FxFields {
  const k = clamp(t, 0, 1.5);
  if (k <= 0) return {};
  const out: FxFields = {};
  for (const n of NUM_KEYS) if (typeof f[n] === "number") out[n] = r2(f[n]! * k);
  if (f.curve) out.curve = { lo: r2(f.curve.lo * k), mid: r2(f.curve.mid * k), hi: r2(f.curve.hi * k) };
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
  if (f.curve && (f.curve.lo || f.curve.mid || f.curve.hi)) return true;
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
  return !look || (!hasFx(resolveLook(look)) && !look.erase);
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
  const p: string[] = [];
  let cur = "SourceGraphic";
  if (f.curve && (f.curve.lo || f.curve.mid || f.curve.hi)) {
    const tv = curveTable(f.curve);
    p.push(`<feComponentTransfer in="${cur}" result="cv"><feFuncR type="table" tableValues="${tv}"/><feFuncG type="table" tableValues="${tv}"/><feFuncB type="table" tableValues="${tv}"/></feComponentTransfer>`);
    cur = "cv";
  }
  if (f.temp || f.tint) {
    const [gr, gg, gb] = tempGains(f.temp ?? 0, f.tint ?? 0);
    p.push(`<feColorMatrix in="${cur}" type="matrix" values="${gr} 0 0 0 0 0 ${gg} 0 0 0 0 0 ${gb} 0 0 0 0 0 1 0" result="tm"/>`);
    cur = "tm";
  }
  if (f.sharp && f.sharp.amount > 0) {
    // Unsharp mask: ภาพ + (ภาพ − ภาพเบลอ) × แรง · รัศมีเป็น มม. → px ตามขนาดที่วาด (จอ/พิมพ์/PNG คมเท่ากันตามสัดส่วน)
    const a = r2(f.sharp.amount / 100 * 1.5);
    p.push(`<feGaussianBlur in="${cur}" stdDeviation="${Math.max(0.3, px(f.sharp.radius))}" result="sb"/><feComposite in="${cur}" in2="sb" operator="arithmetic" k1="0" k2="${r2(1 + a)}" k3="${-a}" k4="0" result="sp"/>`);
    cur = "sp";
  }
  if (f.overlay && f.overlay.amount > 0) {
    const o = f.overlay;
    p.push(`<feFlood flood-color="${o.color}" flood-opacity="${r2(o.amount / 100)}" result="ovf"/><feComposite in="ovf" in2="${cur}" operator="in" result="ovm"/><feBlend in="ovm" in2="${cur}" mode="${o.blend}" result="ov"/>`);
    cur = "ov";
  }
  if (f.gradient && f.gradient.amount > 0) {
    const g = f.gradient;
    p.push(`<feImage href="${escAttr(gradientDataUrl(g))}" preserveAspectRatio="none" result="gi"/><feComposite in="gi" in2="${cur}" operator="in" result="gm"/><feComponentTransfer in="gm" result="ga"><feFuncA type="linear" slope="${r2(g.amount / 100)}"/></feComponentTransfer><feBlend in="ga" in2="${cur}" mode="${g.blend}" result="gr"/>`);
    cur = "gr";
  }
  if (f.vignette && f.vignette.amount > 0) {
    p.push(`<feImage href="${escAttr(vignetteDataUrl(f.vignette))}" preserveAspectRatio="none" result="vi"/><feComposite in="vi" in2="${cur}" operator="in" result="vm"/><feBlend in="vm" in2="${cur}" mode="normal" result="vg"/>`);
    cur = "vg";
  }
  if (f.grain && f.grain.amount > 0) {
    // เม็ดเกรนขนาด size × 0.15 มม. → ความถี่คิดเป็น px ของที่วาด · seed คงที่ = ลายเดิมทุกครั้ง
    const g = f.grain;
    const freq = Math.round(clamp(1 / (Math.max(0.5, g.size) * 0.15 * pxPerMm), 0.02, 2) * 1000) / 1000;
    const A = r2(clamp(g.amount, 0, 100) / 100 * 0.9);
    const m = g.color ? `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 ${A}` : `1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 ${A}`;
    p.push(`<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7" result="gn"/><feColorMatrix in="gn" type="matrix" values="${m}" result="gc"/><feComposite in="gc" in2="${cur}" operator="in" result="gk"/><feBlend in="gk" in2="${cur}" mode="overlay" result="gg"/>`);
    cur = "gg";
  }
  if (f.stroke && f.stroke.size > 0) {
    p.push(`<feMorphology in="${cur}" operator="dilate" radius="${Math.max(0.3, px(f.stroke.size))}" result="dl"/><feFlood flood-color="${f.stroke.color}" result="sf"/><feComposite in="sf" in2="dl" operator="in" result="st"/><feMerge result="sm"><feMergeNode in="st"/><feMergeNode in="${cur}"/></feMerge>`);
    cur = "sm";
  }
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
export function fxKey(f: FxFields): string {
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

export function cleanFxFields(raw: unknown): FxFields | undefined {
  const r = obj(raw);
  if (!r) return undefined;
  const out: FxFields = {};
  for (const n of NUM_KEYS) { const [lo, hi] = numRange(n); const v = num(r[n], lo, hi); if (v) out[n] = v; }
  const A = FX_RANGE.amount;
  const objOrNull = <T,>(k: FxObjKey, make: (o: Record<string, unknown>) => T) => { if (r[k] === null) (out as Record<string, unknown>)[k] = null; else { const o = obj(r[k]); if (o) (out as Record<string, unknown>)[k] = make(o); } };
  objOrNull("curve", (o) => ({ lo: num(o.lo, -100, 100) ?? 0, mid: num(o.mid, -100, 100) ?? 0, hi: num(o.hi, -100, 100) ?? 0 }));
  objOrNull("sharp", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, radius: num(o.radius, ...FX_RANGE.sharpRadius) ?? FX_DEFAULTS.sharp.radius }));
  objOrNull("grain", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, size: num(o.size, ...FX_RANGE.grainSize) ?? 1, ...(o.color === true ? { color: true } : {}) }));
  objOrNull("vignette", (o) => ({ amount: num(o.amount, A[0], A[1]) ?? 0, size: num(o.size, 0, 100) ?? 50, soft: num(o.soft, 0, 100) ?? 50, color: color(o.color, "#000000") }));
  objOrNull("overlay", (o) => ({ color: color(o.color, FX_DEFAULTS.overlay.color), amount: num(o.amount, A[0], A[1]) ?? 0, blend: blendOf(o.blend) }));
  objOrNull("gradient", (o) => ({ from: color(o.from, FX_DEFAULTS.gradient.from), to: color(o.to, FX_DEFAULTS.gradient.to), angle: num(o.angle, 0, 360) ?? 0, amount: num(o.amount, A[0], A[1]) ?? 0, blend: blendOf(o.blend) }));
  objOrNull("stroke", (o) => ({ color: color(o.color, "#ffffff"), size: num(o.size, ...FX_RANGE.stroke) ?? 0 }));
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
  return Object.keys(out).length ? out : undefined;
}

/** ค่าที่คัดลอก/บันทึกเป็น "ชุดของฉัน" (ตัดยางลบออก — ยางลบผูกกับรูปนั้นรูปเดียว) */
export function lookForCopy(look: PhotoLook | null | undefined): PhotoLook | undefined {
  if (!look) return undefined;
  const { erase: _e, ...rest } = look;
  void _e;
  return Object.keys(rest).length ? rest : undefined;
}
