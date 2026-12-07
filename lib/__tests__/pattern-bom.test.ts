/**
 * เทสต์ แพตเทิร์น → ร่างสูตร BOM (lib/pattern-bom.ts)
 *   · ปริมาณในบรรทัด (สูตรเดิม fabricQty) รวมกันต้องเท่ากับ "ปริมาณเบิกจริง" จากการจัดวาง
 *   · ไม่บวกเผื่อเย็บซ้ำบนชิ้นที่ไฟล์บอกมาแล้ว
 *   · รวมกับสูตรเดิม (ต่อท้าย / แทนบรรทัดชิ้นตัด) ไม่ทำอะไหล่เดิมหาย
 */
import { describe, it, expect } from "vitest";
import { fabricQty } from "@/lib/bom-calc";
import { nestShapes } from "@/lib/pattern-nest";
import {
  buildPatternLines, cleanDraft, draftProblems, exportPatternFile, fromDxf, issueFromNest, mergeLines, nestItemsFor, pieceStats, rawToSaveLine, setAllow, toPatternPieces,
  type PBMat, type PBPiece,
} from "@/lib/pattern-bom";

const FABRIC: PBMat = { sku: "FAB-01", name: "ผ้าแคนวาส", uom: "หลา", group: "ผ้า", face_width_cm: 150, loss_percent: 5 };
const LINING: PBMat = { sku: "LIN-01", name: "ผ้าซับ", uom: "หลา", group: "ผ้า", face_width_cm: 110, loss_percent: 3 };
const RULES = [{ name: "ผ้า", calc_method: "area_face", divisor: 90 }];

const rect = (w: number, h: number) => ({ k: "rect" as const, x: 0, y: 0, w, h });
function piece(name: string, w: number, h: number, count: number, mat: PBMat | null, allow = 1): PBPiece {
  return { id: `p-${name}`, name, count, shape: rect(w, h), allow, allowSrc: allow > 0 ? "user" : "none", grain: null, rot: "free", mat };
}

describe("pieceStats", () => {
  it("เส้นตัด = เส้นเย็บ + เผื่อรอบตัว", () => {
    const s = pieceStats({ shape: rect(30, 20), allow: 1 });
    expect(s.sewW).toBe(30); expect(s.sewH).toBe(20);
    expect(s.cutW).toBe(32); expect(s.cutH).toBe(22);
    expect(s.cutArea).toBeCloseTo(32 * 22, 0);
    expect(s.perimeter).toBeCloseTo(100, 1);
  });
});

describe("setAllow — กันบวกเผื่อซ้ำ", () => {
  const fromFile: PBPiece = { ...piece("หน้า", 30, 20, 1, null, 1), allowSrc: "file" };
  it("ชิ้นที่ไฟล์บอกเผื่อแล้ว เปลี่ยนเองไม่ได้ถ้าไม่ยืนยัน", () => {
    expect(setAllow(fromFile, 2)).toBeNull();
    expect(setAllow(fromFile, 1)).not.toBeNull();
  });
  it("ยืนยันแล้วเปลี่ยนได้ และกลายเป็นค่าที่ผู้ใช้ใส่", () => {
    const p = setAllow(fromFile, 1.5, true)!;
    expect(p.allow).toBe(1.5); expect(p.allowSrc).toBe("user");
  });
  it("ชิ้นธรรมดาตั้ง 0 = ไม่มีเผื่อ · เกิน 5 ซม. ถูกตัด", () => {
    expect(setAllow(piece("ก", 10, 10, 1, null), 0)!.allowSrc).toBe("none");
    expect(setAllow(piece("ก", 10, 10, 1, null), 9)!.allow).toBe(5);
  });
  it("ชิ้นจาก DXF ที่มีทั้งเส้นตัดและเส้นเย็บ = เผื่อจากไฟล์", () => {
    const [p] = fromDxf([{ name: "ตัวหน้า", count: 2, shape: rect(30, 20), holes: [], allow: 1, cutOnly: false, grain: null, notches: [], material: "Canvas" } as never], "a.dxf");
    expect(p.allowSrc).toBe("file"); expect(p.count).toBe(2); expect(p.matHint).toBe("Canvas");
  });
});

