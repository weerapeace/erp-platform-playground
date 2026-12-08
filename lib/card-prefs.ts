/**
 * ตัวตั้งค่าการ์ด (ของกลาง) — ค่า/ค่าเริ่มต้น/ชุดสำเร็จรูป/ตัวคิด "ค่ากลาง + ค่าที่แต่งรายประเภท"
 * สเปกการเงินข้อ 2 (การ์ดปรับแต่งได้) · ใช้คู่กับ components/card-prefs (แผงตั้งค่า + hook + การ์ดที่ใส่ค่าแล้ว)
 *
 * เก็บต่อผู้ใช้ที่ตาราง card_prefs (user_id, scope, prefs) ผ่าน /api/card-prefs
 *   prefs = { all: {...}, types: { "<ประเภท>": {...เฉพาะค่าที่ต่างจากค่ากลาง} }, motionOff?: true }
 * เพิ่มหน้าใหม่ที่จะใช้ = เพิ่ม scope ใน CARD_PREF_SCOPES (บอกสิทธิ์ที่ต้องมี) ที่เดียว
 *
 * pure (ไม่ import อะไร) — ใช้ได้ทั้ง API และหน้าเว็บ · เทสต์ lib/__tests__/card-prefs.test.ts
 */

export type CardStyle = "plain" | "shadow" | "stripe" | "soft" | "outline";
export type CardAnim = "none" | "float" | "breathe" | "shake" | "shine";
export type CardFont = "inter-noto" | "sarabun" | "prompt" | "kanit" | "ibm-plex-thai";
export type CardDensity = "airy" | "compact";

export type CardPrefValues = {
  style: CardStyle;
  anim: CardAnim;
  /** ความเร็วแอนิเมชัน (เท่า) */
  speed: number;
  font: CardFont;
  /** ขนาดตัวอักษร (เท่า) */
  scale: number;
  /** สีเงินเข้า / เงินออก */
  inColor: string;
  outColor: string;
  /** สีประเภท (แถบ/กรอบ/ป้าย) · null = ใช้สีตั้งต้นของประเภท */
  typeColor: string | null;
  /** มุมโค้ง px */
  radius: number;
  density: CardDensity;
  /** ชี้แล้วยกการ์ด */
  hover: boolean;
};

export type CardPrefs = {
  all: Partial<CardPrefValues>;
  types: Record<string, Partial<CardPrefValues>>;
  /** สวิตช์ปิดแอนิเมชันทั้งหมด */
  motionOff?: boolean;
};

/** ประเภทการ์ดที่หน้าที่เรียกส่งมา */
export type CardPrefType = { key: string; label: string; color: string };

/** หน้าที่ใช้ตัวตั้งค่าการ์ด → สิทธิ์ที่ต้องมีถึงจะอ่าน/บันทึกค่าของตัวเองได้ */
export const CARD_PREF_SCOPES: Record<string, { label: string; permission: string }> = {
  cashflow_board: { label: "กระดานเงินสด", permission: "cashflow.view" },
  bank_debts: { label: "หน้าหนี้", permission: "loan_contracts.view" },
};

export const DEFAULT_CARD_PREF: CardPrefValues = {
  style: "stripe", anim: "none", speed: 1, font: "inter-noto", scale: 1.1,
  inColor: "#15803D", outColor: "#BE123C", typeColor: null, radius: 12, density: "airy", hover: true,
};

export const EMPTY_CARD_PREFS: CardPrefs = { all: {}, types: {} };

