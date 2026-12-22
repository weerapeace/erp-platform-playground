import { describe, expect, it } from "vitest";
import { noteEngraveCheck } from "../order-ops";

// เตือนตัวที่เครื่องสลักทำไม่ได้ จาก "ข้อความลูกค้า" (แบบ A + ข้อ 1-4 · 2026-12-22)
const SP = ["&", ".", "-", "♥", "★"];
describe("noteEngraveCheck", () => {
  it("ข้อความลูกค้ามีตัวที่พิมพ์ไม่ได้ = เตือน + บอกตัว", () => {
    const c = noteEngraveCheck("K'Patty", [], SP);
    expect(c?.bad).toEqual(["'"]);
    expect(c?.fixed).toBeNull();
    expect(c?.msg).toContain("K'Patty");
  });
  it("หัวใจอีโมจิ แนะนำ ♥ แทน", () => {
    const c = noteEngraveCheck("Fa Luke 🤍", [], SP);
    expect(c?.bad).toEqual(["🤍"]);
    expect(c?.suggest).toBe("Fa Luke ♥");
  });
  it("ชื่อในคำสั่งพิมพ์ได้แล้ว = fixed (เลิกเตือน)", () => {
    expect(noteEngraveCheck("K'Patty", ["Kun Patty ♥"], SP)?.fixed).toBe("Kun Patty ♥");
    expect(noteEngraveCheck("K'Patty", ["K'Patty"], SP)?.fixed).toBeNull();
  });
  it("ชื่อปกติ / ไม่มีข้อความ = ไม่เตือน", () => {
    expect(noteEngraveCheck("Nua Donlatham", [], SP)).toBeNull();
    expect(noteEngraveCheck("สลักชื่อ: Min & Nan (ฟอยทอง)", [], SP)).toBeNull();
    expect(noteEngraveCheck(null, [], SP)).toBeNull();
  });
});
