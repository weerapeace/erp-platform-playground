import { describe, expect, it } from "vitest";
import { classifyMoSoMatch, sizelessSku, type MoIn, type SoLineIn, type SoOrderIn, type BrandIn } from "@/lib/mo-so-match";

const mo = (p: Partial<MoIn> & { id: string; product_sku: string; qty: number }): MoIn => ({
  mo_no: `MO-${p.id}`, product_name: null, status: "draft", due_date: null, is_active: true, so_order_id: null, so_order_no: null, ...p,
});
const order = (p: Partial<SoOrderIn> & { id: string }): SoOrderIn => ({ order_no: `SO-${p.id}`, status: "confirmed", customer_name: "ลูกค้า", due_date: null, ...p });
const line = (p: Partial<SoLineIn> & { id: string; order_id: string; sku: string; qty: number }): SoLineIn => ({ product_name: null, due_date: null, mo_id: null, mo_no: null, ...p });
const GG: BrandIn = { brand_name: "Good Goods", is_customer_job: true };
const OWN: BrandIn = { brand_name: "Louis", is_customer_job: false };

function run(mos: MoIn[], orders: SoOrderIn[], lines: SoLineIn[], extra?: { shipped?: [string, number][]; brands?: [string, BrandIn][]; ignores?: string[] }) {
  const brandOfSku = new Map<string, BrandIn>(extra?.brands ?? [["A", GG], ["A-S", GG], ["A-XS", GG], ["OWN1", OWN]]);
  return classifyMoSoMatch({
    mos, orders, lines, brandOfSku, shippedByMo: new Map(extra?.shipped ?? []),
    ignores: (extra?.ignores ?? []).map((k) => ({ issue_key: k, reason: "ทดสอบ", created_by_name: null, created_at: "2026-12-10" })),
  });
}

describe("classifyMoSoMatch", () => {
  it("ตรงกันเป๊ะ = ok · ขาด/เกิน = qty (ไม่มีเผื่อ)", () => {
    const r = run(
      [mo({ id: "1", product_sku: "A", qty: 100, so_order_id: "o1" }), mo({ id: "2", product_sku: "A-S", qty: 101, so_order_id: "o1" })],
      [order({ id: "o1" })],
      [line({ id: "l1", order_id: "o1", sku: "A", qty: 100, mo_id: "1" }), line({ id: "l2", order_id: "o1", sku: "A-S", qty: 100 })],
    );
    expect(r.counts.ok).toBe(1);
    expect(r.counts.qty).toBe(1);
    expect(r.rows.find((x) => x.pile === "qty")?.note_th).toContain("เกิน 1");
  });

  it("ใบสั่งผลิตลูกค้าไม่มีใบสั่งขาย → noso + เดาคู่รหัสตรง · แบรนด์เราไม่นับ", () => {
    const r = run(
      [mo({ id: "1", product_sku: "A", qty: 50 }), mo({ id: "2", product_sku: "OWN1", qty: 10 })],
      [order({ id: "o1" })],
      [line({ id: "l1", order_id: "o1", sku: "A", qty: 50 })],
    );
    expect(r.counts.noso).toBe(1);
    expect(r.counts.nomo).toBe(1);
    const n = r.rows.find((x) => x.pile === "noso")!;
    expect(n.suggest?.so_line_id).toBe("l1");
  });

  it("ไซซ์ต่างกันไม่เดาคู่ — แค่ชี้ว่ารหัสใกล้เคียง", () => {
    expect(sizelessSku("CTL008S-01-2")).toBe(sizelessSku("CTL008XS-01-2"));
    const r = run([mo({ id: "1", product_sku: "A-S", qty: 20 })], [order({ id: "o1" })], [line({ id: "l1", order_id: "o1", sku: "A-XS", qty: 20 })]);
    const n = r.rows.find((x) => x.pile === "noso")!;
    expect(n.suggest).toBeNull();
    expect(n.near).toContain("A-XS");
  });

  it("ส่งครบแล้วไม่ผูก → shipped · ไม่มีแบรนด์ → nobrand", () => {
    const r = run([mo({ id: "1", product_sku: "A", qty: 30 }), mo({ id: "2", product_sku: "ZZZ", qty: 5 })], [], [], { shipped: [["1", 30]] });
    expect(r.counts.shipped).toBe(1);
    expect(r.counts.nobrand).toBe(1);
  });

  it("ยกเลิกไม่พร้อมกัน → broken ทั้งสองทาง", () => {
    const r = run(
      [mo({ id: "1", product_sku: "A", qty: 10, is_active: false, so_order_id: "o1" }), mo({ id: "2", product_sku: "A-S", qty: 5, so_order_id: "o2" })],
      [order({ id: "o1" }), order({ id: "o2", status: "cancelled" })],
      [line({ id: "l1", order_id: "o1", sku: "A", qty: 10, mo_id: "1" })],
    );
    expect(r.counts.broken).toBe(2);
    expect(r.counts.nomo).toBe(0);
  });

  it("กด ไม่ต้องตรวจ → ย้ายไปกอง ignored (จำกองเดิมไว้)", () => {
    const r = run([mo({ id: "1", product_sku: "A", qty: 50 })], [], [], { ignores: ["mo:1"] });
    expect(r.counts.ignored).toBe(1);
    expect(r.rows[0].was).toBe("noso");
  });

  it("ใบสั่งขายส่งแล้ว รายการไม่มีใบผลิต = ไม่เตือน", () => {
    const r = run([], [order({ id: "o1", status: "shipped" })], [line({ id: "l1", order_id: "o1", sku: "A", qty: 5 })]);
    expect(r.rows.length).toBe(0);
  });
});
