import { describe, expect, it } from "vitest";
import { imageGroupSource, keyFromImageUrl, mergeImageGroups } from "@/lib/promo-video/image-sources";

describe("promo-video image sources", () => {
  it("อ่าน r2 key จากลิงก์รูป", () => {
    expect(keyFromImageUrl("/api/r2-image?key=products%2Fa%20b.jpg")).toBe("products/a b.jpg");
    expect(keyFromImageUrl("/api/r2-image?w=200&key=x.png")).toBe("x.png");
    expect(keyFromImageUrl("https://cdn.example.com/x.jpg")).toBeNull();
    expect(keyFromImageUrl(null)).toBeNull();
  });
  it("ตัดรูปซ้ำข้ามกลุ่ม กลุ่มแรกชนะ และทิ้งกลุ่มว่าง", () => {
    const out = mergeImageGroups([
      { key: "sku", label: "", label_en: "", images: [{ key: "a", title: "" }, { key: "b", title: "" }] },
      { key: "parent", label: "", label_en: "", images: [{ key: "b", title: "" }] },
      { key: "web:1:x", label: "", label_en: "", images: [{ key: "c", title: "" }, { key: "", title: "" }] },
    ]);
    expect(out.map((g) => g.key)).toEqual(["sku", "web:1:x"]);
    expect(out[1].images.map((i) => i.key)).toEqual(["c"]);
  });
  it("แยกแหล่ง ระบบ/เว็บ", () => {
    expect(imageGroupSource("web:1:hero")).toBe("web");
    expect(imageGroupSource("sib:abc")).toBe("system");
  });
});
