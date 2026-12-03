import { describe, expect, it } from "vitest";
import { calcFabricBuy, maxFit, maxQtyForFabric, nextRoundQty, splitByRatio, compareWidths, convertLength, roundBuy, unitFromUomName, type BuyInput } from "../fabric-buy";
import { groupLayoutSheets, groupLetter, layoutPieceCheck, sheetRanges } from "../fabric-calc";

// ชิ้น 50×50 ×2 ต่อใบ บนหน้าใช้ได้ 100 ซม. → แถวละ 2 ชิ้น = 1 ใบ/แถว ยาว 50 ซม.
const base: BuyInput = {
  pieces: [{ key: "a", label: "ตัวหน้า", width_cm: 50, length_cm: 50, per_unit: 2, no_rotate: true }],
  qty: 10, face_width_cm: 103, trim_cm: 3, allow_rotate: false, waste_pct: 0, unit: "m", round: "none",
};

describe("คิดผ้าก่อนซื้อ (fabric-buy)", () => {
  it("หักริมแล้ววางจริง: 10 ใบ = 10 แถว × 50 ซม. = 5 เมตร", () => {
    const r = calcFabricBuy(base);
    expect(r.ok).toBe(true);
    expect(r.usable_width_cm).toBe(100);
    expect(r.need).toBeCloseTo(5, 5);
    expect(r.per_unit_cm).toBeCloseTo(50, 5);
    expect(r.efficiency_pct).toBeCloseTo(100, 1);
  });

  it("ไม่หักริม → หน้า 103 ยังวางแถวละ 2 เท่าเดิม แต่ถ้าหักริมเกินจนเหลือ 99 → แถวละ 1 (ยาวขึ้น 2 เท่า)", () => {
    const r = calcFabricBuy({ ...base, trim_cm: 4 });
    expect(r.need).toBeCloseTo(10, 5);
  });

  it("เผื่อเสีย + หดตัว ทำให้ใช้มากขึ้น · ปัดขึ้นเป็นหน่วยเต็ม", () => {
    const r = calcFabricBuy({ ...base, waste_pct: 10, round: "unit" });
    expect(r.need).toBeCloseTo(5.5, 5);
    expect(r.need_rounded).toBe(6);
    const s = calcFabricBuy({ ...base, shrink_pct: 10, trim_cm: 0, face_width_cm: 120 });
    expect(s.need).toBeGreaterThan(5);   // ชิ้นขยายเป็น 55×55
  });

  it("ปัดเป็นม้วนเต็ม + หักสต็อก + งบ", () => {
    const r = calcFabricBuy({ ...base, qty: 100, round: "roll", roll_length: 30, price: 80, stock: 12 });
    // 100 ใบ = 50 เมตร → 2 ม้วน (60 ม.) · ต้องซื้อเพิ่ม 50−12 = 38 → ปัดม้วน = 60
    expect(r.need).toBeCloseTo(50, 5);
    expect(r.need_rounded).toBe(60);
    expect(r.rolls).toBe(2);
    expect(r.to_buy).toBe(60);
    expect(r.cost_total).toBeCloseTo(4000, 2);
    expect(r.cost_buy).toBe(4800);
    expect(r.cost_per_unit).toBeCloseTo(40, 2);
  });

  it("สต็อกพอ → ไม่ต้องซื้อ", () => {
    const r = calcFabricBuy({ ...base, stock: 99 });
    expect(r.to_buy).toBe(0);
  });

  it("ผ้าผืน → นับเป็นผืน", () => {
    const r = calcFabricBuy({ ...base, form: "sheet", sheet_length_cm: 100 });
    // ผืน 100×100 วางได้ 4 ชิ้น = 2 ใบ → 10 ใบ = 5 ผืน
    expect(r.unit_label).toBe("ผืน");
    expect(r.need).toBe(5);
  });

  it("ข้อมูลไม่ครบ → บอกเหตุผล ไม่พัง", () => {
    expect(calcFabricBuy({ ...base, qty: 0 }).ok).toBe(false);
    expect(calcFabricBuy({ ...base, face_width_cm: 0 }).error).toContain("หน้ากว้าง");
    expect(calcFabricBuy({ ...base, trim_cm: 200 }).ok).toBe(false);
    expect(calcFabricBuy({ ...base, pieces: [] }).ok).toBe(false);
    expect(calcFabricBuy({ ...base, form: "sheet", sheet_length_cm: 0 }).ok).toBe(false);
    expect(calcFabricBuy({ ...base, face_width_cm: 40, trim_cm: 0 }).ok).toBe(false);   // ชิ้นกว้างเกินผ้า
  });

  it("เทียบหน้ากว้าง: เลือกตัวถูกสุดเมื่อมีราคาครบ", () => {
    const rows = compareWidths(base, [{ face_width_cm: 103, price: 100 }, { face_width_cm: 80, price: 50 }]);
    // หน้า 103 → 5 ม. × 100 = 500 · หน้า 80 (ใช้ได้ 77 → แถวละ 1) → 10 ม. × 50 = 500 → เท่ากัน เลือกตัวแรก
    expect(rows.filter((r) => r.best)).toHaveLength(1);
    const rows2 = compareWidths(base, [{ face_width_cm: 103, price: 100 }, { face_width_cm: 80, price: 40 }]);
    expect(rows2.find((r) => r.best)?.face_width_cm).toBe(80);
    const noPrice = compareWidths(base, [{ face_width_cm: 103 }, { face_width_cm: 80 }]);
    expect(noPrice.find((r) => r.best)?.face_width_cm).toBe(103);
  });

  it("ตัวช่วยหน่วย/ปัด", () => {
    expect(roundBuy(5.01, "unit")).toBe(6);
    expect(roundBuy(5, "unit")).toBe(5);
    expect(roundBuy(5.004, "none")).toBe(5);
    expect(roundBuy(31, "roll", 30)).toBe(60);
    expect(roundBuy(0, "roll", 30)).toBe(0);
    expect(unitFromUomName("หลา")).toBe("yd");
    expect(unitFromUomName("เมตร")).toBe("m");
    expect(unitFromUomName("ม้วน")).toBe(null);
    expect(convertLength(1, "yd", "m")).toBeCloseTo(0.9144, 4);
    expect(convertLength(0.9144, "m", "yd")).toBeCloseTo(1, 4);
  });
});

