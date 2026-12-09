import { describe, expect, it } from "vitest";
import { dashPolyline, notches, pointAt, polyLength, punchAlong, punchRow, seamAllowance, stitchLine, FACTORY_TOOL_ACTIONS, factoryDefaults } from "@/lib/vector-editor/leather";
import { buildCutDxf, cleanCutProfile, cutItemsBox, cutPdfPage, jobOfColor, normColor, opsToPolylines, pathDToCutItems, sortForCutting, DEFAULT_CUT_PROFILE, type CutItem } from "@/lib/vector-editor/cut-export";
import { hpglToSvg, looksLikeHpgl, parseHpgl } from "@/lib/vector-editor/import-plt";
import { sniffVectorKind, vectorKindOf, sniffProblem } from "@/lib/vector-editor/shared";
import type { Pt } from "@/lib/pattern-shape";

const sq: Pt[] = [[0, 0], [100, 0], [100, 50], [0, 50]];   // 100×50 มม.
const box = (items: CutItem[]) => cutItemsBox(items)!;

describe("leather tools", () => {
  it("วัดเส้น + จุดตามระยะ", () => {
    expect(polyLength(sq, true)).toBe(300);
    expect(pointAt(sq, 150, true).p).toEqual([100, 50]);
    expect(pointAt(sq, 310, true).p).toEqual([10, 0]);
  });
  it("เผื่อขอบ 5 มม. = กรอบโต 110×60 · เก็บเส้นเย็บแยกเลเยอร์", () => {
    const r = seamAllowance(sq, 5);
    expect(r.map((x) => x.job)).toEqual(["cut", "stitch"]);
    expect(box([r[0]])).toEqual({ x: -5, y: -5, w: 110, h: 60 });
    const per = seamAllowance(sq, [10, 0, 0, 0], "miter", false);   // เผื่อเฉพาะด้านบน
    expect(box(per)).toEqual({ x: 0, y: -10, w: 100, h: 60 });
  });
  it("เส้นเย็บห่างขอบ 3 มม. เข้าในชิ้น · ฝีเข็ม 4 เว้น 2", () => {
    const st = stitchLine(sq, true, { inset: 3, stitchLen: 4, gap: 2, continuous: true });
    expect(box(st)).toEqual({ x: 3, y: 3, w: 94, h: 44 });
    const dashes = stitchLine(sq, true, { inset: 3, stitchLen: 4, gap: 2 });
    expect(dashes.length).toBe(Math.ceil(276 / 6));
    const len = (it: CutItem) => ("pts" in it ? polyLength(it.pts, false) : 0);
    expect(len(dashes[0])).toBeCloseTo(4, 3);
    const dbl = stitchLine(sq, true, { inset: 3, stitchLen: 4, gap: 2, double: 4, continuous: true });
    expect(dbl).toHaveLength(2);
    expect(box([dbl[1]])).toEqual({ x: 7, y: 7, w: 86, h: 36 });
  });
  it("ประตามเส้นข้ามมุมได้ต่อเนื่อง", () => {
    const d = dashPolyline([[0, 0], [3, 0], [3, 3]], false, 4, 1);
    expect(d[0]).toEqual([[0, 0], [3, 0], [3, 1]]);
    expect(d[1]).toEqual([[3, 2], [3, 3]]);
  });
  it("รอยบากชี้เข้าในชิ้น + ชื่อคู่", () => {
    const n = notches(sq, true, { style: "tick", size: 3, at: [50], labels: ["A"] });
    expect(n[0]).toEqual({ job: "notch", pts: [[50, 0], [50, 3]], closed: false });
    expect(n[1]).toMatchObject({ job: "text", text: { s: "A" } });
    const ccw = notches([...sq].reverse(), true, { style: "tick", size: 3, at: [250] });   // กลับทิศ → ยังชี้เข้าใน
    expect(("pts" in ccw[0]) && ccw[0].pts[1][1]).toBe(3);
    expect(notches(sq, true, { style: "hole", size: 2, count: 4 }).every((x) => "circle" in x)).toBe(true);
    expect(notches(sq, true, { style: "v", size: 3, count: 2 })).toHaveLength(2);
  });
  it("เจาะรูแถว + รอบขอบ", () => {
    const row = punchRow([0, 0], [20, 0], { diameter: 2, spacing: 5 });
    expect(row).toHaveLength(5);
    expect(row[4]).toEqual({ job: "punch", circle: { c: [20, 0], r: 1 } });
    const ring = punchAlong(sq, true, { diameter: 1.5, spacing: 10, inset: 0 });
    expect(ring).toHaveLength(30);   // รอบปิด: ไม่ซ้ำจุดเริ่ม
  });
  it("ทะเบียนการทำงานเรียกได้ด้วยค่าเริ่ม", () => {
    for (const a of FACTORY_TOOL_ACTIONS) expect(a.apply(sq, true, factoryDefaults(a)).length).toBeGreaterThan(0);
  });
});

