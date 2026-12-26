/** เทสต์ โมเดล 3D → ชิ้นแบบตัด (lib/model-to-pattern) + ลำดับเย็บ (lib/model-sewing) — ไฟล์ .glb สร้างเองในเทสต์ */
import { describe, it, expect } from "vitest";
import { compareAuto, comparePieces, modelToPattern, ModelReadError, readGlb, trimQty, unitToCm, type RawMesh } from "@/lib/model-to-pattern";
import { modelParts, modelSeams, namePieces, suggestSteps } from "@/lib/model-sewing";

type M = { name: string; mat: string; pos: number[]; uv?: number[]; idx: number[] };
function glb(ms: M[], generator: string, ext: string[] = []): ArrayBuffer {
  const bin: number[] = [], views: object[] = [], acc: object[] = [];
  const add = (bytes: Uint8Array, a: object) => { views.push({ buffer: 0, byteOffset: bin.length, byteLength: bytes.length }); bin.push(...bytes); acc.push({ bufferView: views.length - 1, ...a }); return acc.length - 1; };
  const f32 = (v: number[], n: number) => add(new Uint8Array(new Float32Array(v).buffer), { componentType: 5126, count: v.length / n, type: n === 3 ? "VEC3" : "VEC2" });
  const meshes = ms.map((m, i) => ({ name: m.name, primitives: [{ attributes: { POSITION: f32(m.pos, 3), ...(m.uv ? { TEXCOORD_0: f32(m.uv, 2) } : {}) }, indices: add(new Uint8Array(new Uint32Array(m.idx).buffer), { componentType: 5125, count: m.idx.length, type: "SCALAR" }), material: i }] }));
  const j = { asset: { version: "2.0", generator }, scene: 0, scenes: [{ nodes: ms.map((_, i) => i) }], nodes: ms.map((m, i) => ({ name: m.name, mesh: i, translation: [0, 0.1, 0] })), materials: ms.map((m) => ({ name: m.mat })), meshes, accessors: acc, bufferViews: views, buffers: [{ byteLength: bin.length }], extensionsRequired: ext };
  let js = JSON.stringify(j); while (new TextEncoder().encode(js).length % 4) js += " ";
  const J = new TextEncoder().encode(js), out = new Uint8Array(28 + J.length + bin.length), v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); v.setUint32(4, 2, true); v.setUint32(8, out.length, true); v.setUint32(12, J.length, true); v.setUint32(16, 0x4e4f534a, true); out.set(J, 20);
  v.setUint32(20 + J.length, bin.length, true); v.setUint32(24 + J.length, 0x004e4942, true); out.set(bin, 28 + J.length);
  return out.buffer;
}
/** แผ่นตาราง w×h ซม. → at(x,y) คืนจุด 3D (เมตร) */
function sheet(name: string, mat: string, w: number, h: number, at: (x: number, y: number) => number[], n = 10, uvK = 10): M {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (w * i) / n, y = (h * j) / n; pos.push(...at(x, y).map((v) => v / 100)); uv.push(x * uvK, y * uvK); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  return { name, mat, pos, uv, idx };
}
const CLO = "CLO Standalone OnlineAuth";
const dup = (m: M, dz: number): M => ({ ...m, pos: m.pos.map((v, i) => (i % 3 === 2 ? v + dz / 100 : v)) });
const box = (w: number, h: number, d: number): RawMesh => {
  const P: number[] = []; for (const z of [0, d]) for (const y of [0, h]) for (const x of [0, w]) P.push(x, y, z);
  const q = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return { name: "box", mat: "", pos: Float64Array.from(P), uv: null, idx: Uint32Array.from(q.flatMap(([a, b, c, e]) => [a, b, c, a, c, e])) };
};
const tube = (r: number, h: number, n = 48): RawMesh => {
  const P: number[] = [], F: number[] = [];
  for (const y of [0, h]) for (let i = 0; i < n; i++) P.push(r * Math.cos((2 * Math.PI * i) / n), y, r * Math.sin((2 * Math.PI * i) / n));
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push(i, i + n, j, j, i + n, j + n); }
  return { name: "tube", mat: "", pos: Float64Array.from(P), uv: null, idx: Uint32Array.from(F) };
};

