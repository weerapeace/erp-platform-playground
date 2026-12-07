import { describe, expect, it } from "vitest";
import { accSummary, cleanAcc, pieceSides, sideErrMm, type AccTest } from "@/lib/pattern-photo-accuracy";

describe("ทดสอบความแม่นการวัดจากรูป", () => {
  it("ด้านยาว/สั้นของชิ้นเอียง 30° = ขนาดจริง", () => {
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const nodes = [[0, 0], [30, 0], [30, 20], [0, 20]].map(([x, y]) => ({ x: x * c - y * s, y: x * s + y * c }));
    const [L, S] = pieceSides({ k: "path", nodes } as never);
    expect(L).toBeCloseTo(30, 1); expect(S).toBeCloseTo(20, 1);
  });
  it("คลาดมากสุดเป็น มม. · สลับด้านได้", () => {
    expect(sideErrMm(20, 30, 30.05, 19.92)).toBe(0.8);
  });
  it("สรุป + เกณฑ์แนะนำต้องมีอย่างน้อย 3 ครั้ง · ข้อมูลเสียถูกทิ้ง", () => {
    const mk = (errMm: number, kind: AccTest["kind"] = "card"): AccTest => ({ id: String(errMm), at: "", by: null, kind, realL: 1, realS: 1, gotL: 1, gotS: 1, errMm, pxPerMm: 4, lens: true });
    const st = cleanAcc({ tests: [mk(0.3), mk(0.6), mk(0.4), mk(1.2, "a4"), { id: 1 }, { id: "x", kind: "zz" }], tol: { card: 0.8, a4: -1 } });
    expect(st.tests.length).toBe(4);
    expect(st.tol).toEqual({ card: 0.8 });
    const sum = accSummary(st.tests);
    expect(sum.find((r) => r.kind === "card")).toMatchObject({ n: 3, max: 0.6, suggest: 0.9 });
    expect(sum.find((r) => r.kind === "a4")?.suggest).toBeNull();
  });
});
