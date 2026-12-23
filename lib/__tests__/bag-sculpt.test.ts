import { describe, expect, it } from "vitest";
import type { ShapeMesh } from "@/lib/fabric-lay-3d";
import { createSculpt, falloff } from "@/lib/bag-sculpt";

/** แผ่นตั้ง 20×20 ซม. ช่องละ 1 ซม. */
function sheet(z: number, x0 = -10, bump = 0): ShapeMesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let y = 0; y <= 20; y++) for (let x = 0; x <= 20; x++) { pos.push(x0 + x, y, z + (x === 10 && y === 10 ? bump : 0)); uv.push(x / 20, y / 20); if (x < 20 && y < 20) { const a = y * 21 + x; idx.push(a, a + 1, a + 21, a + 1, a + 22, a + 21); } }
  return { name: "s", pos: Float32Array.from(pos), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), uvBox: [20, 20] } as ShapeMesh;
}
const box = (x: number, y: number, z: number): ShapeMesh => ({ name: "h", pos: Float32Array.from([x, y, z, x + 1, y, z, x, y + 1, z]), uv: new Float32Array(6), idx: Uint32Array.from([0, 1, 2]), uvBox: [1, 1] } as ShapeMesh);
const make = (sh: ShapeMesh[], hw: number[] = []) => createSculpt(sh, sh.map((s) => s.pos), (i) => hw.includes(i));
const V = (x: number, y: number) => (y * 21 + x) * 3;
const B = { r: 5, strength: 1, mirror: false };

describe("ดัดทรงด้วยมือ", () => {
  it("แรงเต็มกลางมือ หมดที่ขอบ", () => { expect(falloff(0, 5)).toBe(1); expect(falloff(5, 5)).toBe(0); expect(falloff(2, 5)).toBeGreaterThan(falloff(4, 5)); });
  it("ดึงแล้วค้าง · นอกรัศมีไม่ขยับ · ชั้นที่ซ้อนกันไปด้วยกัน", () => {
    const s = make([sheet(0), sheet(0)]);
    s.grabPull([0, 10, 0], B); s.drag([0, 0, 3]); expect(s.end()).toBe(true);
    expect(s.pos[0][V(10, 10) + 2]).toBeCloseTo(3); expect(s.pos[0][V(16, 10) + 2]).toBe(0);
    expect([...s.pos[1]]).toEqual([...s.pos[0]]);
  });
  it("สองข้างพร้อมกัน = สมมาตร · กลางกระเป๋าไม่เลื่อนซ้ายขวา", () => {
    const s = make([sheet(0)]);
    s.grabPull([-6, 10, 0], { ...B, mirror: true }); s.drag([-2, 0, 1]); s.end();
    expect(s.pos[0][V(4, 10)]).toBeCloseTo(-8); expect(s.pos[0][V(16, 10)]).toBeCloseTo(8);
    expect(s.pos[0][V(16, 10) + 2]).toBeCloseTo(1);
    s.grabPull([0, 10, 0], { ...B, mirror: true }); s.drag([4, 0, 0]);
    expect(s.pos[0][V(10, 10)]).toBeCloseTo(0);
  });
  it("อะไหล่ไม่บิดงอ และก้อนที่แตะกันไปด้วยกัน", () => {
    const s = make([sheet(0), box(0, 10, 0.2), box(1, 10, 0.2), box(8, 18, 0.2)], [1, 2, 3]);
    s.grabPull([0, 10, 0], B); s.drag([0, 0, 2]); s.end();
    const d = (i: number, v: number) => s.pos[i][v * 3 + 2] - 0.2;
    expect(d(1, 0)).toBeGreaterThan(1.5); expect(d(1, 1)).toBeCloseTo(d(1, 0)); expect(d(2, 0)).toBeCloseTo(d(1, 0)); expect(d(3, 0)).toBeCloseTo(0);
  });
  it("เกลี่ย = จุดปูดเรียบลง ขอบไม่หด", () => {
    const s = make([sheet(0, -10, 2)]);
    s.startSmooth(); for (let i = 0; i < 10; i++) s.smooth([0, 10, 0], B); expect(s.end()).toBe(true);
    expect(s.pos[0][V(10, 10) + 2]).toBeLessThan(0.3);
    const e = make([sheet(0)]); e.startSmooth(); for (let i = 0; i < 20; i++) e.smooth([-10, 10, 0], B); e.end();
    expect(e.pos[0][V(0, 10)]).toBeCloseTo(-10);
  });
  it("ย้ายทั้งชิ้นรวมชั้นที่ประกบ ชิ้นอื่นอยู่ที่เดิม", () => {
    const s = make([sheet(0), sheet(0.2), sheet(9)]);
    s.grabMove(1); s.drag([1, 2, 0]); s.end();
    expect(s.pos[0][1]).toBeCloseTo(2); expect(s.pos[1][1]).toBeCloseTo(2); expect(s.pos[2][1]).toBe(0);
  });
  it("ย้อน · ทำซ้ำ · ทรงเดิม", () => {
    const s = make([sheet(0)]);
    expect(s.undo()).toBe(false);
    s.grabPull([0, 10, 0], B); s.drag([0, 0, 3]); s.end();
    expect(s.undo()).toBe(true); expect(s.isOriginal()).toBe(true); expect(s.redo()).toBe(true);
    expect(s.pos[0][V(10, 10) + 2]).toBeCloseTo(3);
    expect(s.reset()).toBe(true); expect(s.isOriginal()).toBe(true); s.undo(); expect(s.isOriginal()).toBe(false);
  });
});
