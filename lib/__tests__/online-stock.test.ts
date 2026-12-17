import { describe, it, expect } from "vitest";
import {
  deriveStock, inView, countViews, matchesSearch, coverLabel, suggestRefillQty, refillCandidates, normalizeLowRules, lowAtFor, setParentLowAt, setDefaultLowAt, sortEvents,
  centralStock, shopGaps, stockTier, displayName,
  DEFAULT_LOW_AT, MISMATCH_TOLERANCE, type OnlineStockRow,
} from "@/lib/online-stock";
import { rawFromSlim } from "@/lib/online-stock-server";
import { shopVariantsOf } from "@/lib/platform-variant-match";

const row = (over: Partial<OnlineStockRow> = {}): OnlineStockRow => ({
  sku_id: "s1", code: "BELTA001-01", name: "เข็มขัด", color: "ดำ", parent_id: "p1", parent_code: "BELTA001", brand_id: "b1", image_key: null,
  shops: {}, sold: 0, pending: 0, pending_orders: 0, erp: null, low_at: DEFAULT_LOW_AT, low_at_custom: false, ...over,
});

describe("deriveStock", () => {
  it("ร้านโชว์ไม่เท่ากัน + บางร้าน 0 + ขายได้ = หมดบางร้าน / ขายได้แต่หมด / ไม่ตรงกัน (ตัวอย่างจริง BELTA001-01)", () => {
    const d = deriveStock(row({ sold: 169, shops: { shopee: { stock: 0, listings: 1 }, lazada: { stock: 10, listings: 1 }, tiktok: { stock: 139, listings: 1 }, line_shopping: { stock: 458, listings: 1 } } }));
    expect(d.ref).toBe(458); expect(d.min).toBe(0);
    expect(d.flags).toEqual(expect.arrayContaining(["out_some", "sold_out", "mismatch"]));
    expect(d.flags).not.toContain("out_all");
  });
  it("ต่างกันไม่เกินเกณฑ์ = ไม่นับไม่ตรงกัน", () => {
    const d = deriveStock(row({ shops: { shopee: { stock: 175, listings: 1 }, lazada: { stock: 175 + MISMATCH_TOLERANCE, listings: 1 } } }));
    expect(d.flags).not.toContain("mismatch");
  });
  it("ทุกร้าน 0 = หมดทุกร้าน ไม่ขึ้นควรเติม", () => {
    const d = deriveStock(row({ sold: 5, shops: { shopee: { stock: 0, listings: 1 }, tiktok: { stock: 0, listings: 1 } } }));
    expect(d.flags).toContain("out_all"); expect(d.flags).not.toContain("refill");
  });
  it("เหลือ ≤ จุดเตือน = ใกล้หมด · ใช้จุดเตือนรายรุ่น", () => {
    expect(deriveStock(row({ shops: { shopee: { stock: 3, listings: 1 } } })).flags).toContain("low");
    expect(deriveStock(row({ low_at: 10, shops: { shopee: { stock: 8, listings: 1 } } })).flags).toContain("low");
    expect(deriveStock(row({ low_at: 0, shops: { shopee: { stock: 1, listings: 1 } } })).flags).not.toContain("low");
  });
  it("พอขายกี่วัน = (ยอดอ้างอิง − รอส่ง) ÷ ขายต่อวัน", () => {
    const d = deriveStock(row({ sold: 30, pending: 2, shops: { shopee: { stock: 12, listings: 1 } } }), 30);
    expect(d.perDay).toBe(1); expect(d.coverDays).toBe(10); expect(d.flags).toContain("refill");
  });
  it("ไม่มียอดขาย = ไม่รู้พอขายกี่วัน", () => {
    expect(deriveStock(row({ shops: { shopee: { stock: 50, listings: 1 } } })).coverDays).toBeNull();
  });
  it("ขายแต่ไม่อยู่บนร้าน", () => {
    const d = deriveStock(row({ sold: 4 }));
    expect(d.flags).toEqual(["not_listed"]); expect(d.ref).toBeNull();
  });
  it("ยอด 100 พอดี = ป้ายยอดลอย (ไม่ใช่ป้ายต้องดู)", () => {
    const r = row({ shops: { lazada: { stock: 100, listings: 1 } } });
    expect(deriveStock(r).flags).toContain("placeholder");
    expect(inView("attention", r)).toBe(false);
  });
  it("ร้านไม่ส่งตัวเลข (null) ไม่นับเป็น 0", () => {
    const d = deriveStock(row({ shops: { shopee: { stock: null, listings: 1 }, lazada: { stock: 20, listings: 1 } } }));
    expect(d.flags).not.toContain("out_some"); expect(d.ref).toBe(20);
  });
});

