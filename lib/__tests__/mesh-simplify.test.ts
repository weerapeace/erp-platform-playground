import { describe, expect, it } from "vitest";
import { creasedMesh, dropUnused, simplifyMesh } from "@/lib/mesh-simplify";
import { keepMatches } from "@/lib/fabric-lay-3d";

/** แผ่นตาราง n×n · z(x,y) */
function sheet(n: number, z: (x: number, y: number) => number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i / n, y = j / n; pos.push(x, y, z(x, y)); uv.push(x, y); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}
describe("ย่อโมเดลแบบเก็บรูปทรง", () => {
  it("ผิวโค้ง: เหลือน้อยลงมาก แต่ทุกจุดยังอยู่บนผิวเดิม + uv ตรงตำแหน่ง", () => {
    const f = (x: number, y: number) => 0.2 * Math.sin(x * 3) * Math.cos(y * 3), m = sheet(60, f), r = simplifyMesh(m, 1500);
    expect(r.idx.length / 3).toBeLessThanOrEqual(1500);
    expect(r.idx.length / 3).toBeGreaterThan(300);
    for (let i = 0; i < r.pos.length / 3; i++) {
      expect(Math.abs(r.pos[i * 3 + 2] - f(r.pos[i * 3], r.pos[i * 3 + 1]))).toBeLessThan(1e-5);
      expect(r.uv[i * 2]).toBeCloseTo(r.pos[i * 3], 5);
    }
  });
  it("ขอบเปิดอยู่ครบ พื้นที่เท่าเดิม ไม่มีผิวพลิก", () => {
    const r = simplifyMesh(sheet(30, () => 0), 400); let a = 0;
    for (let t = 0; t < r.idx.length; t += 3) {
      const [p, q, s] = [0, 1, 2].map((k) => r.idx[t + k] * 3);
      const c = (r.pos[q] - r.pos[p]) * (r.pos[s + 1] - r.pos[p + 1]) - (r.pos[q + 1] - r.pos[p + 1]) * (r.pos[s] - r.pos[p]);
      expect(c).toBeGreaterThan(0); a += c / 2;
    }
    expect(a).toBeCloseTo(1, 4);
  });
  it("เล็กกว่าเป้า = ตัวเดิม", () => { const m = sheet(4, () => 0); expect(simplifyMesh(m, 100)).toBe(m); });
  it("ตัดจุดที่ไม่ใช้ รูปทรงเท่าเดิม", () => {
    const m = sheet(3, (x) => x), u = dropUnused({ ...m, idx: m.idx.slice(-3) });
    expect(u.pos.length).toBe(9);
    expect([...u.idx].map((v) => [...u.pos.slice(v * 3, v * 3 + 3)])).toEqual([...m.idx.slice(-3)].map((v) => [...m.pos.slice(v * 3, v * 3 + 3)]));
  });
  it("มุมฉากยังคม ผิวเรียบทิศเดียว", () => {
    const c = creasedMesh(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), new Uint32Array([0, 1, 2, 0, 3, 1]));
    expect([...c.normal.slice(0, 3)]).toEqual([0, 0, 1]);
    expect(c.normal[10]).toBeCloseTo(1);
  });
  it("อัปไฟล์เดิมซ้ำ = เก็บการจับคู่ · คนละไฟล์ = ไม่เก็บ", () => {
    const old = [{ name: "A", area: 100, piece: "p1" }, { name: "B", area: 40, piece: "none" }];
    expect(keepMatches(old, [{ name: "A", area: 100.2 }, { name: "B", area: 40 }])?.map((m) => m.piece)).toEqual(["p1", "none"]);
    expect(keepMatches(old, [{ name: "A", area: 130 }, { name: "B", area: 40 }])).toBeNull();
    expect(keepMatches(old, [{ name: "A", area: 100 }])).toBeNull();
  });
});