describe("ใบสรุปพิมพ์ (fabric-buy-print)", () => {
  it("มีตัวเลขหลัก ชิ้นตัด ผัง และตารางเทียบ · กันอักขระพิเศษในชื่อ", async () => {
    const { renderFabricBuyHtml } = await import("../fabric-buy-print");
    const input = { ...base, price: 80, pieces: [{ ...base.pieces[0], label: "<หน้า>" }] };
    const res = calcFabricBuy(input);
    const cmp = compareWidths(input, [{ face_width_cm: 103, price: 80 }, { face_width_cm: 80, price: 40 }]);
    const html = renderFabricBuyHtml(input, res, cmp, { title: "t", date: "13 พ.ย.", fabric_name: "แคนวาส", source_label: "สูตร BOM-1" });
    expect(html).toContain("สรุปคิดผ้าก่อนซื้อ");
    expect(html).toContain("แคนวาส");
    expect(html).toContain("&lt;หน้า&gt;");
    expect(html).not.toContain("<หน้า>");
    expect(html).toContain("เทียบหน้ากว้าง");
    expect(html).toContain("<svg");
  });
});

describe("เฟส 2 — ลายซ้ำ · ทั้งตระกูล · ใบสั่งผลิตเก่า", () => {
  it("ชิ้นตรงลาย: ยาว 50 ลายซ้ำ 64 → ปัดเป็น 64 · ชิ้นไม่ติ๊กไม่เปลี่ยน", () => {
    const plain = calcFabricBuy({ ...base, repeat_cm: 64 });
    expect(plain.need).toBeCloseTo(5, 5);
    const m = calcFabricBuy({ ...base, repeat_cm: 64, pieces: [{ ...base.pieces[0], match: true }] });
    expect(m.need).toBeCloseTo(6.4, 5);   // 10 แถว × 64 ซม.
  });

  it("total แทน per_unit × qty", () => {
    const r = calcFabricBuy({ ...base, pieces: [{ ...base.pieces[0], per_unit: 0, total: 40 }] });
    expect(r.need).toBeCloseTo(10, 5);   // 40 ชิ้น = 20 แถว × 50
  });

  it("รวมผ้าข้ามสี: ซับในใช้ร่วม รวมยอด · ผ้าตัวนอกแยกตามสี · สีจำนวน 0 ข้าม", async () => {
    const { mergeFamilyFabrics } = await import("../fabric-buy");
    const line = (sku: string, w: number, l: number, n: number) => ({ component_sku: sku, component_name: sku, label: `${w}×${l}`, width_cm: w, length_cm: l, per_unit: n });
    const fs = mergeFamilyFabrics([
      { sku: "T-BK", color: "ดำ", qty: 300, lines: [line("CANVAS-BK", 40, 35, 2), line("LINING", 38, 33, 2)] },
      { sku: "T-CR", color: "ครีม", qty: 200, lines: [line("CANVAS-CR", 40, 35, 2), line("LINING", 38, 33, 2)] },
      { sku: "T-RD", color: "แดง", qty: 0, lines: [line("CANVAS-RD", 40, 35, 2)] },
    ]);
    expect(fs.map((f) => f.sku)).toEqual(["LINING", "CANVAS-BK", "CANVAS-CR"]);
    const lining = fs[0];
    expect(lining.qty).toBe(500);
    expect(lining.colors).toEqual(["ดำ", "ครีม"]);
    expect(lining.pieces).toHaveLength(1);
    expect(lining.pieces[0].total).toBe(1000);
    expect(lining.pieces[0].per_unit).toBe(2);
  });

  it("ชิ้นจากใบสั่งผลิตเก่า: หารจำนวนในใบ · ขนาดเดียวกันรวมกัน", async () => {
    const { piecesFromMoBlocks } = await import("../fabric-buy");
    const p = piecesFromMoBlocks([
      { label: "40×35", width_cm: 40, length_cm: 35, total_pieces: 100 },
      { label: "40×35", width_cm: 40, length_cm: 35, total_pieces: 100 },
      { label: "6×60", width_cm: 6, length_cm: 60, total_pieces: 200, no_rotate: true },
    ], 100);
    expect(p).toHaveLength(2);
    expect(p[0].per_unit).toBe(2);
    expect(p[1]).toMatchObject({ per_unit: 2, no_rotate: true });
    expect(piecesFromMoBlocks([{ label: "x", width_cm: 1, length_cm: 1, total_pieces: 5 }], 0)).toEqual([]);
  });
});

