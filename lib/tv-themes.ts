/**
 * 🎨 ธีมทีวีโรงงาน (ของกลาง · เจ้าของสั่ง 2026-12-08 สเปกรอบ 2 — ธีม)
 *   ชุดธีมเดียวใช้ร่วม: จอแผนก (screen.tsx) · หัวจอกลาง · แถบประกาศ · จอเด้ง/สรุปเช้า · ตัวอย่างในหน้าตั้งค่า
 *   · ธีมสำเร็จรูป 10 แบบ (TV_THEMES) — ขาวสะอาด (= ขาวแบบเดิม classic) · มืดทันสมัย (= ดิจิทัลมืด digital) หน้าตาเหมือนเดิมทุกพิกเซล
 *   · ธีมแต่งเอง (custom) = ตั้งต้นจากธีมไหนก็ได้ แล้วแก้ สี/ไล่เฉด/ลายพื้น/การ์ด/ฟอนต์/ความโค้ง/ลวดลาย/ภาพพื้นหลัง
 *   · ตรวจความชัดตัวอักษร (contrast WCAG) + ปุ่มช่วยปรับ (fixThemeContrast)
 *   ⚠️ ชื่อ/ภาพลิขสิทธิ์: ธีม "อวกาศ" / "แร็กนาร็อก" = แนวสีเท่านั้น ห้ามใส่ภาพ/โลโก้/ตัวละคร/ชื่อของหนัง-เกม
 *   ⚠️ ทีวี Android 9 WebView เก่า: สีเป็น hex/rgba ตรง · ลายพื้นเป็น gradient ธรรมดา · ไม่มี backdrop-filter
 *   ไม่มี React ในไฟล์นี้ (เทสต์ได้) — วาดจริงที่ components/tv-dashboard/screen.tsx (tvPalette · TvBackdrop · cardSkin)
 */

export type TvThemeKey = "classic" | "digital" | "minimal" | "fantasy" | "neon" | "leather" | "vintage" | "pixie" | "space" | "ragnarok" | "custom";
export type TvPresetKey = Exclude<TvThemeKey, "custom">;
/** ลวดลายประดับการ์ด (11 แบบ) */
export type TvDeco = "none" | "leftbar" | "sheen" | "brackets" | "arcs" | "rivets" | "stitch" | "glowline" | "ornate" | "inner" | "sparkle";
export type TvPattern = "none" | "dots" | "grid" | "lines" | "diag" | "stars";
export type TvBorderStyle = "solid" | "dashed" | "double";
/** สไตล์นับถอยหลังเปลี่ยนจอ (หัวจอกลาง) */
export type TvCdStyle = "digits" | "hourglass" | "ring" | "flip";
/** ภาพพื้นหลังของเรา (r2 key จากระบบอัปรูปกลาง หรือลิงก์ https) */
export type TvThemeImage = { src: string; fit: "cover" | "contain" | "tile"; opacity: number; blur: number };

/** ค่าที่กำหนดหน้าตาธีม 1 ชุด (สีเป็น #rrggbb เท่านั้น) */
export type TvThemeSeed = {
  dark: boolean;
  /** พื้นจอ · bg2 = สีที่ 2 ไล่เฉด ("" = สีเดียว) */
  bg: string; bg2: string; pattern: TvPattern;
  /** การ์ด · cardAlpha 40–100 (% ทึบ) */
  card: string; cardAlpha: number;
  text: string; sub: string; accent: string;
  /** ขอบการ์ด · borderW 0–6 */
  border: string; borderW: number; borderStyle: TvBorderStyle;
  /** การ์ดเรืองแสง (เงาสีหลักรอบการ์ด) */
  glow: boolean;
  /** ฟอนต์ ("" = ฟอนต์ปกติ · "serif" = ตัวมีเชิง · อื่น ๆ = ชื่อ Google Font) · mono = ตัวเลขแบบจอดิจิทัล */
  font: string; mono: boolean;
  /** ความโค้งมุมการ์ด (px บนจอ 1920) 0–48 */
  radius: number;
  deco: TvDeco;
  image: TvThemeImage | null;
};
export type TvCustomTheme = TvThemeSeed & { base: TvPresetKey };

