import { describe, expect, it } from "vitest";
import { canUndoMessage, cardStage, cleanCardInfo, cleanSheetItems, matchCard, suggestSheet, isWideCard } from "@/lib/sample-cards";

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0;

describe("cardStage", () => {
  it("แปลงสถานะใบงานเป็นกลุ่มที่ลูกค้ากรองได้", () => {
    expect(cardStage("sent_customer")).toMatchObject({ group: "waiting", step: 3 });
    expect(cardStage("sent_customer", true)).toMatchObject({ group: "approved", step: 4, label: "คุณอนุมัติแล้ว" });
    for (const s of ["sku_created", "state_8", "state_9"]) expect(cardStage(s)).toMatchObject({ group: "approved", label: "เสร็จแล้ว" });
  });
  it("ไม่มีใบงานหรือยกเลิก = ไม่โชว์สถานะ", () => { expect(cardStage(null)).toBeNull(); expect(cardStage("cancelled")).toBeNull(); });
});

describe("ชื่อ ค้นหา ลบข้อความ", () => {
  it("ตัดช่องว่างและความยาว ว่าง = null", () => { expect(cleanCardInfo({ name: "  ถุง   ผ้า ", code: "" })).toEqual({ name: "ถุง ผ้า", code: null }); expect(cleanCardInfo({ code: "x".repeat(99) }).code).toHaveLength(60); });
  it("ทุกคำต้องเจอ ไม่สนตัวพิมพ์", () => { expect(matchCard("gg ช้าง", ["ถุงช้าง", "GG-01"])).toBe(true); expect(matchCard("gg แมว", ["ถุงช้าง", "GG-01"])).toBe(false); expect(matchCard(" ", [null])).toBe(true); });
  it("ลบได้ใน 15 นาที", () => { const now = Date.now(); expect(canUndoMessage(new Date(now - 14 * 60e3).toISOString(), now)).toBe(true); expect(canUndoMessage(new Date(now - 16 * 60e3).toISOString(), now)).toBe(false); });
});

describe("เสนอใบงาน", () => {
  it("รูปเดียวกันชนะรุ่นเดียวกัน · กำกวม = ไม่เสนอ", () => {
    expect(suggestSheet(new Map([["a", 3], ["b", 1]]), ["c"])).toEqual({ sheet_id: "a", why: "photo" });
    expect(suggestSheet(new Map([["a", 2], ["b", 2]]), ["c"])).toBeNull();
    expect(suggestSheet(new Map(), ["c", "c"])).toEqual({ sheet_id: "c", why: "product" });
    expect(suggestSheet(new Map(), ["c", "d"])).toBeNull();
  });
  it("ตรวจรายการก่อนบันทึก", () => {
    expect(cleanSheetItems([{ album_id: "a", sheet_ids: ["s", "s"] }], isId)).toEqual([{ album_id: "a", sheet_ids: ["s"] }]);
    expect(cleanSheetItems([{ album_id: "a", sheet_ids: [1] }], isId)).toHaveProperty("error");
    expect(cleanSheetItems([], isId)).toHaveProperty("error");
  });
});

describe("การ์ดใบใหญ่คั่นจังหวะ", () => {
  it.each([2, 3, 4, 5, 6])("%i ต่อแถว ทุกแถวเต็มพอดี", (cols) => {
    let used = 0, wide = 0;
    for (let i = 0; i < 200; i++) { const w = isWideCard(i, cols) ? 2 : 1; if (w === 2) wide++; expect(used + w).toBeLessThanOrEqual(cols); used = (used + w) % cols; }
    expect(wide).toBeGreaterThan(5);
  });
});
