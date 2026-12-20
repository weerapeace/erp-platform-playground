/**
 * 📦 Box Studio — เทสต์ตามเกณฑ์ตรวจรับ (สเปก §7) · ค่าคาดหวังจาก docs/box-studio/Box-Studio.sample.json
 * ตั้ง BOX_SAMPLES=1 ตอนรัน = เขียนไฟล์ตัวอย่างที่ส่งออกจริงลง docs/box-studio/samples/
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  checkGeometry, cleanDoc, computeSlots, defaultDoc, foldPhases, foldPoint, fromDisplay, generateParts, hasErrors, lostDividers,
  nearestFreeSlot, partRows, phaseT, placeMatrices, straightTrayDoc, toDisplay, validateParameters, wallHeightAt, apply4, bMatrices, type BoxDoc,
} from "@/lib/box-studio";
import { a4Tiles, cutListCsv, maxDeviation, partSvg, readSvgPaths, sheetSvg } from "@/lib/box-studio-export";

const sample = JSON.parse(fs.readFileSync(path.join(process.cwd(), "docs/box-studio/Box-Studio.sample.json"), "utf8"));
const sampleDoc = (): BoxDoc => { const c = cleanDoc(sample); if (!c.ok) throw new Error(c.error); return c.doc; };
const withP = (patch: Partial<BoxDoc["parameters"]>, d = sampleDoc()) => ({ ...d, parameters: { ...d.parameters, ...patch } });
const part = (d: BoxDoc, code: string) => generateParts(d).parts.find((p) => p.code === code)!;

describe("เปิดตัวอย่าง", () => {
  const d = sampleDoc();
  const g = generateParts(d);
  it("ไม่มีข้อผิดพลาด และเส้นผ่านการตรวจ", () => {
    expect(hasErrors(validateParameters(d))).toBe(false);
    expect(checkGeometry(g.parts)).toEqual([]);
  });
  it("เส้นรอบนอกตรงพิกัดตัวอย่างทุกจุด", () => {
    expect(g.body.outline).toEqual(sample.expected.bodyOutline);
    expect([g.body.w, g.body.h]).toEqual(sample.expected.bodyBounds);
  });
  it("ปีก 4 · รอยพับฐาน 4 + โคนปีก 4", () => {
    expect(g.body.glue).toHaveLength(4);
    expect(g.body.creases).toHaveLength(8);
  });
  it("ราง 9 ร่องที่ 40…200 จากหน้า", () => {
    expect(g.slots!.centersFromFront).toEqual(sample.expected.slotCentersFromFront);
    expect(g.slots!.width).toBe(2.5);
    expect(g.slots!.depth).toBe(45);
  });
  it("ขนาดชิ้นและจำนวนตรงตาราง", () => {
    for (const [code, [w, h, q]] of Object.entries(sample.expected.parts as Record<string, number[]>)) {
      const p = part(d, code);
      expect([p.w, p.h, p.perSet], code).toEqual([w, h, q]);
    }
    expect(g.piecesPerSet).toBe(sample.expected.totalPieces);
    expect(g.divider!.approx).toBe(true);
  });
});

describe("เปลี่ยนขนาด", () => {
  it("W 130 → 160: กรอบ 400×420 · แผ่นกั้น 157 · รางยังยาว 180 · ไฟล์ส่งออกตาม", () => {
    const d = withP({ W: 160 });
    const g = generateParts(d);
    expect([g.body.w, g.body.h]).toEqual([400, 420]);
    expect(part(d, "divider").w).toBe(157);
    expect(part(d, "rail").w).toBe(180);
    const svg = readSvgPaths(partSvg(g.body));
    expect(svg.width).toBe(410);
    expect(maxDeviation(svg.groups.CUT[0], g.body.outline)).toBeLessThanOrEqual(0.1);
    const x1 = foldPoint(d, "base", [120 + 160, 120], 100)[0] - foldPoint(d, "base", [120, 120], 100)[0];
    expect(x1).toBeCloseTo(160, 6);
  });
  it("D 240 → 280: กรอบ 370×460 · ราง 220 · 11 ร่อง", () => {
    const d = withP({ D: 280 });
    const g = generateParts(d);
    expect([g.body.w, g.body.h]).toEqual([370, 460]);
    expect(g.slots!.railLength).toBe(220);
    expect(g.slots!.centersFromHead).toHaveLength(11);
  });
  it("ลด D จนร่องเดิมหาย → แจ้งแผ่นที่ต้องย้าย + เสนอร่องว่าง ไม่ย้ายเอง", () => {
    const d = withP({ D: 200 });   // ร่องถึง 160 จากหน้า
    const lost = lostDividers(d);
    expect(lost.map((x) => x.from)).toEqual([180, 200]);
    expect(lost.every((x) => x.suggest != null && x.suggest !== 120)).toBe(true);
    expect(new Set(lost.map((x) => x.suggest)).size).toBe(2);
    expect(d.options.dividerPositionsFromFront).toEqual([120, 180, 200]);
    expect(validateParameters(d).some((i) => i.field === "positions")).toBe(true);
  });
  it("ถาดผนังตรง (F = H) ใช้ได้", () => {
    const d = straightTrayDoc();
    expect(hasErrors(validateParameters(d))).toBe(false);
    expect(wallHeightAt(d.parameters, 0)).toBe(d.parameters.H);
  });
});

describe("หน่วย", () => {
  it("13 ซม. กลับเป็น 130 มม. · บันทึกแล้วเปิดใหม่ไม่เพี้ยน", () => {
    expect(fromDisplay(13, "cm")).toBe(130);
    expect(toDisplay(130, "cm")).toBe(13);
    const d = { ...sampleDoc(), displayUnit: "cm" as const };
    const again = cleanDoc(JSON.parse(JSON.stringify(d)));
    expect(again.ok && again.doc.parameters.W).toBe(130);
    expect(again.ok && again.doc.displayUnit).toBe("cm");
  });
});

describe("ทดลองพับ", () => {
  const d = sampleDoc();
  const g = generateParts(d);
  it("0% ราบ · ฐานอยู่กับที่ทุกระดับ", () => {
    for (const pct of [0, 50, 100]) expect(foldPoint(d, "base", [120, 120], pct)).toEqual([-65, 0, -120]);
    expect(foldPoint(d, "back", [120, 0], 0)[1]).toBe(0);
  });
  it("100%: ขอบหน้าต่ำกว่าหลัง · ผนังตั้งฉาก", () => {
    const back = foldPoint(d, "back", [185, 0], 100), front = foldPoint(d, "front", [185, 420], 100);
    expect(back[1]).toBeCloseTo(120, 6);
    expect(front[1]).toBeCloseTo(60, 6);
    expect(front[1]).toBeLessThan(back[1]);
    expect(foldPoint(d, "left", [0, 120], 100)[1]).toBeCloseTo(120, 6);
  });
  it("50%: ปีกพับเข้าแล้ว ผนังข้างยังไม่ตั้ง · ปีกยังติดขอบแม่", () => {
    const root = foldPoint(d, "flapBL", [120, 60], 50), parent = foldPoint(d, "back", [120, 60], 50);
    expect(Math.hypot(root[0] - parent[0] - d.parameters.t, root[1] - parent[1], root[2] - parent[2])).toBeLessThan(1e-6);
    expect(foldPoint(d, "left", [0, 120], 50)[1]).toBeCloseTo(0, 6);
  });
  it("ย้อนกลับได้: 100 → 0 เหมือนเริ่มใหม่ (ไม่สะสม)", () => {
    foldPoint(d, "flapFR", [275, 390], 100);
    expect(foldPoint(d, "flapFR", [275, 390], 0)).toEqual(foldPoint(d, "flapFR", [275, 390], 0));
    expect(foldPoint(d, "flapFR", [275, 390], 0)[1]).toBe(0);
  });
  it("รางอยู่ด้านใน · A และ C อยู่ด้านนอก", () => {
    const pl = placeMatrices(d, g, 100);
    const X0 = -65, X1 = 65;
    const rail = pl.filter((x) => x.code === "rail").map((x) => apply4(x.m, [90, 0, 25])[0]);
    expect(rail.every((x) => x > X0 && x < X1)).toBe(true);
    const a = pl.find((x) => x.code === "A")!;
    expect(apply4(a.m, [64, d.parameters.t, 119])[1]).toBeLessThan(0);
    const c = pl.filter((x) => x.code === "C").map((x) => apply4(x.m, [100, d.parameters.t, 50])[0]);
    expect(c[0]).toBeLessThan(X0);
    expect(c[1]).toBeGreaterThan(X1);
    const b = bMatrices(d, 100);
    expect(apply4(b.out, [60, 0, 0])[2]).toBeGreaterThan(120);   // ขานอก อยู่หน้าผนังหน้า
  });
  it("ปิดชิ้นเสริมและราง = ข้ามขั้น", () => {
    const o = { ...d.options, rails: false, reinforcements: [] };
    const ph = foldPhases(o);
    expect(ph.map((x) => x.key)).toEqual(["walls", "flaps", "sides"]);
    expect(ph[ph.length - 1].to).toBeCloseTo(100, 6);
    expect(phaseT(ph, "sides", 100)).toBe(1);
  });
});

describe("ขยับช่อง", () => {
  it("120 → 100: ย้ายได้ จำนวนชิ้นคงเดิม ร่องซ้ำถูกกัน", () => {
    const d = sampleDoc();
    const s = computeSlots(d.parameters).centersFromFront;
    const before = generateParts(d).piecesPerSet;
    const moved = { ...d, options: { ...d.options, dividerPositionsFromFront: [100, 180, 200] } };
    expect(hasErrors(validateParameters(moved))).toBe(false);
    expect(generateParts(moved).piecesPerSet).toBe(before);
    expect(part(moved, "divider").outline).toEqual(part(d, "divider").outline);
    expect(nearestFreeSlot(180, s, [100, 180, 200])).toBe(160);
    const dup = { ...d, options: { ...d.options, dividerPositionsFromFront: [180, 180, 200] } };
    expect(validateParameters(dup).some((i) => i.field === "positions" && i.level === "error")).toBe(true);
  });
});

describe("จำนวนผลิต", () => {
  it("13 ชิ้นต่อชุด · 10 ชุด = 130 · ต้นแบบอย่างละ 1", () => {
    const d = sampleDoc();
    const g = generateParts(d);
    const rows = partRows(g, 10);
    expect(rows.reduce((s, r) => s + r.total, 0)).toBe(130);
    expect(partRows(g, 10, "prototype").reduce((s, r) => s + r.total, 0)).toBe(6);
    const csv = cutListCsv(d, rows);
    expect(csv.startsWith("\uFEFFรหัสชิ้น,ชื่อ,วัสดุ")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(7);
  });
});

describe("ข้อมูลผิด", () => {
  const bad = (patch: Partial<BoxDoc["parameters"]>) => validateParameters(withP(patch)).filter((i) => i.level === "error");
  it("pitch = 0", () => { expect(bad({ pitch: 0 }).map((i) => i.field)).toContain("pitch"); expect(() => generateParts(withP({ pitch: 0 }))).not.toThrow(); });
  it("D ≤ L", () => expect(bad({ D: 100 }).map((i) => i.field)).toContain("L"));
  it("F > H", () => expect(bad({ F: 130 }).map((i) => i.field)).toContain("F"));
  it("ร่องแคบกว่าแผ่น", () => expect(bad({ slotExtra: -0.5 }).map((i) => i.field)).toContain("slotExtra"));
  it("ค่าว่าง / NaN / ติดลบ", () => {
    expect(bad({ W: NaN }).map((i) => i.field)).toContain("W");
    expect(bad({ H: -5 }).map((i) => i.field)).toContain("H");
    const c = cleanDoc({ ...sample, parameters: { ...sample.parameters, D: "" } });
    expect(c.ok && hasErrors(validateParameters(c.doc))).toBe(true);
  });
  it("ชิ้นเสริมเล็กเกิน → ชี้ชื่อชิ้น", () => expect(bad({ F: 8, r: 2 }).some((i) => i.part === "B")).toBe(true));
});

describe("ตรวจไฟล์", () => {
  it("อ่าน SVG กลับ เทียบสูตร ≤ 0.1 มม. ทุกชิ้น · width/height ตรง viewBox", () => {
    const d = sampleDoc();
    const g = generateParts(d);
    for (const p of g.parts) {
      const r = readSvgPaths(partSvg(p));
      expect(r.viewBox[2]).toBe(r.width);
      expect(r.viewBox[3]).toBe(r.height);
      expect(maxDeviation(r.groups.CUT[0], p.outline), p.code).toBeLessThanOrEqual(0.1);
      expect((r.groups.CREASE ?? []).length).toBe(p.creases.length);
    }
  });
  it("แบ่ง A4: ทุกส่วนของชิ้นอยู่ในหน้า ไม่ขาด", () => {
    const g = generateParts(sampleDoc());
    const t = a4Tiles([g.body]);
    expect(t[0].cols * t[0].rows).toBe(t.length);
    expect(t.length).toBe(6);
  });
  it("เขียนไฟล์ตัวอย่าง (BOX_SAMPLES=1)", () => {
    if (!process.env.BOX_SAMPLES) return;
    const d = sampleDoc();
    const g = generateParts(d);
    const dir = path.join(process.cwd(), "docs/box-studio/samples");
    fs.mkdirSync(dir, { recursive: true });
    for (const p of g.parts) fs.writeFileSync(path.join(dir, `ShelfBin-${p.code}.svg`), partSvg(p));
    fs.writeFileSync(path.join(dir, "ShelfBin-prototype-set.svg"), sheetSvg(g, "prototype", 1));
    fs.writeFileSync(path.join(dir, "ShelfBin-cut-list.csv"), cutListCsv(d, partRows(g, 1)));
    fs.writeFileSync(path.join(dir, "ShelfBin.box.json"), JSON.stringify(defaultDoc(), null, 2));
  });
});
