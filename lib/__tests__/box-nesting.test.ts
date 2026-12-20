/**
 * 📦 Box Studio รอบ 4 — จัดลงแผ่น (lib/box-nesting · ใช้ตัววางของกลาง lib/fabric-nest) + ต้นทุน (lib/box-costing)
 */
import { describe, expect, it } from "vitest";
import { defaultDoc, generateParts, polyBounds, straightTrayDoc, templateDoc, TEMPLATE_META, type TemplateId } from "@/lib/box-studio";
import { nestOptIssues, planDie, planMixed, setLines, sheetChoices, sheetDxf, type BoxNestOpts } from "@/lib/box-nesting";
import { computeCost, paperSizes, rateCandidates, validateRate, type CostRate } from "@/lib/box-costing";

const run = (o: BoxNestOpts, doc = defaultDoc()) => { const g = generateParts(doc); return { g, s: planMixed(g, o) }; };

describe("จัดลงแผ่น", () => {
  const o: BoxNestOpts = { sheetW: 1000, sheetH: 1200, margin: 10, gap: 5, rot: "grain", sets: 6 };
  const { g, s } = run(o);

  it("วางครบทุกชิ้นตามยอด", () => {
    expect(s.ok).toBe(true);
    const placed = s.patterns.reduce((t, p) => t + p.count * p.pieces.length, 0);
    expect(placed).toBe(g.piecesPerSet * o.sets);
    expect(s.sheets).toBeGreaterThan(0);
    expect(s.efficiency).toBeGreaterThan(10);
    expect(s.efficiency).toBeLessThanOrEqual(100);
  });

  it("ทุกชิ้นอยู่ในแผ่นและไม่ล้นขอบกันชน", () => {
    for (const p of s.patterns) for (const pc of p.pieces) {
      const b = polyBounds(pc.outline);
      expect(b.minX).toBeGreaterThanOrEqual(o.margin - 0.01);
      expect(b.minY).toBeGreaterThanOrEqual(o.margin - 0.01);
      expect(b.maxX).toBeLessThanOrEqual(o.sheetW - o.margin + 0.01);
      expect(b.maxY).toBeLessThanOrEqual(o.sheetH - o.margin + 0.01);
    }
  });

  it("ตามลอน = หมุนแค่ 0°/180° · รอยพับหมุนตามชิ้น (อยู่ในกรอบชิ้น)", () => {
    for (const p of s.patterns) for (const pc of p.pieces) {
      expect([0, 180]).toContain(pc.rot);
      const b = polyBounds(pc.outline);
      for (const [a, c] of pc.creases) for (const q of [a, c]) {
        expect(q[0]).toBeGreaterThanOrEqual(b.minX - 0.01); expect(q[0]).toBeLessThanOrEqual(b.maxX + 0.01);
        expect(q[1]).toBeGreaterThanOrEqual(b.minY - 0.01); expect(q[1]).toBeLessThanOrEqual(b.maxY + 0.01);
      }
    }
  });

  it("บล็อกเดียว: ผังชุดเต็มผังเดียว · แผ่น = ยอด ÷ ชุดต่อแผ่น", () => {
    const d = planDie(g, { ...o, sets: 500 });
    expect(d.mode).toBe("die");
    expect(d.patterns.length).toBe(1);
    expect(d.setsPerSheet).toBeGreaterThanOrEqual(1);
    expect(d.patterns[0].setsFull).toBe(d.setsPerSheet);
    expect(d.patterns[0].pieces.length).toBe(g.piecesPerSet * d.setsPerSheet);
    expect(d.sheets).toBe(Math.ceil(500 / d.setsPerSheet));
  });

  it("บล็อกเดียว: ชุดใหญ่กว่าแผ่น → วางแบบผสมให้", () => {
    const d = planDie(g, { ...o, sheetW: 450, sheetH: 500, sets: 2 });
    expect(d.fellBack).toBe(true);
    expect(d.mode).toBe("mixed");
  });

  it("ชิ้นใหญ่เกินแผ่น → บอกชิ้นที่วางไม่ได้", () => {
    const r = run({ ...o, sheetW: 300, sheetH: 300, sets: 1 });
    expect(r.s.failed).toContain("body");
  });

  it("ถาดตรงก็วางได้ (อ่านแค่ parts)", () => {
    expect(run({ ...o, sets: 3 }, straightTrayDoc()).s.ok).toBe(true);
  });

  it("DXF มีชั้น CUT/CREASE และจบด้วย EOF", () => {
    const dxf = sheetDxf(s.patterns[0], o.sheetW, o.sheetH);
    expect(dxf).toContain("CUT"); expect(dxf).toContain("CREASE");
    expect(dxf.trim().endsWith("EOF")).toBe(true);
  });

  it("ความยาวเส้นต่อชุด > 0", () => {
    const l = setLines(g);
    expect(l.cut).toBeGreaterThan(1000); expect(l.crease).toBeGreaterThan(100);
  });

  it("ตรวจค่าตั้งแผ่น", () => {
    expect(nestOptIssues(o)).toEqual([]);
    expect(nestOptIssues({ ...o, margin: 600 }).length).toBe(1);
    expect(nestOptIssues({ ...o, sets: 0 }).length).toBe(1);
  });

  it("รายการขนาดแผ่น ตัดซ้ำ", () => {
    const c = sheetChoices([{ w: 1000, h: 1200 }, { w: 900, h: 1100 }], [{ w: 900, h: 1100 }, { w: 500, h: 700 }]);
    expect(c.filter((x) => x.w === 1000 && x.h === 1200).length).toBe(1);
    expect(c.filter((x) => x.w === 900).length).toBe(1);
    expect(c.some((x) => x.source === "custom" && x.w === 500)).toBe(true);
  });
});

