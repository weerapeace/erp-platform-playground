import { describe, expect, it } from "vitest";
import { buyerNameKey, isMaskedBuyer, riskWarnText, statsSummary, suggestLevel, suggestReasons, suggestScore } from "../risky-buyers";

const s = (orders: number, buyer_cancels: number, after_ship_cancels = 0, cases = 0) => ({ orders, buyer_cancels, after_ship_cancels, cases });

describe("ผู้ซื้อเสี่ยง — กติกาเสนอรายชื่อ", () => {
  it("เสนอเมื่อ ยกเลิกเอง ≥3 · ไม่รับของ ≥1 · คืน/ปัญหา ≥2", () => {
    expect(suggestReasons(s(10, 2))).toEqual([]);
    expect(suggestReasons(s(10, 3))).toHaveLength(1);
    expect(suggestReasons(s(2, 0, 1))[0]).toContain("ไม่รับของ");
    expect(suggestReasons(s(4, 0, 0, 2))[0]).toContain("คืนสินค้า");
  });
  it("ระดับแนะนำ: ไม่รับของ 2 ครั้ง / ยกเลิกเองเกินครึ่ง ≥5 = แบล็กลิสต์", () => {
    expect(suggestLevel(s(5, 0, 2))).toBe("blacklist");
    expect(suggestLevel(s(8, 5))).toBe("blacklist");
    expect(suggestLevel(s(20, 5))).toBe("watch");
    expect(suggestLevel(s(5, 3))).toBe("watch");
  });
  it("คะแนน: ไม่รับของหนักกว่ายกเลิกก่อนส่ง", () => {
    expect(suggestScore(s(3, 0, 1))).toBeGreaterThan(suggestScore(s(6, 3)));
  });
  it("ชื่อ: คีย์ตัวเล็ก ไม่มีช่องว่างหัวท้าย · ชื่อปิดบัง (*) ไม่ใช้", () => {
    expect(buyerNameKey("  Nong_Pim88 ")).toBe("nong_pim88");
    expect(isMaskedBuyer("s***a")).toBe(true);
    expect(isMaskedBuyer("")).toBe(true);
    expect(isMaskedBuyer("nong_pim88")).toBe(false);
  });
  it("ข้อความสรุป/เตือน", () => {
    expect(statsSummary(s(5, 2, 1))).toBe("ไม่รับของ 1 · ยกเลิกเอง 2 (จาก 5 ใบ)");
    expect(riskWarnText("blacklist", "ปฏิเสธพัสดุ")).toContain("แบล็กลิสต์ — ปฏิเสธพัสดุ");
    expect(riskWarnText("watch", null)).toContain("เฝ้าระวัง");
  });
});
