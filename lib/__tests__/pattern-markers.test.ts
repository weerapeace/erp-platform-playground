/** วัดแพตเทิร์นจากรูปด้วย marker (สเปก BOM §5) — ใช้รูปจำลอง: กล้องเอียง + เลนส์โค้ง + ชิ้นที่รู้ขนาดจริงหลายขนาด */
import { describe, expect, it } from "vitest";
import { MARKER_CODES, MARKER_COUNT, MARKER_MIN_DIST, detectMarkers, markerGrid, markerHome, refSheet, refSheetSvg, type MPt, type RefKind } from "@/lib/pattern-markers";
import { distort, fitPlane, hApply, homographyLS, inv3, lensFor, photoQuality, rectifyPlane, undistort } from "@/lib/pattern-plane-fit";
import { contourShape, traceGray } from "@/lib/pattern-trace";
import type { Shape } from "@/lib/pattern-shape";

/** ด้านกว้าง/ยาวจริงของชิ้นสี่เหลี่ยม จากพื้นที่ + เส้นรอบรูป (ไม่ขึ้นกับว่าชิ้นเอียงในรูปเท่าไร) */
function sides(sh: Shape): [number, number] {
  const N = sh.k === "path" ? sh.nodes : []; let best: [number, number] = [0, 0], bestA = Infinity;
  for (let d = 0; d < 180; d += 0.25) {   // กรอบสี่เหลี่ยมเล็กสุดที่หมุนได้
    const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180);
    const us = N.map((n) => n.x * c + n.y * s), vs = N.map((n) => -n.x * s + n.y * c);
    const a = Math.max(...us) - Math.min(...us), b = Math.max(...vs) - Math.min(...vs);
    if (a * b < bestA) { bestA = a * b; best = a >= b ? [a, b] : [b, a]; }
  }
  return best;
}
type Placed = { kind: RefKind; index: number; x: number; y: number; rot: number };
type Scene = { sheets: Placed[]; pieces: { x: number; y: number; w: number; h: number }[] };

/** สีบนพื้นที่จุด (u,v) ซม. — โต๊ะเข้ม · แผ่นขาว · marker ดำ · ชิ้นแพตเทิร์นสีกระดาษน้ำตาลอ่อน */
function sceneColor(s: Scene, u: number, v: number): number {
  for (const p of s.pieces) if (u >= p.x && u <= p.x + p.w && v >= p.y && v <= p.y + p.h) return 190;
  for (const pl of s.sheets) {
    const sh = refSheet(pl.kind, pl.index), c = Math.cos(-pl.rot), si = Math.sin(-pl.rot);
    const dx = u - pl.x, dy = v - pl.y, lx = c * dx - si * dy, ly = si * dx + c * dy;
    if (lx < 0 || ly < 0 || lx > sh.w || ly > sh.h) continue;
    for (const m of sh.markers) {
      if (lx >= m.x && ly >= m.y && lx < m.x + m.size && ly < m.y + m.size) {
        const g = markerGrid(m.id), k = m.size / 6;
        return g[Math.floor((ly - m.y) / k)][Math.floor((lx - m.x) / k)] ? 25 : 235;
      }
    }
    return 235;
  }
  return 70;
}
/** ถ่ายรูปจำลอง: พื้น 4 มุม (ซม.) → 4 มุมในรูป (เอียง) + เลนส์ k1 · สุ่มตัวอย่าง 2×2 ต่อจุดภาพ */
function shoot(s: Scene, W: number, H: number, planeQuad: MPt[], imgQuad: MPt[], k1: number): Uint8Array {
  const Hc = homographyLS(imgQuad, planeQuad)!, L = lensFor(W, H, k1), g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let acc = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const [u, v] = hApply(Hc, undistort(L, [x + ox, y + oy])); acc += sceneColor(s, u, v); }
    g[y * W + x] = Math.round(acc / 4);
  }
  return g;
}

describe("ตารางรหัส marker", () => {
  it("ครบ 64 รหัส ห่างกันพอ (รวมทุกการหมุน) และค่าคงเดิม — ห้ามเปลี่ยน (แผ่นที่พิมพ์ไปแล้วจะอ่านผิด)", () => {
    expect(MARKER_CODES.length).toBe(MARKER_COUNT);
    expect(MARKER_CODES.slice(0, 6)).toMatchInlineSnapshot(`
      [
        18682,
        11240,
        25080,
        55907,
        9815,
        54587,
      ]
    `);
    expect(MARKER_MIN_DIST).toBe(4);
  });
  it("ID บอกแผ่น/ตำแหน่ง · การ์ด 8 ซม. กลางการ์ด 10 ซม.", () => {
    expect(markerHome(5)).toMatchObject({ kind: "a4", index: 1 });
    expect(markerHome(33)).toMatchObject({ kind: "a3", index: 0 });
    expect(markerHome(50)?.place).toEqual({ id: 50, x: 1, y: 1, size: 8 });
    expect(markerHome(64)).toBeNull();
    expect(refSheetSvg("a4", 0)).toContain('width="210mm"');
    expect(refSheetSvg("card", 0)).toContain("ID 48");
  });
});