describe("สถานะวัดจริง", () => {
  it("ลายนิ้วมือ: ลำดับชิ้นไม่มีผล · ขนาดเปลี่ยน = ไม่ตรง", async () => {
    const { piecesFingerprint } = await import("../fabric-buy");
    const a = piecesFingerprint([{ width_cm: 40, length_cm: 35, per_unit: 2 }, { width_cm: 6, length_cm: 60, per_unit: 2, no_rotate: true }]);
    const b = piecesFingerprint([{ width_cm: 6, length_cm: 60, per_unit: 2, no_rotate: true }, { width_cm: 40, length_cm: 35, per_unit: 2 }]);
    expect(a).toBe(b);
    expect(piecesFingerprint([{ width_cm: 41, length_cm: 35, per_unit: 2 }])).not.toBe(piecesFingerprint([{ width_cm: 40, length_cm: 35, per_unit: 2 }]));
  });
  it("วัดแล้ว / ชิ้นเปลี่ยน / ยังไม่วัด", async () => {
    const { cutCheckState } = await import("../fabric-buy");
    const c = { id: "1", product_sku: "S", component_sku: "F", pieces_fp: "fp1", unit: "หลา", est_per_unit: 0.3, actual_per_unit: 0.31, actual_total: 31, actual_qty: 100, variance_pct: 3.3, mo_no: null, note: null, measured_by_name: "ก", measured_at: "2026-11-13T00:00:00Z" };
    expect(cutCheckState(c, "fp1").state).toBe("measured");
    expect(cutCheckState(c, "fp2").state).toBe("stale");
    expect(cutCheckState(null, "fp1").state).toBe("none");
    expect(cutCheckState(c, "fp1").detail).toContain("+3.3%");
  });
});

