import { describe, it, expect } from "vitest";
import { setAvailable, explodeLines, setUnitCost, parseShopSetCode, parsePlusSetCode, parseAnySetCode, splitSetParts, variantSuffixes, planSetDrafts, defaultSetName, type SetRecipe } from "@/lib/sku-set";

const items = [{ sku_id: "w", code: "MGN369-01L", qty: 1 }, { sku_id: "b", code: "TTM061-04", qty: 1 }, { sku_id: "box", code: "BOX-01", qty: 1 }];

describe("setAvailable", () => {
  it("ยอดชุด = ชิ้นที่เหลือน้อยสุด + บอกคอขวด", () => {
    const r = setAvailable(items, (id) => ({ w: 9, b: 4, box: 30 } as Record<string, number>)[id]);
    expect(r.sets).toBe(4); expect(r.bottleneck).toBe("b");
  });
  it("จำนวนต่อชุด > 1 ปัดลง", () => {
    expect(setAvailable([{ sku_id: "p", code: "P", qty: 3 }], () => 25).sets).toBe(8);
  });
  it("ไม่มีข้อมูลทุกชิ้น = null · บางชิ้นไม่มี = นับ 0 · ติดลบ = 0", () => {
    expect(setAvailable(items, () => null).sets).toBeNull();
    expect(setAvailable(items, (id) => (id === "w" ? 5 : id === "b" ? null : 9)).sets).toBe(0);
    expect(setAvailable(items, (id) => (id === "w" ? -3 : 9)).sets).toBe(0);
  });
  it("กล่องหมด = ชุดหมด (ข้อเสนอ 6)", () => {
    expect(setAvailable(items, (id) => (id === "box" ? 0 : 10)).bottleneck).toBe("box");
  });
});

describe("explodeLines", () => {
  const recipes = new Map<string, SetRecipe>([["SET", { bundle_id: "x", set_sku_id: "SET", set_code: "LM-GS140-L", name: null, items: [{ sku_id: "w", code: "W", qty: 1 }, { sku_id: "p", code: "P", qty: 3 }] }]]);
  it("แตกชุดเป็นชิ้น × จำนวนชุด · บรรทัดธรรมดาคงเดิม", () => {
    const out = explodeLines([{ sku_id: "SET", qty: 2, code: "LM-GS140-L", order_id: "o1" }, { sku_id: "z", qty: 1, code: "Z", order_id: "o1" }], recipes);
    expect(out.map((l) => [l.sku_id, l.qty, l.from_set?.set_code ?? null])).toEqual([["w", 2, "LM-GS140-L"], ["p", 6, "LM-GS140-L"], ["z", 1, null]]);
    expect(out[0].order_id).toBe("o1");
  });
  it("sku ว่างไม่พัง", () => { expect(explodeLines([{ sku_id: null, qty: 1 }], recipes)).toHaveLength(1); });
});

describe("setUnitCost", () => {
  it("รวมต้นทุนชิ้น × จำนวน", () => { expect(setUnitCost([{ sku_id: "a", code: "A", qty: 2 }, { sku_id: "b", code: "B", qty: 1 }], (id) => (id === "a" ? 100.5 : 50)).cost).toBe(251); });
  it("ชิ้นไหนไม่มีต้นทุน = null + บอกตัวที่ขาด", () => {
    const r = setUnitCost(items, (id) => (id === "box" ? null : 10));
    expect(r.cost).toBeNull(); expect(r.missing).toEqual(["BOX-01"]);
  });
});

