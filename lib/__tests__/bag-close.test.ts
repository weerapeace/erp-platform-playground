import { describe, expect, it } from "vitest";
import { buildDrape } from "@/lib/bag-drape";
import { CLOSE_DEFAULT, cleanCloseParams, closeAt, closePlan, createClose, foldPos, guessMouth, packClose, unpackClose } from "@/lib/bag-close";
import { clean3d, closeOf, type ShapeMesh } from "@/lib/fabric-lay-3d";

function sheet(name: string, f: (u: number, v: number) => [number, number, number], n = 13): ShapeMesh {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pos.push(...f(i / (n - 1), j / (n - 1)));
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  return { name, pos: Float32Array.from(pos), uv: new Float32Array(n * n * 2), idx: Uint32Array.from(idx), uvBox: [1, 1] };
}
/** ถุงเปิดปาก 40×25×16 + หูหน้า + อะไหล่แปะหน้า */
const tote = (): ShapeMesh[] => [
  sheet("front", (u, v) => [u * 40, v * 25, 16]), sheet("back", (u, v) => [u * 40, v * 25, 0]),
  sheet("left", (u, v) => [0, v * 25, u * 16]), sheet("right", (u, v) => [40, v * 25, u * 16]), sheet("under", (u, v) => [u * 40, 0, v * 16]),
  sheet("strap", (u, v) => { const a = Math.PI * u; return [20 - Math.cos(a) * 6 + v * 0.01, 24 + Math.sin(a) * 12, 16.1 + v * 1.5]; }, 9),
  sheet("lock", (u, v) => [19 + u * 2, 18 + v * 2, 16.2], 4),
];
const M = () => buildDrape(tote(), (i) => i === 6);
const mid = (p: Float32Array, pick: (x: number, y: number) => boolean, src: Float32Array) => { let t = 0, n = 0; for (let i = 0; i < p.length; i += 3) if (pick(src[i], src[i + 1])) { t += p[i + 2]; n++; } return t / n; };

describe("bag-close", () => {
  it("หากลางขอบปากหน้า/หลังเอง (ไม่หลงไปที่หู)", () => {
    const g = guessMouth(M())!;
    expect(g.front[1]).toBeCloseTo(25, 0); expect(g.back[1]).toBeCloseTo(25, 0);
    expect(g.front[2]).toBeGreaterThan(15); expect(g.back[2]).toBeLessThan(1); expect(g.front[0]).toBeCloseTo(20, 0);
  });
  it("เป้าหมาย: เปิด = ที่เดิม · ปิด = ปากชิด ก้นไม่ขยับ ขอบปากไม่ยืด", () => {
    const P = closePlan(M(), { ...CLOSE_DEFAULT, tight: 1 })!;
    expect(closeAt(P, 0, 5, 20, 16)).toEqual([5, 20, 16]);
    expect(Math.abs(closeAt(P, 1, 20, 25, 16)[2] - closeAt(P, 1, 20, 25, 0)[2])).toBeLessThan(0.5);
    closeAt(P, 1, 7, 0, 3).forEach((v, k) => expect(v).toBeCloseTo([7, 0, 3][k], 1));
    let len = 0, a = closeAt(P, 1, 0, 25, 16);
    for (let x = 0.5; x <= 40; x += 0.5) { const b = closeAt(P, 1, x, 25, 16); len += Math.hypot(b[0] - a[0], b[2] - a[2]); a = b; }
    expect(len).toBeGreaterThan(37); expect(len).toBeLessThan(42);
  });
  it("จุดที่เลือกใช้ไม่ได้ = null (ใกล้กันเกิน · ติดก้น)", () => {
    const m = M();
    expect(closePlan(m, CLOSE_DEFAULT, { front: [20, 25, 16], back: [21, 25, 16] })).toBeNull();
    expect(closePlan(m, CLOSE_DEFAULT, { front: [20, 1, 16], back: [20, 1, 0] })).toBeNull();
  });
  it("คำนวณจบ: ปากแคบลงมาก · ไม่จมพื้น · อะไหล่ไม่บิด · เก็บไฟล์แล้วอ่านกลับได้เท่าเดิม", () => {
    const s = tote(), m = buildDrape(s, (i) => i === 6), r = createClose(m, CLOSE_DEFAULT, closePlan(m, CLOSE_DEFAULT)!, (i) => [`m${i}`]);
    let n = 0; while (!r.advance(20) && n < 200) n++;
    const part = [undefined, new Float32Array(s[1].pos.length)] as unknown as Float32Array[]; r.skinTo(part);   // จอวาดแค่บางชั้น = ไม่ล้ม
    for (let i = 0; i < part[1].length; i++) expect(part[1][i]).toBeCloseTo(r.frames[1][1][i], 4);
    expect(r.frames).toHaveLength(2);
    const end = r.frames[1], rim = (x: number, y: number) => Math.abs(x - 20) < 4 && y > 24;
    expect(mid(end[0], rim, s[0].pos) - mid(end[1], rim, s[1].pos)).toBeLessThan(16 * 0.4);
    for (const o of end) for (let i = 0; i < o.length; i++) { expect(Number.isFinite(o[i])).toBe(true); if (i % 3 === 1) expect(o[i]).toBeGreaterThan(-0.01); }
    const L = s[6].pos.length - 3, d = (p: Float32Array) => Math.hypot(p[0] - p[L], p[1] - p[L + 1], p[2] - p[L + 2]);
    expect(d(end[6])).toBeCloseTo(d(s[6].pos), 2);
    const back = unpackClose(JSON.parse(JSON.stringify(packClose(s, r.frames))));
    for (let i = 0; i < end[0].length; i++) expect(Math.abs(back[1][0][i] - end[0][i])).toBeLessThan(0.01);
  });
  it("foldPos: ผ่าน เปิด → ครึ่งทาง → ปิด พอดี", () => {
    const o = new Float32Array(1), at = (e: number) => { foldPos([1], [5], [6], e, o); return o[0]; };
    expect(at(0)).toBe(1); expect(at(0.5)).toBeCloseTo(5); expect(at(1)).toBe(6);
  });
  it("ค่าที่เก็บ: กันค่าเพี้ยน · ใช้เฉพาะทรงที่คำนวณไว้ · มีโมเดลเปิดจาก CLO = ใช้ของ CLO", () => {
    expect(cleanCloseParams({ width: 9, tight: "x", secs: 0, front: [1, 2, 3] })).toEqual({ width: 0.8, tight: 0.82, secs: 0.5, stiff: 0.55 });
    const raw = { file: "a.json", scale: 1, meshes: [], close: { file: "c.json", base: "a.json", on: true, first: true, params: {} } };
    const m = clean3d(raw)!;
    expect(closeOf(m)?.first).toBe(true);
    expect(closeOf({ ...m, close: { ...m.close!, on: false } })).toBeNull();
    expect(closeOf({ ...m, drape: { file: "d.json", on: true, params: { stiff: 0.5, fill: 0, hold: "table" } } })).toBeNull();
    expect(closeOf({ ...m, open: { ...m, close: undefined } })).toBeNull();
  });
});