export const CARD_STYLES: { key: CardStyle; label: string }[] = [
  { key: "plain", label: "เรียบ" }, { key: "shadow", label: "เงา" }, { key: "stripe", label: "แถบสี" },
  { key: "soft", label: "พื้นอ่อน" }, { key: "outline", label: "กรอบสี" },
];
export const CARD_ANIMS: { key: CardAnim; label: string }[] = [
  { key: "none", label: "ไม่ขยับ" }, { key: "float", label: "ลอย" }, { key: "breathe", label: "หายใจ" },
  { key: "shake", label: "สั่น" }, { key: "shine", label: "แสงวิ่ง" },
];
export const CARD_SPEEDS: { key: number; label: string }[] = [
  { key: 0.5, label: "ช้า" }, { key: 1, label: "ปกติ" }, { key: 1.5, label: "เร็ว" }, { key: 2, label: "เร็วมาก" },
];
/** ชื่อ key ตรงกับคลังฟอนต์ธีมกลาง (lib/erp-theme-fonts) — โหลดผ่าน fontsHref */
export const CARD_FONTS: { key: CardFont; label: string; family: string }[] = [
  { key: "inter-noto", label: "Noto Sans Thai", family: "'Inter','Noto Sans Thai',system-ui,sans-serif" },
  { key: "sarabun", label: "Sarabun", family: "'Sarabun',system-ui,sans-serif" },
  { key: "prompt", label: "Prompt", family: "'Prompt',system-ui,sans-serif" },
  { key: "kanit", label: "Kanit", family: "'Kanit',system-ui,sans-serif" },
  { key: "ibm-plex-thai", label: "IBM Plex Sans Thai", family: "'IBM Plex Sans Thai',system-ui,sans-serif" },
];
export const CARD_SCALES: { key: number; label: string }[] = [
  { key: 0.95, label: "เล็ก" }, { key: 1.1, label: "กลาง" }, { key: 1.3, label: "ใหญ่" },
];
export const CARD_RADII = [0, 8, 16, 24];
export const CARD_DENSITIES: { key: CardDensity; label: string }[] = [{ key: "airy", label: "โปร่ง" }, { key: "compact", label: "กระชับ" }];

/** ชุดสำเร็จรูป (ใส่ที่ค่ากลาง + ล้างที่แต่งรายประเภท) */
export const CARD_PRESETS: { key: string; label: string; values: Partial<CardPrefValues> }[] = [
  { key: "readable", label: "อ่านง่าย", values: { style: "stripe", anim: "none", font: "inter-noto", scale: 1.3, radius: 16, density: "airy", hover: true } },
  { key: "pro", label: "เรียบมือโปร", values: { style: "plain", anim: "none", font: "ibm-plex-thai", scale: 0.95, radius: 8, density: "compact", hover: false } },
  { key: "vivid", label: "สีสด ขยับ", values: { style: "soft", anim: "float", speed: 1, font: "prompt", scale: 1.1, radius: 16, density: "airy", hover: true } },
];

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T,>(v: unknown, list: readonly T[]): T | undefined => (list as readonly unknown[]).includes(v) ? (v as T) : undefined;

/** ตรวจ/ตัดค่าที่ไม่รู้จักทิ้ง (ใช้ทั้งตอนอ่านจาก DB และก่อนบันทึก) */
export function cleanPrefValues(raw: unknown): Partial<CardPrefValues> {
  const out: Partial<CardPrefValues> = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const style = pick(r.style, CARD_STYLES.map((x) => x.key)); if (style) out.style = style;
  const anim = pick(r.anim, CARD_ANIMS.map((x) => x.key)); if (anim) out.anim = anim;
  const speed = pick(r.speed, CARD_SPEEDS.map((x) => x.key)); if (speed !== undefined) out.speed = speed;
  const font = pick(r.font, CARD_FONTS.map((x) => x.key)); if (font) out.font = font;
  const scale = pick(r.scale, CARD_SCALES.map((x) => x.key)); if (scale !== undefined) out.scale = scale;
  const radius = pick(r.radius, CARD_RADII); if (radius !== undefined) out.radius = radius;
  const density = pick(r.density, CARD_DENSITIES.map((x) => x.key)); if (density) out.density = density;
  if (typeof r.hover === "boolean") out.hover = r.hover;
  if (typeof r.inColor === "string" && HEX.test(r.inColor)) out.inColor = r.inColor;
  if (typeof r.outColor === "string" && HEX.test(r.outColor)) out.outColor = r.outColor;
  if (r.typeColor === null || (typeof r.typeColor === "string" && HEX.test(r.typeColor))) out.typeColor = r.typeColor as string | null;
  return out;
}

export function cleanCardPrefs(raw: unknown): CardPrefs {
  if (!raw || typeof raw !== "object") return { all: {}, types: {} };
  const r = raw as Record<string, unknown>;
  const types: Record<string, Partial<CardPrefValues>> = {};
  if (r.types && typeof r.types === "object") {
    for (const [k, v] of Object.entries(r.types as Record<string, unknown>).slice(0, 50)) {
      if (k.length > 40) continue;
      const c = cleanPrefValues(v);
      if (Object.keys(c).length) types[k] = c;
    }
  }
  return { all: cleanPrefValues(r.all), types, ...(r.motionOff === true ? { motionOff: true } : {}) };
}

