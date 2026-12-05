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

import { demandRate, fillQty } from "@/lib/reorder";
describe("demandRate — ขาย/วัน (ข้อ 1.1)", () => {
  it("ไม่มีประวัติสต๊อก = ขาย ÷ 30 · ยังไม่หักวันของหมด", () => {
    const d = demandRate({ sold: 30, windowDays: 30 });
    expect(d.perDay).toBe(1); expect(d.inStockDays).toBeNull(); expect(d.accel).toBe(false);
  });
  it("มีประวัติ ≥ 7 วัน หมด 10 วัน → ขาย ÷ 20 วันที่มีของ", () => {
    const d = demandRate({ sold: 30, windowDays: 30, snapDays: 15, outDays: 10 });
    expect(d.perDay).toBeCloseTo(1.5); expect(d.outDays).toBe(10);
  });
  it("ประวัติไม่ถึง 7 วัน = ไม่หัก", () => expect(demandRate({ sold: 30, windowDays: 30, snapDays: 3, outDays: 3 }).inStockDays).toBeNull());
  it("14 วันล่าสุดเร่งขึ้น ≥ 1.2 เท่า → ถ่วงครึ่ง", () => {
    const d = demandRate({ sold: 30, windowDays: 30, soldRecent: 28 });   // 2/วัน vs 1/วัน
    expect(d.accel).toBe(true); expect(d.perDay).toBeCloseTo(1.5);
  });
  it("ขายตก ไม่ลด", () => expect(demandRate({ sold: 30, windowDays: 30, soldRecent: 2 }).perDay).toBe(1));
  it("ขายน้อยกว่า 3 ชิ้น = ข้อมูลน้อย", () => expect(demandRate({ sold: 2, windowDays: 30 }).lowData).toBe(true));
});
describe("fillQty — จำนวนแนะนำตอนกดสั่งผลิต", () => {
  it("1.5/วัน × (14+30) − เหลือ 0 − กำลังมา 0 = 66", () => expect(fillQty({ perDay: 1.5, lead: 14, cover: 30, available: 0, incoming: 0 })).toBe(66));
  it("ตัวคูณเทศกาล 1.5 + หักของที่มี/กำลังมา + ปัดขั้นต่ำ 10", () => expect(fillQty({ perDay: 1, festival: 1.5, lead: 14, cover: 30, available: 5, incoming: 10, moq: 10 })).toBe(60));
  it("ของพอแล้ว = 0", () => expect(fillQty({ perDay: 1, lead: 14, cover: 30, available: 100, incoming: 0 })).toBe(0));
});

import { setBrandMode } from "@/lib/reorder";
describe("ผลิต/ซื้อ เดาจากแบรนด์ + ใบสั่งซื้อตรง (แดชบอร์ด v2)", () => {
  const row = (p: Partial<ReorderRow>): ReorderRow => ({
    sku_id: "s", code: "A-01", name: null, color: null, parent_id: "p1", parent_code: "A", brand_id: "b1", image_key: null,
    sold: 60, pending: 0, stock_ref: 20, incoming_pr: 0, incoming_mo: 0, incoming_mo_draft: 0,
    has_bom: false, has_supplier: false, supplier_lead: null, placeholder: false, shops_text: "", mismatch: false, ...p,
  });
  it("อ่าน/ตั้ง/ลบแบรนด์ ค่าแปลกตัดทิ้ง · ไม่แก้ของเดิม", () => {
    const r0 = normalizeReorderRules({ brands: { b1: "buy", b2: "fly", "": "make" } });
    expect(r0.brands).toEqual({ b1: "buy" });
    const r1 = setBrandMode(r0, "b2", "make");
    expect(r0.brands).toEqual({ b1: "buy" });
    expect(r1.brands).toEqual({ b1: "buy", b2: "make" });
    expect(setBrandMode(r1, "b1", null).brands).toEqual({ b2: "make" });
  });
  it("ตั้งรายรุ่น / ค่าเริ่ม ไม่ทำแบรนด์หาย", () => {
    const r = normalizeReorderRules({ brands: { b1: "buy" } });
    expect(setParentRule(r, "p1", { mode: "make" }).brands).toEqual({ b1: "buy" });
    expect(setDefaults(r, { cover: 45 }).brands).toEqual({ b1: "buy" });
  });
  it("ลำดับ: ตั้งเอง → สูตรผลิต → ร้าน → แบรนด์ → ไม่รู้", () => {
    expect(supplyModeOf({ hasBom: false, hasSupplier: false, brandMode: "buy" })).toEqual({ mode: "buy", from: "brand" });
    expect(supplyModeOf({ hasBom: true, hasSupplier: false, brandMode: "buy" })).toEqual({ mode: "make", from: "bom" });
    expect(supplyModeOf({ ruleMode: "make", hasBom: false, hasSupplier: false, brandMode: "buy" })).toEqual({ mode: "make", from: "rule" });
    const rules = normalizeReorderRules({ brands: { b1: "buy" } });
    const e = evaluateRow(row({}), rules, { windowDays: 30, countDraftMo: true });
    expect(e.mode).toBe("buy"); expect(e.modeFrom).toBe("brand");
    expect(evaluateRow(row({ brand_id: "b9" }), rules, { windowDays: 30, countDraftMo: true }).mode).toBeNull();
  });
  it("ใบสั่งซื้อตรงที่ยังไม่รับ นับเป็นของกำลังมา", () => {
    const rules = normalizeReorderRules(null);
    const a = evaluateRow(row({}), rules, { windowDays: 30, countDraftMo: true });
    const b = evaluateRow(row({ incoming_po: 100 }), rules, { windowDays: 30, countDraftMo: true });
    expect(b.incomingUsed).toBe(a.incomingUsed + 100);
    expect(b.status).toBe("ok");
  });
});