describe("ไฟล์จาก CLO (พิกัดแบบตัดเป็นมิลลิเมตร)", () => {
  const curve = (x: number, y: number) => [15 * Math.sin(x / 15), y, 15 * Math.cos(x / 15)];   // แผ่นโค้งครึ่งวง — กว้างจริง 30 ซม.
  const front = sheet("Cloth_mesh", "Leather_12", 30, 20, curve);
  const file = glb([front, dup(front, 0.1), sheet("Cloth_mesh_1", "Leather_13", 30, 20, (x, y) => [x, y, -40]), sheet("Cloth_mesh_2", "Lining", 8, 4, (x, y) => [x, y, 60]), sheet("Mesh", "D-ring", 1, 1, (x, y) => [x, y, 0]), sheet("Topstitch", "x", 30, 20, (x, y) => [x, y, 0])], CLO);
  const g = readGlb(file), m = modelToPattern(g.meshes, g.clo);
  it("ได้ขนาดตามแบบ แม้ใน 3D โค้งอยู่ · ผิวหน้า/หลังรวมเป็นชิ้นเดียว · รูปซ้ำนับจำนวน", () => {
    expect(g.clo).toBe(true);
    expect(m.pieces.map((p) => [p.mode, p.count, p.w, p.h, p.mat])).toEqual([["exact", 2, 30, 20, "Leather"], ["exact", 1, 8, 4, "Lining"]]);
  });
  it("อะไหล่แยกออกจากชิ้นตัด · ด้ายเย็บไม่นับ", () => { expect(m.trims).toEqual([{ name: "D-ring", count: 1, zip: false, len: null }]); });
  it("ผิวมีจุดบนแบบตัดคู่กับจุด 3D ทุกจุด", () => { for (const p of m.pieces) for (const s of p.surfaces) { expect(s.flat.length / 2).toBe(s.pos.length / 3); expect(Math.max(...s.flat)).toBeCloseTo(p.w, 1); expect(Math.min(...s.flat)).toBeCloseTo(0, 3); } });
  it("UV ถูกย่อเป็น 0–1 → เทียบขนาดจากผิว 3D", () => {
    const n = glb([sheet("Cloth", "A", 40, 25, (x, y) => [x, y, 0], 10, 1 / 40)], CLO), r = readGlb(n), k = modelToPattern(r.meshes, r.clo);
    expect(k.pieces[0].mode).toBe("scaled"); expect(k.pieces[0].w).toBeCloseTo(40, 1); expect(k.pieces[0].h).toBeCloseTo(25, 1);
  });
});

describe("ไฟล์ทั่วไป (ต้องคลี่เอง)", () => {
  it("กล่อง 30×20×10 → 3 แบบ แบบละ 2 ชิ้น", () => {
    const m = modelToPattern([box(30, 20, 10)], false);
    expect(m.pieces.map((p) => [p.mode, p.count, [p.w, p.h].sort((a, b) => b - a)])).toEqual([["flat", 2, [30, 20]], ["flat", 2, [30, 10]], ["flat", 2, [20, 10]]]);
  });
  it("ใส่ขนาดจริงด้านยาวสุด → ทุกชิ้นปรับตาม", () => { expect(Math.max(...modelToPattern([box(30, 20, 10)], false, { longestCm: 45 }).pieces.flatMap((p) => [p.w, p.h]))).toBeCloseTo(45, 1); });
  it("รวมสองผิวเป็นชิ้นเดียว แล้วคลี่ได้ 30×30", () => {
    const a = modelToPattern([box(30, 20, 10)], false), id = (i: number) => a.pieces[i].surfaces[0].id;
    const m = modelToPattern([box(30, 20, 10)], false, { joins: [[id(0), id(1)]] });
    expect([m.pieces[0].w, m.pieces[0].h].map(Math.round)).toEqual([30, 30]); expect(m.pieces[0].area).toBeCloseTo(900, 0);
  });
  it("ผ่าครึ่งชิ้น → ขนาดครึ่งเดียว 2 ชิ้น", () => {
    const a = modelToPattern([box(30, 20, 10)], false), m = modelToPattern([box(30, 20, 10)], false, { cuts: [{ id: a.pieces[0].surfaces[0].id, axis: 0 }] });
    const half = m.pieces.find((p) => Math.abs(p.area - 300) < 1); expect(half?.count).toBe(2);
  });
  it("ทรงกระบอกไม่มีรอยเย็บ → ผ่าหน้า/หลังให้เอง ยาวเท่าครึ่งวง", () => {
    const m = modelToPattern([tube(10, 20)], false);
    expect(m.pieces.reduce((s, p) => s + p.count, 0)).toBe(2);
    expect(Math.max(m.pieces[0].w, m.pieces[0].h)).toBeCloseTo(Math.PI * 10, 0); expect(m.pieces[0].area).toBeCloseTo(Math.PI * 200, -1); expect(m.pieces[0].err).toBeLessThan(1);
  });
});