describe("cut export", () => {
  it("สีเส้น → ประเภทงาน", () => {
    expect(jobOfColor("#f00")).toBe("cut");
    expect(jobOfColor("rgb(0,0,250)")).toBe("score");
    expect(jobOfColor("black")).toBe("engrave");
    expect(jobOfColor(null)).toBe("cut");
    expect(normColor("none")).toBeNull();
  });
  it("โปรไฟล์ผิดรูป → เติมค่าเริ่ม · ชื่อเลเยอร์อังกฤษ", () => {
    const p = cleanCutProfile({ layers: { cut: { name: "ตัด CUT1", aci: 3 } }, order: ["cut", "bogus"] });
    expect(p.layers.cut).toEqual({ name: "CUT1", aci: 3, color: "#00ff00", export: true });
    expect(p.order[0]).toBe("cut");
    expect(p.order).toHaveLength(7);
    expect(cleanCutProfile(null)).toBe(DEFAULT_CUT_PROFILE);
  });
  it("path d → เส้น (โค้ง/ปิด/หลายเส้นย่อย) + ขนาดจริงตามเมทริกซ์", () => {
    const it = pathDToCutItems("M0 0 L10 0 L10 10 Z M20 0 L30 0", "cut", [2, 0, 0, 2, 5, 0], 1);
    expect(it).toHaveLength(2);
    expect(it[0]).toMatchObject({ closed: true, pts: [[5, 0], [25, 0], [25, 20]] });
    expect(it[1]).toMatchObject({ closed: false });
    const arc = opsToPolylines([0, 0, 0, 2, 0, 0, 10, 0, 10, 0, 4], 0.01);
    expect(arc[0].closed).toBe(true);
    expect(arc[0].pts.length).toBeGreaterThan(5);
  });
  it("ลำดับตัด: เจาะก่อน · ชิ้นในก่อนชิ้นนอก · เส้นตัดนอกสุดท้าย", () => {
    const outer: CutItem = { job: "cut", pts: [[0, 0], [100, 0], [100, 100], [0, 100]], closed: true };
    const inner: CutItem = { job: "cut", pts: [[40, 40], [60, 40], [60, 60], [40, 60]], closed: true };
    const hole: CutItem = { job: "punch", circle: { c: [10, 10], r: 1 } };
    expect(sortForCutting([outer, inner, hole])).toEqual([hole, inner, outer]);
  });
  it("DXF R12: เลเยอร์ + สี ACI + พิกัดกลับแกน y + ตราประทับ", () => {
    const items = [...seamAllowance(sq, 5), ...punchRow([10, 10], [20, 10], { diameter: 2, spacing: 10 })];
    const dxf = buildCutDxf(items, { stamp: "SO2569-12-004 110x60mm ส่งผลิต" });
    expect(dxf).toContain("AC1009");
    expect(dxf).toMatch(/0\nLAYER\n2\nCUT\n70\n0\n62\n1\n/);
    expect(dxf).toMatch(/0\nLAYER\n2\nPUNCH\n70\n0\n62\n4\n/);
    expect(dxf).toContain("SO2569-12-004 110x60mm");
    expect(dxf).not.toMatch(/[\u0E00-\u0E7F]/);
    // เส้นตัดอยู่ท้ายสุด + มุมซ้ายล่างของงาน = 0,0 (เส้นตัด −5,−5 → 0,0)
    const lastPoly = dxf.lastIndexOf("POLYLINE");
    expect(dxf.slice(lastPoly, lastPoly + 40)).toContain("CUT");
    expect(dxf).toMatch(/VERTEX\n8\nCUT\n10\n0\n20\n60\n/);
    expect(dxf.trim().endsWith("EOF")).toBe(true);
  });
  it("หน้า PDF 1:1 = งาน + ขอบ", () => {
    const page = cutPdfPage(seamAllowance(sq, 5), { margin: 10 });
    expect(page.w).toBe(130); expect(page.h).toBe(80);
    expect(page.layers.map((l) => l.job)).toEqual(["stitch", "cut"]);
    const first = page.layers[1].items[0];
    expect("pts" in first && first.pts[0]).toEqual([10, 10]);
  });
});

