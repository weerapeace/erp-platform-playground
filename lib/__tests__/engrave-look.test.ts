import { describe, expect, it } from "vitest";
import { engraveBaseCode, engraveLookReady, engraveLookSnap, engravePositionOff, engravePositionsFor, engravePosOf, engraveStyleOf, type EngraveLook } from "@/lib/engrave-look";
import { DEFAULT_PERSONALIZE, normalizePersonalize, personalizeLabel, readOrderPersonalize } from "@/lib/website-personalize";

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

/* แนวตั้ง/แนวนอน (เจ้าของสั่ง 2026-12-13 · รุ่นอย่าง WK46) */
describe("ตำแหน่งแนวตั้ง/แนวนอน", () => {
  it("ค่าเก่าที่มีแค่ตรงกลาง/มุมขวา = แนวตั้ง/แนวนอนปิดไว้ · รุ่นเดิมไม่เปลี่ยน", () => {
    const cfg = normalizePersonalize({ positions: [{ key: "center", enabled: true }, { key: "right", enabled: false }] });
    expect(cfg.positions.map((p) => [p.key, p.enabled])).toEqual([["center", true], ["right", false], ["vertical", false], ["horizontal", false]]);
    expect(normalizePersonalize({}).positions.filter((p) => p.enabled).map((p) => p.key)).toEqual(["center", "right"]);
  });
  it("แนวตั้งเริ่มที่หมุน -90° (อ่านจากล่างขึ้นบน) · หมุนได้ถึง ±90° · เกิน = ตัดที่ 90", () => {
    expect(DEFAULT_PERSONALIZE.positions.find((p) => p.key === "vertical")?.rotate).toBe(-90);
    const cfg = normalizePersonalize({ positions: [{ key: "vertical", enabled: true, rotate: -90 }, { key: "horizontal", enabled: true, rotate: 200 }] });
    expect(cfg.positions.find((p) => p.key === "vertical")?.rotate).toBe(-90);
    expect(cfg.positions.find((p) => p.key === "horizontal")?.rotate).toBe(90);
  });
  it("ตำแหน่งสลักไทย → คีย์เว็บ", () => {
    expect(engravePosOf("แนวตั้ง")).toBe("vertical");
    expect(engravePosOf("แนวนอน")).toBe("horizontal");
  });
  it("โชว์เฉพาะตำแหน่งที่รุ่นเปิด · ยังไม่ได้ตั้ง = ทุกตำแหน่ง · ที่เลือกอยู่แต่ปิด = ต่อท้าย", () => {
    expect(engravePositionsFor(null)).toEqual(["มุมขวา", "ตรงกลาง", "แนวตั้ง", "แนวนอน"]);
    const wk46 = normalizePersonalize({ positions: [{ key: "center", enabled: false }, { key: "right", enabled: false }, { key: "vertical", enabled: true }, { key: "horizontal", enabled: true }] });
    expect(engravePositionsFor(wk46)).toEqual(["แนวตั้ง", "แนวนอน"]);
    expect(engravePositionsFor(wk46, "มุมขวา")).toEqual(["แนวตั้ง", "แนวนอน", "มุมขวา"]);
    expect(engravePositionOff(wk46, "มุมขวา")).toBe(true);
    expect(engravePositionOff(wk46, "แนวตั้ง")).toBe(false);
    expect(engravePositionOff(null, "มุมขวา")).toBe(false);
  });
  it("ภาพรูปจริงของตำแหน่งแนวตั้ง", () => {
    const wk46 = normalizePersonalize({ positions: [{ key: "vertical", enabled: true, x: 30, y: 40, rotate: -90 }] });
    const snap = engraveLookSnap(look({ config: wk46 }), { type: "ฟอยทอง", position: "แนวตั้ง" });
    expect(snap?.pos).toMatchObject({ key: "vertical", x: 30, y: 40, rotate: -90 });
  });
  it("ออเดอร์เว็บที่เลือกแนวตั้ง อ่านกลับได้ (เดิมกลายเป็นตรงกลาง)", () => {
    expect(readOrderPersonalize({ text: "ANN", style: "gold", position: "vertical" })?.position).toBe("vertical");
    expect(readOrderPersonalize({ text: "ANN", style: "gold", position: "เพี้ยน" })?.position).toBe("center");
    expect(personalizeLabel({ text: "ANN", style: "gold", position: "horizontal" })).toBe('ปั๊ม "ANN" · พิมพ์ทอง · แนวนอน');
    expect(personalizeLabel({ text: "ANN", style: "gold", position: "vertical" }, null, "en")).toBe('Name stamp "ANN" · Gold foil · Vertical');
  });
});
