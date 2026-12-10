import { describe, expect, it } from "vitest";
import { wrapText } from "@/lib/vector-editor/text-wrap";

const m = (s: string) => s.length; // 1 ตัวอักษร = 1 หน่วย

describe("wrapText — ตัดบรรทัดกล่องข้อความ", () => {
  it("ตัดตรงช่องว่าง", () => {
    expect(wrapText("aaa bbb ccc", 7, m)).toBe("aaa bbb\nccc");
  });
  it("คง Enter ของผู้ใช้", () => {
    expect(wrapText("ab\ncd", 10, m)).toBe("ab\ncd");
  });
  it("คำยาวเกินกล่อง = ตัดทีละตัวอักษร", () => {
    expect(wrapText("abcdefgh", 3, m)).toBe("abc\ndef\ngh");
  });
  it("ภาษาไทยไม่มีช่องว่างก็ตัดได้ (ไม่มีบรรทัดไหนยาวเกิน)", () => {
    const out = wrapText("สวัสดีครับยินดีต้อนรับ", 6, m);
    expect(out.split("\n").every((l) => l.length <= 6)).toBe(true);
    expect(out.replace(/\n/g, "")).toBe("สวัสดีครับยินดีต้อนรับ");
  });
  it("ความกว้าง 0 = ไม่ตัด", () => {
    expect(wrapText("a b", 0, m)).toBe("a b");
  });
});
