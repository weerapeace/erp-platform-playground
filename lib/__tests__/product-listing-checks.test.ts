import { describe, it, expect } from "vitest";
import {
  colorCodeOf, sizeBaseCode, withSharedImages, cmNumbers, descLines, duplicateLines, groupSkusByBase, isDuplicateLine, listingChecks, plainColor, priceSummary, realCustomSize, skuFlags,
  type ListingParent, type ListingSku,
} from "@/lib/product-listing-checks";

const sku = (code: string, color_th: string | null, color_en: string | null, list: number | null, fake: number | null, images = 1): ListingSku =>
  ({ code, color_th, color_en, list_price: list, fake_price: fake, images });
const parent = (over: Partial<ListingParent>): ListingParent => ({
  code: "X", introduction: null, description: "- วัสดุ: ผ้า\n- ผลิตในประเทศไทย", english_description: "- Material: Canvas\n- Made in Thailand",
  size: { length: 10, height: 10, thickness: 1 }, parent_images: 3, description_images: 2, skus: [sku("X-01", "ดำ", "Black (01)", 219, 390)], ...over,
});
const keys = (p: ListingParent) => listingChecks(p).map((c) => c.key);

describe("ตัวช่วยอ่านข้อความ", () => {
  it("descLines ตัดขีดนำหน้า + บรรทัดว่าง", () => {
    expect(descLines("- a\n\n•  b \r\n* c")).toEqual(["a", "b", "c"]);
  });
  it("duplicateLines ไม่สนตัวพิมพ์/ช่องว่าง/จุดท้าย", () => {
    expect(duplicateLines("- Made in Thailand\n- Weight\n- made in  thailand.")).toEqual(["Made in Thailand"]);
    expect(isDuplicateLine("made in thailand", ["Made in Thailand"])).toBe(true);
  });
  it("cmNumbers อ่านทั้ง ซม. และ cm", () => {
    expect(cmNumbers("- สายคล้องคอ: 42 ซม.\n- W 9 × H 11.5 cm")).toEqual([42, 11.5]);
  });
  it("plainColor ตัดรหัสท้ายชื่อ", () => {
    expect(plainColor("Black (01D)")).toBe("Black");
    expect(plainColor(null)).toBe("");
  });
});

describe("ไซซ์ที่ไม่มีรูป ใช้รูปตัวหลักสีเดียวกัน", () => {
  it("อ่านรหัสตัวหลัก", () => {
    expect(["MGN407-02L", "mgn369-01xxl", "CTL098-01-S", "LJRG02-01/53", "MGN407-02", "WK42-01D", "BMG15-01/1", "D4#GUN"].map(sizeBaseCode))
      .toEqual(["MGN407-02", "MGN369-01", "CTL098-01", "LJRG02-01", null, null, null, null]);
  });
  it("MGN407-02: L/M/S ไม่เตือนเรื่องรูป และจำนวนรูปของตัวเองไม่เปลี่ยน", () => {
    const s = withSharedImages([sku("MGN407-02", "น้ำตาล", "Brown", 219, 390, 6), sku("MGN407-02L", "น้ำตาล / L", "Brown", 219, 390, 0)]);
    expect(s[1]).toMatchObject({ images: 0, shared_from: "MGN407-02" });
    expect(s[0].shared_from).toBeUndefined();
    expect(keys(parent({ skus: s }))).toEqual([]);
  });
  it("ยังเตือน: ตัวหลักไม่มีรูป · คนละสี · ไม่มีตัวหลัก", () => {
    const s = withSharedImages([sku("A-01", "ดำ", "Black", 1, 2, 0), sku("A-01L", "ดำ / L", "Black", 1, 2, 0), sku("A-02", "แดง", "Red", 1, 2, 3), sku("A-02L", "ขาว / L", "White", 1, 2, 0), sku("A-03M", "ฟ้า", "Blue", 1, 2, 0)]);
    expect(s.filter((x) => skuFlags(x).images).map((x) => x.code)).toEqual(["A-01", "A-01L", "A-02L", "A-03M"]);
  });
});

