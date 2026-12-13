import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONALIZE, normalizePersonalize, makeFxShadow } from "@/lib/website-personalize";
import { applyPersonalizeSetup, pickPersonalizeSetup, PZ_SETUP_KEYS } from "@/lib/personalize-setup-sets";

const base = normalizePersonalize(DEFAULT_PERSONALIZE);

describe("ชุดตั้งค่าสลักทั้งหมด", () => {
  it("บันทึกเฉพาะค่าที่ใช้ได้ทุกรุ่น (ไม่พารูป/ค่าแยกสี)", () => {
    const cfg = { ...base, imageKey: "a.jpg", colorImages: { c1: "b.jpg" } };
    const set = pickPersonalizeSetup(cfg);
    for (const k of PZ_SETUP_KEYS) expect(set).toHaveProperty(k);
    expect(set).not.toHaveProperty("imageKey");
    expect(set).not.toHaveProperty("colorImages");
    expect(set).not.toHaveProperty("colorOverrides");
  });

  it("กดใช้กับรุ่นอื่น: ได้ตำแหน่ง/เอฟเฟกต์ของชุด แต่รูปและค่าแยกสีของรุ่นเดิมคงอยู่", () => {
    const from = { ...base, letterSpacing: 0.3, embossFx: { ...base.embossFx, extra: [makeFxShadow("drop"), makeFxShadow("inner"), makeFxShadow("drop"), makeFxShadow("inner")] },
      positions: base.positions.map((p, i) => (i === 0 ? { ...p, x: 12.5, y: 80, size: 7 } : p)) };
    const target = { ...base, enabled: true, imageKey: "model-b.jpg", colorImages: { s1: "s1.jpg" } };
    const out = applyPersonalizeSetup(target, JSON.parse(JSON.stringify(pickPersonalizeSetup(from))));
    expect(out.letterSpacing).toBe(0.3);
    expect(out.positions[0]).toMatchObject({ x: 12.5, y: 80, size: 7 });
    expect(out.embossFx.extra).toHaveLength(4);
    expect(out.imageKey).toBe("model-b.jpg");
    expect(out.colorImages).toEqual({ s1: "s1.jpg" });
    expect(out.enabled).toBe(true);
  });

  it("ชุดเสีย/ว่าง = ค่าของรุ่นเดิมไม่เปลี่ยน", () => {
    const target = { ...base, letterSpacing: 0.2 };
    expect(applyPersonalizeSetup(target, null).letterSpacing).toBe(0.2);
    expect(applyPersonalizeSetup(target, { junk: 1 }).positions).toEqual(target.positions);
  });
});
