import { describe, it, expect } from "vitest";
import {
  skuTotals, isOverThreshold, varianceOf, reviewOf, binProgress, nextBin, lastCountedBin, applyPreview,
  roundReadiness, staleInfo, cleanThresholds, sameCounterWarning, lineCounted, applyTarget, mergeCountQty,
  type RoundLine, type CountReview, type Thresholds,
} from "../stock-count-round";

const L = (p: Partial<RoundLine>): RoundLine => ({ product_id: "A", product_sku: "A-1", product_name: "a", system_qty: 10, counted_qty: null, location_code: null, ...p });
const TH: Thresholds = { pct: 10, abs: 5 };
const R = (p: Partial<CountReview>): CountReview => ({ product_id: "A", product_sku: "A-1", system_qty: 10, first_qty: 0, recount_qty: null, recount_by: null, status: "recount", decided_by: null, note: null, ...p });

describe("เกณฑ์ผลต่าง", () => {
  it("เกิน % หรือ เกินชิ้น ข้อใดข้อหนึ่ง", () => {
    expect(isOverThreshold(100, 95, TH)).toBe(true);    // 5 ชิ้น (5%) → เกินชิ้น
    expect(isOverThreshold(100, 96, TH)).toBe(false);   // 4 ชิ้น 4%
    expect(isOverThreshold(20, 18, TH)).toBe(true);     // 10%
    expect(isOverThreshold(20, 19, TH)).toBe(false);    // 5% 1 ชิ้น
    expect(isOverThreshold(0, 1, TH)).toBe(true);       // ระบบ 0 นับได้ = 100%
    expect(isOverThreshold(7, 7, TH)).toBe(false);
  });
  it("ตั้งเกณฑ์ 0 = ไม่ใช้ข้อนั้น · ทั้งคู่ 0 = ต่างแค่ไหนก็ตรวจ", () => {
    expect(isOverThreshold(100, 90, { pct: 0, abs: 20 })).toBe(false);
    expect(isOverThreshold(100, 99, { pct: 0, abs: 0 })).toBe(true);
  });
  it("ยอดระบบติดลบ ใช้ค่าสัมบูรณ์", () => {
    expect(isOverThreshold(-2, 0, { pct: 50, abs: 0 })).toBe(true);
  });
});

describe("รวมยอดต่อ SKU", () => {
  it("รวมทุกช่อง · สินค้าใหม่ไม่นับ · คนนับไม่ซ้ำ", () => {
    const t = skuTotals([
      L({ location_code: "X1", counted_qty: 3, counted_by: "a" }), L({ location_code: "X2", counted_qty: 4, counted_by: "a" }),
      L({ location_code: "X3" }), L({ product_id: null, new_item_id: "N", counted_qty: 9 }),
    ]);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ counted: 7, bins: 2, system: 10, counters: ["a"] });
    expect(varianceOf(t[0], TH)).toBe("over");
    expect(sameCounterWarning(t[0], "a")).toBe(true);
    expect(sameCounterWarning(t[0], "b")).toBe(false);
  });
  it("ยังไม่นับ = uncounted · ตรง = match · ต่างนิดเดียว = minor", () => {
    expect(varianceOf({ system: 10, counted: null }, TH)).toBe("uncounted");
    expect(varianceOf({ system: 10, counted: 10 }, TH)).toBe("match");
    expect(varianceOf({ system: 100, counted: 98 }, TH)).toBe("minor");
  });
});

describe("ของเสีย / ตัวอย่าง (A3)", () => {
  it("นับจริง 100 = ช่อง 90 + เสีย 9 + ตัวอย่าง 1 → ผลต่างคิดจาก 100", () => {
    const t = skuTotals([L({ system_qty: 100, counted_qty: 90, damaged_qty: 9, sample_qty: 1, location_code: "X" })])[0];
    expect(t).toMatchObject({ counted: 100, shelf: 90, damaged: 9, sample: 1 });
    expect(varianceOf(t, TH)).toBe("match");
  });
  it("มีแต่ของเสีย (ช่องนับว่าง) = นับแล้ว", () => {
    expect(lineCounted({ counted_qty: null, damaged_qty: 2, sample_qty: 0 })).toBe(true);
    expect(lineCounted({ counted_qty: null, damaged_qty: 0 })).toBe(false);
    expect(binProgress(["X"], [L({ location_code: "X", damaged_qty: 2 })], []).complete).toBe(true);
  });
  it("ปิดรอบ: ตรงยอดแต่มีของเสีย/ตัวอย่าง ก็ยังขยับสต๊อก · หลังปิด = จริง − เสีย − ตัวอย่าง", () => {
    const t = skuTotals([L({ system_qty: 100, counted_qty: 90, damaged_qty: 9, sample_qty: 1, location_code: "X" })]);
    expect(applyPreview(t, [])).toEqual([{ product_id: "A", sku: "A-1", name: "a", system: 100, final: 100, delta: 0, damaged: 9, sample: 1, after: 90 }]);
  });
});

