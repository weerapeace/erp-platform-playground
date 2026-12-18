import { describe, it, expect } from "vitest";
import { normalizeShopCode, suggestSku, resolveSku, mapKey, type MatchSku, type StoredMapping , slashlessKey, engraveBase, normalizeEngraveRules, DEFAULT_ENGRAVE_RULES, HIGH_SCORE } from "@/lib/online-stock-match";

const sku = (code: string, color: string | null = null, parent = "p1"): MatchSku => ({ id: `id-${code}`, code, color, parent_id: parent });

describe("normalizeShopCode", () => {
  it("ตัดตัวเลขจำนวนนำหน้าที่ร้านใส่ + ช่องว่าง", () => {
    expect(normalizeShopCode("6   THREAD-60#929")).toBe("THREAD-60#929");
    expect(normalizeShopCode("  BELTA001-01 ")).toBe("BELTA001-01");
    expect(normalizeShopCode("60 THREAD")).toBe("60 THREAD");   // ช่องว่างเดียว = ส่วนของรหัส ไม่ตัด
  });
});

describe("suggestSku", () => {
  const byCode = new Map([["THREAD-60#929", sku("THREAD-60#929")], ["MGN150-03", sku("MGN150-03", "น้ำตาล")]]);
  it("รหัสตรงหลังตัดตัวเลขนำหน้า = มั่นใจ", () => {
    expect(suggestSku("6   THREAD-60#929", null, byCode, [])).toMatchObject({ confidence: "high", sku: { code: "THREAD-60#929" } });
  });
  it("ตัวพิมพ์ต่าง (ในรุ่นเดียวกัน) = มั่นใจ", () => {
    expect(suggestSku("belta001-01", null, new Map(), [sku("BELTA001-01")])).toMatchObject({ confidence: "high" });
  });
  it("ตัดไซซ์ท้ายรหัส = น่าจะใช่", () => {
    expect(suggestSku("MGN150-03M", null, byCode, [])).toMatchObject({ confidence: "medium", sku: { code: "MGN150-03" } });
  });
  it("ชื่อสีในตัวเลือกตรง SKU เดียวในรุ่น = น่าจะใช่", () => {
    const parent = [sku("SEA01-01", "ดำ"), sku("SEA01-02", "น้ำตาล")];
    expect(suggestSku("SEA-011-1000", "สี: น้ำตาล", new Map(), parent)).toMatchObject({ confidence: "medium", sku: { code: "SEA01-02" } });
  });
  it("สีตรงหลายตัว = ไม่เดาจากสี", () => {
    const parent = [sku("A-01", "ดำ"), sku("A-02", "ดำ")];
    expect(suggestSku("X-1", "ดำ", new Map(), parent)).toBeNull();
  });
  it("รุ่นมี SKU เดียว = เดา", () => {
    expect(suggestSku("ZZZ", "ไม่รู้", new Map(), [sku("ONLY-01")])).toMatchObject({ confidence: "low" });
  });
  it("รหัสชุด A+B / ชุด(A,B) = ไม่เดาเป็นชิ้นเดียว (2026-12-18)", () => {
    const parent = [sku("SHB05-04", "เทา"), sku("SHB05-08", "เหลืองอ่อน")];
    const byCode = new Map([["SHB05-04", parent[0]]]);
    expect(suggestSku("SHB05-04+BSAC007-06", "Color: เทา | 04", byCode, parent)).toBeNull();
    expect(suggestSku("LM-GS140(SHB05-04,TTM061-04)", "เทา", byCode, parent)).toBeNull();
    expect(suggestSku("SHB05-04+BSAC007-06", null, new Map([["SHB05-04+BSAC007-06", parent[0]]]), parent)).toMatchObject({ confidence: "high" });
  });
  it("ไม่มีอะไรเลย = null", () => {
    expect(suggestSku("IG-P001-S09", null, new Map(), [])).toBeNull();
    expect(suggestSku(null, null, new Map(), [])).toBeNull();
  });
});

describe("resolveSku", () => {
  const maps = new Map<string, StoredMapping>([
    [mapKey("shopee", "SEA-011-1000"), { platform: "shopee", marketplace_sku: "SEA-011-1000", sku_id: "s-sea", is_active: true }],
    [mapKey("shopee", "IG-P001"), { platform: "shopee", marketplace_sku: "IG-P001", sku_id: null, is_active: false }],
    [mapKey("shopee", "BELTA001-01"), { platform: "shopee", marketplace_sku: "BELTA001-01", sku_id: null, is_active: true }],
  ]);
  const byCode = new Map([["BELTA001-01", { id: "s-belt" }]]);
  it("คู่ที่ยืนยันแล้วชนะรหัสตรง", () => expect(resolveSku("shopee", "SEA-011-1000", maps, byCode)).toEqual({ skuId: "s-sea", via: "mapping" }));
  it("ไม่ต้องจับคู่ = ignored", () => expect(resolveSku("shopee", "IG-P001", maps, byCode)).toEqual({ skuId: null, via: "ignored" }));
  it("ยกเลิกคู่แล้ว (sku_id ว่าง) = กลับไปใช้รหัสตรง", () => expect(resolveSku("shopee", "BELTA001-01", maps, byCode)).toEqual({ skuId: "s-belt", via: "code" }));
  it("คู่ของร้านหนึ่งไม่ใช้กับอีกร้าน", () => expect(resolveSku("lazada", "SEA-011-1000", maps, byCode)).toEqual({ skuId: null, via: "none" }));
  const byCode2 = new Map([["TTM130-05", { id: "s-05" }], ["MGN236-01M", { id: "s-m" }]]);
  it("รหัสสลักชื่อ → SKU หลัก (2026-12-18)", () => expect(resolveSku("lazada", "TTM130-05G/1", maps, byCode2)).toEqual({ skuId: "s-05", via: "code" }));
  it("รหัสสลักชื่อคงไซซ์ท้าย", () => expect(resolveSku("tiktok", "MGN236-01N/1M", maps, byCode2)).toEqual({ skuId: "s-m", via: "code" }));
  it("ไม่มี SKU หลักตรงตัว = ไม่เดา", () => expect(resolveSku("shopee", "TTM999-05G/1", maps, byCode2)).toEqual({ skuId: null, via: "none" }));
  it("ไซซ์แหวน /55 ไม่ใช่สลัก", () => expect(resolveSku("shopee", "LJRG30-01/55", maps, new Map([["LJRG30-01", { id: "r" }]]))).toEqual({ skuId: null, via: "none" }));
});