describe("กลุ่ม (การ์ดตัวเลข)", () => {
  it("นับกลุ่มถูก", () => {
    const rows = [
      row({ sku_id: "a", sold: 10, pending: 1, shops: { shopee: { stock: 0, listings: 1 }, lazada: { stock: 50, listings: 1 } } }),
      row({ sku_id: "b", shops: { shopee: { stock: 2, listings: 1 } } }),
      row({ sku_id: "c", sold: 3 }),
      row({ sku_id: "d", shops: { shopee: { stock: 40, listings: 1 } } }),
    ];
    const c = countViews(rows);
    expect(c.all).toBe(4); expect(c.pending).toBe(1); expect(c.sold_out).toBe(1); expect(c.mismatch).toBe(1);
    expect(c.low).toBe(1); expect(c.not_listed).toBe(1); expect(c.attention).toBe(3);
  });
  it("ค้นรหัส/รุ่น/ชื่อ/สี ไม่สนตัวพิมพ์", () => {
    expect(matchesSearch(row(), "belta001")).toBe(true);
    expect(matchesSearch(row(), "ดำ")).toBe(true);
    expect(matchesSearch(row(), "zzz")).toBe(false);
  });
});

describe("ข้อความ + จำนวนแนะนำเติม", () => {
  it("coverLabel", () => {
    expect(coverLabel(null)).toBe("—"); expect(coverLabel(0.4)).toBe("< 1 วัน"); expect(coverLabel(9.9)).toBe("9 วัน"); expect(coverLabel(400)).toBe("> 1 ปี");
  });
  it("แนะนำเติมให้พอขาย 28 วัน (อย่างน้อย 1)", () => {
    expect(suggestRefillQty(row({ sold: 30, shops: { shopee: { stock: 5, listings: 1 } } }))).toBe(23);
    expect(suggestRefillQty(row({ shops: { shopee: { stock: 5, listings: 1 } } }))).toBe(1);
  });
  it("ตั้งยอดคลังออนไลน์แล้ว = คิดจากสต๊อกกลาง (คลัง − จอง) ไม่ใช่ยอดร้าน", () => {
    // ขาย 30/30วัน = 1/วัน → เป้า 28 · คลัง 10 จอง 4 → เหลือ 6 → สั่ง 22 (ยอดร้าน 50 ไม่เกี่ยว)
    expect(suggestRefillQty(row({ sold: 30, erp: 10, pending: 4, shops: { shopee: { stock: 50, listings: 1 } } }))).toBe(22);
  });
});

describe("refillCandidates — ตัวที่ควรสั่งซื้อเติมคลังออนไลน์", () => {
  it("เอาเฉพาะตัวที่ขายได้และใกล้หมด · เรียงพอขายน้อยสุดก่อน · ไม่รู้ยอดเลย = ข้าม", () => {
    const list = refillCandidates([
      row({ sku_id: "a", code: "A", sold: 30, erp: 20 }),                                   // พอ 20 วัน → ไม่ต้องเติม
      row({ sku_id: "b", code: "B", sold: 30, erp: 5 }),                                    // พอ 5 วัน
      row({ sku_id: "c", code: "C", sold: 60, erp: 0 }),                                    // หมด
      row({ sku_id: "d", code: "D", sold: 0, erp: 0 }),                                     // ไม่มียอดขาย
      row({ sku_id: "e", code: "E", sold: 30 }),                                            // ไม่รู้ยอด
      row({ sku_id: "f", code: "F", sold: 30, shops: { shopee: { stock: 3, listings: 1 } } }), // ยังไม่ตั้งยอดคลัง ใช้ยอดร้าน
    ]);
    expect(list.map((c) => c.code)).toEqual(["C", "F", "B"]);
    expect(list.find((c) => c.code === "F")?.from_shop).toBe(true);
    expect(list.find((c) => c.code === "C")?.suggest).toBe(56);
  });
});