describe("ต้นทุน", () => {
  const rates: CostRate[] = [
    { id: "p1", kind: "paper", name: "ลูกฟูก B", material: "กระดาษลูกฟูก 2 มม.", sheet_w: 1000, sheet_h: 1200, price: 28 },
    { id: "p2", kind: "paper", name: "อีกขนาด", material: "", sheet_w: 787, sheet_h: 1092, price: 20 },
    { id: "pr1", kind: "print", name: "1 สี", price: 6, sort_order: 10 },
    { id: "pr4", kind: "print", name: "4 สี", price: 15, sort_order: 20 },
    { id: "ps", kind: "print_setup", name: "ตั้งเครื่อง", price: 500 },
    { id: "bc", kind: "block_cut", name: "เส้นตัด", price: 120 },
    { id: "gl", kind: "glue", name: "ปะกาว", price: 1.5 },
    { id: "sp", kind: "spoilage", name: "เผื่อเสีย", price: 5 },
    { id: "old", kind: "glue", name: "ลบแล้ว", price: 99, is_active: false },
  ];
  const base = { sets: 500, sheets: 167, sheetW: 1000, sheetH: 1200, material: "กระดาษลูกฟูก 2 มม.", blockCutM: 18.4, blockCreaseM: 0 };

  it("คิดเงินตามหน่วย + เผื่อเสียปัดขึ้น", () => {
    const c = computeCost(rates, base);
    expect(c.spoilPct).toBe(5);
    expect(c.extraSheets).toBe(9);
    expect(c.sheetsTotal).toBe(176);
    const by = Object.fromEntries(c.lines.map((l) => [l.kind, l]));
    expect(by.paper.amount).toBe(176 * 28);
    expect(by.print.amount).toBe(176 * 6);
    expect(by.print.options.length).toBe(2);
    expect(by.print_setup.amount).toBe(500);
    expect(by.block_cut.amount).toBe(2208);
    expect(by.glue.amount).toBe(750);
    expect(by.diecut).toBeUndefined();
    expect(c.lot).toBe(176 * 28 + 176 * 6 + 500 + 2208 + 750);
    expect(c.perSet).toBeCloseTo(c.lot / 500, 4);
  });

  it("เลือกแถวเองได้ (พิมพ์ 4 สี)", () => {
    const c = computeCost(rates, { ...base, pick: { print: "pr4" } });
    expect(c.lines.find((l) => l.kind === "print")!.price).toBe(15);
  });

  it("ไม่มีราคากระดาษขนาดนี้ → แจ้งยังไม่ตั้งราคา", () => {
    const c = computeCost(rates, { ...base, sheetW: 635, sheetH: 914 });
    expect(c.missing).toEqual(["paper"]);
  });

  it("วัสดุว่าง = ใช้ได้ทุกวัสดุ · ขนาดแผ่นจากตารางราคา", () => {
    expect(rateCandidates(rates, "paper", { material: "อื่น", sheetW: 787, sheetH: 1092 }).map((r) => r.id)).toEqual(["p2"]);
    expect(paperSizes(rates, "กระดาษลูกฟูก 2 มม.").length).toBe(2);
  });

  it("ตรวจค่าแถวราคา", () => {
    expect(validateRate({ kind: "paper", name: "x", price: 1, sheet_w: 1000, sheet_h: 1200 }).ok).toBe(true);
    expect(validateRate({ kind: "paper", name: "x", price: 1 }).ok).toBe(false);
    expect(validateRate({ kind: "spoilage", name: "x", price: 150 }).ok).toBe(false);
    expect(validateRate({ price: -1 }, { partial: true }).ok).toBe(false);
    expect(validateRate({ name: "ใหม่" }, { partial: true }).ok).toBe(true);
  });
});

describe("แบบใหม่ในคลัง (อ่านแค่ parts)", () => {
  it("ทุกแบบในคลังจัดลงแผ่นได้ · แผ่นใสไม่ลงแผ่นกระดาษ · รูหน้าต่างอยู่ในเส้นตัด", () => {
    for (const id of Object.keys(TEMPLATE_META) as TemplateId[]) {
      const doc = templateDoc(id);
      const g = generateParts(doc);
      const s = planDie(g, { sheetW: 1200, sheetH: 2400, margin: 10, gap: 5, rot: "grain", sets: 50 });
      expect(s.sheets, id).toBeGreaterThan(0);
      for (const p of s.patterns) for (const pc of p.pieces) expect(g.parts.find((x) => x.code === pc.code)?.material, id).toBeUndefined();
      const withHoles = g.parts.filter((p) => !p.material && p.holes?.length);
      if (withHoles.length) {
        const pc = s.patterns[0].pieces.find((x) => x.code === withHoles[0].code)!;
        expect(pc.holes.length, id).toBe(withHoles[0].holes!.length);
        expect(sheetDxf(s.patterns[0], 1200, 2400).split("LINE").length).toBeGreaterThan(10);
      }
    }
  });
});
