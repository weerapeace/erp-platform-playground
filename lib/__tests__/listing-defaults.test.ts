/**
 * เทสต์ค่าตั้งต้นที่ทุกร้านต้องเหมือนกัน (lib/listing-defaults) — เจ้าของบอก 2026-11-21 LY22
 */
import { describe, it, expect } from "vitest";
import { listingColorName, listingDefaultImages } from "../listing-defaults";

describe("listing-defaults", () => {
  it("ชื่อสี: Color Platform [TH] ก่อน (\"ดำ (01)\" ไม่ถูกตัดเหลือ \"ดำ\")", () => {
    expect(listingColorName({ color_platform_th: "ดำ (01)", color_th: "ดำ", color: "Black" })).toBe("ดำ (01)");
    expect(listingColorName({ color_platform_th: null, color_th: "ดำ", color: "Black" })).toBe("ดำ");
    expect(listingColorName({ color: "Black" })).toBe("Black");
  });
  it("ชื่อสี: SKU ที่แยกไซซ์ ตัดไซซ์ท้ายรหัสออก — สีเดียวกันต้องได้ชื่อเดียวกัน (MGN406 · LINE ปัดตก)", () => {
    const sz = (cp: string, value: string, code = value) => listingColorName({ color_platform_th: cp, attribute_values: { variant_option: { name: "ไซซ์", value, code } } });
    expect(["S", "M", "L"].map((v) => sz(`ดำ (01${v})`, v))).toEqual(["ดำ (01)", "ดำ (01)", "ดำ (01)"]);
    expect(sz("ขาว (01/49)", "49")).toBe("ขาว (01)");
    expect(sz("ดำ (BGS004L)", "L")).toBe("ดำ (BGS004)");
    expect(sz("ดำ (01),M (20.5 cm) (01M)", "M")).toBe("ดำ (01),M (20.5 cm) (01)");
    // ท้ายรหัสไม่ใช่ตัวเลือก / แยกไม่ออก / ไม่มีตัวเลือก = ค่าเดิม
    expect(sz("ดำ (01)", "L")).toBe("ดำ (01)");
    expect(sz("ดำ (0149)", "49")).toBe("ดำ (0149)");
    expect(sz("ดำ (L)", "L")).toBe("ดำ (L)");
    expect(listingColorName({ color_platform_th: "ดำ (01L)", attribute_values: {} })).toBe("ดำ (01L)");
  });
  it("ชุดรูป: รูปในร่างก่อน แล้วรูปของสินค้าตามลำดับ · ไม่ซ้ำ · ต่างกันแค่จำนวนสูงสุด", () => {
    const pool = ["cover", "g1", "g2", "black", "white"];
    expect(listingDefaultImages(pool, [], 9)).toEqual(pool);
    expect(listingDefaultImages(pool, ["cover"], 9)).toEqual(pool);
    expect(listingDefaultImages(pool, [], 3)).toEqual(["cover", "g1", "g2"]);
    expect(listingDefaultImages(pool, ["x", "g1"], 4)).toEqual(["x", "g1", "cover", "g2"]);
  });
});
