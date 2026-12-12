import { describe, it, expect } from "vitest";
import { isScreensaverAgent } from "@/lib/tv-dashboard";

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
