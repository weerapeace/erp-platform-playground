import { describe, expect, it } from "vitest";
import { normUnit, sameUnit, suggestFromHistory, summarizeUsage, type HistoryJob, type UsageEntry } from "../mo-usage";

const e = (kind: UsageEntry["kind"], qty: number, extra: Partial<UsageEntry> = {}): UsageEntry =>
  ({ id: Math.random().toString(), component_sku: "FAB-1", kind, qty, uom: "หลา", ...extra });
const std = [{ component_sku: "FAB-1", component_name: "ผ้าแคนวาส", uom: "หลา", required_qty: 20 }];

describe("summarizeUsage", () => {
  it("ตัวอย่างสเปก: 100 ใบ มาตรฐาน 20 หลา ใช้จริง 22 → 0.22/ใบ สูงกว่า 10%", () => {
    const [s] = summarizeUsage(std, [e("issue", 22)], 100, 100);
    expect(s.net).toBe(22);
    expect(s.actual_per_unit).toBe(0.22);
    expect(s.std_per_unit).toBe(0.2);
    expect(s.variance_pct).toBe(10);
    expect(s.complete).toBe(true);
    expect(s.warnings).toEqual([]);
  });

  it("สุทธิ = เบิก − คืน − เศษใช้ต่อได้ · ของเสียแสดงแยกแต่ไม่หักออก", () => {
    const [s] = summarizeUsage(std, [e("issue", 24), e("return", 1.4), e("reusable_scrap", 0.6), e("waste", 1.4)], 100, 100);
    expect(s.net).toBe(22);
    expect(s.waste).toBe(1.4);
    expect(s.actual_per_unit).toBe(0.22);
  });

  it("หารด้วยจำนวนดี ไม่ใช่จำนวนสั่ง", () => {
    const [s] = summarizeUsage(std, [e("issue", 22)], 100, 88);
    expect(s.actual_per_unit).toBe(0.25);
  });

  it("ข้อมูลไม่ครบ → ไม่คิดต่อใบ + บอกว่าขาดอะไร", () => {
    const [noIssue] = summarizeUsage(std, [], 100, 100);
    expect(noIssue.actual_per_unit).toBeNull();
    expect(noIssue.warnings).toContain("ยังไม่บันทึกเบิก");
    const [noGood] = summarizeUsage(std, [e("issue", 22)], 100, null);
    expect(noGood.actual_per_unit).toBeNull();
    expect(noGood.warnings).toContain("ยังไม่กรอกจำนวนดี");
    const [zeroGood] = summarizeUsage(std, [e("issue", 22)], 100, 0);
    expect(zeroGood.complete).toBe(false);
  });

  it("หน่วยไม่ตรง → เตือน ไม่คิด · แต่ 'Yard' = 'หลา' ถือว่าตรง", () => {
    const [bad] = summarizeUsage(std, [e("issue", 20, { uom: "m" })], 100, 100);
    expect(bad.actual_per_unit).toBeNull();
    expect(bad.warnings[0]).toMatch(/หน่วยไม่ตรง/);
    const [ok] = summarizeUsage(std, [e("issue", 20, { uom: "Yard" })], 100, 100);
    expect(ok.actual_per_unit).toBe(0.2);
  });

  it("คืนมากกว่าเบิก → เตือน ไม่คิด", () => {
    const [s] = summarizeUsage(std, [e("issue", 5), e("return", 6)], 100, 100);
    expect(s.complete).toBe(false);
    expect(s.warnings.join()).toMatch(/มากกว่ายอดเบิก/);
  });

  it("วัสดุนอกสูตรที่มีบันทึก ก็แสดง + เตือน · ล็อต/หน้ากว้างไม่ซ้ำ", () => {
    const rows = summarizeUsage(std, [e("issue", 2, { component_sku: "X-9", lot_no: "L1", actual_width_cm: 147 }), e("issue", 1, { component_sku: "X-9", lot_no: "L1" })], 100, 100);
    expect(rows).toHaveLength(2);
    expect(rows[1].warnings).toContain("วัสดุนี้ไม่อยู่ในสูตรของใบนี้");
    expect(rows[1].lots).toEqual(["L1"]);
    expect(rows[1].widths_cm).toEqual([147]);
  });
});

describe("units", () => {
  it("normUnit", () => {
    expect(normUnit("หลา")).toBe("yd");
    expect(normUnit(" Yard ")).toBe("yd");
    expect(sameUnit("Units", "pcs.")).toBe(true);
    expect(sameUnit("หลา", "m")).toBe(false);
  });
});

describe("suggestFromHistory", () => {
  const job = (p: Partial<HistoryJob>): HistoryJob => ({ source: "mo", ref: "MO-1", date: "2026-10-01", product_sku: "LM-221", bom_version: "v3", good_qty: 100, std_per_unit: 0.2, actual_per_unit: 0.21, uom: "หลา", width_cm: 152.4, ...p });
  const ctx = { product_sku: "LM-221", bom_version: "v3", width_cm: 152.4, uom: "หลา" };

  it("แนะนำ = ค่ากลางของงานที่ใกล้เคียง + บอกเหตุผล", () => {
    const s = suggestFromHistory(ctx, [job({ actual_per_unit: 0.213 }), job({ ref: "MO-2", actual_per_unit: 0.218, bom_version: "v2" }), job({ ref: "MO-3", actual_per_unit: 0.21 })]);
    expect(s.per_unit).toBe(0.213);
    expect(s.jobs[0].reasons).toContain("สินค้าเดียวกัน");
    expect(s.jobs[0].variance_pct).toBe(6.5);
  });

  it("งานเทียบได้น้อยกว่า 2 → ไม่แนะนำ", () => {
    expect(suggestFromHistory(ctx, [job({})]).per_unit).toBeNull();
    expect(suggestFromHistory(ctx, []).basis).toMatch(/ยังไม่มีงาน/);
  });

  it("ตัดงานหน่วยไม่ตรง · งานสินค้าอื่นที่สูตร/หน้ากว้างไม่ตรงไม่นับ", () => {
    const s = suggestFromHistory(ctx, [job({ uom: "m" }), job({ product_sku: "OTHER", bom_version: null, width_cm: 100 }), job({ ref: "MO-5" })]);
    expect(s.jobs.some((j) => j.uom === "m")).toBe(false);
    expect(s.per_unit).toBeNull();
  });
});
