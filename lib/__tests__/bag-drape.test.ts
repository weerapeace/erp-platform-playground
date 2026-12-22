import { describe, expect, it } from "vitest";
import { buildDrape, cleanDrapeParams, createDrape, sheetsOf, type DrapeParams } from "@/lib/bag-drape";
import { clean3d, shapeFile, type ShapeMesh } from "@/lib/fabric-lay-3d";

/** แผ่นตาข่าย n×n: f(u,v) → จุด (ซม.) */
function sheet(name: string, f: (u: number, v: number) => [number, number, number], n = 13): ShapeMesh {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pos.push(...f(i / (n - 1), j / (n - 1)));
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  return { name, pos: Float32Array.from(pos), uv: new Float32Array(n * n * 2), idx: Uint32Array.from(idx), uvBox: [1, 1] };
}
/** กล่องเปิดฝา 20×20×10: หน้า หลัง ซ้าย ขวา ก้น + อะไหล่แปะหน้า */
const box = (): ShapeMesh[] => [
  sheet("front", (u, v) => [u * 20, v * 20, 10]), sheet("back", (u, v) => [u * 20, v * 20, 0]),
  sheet("left", (u, v) => [0, v * 20, u * 10]), sheet("right", (u, v) => [20, v * 20, u * 10]),
  sheet("under", (u, v) => [u * 20, 0, v * 10]), sheet("lock", (u, v) => [9 + u * 2, 14 + v * 2, 10.2], 4),
];
const none = (i: number) => i === 5;
const run = (p: Partial<DrapeParams>, shapes = box()) => {
  const m = buildDrape(shapes, none), d = createDrape(m, { stiff: 0.5, fill: 0, hold: "table", ...p }, (i) => [`m${i}`]);
  let k = 0; while (d.advance(1) && k < 2000) k++;
  const out = shapes.map((s) => new Float32Array(s.pos.length)); d.skinTo(out);
  return { m, d, out, h: d.height() };
};

describe("bag-drape", () => {
  it("ชั้นที่ใช้จุดชุดเดียวกัน = ผืนเดียว", () => {
    const a = box(); const s = [a[0], { ...a[0], pos: Float32Array.from(a[0].pos) }, a[1]];
    expect(sheetsOf(s)).toEqual([0, 0, 2]);
  });
  it("ทุกชิ้นติดกันเป็นใบเดียว · อะไหล่เป็นก้อนแข็ง", () => {
    const m = buildDrape(box(), none), up = m.bodies.map((_, i) => i), f = (x: number): number => (up[x] === x ? x : f(up[x]));
    for (let e = 0; e < m.bonds.length; e += 2) up[f(m.body[m.bonds[e]])] = f(m.body[m.bonds[e + 1]]);
    expect(new Set(up.map((_, i) => f(i))).size).toBe(1);
    expect(m.bodies.map((b) => b.rigid)).toEqual([false, false, false, false, false, true]);
  });
  it("แข็ง = อยู่ทรง · นิ่ม = ทรุด · ไม่ทะลุพื้น ไม่มีค่าพัง", () => {
    const hard = run({ stiff: 0.95 }), soft = run({ stiff: 0.1 });
    expect(hard.h).toBeGreaterThan(18.5); expect(soft.h).toBeLessThan(hard.h - 1.5);
    for (const o of soft.out) for (let i = 0; i < o.length; i++) { expect(Number.isFinite(o[i])).toBe(true); if (i % 3 === 1) expect(o[i]).toBeGreaterThan(-0.001); }
  });
  it("ของข้างในช่วยดันทรง", () => { expect(run({ stiff: 0.1, fill: 1 }).h).toBeGreaterThan(run({ stiff: 0.1 }).h + 1); });
  it("อะไหล่ไม่บิดงอ (ระยะระหว่างจุดเท่าเดิม)", () => {
    const { out } = run({ stiff: 0.1 }), a = box()[5].pos, b = out[5], L = a.length - 3;
    const d = (p: Float32Array) => Math.hypot(p[0] - p[L], p[1] - p[L + 1], p[2] - p[L + 2]);
    expect(d(b)).toBeCloseTo(d(a), 2);
  });
  it("หมุดค้างอยู่กับที่ · กลับทรงเดิมได้ครบ", () => {
    const { d, m } = run({ stiff: 0.1, pins: [[10, 20, 10]] });
    const at = d.at([10, 20, 10]); expect(Math.hypot(at[0] - 10, at[1] - 20, at[2] - 10)).toBeLessThan(0.05); expect(d.pinned()).toBeGreaterThan(0);
    d.reset(); expect(Array.from(d.pos)).toEqual(Array.from(m.rest));
  });
  it("จับลาก: ผ้าตามมือ แล้วปล่อยได้", () => {
    const { d } = run({ stiff: 0.5 }); const p: [number, number, number] = [10, 18, 10];
    d.grab(p); d.moveGrab([10, 18, 16]); d.advance(40); let z = -9; for (let i = 2; i < d.pos.length; i += 3) z = Math.max(z, d.pos[i]);
    expect(z).toBeGreaterThan(11.5); d.release(); expect(d.settled()).toBe(false);
  });
  it("ค่าที่เก็บ: กรองค่าแปลก + โมเดลเลือกไฟล์ทรงถูก", () => {
    expect(cleanDrapeParams({ stiff: 5, fill: "x", hold: "??", per: { a: 0.3, "b/c": 1 }, pins: [[1, 2, 3], [1, 2], "x"] })).toEqual({ stiff: 1, fill: 0, hold: "table", per: { a: 0.3 }, pins: [[1, 2, 3]] });
    const file = "fabric-lay/x.json", base = { file, src: "a.glb", bytes: 1, scale: 1, meshes: [{ name: "a", area: 1 }] };
    const m = clean3d({ ...base, drape: { file: "fabric-lay/y.json", on: true, params: { stiff: 0.5 } } });
    expect(m?.drape?.file).toBe("fabric-lay/y.json"); expect(shapeFile(m!)).toBe("fabric-lay/y.json");
    expect(shapeFile({ ...m!, drape: { ...m!.drape!, on: false } })).toBe(file);
    expect(clean3d({ ...base, open: { ...base, drape: { file: "fabric-lay/z.json" } } })?.open?.drape?.file).toBe("fabric-lay/z.json");
    expect(clean3d({ ...base, drape: { file: "bad key <x>" } })?.drape).toBeUndefined();
  });
});
