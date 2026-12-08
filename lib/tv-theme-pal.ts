/**
 * 🎨 ชุดสีที่จอทีวีวาดจริง (Pal) จากธีม — ของกลางของ components/tv-dashboard (screen · top-bar · overlays · หน้าตั้งค่า)
 *   classic / digital = ชุดสีเดิมทุกพิกเซล (LEGACY_PAL ย้ายมาจาก screen.tsx เดิม) · ธีมอื่น = คำนวณจาก seed (lib/tv-themes)
 *   skin = หน้าตาการ์ด (มุมโค้ง/ขอบ/ลวดลาย/เรืองแสง) + พื้นจอ (ไล่เฉด/ลาย/ภาพ) + ฟอนต์
 *   ไม่มี React component ในไฟล์นี้ (มีแค่ type CSSProperties) — เทสต์ได้
 */
import type { CSSProperties } from "react";
import type { StatusTone } from "@/lib/dept-status";
import type { TvAnnEnter, TvAnnLoop, TvAnnTheme, TvColor, TvLookFlags } from "@/lib/tv-dashboard";
import {
  effectiveCard, headColorOf, isLegacyTheme, mixHex, readableOn, rgba, seedOf, themeFontFamily, TV_THEMES,
  type TvCustomTheme, type TvDeco, type TvThemeImage, type TvThemeKey, type TvThemeSeed,
} from "@/lib/tv-themes";

type Pair = [bg: string, fg: string];
export type TvSkin = {
  dark: boolean;
  /** มุมโค้งการ์ด (px บนจอ 1920) */
  radius: number;
  /** สไตล์เพิ่มของการ์ดปกติ (ไม่ใช้ตอนกล่องแดง) — ขอบ · ลวดลาย · เรืองแสง */
  card: CSSProperties;
  /** CSS font-family ของธีม (undefined = ปกติ) · googleFont = ชื่อที่ทีวีต้องโหลด */
  font?: string;
  googleFont: string | null;
  /** พื้นจอ (สี + ไล่เฉด + ลาย) · image = ภาพพื้นหลังของเรา (วาดเป็นชั้นแยก) */
  backdrop: CSSProperties;
  image: TvThemeImage | null;
};
export type TvPal = {
  page: string; head: string; headText: string; headSub: string; headLine: string | null;
  card: string; cardBorder: string | null; cardTitle: string; text: string; sub: string;
  row: string; rowLate: string; muted: string; ok: string; thumbBg: string; thumbIcon: string; bar: string;
  pill: Record<StatusTone, Pair>; due: { late: string; today: string; soon: string; far: string; none: string };
  accent: Record<TvColor, string>; calToday: Pair; calItem: string; calEmpty: string;
  readyOk: string; readyNot: string; readyOkLabel: string; readyNotLabel: string; readyNote: string;
  lateStrip: Pair; ticker: string; mono: boolean;
  skin: TvSkin;
};

const LEGACY_SKIN = (dark: boolean, page: string): TvSkin => ({ dark, radius: 24, card: {}, googleFont: null, backdrop: { background: page }, image: null });
/** ชุดสีเดิมของระบบ (ก่อนมีธีม) — ห้ามแก้ค่า: เจ้าของต้องการให้ ขาวสะอาด/มืดทันสมัย หน้าตาเหมือนเดิม */
export const LEGACY_PAL: Record<"classic" | "digital", TvPal> = {
  classic: {
    page: "#e2e8f0", head: "#0f172a", headText: "#ffffff", headSub: "#cbd5e1", headLine: null,
    card: "#ffffff", cardBorder: null, cardTitle: "#64748b", text: "#0f172a", sub: "#64748b",
    row: "#f8fafc", rowLate: "#fef2f2", muted: "#94a3b8", ok: "#059669", thumbBg: "#e2e8f0", thumbIcon: "#94a3b8", bar: "#3b82f6",
    pill: { neutral: ["#f1f5f9", "#334155"], info: ["#dbeafe", "#1e40af"], warning: ["#fef3c7", "#78350f"], success: ["#d1fae5", "#065f46"], danger: ["#fee2e2", "#991b1b"], muted: ["#f1f5f9", "#64748b"] },
    due: { late: "#dc2626", today: "#1d4ed8", soon: "#b45309", far: "#475569", none: "#94a3b8" },
    accent: { blue: "#2563eb", green: "#059669", amber: "#d97706", purple: "#7c3aed", slate: "#334155" },
    calToday: ["#2563eb", "#ffffff"], calItem: "#fffbeb", calEmpty: "#f8fafc",
    readyOk: "#ecfdf5", readyNot: "#fffbeb", readyOkLabel: "#047857", readyNotLabel: "#b45309", readyNote: "#92400e",
    lateStrip: ["#dc2626", "#ffffff"], ticker: "#dc2626", mono: false,
    skin: LEGACY_SKIN(false, "#e2e8f0"),
  },
  digital: {
    page: "#020617", head: "#0b1220", headText: "#e0f2fe", headSub: "#7dd3fc", headLine: "#0ea5e9",
    card: "#0b1626", cardBorder: "rgba(56,189,248,0.35)", cardTitle: "#7dd3fc", text: "#e2f3ff", sub: "#94a3b8",
    row: "rgba(148,163,184,0.10)", rowLate: "rgba(239,68,68,0.22)", muted: "#64748b", ok: "#34d399", thumbBg: "rgba(148,163,184,0.16)", thumbIcon: "#64748b", bar: "#22d3ee",
    pill: { neutral: ["#334155", "#f1f5f9"], info: ["#0c4a6e", "#bae6fd"], warning: ["#78350f", "#fde68a"], success: ["#064e3b", "#a7f3d0"], danger: ["#7f1d1d", "#fecaca"], muted: ["#1e293b", "#94a3b8"] },
    due: { late: "#f87171", today: "#7dd3fc", soon: "#fcd34d", far: "#cbd5e1", none: "#64748b" },
    accent: { blue: "#38bdf8", green: "#34d399", amber: "#fbbf24", purple: "#a78bfa", slate: "#e2e8f0" },
    calToday: ["#0284c7", "#ffffff"], calItem: "rgba(245,158,11,0.18)", calEmpty: "rgba(148,163,184,0.08)",
    readyOk: "rgba(16,185,129,0.16)", readyNot: "rgba(245,158,11,0.16)", readyOkLabel: "#6ee7b7", readyNotLabel: "#fcd34d", readyNote: "#fde68a",
    lateStrip: ["#b91c1c", "#ffffff"], ticker: "#991b1b", mono: true,
    skin: LEGACY_SKIN(true, "#020617"),
  },
};

