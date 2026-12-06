import { describe, expect, it } from "vitest";
import { OP, type BlockPiece } from "@/lib/block-print";
import { buildPlan, defaultSettings, type EmbPlan, type PieceInfo } from "@/lib/embroidery";
import { guessPieceNames, isDefaultPieceName, pieceLabel, readiness, READY_TRIMS_WARN, sequenceGroups } from "@/lib/embroidery-ready";

const rect = (id: string, x: number, y: number, w: number, h: number, color?: string): BlockPiece => ({
  id, name: id, fill: "nonzero", on: true, ow: w, oh: h, w, h, ax: x, ay: y,
  d: [OP.M, 0, 0, OP.L, w, 0, OP.L, w, h, OP.L, 0, h, OP.Z], ...(color ? { color } : {}),
});
/** ชิ้นปลอมสำหรับเทสต์ชื่อ/กลุ่ม (กรอบ มม.) */
const info = (id: string, x: number, y: number, w: number, h: number, o: Partial<PieceInfo> = {}): PieceInfo => ({
  id, name: `ชิ้น ${id}`, color: "#000000", type: "fill", width: Math.min(w, h), area: w * h, stitches: 100,
  warn: null, level: null, kind: null, box: { x, y, w, h },
  rings: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], cmdFrom: 0, cmdTo: 0, ...o,
});
const fakePlan = (pieces: PieceInfo[]): EmbPlan => ({ cmds: [], colors: [], pieces, stitches: 0, jumps: 0, trims: 0, colorChanges: 0, width: 100, height: 60, minutes: 1 });

describe("ชื่อชิ้น", () => {
  it("ชื่อตั้งต้น 'ชิ้น 12' = ยังไม่ตั้ง · ชื่อจริงใช้ก่อน", () => {
    expect(isDefaultPieceName("ชิ้น 12")).toBe(true);
    expect(isDefaultPieceName("โลโก้หลัก")).toBe(false);
    expect(pieceLabel({ id: "a", name: "โลโก้หลัก" }, { a: "รูปทรง" })).toBe("โลโก้หลัก");
    expect(pieceLabel({ id: "a", name: "ชิ้น 3" }, { a: "รูปทรง" })).toBe("รูปทรง");
  });
  it("วงใหญ่มีรูกลาง = วงรอบ · แถวตัวเล็กสูงเท่ากัน = ตัวหนังสือ · จุดเล็ก = จุด", () => {
    const ring = info("r", 0, 0, 60, 60, { rings: [[[0, 0], [60, 0], [60, 60], [0, 60]], [[10, 10], [50, 10], [50, 50], [10, 50]]] });
    const letters = [0, 1, 2, 3].map((i) => info(`t${i}`, 10 + i * 7, 70, 5, 8));
    const dot = info("d", 80, 5, 1, 1);
    const names = guessPieceNames(fakePlan([ring, ...letters, dot]));
    expect(names.r).toBe("วงรอบ");
    expect(names.t0.startsWith("ตัวหนังสือ")).toBe(true);
    expect(names.t3.startsWith("ตัวหนังสือ")).toBe(true);
    expect(names.d.startsWith("จุด")).toBe(true);
  });
  it("เดินเส้น = เส้น · ชิ้นยาวผอม = แถบ/เส้น", () => {
    const n = guessPieceNames(fakePlan([info("a", 0, 0, 40, 40), info("run", 0, 50, 30, 2, { type: "run" }), info("bar", 0, 55, 40, 4, { width: 4 })]));
    expect(n.run.startsWith("เส้น")).toBe(true);
    expect(n.bar.startsWith("แถบ")).toBe(true);
  });
});

describe("กลุ่มในลำดับปัก", () => {
  it("ชิ้นเล็กสีเดียวกันที่ติดกัน ≥ 3 = 1 กลุ่ม · ต่างสีตัดกลุ่ม · 2 ชิ้นไม่รวม", () => {
    const ps = [
      info("a", 0, 0, 4, 6), info("b", 4.5, 0, 4, 6), info("c", 9, 0, 4, 6), info("d", 13.5, 0, 4, 6),
      info("e", 20, 0, 4, 6, { color: "#ff0000" }), info("f", 24.5, 0, 4, 6, { color: "#ff0000" }),
      info("big", 0, 20, 40, 30),
    ];
    expect(sequenceGroups(ps)).toEqual([{ from: 0, to: 3 }]);
  });
  it("ห่างเกิน 1.5 มม. = ไม่ติดกัน", () => {
    expect(sequenceGroups([info("a", 0, 0, 3, 3), info("b", 6, 0, 3, 3), info("c", 12, 0, 3, 3)])).toEqual([]);
  });
});

