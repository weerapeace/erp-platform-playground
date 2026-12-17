import { describe, it, expect } from "vitest";
import { planShipDeductions, planReturns, normalizeLedgerSettings, leftShelfAfter, isInflightAtEnable, type ShipOrder, type ShipItem } from "@/lib/online-stock-ledger";

const FROM = "2026-12-01T00:00:00Z";
const o = (id: string, over: Partial<ShipOrder> = {}): ShipOrder => ({ id, order_no: id.toUpperCase(), status: "shipped", source: "shopee_api", stock_deducted: false, ordered_at: "2026-12-02T00:00:00Z", packed_at: null, ...over });
const line = (order_id: string, sku_id: string | null, qty = 1): ShipItem => ({ order_id, sku_id, qty, code: sku_id });

describe("planShipDeductions", () => {
  const counted = new Set(["s1", "s2"]);
  it("ตัดออเดอร์ที่ส่งแล้ว สั่งหลังเปิด", () => {
    const p = planShipDeductions([o("a")], [line("a", "s1", 2)], new Set(), counted, FROM);
    expect(p).toMatchObject({ orders: 1, lines: [{ order_id: "a", sku_id: "s1", qty: 2 }] });
  });
  it("ไม่ตัด: จากเมล · ทางเดิมตัดแล้ว · มีใน ledger แล้ว · ยังไม่ส่ง", () => {
    const p = planShipDeductions([o("e", { source: "email" }), o("d", { stock_deducted: true }), o("x"), o("n", { status: "packed" })], [line("e", "s1"), line("d", "s1"), line("x", "s1"), line("n", "s1")], new Set(["x"]), counted, FROM);
    expect(p.lines).toHaveLength(0);
  });
  it("ไม่ย้อนตัดของเก่า เว้นแต่แพ็กหลังเปิด หรือค้างตอนเปิด", () => {
    const old = { ordered_at: "2026-11-20T00:00:00Z" };
    const p = planShipDeductions([o("old", old), o("pk", { ...old, packed_at: "2026-12-01T05:00:00Z" }), o("inf", old)], [line("old", "s1"), line("pk", "s1"), line("inf", "s2")], new Set(), counted, FROM, new Set(["inf"]));
    expect(p.lines.map((l) => l.order_id).sort()).toEqual(["inf", "pk"]);
  });
  it("SKU ยังไม่นับ / จับคู่ไม่ได้ = ข้าม (บอกเหตุผล)", () => {
    const p = planShipDeductions([o("a")], [line("a", "s9"), line("a", null)], new Set(), counted, FROM);
    expect(p.lines).toHaveLength(0);
    expect(p.skipped.map((s) => s.reason)).toEqual(["SKU นี้ยังไม่ได้นับในคลังออนไลน์", "จับคู่ SKU ไม่ได้"]);
  });
});

describe("planReturns", () => {
  it("คืนเฉพาะชิ้นดี · รับของแล้ว · หลังเปิด · ไม่ซ้ำ · ไม่ลบ", () => {
    const cases = [
      { id: "c1", order_no: "A", received_at: "2026-12-03T00:00:00Z", deleted_at: null, items: [{ sku_id: "s1", sku_code: "S1", ok: 1 }, { sku_id: "s2", sku_code: "S2", ok: 0 }] },
      { id: "c2", order_no: "B", received_at: null, deleted_at: null, items: [{ sku_id: "s1", sku_code: "S1", ok: 1 }] },
      { id: "c3", order_no: "C", received_at: "2026-12-03T00:00:00Z", deleted_at: "2026-12-04T00:00:00Z", items: [{ sku_id: "s1", sku_code: "S1", ok: 1 }] },
      { id: "c4", order_no: "D", received_at: "2026-12-03T00:00:00Z", deleted_at: null, items: [{ sku_id: null, sku_code: "MGN150-03", ok: 2 }] },
      { id: "c5", order_no: "E", received_at: "2026-12-03T00:00:00Z", deleted_at: null, items: [{ sku_id: "s1", sku_code: "S1", ok: 1 }] },
      { id: "c6", order_no: "F", received_at: "2026-11-03T00:00:00Z", deleted_at: null, items: [{ sku_id: "s1", sku_code: "S1", ok: 1 }] },
    ];
    const r = planReturns(cases, new Set(["c5"]), FROM, (c) => (c === "MGN150-03" ? "s-mgn" : null));
    expect(r.map((x) => [x.case_id, x.sku_id, x.qty])).toEqual([["c1", "s1", 1], ["c4", "s-mgn", 2]]);
  });
});