describe("PLT / HPGL", () => {
  const plt = "\x1b.(;IN;SP2;PU0,0;PD4000,0,4000,2000,0,2000,0,0;PU;SP1;PA400,400;CI200;PU800,800;LBHELLO\x03;ZZ1;SP0;";
  it("รู้จักหัวไฟล์ + ชนิด", () => {
    expect(looksLikeHpgl(plt)).toBe(true);
    expect(looksLikeHpgl("hello world")).toBe(false);
    expect(sniffVectorKind(new TextEncoder().encode(plt))).toBe("plt");
    expect(vectorKindOf("cut.PLT")).toBe("plt");
    expect(vectorKindOf("x.hpgl")).toBe("plt");
    expect(sniffProblem("a.plt", "plt")).toBeNull();
  });
  it("อ่านเส้น/วงกลม/ข้อความ/ปากกา → SVG มม.", () => {
    const dr = parseHpgl(plt);
    expect(dr.paths).toHaveLength(1);
    expect(dr.paths[0]).toMatchObject({ pen: 2, closed: true });
    expect(dr.paths[0].pts).toHaveLength(4);
    expect(dr.circles).toEqual([{ pen: 1, c: [400, 400], r: 200 }]);
    expect(dr.texts[0]).toMatchObject({ s: "HELLO", pen: 1 });
    expect(dr.pens).toEqual([1, 2]);
    expect(dr.unknown).toEqual(["ZZ"]);
    const s = hpglToSvg(dr);
    expect(s.widthMm).toBe(100); expect(s.heightMm).toBe(50);
    expect(s.svg).toContain('width="100mm"');
    expect(s.svg).toContain("ปากกา 2");
    expect(s.svg).toContain('d="M0 50 L100 50 L100 0 L0 0 Z"');
  });
  it("พิกัดสัมพัทธ์ + โค้ง", () => {
    const dr = parseHpgl("IN;SP1;PU0,0;PR;PD400,0,0,400;PA;PU0,0;PD;AA0,400,90;");
    expect(dr.paths[0].pts).toEqual([[0, 0], [400, 0], [400, 400]]);
    expect(dr.paths[1].pts.length).toBeGreaterThan(4);
  });
});

describe("cutItemsFromSvg (ฉากทั้งหน้า → เครื่องตัด)", () => {
  it("แยกงานตามสีเส้น + transform + ขนาดมม.", async () => {
    const { cutItemsFromSvg } = await import("@/lib/vector-editor/cut-export");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><g transform="translate(10 0)"><rect x="0" y="0" width="50" height="20" fill="none" stroke="#ff0000"/></g><path d="M0 50 L100 50" stroke="blue" fill="none"/><circle cx="150" cy="50" r="5" fill="none" stroke="#000"/></svg>`;
    const r = cutItemsFromSvg(svg, 0.5);
    expect(r.items.map((i) => i.job)).toEqual(["cut", "score", "engrave"]);
    expect(cutItemsBox([r.items[0]])).toEqual({ x: 5, y: 0, w: 25, h: 10 });
    expect(r.items[2]).toMatchObject({ closed: true });
  });
});
