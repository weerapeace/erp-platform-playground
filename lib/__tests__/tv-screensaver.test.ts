import { describe, it, expect } from "vitest";
import { isOlderVersion, isScreensaverAgent, parseScreensaverLatest, screensaverVersionOf } from "@/lib/tv-dashboard";

describe("isScreensaverAgent — มินิพีซีที่รันโปรแกรมสกรีนเซฟเวอร์ (ไม่นับว่าทีวีหลุด)", () => {
  it("เจอป้ายของโปรแกรม", () => {
    expect(isScreensaverAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Electron/33 Safari/537.36 ERPScreensaver/1.0.0")).toBe(true);
  });
  it("ทีวี/เบราว์เซอร์ธรรมดา = ไม่ใช่", () => {
    expect(isScreensaverAgent("Mozilla/5.0 (Linux; Android 9; MIBOX4 Build/PI) Chrome/120")).toBe(false);
    expect(isScreensaverAgent("ERPScreensaver")).toBe(false);
    expect(isScreensaverAgent(null)).toBe(false);
    expect(isScreensaverAgent(undefined)).toBe(false);
  });
});

describe("รุ่นโปรแกรมสกรีนเซฟเวอร์ (ชิป มีรุ่นใหม่ · ปุ่มโหลด)", () => {
  it("อ่านเลขรุ่นจาก user agent", () => {
    expect(screensaverVersionOf("Mozilla/5.0 Electron/33 ERPScreensaver/1.0.1")).toBe("1.0.1");
    expect(screensaverVersionOf("Mozilla/5.0 (Linux; Android 9; MIBOX4)")).toBeNull();
    expect(screensaverVersionOf(null)).toBeNull();
  });
  it("เทียบรุ่นทีละตัวเลข", () => {
    expect(isOlderVersion("1.0.0", "1.0.1")).toBe(true);
    expect(isOlderVersion("1.0.9", "1.0.10")).toBe(true);
    expect(isOlderVersion("1.0.1", "1.0.1")).toBe(false);
    expect(isOlderVersion("1.1.0", "1.0.9")).toBe(false);
    expect(isOlderVersion(null, "1.0.1")).toBe(false);
    expect(isOlderVersion("x", "1.0.1")).toBe(false);
  });
  it("แกะ latest.yml ของ electron-updater", () => {
    const yml = "version: 1.0.1\nfiles:\n  - url: ERPScreensaver-Setup-1.0.1.exe\n    sha512: abc==\n    size: 81971045\npath: ERPScreensaver-Setup-1.0.1.exe\nreleaseDate: '2026-12-12T14:12:25.000Z'\n";
    expect(parseScreensaverLatest(yml, "https://img.example.dev/")).toEqual({
      version: "1.0.1", file: "ERPScreensaver-Setup-1.0.1.exe", size: 81971045,
      url: "https://img.example.dev/dl/erp-screensaver/ERPScreensaver-Setup-1.0.1.exe",
    });
    expect(parseScreensaverLatest("<html>not found</html>", "https://x")).toBeNull();
    expect(parseScreensaverLatest("version: 1.0.1\npath: ../evil.exe\n", "https://x")).toBeNull();
  });
});
