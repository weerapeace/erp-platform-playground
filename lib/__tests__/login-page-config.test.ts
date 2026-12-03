import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_LOGIN_PAGE, DEFAULT_LOGIN_THEME, LOGIN_PAGE_KEY, LOGIN_TEXT_MAX,
  cleanRememberedUser, loginHref, normalizeLoginPageConfig, pickLoginTheme, safeNextPath, textOn,
} from "../login-page-config";
import { DEFAULT_THEME_CONFIG } from "../erp-theme-config";

describe("normalizeLoginPageConfig", () => {
  test("ค่าว่าง/เพี้ยน = ค่าเริ่มต้น", () => {
    expect(normalizeLoginPageConfig(null)).toEqual(DEFAULT_LOGIN_PAGE);
    expect(normalizeLoginPageConfig("x")).toEqual(DEFAULT_LOGIN_PAGE);
    expect(normalizeLoginPageConfig({ title: 5, bgImage: 9 })).toEqual(DEFAULT_LOGIN_PAGE);
  });
  test("ตัดความยาว + ตัดช่องว่าง + ชื่อว่างใช้ค่าเริ่มต้น · ช่องอื่นว่างได้", () => {
    const c = normalizeLoginPageConfig({ title: "   ", subtitle: "", welcome: "  สวัสดี  ", note: "x".repeat(500) });
    expect(c.title).toBe(DEFAULT_LOGIN_PAGE.title);
    expect(c.subtitle).toBe("");
    expect(c.welcome).toBe("สวัสดี");
    expect(c.note.length).toBe(LOGIN_TEXT_MAX.note);
  });
  test("รูปพื้นหลังรับเฉพาะ r2 key ที่ปลอดภัย", () => {
    expect(normalizeLoginPageConfig({ bgImage: "login-bg/a.jpg" }).bgImage).toBe("login-bg/a.jpg");
    expect(normalizeLoginPageConfig({ bgImage: "../etc/passwd" }).bgImage).toBeNull();
    expect(normalizeLoginPageConfig({ bgImage: "https://evil.com/x.jpg" }).bgImage).toBeNull();
    expect(normalizeLoginPageConfig({ bgImage: "a b.jpg" }).bgImage).toBeNull();
  });
});

describe("safeNextPath / loginHref", () => {
  test("กันพาออกนอกเว็บ + กันวนกลับหน้า login", () => {
    for (const bad of [null, "", "https://evil.com", "//evil.com", "/\\evil.com", "/login", "/login?next=/x", "apps"]) expect(safeNextPath(bad)).toBe("/apps");
    expect(safeNextPath("/master/products?tab=2")).toBe("/master/products?tab=2");
  });
  test("หน้าแรก/หน้ารวมแอป = /login เฉย ๆ · หน้าอื่นแนบ next", () => {
    expect(loginHref("/")).toBe("/login");
    expect(loginHref("/apps")).toBe("/login");
    expect(loginHref("/tasks?x=1")).toBe("/login?next=%2Ftasks%3Fx%3D1");
  });
});

describe("pickLoginTheme / textOn", () => {
  test("ไม่มีธีมบริษัท = สีส้มเดิม", () => {
    expect(pickLoginTheme(null)).toEqual(DEFAULT_LOGIN_THEME);
  });
  test("มีธีม = ใช้สีหลัก/สีรองของธีม", () => {
    const t = pickLoginTheme({ ...DEFAULT_THEME_CONFIG, colors: { ...DEFAULT_THEME_CONFIG.colors, primary: "#6d1e3b", accent: "#f5efc6" } });
    expect(t.primary).toBe("#6d1e3b");
    expect(t.accent).toBe("#f5efc6");
    expect(t.fontFamily).toContain("sans-serif");
  });
  test("ตัวหนังสือบนสีเข้ม = ขาว · สีอ่อน = เข้ม", () => {
    expect(textOn("#6d1e3b")).toBe("#ffffff");
    expect(textOn("#f5efc6")).toBe("#0f172a");
    expect(textOn("bad")).toBe("#ffffff");
  });
});

describe("cleanRememberedUser", () => {
  test("รับเฉพาะ username รูปแบบที่ถูก", () => {
    expect(cleanRememberedUser(" Somchai ")).toBe("somchai");
    expect(cleanRememberedUser("ab")).toBeNull();
    expect(cleanRememberedUser("a@b.com")).toBeNull();
    expect(cleanRememberedUser(null)).toBeNull();
  });
});

describe("โครงหน้า login / ด่านหน้าแรก", () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
  test("แก้ค่าได้เฉพาะแอดมิน (key ขึ้นต้น admin_ → /api/ui-config บังคับ admin.users)", () => {
    expect(LOGIN_PAGE_KEY.startsWith("admin_")).toBe(true);
  });
  test("หน้า login ยังมีครบ 4 วิธีเข้า", () => {
    const s = read("app/login/page.tsx");
    for (const fn of ["loginWithMagicLink", "loginWithGoogle", "resetPassword", "internalEmail(", "submitPassword"]) expect(s).toContain(fn);
  });
  test("หน้าแรกกับหน้ารวมแอปใช้ด่านกลาง", () => {
    expect(read("app/page.tsx")).toContain("useRequireLogin");
    expect(read("app/apps/page.tsx")).toContain("useRequireLogin");
  });
  test("API หน้าตาหน้า login ไม่ส่งข้อมูลอื่นนอกจากหน้าตา", () => {
    const s = read("app/api/public/login-page/route.ts");
    expect(s).toContain("normalizeLoginPageConfig");
    expect(s).toContain("pickLoginTheme");
    expect(s).not.toMatch(/from\("(users|erp_users|employees)/);
  });
});
