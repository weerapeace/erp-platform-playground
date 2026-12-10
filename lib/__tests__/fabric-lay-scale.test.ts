import { describe, expect, it } from "vitest";
import { cleanLayPieces as cleanPieces, layoutPieces, resizePieceTo, type LayPiece } from "@/lib/fabric-lay";

const rect = (w: number, h: number) => ({ k: "rect" as const, x: 0, y: 0, w, h });
const piece = (id: string, w: number, h: number, extra: Partial<LayPiece> = {}): LayPiece => ({ id, part: "other", name: id, shape: rect(w, h), count: 1, mirror: false, allow: 0, src: "rect", ...extra });

describe("resizePieceTo", () => {
  it("ยืดชิ้น + รูเจาะ + เส้นใน ตามสัดส่วน", () => {
    const r = resizePieceTo({ shape: rect(10, 20), holes: [{ k: "rect", x: 2, y: 2, w: 2, h: 2 }], inner: [[[5, 0], [5, 20]]] }, 20, 10)!;
    expect(r.shape).toMatchObject({ w: 20, h: 10 });
    expect(r.holes?.[0]).toMatchObject({ x: 4, y: 1, w: 4, h: 1 });
    expect(r.inner?.[0]).toEqual([[10, 0], [10, 10]]);
  });
  it("ขนาดเท่าเดิม/ผิด = null", () => {
    expect(resizePieceTo({ shape: rect(10, 20) }, 10, 20)).toBeNull();
    expect(resizePieceTo({ shape: rect(10, 20) }, 0, 20)).toBeNull();
    expect(resizePieceTo({ shape: rect(10, 20) }, 600, 20)).toBeNull();
  });
});

describe("piece.at (ตำแหน่งในไฟล์)", () => {
  it("เก็บ at ที่ถูกต้อง · ทิ้งค่าผิด", () => {
    const r = cleanPieces([{ ...piece("p1", 5, 5), at: [12.345, 3] }, { ...piece("p2", 5, 5), at: ["x", 1] }]);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.value[0].at).toEqual([12.35, 3]); expect(r.value[1].at).toBeUndefined(); }
  });
});

describe("layoutPieces", () => {
  it("ชิ้นมี at วางตามไฟล์ (เลื่อนมุมบนซ้ายเป็น 0) · ชิ้นไม่มี at เรียงด้านล่าง", () => {
    const { laid } = layoutPieces([piece("a", 10, 10, { at: [100, 50] }), piece("b", 10, 10, { at: [130, 50] }), piece("c", 5, 5)]);
    const pos = Object.fromEntries(laid.map((l) => [l.p.id, [l.ox, l.oy]]));
    expect(pos.a).toEqual([0, 0]);
    expect(pos.b).toEqual([30, 0]);
    expect(pos.c[1]).toBeGreaterThan(10);
  });
  it("ไม่มี at เลย = เรียงเป็นแถวไม่ทับกัน", () => {
    const { laid } = layoutPieces([piece("a", 60, 10), piece("b", 60, 10)]);
    const [a, b] = laid;
    expect(b.oy > a.oy + 9 || b.ox >= a.ox + 60).toBe(true);
  });
});