export const TV_DECOS: [TvDeco, string][] = [
  ["none", "ไม่มี"], ["leftbar", "แถบสีด้านซ้าย"], ["sheen", "เงาเฉียง"], ["brackets", "มุมวงเล็บ"], ["arcs", "ซุ้มโค้ง"], ["rivets", "หมุด"],
  ["stitch", "ตะเข็บ"], ["glowline", "เส้นเรืองแสง"], ["ornate", "ลายประดับ"], ["inner", "ขอบใน"], ["sparkle", "ประกาย"],
];
export const TV_PATTERNS: [TvPattern, string][] = [["none", "ไม่มี"], ["dots", "จุด"], ["grid", "ตาราง"], ["lines", "เส้นนอน"], ["diag", "เส้นเฉียง"], ["stars", "ดาว"]];
export const TV_BORDER_STYLES: [TvBorderStyle, string][] = [["solid", "เส้นเดียว"], ["dashed", "เส้นประ"], ["double", "เส้นคู่"]];
export const TV_CD_STYLES: [TvCdStyle, string, string][] = [["digits", "ตัวเลข", "12 วิ"], ["hourglass", "นาฬิกาทราย", "⧗ 12"], ["ring", "วงแหวน", "◔ 12"], ["flip", "ป้ายพลิก", "▮1▮2"]];

const S = (o: Partial<TvThemeSeed> & Pick<TvThemeSeed, "dark" | "bg" | "card" | "text" | "sub" | "accent" | "border">): TvThemeSeed => ({
  bg2: "", pattern: "none", cardAlpha: 100, borderW: 1, borderStyle: "solid", glow: false, font: "", mono: false, radius: 20, deco: "none", image: null, ...o,
});

