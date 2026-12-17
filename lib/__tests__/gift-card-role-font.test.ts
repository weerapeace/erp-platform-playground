import { describe, it, expect } from "vitest";
import { builtinTemplates, fillTexts, hasThaiText, roleLook, stepRoleScale, withRoleLook, allEls } from "@/lib/gift-card-design";
import { normalizeDraft, emptyDraft } from "@/lib/customer-preview";

const withRoles = () => {
  const t = builtinTemplates().find((x) => allEls(x.doc).some((e) => e.kind === "text" && e.role === "to"));
  if (!t) throw new Error("no builtin with to/from");
  return fillTexts(t.doc, { message: "สุขสันต์วันเกิด", to: "มายด์", from: "ฝน" });
};

describe("ฟอนต์ข้อความลูกค้า (เลือกตอนเลือกการ์ด)", () => {
  it("เปลี่ยนฟอนต์ทุกชิ้นที่มี role พร้อมกัน · ชิ้นตกแต่งไม่แตะ", () => {
    const d = withRoles();
    const deco = allEls(d).filter((e) => e.kind === "text" && !e.role).map((e) => e.style?.font);
    const out = withRoleLook(d, { font: "Itim" });
    expect(allEls(out).filter((e) => e.kind === "text" && e.role).every((e) => e.style?.font === "Itim")).toBe(true);
    expect(allEls(out).filter((e) => e.kind === "text" && !e.role).map((e) => e.style?.font)).toEqual(deco);
    expect(roleLook(out)?.font).toBe("Itim");
    // แม่แบบเดิมไม่ถูกแก้
    expect(roleLook(d)?.font).not.toBe("Itim");
  });
  it("คูณขนาด + จำกัดช่วง · ไม่ส่งอะไร = คืนตัวเดิม", () => {
    const d = withRoles();
    const before = roleLook(d)!.size;
    expect(roleLook(withRoleLook(d, { scale: 1.5 }))!.size).toBeCloseTo(before * 1.5, 0);
    expect(withRoleLook(d, {})).toBe(d);
    expect(roleLook(withRoleLook(d, { scale: 1000 }))!.size).toBe(160);
  });
  it("ปุ่ม A-/A+ ทีละ 10% อยู่ในช่วง 50%-200%", () => {
    expect(stepRoleScale(1, 1)).toBe(1.1);
    expect(stepRoleScale(1, -1)).toBe(0.9);
    expect(stepRoleScale(2, 1)).toBe(2);
    expect(stepRoleScale(0.5, -1)).toBe(0.5);
  });
  it("ดูว่าข้อความมีภาษาไทยไหม", () => {
    expect(hasThaiText("Happy สุขสันต์")).toBe(true);
    expect(hasThaiText("Happy birthday")).toBe(false);
  });
  it("ตัวอย่างให้ลูกค้าเก็บฟอนต์/ขนาด · ค่าผิดกลับเป็นเท่าแม่แบบ", () => {
    const d = emptyDraft("x");
    const ok = normalizeDraft({ ...d, card: { ...d.card, font: "Mali", scale: 1.2 } });
    expect(ok?.card).toMatchObject({ font: "Mali", scale: 1.2 });
    const bad = normalizeDraft({ ...d, card: { ...d.card, scale: 9 } });
    expect(bad?.card).toMatchObject({ font: "", scale: 1 });
  });
});