describe("ซื้อจากความยาววางรูปจริง", () => {
  it("เผื่อเสีย · ปัด · สต็อก · ราคา เหมือนกติกาเดิม", async () => {
    const { buyFromLength } = await import("../fabric-buy");
    const b = buyFromLength({ ...base, qty: 10, waste_pct: 10, unit: "m", round: "unit", price: 100, stock: 2 }, 500);
    expect(b.need).toBeCloseTo(5.5, 5);
    expect(b.need_rounded).toBe(6);
    expect(b.to_buy).toBe(4);
    expect(b.cost_buy).toBe(400);
    expect(b.per_unit_cm).toBeCloseTo(55, 5);
  });
});

describe("ใบพิมพ์แบบเลือกได้ (renderFabricPrintHtml · 2026-11-17)", () => {
  const big: BuyInput = { ...base, qty: 400, price: 140 };
  it("ใบส่งจัดซื้อ: ตารางต้องสั่ง + งบรวม + ช่องเซ็น · ผ้าที่สต็อกพอบอกว่าพอแล้ว", async () => {
    const { renderFabricPrintHtml, DEFAULT_FABRIC_PRINT } = await import("../fabric-buy-print");
    const a = calcFabricBuy(big), b = calcFabricBuy({ ...big, stock: 9999 });
    const html = renderFabricPrintHtml([
      { key: "A", input: big, res: a, fabric_name: "ผ้า A", colors: ["ดำ"] },
      { key: "B", input: big, res: b, fabric_name: "ผ้า B", colors: ["ครีม"] },
    ], { title: "t", date: "17 พ.ย.", heading: "[P-1] กระเป๋า" }, { ...DEFAULT_FABRIC_PRINT, summary: false });
    expect(html).toContain("ใบส่งจัดซื้อ");
    expect(html).toContain("ผ้า A");
    expect(html).toContain("พอแล้ว");
    expect(html).toContain("รวมงบซื้อเพิ่ม");
    expect(html).toContain("ผู้อนุมัติ");
    expect(html).not.toContain("สรุปคิดผ้าก่อนซื้อ");
  });
  it("ใบสรุป: ปิดส่วนได้ · ผังเป็นภาพย่อตามช่วงที่เลือก", async () => {
    const { renderFabricPrintHtml, DEFAULT_FABRIC_PRINT, layoutSegments } = await import("../fabric-buy-print");
    const r = calcFabricBuy(big);
    const segs = layoutSegments(r.layout, null);
    expect(segs.length).toBeGreaterThan(2);
    const one = renderFabricPrintHtml([{ key: "A", input: big, res: r, fabric_name: "ผ้า A" }], { title: "t", date: "d" },
      { ...DEFAULT_FABRIC_PRINT, po: false, sections: { ...DEFAULT_FABRIC_PRINT.sections, settings: false }, layoutPick: { A: [1] } });
    expect(one).toContain("สรุปคิดผ้าก่อนซื้อ");
    expect(one).not.toContain("ค่าที่ตั้ง");
    expect((one.match(/<figure class="th">/g) ?? []).length).toBe(1);
    expect(one).toContain(segs[1].label);
    const none = renderFabricPrintHtml([{ key: "A", input: big, res: r, fabric_name: "ผ้า A" }], { title: "t", date: "d" },
      { ...DEFAULT_FABRIC_PRINT, po: false, layoutPick: { A: [] } });
    expect(none).not.toContain("<figure");
  });
  it("ไม่เลือกใบใดเลย = ข้อความบอก · QR ใส่หัวใบได้", async () => {
    const { renderFabricPrintHtml, DEFAULT_FABRIC_PRINT } = await import("../fabric-buy-print");
    const r = calcFabricBuy(big);
    expect(renderFabricPrintHtml([{ key: "A", input: big, res: r, fabric_name: "x" }], { title: "t", date: "d" }, { ...DEFAULT_FABRIC_PRINT, po: false, summary: false })).toContain("ยังไม่ได้เลือกใบ");
    expect(renderFabricPrintHtml([{ key: "A", input: big, res: r, fabric_name: "x" }], { title: "t", date: "d", qr_html: '<img class="scan-qr" src="data:x">' }, DEFAULT_FABRIC_PRINT)).toContain("scan-qr");
  });
});