/** ธีมสำเร็จรูป 10 แบบ — classic/digital ใช้ชุดสีเดิมของระบบ (LEGACY_PAL ใน screen.tsx) seed มีไว้ทำตัวอย่าง/ธีมประกาศ/ตั้งต้นแต่งเอง */
export const TV_THEMES: Record<TvPresetKey, { label: string; hint: string; seed: TvThemeSeed }> = {
  classic: { label: "ขาวสะอาด", hint: "กล่องขาวบนพื้นเทา (แบบเดิม)", seed: S({ dark: false, bg: "#e2e8f0", card: "#ffffff", text: "#0f172a", sub: "#64748b", accent: "#2563eb", border: "#e2e8f0", borderW: 0, radius: 24 }) },
  minimal: { label: "มินิมอล", hint: "เรียบ ขอบบาง ตัวเลขเด่น", seed: S({ dark: false, bg: "#fafafa", card: "#ffffff", text: "#18181b", sub: "#52525b", accent: "#18181b", border: "#e4e4e7", radius: 8, deco: "leftbar" }) },
  digital: { label: "มืดทันสมัย", hint: "พื้นมืด เส้นฟ้า แบบจอควบคุม (แบบเดิม)", seed: S({ dark: true, bg: "#020617", card: "#0b1626", text: "#e2f3ff", sub: "#94a3b8", accent: "#38bdf8", border: "#1e4a66", borderW: 2, mono: true, radius: 24 }) },
  fantasy: { label: "แฟนตาซี", hint: "ม่วงเวทมนตร์ ซุ้มโค้ง", seed: S({ dark: true, bg: "#1e1038", bg2: "#3b1a6b", pattern: "stars", card: "#2a1b4d", text: "#f5e9ff", sub: "#c4a8e8", accent: "#c084fc", border: "#7c3aed", borderW: 2, font: "serif", radius: 32, deco: "arcs" }) },
  neon: { label: "นีออน", hint: "ไฟนีออนเรืองแสงบนพื้นดำ", seed: S({ dark: true, bg: "#07000f", pattern: "grid", card: "#12001f", text: "#f5d0fe", sub: "#c084fc", accent: "#22d3ee", border: "#22d3ee", borderW: 2, glow: true, mono: true, radius: 12, deco: "glowline" }) },
  leather: { label: "หนังสีน้ำตาล", hint: "หนังน้ำตาล ตะเข็บ", seed: S({ dark: true, bg: "#26160d", pattern: "diag", card: "#3b2417", text: "#f3e3cf", sub: "#c9a98a", accent: "#d6a35c", border: "#8b5a2b", borderW: 2, borderStyle: "dashed", radius: 12, deco: "stitch" }) },
  vintage: { label: "วินเทจ", hint: "กระดาษเก่า ขอบคู่ ตัวมีเชิง", seed: S({ dark: false, bg: "#e8d9b5", card: "#f3e6c8", text: "#4a3320", sub: "#7a5c3d", accent: "#8b5e2b", border: "#8b5e2b", borderW: 4, borderStyle: "double", font: "serif", radius: 4, deco: "ornate" }) },
  pixie: { label: "พิกซี่ฝันหวาน", hint: "ชมพูหวาน ดรีมมี่ ประกาย", seed: S({ dark: false, bg: "#fff8fc", bg2: "#fce7f3", pattern: "dots", card: "#fff1f8", text: "#6b2f5c", sub: "#9d5a87", accent: "#db2777", border: "#f9a8d4", borderW: 2, radius: 40, deco: "sparkle" }) },
  space: { label: "อวกาศ", hint: "ฟ้าลึก แสงเฉียง ดาวระยิบ (แนวสีเท่านั้น)", seed: S({ dark: true, bg: "#040b1a", bg2: "#0b2a3a", pattern: "stars", card: "#0c2233", text: "#e0fbff", sub: "#7fb7c2", accent: "#2dd4bf", border: "#155e75", radius: 28, deco: "sheen" }) },
  ragnarok: { label: "แร็กนาร็อก", hint: "กระดาษโบราณ ขอบทอง (แนวสีเท่านั้น)", seed: S({ dark: false, bg: "#d9c48c", card: "#e9d8a6", text: "#3b2a14", sub: "#6b4f26", accent: "#9a6b1f", border: "#6b4a1b", borderW: 4, borderStyle: "double", font: "serif", radius: 8, deco: "brackets" }) },
};
export const TV_THEME_KEYS = Object.keys(TV_THEMES) as TvPresetKey[];
/** ธีมเดิมของระบบ — วาดด้วยชุดสีเดิมทุกพิกเซล (ไม่คำนวณจาก seed) */
export const isLegacyTheme = (k: TvThemeKey): k is "classic" | "digital" => k === "classic" || k === "digital";
export const themeLabel = (k: TvThemeKey) => (k === "custom" ? "ธีมแต่งเอง" : TV_THEMES[k]?.label ?? k);

export const DEFAULT_CUSTOM_THEME: TvCustomTheme = { base: "digital", ...TV_THEMES.digital.seed };