describe("เดาแบบตัด /เลข", () => {
  const sku = (code: string) => ({ id: code, code, color: null, parent_id: "p" });
  const bySlash = new Map([[slashlessKey("MGN236-02/1L"), sku("MGN236-02/1L")], [slashlessKey("MGN236-02/1"), sku("MGN236-02/1")]]);
  it("รหัสร้านไม่มี /1 → เดาเป็น SKU ที่มี /1 (มั่นใจ)", () => {
    const s = suggestSku("MGN236-02L", null, new Map(), [], bySlash);
    expect(s?.sku.code).toBe("MGN236-02/1L"); expect(s?.confidence).toBe("high");
  });
  it("ไซซ์ที่ยังไม่มี → เดาเป็นสีที่มี /1 (น่าจะใช่)", () => {
    const s = suggestSku("MGN236-02XXXL", null, new Map(), [], new Map([[slashlessKey("MGN236-02/1"), sku("MGN236-02/1")]]));
    expect(s?.sku.code).toBe("MGN236-02/1"); expect(s?.confidence).toBe("medium");
  });
});

describe("รหัสสลักชื่อ (สเปก 6 ธ.ค. ข้อ 5)", () => {
  it("ตัดตัวอักษรสลัก + /เลข 1 หลัก → ตัวฐาน (ตัวอย่างจริง)", () => {
    expect(engraveBase("TTM131-03D/1")).toEqual({ base: "TTM131-03", suffix: "D/1" });
    expect(engraveBase("WK45-01N/2")).toEqual({ base: "WK45-01", suffix: "N/2" });
    expect(engraveBase("TTM130-04G/1")).toEqual({ base: "TTM130-04", suffix: "G/1" });
    expect(engraveBase("MGN236-01/1M")).toEqual({ base: "MGN236-01M", suffix: "/1" });
    expect(engraveBase("MGN350-01/1")).toEqual({ base: "MGN350-01", suffix: "/1" });
  });
  it("เลข 2 หลักขึ้นไปไม่ใช่สลัก (ไซซ์แหวน / ความยาวเข็มขัด) · ไม่มี / = ไม่ใช่", () => {
    expect(engraveBase("LJRG27-01/55")).toBeNull();
    expect(engraveBase("BPU03-02/120")).toBeNull();
    expect(engraveBase("BELTA001-01")).toBeNull();
    expect(engraveBase("SQ-5*38*15/38MM#NB")).toBeNull();
  });
  it("ปิดกฎ = ไม่ตัด · ตัวอักษรตั้งเองได้ · ค่าผิดรูป = ค่าเริ่ม", () => {
    expect(engraveBase("TTM131-03D/1", { ...DEFAULT_ENGRAVE_RULES, enabled: false })).toBeNull();
    expect(normalizeEngraveRules({ letters: ["d", " x ", "12", ""], maxDigits: 9 })).toEqual({ enabled: true, letters: ["D", "X"], maxDigits: 1 });
    expect(normalizeEngraveRules(null)).toEqual(DEFAULT_ENGRAVE_RULES);
  });
  it("suggestSku: รหัสสลักชื่อจับกับตัวฐานที่มีจริง = มั่นใจสูง (อยู่ในชุด ≥ 95%) · ไม่มีตัวฐาน = ไม่เดา", () => {
    const byCode = new Map([["TTM131-03", sku("TTM131-03", "น้ำตาล")]]);
    const s = suggestSku("TTM131-03D/1", null, byCode, [], undefined, DEFAULT_ENGRAVE_RULES);
    expect(s).toMatchObject({ confidence: "high", sku: { code: "TTM131-03" } });
    expect(s!.score).toBeGreaterThanOrEqual(HIGH_SCORE);
    expect(suggestSku("TTM131-03D/1", null, byCode, [])).toBeNull();   // ไม่ส่งกฎ = ไม่ใช้
    expect(suggestSku("TTM999-03D/1", null, byCode, [], undefined, DEFAULT_ENGRAVE_RULES)).toBeNull();
  });
  it("ตัดไซซ์ = ไม่ถึงเกณฑ์ชุดมั่นใจสูง", () => {
    const s = suggestSku("MGN150-03M", null, new Map([["MGN150-03", sku("MGN150-03")]]), []);
    expect(s!.score).toBeLessThan(HIGH_SCORE);
  });
});