/** ลายพื้นจอ (gradient ธรรมดา — กล่องทีวีเก่ารองรับ) */
function patternLayers(s: TvThemeSeed): { image: string; size: string; position: string } | null {
  const c = rgba(s.text, s.dark ? 0.08 : 0.06);
  switch (s.pattern) {
    case "dots": return { image: `radial-gradient(${rgba(s.text, s.dark ? 0.16 : 0.12)} 2px, transparent 3px)`, size: "36px 36px", position: "0 0" };
    case "grid": return { image: `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`, size: "60px 60px, 60px 60px", position: "0 0, 0 0" };
    case "lines": return { image: `repeating-linear-gradient(0deg, ${c}, ${c} 1px, transparent 1px, transparent 28px)`, size: "auto", position: "0 0" };
    case "diag": return { image: `repeating-linear-gradient(45deg, ${c}, ${c} 2px, transparent 2px, transparent 22px)`, size: "auto", position: "0 0" };
    case "stars": return { image: `radial-gradient(${rgba(s.text, 0.5)} 1.5px, transparent 2.5px), radial-gradient(${rgba(s.text, 0.3)} 1px, transparent 2px)`, size: "140px 140px, 90px 90px", position: "0 0, 45px 60px" };
    default: return null;
  }
}
/** พื้นจอ: สี → ไล่เฉด → ลาย (ลายอยู่บนสุด) */
export function backdropStyle(s: TvThemeSeed): CSSProperties {
  const pat = patternLayers(s);
  const grad = s.bg2 ? `linear-gradient(160deg, ${s.bg}, ${s.bg2})` : null;
  const layers = [pat?.image, grad].filter(Boolean) as string[];
  if (!layers.length) return { background: s.bg };
  return {
    backgroundColor: s.bg,
    backgroundImage: layers.join(", "),
    backgroundSize: [pat?.size, grad ? "100% 100%" : null].filter(Boolean).join(", "),
    backgroundPosition: [pat?.position, grad ? "0 0" : null].filter(Boolean).join(", "),
  };
}