describe("listingChecks — เคสจากข้อมูลจริง", () => {
  it("ข้อมูลครบ = ไม่เตือน", () => {
    expect(keys(parent({}))).toEqual([]);
  });

  it("BSTP016: บรรทัดซ้ำทั้งไทย/อังกฤษ · ไม่มีขนาด · ไม่มีรูป", () => {
    const k = keys(parent({
      description: "- วัสดุ: PU\n- ผลิตในประเทศไทย\n- อะไหล่ซิงค์\n- ผลิตในประเทศไทย\n- ความสูงหูหิ้ว: 86 ซม.",
      english_description: "- Made in Thailand\n- Weight: 120 g\n- Handle drop: 86 cm\n- Made in Thailand\n- Rust-resistant",
      size: null, parent_images: 0, skus: [1, 2, 3, 4, 5].map((i) => sku(`B-0${i}`, "ดำ", "Black", 99, 190, 0)),
    }));
    expect(k).toEqual(["desc_th_dup", "desc_en_dup", "size_missing", "parent_no_images", "sku_no_images"]);
  });

  it("WK46: ชื่อสีไทยเป็นอังกฤษ + อังกฤษเป็นไทย + ซม. ไม่ตรง", () => {
    const p = parent({
      description: "- วัสดุ: หนังวัว\n- สายคล้องคอ: 42 ซม.",
      english_description: "- Material: leather\n- Size: W 9 × H 11.5 × D 1 cm\n- Handle drop: 40 cm",
      skus: [sku("WK46-01", "Black", "ดำ (01)", 729, 1490), sku("WK46-02", "น้ำตาล", "น้ำตาล (02)", 729, 1490)],
    });
    const c = listingChecks(p);
    expect(c.map((x) => x.key)).toEqual(["desc_cm_mismatch", "color_th_english", "color_en_thai"]);
    expect(c[0].text).toContain("42");
    expect(c.find((x) => x.key === "color_en_thai")?.text).toContain("2");
  });

  it("SHB06: อังกฤษสั้นกว่าไทยมาก + ไม่มีราคาขีดฆ่า", () => {
    const k = keys(parent({
      description: "- a\n- b\n- c\n- d\n- e\n- f\n- g", english_description: "- Material: Canvas",
      skus: [sku("S-01", "ดำ", "Black", 790, 0), sku("S-02", "ครีม", "Cream", 790, null)],
    }));
    expect(k).toEqual(["desc_en_short", "fake_missing"]);
  });

  it("PIX47: ชื่อสีอังกฤษว่าง + SKU ไม่มีรูป", () => {
    expect(keys(parent({ skus: [sku("PIX47-01", "ดำ", null, 219, 390, 0)] }))).toEqual(["color_en_empty", "sku_no_images"]);
  });

  it("ไม่มี Description / ไม่มีราคาขาย / ขีดฆ่าต่ำกว่าราคาขาย", () => {
    const k = keys(parent({ description: "", english_description: null, skus: [sku("Z-01", "", "Red", 0, 0), sku("Z-02", "แดง", "Red", 500, 400)] }));
    expect(k).toEqual(["desc_th_empty", "desc_en_empty", "color_th_empty", "price_missing", "fake_missing", "fake_low"]);
  });
});

describe("skuFlags / priceSummary / groupSkusByBase", () => {
  it("skuFlags ชี้ช่องที่ผิด", () => {
    expect(skuFlags(sku("A", "Black", "ดำ", 729, 1490, 0))).toEqual({ colorTh: true, colorEn: true, listPrice: false, fakePrice: false, images: true });
  });
  it("priceSummary ราคาเท่ากันทุกสี + % ลด", () => {
    expect(priceSummary([sku("a", "ดำ", "B", 729, 1490), sku("b", "แดง", "R", 729, 1490)])).toEqual({ same: true, list: 729, fake: 1490, discountPct: 51 });
    expect(priceSummary([sku("a", "ดำ", "B", 790, 0)])).toEqual({ same: true, list: 790, fake: null, discountPct: null });
    expect(priceSummary([sku("a", "ดำ", "B", 100, 0), sku("b", "ดำ", "B", 200, 0)]).same).toBe(false);
  });
  it("groupSkusByBase รวมแบบย่อย D/G/N", () => {
    const g = groupSkusByBase(["WK46-01", "WK46-01D", "WK46-01G", "WK46-02", "WK46-02N"].map((c) => sku(c, "ดำ", "B", 1, 2)));
    expect(g.map((x) => [x.base, x.items.length])).toEqual([["WK46-01", 3], ["WK46-02", 2]]);
  });
});

describe("ข้อขนาด — ไม่ต้องใส่ไซส์ / ขนาดพิมพ์เอง (2026-11-22)", () => {
  it("ไม่มีขนาด = เตือน", () => { expect(keys(parent({ size: null }))).toContain("size_missing"); });
  it("ติ๊กไม่ต้องใส่ไซส์ = ไม่เตือน", () => { expect(keys(parent({ size: null, size_not_needed: true }))).not.toContain("size_missing"); });
  it("เลือกคำอธิบายขนาด (เช่น เข็มขัด) = นับว่ามีขนาดแล้ว", () => { expect(keys(parent({ size: null, size_description_id: "sd-1" }))).not.toContain("size_missing"); });
  it("ขนาดพิมพ์เองจริง = นับว่าใส่แล้ว", () => { expect(keys(parent({ size: null, custom_size: "ยาว 120 ซม." }))).not.toContain("size_missing"); });
  it("ค่าขยะ None / - ไม่นับ", () => {
    expect(keys(parent({ size: null, custom_size: "None" }))).toContain("size_missing");
    expect(keys(parent({ size: null, custom_size: " - " }))).toContain("size_missing");
    expect(realCustomSize("none")).toBeNull();
  });
});

describe("colorCodeOf", () => {
  it("ไซซ์ของสีเดียวกัน = รหัสสีเดียวกัน", () => {
    expect(["MGN161-01", "MGN161-01L", "mgn161-01xxl", "WK42-01D", "LJRG02-01/53", "MGN161-03S"].map(colorCodeOf))
      .toEqual(["MGN161-01", "MGN161-01", "MGN161-01", "WK42-01", "LJRG02-01", "MGN161-03"]);
  });
});
