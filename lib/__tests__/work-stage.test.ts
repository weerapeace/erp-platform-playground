import { describe, expect, it } from "vitest";
import {
  anchorScroll, centerScroll, clampZoom, fillHeight, fitScale, minimapSize, overflows, parseZoomPref, pointAt, scrollForMinimap,
  stageGeom, stageHotkey, stepZoom, viewRect, wheelFactor,
} from "@/lib/work-stage";

describe("work-stage", () => {
  it("fits content inside the viewport with padding", () => {
    // การ์ด 148×105 มม. ในกล่อง 800×500 ขอบ 16 → จำกัดด้วยความสูง (468/105)
    expect(fitScale({ w: 800, h: 500 }, { w: 148, h: 105 }, 16)).toBeCloseTo(468 / 105, 5);
    expect(fitScale({ w: 0, h: 0 }, { w: 148, h: 105 }, 16, 0.5)).toBe(0.5);
  });

  it("steps through zoom levels and clamps", () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(8, 1)).toBe(8);
    expect(stepZoom(0.25, -1)).toBe(0.25);
    expect(clampZoom(20)).toBe(8);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it("wheel factor is bounded and direction-aware", () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(-5000)).toBe(1.25);
    expect(wheelFactor(5000)).toBe(0.8);
  });

  it("centres small content and grows the spacer when zoomed", () => {
    const vp = { w: 800, h: 500 };
    const small = stageGeom(vp, { w: 100, h: 50 }, 2, 16);
    expect(small).toMatchObject({ cw: 200, ch: 100, sw: 800, sh: 500, ox: 300, oy: 200 });
    expect(overflows(small, vp)).toBe(false);
    const big = stageGeom(vp, { w: 100, h: 50 }, 20, 16);
    expect(big.sw).toBe(2032);
    expect(big.ox).toBe(16);
    expect(overflows(big, vp)).toBe(true);
  });

  it("keeps the point under the cursor fixed while zooming", () => {
    const vp = { w: 800, h: 500 }, content = { w: 100, h: 50 }, pad = 16;
    const g1 = stageGeom(vp, content, 10, pad);
    const scroll = { left: 300, top: 100 };
    const p = pointAt(g1, 10, scroll, 250, 120);
    const g2 = stageGeom(vp, content, 20, pad);
    const s2 = anchorScroll(g2, vp, 20, p.ux, p.uy, 250, 120);
    const p2 = pointAt(g2, 20, s2, 250, 120);
    expect(p2.ux).toBeCloseTo(p.ux, 1);
    expect(p2.uy).toBeCloseTo(p.uy, 1);
  });

  it("clamps scroll and centres", () => {
    const vp = { w: 800, h: 500 };
    const g = stageGeom(vp, { w: 100, h: 50 }, 20, 16);
    expect(centerScroll(g, vp)).toEqual({ left: Math.round((g.sw - 800) / 2), top: Math.round((g.sh - 500) / 2) });
    expect(anchorScroll(g, vp, 20, -1000, -1000, 0, 0)).toEqual({ left: 0, top: 0 });
  });

  it("minimap view rect and click-to-move", () => {
    const vp = { w: 800, h: 500 };
    const g = stageGeom(vp, { w: 100, h: 50 }, 20, 16); // งาน 2000×1000
    const r = viewRect(g, vp, { left: 16, top: 16 });
    expect(r.x).toBeCloseTo(0, 5);
    expect(r.w).toBeCloseTo(0.4, 5);
    expect(r.h).toBeCloseTo(0.5, 5);
    const s = scrollForMinimap(g, vp, 0.5, 0.5);
    expect(s.left).toBe(Math.round(16 + 1000 - 400));
    expect(minimapSize({ w: 148, h: 105 })).toEqual({ w: 132, h: 94 });
  });

  it("fill height stays within the screen and respects min", () => {
    expect(fillHeight(900, 100, 12, 400)).toBe(788);
    expect(fillHeight(900, 700, 12, 400)).toBe(400);
    expect(fillHeight(900, -50, 12, 400)).toBe(876);
  });

  it("parses stored zoom and maps hotkeys", () => {
    expect(parseZoomPref(2)).toBe(2);
    expect(parseZoomPref(99)).toBeNull();
    expect(parseZoomPref("2")).toBeNull();
    expect(stageHotkey("0", true)).toBe("fit");
    expect(stageHotkey("1", true)).toBe("real");
    expect(stageHotkey("=", true)).toBe("in");
    expect(stageHotkey("+", true)).toBe("in");
    expect(stageHotkey("-", true)).toBe("out");
    expect(stageHotkey("0", false)).toBeNull();
  });
});
