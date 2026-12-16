import { describe, it, expect } from "vitest";
import { MOTION_CATALOG, MOTION_PRESETS, cleanSceneFx, motionDef } from "../promo-video/motion-catalog";

describe("promo motion catalog", () => {
  it("keys are unique and 52 are new", () => {
    expect(new Set(MOTION_CATALOG.map((d) => d.key)).size).toBe(MOTION_CATALOG.length);
    expect(MOTION_CATALOG.filter((d) => d.isNew).length).toBe(52);
  });
  it("every preset only uses catalog keys in the right slot", () => {
    for (const p of MOTION_PRESETS) {
      expect(motionDef(p.motion)?.slot, p.key).toBe("motion");
      expect(cleanSceneFx(p.fx, false), p.key).toEqual(p.fx);
    }
  });
  it("cleanSceneFx drops wrong-slot and unknown keys", () => {
    expect(cleanSceneFx({ out: "pop", title: "tx_type", deco: ["dc_badge", "zzz", "dc_badge"] }, false)).toEqual({ title: "tx_type", deco: ["dc_badge"] });
    expect(cleanSceneFx({ out: "c:00000000-0000-0000-0000-000000000000" }, false)).toBeUndefined();
  });
});