/** ลวดลายประดับการ์ด (ขนาดจอ 1920) → สไตล์ที่ต้องเพิ่ม + เงาที่ต้องต่อกัน */
export function decoStyle(deco: TvDeco, s: TvThemeSeed): { style: CSSProperties; shadows: string[] } {
  const card = effectiveCard(s);
  switch (deco) {
    case "leftbar": return { style: { borderLeft: `10px solid ${s.accent}` }, shadows: [] };
    case "sheen": return { style: { backgroundImage: "linear-gradient(115deg, rgba(255,255,255,0.14), rgba(255,255,255,0) 45%)" }, shadows: [] };
    case "brackets": return { style: { outline: `4px solid ${s.accent}`, outlineOffset: -10 }, shadows: [] };
    case "arcs": return { style: { borderRadius: "44px 44px 16px 16px" }, shadows: [] };
    case "rivets": return { style: {}, shadows: [`inset 0 0 0 6px ${s.border}`, `inset 0 0 0 10px ${card}`] };
    case "stitch": return { style: { outline: `3px dashed ${s.accent}`, outlineOffset: -10 }, shadows: [] };
    case "glowline": return { style: {}, shadows: [`0 0 28px ${rgba(s.accent, 0.47)}`] };
    case "ornate": return { style: {}, shadows: [`inset 0 0 0 4px ${card}`, `inset 0 0 0 6px ${s.border}`] };
    case "inner": return { style: {}, shadows: [`inset 0 0 0 6px ${card}`, `inset 0 0 0 8px ${s.border}`] };
    case "sparkle": return { style: { backgroundImage: "radial-gradient(circle at 92% 14%, rgba(255,255,255,0.75), rgba(255,255,255,0.75) 3px, rgba(255,255,255,0) 5px), radial-gradient(circle at 84% 26%, rgba(255,255,255,0.5), rgba(255,255,255,0) 4px)" }, shadows: [`0 0 24px ${rgba(s.accent, 0.33)}`] };
    default: return { style: {}, shadows: [] };
  }
}

/** สไตล์การ์ด = ขอบ + ลวดลาย + เรืองแสง · base = เงาเดิมของธีม (เช่น เส้นฟ้าในของมืดทันสมัย) */
function cardStyle(s: TvThemeSeed, deco: TvDeco, base: string | null): CSSProperties {
  const d = decoStyle(deco, s);
  const shadows = [...(base ? [base] : []), ...d.shadows, ...(s.glow ? [`0 0 32px ${rgba(s.accent, 0.45)}`] : [])];
  return {
    ...(s.borderW > 0 && !base ? { border: `${s.borderW}px ${s.borderStyle} ${s.border}` } : {}),
    ...d.style,
    ...(shadows.length ? { boxShadow: shadows.join(", ") } : {}),
  };
}

/** ชุดสีจาก seed (ธีมใหม่ทุกแบบ + ธีมแต่งเอง) */
export function buildPal(s: TvThemeSeed, deco: TvDeco): TvPal {
  const base = LEGACY_PAL[s.dark ? "digital" : "classic"];
  const card = effectiveCard(s);
  const head = headColorOf(s);
  return {
    ...base,
    page: s.bg, head, headText: s.dark ? s.text : "#ffffff", headSub: s.dark ? s.accent : mixHex("#ffffff", head, 0.25), headLine: s.dark ? s.accent : null,
    card: s.cardAlpha >= 100 ? s.card : rgba(s.card, s.cardAlpha / 100), cardBorder: null,
    cardTitle: s.dark ? mixHex(s.accent, s.text, 0.35) : s.sub, text: s.text, sub: s.sub,
    row: rgba(s.text, s.dark ? 0.08 : 0.05), muted: mixHex(s.sub, card, 0.3), thumbBg: rgba(s.text, 0.1), thumbIcon: s.sub, bar: s.accent,
    accent: { ...base.accent, blue: s.accent }, calToday: [s.accent, readableOn(s.accent)], calEmpty: rgba(s.text, 0.05),
    mono: s.mono,
    skin: {
      dark: s.dark, radius: s.radius, card: cardStyle(s, deco, null), font: themeFontFamily(s.font), googleFont: s.font && s.font !== "serif" ? s.font : null,
      backdrop: backdropStyle(s), image: s.image,
    },
  };
}

