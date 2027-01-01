/**
 * ที่อยู่เว็บ ERP ตัวกลาง (lib/app-url) — ย้ายโดเมนไป isgtrading.com 2026-12-01
 * กันไม่ให้ไฟล์อื่นกลับไปเขียนที่อยู่เว็บเองอีก (ตอนย้ายต้องไล่แก้ 15 จุด)
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { absoluteUrl, appBaseUrl, APP_URL_DEFAULT, APP_URL_LEGACY, platformOAuthBaseUrl } from "@/lib/app-url";

afterEach(() => vi.unstubAllEnvs());

describe("appBaseUrl", () => {
  it("ไม่ตั้ง env = โดเมนหลัก isgtrading.com", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", ""); vi.stubEnv("APP_BASE_URL", "");
    expect(appBaseUrl()).toBe("https://isgtrading.com");
    expect(APP_URL_DEFAULT).toBe("https://isgtrading.com");
  });
  it("env ชนะ + ตัด / ท้าย", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test/");
    expect(appBaseUrl()).toBe("https://example.test");
    expect(absoluteUrl("/tasks?task=1")).toBe("https://example.test/tasks?task=1");
    expect(absoluteUrl("https://x.y/z")).toBe("https://x.y/z");
  });
});

describe("platformOAuthBaseUrl (ปุ่มเชื่อมร้าน)", () => {
  it("ค่าเริ่ม = โดเมนหลัก (เจ้าของแก้หน้าแอป Shopee/Lazada/TikTok/Meta ครบแล้ว 2026-12-01)", () => {
    vi.stubEnv("PLATFORM_OAUTH_BASE_URL", "");
    expect(platformOAuthBaseUrl()).toBe(APP_URL_DEFAULT);
  });
  it("ย้อนกลับได้ด้วย env = ที่อยู่เดิม", () => {
    vi.stubEnv("PLATFORM_OAUTH_BASE_URL", APP_URL_LEGACY);
    expect(platformOAuthBaseUrl()).toBe(APP_URL_LEGACY);
  });
  it("ตั้ง PLATFORM_OAUTH_BASE_URL = ใช้ค่านั้น", () => {
    vi.stubEnv("PLATFORM_OAUTH_BASE_URL", "https://isgtrading.com/");
    expect(platformOAuthBaseUrl()).toBe("https://isgtrading.com");
  });
});

describe("ห้ามเขียนที่อยู่เว็บเองนอก lib/app-url", () => {
  // ยกเว้น: ตัวกลางเอง · ตัววัดความเร็ว (วัดที่อยู่เดิมต่อ ไม่ให้เส้นฐานเพี้ยน) · เทสต์
  const ALLOW = new Set(["lib/app-url.ts", "lib/perf-check.ts"]);
  const root = path.resolve(__dirname, "../..");
  const walk = (dir: string, out: string[] = []): string[] => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "__tests__" || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
    }
    return out;
  };
  it("ไม่มีไฟล์ไหนเขียน erp-platform-playground.vercel.app / isgtrading.com เอง", () => {
    const bad = ["app", "lib", "components"].flatMap((d) => walk(path.join(root, d)))
      .map((f) => path.relative(root, f).replace(/\\/g, "/"))
      .filter((rel) => !ALLOW.has(rel))
      .filter((rel) => /["'`]https:\/\/(erp-platform-playground\.vercel\.app|isgtrading\.com)/.test(fs.readFileSync(path.join(root, rel), "utf8")));
    expect(bad).toEqual([]);
  });
});