describe("จุดเตือนรายรุ่น", () => {
  it("ค่าผิดรูป = ค่าเริ่ม · ค่าติดลบ/ไม่ใช่ตัวเลขถูกทิ้ง", () => {
    expect(normalizeLowRules(null)).toEqual({ default: DEFAULT_LOW_AT, parents: {} });
    expect(normalizeLowRules({ default: 5, parents: { p1: 2, p2: -1, p3: "x" } })).toEqual({ default: 5, parents: { p1: 2 } });
  });
  it("ตั้ง/ล้าง/ค่าเริ่ม ไม่แก้ของเดิม (ย้อนกลับได้)", () => {
    const r0 = normalizeLowRules({ default: 3, parents: {} });
    const r1 = setParentLowAt(r0, "p1", 8);
    expect(lowAtFor(r1, "p1")).toEqual({ lowAt: 8, custom: true });
    expect(lowAtFor(r0, "p1")).toEqual({ lowAt: 3, custom: false });
    const r2 = setParentLowAt(r1, "p1", null);
    expect(r2.parents).toEqual({});
    expect(setDefaultLowAt(r1, 6)).toEqual({ default: 6, parents: { p1: 8 } });
    expect(lowAtFor(r1, null)).toEqual({ lowAt: 3, custom: false });
  });
});

describe("ประวัติ", () => {
  it("เรียงใหม่สุดก่อน + ตัดตาม limit", () => {
    const ev = sortEvents([
      { at: "2026-11-01T00:00:00Z", kind: "sale", qty: -1, label: "a", sub: null, href: null },
      { at: "2026-11-20T00:00:00Z", kind: "return", qty: 1, label: "b", sub: null, href: null },
      { at: "2026-11-10T00:00:00Z", kind: "move", qty: 5, label: "c", sub: null, href: null },
    ], 2);
    expect(ev.map((e) => e.label)).toEqual(["b", "c"]);
  });
});

describe("rawFromSlim → shopVariantsOf อ่านได้เหมือน raw เต็ม", () => {
  it("Lazada / TikTok / LINE / Shopee API / Shopee ไฟล์", () => {
    expect(shopVariantsOf("lazada", rawFromSlim("lazada", { id: "1", brand_id: null, status: null, lz: [{ seller_sku: "A-01", quantity: 4 }] }))[0]).toMatchObject({ sku: "A-01", stock: 4 });
    expect(shopVariantsOf("tiktok", rawFromSlim("tiktok", { id: "1", brand_id: null, status: null, tt: [{ seller_sku: "A-01", stock: 7 }] }))[0]).toMatchObject({ sku: "A-01", stock: 7 });
    expect(shopVariantsOf("line_shopping", rawFromSlim("line_shopping", { id: "1", brand_id: null, status: null, ln: [{ sku: "A-01", availableNumber: 2 }] }))[0]).toMatchObject({ sku: "A-01", stock: 2 });
    expect(shopVariantsOf("shopee", rawFromSlim("shopee", { id: "1", brand_id: null, status: null, spm: [{ sku: "A-01", stock: 9, model_id: 5 }], spid: 1 }))[0]).toMatchObject({ sku: "A-01", stock: 9 });
    expect(shopVariantsOf("shopee", rawFromSlim("shopee", { id: "1", brand_id: null, status: null, spm: [], spsku: "B-01", spid: 2, spst: 3 }))[0]).toMatchObject({ sku: "B-01", stock: 3 });
    expect(shopVariantsOf("shopee", rawFromSlim("shopee", { id: "1", brand_id: null, status: null, spi: [{ sku: "C-01", stock: 1 }] }))[0]).toMatchObject({ sku: "C-01", stock: 1 });
  });
});