describe("ใบงาน Design Dashboard → คิดผ้า (fabric-buy-sheet · 2026-11-18)", () => {
  const L = (o: Record<string, unknown>) => ({ item_name: "ผ้าแคนวาส", width_cm: 40, length_cm: 35, pieces: 2, face_width_cm: 150, parent_code: null, variant: null, ...o });
  it("แยกผ้าตามแท็บ/สี · ข้ามบรรทัดไม่มีขนาด · วัสดุไม่มีรหัส = (ชื่อ)", async () => {
    const { sheetFabrics, sheetColorGroups, nameFromKey } = await import("../fabric-buy-sheet");
    const lines = [L({}), L({ width_cm: 6, length_cm: 60 }), L({ item_name: "ซับใน", face_width_cm: 110 }), L({ parent_code: "S" }), L({ width_cm: 0 }), L({ variant: "ดำ" })];
    const fs = sheetFabrics(lines);
    expect(fs.map((f) => `${f.tab}|${f.name}`)).toEqual(["ทั่วไป|ผ้าแคนวาส", "ทั่วไป|ซับใน", "S|ผ้าแคนวาส"]);
    expect(fs[0].pieces).toHaveLength(3);
    expect(fs[0].pieces[2].label).toBe("ดำ · 40×35");
    expect(fs[0].sku).toBe("(ผ้าแคนวาส)");
    expect(nameFromKey(fs[0].sku)).toBe("ผ้าแคนวาส");
    expect(fs[1].face).toBe(110);
    const gs = sheetColorGroups(lines);
    expect(gs.map((g) => g.code)).toEqual(["ทั่วไป", "S"]);
    expect(sheetFabrics([L({ item_name: "โฟม", face_width_cm: null }), L({})])[0].name).toBe("ผ้าแคนวาส");
    expect(gs[0].face["(ซับใน)"]).toBe(110);
  });
  it("ชื่อซ้ำ → v2, v3 · ไม่ซ้ำ = ชื่อเดิม", async () => {
    const { nextVersionName, baseCalcName, versionOf } = await import("../fabric-buy-sheet");
    expect(nextVersionName("TOTE-01", [])).toBe("TOTE-01");
    expect(nextVersionName("TOTE-01", ["TOTE-01"])).toBe("TOTE-01 v2");
    expect(nextVersionName("TOTE-01", ["TOTE-01", "TOTE-01 v2", "อื่น"])).toBe("TOTE-01 v3");
    expect(nextVersionName("TOTE-01 v2", ["TOTE-01", "TOTE-01 v2"])).toBe("TOTE-01 v3");
    expect(baseCalcName("DS-1 กระเป๋า v4")).toBe("DS-1 กระเป๋า");
    expect(versionOf("X")).toBe(1);
  });
});