describe("ไฟล์อ่านไม่ได้", () => {
  it("ไม่ใช่ glb / บีบอัด / ไม่มีผิว", () => {
    const code = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof ModelReadError ? e.code : String(e); } return "ok"; };
    expect(code(() => readGlb(new ArrayBuffer(40)))).toBe("format");
    expect(code(() => readGlb(glb([sheet("a", "a", 1, 1, (x, y) => [x, y, 0])], "x", ["KHR_draco_mesh_compression"])))).toBe("compressed");
    expect(code(() => modelToPattern([], false))).toBe("empty");
  });
  it("เดาหน่วยจากขนาด", () => { expect([unitToCm(0.3), unitToCm(30), unitToCm(500)]).toEqual([100, 1, 0.1]); });
});

describe("เทียบกับแบบช่าง", () => {
  const mine = [{ key: "a", w: 30, h: 20, area: 600, count: 2 }, { key: "b", w: 10, h: 20, area: 200, count: 1 }];
  it("จับคู่ข้ามแนวหมุน + บอกเปอร์เซ็นต์ต่าง + ชิ้นที่ขาด", () => {
    const r = comparePieces(mine, [{ name: "หน้า", count: 1, w: 20, h: 30, area: 600 }, { name: "หลัง", count: 1, w: 30, h: 20, area: 600 }, { name: "ซับ", count: 1, w: 70, h: 5, area: 350 }, { name: "ข้าง", count: 1, w: 10, h: 21, area: 210 }]);
    expect(r.rows[0].refCount).toBe(2); expect(r.rows[1].dH).toBeCloseTo(-4.8, 1); expect(r.missing.map((x) => x.name)).toEqual(["ซับ"]);
  });
  it("ไฟล์ช่างย่อมา 10 เท่า → ปรับสเกลให้เอง", () => { const r = compareAuto(mine, [{ name: "x", count: 2, w: 3, h: 2, area: 6 }, { name: "y", count: 1, w: 1, h: 2, area: 2 }]); expect(r.scale).toBe(10); expect(r.mid).toBe(0); });
});

describe("ชื่อชิ้นจากตำแหน่งใน 3D", () => {
  it("กล่องเปิดบน: หน้า/หลัง · ข้าง · ก้น", () => {
    const b = box(30, 20, 10), open = { ...b, idx: b.idx.filter((_, i) => i < 18 || i >= 24) };   // ตัดฝาบนออก
    expect(namePieces(modelToPattern([open], false).pieces).sort()).toEqual(["ก้น", "ชิ้นข้าง", "ตัวหน้า/หลัง"].sort());
  });
});

describe("อะไหล่จากไฟล์", () => {
  it("ซิป: แปลงความยาวตามหน่วย · หน่วยนับใช้จำนวน", () => { expect([trimQty("หลา", 1, 60.3), trimQty("เมตร", 2, 50), trimQty("เส้น", 1, 60.3), trimQty("หลา", 2, null)]).toEqual([0.659, 1, 1, 2]); });
});

describe("ลำดับเย็บ", () => {
  it("กล่อง: ทุกชิ้นใหญ่ถูกต่อครบ และทุกขั้นมีขอบติดกับของเดิม", () => {
    const parts = modelParts(modelToPattern([box(30, 20, 10)], false).pieces), seams = modelSeams(parts), steps = suggestSteps(parts, seams);
    expect(parts).toHaveLength(6); expect(seams).toHaveLength(12);
    expect(new Set(steps.flatMap((s) => s.parts)).size).toBe(5);
    expect(steps.every((s) => s.to.length > 0 && s.len > 0)).toBe(true);
  });
});