describe("จัดวาง → ปริมาณเบิกจริง → บรรทัดสูตร", () => {
  const pieces = [piece("ตัวหน้า", 30, 20, 2, FABRIC), piece("ข้าง", 10, 20, 2, FABRIC), piece("ซับ", 30, 20, 2, LINING)];
  const fab = pieces.filter((p) => p.mat === FABRIC);
  const sets = 10;
  const nest = nestShapes(nestItemsFor(fab, sets), { width: 150, gap: 0.3 });
  const iss = issueFromNest(fab, FABRIC, 150, sets, nest, 3);

  it("จัดวางได้ครบ · พื้นที่ชิ้นงานแยกจากปริมาณเบิก", () => {
    expect(nest.failed).toEqual([]);
    expect(iss.pieceArea).toBeCloseTo((32 * 22 + 12 * 22) * 2, 0);
    expect(iss.issueArea).toBeGreaterThan(iss.pieceArea);
    expect(iss.efficiency).toBeGreaterThan(40); expect(iss.efficiency).toBeLessThanOrEqual(100);
    expect(iss.issueArea).toBeCloseTo((nest.length / sets) * 150 * 1.03, 0);
  });

  it("ปริมาณในบรรทัดรวมกัน = ปริมาณเบิกจริง (สูตรเดิมคำนวณซ้ำได้ค่าเดิม)", () => {
    const lines = buildPatternLines(fab, [iss], [], RULES);
    expect(lines).toHaveLength(2);
    const sum = lines.reduce((s, l) => s + l.qty, 0);
    const expected = iss.issueArea / 150 / 90;
    expect(Math.abs(sum - expected) / expected).toBeLessThan(0.005);
    for (const l of lines) {
      expect(l.source).toBe("pattern_import");
      expect(l.waste_percent).toBe(iss.lineWaste);
      // เปิดบรรทัดไปคำนวณใหม่ด้วยสูตรเดิม → ได้เท่าเดิม
      const again = fabricQty({ calc_method: "area_face", divisor: 90, waste_percent: Number(l.waste_percent), pieces: Number(l.pieces), cut_width: Number(l.cut_width), cut_length: Number(l.cut_length), face_width_cm: Number(l.face_width_cm), area_cm2: pieceStats(fab.find((p) => p.name === l.piece_name)!).cutArea });
      expect(again).toBeCloseTo(l.qty, 4);
    }
  });

  it("กลุ่มที่ไม่คิดจากพื้นที่ (ตามยาว/นับชิ้น) ใช้ %เผื่อเสียของวัสดุ ไม่ใช้ค่าจากการจัดวาง", () => {
    const strap: PBMat = { ...FABRIC, group: "สาย/เทป", loss_percent: 2 };
    const ps = fab.map((p) => ({ ...p, mat: strap }));
    const lines = buildPatternLines(ps, [{ ...iss, sku: strap.sku }], [], [{ name: "สาย/เทป", calc_method: "length", divisor: 90 }]);
    expect(lines.every((l) => l.waste_percent === 2)).toBe(true);
    expect(lines[0].qty).toBeCloseTo((22 * 1.02) / 90, 4);
  });

  it("แนบรูปทรงได้ (ข้อเสนอ 3) และปิดได้", () => {
    const withShape = buildPatternLines(fab, [iss], [], RULES);
    expect((withShape[0].shape as { basis: string }).basis).toBe("area");
    expect((withShape[0].shape as { name: string }).name).toBe("ตัวหน้า");
    const noShape = buildPatternLines(fab, [iss], [], RULES, { attachShape: false });
    expect(noShape[0].shape).toBeUndefined();
  });

  it("ชิ้นยังไม่เลือกวัสดุ/ยังไม่จัดวาง → ห้ามส่ง", () => {
    const probs = draftProblems([...pieces, piece("ไม่มีวัสดุ", 5, 5, 1, null)], [iss]);
    expect(probs.some((p) => p.includes("ยังไม่เลือกวัสดุ"))).toBe(true);
    expect(probs.some((p) => p.includes("LIN-01"))).toBe(true);
    expect(draftProblems(fab, [iss])).toEqual([]);
  });

  it("อะไหล่ = 1 บรรทัดต่อรายการ ต่อจากชิ้นผ้า", () => {
    const lines = buildPatternLines(fab, [iss], [{ key: "t1", sku: "ZIP-20", name: "ซิป 20 ซม.", qty: 1, uom: "เส้น" }, { key: "t2", sku: "X", name: "ศูนย์", qty: 0, uom: null }], RULES);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatchObject({ component_sku: "ZIP-20", qty: 1, sequence: 3, piece_name: null });
  });
});