const cache = new Map<string, TvPal>();
/** ชุดสีของธีม (จำไว้ — คำนวณครั้งเดียวต่อชุดค่า) · deco "auto" = ตามธีม */
export function palOf(theme: TvThemeKey, custom?: TvCustomTheme | null, deco: TvDeco | "auto" = "auto"): TvPal {
  if (isLegacyTheme(theme) && deco === "auto") return LEGACY_PAL[theme];
  const key = `${theme}|${deco}|${theme === "custom" ? JSON.stringify(custom ?? null) : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let pal: TvPal;
  if (isLegacyTheme(theme)) {
    // ธีมเดิม + เลือกลวดลายเอง → ชุดสีเดิม + ลวดลาย (คงเส้นฟ้าเดิมของมืดทันสมัย)
    const L = LEGACY_PAL[theme];
    pal = { ...L, skin: { ...L.skin, card: cardStyle(TV_THEMES[theme].seed, deco as TvDeco, L.cardBorder ? `inset 0 0 0 2px ${L.cardBorder}` : null) } };
  } else {
    const s = seedOf(theme, custom);
    pal = buildPal(s, deco === "auto" ? s.deco : deco);
  }
  if (cache.size > 40) cache.clear();
  cache.set(key, pal);
  return pal;
}
export const palForLook = (look: Pick<TvLookFlags, "theme" | "custom" | "deco">): TvPal => palOf(look.theme, look.custom, look.deco ?? "auto");

// ── สีแถบประกาศขึ้นทีวี (ธีมประกาศ · lib/tv-dashboard TvAnnounceStyle) ──
export type TvAnnColors = { bg: string; fg: string; badgeBg: string; badgeFg: string; border: string | null; font?: string; googleFont: string | null };
/** original = แถบส้มเดิม · follow = ตามธีมจอ · อื่น ๆ = ธีมกลางแบบนั้น (custom = ธีมแต่งเองของจอ) */
export function announceColors(theme: TvAnnTheme, look: Pick<TvLookFlags, "theme" | "custom">): TvAnnColors {
  if (theme === "original") return { bg: "#b45309", fg: "#ffffff", badgeBg: "rgba(0,0,0,0.2)", badgeFg: "#ffffff", border: null, googleFont: null };
  const s = theme === "follow" ? seedOf(look.theme, look.custom) : seedOf(theme, look.custom);
  return {
    bg: effectiveCard(s), fg: s.text, badgeBg: s.accent, badgeFg: readableOn(s.accent),
    border: s.borderW > 0 ? `${Math.min(3, s.borderW)}px ${s.borderStyle === "double" && s.borderW < 3 ? "solid" : s.borderStyle} ${s.border}` : null,
    font: themeFontFamily(s.font), googleFont: s.font && s.font !== "serif" ? s.font : null,
  };
}
/** CSS animation ตอนแถบประกาศเข้า (at = ขึ้นบนหัวจอ / แถบล่าง) — keyframes อยู่ใน TV_ANN_KEYFRAMES */
export function announceEnterCss(enter: TvAnnEnter, at: "top" | "bottom", motion: boolean): string | undefined {
  if (!motion || enter === "none") return undefined;
  return { slide: at === "top" ? "tvAnnDown .6s ease-out both" : "tvAnnUp .6s ease-out both", zoom: "tvAnnZoom .55s ease-out both", bounce: "tvAnnBounce .9s ease-out both", fade: "tvAnnFade .8s ease-out both" }[enter];
}
/** ระหว่างค้างจอ (ดีไซน์ LV.tv: lpBlink/lpPulse/lpGlow/lpShake · 1.8 วิ/รอบ เริ่มหลังท่าเข้า .8 วิ)
 *  calmAfter: 0 = ทำตลอด · N = ทำ N วิแรกแล้วหยุด · -1 = ไม่ทำเลย · marquee/none = ไม่มีท่าค้าง (ตัวหนังสือวิ่งแยกใน Ticker)
 *  ระยะสั่น/เรืองแสง ×2 จากดีไซน์ เพราะจอทีวีกว้าง 1920 (ตัวอย่างในดีไซน์กว้างราว 960) */
export function announceLoopCss(loop: TvAnnLoop, calmAfter: number, motion: boolean): string | undefined {
  if (!motion || calmAfter < 0 || loop === "marquee" || loop === "none") return undefined;
  const name = { blink: "tvAnnBlink", pulse: "tvAnnPulse", glow: "tvAnnGlow", shake: "tvAnnShake" }[loop];
  const count = calmAfter > 0 ? Math.max(1, Math.round(calmAfter / 1.8)) : "infinite";
  return `${name} 1.8s ease-in-out .8s ${count}`;
}
/** รวมท่าเข้า + ท่าค้าง เป็นค่า CSS animation เดียว */
export const joinAnim = (...a: (string | undefined)[]): string | undefined => a.filter(Boolean).join(",") || undefined;
/** keyframes ของแถบประกาศ (transform/opacity — กล่องทีวีเก่า · ยกเว้น "เรืองแสง" ใช้ filter) */
export const TV_ANN_KEYFRAMES = "@keyframes tvAnnDown{from{transform:translateY(-110%);opacity:0}to{transform:translateY(0);opacity:1}}@keyframes tvAnnUp{from{transform:translateY(110%);opacity:0}to{transform:translateY(0);opacity:1}}@keyframes tvAnnZoom{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}@keyframes tvAnnBounce{0%{transform:translateY(-60%);opacity:0}55%{transform:translateY(12%);opacity:1}75%{transform:translateY(-5%)}100%{transform:translateY(0)}}@keyframes tvAnnFade{from{opacity:0}to{opacity:1}}"
  + "@keyframes tvAnnBlink{50%{opacity:.45}}@keyframes tvAnnPulse{50%{transform:scale(1.03)}}@keyframes tvAnnGlow{50%{filter:brightness(1.25) drop-shadow(0 0 20px rgba(250,204,21,.9))}}@keyframes tvAnnShake{0%,90%,100%{transform:none}93%{transform:translateX(-8px)}96%{transform:translateX(8px)}}";