describe("ตัดราย SKU (รอบก่อนพังกลางใบ / จับคู่ใหม่)", () => {
  const o = (id: string): ShipOrder => ({ id, order_no: id, status: "shipped", source: "shopee_api", stock_deducted: false, ordered_at: "2026-12-10T00:00:00Z", packed_at: null });
  const it2 = (order_id: string, sku_id: string | null, qty: number): ShipItem => ({ order_id, sku_id, qty, code: sku_id });
  const FROM2 = "2026-12-01T00:00:00Z";
  it("ตัดต่อเฉพาะ SKU ที่ยังไม่ตัด", () => {
    const p = planShipDeductions([o("A")], [it2("A", "s1", 1), it2("A", "s2", 2)], new Set(), new Set(["s1", "s2"]), FROM2, new Set(), new Map([["A", new Set(["s1"])]]));
    expect(p.lines.map((l) => [l.sku_id, l.qty])).toEqual([["s2", 2]]);
  });
  it("ตัดครบแล้ว = ไม่มีอะไรตัด", () => {
    const p = planShipDeductions([o("A")], [it2("A", "s1", 1)], new Set(), new Set(["s1"]), FROM2, new Set(), new Map([["A", new Set(["s1"])]]));
    expect(p.lines).toEqual([]);
  });
  it("SKU ที่ตัดไปแล้วหายจากใบ (จับคู่ใหม่) = ข้ามทั้งใบ", () => {
    const p = planShipDeductions([o("A")], [it2("A", "s9", 1)], new Set(), new Set(["s9"]), FROM2, new Set(), new Map([["A", new Set(["s1"])]]));
    expect(p.lines).toEqual([]);
    expect(p.skipped[0].reason).toContain("จับคู่ SKU เปลี่ยน");
  });
  it("SKU ซ้ำในใบเดียวกันรวมเป็นบรรทัดเดียว", () => {
    const p = planShipDeductions([o("A")], [it2("A", "s1", 1), it2("A", "s1", 2)], new Set(), new Set(["s1"]), FROM2);
    expect(p.lines.map((l) => [l.sku_id, l.qty])).toEqual([["s1", 3]]);
  });
  it("ทางเดิมตัดแล้ว (done) = ข้ามทั้งใบ", () => {
    expect(planShipDeductions([o("A")], [it2("A", "s1", 1)], new Set(["A"]), new Set(["s1"]), FROM2).lines).toEqual([]);
  });
});

describe("ค่าตั้ง + ออเดอร์ค้าง", () => {
  it("เปิดได้ต้องมีเวลาเริ่ม", () => {
    expect(normalizeLedgerSettings({ enabled: true }).enabled).toBe(false);
    expect(normalizeLedgerSettings({ enabled: true, from: FROM, inflight: ["a", 1] })).toMatchObject({ enabled: true, inflight: ["a"], returns: true });
  });
  it("ค้างตอนเปิด = ยังไม่ส่ง (รวมแพ็กแล้ว) ไม่ใช่เมล", () => {
    expect(isInflightAtEnable({ status: "new", source: "shopee_api", packed_at: null })).toBe(true);
    // แพ็กแล้ว = ของยังอยู่ในยอดคลัง (ยอดตั้งต้น = ยอดร้าน + รอส่งรวมแพ็กแล้ว) → ต้องตัดตอนส่ง
    expect(isInflightAtEnable({ status: "packed", source: "shopee_api", packed_at: "x" })).toBe(true);
    expect(isInflightAtEnable({ status: "shipped", source: "shopee_api", packed_at: "x" })).toBe(false);
    expect(isInflightAtEnable({ status: "new", source: "email", packed_at: null })).toBe(false);
    expect(leftShelfAfter({ id: "z", ordered_at: null, packed_at: null }, Date.parse(FROM), new Set())).toBe(false);
  });
});

describe("ส่งจากคลัง Shopee — ไม่ตัดคลังออนไลน์ซ้ำ (2026-12-17)", () => {
  it("ใบคลัง Shopee ข้าม · ใบร้านส่งเองตัดตามปกติ", () => {
    const counted = new Set(["s1"]);
    const p = planShipDeductions([o("a", { wh_flag: "fulfilled_by_shopee" }), o("b", { wh_flag: "fulfilled_by_local_seller" })], [line("a", "s1", 2), line("b", "s1", 1)], new Set(), counted, FROM);
    expect(p.lines.map((l) => l.order_id)).toEqual(["b"]);
  });
});