/** ค่าที่ใช้จริงของประเภทนี้ = ค่าเริ่มต้น ← ค่ากลาง ← ค่าที่แต่งเอง */
export function resolveCardPref(prefs: CardPrefs, typeKey?: string | null): CardPrefValues {
  return { ...DEFAULT_CARD_PREF, ...prefs.all, ...(typeKey ? prefs.types[typeKey] : undefined) };
}

/** ประเภทนี้แต่งเองไหม (โชว์ ✎ ในแผง) */
export const isTypeCustomized = (prefs: CardPrefs, typeKey: string) => Object.keys(prefs.types[typeKey] ?? {}).length > 0;

/**
 * ตั้งค่า 1 ช่อง — scope "all" = ค่ากลาง · ประเภท = เก็บเฉพาะค่าที่ต่างจากค่ากลาง (เท่าค่ากลาง = ลบทิ้ง)
 */
export function setCardPref<K extends keyof CardPrefValues>(prefs: CardPrefs, scope: string, field: K, value: CardPrefValues[K]): CardPrefs {
  if (scope === "all") return { ...prefs, all: { ...prefs.all, [field]: value } };
  const base = resolveCardPref(prefs, null);
  const cur = { ...(prefs.types[scope] ?? {}) };
  if (base[field] === value) delete cur[field]; else cur[field] = value;
  const types = { ...prefs.types };
  if (Object.keys(cur).length) types[scope] = cur; else delete types[scope];
  return { ...prefs, types };
}

/** ใส่ชุดสำเร็จรูป — scope "all" = ค่ากลาง (ล้างที่แต่งรายประเภท) · ประเภท = เฉพาะประเภทนั้น */
export function applyCardPreset(prefs: CardPrefs, scope: string, presetKey: string): CardPrefs {
  const p = CARD_PRESETS.find((x) => x.key === presetKey);
  if (!p) return prefs;
  if (scope === "all") return { ...prefs, all: { ...prefs.all, ...p.values }, types: {} };
  let next = prefs;
  for (const [k, v] of Object.entries(p.values)) next = setCardPref(next, scope, k as keyof CardPrefValues, v as never);
  return next;
}

/** รีเซ็ต — "all" = ล้างทั้งหมด · ประเภท = กลับไปใช้ค่ากลาง */
export function resetCardPrefs(prefs: CardPrefs, scope: string): CardPrefs {
  if (scope === "all") return { all: {}, types: {}, ...(prefs.motionOff ? { motionOff: true } : {}) };
  const types = { ...prefs.types }; delete types[scope];
  return { ...prefs, types };
}

/** แปลงเป็นค่าแบนสำหรับบันทึกประวัติ (auditDiff) เช่น { "all.style": "stripe", "types.loan.anim": "float" } */
export function flattenCardPrefs(prefs: CardPrefs): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(prefs.all)) out[`all.${k}`] = v;
  for (const [t, vals] of Object.entries(prefs.types)) for (const [k, v] of Object.entries(vals)) out[`types.${t}.${k}`] = v;
  out.motionOff = !!prefs.motionOff;
  return out;
}

/** ข้อความสั้น ๆ ว่าค่านี้หมายถึงอะไร (ใช้ในกล่องยืนยัน) */
export function cardPrefDiffCount(a: CardPrefs, b: CardPrefs): number {
  const fa = flattenCardPrefs(a), fb = flattenCardPrefs(b);
  const keys = new Set([...Object.keys(fa), ...Object.keys(fb)]);
  let n = 0;
  for (const k of keys) if (JSON.stringify(fa[k]) !== JSON.stringify(fb[k])) n++;
  return n;
}

export const cardFontFamily = (f: CardFont) => CARD_FONTS.find((x) => x.key === f)?.family ?? CARD_FONTS[0].family;

/** สี hex + ความทึบ → rgba (ใช้ทำพื้นอ่อน/ป้าย) */
export function hexAlpha(hex: string, a: number): string {
  if (!HEX.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