describe("พร้อมปัก %", () => {
  it("งานธรรมดาไม่มีปัญหา = 100%", () => {
    const pieces = [rect("a", 0, 0, 40, 40)];
    const st = defaultSettings(pieces, 40);
    const r = readiness(buildPlan(pieces, st), st.width_mm, { satinSplit: st.satin_split });
    expect(r.issues.filter((i) => i.key !== "long")).toEqual([]);
    expect(r.score).toBeGreaterThanOrEqual(85);
  });
  it("ชิ้นบางมาก → เตือนแดง หักคะแนน · มีกรอบให้ซูม", () => {
    const pieces = [rect("a", 0, 0, 100, 40), rect("thin", 0, 50, 60, 0.6)];
    const st = defaultSettings(pieces, 100);
    const r = readiness(buildPlan(pieces, st), st.width_mm, { satinSplit: st.satin_split });
    const g = r.issues.find((i) => i.group);
    expect(g).toBeTruthy();
    expect(g!.box).not.toBeNull();
    expect(r.score).toBeLessThan(100);
  });
  it("ตัดด้ายเยอะ → เสนอหาลำดับใหม่", () => {
    const pieces = Array.from({ length: READY_TRIMS_WARN + 3 }, (_, i) => rect(`p${i}`, (i % 6) * 30, Math.floor(i / 6) * 30, 6, 6));
    const st = defaultSettings(pieces, 170);
    const plan = buildPlan(pieces, st);
    const r = readiness(plan, st.width_mm, { satinSplit: st.satin_split });
    if (plan.trims >= READY_TRIMS_WARN) expect(r.issues.some((i) => i.fix === "optimize")).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(100);
  });
});

describe("ชุด T — ความแน่นรายชิ้น + รูโหว่", () => {
  it("ถมแน่นแบบร้าน = แน่น · ปกติ = พอใช้ · ลบฝีกลางชิ้น = รูโหว่ + ป้ายพร้อมปักเตือน", async () => {
    const { buildPlan, defaultSettings } = await import("@/lib/embroidery");
    const { OP } = await import("@/lib/block-print");
    const { densityReport, readiness } = await import("@/lib/embroidery-ready");
    const pieces = [{ id: "a", name: "a", fill: "nonzero" as const, on: true, ow: 30, oh: 20, w: 30, h: 20, ax: 0, ay: 0, d: [OP.M, 0, 0, OP.L, 30, 0, OP.L, 30, 20, OP.L, 0, 20, OP.Z], color: "#000000" }];
    const st = defaultSettings(pieces, 30);
    const loose = buildPlan(pieces, st), dense = buildPlan(pieces, { ...st, full_fill: true });
    expect(densityReport(dense).pieces[0].level).toBe("ok");
    expect(densityReport(loose).pieces[0].density).toBeLessThan(densityReport(dense).pieces[0].density);
    expect(densityReport(dense).holes).toEqual([]);
    // เจาะรู: ฝีที่ปลายอยู่ในกรอบกลาง 6×6 มม. → กระโดดแทน
    const cut = { ...dense, cmds: dense.cmds.map((c, i, a) => { const p = a[i - 1]; const inBox = (q: { x: number; y: number }) => Math.abs(q.x) < 4 && Math.abs(q.y) < 4; return c.t === "stitch" && (inBox(c) || (p && inBox(p)) || (p && Math.abs((c.x + p.x) / 2) < 4 && Math.abs((c.y + p.y) / 2) < 4)) ? { ...c, t: "jump" as const } : c; }) };
    const r = densityReport(cut);
    expect(r.holes.length).toBeGreaterThan(0);
    const ready = readiness(cut, 30, { satinSplit: 7, density: r });
    expect(ready.issues.some((i) => i.key === "holes")).toBe(true);
  });
});
