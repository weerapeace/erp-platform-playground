import { describe, expect, it } from "vitest";
import { cleanCommandDetails, commandTakesAddress, instructionAddress } from "../order-ops";
import { packSpecialItems } from "../packing";

// 📍 ที่อยู่ส่งในคำสั่ง "อื่นๆ" (เจ้าของเลือกแบบ A + ข้อ 1-4 · 2026-12-18)
describe("คำสั่งพิเศษ: ที่อยู่ส่งที่อื่น", () => {
  it("ปุ่มใส่ที่อยู่มีเฉพาะคำสั่ง อื่นๆ", () => {
    expect(commandTakesAddress("อื่นๆ")).toBe(true);
    expect(commandTakesAddress(" อื่น ๆ ")).toBe(true);
    expect(commandTakesAddress("ห่อ")).toBe(false);
  });
  it("เก็บที่อยู่ (ตัดช่องว่าง · ไม่เกิน 500 ตัว) · ว่าง = ไม่เก็บ", () => {
    const c = cleanCommandDetails({ "อื่นๆ": { text: "ส่งให้เพื่อน", address: "  คุณมาลี 081\n99/9 กทม.  " }, ห่อ: { address: "   " } }, ["อื่นๆ", "ห่อ"]);
    expect(c["อื่นๆ"]).toEqual({ text: "ส่งให้เพื่อน", address: "คุณมาลี 081\n99/9 กทม." });
    expect(c["ห่อ"]).toBeUndefined();
    expect(cleanCommandDetails({ "อื่นๆ": { address: "x".repeat(900) } }, ["อื่นๆ"])["อื่นๆ"]?.address).toHaveLength(500);
  });
  it("หาที่อยู่ตัวแรกของคำสั่ง", () => {
    expect(instructionAddress({ ห่อ: { text: "แดง" }, "อื่นๆ": { address: "99/9" } })).toBe("99/9");
    expect(instructionAddress(null)).toBeNull();
  });
  it("หน้าแพ็คขึ้นป้ายส่งที่อยู่อื่น", () => {
    const items = packSpecialItems([{ commands: ["อื่นๆ"], engrave: false, engrave_text: null, status: "todo", address: "คุณมาลี 99/9" }]);
    expect(items.some((i) => i.label.includes("ส่งที่อยู่อื่น") && i.text === "คุณมาลี 99/9")).toBe(true);
  });
});
