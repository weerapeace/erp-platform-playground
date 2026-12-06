import { describe, expect, it } from "vitest";
import { applyCardPhrase, cardMessageTooLong, fillCustomerName, rankPhrases } from "../card-phrase";

describe("card-phrase (ข้อความการ์ดสำเร็จรูป)", () => {
  it("เติมชื่อลูกค้า · ไม่มีชื่อ = ตัดออก + เตือน", () => {
    expect(fillCustomerName("สุขสันต์วันเกิดนะ {ชื่อลูกค้า}!", "แพร")).toEqual({ text: "สุขสันต์วันเกิดนะ แพร!", missingName: false });
    expect(fillCustomerName("สุขสันต์วันเกิดนะ {ชื่อลูกค้า}!", "")).toEqual({ text: "สุขสันต์วันเกิดนะ!", missingName: true });
    expect(fillCustomerName("Happy Birthday", null)).toEqual({ text: "Happy Birthday", missingName: false });
    expect(fillCustomerName("{ชื่อลูกค้า} {ชื่อลูกค้า}", "A").text).toBe("A A");
  });
  it("แทนที่ / ต่อท้าย · ข้อความเดิมว่าง = แทนที่", () => {
    expect(applyCardPhrase("เดิม", "ใหม่", "replace").text).toBe("ใหม่");
    expect(applyCardPhrase("เดิม  ", "ใหม่", "append").text).toBe("เดิม\nใหม่");
    expect(applyCardPhrase("  ", "ใหม่", "append").text).toBe("ใหม่");
  });
  it("เรียงข้อที่ใช้บ่อยก่อน + ค้น", () => {
    const rows = [{ id: "a", label: "Happy Birthday", sort_order: 1 }, { id: "b", label: "ขอบคุณ", sort_order: 2 }, { id: "c", label: "Happy New Year", sort_order: 3 }];
    expect(rankPhrases(rows, { c: 3, b: 1 }).map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(rankPhrases(rows, {}, "happy").map((r) => r.id)).toEqual(["a", "c"]);
  });
  it("ข้อความยาวเกิน = เตือน", () => {
    expect(cardMessageTooLong("สั้น")).toBe(false);
    expect(cardMessageTooLong("ก".repeat(151))).toBe(true);
    expect(cardMessageTooLong("1\n2\n3\n4\n5\n6\n7\n8")).toBe(true);
  });
});