describe("ตัดเป็นแผ่นก่อน (panel · 2026-12-01)", () => {
  const pc: BuyInput = { pieces: [{ key: "a", label: "ตัว", width_cm: 17.2, length_cm: 30.6, per_unit: 1 }], qty: 131, face_width_cm: 87, trim_cm: 3, allow_rotate: false, waste_pct: 0, unit: "yd", round: "none" };
  it("เลือกความยาวแผ่นที่ใช้ผ้ารวมน้อยสุด ไม่เกินที่ตั้ง · เสียขอบทำให้ยาวกว่าตัดต่อเนื่อง", () => {
    const cont = calcFabricBuy(pc);
    const r = calcFabricBuy({ ...pc, panel: { max_cm: 100, edge_cm: 1.5 } });
    expect(r.ok).toBe(true);
    expect(r.panel).toBeTruthy();
    expect(r.panel!.length_cm).toBeLessThanOrEqual(100);
    // แผ่นละ 4 ชิ้น/แถว × 3 แถว (30.6×3 = 91.8 + ขอบ 3 = 94.8 → 95 ซม.)
    expect(r.panel!.length_cm).toBe(95);
    expect(r.panel!.sheets).toBe(Math.ceil(131 / 12));
    expect(r.used_length_cm).toBe(r.panel!.sheets * 95);
    expect(r.need).toBeGreaterThan(cont.need);
    expect(r.panel!.options[0].total_cm).toBeLessThanOrEqual(r.panel!.options[1].total_cm);
  });
  it("เลือกยาวเองได้ · ชิ้นยาวเกินแผ่น = แจ้ง", () => {
    const r = calcFabricBuy({ ...pc, panel: { max_cm: 100, edge_cm: 1.5, length_cm: 65 } });
    expect(r.panel!.length_cm).toBe(65);
    expect(r.panel!.picked).toBe(true);
    const bad = calcFabricBuy({ ...pc, panel: { max_cm: 30, edge_cm: 1 } });
    expect(bad.ok).toBe(false);
  });
  it("ใบพิมพ์: แผ่นที่วางเหมือนกันรวมเป็นแบบเดียว + จำนวน", async () => {
    const { layoutSegments } = await import("../fabric-buy-print");
    const { layoutSheetLen } = await import("../fabric-buy");
    const r = calcFabricBuy({ ...pc, panel: { max_cm: 100, edge_cm: 1.5 } });
    const segs = layoutSegments(r.layout, layoutSheetLen(pc, r), { word: "แผ่น", edge: 1.5 });
    expect(segs.length).toBeLessThanOrEqual(2);
    expect(segs.reduce((n, s) => n + s.count, 0)).toBe(r.panel!.sheets);
    expect(segs[0].label).toContain("แผ่น");
  });
});

