import { describe, it, expect } from "vitest";
import { buildTargets, cleanAids, cleanGuides, DEFAULT_AIDS, fmtRulerMm, rulerMajorMm, rulerTicks, snapMove, snapPoint } from "@/lib/vector-editor/aids";

describe("ไม้บรรทัด", () => {
  it("ระยะขีดใหญ่ขยายตามซูม (ห่างอย่างน้อย 60px)", () => {
    expect(rulerMajorMm(4)).toBe(20);     // 4 px/มม. → 20 มม. = 80px
    expect(rulerMajorMm(40)).toBe(2);
    expect(rulerMajorMm(0.1)).toBe(1000);
  });
  it("ขีดนับจากมุมหน้า · ขีดใหญ่ทุก major · ซูมไกลมากไม่ระเบิด", () => {
    const t = rulerTicks(0, 100, 0, 1, 4); // 1 หน่วย = 1 มม. · 4 px/มม.
    const majors = t.filter((x) => x.kind === "major").map((x) => x.mm);
    expect(majors).toContain(0); expect(majors).toContain(20); expect(majors).toContain(100);
    expect(t.every((x) => x.u >= -3 && x.u <= 103)).toBe(true);
    // ซูมออกไกลมาก → ขีดไม่ระเบิดเป็นหลายพัน
    expect(rulerTicks(0, 1e6, 0, 1, 0.001).length).toBeLessThan(5000);
  });
  it("origin ไม่ใช่ 0 → ค่า mm นับจาก origin", () => {
    const t = rulerTicks(50, 150, 100, 1, 4);
    expect(t.find((x) => x.kind === "major" && x.mm === 0)?.u).toBe(100);
    expect(fmtRulerMm(1500)).toBe("1.5m"); expect(fmtRulerMm(12.5)).toBe("12.5");
  });
});

describe("ดูดติด", () => {
  const page: [number, number, number, number] = [0, 0, 200, 100];
  const base = { guides: [{ axis: "v" as const, pos: 50 }, { axis: "h" as const, pos: 30 }], page, boxes: [[120, 10, 160, 40] as [number, number, number, number]], opts: { snapGuides: true, snapObjects: true, snapPage: true, guidesVisible: true } };
  it("ขอบซ้ายกรอบที่ลากเข้าไกด์ในระยะ", () => {
    const t = buildTargets(base);
    const r = snapMove([10, 10, 30, 20], 38, 0, t, null, 3); // ขอบซ้ายใหม่ 48 → ไกด์ 50
    expect(r.dx).toBeCloseTo(40); expect(r.lx).toBe(50);
  });
  it("เกินระยะ = ไม่ติด", () => {
    const t = buildTargets(base);
    const r = snapMove([10, 10, 30, 20], 30, 0, t, null, 3); // ซ้าย 40 · กลาง 50(ติดกลาง→ไกด์!) ลองขอบอื่นแทน
    expect(r.lx).not.toBeNull();
    const r2 = snapMove([10, 10, 30, 20], 100, 0, buildTargets({ ...base, guides: [] , boxes: [], opts: { ...base.opts, snapPage: false } }), null, 3);
    expect(r2.lx).toBeNull(); expect(r2.dx).toBe(100);
  });
  it("ติดขอบ/กลางหน้า และขอบชิ้นอื่น", () => {
    const t = buildTargets({ ...base, guides: [] });
    expect(snapMove([0, 0, 20, 10], 99, 0, t, null, 3).dx).toBeCloseTo(100); // ขอบซ้าย 99 → กลางหน้า 100
    const r = snapMove([0, 0, 20, 10], 119, 0, t, null, 3); // ขอบซ้าย 119 → ชิ้นอื่น 120
    expect(r.lx).toBe(120);
  });
  it("ปิดไกด์ที่ซ่อน/ปิดดูดติด = ไม่เป็นเป้าหมาย", () => {
    const t = buildTargets({ ...base, opts: { ...base.opts, guidesVisible: false, snapObjects: false, snapPage: false } });
    expect(t.xs).toEqual([]); expect(t.ys).toEqual([]);
  });
  it("ดูดติดกริด 10 หน่วย", () => {
    const r = snapMove([3, 3, 13, 13], 6, 6, { xs: [], ys: [] }, { stepU: 10, originX: 0, originY: 0 }, 3);
    expect(r.dx).toBeCloseTo(7); expect(r.dy).toBeCloseTo(7); // ซ้าย 9 → 10
  });
  it("ดูดจุดเดียว", () => {
    const r = snapPoint(48.5, 71, { xs: [50], ys: [] }, { stepU: 10, originX: 0, originY: 0 }, 2);
    expect(r.x).toBe(50); expect(r.y).toBe(70);
  });
});

describe("ตั้งค่า", () => {
  it("ล้างค่าเพี้ยน → ค่าเริ่ม", () => {
    expect(cleanAids(null)).toEqual(DEFAULT_AIDS);
    expect(cleanAids({ gridMm: 9999, rulers: "x" }).gridMm).toBe(DEFAULT_AIDS.gridMm);
    expect(cleanAids({ gridMm: 5, rulers: true })).toMatchObject({ gridMm: 5, rulers: true });
    expect(cleanGuides([{ axis: "v", pos: 3 }, { axis: "x", pos: 1 }, { axis: "h", pos: NaN }, null])).toEqual([{ axis: "v", pos: 3 }]);
  });
});