describe("รวมกับสูตรเดิม", () => {
  const base = [
    rawToSaveLine({ component_sku: "FAB-01", component_name: "ผ้าแคนวาส", qty: "0.4", uom: "หลา", cut_width: 40, cut_length: 30, piece_name: "ตัวเก่า", shape: { v: 1 }, id: "x" }, 0),
    rawToSaveLine({ component_sku: "ZIP-20", component_name: "ซิป", qty: 1, uom: "เส้น" }, 1),
    rawToSaveLine({ component_sku: "LIN-01", component_name: "ซับ", qty: 0.2, uom: "หลา", cut_width: 30, cut_length: 20 }, 2),
  ];
  const add = [{ component_sku: "FAB-01", component_name: "ผ้าแคนวาส", qty: 0.3, uom: "หลา", cut_width: 32, cut_length: 22 }];
  it("rawToSaveLine เก็บรูปทรง/ชื่อชิ้น ตัด id ทิ้ง แปลงจำนวนเป็นตัวเลข", () => {
    expect(base[0].shape).toEqual({ v: 1 }); expect(base[0].piece_name).toBe("ตัวเก่า");
    expect(base[0].qty).toBe(0.4); expect("id" in base[0]).toBe(false);
  });
  it("ต่อท้าย = ของเดิมอยู่ครบ", () => {
    const m = mergeLines(base, add, "append");
    expect(m.lines).toHaveLength(4); expect(m.removed).toEqual([]);
    expect(m.lines.map((l) => l.sequence)).toEqual([1, 2, 3, 4]);
  });
  it("แทนบรรทัดชิ้นตัด = ลบเฉพาะชิ้นตัดของวัสดุเดียวกัน อะไหล่/วัสดุอื่นคงไว้", () => {
    const m = mergeLines(base, add, "replace_cut");
    expect(m.removed.map((l) => l.piece_name)).toEqual(["ตัวเก่า"]);
    expect(m.lines.map((l) => l.component_sku)).toEqual(["ZIP-20", "LIN-01", "FAB-01"]);
  });
});

describe("ส่งออกไฟล์ขนาดจริง", () => {
  const ps = [piece("ตัวหน้า", 30, 20, 2, FABRIC), piece("ข้าง", 10, 20, 2, FABRIC, 0)];
  it("ชิ้นเริ่มที่ 0,0 · กรอบ = เส้นตัด · มีเส้นเย็บเฉพาะชิ้นที่มีเผื่อ", () => {
    const [a, b] = toPatternPieces(ps);
    expect(a.w).toBe(32); expect(a.h).toBe(22);
    expect(Math.min(...a.outline!.map((q) => q[0]))).toBe(0);
    expect(a.sewOutline).not.toBeNull(); expect(b.sewOutline).toBeNull();
  });
  it("DXF หน่วย มม. · SVG มีขนาดจริง", () => {
    const dxf = exportPatternFile(ps, "dxf");
    expect(dxf).toContain("SECTION"); expect(dxf).toContain("$INSUNITS");
    const svg = exportPatternFile(ps, "svg"); expect(svg).toMatch(/<svg[^>]+cm/); expect(svg).toContain("<path"); expect(svg).not.toContain("<rect");
  });
});

describe("ร่างงานนำเข้า", () => {
  it("ค่าแปลก ๆ ถูกกรอง", () => {
    expect(cleanDraft(null)).toBeNull();
    expect(cleanDraft({ v: 2, pieces: [] })).toBeNull();
    const d = cleanDraft({ v: 1, title: "x", pieces: [{ id: "a", shape: rect(1, 1) }, { nope: 1 }], sets: 99999 })!;
    expect(d.pieces).toHaveLength(1); expect(d.sets).toBe(500); expect(d.trims).toEqual([]);
  });
});