describe("ตรวจหา marker + แก้รูป + วัดชิ้น", () => {
  const W = 1400, H = 1000;
  it("การ์ด 10×10 หกใบรอบชิ้น · กล้องเอียง · เลนส์โค้ง → ชิ้น 3 ขนาดคลาดไม่เกิน 1 มม.", () => {
    const pieces = [{ x: 12, y: 12, w: 30, h: 20 }, { x: 46, y: 12, w: 12.5, h: 9 }, { x: 46, y: 25, w: 18, h: 7.5 }];
    const cards: Placed[] = [[0, 0, 0.05], [30, -1, -0.1], [66, 0, 0.2], [0, 34, -0.15], [33, 36, 0.12], [66, 35, 0]].map(([x, y, r], i) => ({ kind: "card", index: i, x, y, rot: r }));
    const scene: Scene = { sheets: cards, pieces };
    const W = 2100, H = 1500, k = 1.5;
    const g = shoot(scene, W, H, [[-5, -5], [80, -5], [80, 50], [-5, 50]], ([[150, 90], [1290, 140], [1220, 930], [90, 860]] as MPt[]).map(([x, y]) => [x * k, y * k] as MPt), 0.08);
    const dets = detectMarkers(g, W, H);
    expect(dets.map((d) => d.id)).toEqual([48, 49, 50, 51, 52, 53]);
    const f = fitPlane(dets, W, H)!;
    expect(f.lensFitted).toBe(true);
    expect(f.max * 10).toBeLessThan(1);   // มุม marker คลาด < 1 มม.
    expect(photoQuality(f).ok).toBe(true);
    const r = rectifyPlane(g, W, H, f, { maxSide: 1600 });
    const tr = traceGray(r.gray, r.w, r.h, { pieces: "light", eps: 0.8 });
    // ชิ้นที่ลอกได้ (ตัดแผ่นการ์ดที่เหลือขอบขาวออก) → ขนาดจริง
    const got = tr.contours.map((c) => contourShape(c, r.cmPerPx)).filter(Boolean).map((sh) => sides(sh!));
    for (const p of pieces) {
      const m = got.find(([a, b]) => Math.abs(a - p.w) < 0.5 && Math.abs(b - p.h) < 0.5) ?? got.find(([a, b]) => Math.abs(a - p.h) < 0.5 && Math.abs(b - p.w) < 0.5);
      expect(m, `ชิ้น ${p.w}×${p.h} ไม่เจอใน ${JSON.stringify(got)}`).toBeTruthy();
      expect(Math.abs(m![0] - p.w)).toBeLessThan(0.1);
      expect(Math.abs(m![1] - p.h)).toBeLessThan(0.1);
    }
  });
  it("แผ่น A4 สองแผ่นต่อกัน (เอียงต่างกัน) → แก้มุมเอียงได้ · ชิ้นใหญ่ 40×24 คลาดไม่เกิน 1 มม.", () => {
    const pieces = [{ x: 3, y: 6, w: 40, h: 24 }];
    const sheets: Placed[] = [{ kind: "a4", index: 0, x: -21.5, y: 0, rot: 0 }, { kind: "a4", index: 1, x: 47, y: 1, rot: 0.03 }];
    const g = shoot({ sheets, pieces }, W, H, [[-25, -3], [72, -3], [72, 33], [-25, 33]], [[60, 160], [1350, 120], [1300, 900], [100, 960]], 0);
    const dets = detectMarkers(g, W, H);
    expect(dets.length).toBe(8);
    const f = fitPlane(dets, W, H)!;
    expect(f.groups).toBe(2);
    expect(f.max * 10).toBeLessThan(1);
    const r = rectifyPlane(g, W, H, f, { maxSide: 1400 });
    const tr = traceGray(r.gray, r.w, r.h, { pieces: "light", eps: 0.8 });
    const sizes = tr.contours.map((c) => sides(contourShape(c, r.cmPerPx)!));
    const m = sizes.find(([a, b]) => Math.abs(a - 40) < 0.6 && Math.abs(b - 24) < 0.6);
    expect(m, JSON.stringify(sizes)).toBeTruthy();
    expect(Math.abs(m![0] - 40)).toBeLessThan(0.1);
    expect(Math.abs(m![1] - 24)).toBeLessThan(0.1);
  });
  it("รูปละเอียดน้อยเกิน → ไม่ผ่าน · ไม่มี marker → บอกให้ถ่ายใหม่", () => {
    expect(photoQuality(null).ok).toBe(false);
    const cards: Placed[] = [[0, 0, 0], [60, 0, 0], [0, 40, 0], [60, 40, 0]].map(([x, y, r], i) => ({ kind: "card", index: i, x, y, rot: r }));
    const g = shoot({ sheets: cards, pieces: [] }, 420, 300, [[0, 0], [70, 0], [70, 50], [0, 50]], [[10, 10], [410, 10], [410, 290], [10, 290]], 0);
    const f = fitPlane(detectMarkers(g, 420, 300), 420, 300);
    expect(f).not.toBeNull();
    const q = photoQuality(f);
    expect(q.checks.find((c) => c.key === "res")?.ok).toBe(false);
    expect(q.ok).toBe(false);
  });
  it("เลนส์: แก้แล้วย้อนกลับได้ตรงจุด", () => {
    const L = lensFor(1000, 800, -0.12), p: MPt = [920, 60];
    const q = distort(L, undistort(L, p));
    expect(q[0]).toBeCloseTo(p[0], 3); expect(q[1]).toBeCloseTo(p[1], 3);
    inv3([2, 0, 0, 0, 2, 0, 0, 0, 1])!.forEach((v, i) => expect(v).toBeCloseTo([0.5, 0, 0, 0, 0.5, 0, 0, 0, 1][i], 9));
  });
});
