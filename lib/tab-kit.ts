// ============================================================
// หน้าตาแท็บกลาง (TabKit) — ใช้กับ ScrollTabs แบบส่งรายการแท็บ (items) + พรีวิวในตัวออกแบบธีม
//   เจ้าของเลือก 2026-12-02: ตั้งในหน้าออกแบบธีม (/admin/themes › ชิ้นส่วน › แท็บ)
//   ค่าเริ่มต้น = เม็ดยา สีม่วง #7c3aed มุม 20px · มือถือรวมเป็นปุ่มเมนู
//   ลำดับค่า: ธีม (ติ๊ก "ตั้งหน้าตาแท็บเอง") > ค่าที่หน้าส่งมา > ค่าเริ่มต้น
// ไฟล์ pure — เทสต์ lib/__tests__/tab-kit.test.ts
// ============================================================
import type { CSSProperties } from "react";

export const TAB_STYLES = ["pill", "underline", "segment", "steps", "card"] as const;
export type TabStyle = (typeof TAB_STYLES)[number];
export type TabSize = "sm" | "md" | "lg";
export type TabMobile = "scroll" | "menu";

export type TabKit = {
  style: TabStyle;
  /** สีแท็บที่เลือก (#rrggbb) */
  color: string;
  size: TabSize;
  radius: number;   // 0–20
  gap: number;      // 0–12
  icons: boolean;   // โชว์ไอคอน (ถ้าหน้าส่งมา)
  numbers: boolean; // โชว์เลขขั้นตอน
  counts: boolean;  // โชว์ป้ายตัวเลข
  mobile: TabMobile;
};

export const DEFAULT_TAB_KIT: TabKit = {
  style: "pill", color: "#7c3aed", size: "md", radius: 20, gap: 6, icons: true, numbers: true, counts: true, mobile: "menu",
};

/** ค่าที่เก็บในธีม (chrome.tabs) — สีเป็น "primary"/"accent" (ตามสีธีม) หรือ #hex */
export type ThemeTabs = Omit<TabKit, "color"> & { custom: boolean; color: string };
export const DEFAULT_THEME_TABS: ThemeTabs = { ...DEFAULT_TAB_KIT, custom: false, color: "primary" };

export const TAB_STYLE_LABEL: Record<TabStyle, string> = {
  pill: "เม็ดยา", underline: "ขีดเส้นใต้", segment: "กล่องติดกัน", steps: "ขั้นตอน", card: "แท็บแฟ้ม",
};
/** แบบเก่า (components.tabs — แท็บที่หน้ายังวาดเอง) ที่ใกล้เคียงแบบใหม่ */
export const LEGACY_TABS: Record<TabStyle, "underline" | "pill" | "box"> = {
  pill: "pill", underline: "underline", segment: "box", steps: "pill", card: "underline",
};

const HEX = /^#[0-9a-fA-F]{6}$/;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);

export function normalizeThemeTabs(raw: unknown): ThemeTabs {
  const r = isObj(raw) ? raw : {};
  const D = DEFAULT_THEME_TABS;
  const color = typeof r.color === "string" && (r.color === "primary" || r.color === "accent" || HEX.test(r.color)) ? r.color : D.color;
  return {
    custom: bool(r.custom, D.custom),
    style: pick(r.style, TAB_STYLES, D.style),
    color,
    size: pick(r.size, ["sm", "md", "lg"] as const, D.size),
    radius: num(r.radius, 0, 20, D.radius),
    gap: num(r.gap, 0, 12, D.gap),
    icons: bool(r.icons, D.icons), numbers: bool(r.numbers, D.numbers), counts: bool(r.counts, D.counts),
    mobile: pick(r.mobile, ["scroll", "menu"] as const, D.mobile),
  };
}

/** ธีม → TabKit จริง (แปลงสี primary/accent เป็น hex) · ไม่ติ๊กตั้งเอง = null (ใช้ค่าของหน้า) */
export function themeTabKit(t: ThemeTabs | null | undefined, primary: string, accent: string): TabKit | null {
  if (!t || !t.custom) return null;
  const { custom: _c, ...rest } = t;
  void _c;
  const color = t.color === "primary" ? primary : t.color === "accent" ? accent : t.color;
  return { ...rest, color: HEX.test(color) ? color : DEFAULT_TAB_KIT.color };
}