describe("คำนวณย้อนกลับ ผ้ามีเท่านี้ ทำได้กี่ใบ (2026-12-02)", () => {
  const base: BuyInput = { pieces: [{ key: "a", label: "ตัว", width_cm: 40, length_cm: 50, per_unit: 2 }], qty: 1, face_width_cm: 150, trim_cm: 3, waste_pct: 3, unit: "yd" };
  it("maxFit หาค่ามากสุดที่ยังพอ", () => {
    expect(maxFit((q) => q <= 437, 10)).toBe(437);
    expect(maxFit((q) => q <= 437, 5000)).toBe(437);
    expect(maxFit(() => false)).toBe(0);
  });
  it("จำนวนกลมถัดไป", () => {
    expect(nextRoundQty(5)).toBe(10);
    expect(nextRoundQty(45)).toBe(50);
    expect(nextRoundQty(432)).toBe(500);
    expect(nextRoundQty(500)).toBe(600);
  });
  it("ทำได้ q ใบ = ใช้ผ้าไม่เกินที่มี และ q+1 เกิน", () => {
    const r = maxQtyForFabric(base, 100);
    expect(r.ok).toBe(true);
    expect(r.qty).toBeGreaterThan(0);
    expect(calcFabricBuy({ ...base, qty: r.qty }).need).toBeLessThanOrEqual(100);
    expect(calcFabricBuy({ ...base, qty: r.qty + 1 }).need).toBeGreaterThan(100);
    expect(r.left).toBeCloseTo(100 - r.need, 1);
    expect(r.next_more!).toBeGreaterThan(0);
    expect(r.target).toBe(nextRoundQty(r.qty));
  });
  it("ผ้าไม่พอแม้ 1 ใบ → 0 ใบ + บอกต้องเพิ่มเท่าไหร่", () => {
    const r = maxQtyForFabric(base, 0.1);
    expect(r.qty).toBe(0);
    expect(r.next_more!).toBeGreaterThan(0);
  });
  it("ตัดเป็นแผ่นก็ใช้ได้", () => {
    const b = { ...base, panel: { max_cm: 100, edge_cm: 1.5 } };
    const r = maxQtyForFabric(b, 80);
    expect(r.qty).toBeGreaterThan(0);
    expect(calcFabricBuy({ ...b, qty: r.qty }).need).toBeLessThanOrEqual(80);
    expect(calcFabricBuy({ ...b, qty: r.qty + 1 }).need).toBeGreaterThan(80);
  });
  it("แบ่งตามสัดส่วน (เศษมากได้ก่อน)", () => {
    expect(splitByRatio({ a: 1, b: 1, c: 2 }, 10)).toEqual({ a: 3, b: 2, c: 5 });
    expect(splitByRatio({ a: 0, b: 3 }, 7)).toEqual({ a: 0, b: 7 });
  });
});

describe("ผังแบบแผ่น: รวมแบบ + ตรวจชิ้นครบ (2026-12-02)", () => {
  const P = [["ตัว", 55, 25.5], ["ปาก", 13.7, 53.5], ["ก้น", 35.6, 20.7], ["ตัว", 55, 25.5], ["สาย", 7, 100], ["สาย", 7, 100], ["สาย", 7, 100], ["สาย", 7, 100]] as const;
  const b: BuyInput = { pieces: P.map(([l, w, h], i) => ({ key: "k" + i, label: l, width_cm: w, length_cm: h, per_unit: 1 })), qty: 100, face_width_cm: 78, trim_cm: 3, gap_cm: 1, waste_pct: 3, unit: "yd", panel: { max_cm: 110, edge_cm: 1 } };
  it("105 แผ่น รวมเป็นไม่กี่แบบ และครอบคลุมทุกแผ่น · ชิ้นครบ", () => {
    const r = calcFabricBuy(b);
    const g = groupLayoutSheets(r.layout!.rows);
    expect(g.reduce((n, x) => n + x.sheets.length, 0)).toBe(r.layout!.sheetsDrawn);
    expect(g.length).toBeLessThan(r.layout!.sheetsDrawn!);
    const c = layoutPieceCheck(r.layout, null);
    expect(c.ok).toBe(true);
    expect(c.rows.find((x) => x.key === "k0")!.placed).toBe(100);
  });
  it("ขาดชิ้น → ไม่ครบ + นับที่ขาด", () => {
    const r = calcFabricBuy({ ...b, qty: 2 });
    const c = layoutPieceCheck(r.layout, [{ key: "k0", label: "ตัว", need: 5 }]);
    expect(c.ok).toBe(false);
    expect(c.missing).toBe(3);
  });
  it("ชื่อแบบ + ช่วงผืน", () => {
    expect(groupLetter(0)).toBe("A"); expect(groupLetter(25)).toBe("Z"); expect(groupLetter(26)).toBe("AA");
    expect(sheetRanges([0, 1, 2, 5, 7, 8])).toBe("1–3, 6, 8–9");
  });
});