describe("สต๊อกกลาง (สเปก 6 ธ.ค.)", () => {
  it("สต๊อกกลาง = คลังออนไลน์ − จอง · ไม่มีแถวคลัง = ยังไม่ตั้งยอด (null)", () => {
    expect(centralStock(row({ erp: 124, pending: 4 }))).toBe(120);
    expect(centralStock(row({ erp: null, pending: 4 }))).toBeNull();
  });
  it("ร้านไม่ตรง: เทียบกับสต๊อกกลาง · บอกร้าน + ส่วนต่าง เรียงมากสุดก่อน", () => {
    const r = row({ erp: 124, pending: 4, shops: { shopee: { stock: 0, listings: 1 }, tiktok: { stock: 122, listings: 1 }, line_shopping: { stock: 458, listings: 1 } } });
    expect(shopGaps(r)).toEqual([{ shop: "line_shopping", diff: 338 }, { shop: "shopee", diff: -120 }]);
    expect(deriveStock(r).flags).toContain("mismatch");
  });
  it("ยังไม่ตั้งยอดกลาง = ไม่มีส่วนต่าง แต่ยังเทียบร้านกันเองได้", () => {
    const r = row({ shops: { shopee: { stock: 0, listings: 1 }, line_shopping: { stock: 458, listings: 1 } } });
    expect(shopGaps(r)).toEqual([]);
    expect(deriveStock(r).flags).toContain("mismatch");
  });
  it("ร้านตรงกับสต๊อกกลาง = ไม่ขึ้นไม่ตรง (แม้ร้านต่างกันเองนิดหน่อย)", () => {
    const r = row({ erp: 38, pending: 2, shops: { shopee: { stock: 36, listings: 1 }, lazada: { stock: 35, listings: 1 } } });
    expect(deriveStock(r).flags).not.toContain("mismatch");
  });
  it("แบ่ง 3 ระดับ: ขายได้แต่หมด = ด่วน · ไม่ตรงแต่มียอดขาย = ควรดู · ไม่มียอดขาย = ไว้ทีหลัง", () => {
    expect(stockTier(row({ sold: 5, shops: { shopee: { stock: 0, listings: 1 }, lazada: { stock: 10, listings: 1 } } }))).toBe("urgent");
    expect(stockTier(row({ erp: 3, pending: 5, shops: { shopee: { stock: 0, listings: 1 } } }))).toBe("urgent");
    expect(stockTier(row({ sold: 2, shops: { shopee: { stock: 20, listings: 1 }, lazada: { stock: 60, listings: 1 } } }))).toBe("review");
    expect(stockTier(row({ shops: { shopee: { stock: 20, listings: 1 }, lazada: { stock: 60, listings: 1 } } }))).toBe("later");
    expect(stockTier(row({ shops: { shopee: { stock: 20, listings: 1 } } }))).toBeNull();
    const c = countViews([row({ sold: 5, shops: { shopee: { stock: 0, listings: 1 }, lazada: { stock: 10, listings: 1 } } })]);
    expect(c.urgent).toBe(1); expect(c.attention).toBe(1);
  });
  it("ชื่อที่โชว์: SKU มีแค่สี → ใช้ชื่อรุ่น", () => {
    expect(displayName({ name: null, color: "ดำ", parent_name: "กระเป๋าสตางค์ TTM131", parent_code: "TTM131" })).toBe("กระเป๋าสตางค์ TTM131 · ดำ");
    expect(displayName({ name: "เข็มขัด สีดำ", color: "ดำ", parent_name: null, parent_code: null })).toBe("เข็มขัด สีดำ");
  });
});