/** รวมค่า: ธีม > หน้า > ค่าเริ่ม */
export function resolveTabKit(theme: TabKit | null, page?: Partial<TabKit>): TabKit {
  if (theme) return theme;
  const k = { ...DEFAULT_TAB_KIT };
  if (page) for (const [key, v] of Object.entries(page)) if (v !== undefined) (k as Record<string, unknown>)[key] = v;
  return k;
}

export function tint(hex: string, a: number): string {
  const n = parseInt((HEX.test(hex) ? hex : DEFAULT_TAB_KIT.color).slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export const TAB_SIZE: Record<TabSize, { font: number; padY: number; padX: number; dot: number }> = {
  sm: { font: 12, padY: 4, padX: 9, dot: 16 },
  md: { font: 13, padY: 6, padX: 12, dot: 18 },
  lg: { font: 15, padY: 9, padX: 16, dot: 21 },
};

/** กรอบแถบแท็บ */
export function tabListStyle(k: TabKit): CSSProperties {
  const s: CSSProperties = { gap: k.style === "steps" ? 2 : k.gap };
  if (k.style === "segment") Object.assign(s, { background: "#f1f5f9", borderRadius: k.radius, padding: 3, width: "max-content", maxWidth: "100%" });
  if (k.style === "underline" || k.style === "card") Object.assign(s, { borderBottom: "1px solid #e2e8f0" });
  return s;
}

/** ปุ่มแท็บหนึ่งอัน */
export function tabButtonStyle(k: TabKit, active: boolean): CSSProperties {
  const z = TAB_SIZE[k.size];
  const c = k.color;
  const s: CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", flexShrink: 0,
    fontSize: z.font, lineHeight: 1.3, padding: `${z.padY}px ${z.padX}px`,
    color: active ? c : "#475569", fontWeight: active ? 600 : 400, background: "transparent", border: "1px solid transparent",
  };
  switch (k.style) {
    case "pill":
      Object.assign(s, { borderRadius: k.radius, borderColor: active ? tint(c, 0.45) : "#e2e8f0", background: active ? tint(c, 0.12) : "#ffffff" });
      break;
    case "underline":
      Object.assign(s, { borderRadius: 0, borderWidth: "0 0 2px 0", borderColor: active ? c : "transparent", marginBottom: -1 });
      break;
    case "segment":
      Object.assign(s, { borderRadius: Math.max(0, k.radius - 3), background: active ? "#ffffff" : "transparent", boxShadow: active ? "0 1px 2px rgba(15,23,42,.14)" : undefined });
      break;
    case "steps":
      Object.assign(s, { borderRadius: k.radius, background: active ? tint(c, 0.1) : "transparent" });
      break;
    case "card":
      Object.assign(s, {
        borderRadius: `${k.radius}px ${k.radius}px 0 0`, borderColor: active ? "#e2e8f0" : "transparent",
        borderBottomColor: active ? "#ffffff" : "transparent", background: active ? "#ffffff" : "transparent", marginBottom: -1,
      });
      break;
  }
  return s;
}

/** วงกลมเลขขั้นตอน */
export function tabStepStyle(k: TabKit, active: boolean): CSSProperties {
  const z = TAB_SIZE[k.size];
  return {
    display: "inline-flex", alignItems: "center", justifyContent: "center", width: z.dot, height: z.dot, borderRadius: 999,
    fontSize: 11, fontWeight: 600, background: active ? k.color : "#e2e8f0", color: active ? "#ffffff" : "#475569", flexShrink: 0,
  };
}

/** ป้ายตัวเลข */
export function tabCountStyle(k: TabKit): CSSProperties {
  return { fontSize: 11, lineHeight: "16px", padding: "0 6px", borderRadius: 999, background: tint(k.color, 0.14), color: k.color, fontWeight: 600 };
}
