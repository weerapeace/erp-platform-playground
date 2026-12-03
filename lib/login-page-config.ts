// ============================================================
// ค่าตั้งหน้าเข้าสู่ระบบ (/login) — ของกลาง · docs/login-page.md
//   แอดมินแก้ได้ที่ /admin/login-page (เก็บใน ui_config key LOGIN_PAGE_KEY · ขึ้นต้น admin_ = แก้ได้เฉพาะ admin.users)
//   หน้า login อ่านผ่าน /api/public/login-page (ไม่ต้องล็อกอิน — ส่งแค่หน้าตา ไม่มีข้อมูลธุรกิจ)
//   pickLoginTheme = เอาเฉพาะสี/ฟอนต์จากธีมบริษัท (lib/erp-theme-config) มาใช้กับหน้า login
// ไฟล์ pure (ไม่มี "use client") — เทสต์ lib/__tests__/login-page-config.test.ts
// ============================================================
import type { ErpThemeConfig } from "./erp-theme-config";
import { fontStack, fontsHref, typographyFonts } from "./erp-theme-fonts";
import { isValidUsername } from "./internal-users";

export const LOGIN_PAGE_KEY = "admin_login_page";
/** ชื่อผู้ใช้ (รหัสพนักงาน) ที่จำไว้ในเครื่องนี้ — ไม่จำ PIN */
export const REMEMBER_USER_KEY = "erp_login_username";
/** วิธีเข้าล่าสุดของเครื่องนี้ ("pin" | "email") */
export const LAST_METHOD_KEY = "erp_login_method";

export type LoginPageConfig = {
  /** รูปพื้นหลัง (r2 key) · null = พื้นสีตามธีม */
  bgImage: string | null;
  /** ชื่อใหญ่บนหน้า */
  title: string;
  /** บรรทัดใต้ชื่อ */
  subtitle: string;
  /** หัวการ์ดฟอร์ม */
  welcome: string;
  /** ข้อความเล็กใต้ฟอร์ม (เช่น ลืม PIN ติดต่อใคร) */
  note: string;
};

export const LOGIN_TEXT_MAX = { title: 40, subtitle: 80, welcome: 40, note: 160 } as const;

export const DEFAULT_LOGIN_PAGE: LoginPageConfig = {
  bgImage: null,
  title: "ISG Trading",
  subtitle: "ระบบงานภายในบริษัท",
  welcome: "ยินดีต้อนรับ",
  note: "ลืม PIN? ติดต่อหัวหน้าหรือแอดมิน",
};

const R2_KEY = /^[a-zA-Z0-9._/-]{1,300}$/;
const text = (v: unknown, max: number, fallback: string): string => {
  if (typeof v !== "string") return fallback;
  const s = v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
  return s;
};

/** กรองค่าที่เก็บไว้/ส่งมา — ค่าเพี้ยนกลับเป็นค่าเริ่มต้น · ช่องข้อความว่างได้ (ยกเว้นชื่อ) */
export function normalizeLoginPageConfig(raw: unknown): LoginPageConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bg = typeof r.bgImage === "string" && R2_KEY.test(r.bgImage) && !r.bgImage.includes("..") ? r.bgImage : null;
  const title = text(r.title, LOGIN_TEXT_MAX.title, DEFAULT_LOGIN_PAGE.title);
  return {
    bgImage: bg,
    title: title || DEFAULT_LOGIN_PAGE.title,
    subtitle: text(r.subtitle, LOGIN_TEXT_MAX.subtitle, DEFAULT_LOGIN_PAGE.subtitle),
    welcome: text(r.welcome, LOGIN_TEXT_MAX.welcome, DEFAULT_LOGIN_PAGE.welcome),
    note: text(r.note, LOGIN_TEXT_MAX.note, DEFAULT_LOGIN_PAGE.note),
  };
}

/** หน้าตาจากธีมบริษัทที่หน้า login ใช้ (เฉพาะสี/ฟอนต์) */
export type LoginTheme = { primary: string; accent: string; fontFamily: string; fontHref: string | null };

/** สีส้มเดิมของระบบ (ยังไม่ตั้งธีมบริษัท) */
export const DEFAULT_LOGIN_THEME: LoginTheme = {
  primary: "#f97316",
  accent: "#f59e0b",
  fontFamily: "'Inter','Noto Sans Thai',system-ui,sans-serif",
  fontHref: null,
};

export function pickLoginTheme(cfg: ErpThemeConfig | null | undefined): LoginTheme {
  if (!cfg) return DEFAULT_LOGIN_THEME;
  const t = cfg.typography;
  return {
    primary: cfg.colors.primary,
    accent: cfg.colors.accent,
    fontFamily: fontStack(t.font, t.latinFont),
    fontHref: fontsHref(typographyFonts(t), [400, 500, 600]),
  };
}

/** สีตัวหนังสือบนพื้นสี (ขาว/ดำ) ให้อ่านออก */
export function textOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.45 ? "#0f172a" : "#ffffff";
}

/** หน้าที่จะไปต่อหลังเข้าระบบ — รับเฉพาะ path ในเว็บ (กันพาออกนอกเว็บ) · หน้า login เองไม่นับ (กันวน) · ไม่มี = /apps */
export function safeNextPath(raw: string | null | undefined): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") && !raw.startsWith("/login") ? raw : "/apps";
}

/** ที่อยู่หน้า login ที่พากลับมาหน้าเดิมหลังเข้าระบบ (หน้าแรก/หน้ารวมแอป = /login เฉย ๆ) */
export function loginHref(path: string): string {
  const p = safeNextPath(path);
  return p === "/apps" || p === "/" ? "/login" : `/login?next=${encodeURIComponent(p)}`;
}

/** username ที่จำไว้ต้องผ่าน isValidUsername (lib/internal-users) — ค่าเพี้ยน = ไม่ใช้ */
export function cleanRememberedUser(v: string | null | undefined): string | null {
  const s = (v ?? "").trim().toLowerCase();
  return isValidUsername(s) ? s : null;
}
