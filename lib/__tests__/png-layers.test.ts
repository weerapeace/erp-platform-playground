/** ตัวอ่านเลเยอร์ PNG ของตัวออกแบบการ์ด (lib/png-layers) */
import { describe, expect, it } from "vitest";
import { addBoxPiece, baseName, findPieces, guessSplit, mergePieces, sheetKind, sheetStats, wholePiece } from "../png-layers";

/** ภาพ RGBA โปร่งใส ขนาด w×h แล้วระบายสี่เหลี่ยมทึบตามที่ให้ */
function img(w: number, h: number, rects: [number, number, number, number][], fill: [number, number, number, number] = [200, 30, 60, 255]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (const [x, y, rw, rh] of rects) for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) d.set(fill, (yy * w + xx) * 4);
  return d;
}
const maskOf = (d: Uint8ClampedArray) => { const m = new Uint8Array(d.length / 4); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] >= 16 ? 1 : 0; return m; };

describe("png-layers", () => {
  it("sheetKind: transparent layer / opaque background / white sheet", () => {
    expect(sheetKind(sheetStats(img(40, 40, [[5, 5, 10, 10]]), 40, 40))).toBe("layer");
    expect(sheetKind(sheetStats(img(40, 40, [[0, 0, 40, 40]], [90, 140, 200, 255]), 40, 40))).toBe("bg");
    const white = img(40, 40, [[0, 0, 40, 40]], [255, 255, 255, 255]);
    white.set([200, 30, 60, 255], (20 * 40 + 20) * 4);
    expect(sheetKind(sheetStats(white, 40, 40))).toBe("white");
  });

  it("findPieces: separate blobs become pieces, tiny dots join the nearest piece", () => {
    const d = img(200, 200, [[10, 10, 30, 30], [120, 10, 30, 30], [10, 120, 30, 30], [120, 120, 30, 30], [45, 45, 2, 2]]);
    const { pieces } = findPieces(maskOf(d), 200, 200, { gap: 4 });
    expect(pieces).toHaveLength(4);
    const first = pieces.find((p) => p.x === 10 && p.y === 10)!;
    expect(first.w).toBeGreaterThanOrEqual(37);   // จุดจิ๋วที่ (45,45) รวมเข้าชิ้นมุมซ้ายบน
    expect(pieces.every((p) => p.on)).toBe(true);
  });

  it("guessSplit: scattered small pieces = split · one big piece + bits = keep whole", () => {
    expect(guessSplit([{ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 0, w: 10, h: 10 }, { x: 0, y: 50, w: 10, h: 10 }, { x: 50, y: 50, w: 10, h: 10 }])).toBe(true);
    expect(guessSplit([{ x: 0, y: 0, w: 100, h: 100 }, { x: 10, y: 10, w: 5, h: 5 }, { x: 80, y: 80, w: 5, h: 5 }])).toBe(false);
    expect(guessSplit([{ x: 0, y: 0, w: 40, h: 20 }, { x: 50, y: 0, w: 40, h: 20 }])).toBe(false);
  });

  it("mergePieces / addBoxPiece / wholePiece", () => {
    const ps = [{ x: 0, y: 0, w: 10, h: 10, ids: [0], on: true }, { x: 20, y: 0, w: 10, h: 10, ids: [1], on: true }, { x: 40, y: 0, w: 10, h: 10, ids: [2], on: false }];
    const m = mergePieces(ps, [0, 1]);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ x: 0, w: 30, ids: [0, 1], on: true });
    expect(mergePieces(ps, [1])).toHaveLength(3);
    const b = addBoxPiece(ps, { x: 15, y: -2, w: 40, h: 14 });
    expect(b).toHaveLength(2);
    expect(b[1]).toMatchObject({ x: 15, ids: [] });
    expect(wholePiece({ x: 1, y: 2, w: 3, h: 4 })).toEqual([{ x: 1, y: 2, w: 3, h: 4, ids: [], on: true }]);
  });

  it("baseName strips extension and unsafe characters", () => {
    expect(baseName("ของตกแต่ง.png")).toBe("ของตกแต่ง");
    expect(baseName("a/b:c.PNG")).toBe("a_b_c");
    expect(baseName(".png")).toBe("layer");
  });
});