describe("นับซ้ำ (ไม่บังคับ)", () => {
  const t = skuTotals([L({ counted_qty: 4, location_code: "X" })])[0];
  it("ยังไม่มีแถวตรวจ = ยังไม่ได้ทำอะไร ใช้ยอดนับแรก", () => expect(reviewOf(t, undefined)).toEqual({ status: null, stale: false, finalQty: 4 }));
  it("นับซ้ำแล้ว → ใช้ยอดนับซ้ำ (ไม่ต้องอนุมัติ)", () => {
    expect(reviewOf(t, R({ first_qty: 4, recount_qty: 6, status: "recounted" }))).toEqual({ status: "recounted", stale: false, finalQty: 6 });
  });
  it("นับซ้ำ = ยอดในช่อง · ของเสีย/ตัวอย่างคงเดิม", () => {
    const t2 = skuTotals([L({ system_qty: 100, counted_qty: 90, damaged_qty: 9, sample_qty: 1, location_code: "X" })])[0];
    expect(reviewOf(t2, R({ first_qty: 100, recount_qty: 80, status: "recounted" })).finalQty).toBe(90);
  });
  it("นับเพิ่มหลังนับซ้ำ = ผลเดิมใช้ไม่ได้ กลับไปใช้ยอดนับล่าสุด", () => {
    expect(reviewOf(t, R({ first_qty: 3, recount_qty: 6, status: "approved" }))).toMatchObject({ status: null, stale: true, finalQty: 4 });
  });
});

describe("ครบทุกช่อง + ช่องถัดไป", () => {
  const bins = ["A-1-1", "A-1-2", "A-2-1", "A-2-2"];
  const lines = [L({ location_code: "a-1-1", counted_qty: 0 }), L({ location_code: "A-2-1", counted_qty: null })];
  it("นับ 0 = นับแล้ว · ช่องที่ยังไม่กรอกจำนวน = ยังไม่นับ · ข้ามช่องนับว่าเสร็จ", () => {
    const p = binProgress(bins, lines, [{ code: "A-2-2", reason: "ช่องว่าง", by: null, at: "" }]);
    expect(p).toMatchObject({ total: 4, counted: 1, skipped: 1, remaining: ["A-1-2", "A-2-1"], complete: false });
    expect(binProgress(bins, lines, bins.map((code) => ({ code, reason: "x", by: null, at: "" }))).complete).toBe(true);
  });
  it("ช่องถัดไป = ถัดจากช่องล่าสุด · หลังสุดแล้ววนกลับ · ไม่มีเหลือ = null", () => {
    expect(nextBin(bins, ["A-1-2", "A-2-2"], "A-1-2")).toBe("A-2-2");
    expect(nextBin(bins, ["A-1-2"], "A-2-2")).toBe("A-1-2");
    expect(nextBin(bins, ["A-2-1"], null)).toBe("A-2-1");
    expect(nextBin(bins, [], "A-1-1")).toBeNull();
  });
  it("ช่องที่นับล่าสุด", () => {
    expect(lastCountedBin([L({ location_code: "X", counted_qty: 1, counted_at: "2026-12-01T01:00:00Z" }), L({ location_code: "Y", counted_qty: 1, counted_at: "2026-12-02T01:00:00Z", counted_by: "b" })]))
      .toEqual({ code: "Y", at: "2026-12-02T01:00:00Z", by: "b" });
    expect(lastCountedBin([L({})])).toBeNull();
  });
});

