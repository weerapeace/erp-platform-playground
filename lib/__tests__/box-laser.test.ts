import { describe, expect, it } from "vitest";
import { chainSegments, dedupeSegments, laserDxf, laserPaths, laserSvg, laserTestPieces, LASER_PRESETS, perforate, pieceMatrix, readLaserDxfCounts, validateLaserProfile, laserWarnings } from "@/lib/box-laser";
import type { PlacedPiece } from "@/lib/box-nesting";
import type { Part, Pt } from "@/lib/box-studio";

const P0 = { ...LASER_PRESETS[1] };
const sq = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const piece = (x: number, y: number, w = 50, h = 30): PlacedPiece => ({ code: "body", outline: sq(x, y, w, h), holes: [], creases: [[[x + w / 2, y], [x + w / 2, y + h]]], rot: 0 });

describe("box-laser", () => {
  it("เส้นตัด + รอยพับ แยกชั้น และขอบนอกเป็นเส้นปิด", () => {
    const { paths, stats } = laserPaths([piece(10, 10)], { ...P0, kerf: 0 });
    expect(paths.filter((p) => p.layer === "CUT" && p.kind === "outline" && p.closed).length).toBe(1);
    expect(paths.filter((p) => p.layer === "SCORE").length).toBe(1);
    expect(stats.cut).toBe(160);
    expect(stats.score).toBe(30);
  });
  it("ลำดับยิง: รู → รอยพับ → ขอบนอก", () => {
    const { paths } = laserPaths(laserTestPieces(5), { ...P0, kerf: 0 });
    expect(paths.map((p) => p.kind)).toEqual(["hole", "crease", "outline"]);
  });
  it("ชดเชยลำแสง: ขอบนอกขยาย kerf/2 · รูหด kerf/2", () => {
    const { paths } = laserPaths(laserTestPieces(5), { ...P0, kerf: 0.2 });
    const out = paths.find((p) => p.kind === "outline")!; const hole = paths.find((p) => p.kind === "hole")!;
    const w = (pts: Pt[]) => Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]));
    expect(w(out.pts)).toBeCloseTo(40.2, 5);
    expect(w(hole.pts)).toBeCloseTo(5.8, 5);
  });
  it("ลบเส้นซ้อน: สองชิ้นชิดกัน (ระยะ 0) ขอบที่ชนยิงครั้งเดียว", () => {
    const a = laserPaths([piece(0, 0), piece(50, 0)], { ...P0, kerf: 0, crease_mode: "off", dedupe: true });
    const b = laserPaths([piece(0, 0), piece(50, 0)], { ...P0, kerf: 0, crease_mode: "off", dedupe: false });
    expect(b.stats.cut - a.stats.cut).toBeCloseTo(30, 5);
    expect(a.stats.removed).toBeCloseTo(30, 5);
  });
  it("รอยพับที่ทับเส้นตัด ถูกตัดทิ้ง", () => {
    const pc: PlacedPiece = { code: "body", outline: sq(0, 0, 50, 30), holes: [], creases: [[[0, 0], [50, 0]]], rot: 0 };
    const r = laserPaths([pc], { ...P0, kerf: 0 });
    expect(r.paths.some((p) => p.layer === "SCORE")).toBe(false);
  });
  it("เส้นปรุ: ตัด 3 เว้น 2 ไม่ขาดถึงปลาย", () => {
    const d = perforate([[0, 0], [30, 0]], false, 3, 2);
    expect(d.length).toBe(5);
    expect(d[0][0][0]).toBeGreaterThan(0);
    expect(d[d.length - 1][1][0]).toBeLessThan(30);
    const r = laserPaths([piece(0, 0)], { ...P0, kerf: 0, crease_mode: "perf" });
    expect(r.paths.find((p) => p.kind === "crease")!.layer).toBe("CUT");
  });
  it("ต่อเส้น: สี่เหลี่ยมจากเส้นย่อย = เส้นปิดเส้นเดียว", () => {
    const s = sq(0, 0, 10, 10);
    const segs = s.map((a, i) => ({ a, b: s[(i + 1) % 4], layer: "CUT" as const, kind: "outline" as const }));
    const ch = chainSegments(dedupeSegments(segs).segs);
    expect(ch.length).toBe(1); expect(ch[0].closed).toBe(true);
  });
  it("ไฟล์ SVG/DXF มีชั้นถูก", () => {
    const { paths } = laserPaths(laserTestPieces(5), { ...P0, kerf: 0 });
    const svg = laserSvg(paths, 900, 600);
    expect(svg).toContain('width="900mm"'); expect(svg).toContain("#FF0000"); expect(svg).toContain("#0000FF");
    expect(readLaserDxfCounts(laserDxf(paths, 900, 600))).toEqual({ CUT: 2, SCORE: 1 });
  });
  it("เมทริกซ์ชิ้น → แท่น (หมุน 180 + เลื่อน)", () => {
    const part = { outline: sq(0, 0, 40, 20) } as unknown as Part;
    const pc: PlacedPiece = { code: "body", outline: [[140, 120], [100, 120], [100, 100], [140, 100]], holes: [], creases: [], rot: 180 };
    const m = pieceMatrix(part, pc)!;
    const ap = (p: Pt): Pt => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
    expect(ap([40, 20])).toEqual([100, 100]);
  });
  it("ตรวจค่าเครื่อง + คำเตือน", () => {
    expect(validateLaserProfile({ ...P0 }).ok).toBe(true);
    expect(validateLaserProfile({ ...P0, bed_w: 10 }).ok).toBe(false);
    expect(laserWarnings({ ...P0, kerf: 0.2, gap: 0.1 }).length).toBe(1);
  });
});