describe("fix hints — คิดไม่ได้ต้องบอกวิธีแก้ (2026-12-03)", () => {
  const P = (o: Partial<import("../fabric-buy").BuyPiece> = {}) => ({ key: "a", label: "ตัว", width_cm: 70, length_cm: 100, per_unit: 1, ...o });
  it("ชิ้นยาวเกินแผ่น → ตั้งแผ่นยาวไม่เกิน = ชิ้น + ขอบ, ชี้ชิ้น, ไปช่อง", () => {
    const r = calcFabricBuy({ pieces: [P()], qty: 10, face_width_cm: 78, trim_cm: 3, panel: { max_cm: 100, edge_cm: 1.5 } });
    expect(r.ok).toBe(false);
    expect(r.fix?.title).toBe("ชิ้นยาวเกินแผ่น");
    expect(r.fix?.piece?.key).toBe("a");
    const set = r.fix!.actions.find((a) => a.kind === "set" && a.patch.panel_max != null);
    expect(set && set.kind === "set" && set.patch.panel_max).toBe(103);
    expect(r.fix!.actions.some((a) => a.kind === "goto" && a.target === "panel_max")).toBe(true);
    expect(r.fix!.actions.some((a) => a.kind === "set" && a.patch.panel_off)).toBe(true);
    const ok = calcFabricBuy({ pieces: [P()], qty: 10, face_width_cm: 78, trim_cm: 3, panel: { max_cm: 103, edge_cm: 1.5 } });
    expect(ok.ok).toBe(true);
  });
  it("ชิ้นกว้างเกินหน้าผ้า → ลดริม / หมุน / แก้ชิ้น", () => {
    const r = calcFabricBuy({ pieces: [P({ width_cm: 76, length_cm: 120 })], qty: 10, face_width_cm: 78, trim_cm: 3, allow_rotate: false });
    expect(r.fix?.title).toBe("ชิ้นกว้างเกินหน้าผ้า");
    const trim = r.fix!.actions.find((a) => a.kind === "set" && a.patch.trim_cm != null);
    expect(trim && trim.kind === "set" && trim.patch.trim_cm).toBe(2);
    expect(r.fix!.actions.some((a) => a.kind === "goto" && a.target === "piece" && a.piece_key === "a")).toBe(true);
    const r2 = calcFabricBuy({ pieces: [P({ width_cm: 90, length_cm: 60 })], qty: 10, face_width_cm: 78, trim_cm: 3, allow_rotate: false });
    expect(r2.fix!.actions.some((a) => a.kind === "set" && a.patch.allow_rotate)).toBe(true);
    expect(calcFabricBuy({ pieces: [P({ width_cm: 90, length_cm: 60 })], qty: 10, face_width_cm: 78, trim_cm: 3 }).ok).toBe(true);
  });
  it("ช่องว่าง → พาไปช่องนั้น", () => {
    expect(calcFabricBuy({ pieces: [P()], qty: 0, face_width_cm: 150 }).fix?.actions[0]).toMatchObject({ kind: "goto", target: "qty" });
    expect(calcFabricBuy({ pieces: [P()], qty: 5, face_width_cm: 0 }).fix?.actions[0]).toMatchObject({ kind: "goto", target: "face" });
    expect(calcFabricBuy({ pieces: [], qty: 5, face_width_cm: 150 }).fix?.actions[0]).toMatchObject({ kind: "goto", target: "pieces" });
  });
  it("ย้อนกลับ: ส่งวิธีแก้ต่อ", () => {
    const r = maxQtyForFabric({ pieces: [P()], qty: 1, face_width_cm: 78, trim_cm: 3, panel: { max_cm: 100, edge_cm: 1.5 } }, 50);
    expect(r.ok).toBe(false);
    expect(r.fix?.title).toBe("ชิ้นยาวเกินแผ่น");
    expect(maxQtyForFabric({ pieces: [P()], qty: 1, face_width_cm: 150 }, 0).fix?.actions[0]).toMatchObject({ target: "have" });
  });
});
