import { describe, expect, it } from "vitest";
import {
  calcReorder, cleanParentRule, countStatus, evaluateRow, leadFor, normalizeReorderRules, setDefaults, setParentRule, supplyModeOf, urgencyCompare,
  type ReorderRow,
} from "@/lib/reorder";

const base = { windowDays: 30, pending: 0, incoming: 0, lead: 14, safety: 7, cover: 30 };

describe("calcReorder — สูตรควรสั่ง", () => {
  it("ขายวันละ 2 เหลือ 20 → ต่ำกว่าจุดสั่ง 42 → สั่ง 2×(14+30) − 20 = 68", () => {
    const c = calcReorder({ ...base, sold: 60, stockRef: 20 });
    expect(c.perDay).toBe(2);
    expect(c.reorderPoint).toBe(42);
    expect(c.suggest).toBe(68);
    expect(c.coverDays).toBe(10);
    expect(c.status).toBe("before_arrival");   // หมดใน 10 วัน < รอของ 14
  });
  it("พอขาย 18 วัน (เกินรอของแต่ยังไม่ถึงกันเหลือ) = ควรสั่งวันนี้", () => {
    expect(calcReorder({ ...base, sold: 60, stockRef: 36 }).status).toBe("order_now");
  });
  it("ของกำลังมาพอ = ยังพอ ไม่ต้องสั่ง", () => {
    const c = calcReorder({ ...base, sold: 60, stockRef: 20, incoming: 50 });
    expect(c.status).toBe("ok");
    expect(c.suggest).toBe(0);
  });
  it("รอส่งหักออกจากของที่เหลือ", () => {
    const c = calcReorder({ ...base, sold: 30, stockRef: 10, pending: 4 });
    expect(c.available).toBe(6);
  });
  it("หมดแล้ว", () => expect(calcReorder({ ...base, sold: 30, stockRef: 0 }).status).toBe("out"));
  it("ไม่รู้สต๊อก = ยังแนะนำจำนวนได้ (นับเหลือ 0) แต่สถานะไม่รู้", () => {
    const c = calcReorder({ ...base, sold: 30, stockRef: null });
    expect(c.status).toBe("unknown");
    expect(c.suggest).toBe(44);
  });
  it("ปัดเป็นทวีคูณของจำนวนขั้นต่ำ", () => {
    expect(calcReorder({ ...base, sold: 60, stockRef: 20, moq: 50 }).suggest).toBe(100);
    expect(calcReorder({ ...base, sold: 60, stockRef: 20, moq: 1 }).suggest).toBe(68);
  });
  it("ขายน้อยมาก ปัดขึ้นเป็นชิ้นเต็ม", () => expect(calcReorder({ ...base, sold: 1, stockRef: 0 }).suggest).toBe(2));
});

describe("ค่าตั้ง", () => {
  it("ค่าแปลกกลับเป็นค่าเริ่ม", () => {
    const r = normalizeReorderRules({ default: { lead: -3, safety: "x", cover: 9999 }, parents: { p1: { lead: 20, moq: 1, mode: "fly" }, p2: {} } });
    expect(r.default).toEqual({ lead: 14, safety: 7, cover: 30 });
    expect(r.parents).toEqual({ p1: { lead: 20 } });
  });
  it("ตั้ง/ล้างรายรุ่น ไม่แก้ของเดิม", () => {
    const r0 = normalizeReorderRules(null);
    const r1 = setParentRule(r0, "p1", { mode: "make", moq: 50 });
    expect(r0.parents).toEqual({});
    expect(r1.parents.p1).toEqual({ mode: "make", moq: 50 });
    expect(setParentRule(r1, "p1", null).parents).toEqual({});
  });
  it("ค่าว่าง = ไม่มีค่าตั้ง", () => expect(cleanParentRule({})).toBeNull());
  it("เปลี่ยนค่าเริ่มบางช่อง", () => expect(setDefaults(normalizeReorderRules(null), { cover: 45 }).default).toEqual({ lead: 14, safety: 7, cover: 45 }));
});

describe("ผลิต/ซื้อ + ระยะรอของ", () => {
  it("ตั้งเองชนะ → สูตรผลิต → ร้าน → ไม่รู้", () => {
    expect(supplyModeOf({ ruleMode: "buy", hasBom: true, hasSupplier: false }).mode).toBe("buy");
    expect(supplyModeOf({ hasBom: true, hasSupplier: true }).mode).toBe("make");
    expect(supplyModeOf({ hasBom: false, hasSupplier: true }).mode).toBe("buy");
    expect(supplyModeOf({ hasBom: false, hasSupplier: false }).mode).toBeNull();
  });
  it("ระยะรอของ: รายรุ่น → ร้าน (เฉพาะซื้อ) → ค่าเริ่ม", () => {
    const rules = setParentRule(normalizeReorderRules(null), "p1", { lead: 30 });
    expect(leadFor(rules, { parent_id: "p1", supplier_lead: 5 }, "buy")).toEqual({ lead: 30, from: "rule" });
    expect(leadFor(rules, { parent_id: "p2", supplier_lead: 5 }, "buy")).toEqual({ lead: 5, from: "shop" });
    expect(leadFor(rules, { parent_id: "p2", supplier_lead: 5 }, "make")).toEqual({ lead: 14, from: "default" });
  });
});

describe("evaluateRow + เรียง", () => {
  const row = (p: Partial<ReorderRow>): ReorderRow => ({
    sku_id: "s", code: "A-01", name: null, color: null, parent_id: "p1", parent_code: "A", brand_id: null, image_key: null,
    sold: 60, pending: 0, stock_ref: 20, incoming_pr: 0, incoming_mo: 0, incoming_mo_draft: 100,
    has_bom: true, has_supplier: false, supplier_lead: null, placeholder: false, shops_text: "", mismatch: false, ...p,
  });
  it("ใบสั่งผลิตร่าง: นับ = พอ · ไม่นับ = ต้องสั่ง", () => {
    const rules = normalizeReorderRules(null);
    expect(evaluateRow(row({}), rules, { windowDays: 30, countDraftMo: true }).status).toBe("ok");
    const e = evaluateRow(row({}), rules, { windowDays: 30, countDraftMo: false });
    expect(e.status).toBe("before_arrival");
    expect(e.mode).toBe("make");
  });
  it("นับสถานะ + เรียงด่วนก่อน ขายเร็วก่อน", () => {
    const xs = [{ status: "ok" as const, perDay: 9 }, { status: "order_now" as const, perDay: 1 }, { status: "out" as const, perDay: 1 }, { status: "out" as const, perDay: 5 }];
    expect([...xs].sort(urgencyCompare).map((x) => `${x.status}:${x.perDay}`)).toEqual(["out:5", "out:1", "order_now:1", "ok:9"]);
    expect(countStatus(xs)).toEqual({ out: 2, before_arrival: 0, order_now: 1, ok: 1, unknown: 0 });
  });
});
