import { describe, expect, it } from "vitest";
import { addNew, addonOf } from "@/lib/bag-reverse-addons";
import { cleanReverse, newReverse } from "@/lib/bag-reverse";
import { axisRows, flatten, isPosed, poseMatrix, setAxis, type Frame } from "@/lib/bag-reverse-pose";
import { SHAPE_KEYS } from "@/lib/bag-reverse-kinds";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";
import { stepsFor } from "@/lib/bag-reverse-steps";

const at = (M: number[], p: number[]) => [0, 1, 2].map((i) => M[i * 4] * p[0] + M[i * 4 + 1] * p[1] + M[i * 4 + 2] * p[2] + M[i * 4 + 3]);
const near = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
const F: Frame = { c: [1, 2, 3], r: [1, 0, 0], u: [0, 1, 0], n: [0, 0, 1] };

describe("เลื่อนและหมุนอะไหล่ XYZ", () => {
  it("เมทริกซ์: เลื่อนตามแกนผิว หมุนรอบจุดติด", () => {
    near(at(poseMatrix(F, { x: 10, y: -20, z: 5 }), [1, 2, 3]), [2, 0, 3.5]); near(at(poseMatrix(F, { rx: 40, ry: 30, rz: 20 }), [1, 2, 3]), [1, 2, 3]);
    near(at(poseMatrix(F, { rz: 90 }), [2, 2, 3]), [1, 3, 3]); near(at(poseMatrix(F, { rx: 90 }), [1, 3, 3]), [1, 2, 4]); near(at(poseMatrix(F, { ry: 90 }), [1, 2, 4]), [2, 2, 3]);
    near(at(poseMatrix({ c: [0, 0, 0], r: [0, 0, -1], u: [0, 1, 0], n: [1, 0, 0] }, { z: 10 }), [0, 0, 0]), [1, 0, 0]);   // ผิวข้างขวา: ลอย = ออกทาง +X
  });
  it("อะไหล่ที่วาง: X Y ย้ายจุดบนแพทเทิร์น · Z และเอียงไม่แตะแพทเทิร์น", () => {
    const S = newReverse("box"), m = modelFor(() => S), id = addNew(S, m, "dring", "F", [0, 5])! as `A${number}`, flat = JSON.stringify(reverseToProject(S));
    for (const [k, v] of [["z", 12], ["rx", 30], ["ry", -45]] as const) setAxis(m, S, id, k, v); expect(addonOf(S, id)).toMatchObject({ z: 12, rx: 30, ry: -45 }); expect(JSON.stringify(reverseToProject(S))).toBe(flat); expect(isPosed(S, id)).toBe(true); expect(cleanReverse(S)).toEqual(S);
    setAxis(m, S, id, "x", 40); expect(axisRows(m, S, id)[0].value).toBe(40); expect(JSON.stringify(reverseToProject(S))).not.toBe(flat); setAxis(m, S, id, "z", 999); expect(addonOf(S, id)!.z).toBe(60); setAxis(m, S, id, "rz", 180); expect(addonOf(S, id)!.rot).toBe(180);
    flatten(S, id); expect(isPosed(S, id)).toBe(false); expect(axisRows(m, S, id)[0].value).toBe(40);
  });
  it.each(SHAPE_KEYS)("%s: ป้าย ตัวปิด ห่วง ปรับครบ ผ่านตัวตรวจ แพทเทิร์นขยับเฉพาะแกนบนผิว", (s) => {
    const S = newReverse(s), m = modelFor(() => S), flat = JSON.stringify(reverseToProject(S));
    for (const g of ["lab", "clo", "ring"] as const) { expect(axisRows(m, S, g).map((r) => r.k)).toEqual(g === "clo" ? ["y", "z", "rx", "ry", "rz"] : ["x", "y", "z", "rx", "ry", "rz"]); for (const k of ["z", "rx", "ry", "rz"] as const) setAxis(m, S, g, k, 15); }
    setAxis(m, S, "ring", "x", 8); setAxis(m, S, "clo", "x", 8); expect(S.pose.clo).toEqual({ z: 15, rx: 15, ry: 15, rz: 15 }); expect(JSON.stringify(reverseToProject(S))).toBe(flat); expect(cleanReverse(S)).toEqual(S);
    const was = m.labC(); setAxis(m, S, "lab", "y", S.hw.ly * 10 + 5); expect(m.labC()[1]).toBeCloseTo(was[1] + 0.5, 1); flatten(S, "lab"); expect(S.pose.lab).toBeUndefined();
  });
});
describe("ถุงแบนไม่มีข้าง", () => {
  it.each([[true, "turn"], [false, "turn"], [true, "bind"], [true, "fold"]] as const)("ซับ %s ขอบ %s: ไม่มีชิ้นข้าง หน้าเย็บติดหลัง ขอบยาวเท่ากัน", (lin, fin) => {
    const S = newReverse("tote"), m = modelFor(() => S), full = reverseToProject(S).pieces.length; expect(m.shown("G")).toBe(true); S.off.gus = true; if (!lin) S.off.lin = true; if (fin === "bind") delete S.off.bind; else S.fin = fin;
    expect(m.shown("G") || m.shown("LG")).toBe(false); expect(m.mismatches()).toEqual([]); const p = reverseToProject(S), ids = new Set(p.pieces.map((q) => q.pid)); expect(p.pieces.length).toBeLessThan(full); expect(ids.has("rv_G")).toBe(false);
    for (const q of p.seams) { expect(ids.has(q.a.pid)).toBe(true); expect(ids.has(q.b.pid)).toBe(true); } expect(p.seams.map((q) => q.id)).toContain("rv_around"); expect(m.seams().flatMap((q) => Object.keys(q.edges)).some((k) => /^L?G$/.test(k))).toBe(false); expect(m.seams().some((q) => q.key === "front")).toBe(false); expect(stepsFor(m).length).toBeGreaterThan(3); expect(cleanReverse(S)).toEqual(S);
  });
});
