import { describe, expect, it } from "vitest";
import { MOTION_GROUPS, MOTION_KEYS, MOTION_TEMPLATES, motionCode, motionTemplate } from "@/lib/studio-motion";
import { TEMPLATE_CODE } from "@/lib/studio-themes";

describe("ทะเบียนภาพขยับ", () => {
  it("รหัสไม่ซ้ำ หมวดมีจริง ผูกเทศกาลได้", () => {
    expect(new Set(MOTION_KEYS).size).toBe(MOTION_KEYS.length);
    for (const m of MOTION_TEMPLATES) {
      expect(MOTION_GROUPS.some((g) => g.key === m.group)).toBe(true);
      expect(m.key).toMatch(/^\w+$/);
      expect(TEMPLATE_CODE.test(motionCode(m.key))).toBe(true);
    }
  });
  it("งานเก่าที่ไม่รู้จักแบบ = ใช้แบบแรก", () => expect(motionTemplate("gone").key).toBe(MOTION_KEYS[0]));
});
