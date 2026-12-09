import { describe, expect, it } from "vitest";
import { lockStateOf, lockedMessage, isLockDocType } from "@/lib/doc-print-lock";

const print = (last: string, n = 1) => ({ n, last, lastBy: "สมชาย" });

describe("lockStateOf", () => {
  it("ยังไม่พิมพ์ = ไม่ล็อก", () => {
    expect(lockStateOf(null, null)).toMatchObject({ printed: false, locked: false });
    expect(lockStateOf({ n: 0, last: "2026-12-01T00:00:00Z", lastBy: null }, null).locked).toBe(false);
  });
  it("พิมพ์แล้ว = ล็อก", () => {
    expect(lockStateOf(print("2026-12-08T07:00:00Z", 2), null)).toMatchObject({ printed: true, locked: true, printCount: 2, printedBy: "สมชาย" });
  });
  it("ปลดหลังพิมพ์ = เปิด", () => {
    const s = lockStateOf(print("2026-12-08T07:00:00Z"), { action: "unlock", at: "2026-12-08T08:00:00Z", by: "Patty", reason: "ลูกค้าขอแก้" });
    expect(s.locked).toBe(false);
    expect(s.unlocked?.by).toBe("Patty");
  });
  it("ปลดแล้วพิมพ์ใหม่ = ล็อกอีกรอบ", () => {
    expect(lockStateOf(print("2026-12-08T09:00:00Z", 2), { action: "unlock", at: "2026-12-08T08:00:00Z", by: "Patty", reason: null }).locked).toBe(true);
  });
  it("ล็อกกลับ = ล็อก", () => {
    expect(lockStateOf(print("2026-12-08T07:00:00Z"), { action: "relock", at: "2026-12-08T08:30:00Z", by: "Patty", reason: null }).locked).toBe(true);
  });
});

describe("ส่วนอื่น", () => {
  it("ชนิดเอกสาร", () => {
    expect(isLockDocType("quotation")).toBe(true);
    expect(isLockDocType("mo")).toBe(false);
  });
  it("ข้อความ", () => {
    expect(lockedMessage("quotation", { printedAt: null, printedBy: null })).toContain("ใบเสนอราคานี้พิมพ์แล้ว");
  });
});
