import { describe, expect, it } from "vitest";
import { buildImagePool } from "../product-listing-context";
import { galleryMaxFor, PARENT_GALLERY_MAX, GALLERY_MAX } from "../product-image-routing";

const keys = (parent: Record<string, unknown>) => buildImagePool(parent, [{ file_path: "g1", is_primary: true }, { file_path: "g2" }], [], [], new Set(), []).map((i) => `${i.source}:${i.key}`);

describe("รูปตารางไซส์ต่อท้ายรูปสินค้า", () => {
  it("มีรูปตารางไซส์ = ต่อท้ายหลังแกลเลอรี", () => {
    expect(keys({ cover_image_r2_key: "c", size_descriptions: { image_r2_key: "size.png" } })).toEqual(["ปก:c", "รูปหลัก:g1", "แกลเลอรี:g2", "ตารางไซส์:size.png"]);
  });
  it("ซ่อนรายสินค้า = ไม่ต่อท้าย", () => {
    expect(keys({ hide_size_image: true, size_descriptions: { image_r2_key: "size.png" } })).not.toContain("ตารางไซส์:size.png");
  });
  it("ไม่มีคำอธิบายขนาด/ไม่มีรูป = เหมือนเดิม", () => {
    expect(keys({ size_descriptions: null })).toEqual(["รูปหลัก:g1", "แกลเลอรี:g2"]);
  });
});

describe("เพดานแกลเลอรี", () => {
  it("Parent 10 · SKU 9", () => {
    expect(PARENT_GALLERY_MAX).toBe(10);
    expect(galleryMaxFor("parent_skus_v2")).toBe(10);
    expect(galleryMaxFor("skus_v2")).toBe(GALLERY_MAX);
  });
});
