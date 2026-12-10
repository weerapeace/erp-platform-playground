// เครื่องมือโรงงานบนผ้าใบ + วางเส้นจากรูปทับรูปเดิม
import { describe, it, expect } from "vitest";
import { cutItemsToShapes, imageFitMatrix, outlinesMm, previewOf } from "@/lib/vector-editor/canvas-tools";
import { FACTORY_TOOL_ACTIONS, factoryDefaults } from "@/lib/vector-editor/leather";
import { parsePath } from "@/lib/vector-editor/path-model";
import { DEFAULT_CUT_PROFILE, jobOfColor } from "@/lib/vector-editor/cut-export";

describe("factory tools on canvas", () => {
  it("สี่เหลี่ยม 100×50 หน่วย (1 หน่วย = 0.5 มม.) → เส้นขอบ มม. ปิด 4 จุด", () => {
    const [o] = outlinesMm(parsePath("M0 0H100V50H0Z"), [1, 0, 0, 1, 0, 0], 0.5);
    expect(o.closed).toBe(true); expect(o.pts.length).toBe(4);
    expect(o.pts[2]).toEqual([50, 25]);
  });
  it("เผื่อขอบ 5 มม. → เส้นตัดสีแดง ใหญ่กว่าเดิม · สีแปลงกลับเป็นงานตัดได้", () => {
    const [o] = outlinesMm(parsePath("M0 0H100V50H0Z"), [1, 0, 0, 1, 0, 0], 0.5);
    const seam = FACTORY_TOOL_ACTIONS.find((a) => a.id === "seam")!;
    const shapes = cutItemsToShapes(seam.apply(o.pts, true, factoryDefaults(seam)), 0.5);
    const cut = shapes.find((s) => s.color === DEFAULT_CUT_PROFILE.layers.cut.color)!;
    expect(cut).toBeTruthy(); expect(jobOfColor(cut.attrs.stroke)).toBe("cut");
    const xs = [...cut.attrs.d.matchAll(/[ML](-?[\d.]+) /g)].map((m) => +m[1]);
    expect(Math.min(...xs)).toBeCloseTo(-10); // 5 มม. ÷ 0.5 = 10 หน่วย
    expect(previewOf(shapes).length).toBeGreaterThan(0);
  });
  it("เจาะรู → วงกลม", () => {
    const [o] = outlinesMm(parsePath("M0 0H100V50H0Z"), [1, 0, 0, 1, 0, 0], 1);
    const punch = FACTORY_TOOL_ACTIONS.find((a) => a.id === "punch")!;
    const shapes = cutItemsToShapes(punch.apply(o.pts, true, factoryDefaults(punch)), 1);
    expect(shapes.length).toBeGreaterThan(10); expect(shapes.every((s) => s.tag === "circle")).toBe(true);
  });
});

describe("image fit", () => {
  it("ค่าเริ่มต้น xMidYMid meet: รูป 200×100 ในกรอบ 100×100 → ย่อครึ่ง กลางแนวตั้ง", () => {
    expect(imageFitMatrix(0, 0, 100, 100, 200, 100, null)).toEqual([0.5, 0, 0, 0.5, 0, 25]);
  });
  it("none = ยืดเต็มกรอบ", () => {
    expect(imageFitMatrix(10, 20, 100, 100, 200, 100, "none")).toEqual([0.5, 0, 0, 1, 10, 20]);
  });
});