describe("อ่านสูตรจากรหัสบนร้าน", () => {
  const known = new Set(["MGN369-01L", "MGN369-01M", "TTM061-04", "MGN236-01/1L", "TTM090-03", "LJER146-01", "LJRG31-01/49", "WK21-01"]);
  const isKnown = (c: string) => known.has(c.toUpperCase());
  it("parseShopSetCode", () => {
    expect(parseShopSetCode("LM-GS140(MGN369-01L,TTM061-04)")).toEqual({ base: "LM-GS140", inner: "MGN369-01L,TTM061-04" });
    expect(parseShopSetCode("LM-GS192 (WK38-01,TTM061-04)")?.base).toBe("LM-GS192");
    expect(parseShopSetCode("MGN369-01")).toBeNull();
    expect(parseShopSetCode("ABC(ไซซ์ L)")).toBeNull();
  });
  it("splitSetParts: , + / ปน และ / ที่เป็นส่วนของรหัส", () => {
    expect(splitSetParts("MGN236-01/1L,TTM090-03", isKnown).map((p) => p.code)).toEqual(["MGN236-01/1L", "TTM090-03"]);
    expect(splitSetParts("MGN369-01L+TTM061-04+WK21-01", isKnown).every((p) => p.known)).toBe(true);
    expect(splitSetParts("LJER146-01/LJRG31-01/49", isKnown).map((p) => p.code)).toEqual(["LJER146-01", "LJRG31-01/49"]);
    expect(splitSetParts("LJER146-01/LJRG31-01/51", isKnown)).toEqual([{ code: "LJER146-01", known: true }, { code: "LJRG31-01/51", known: false }]);
    expect(splitSetParts("XX-1,TTM061-04", isKnown)[0]).toEqual({ code: "XX-1", known: false });
  });
  it("variantSuffixes: L/M/S · 49/51 · เดาไม่ได้ = ลำดับ", () => {
    expect(variantSuffixes(["MGN369-01L,TTM061-04", "MGN369-01M,TTM061-04", "MGN369-01S,TTM061-04"])).toEqual(["L", "M", "S"]);
    expect(variantSuffixes(["A/49", "A/51"])).toEqual(["49", "51"]);
    expect(variantSuffixes(["AAAAAAAAAA,X", "BBBBBBBBBB,Y"])).toEqual(["1", "2"]);
    expect(variantSuffixes(["only"])).toEqual([""]);
  });
  it("planSetDrafts: ไซซ์ = ชุดแยก · หลายร้านรหัสเดียว = ชุดเดียว · ชิ้นซ้ำ = จำนวนต่อชุด", () => {
    const d = planSetDrafts([
      { code: "LM-GS140(MGN369-01L,TTM061-04)", shop: "shopee", sold: 5 },
      { code: "LM-GS140(MGN369-01L,TTM061-04)", shop: "lazada", sold: 2 },
      { code: "LM-GS140(MGN369-01M,TTM061-04)", shop: "shopee" },
      { code: "BS-1(TTM061-04,TTM061-04)", shop: "shopee" },
      { code: "MGN369-01L" },
    ], isKnown);
    expect(d.map((x) => x.set_code)).toEqual(["LM-GS140-L", "BS-1", "LM-GS140-M"]);
    expect(d[0].shop_codes).toHaveLength(2); expect(d[0].sold).toBe(7);
    expect(d[1].parts).toEqual([{ code: "TTM061-04", known: true, qty: 2 }]);
    expect(defaultSetName(d[1])).toBe("Gift set TTM061-04×2");
  });
  it("parsePlusSetCode: รหัส A+B ไม่มีวงเล็บ (2026-12-18)", () => {
    expect(parsePlusSetCode("SHB05-04+BSAC007-06")).toEqual({ base: "SHB05-04+BSAC007-06", inner: "SHB05-04+BSAC007-06" });
    expect(parsePlusSetCode("shb05-04+bsac007-06")?.base).toBe("SHB05-04+BSAC007-06");
    expect(parsePlusSetCode("A1-01+B2-02+C3-03")?.inner).toBe("A1-01+B2-02+C3-03");
    expect(parsePlusSetCode("MGN369-01")).toBeNull();
    expect(parsePlusSetCode("MGN369-01+")).toBeNull();
    expect(parsePlusSetCode("ฟรี+ของแถม")).toBeNull();
    expect(parsePlusSetCode("SIZE+1")).toBeNull();
    expect(parsePlusSetCode("LM-GS140(MGN369-01L+TTM061-04)")).toBeNull();
    expect(parseAnySetCode("SHB05-04+BSAC007-06")).toBeNull();
    expect(parseAnySetCode("SHB05-04+BSAC007-06", { plus: true })?.base).toBe("SHB05-04+BSAC007-06");
    expect(parseAnySetCode("LM-GS140(MGN369-01L,TTM061-04)", { plus: true })?.base).toBe("LM-GS140");
  });
  it("planSetDrafts plus: รหัสชุด = รหัสร้าน · หลายร้าน (ตัวพิมพ์ต่าง) = ชุดเดียว · A+A = ×2 · ปิด plus = ไม่อ่าน", () => {
    const codes = [
      { code: "MGN369-01L+TTM061-04", shop: "shopee", sold: 3 },
      { code: "mgn369-01l+ttm061-04", shop: "lazada", sold: 1 },
      { code: "TTM061-04+TTM061-04", shop: "shopee" },
      { code: "MGN369-01L+ZZ9-99", shop: "tiktok" },
    ];
    const d = planSetDrafts(codes, isKnown, { plus: true });
    expect(d.map((x) => x.set_code)).toEqual(["MGN369-01L+TTM061-04", "MGN369-01L+ZZ9-99", "TTM061-04+TTM061-04"]);
    expect(d[0].shop_codes).toHaveLength(2); expect(d[0].sold).toBe(4);
    expect(d[1].parts.find((p) => p.code === "ZZ9-99")?.known).toBe(false);
    expect(d[2].parts).toEqual([{ code: "TTM061-04", known: true, qty: 2 }]);
    expect(planSetDrafts(codes, isKnown)).toEqual([]);
  });
});
