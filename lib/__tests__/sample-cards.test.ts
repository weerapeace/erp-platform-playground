import { describe, expect, it } from "vitest";
import { canUndoMessage, cardStage, cleanCardInfo, cleanSheetItems, matchCard, suggestSheet } from "@/lib/sample-cards";
import { riverAt, riverHead, riverPath } from "@/lib/river-path";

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

describe("เส้นทางแม่น้ำ", () => {
  const rows = [{ top: 0, bottom: 300 }, { top: 400, bottom: 700 }, { top: 800, bottom: 1100 }];
  const path = riverPath(rows, { left: 20, right: 980, start: -30, end: 1200, radius: 60 });
  it("ข้ามเฉพาะช่องว่างระหว่างแถว ไม่ทับการ์ด", () => {
    for (const p of path) if (p.x > 90 && p.x < 910) expect(Math.min(Math.abs(p.y - 350), Math.abs(p.y - 750))).toBeLessThan(1);
    expect(path.at(-1)).toMatchObject({ x: 20, y: 1200 });
  });
  it("หัวน้ำเดินหน้าตามการเลื่อนเสมอ และข้ามแบบไม่กระโดด", () => {
    let prev = 0;
    for (let y = -30; y <= 1300; y += 10) { const h = riverHead(path, y); expect(h).toBeGreaterThanOrEqual(prev); expect(h - prev).toBeLessThan(80); prev = h; }
    expect(prev).toBeCloseTo(path.at(-1)!.len);
    expect(riverAt(path, 0)).toMatchObject({ x: 20, y: -30 });
  });
  it("แถวเดียวหรือไม่มีการ์ดก็ไม่พัง", () => { expect(riverPath([], { left: 5, right: 95, start: 0, end: 50, radius: 10 }).every((p) => p.x === 5)).toBe(true); });
});