// ── สี ──
const HEX = /^#[0-9a-f]{6}$/i;
export function normHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  if (HEX.test(t)) return t;
  const m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(t);
  return m ? `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`.toLowerCase() : HEX.test(`#${t}`) ? `#${t}` : null;
}
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const toHex = (c: [number, number, number]) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")}`;
/** ผสมสี a → b ตามสัดส่วน t (0 = a · 1 = b) */
export const mixHex = (a: string, b: string, t: number): string => { const x = rgb(a), y = rgb(b); return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]); };
export const rgba = (hex: string, a: number) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${Math.round(a * 100) / 100})`; };
function lum(hex: string): number {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const [r, g, b] = rgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** อัตราความต่างสี WCAG (1–21) */
export function contrastRatio(a: string, b: string): number {
  const x = lum(a), y = lum(b);
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
}
/** สีตัวอักษรที่อ่านออกบนพื้นนี้ (ดำ/ขาว) */
export const readableOn = (bg: string) => (contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#0f172a") ? "#ffffff" : "#0f172a");
/** สีการ์ดที่ตาเห็นจริง (การ์ดโปร่ง = ผสมกับพื้น) */
export const effectiveCard = (s: Pick<TvThemeSeed, "card" | "cardAlpha" | "bg">) => mixHex(s.bg, s.card, Math.max(0, Math.min(100, s.cardAlpha)) / 100);
/** แถบหัวจอ: ธีมมืด = พื้นเข้มกว่าการ์ด · ธีมสว่าง = สีหลักเข้ม (ตัวหนังสือขาว) */
export const headColorOf = (s: TvThemeSeed) => (s.dark ? mixHex(s.card, "#000000", 0.25) : mixHex(s.accent, "#000000", 0.55));

// ── ตรวจความชัดตัวอักษร ──
export type TvContrastIssue = { key: "text" | "sub" | "head" | "accent"; label: string; ratio: number; need: number };
/** จุดที่ตัวอักษรอ่านยาก (ตัวหลัก ≥ 4.5 · ตัวรอง/ตัวเลขสีหลัก ≥ 3) — ว่าง = ผ่าน */
export function themeContrastIssues(s: TvThemeSeed): TvContrastIssue[] {
  const card = effectiveCard(s), head = headColorOf(s), headText = s.dark ? s.text : "#ffffff";
  const out: TvContrastIssue[] = [];
  const chk = (key: TvContrastIssue["key"], label: string, a: string, b: string, need: number) => { const r = contrastRatio(a, b); if (r < need) out.push({ key, label, ratio: r, need }); };
  chk("text", "ตัวหนังสือหลักบนการ์ด", s.text, card, 4.5);
  chk("sub", "ตัวหนังสือรองบนการ์ด", s.sub, card, 3);
  chk("accent", "ตัวเลขสีหลักบนการ์ด", s.accent, card, 3);
  chk("head", "ตัวหนังสือบนหัวจอ", headText, head, 4.5);
  return out;
}
/** ขยับสีทีละนิดจนผ่านเกณฑ์ (เข้มขึ้นบนพื้นสว่าง · สว่างขึ้นบนพื้นมืด) */
function pushUntil(color: string, bg: string, need: number): string {
  const target = readableOn(bg) === "#ffffff" ? "#ffffff" : "#000000";
  let c = color;
  for (let i = 1; i <= 20 && contrastRatio(c, bg) < need; i++) c = mixHex(color, target, i / 20);
  return c;
}
/** ปุ่มช่วยปรับ: แก้เฉพาะสีที่ไม่ผ่าน (สีหลักของหัวจอสว่าง = เข้มขึ้นจนตัวขาวอ่านออก) */
export function fixThemeContrast<T extends TvThemeSeed>(s: T): T {
  const card = effectiveCard(s);
  const out = { ...s, text: pushUntil(s.text, card, 4.5), sub: pushUntil(s.sub, card, 3), accent: pushUntil(s.accent, card, 3) };
  if (!out.dark) for (let i = 0; i < 20 && contrastRatio("#ffffff", headColorOf(out)) < 4.5; i++) out.accent = mixHex(out.accent, "#000000", 0.08);
  else if (contrastRatio(out.text, headColorOf(out)) < 4.5) out.text = pushUntil(out.text, headColorOf(out), 4.5);
  return out;
}

/** สุ่มชุดสี (ปุ่ม "สุ่มสี" ในธีมแต่งเอง) — r = 0..1 (ส่งจาก Math.random) */
export function randomThemeColors(r: () => number, dark: boolean): Pick<TvThemeSeed, "bg" | "bg2" | "card" | "text" | "sub" | "accent" | "border"> {
  const hsl = (h: number, s: number, l: number): string => {
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
  };
  const h = Math.floor(r() * 360), h2 = (h + 30 + Math.floor(r() * 150)) % 360;
  const seed = dark
    ? { bg: hsl(h, 0.45, 0.07), bg2: hsl(h2, 0.45, 0.14), card: hsl(h, 0.35, 0.13), text: hsl(h, 0.3, 0.94), sub: hsl(h, 0.2, 0.7), accent: hsl(h2, 0.8, 0.62), border: hsl(h2, 0.5, 0.35) }
    : { bg: hsl(h, 0.35, 0.93), bg2: hsl(h2, 0.4, 0.88), card: hsl(h, 0.4, 0.99), text: hsl(h, 0.45, 0.14), sub: hsl(h, 0.2, 0.4), accent: hsl(h2, 0.7, 0.4), border: hsl(h, 0.25, 0.82) };
  return seed;
}

// ── ทำความสะอาดค่าที่บันทึก ──
const clampI = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pick = <T extends string>(v: unknown, list: readonly (readonly [T, ...unknown[]])[], d: T): T => (list.some(([k]) => k === v) ? (v as T) : d);
export const isThemeKey = (v: unknown): v is TvThemeKey => v === "custom" || (typeof v === "string" && v in TV_THEMES);
export const cleanThemeKey = (v: unknown, d: TvThemeKey): TvThemeKey => (isThemeKey(v) ? v : d);
export const cleanDeco = (v: unknown): TvDeco | "auto" => (v === "auto" ? "auto" : pick(v, TV_DECOS, "none"));
export const cleanCdStyle = (v: unknown): TvCdStyle => pick(v, TV_CD_STYLES, "digits");
const cleanFont = (v: unknown) => (typeof v === "string" ? v.replace(/[^\w\s-]/g, "").trim().slice(0, 60) : "");
function cleanImage(v: unknown): TvThemeImage | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const src = typeof o.src === "string" ? o.src.trim().slice(0, 600) : "";
  // r2 key (ไม่มีช่องว่าง/โปรโตคอล) หรือ https:// เท่านั้น
  if (!src || /\s/.test(src) || (/^[a-z]+:/i.test(src) && !/^https:\/\//i.test(src))) return null;
  return { src, fit: o.fit === "contain" ? "contain" : o.fit === "tile" ? "tile" : "cover", opacity: clampI(o.opacity, 5, 100, 100), blur: clampI(o.blur, 0, 20, 0) };
}
export function cleanCustomTheme(v: unknown): TvCustomTheme {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const base: TvPresetKey = typeof o.base === "string" && o.base in TV_THEMES ? (o.base as TvPresetKey) : DEFAULT_CUSTOM_THEME.base;
  const d = TV_THEMES[base].seed;
  const c = (k: keyof TvThemeSeed) => normHex(o[k]) ?? (d[k] as string);
  return {
    base, dark: typeof o.dark === "boolean" ? o.dark : d.dark,
    bg: c("bg"), bg2: o.bg2 === "" ? "" : normHex(o.bg2) ?? d.bg2, pattern: pick(o.pattern, TV_PATTERNS, d.pattern),
    card: c("card"), cardAlpha: clampI(o.cardAlpha, 40, 100, d.cardAlpha),
    text: c("text"), sub: c("sub"), accent: c("accent"),
    border: c("border"), borderW: clampI(o.borderW, 0, 6, d.borderW), borderStyle: pick(o.borderStyle, TV_BORDER_STYLES, d.borderStyle),
    glow: typeof o.glow === "boolean" ? o.glow : d.glow,
    font: o.font === undefined ? d.font : cleanFont(o.font), mono: typeof o.mono === "boolean" ? o.mono : d.mono,
    radius: clampI(o.radius, 0, 48, d.radius), deco: pick(o.deco, TV_DECOS, d.deco),
    image: o.image === undefined ? d.image : cleanImage(o.image),
  };
}
/** ค่าของธีมที่เลือก (custom = ค่าที่แต่งเอง) */
export const seedOf = (k: TvThemeKey, custom?: TvCustomTheme | null): TvThemeSeed => (k === "custom" ? custom ?? DEFAULT_CUSTOM_THEME : TV_THEMES[k].seed);
/** CSS font-family ของธีม (undefined = ฟอนต์ปกติ) */
export const themeFontFamily = (font: string): string | undefined => (!font ? undefined : font === "serif" ? "Georgia, 'Noto Serif Thai', serif" : `"${font}", sans-serif`);
/** ฟอนต์ที่ต้องโหลดจาก Google (ทีวีโหลดเอง) */
export const themeGoogleFont = (font: string): string | null => (font && font !== "serif" ? font : null);
