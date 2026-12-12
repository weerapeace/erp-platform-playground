import { describe, expect, it } from "vitest";
import { engraveBaseCode, engraveLookReady, engraveLookSnap, engravePosOf, engraveStyleOf, type EngraveLook } from "@/lib/engrave-look";
import { DEFAULT_PERSONALIZE, normalizePersonalize } from "@/lib/website-personalize";

const look = (over: Partial<EngraveLook> = {}): EngraveLook => ({
  ref: "TTM131-01D/1", parent: { id: "p1", code: "TTM131", name: null }, childId: "c1",
  colors: [{ id: "c1", code: "TTM131-01", label: "ดำ", images: ["img/black.jpg"] }, { id: "c2", code: "TTM131-02", label: "น้ำตาล", images: ["img/brown.jpg"] }],
  shop: { id: "s1", name: "Louis" }, config: { ...DEFAULT_PERSONALIZE }, fallbackImageKey: "img/web.jpg", imageOptions: [],
  ...over,
});

describe("engrave-look", () => {
  it("ตัดรหัสท้าย SKU สลักออก", () => {
    expect(engraveBaseCode("TTM131-01D/1")).toBe("TTM131-01");
    expect(engraveBaseCode("wk45-05g/2 ")).toBe("WK45-05");
    expect(engraveBaseCode("TTM132")).toBe("TTM132");
    expect(engraveBaseCode(null)).toBe("");
  });
  it("แปลงรูปแบบ/ตำแหน่งงานสลัก → แบบของเว็บ", () => {
    expect(engraveStyleOf("ฟอยทอง")).toBe("gold");
    expect(engraveStyleOf("ฟอยเงิน")).toBe("silver");
    expect(engraveStyleOf("พิมพ์จม")).toBe("emboss");
    expect(engraveStyleOf(null)).toBe("emboss");
    expect(engravePosOf("ตรงกลาง")).toBe("center");
    expect(engravePosOf("มุมขวา")).toBe("right");
    expect(engravePosOf(undefined)).toBe("right");
  });
  it("ตั้งแล้ว = มีค่าและเปิดอย่างน้อย 1 ตำแหน่ง (ไม่ขึ้นกับสวิตช์เว็บ)", () => {
    expect(engraveLookReady(look())).toBe(true);
    expect(engraveLookReady(look({ config: null }))).toBe(false);
    expect(engraveLookReady(look({ config: { ...DEFAULT_PERSONALIZE, positions: DEFAULT_PERSONALIZE.positions.map((p) => ({ ...p, enabled: false })) } }))).toBe(false);
  });
  it("ภาพใช้รูปของสีที่สั่ง · สลับสีได้ · ไม่ได้ตั้ง = null", () => {
    expect(engraveLookSnap(look(), { type: "ฟอยทอง", position: "มุมขวา" })?.imageKey).toBe("img/black.jpg");
    expect(engraveLookSnap(look(), { type: "ฟอยทอง", position: "มุมขวา", colorId: "c2" })?.imageKey).toBe("img/brown.jpg");
    expect(engraveLookSnap(look(), { type: "ฟอยทอง", position: "มุมขวา" })?.foilFx).toBeTruthy();
    expect(engraveLookSnap(look(), { type: "พิมพ์จม", position: "ตรงกลาง" })?.embossFx).toBeTruthy();
    expect(engraveLookSnap(look({ config: null }), { type: "พิมพ์จม", position: "มุมขวา" })).toBeNull();
  });
  it("📷 รูปสลักที่อัปโหลดเองของสี มาก่อนรูปเว็บ · สีอื่นยังใช้รูปเว็บ", () => {
    const config = { ...DEFAULT_PERSONALIZE, colorImages: { c1: "storefront-products/u/clean-black.jpg" } };
    expect(engraveLookSnap(look({ config }), { type: "ฟอยทอง", position: "มุมขวา" })?.imageKey).toBe("storefront-products/u/clean-black.jpg");
    expect(engraveLookSnap(look({ config }), { type: "ฟอยทอง", position: "มุมขวา", colorId: "c2" })?.imageKey).toBe("img/brown.jpg");
    // ตั้งรูปฉากหลักเป็นรูปอื่น (ไม่ใช่รูปสี) ก็ยังใช้รูปสลักของสีก่อน
    expect(engraveLookSnap(look({ config: { ...config, imageKey: "img/lifestyle.jpg" } }), { type: "พิมพ์จม", position: "ตรงกลาง" })?.imageKey).toBe("storefront-products/u/clean-black.jpg");
  });
  it("📷 อ่านรูปสลักจาก DB: คีย์สี/คีย์รูปผิด = ตัดทิ้ง · ไม่มี = {}", () => {
    expect(normalizePersonalize({}).colorImages).toEqual({});
    expect(normalizePersonalize({ colorImages: { c1: "a/b.jpg", "bad key!": "x.jpg", c2: "../<script>", c3: 5 } }).colorImages).toEqual({ c1: "a/b.jpg" });
    expect(normalizePersonalize({ colorImages: ["a.jpg"] }).colorImages).toEqual({});
  });
});