describe("พร้อมปรับยอด + รายการที่จะปรับ", () => {
  const lines = [
    L({ product_id: "A", product_sku: "A", system_qty: 10, counted_qty: 4, location_code: "X" }),   // over
    L({ product_id: "B", product_sku: "B", system_qty: 100, counted_qty: 98, location_code: "X" }), // minor
    L({ product_id: "C", product_sku: "C", system_qty: 5, counted_qty: 5, location_code: "Y" }),    // match
    L({ product_id: "D", product_sku: "D", system_qty: 3, counted_qty: null }),                     // uncounted
  ];
  const totals = skuTotals(lines);
  const bins = { total: 2, complete: true, remaining: [] as string[] };
  it("เกินเกณฑ์ยังไม่นับซ้ำ = แค่เตือน ปิดรอบได้", () => {
    const r = roundReadiness({ status: "counting", totals, reviews: [], th: TH, bins });
    expect(r.ready).toBe(true);
    expect(r.overUnchecked).toBe(1);
    expect(r.over.map((x) => x.sku)).toEqual(["A"]);
    expect(r.minor.map((x) => x.sku)).toEqual(["B"]);
    expect(r.uncountedSku.map((x) => x.sku)).toEqual(["D"]);
  });
  it("นับซ้ำแล้ว = ใช้ยอดนับซ้ำ · ไม่ขยับ D (ยังไม่นับ) และ C (ตรง)", () => {
    const reviews = [R({ product_id: "A", first_qty: 4, recount_qty: 6, status: "recounted" })];
    const r = roundReadiness({ status: "counting", totals, reviews, th: TH, bins });
    expect(r.ready).toBe(true);
    expect(r.overUnchecked).toBe(0);
    expect(applyPreview(totals, reviews).map((c) => [c.sku, c.final, c.delta])).toEqual([["A", 6, -4], ["B", 98, -2]]);
  });
  it("ไม่ปรับ (excluded) = ข้าม SKU นั้น · ยืนยันยอดโดยไม่นับซ้ำ = ยอดนับแรก", () => {
    expect(applyPreview(totals, [R({ product_id: "A", first_qty: 4, status: "excluded" })]).map((c) => c.sku)).toEqual(["B"]);
    expect(applyPreview(totals, [R({ product_id: "A", first_qty: 4, status: "approved" })])[0]).toMatchObject({ sku: "A", final: 4 });
  });
  it("ช่องไม่ครบ = ปรับไม่ได้", () => {
    const r = roundReadiness({ status: "counting", totals, reviews: [R({ product_id: "A", first_qty: 4, status: "excluded" })], th: TH, bins: { total: 3, complete: false, remaining: ["Z"] } });
    expect(r.ready).toBe(false);
    expect(r.blockers[0]).toContain("1 ช่อง");
  });
});

describe("รอบค้าง + เกณฑ์", () => {
  it("เปิดเกิน 7 วัน = ค้าง", () => {
    const now = Date.parse("2026-12-07T00:00:00Z");
    expect(staleInfo("2026-07-09T13:07:21Z", now)).toEqual({ days: 150, stale: true });
    expect(staleInfo("2026-12-03T00:00:00Z", now).stale).toBe(false);
  });
  it("เกณฑ์ติดลบ/ไม่ใช่ตัวเลข = ไม่รับ", () => {
    expect(cleanThresholds({ pct: "10", abs: 5 })).toEqual({ pct: 10, abs: 5 });
    expect(cleanThresholds({ pct: -1, abs: 5 })).toBeNull();
    expect(cleanThresholds({ pct: "x", abs: 5 })).toBeNull();
  });
});

describe("ปิดรอบตามส่วนต่าง (ของขายระหว่างนับไม่เด้งกลับ)", () => {
  it("ระบบ 10 นับได้ 9 ขายระหว่างรอบ 3 → เหลือ 6 (ไม่ใช่ 9)", () => {
    expect(applyTarget(9, 10, 7)).toEqual({ target: 6, moved: -3, applied: -1, clamped: false });
  });
  it("ไม่มีเคลื่อนไหว = ยอดที่นับได้", () => {
    expect(applyTarget(12, 10, 10)).toEqual({ target: 12, moved: 0, applied: 2, clamped: false });
  });
  it("รับเข้าระหว่างนับ = บวกเพิ่มให้", () => {
    expect(applyTarget(10, 10, 15).target).toBe(15);
  });
  it("ขายออกมากกว่าที่นับได้ → 0 ไม่ติดลบ", () => {
    expect(applyTarget(1, 10, 5)).toEqual({ target: 0, moved: -5, applied: -5, clamped: true });
  });
  it("รวมยอดเมื่อสองคนนับช่องเดียวกัน", () => {
    expect(mergeCountQty(5, 3, null)).toBe(8);
    expect(mergeCountQty(5, 7, 4)).toBe(8);   // เราเห็น 4 แล้วนับเพิ่มเป็น 7 (+3)
    expect(mergeCountQty(0, 0, 4)).toBe(0);
  });
});
