import { describe, expect, it } from "vitest";
import { OP, type BlockPiece } from "@/lib/block-print";
import { fillColorHex } from "@/lib/block-print";
import { buildPes, nearestPec, readPesSummary } from "@/lib/embroidery-pes";
import { buildExp, buildJef, readExpOrJef } from "@/lib/embroidery-formats";
import {
  buildDst, buildPlan, cleanSettings, defaultSettings, dstDecode, dstFileName, dstRecord, flattenOps, meanWidth,
  pickGroups, pieceAt, pieceWarning, readDst, scanSegments, warningGroups, FILL_PATTERNS, type FillPattern,
  alongAngle, isProSettings, planQuality, proSettings, PRO_GAP_MM, touchGroups, unionRings, hiddenPath, FULL_FILL_SPACING,
} from "@/lib/embroidery";
import { applySplit, cutBaseId, mergeCut, splitPiece } from "@/lib/embroidery-edit";

const rect = (id: string, x: number, y: number, w: number, h: number, color?: string): BlockPiece => ({
  id, name: id, fill: "nonzero", on: true, ow: w, oh: h, w, h, ax: x, ay: y,
  d: [OP.M, 0, 0, OP.L, w, 0, OP.L, w, h, OP.L, 0, h, OP.Z], ...(color ? { color } : {}),
});

describe("DST record", () => {
  it("เข้ารหัสแล้วถอดกลับได้ค่าเดิมทุกค่า -121..121", () => {
    for (let dx = -121; dx <= 121; dx += 7) for (let dy = -121; dy <= 121; dy += 11) {
      for (const kind of ["stitch", "jump"] as const) {
        const [a, b, c] = dstRecord(dx, dy, kind);
        expect(dstDecode(a, b, c)).toEqual({ dx, dy, kind });
      }
    }
  });
  it("ค่าที่รู้จากสเปก: +1,+1 stitch = 81 00 03 · end = 00 00 F3", () => {
    expect(dstRecord(1, 1, "stitch")).toEqual([0x81, 0x00, 0x03]);
    expect(dstRecord(0, 0, "end")).toEqual([0x00, 0x00, 0xf3]);
    expect(dstRecord(0, 0, "color")).toEqual([0x00, 0x00, 0xc3]);
  });
  it("เกิน 121 = error", () => { expect(() => dstRecord(122, 0, "stitch")).toThrow(); });
});

describe("เรขาคณิต", () => {
  it("flattenOps สี่เหลี่ยม = 1 วง 4 จุด", () => {
    expect(flattenOps([OP.M, 0, 0, OP.L, 10, 0, OP.L, 10, 5, OP.L, 0, 5, OP.Z])).toEqual([[[0, 0], [10, 0], [10, 5], [0, 5]]]);
  });
  it("meanWidth แท่ง 1×20 ≈ 1", () => {
    expect(meanWidth([[[0, 0], [20, 0], [20, 1], [0, 1]]])).toBeCloseTo(0.95, 1);
  });
  it("scanSegments มีรู (evenodd) → แถวกลางได้ 2 ช่วง", () => {
    const outer: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const hole: [number, number][] = [[3, 3], [7, 3], [7, 7], [3, 7]];
    const segs = scanSegments([outer, hole], "evenodd", 1);
    const mid = segs.filter((s) => Math.abs(s.y - 5) < 0.6);
    expect(mid.length).toBe(2);
    // nonzero: รูหมุนทางเดียวกัน = ไม่เป็นรู
    expect(scanSegments([outer, hole], "nonzero", 1).filter((s) => Math.abs(s.y - 5) < 0.6).length).toBe(1);
  });
  it("fillColorHex อ่านได้หลายแบบ", () => {
    expect(fillColorHex(["#FF0000"])).toBe("#ff0000");
    expect(fillColorHex([0, 0, 1])).toBe("#0000ff");
    expect(fillColorHex([0.5])).toBe("#808080");
    expect(fillColorHex([0, 1, 1, 0])).toBe("#ff0000");
  });
});

describe("แผนการปัก + ไฟล์ DST", () => {
  const pieces = [rect("a", 0, 0, 40, 20, "#185fa5"), rect("b", 5, 25, 30, 3, "#993c1d")];
  const st = defaultSettings(pieces, 40);
  const plan = buildPlan(pieces, st);

  it("2 สี = เปลี่ยนสี 1 ครั้ง · ขนาดตามที่ตั้ง", () => {
    expect(plan.colors.length).toBe(2);
    expect(plan.colorChanges).toBe(1);
    expect(plan.width).toBe(40);
    expect(plan.height).toBe(28);
    expect(plan.stitches).toBeGreaterThan(100);
  });
  it("อัตโนมัติ: แท่งกว้าง 3 มม. = ซิกแซก · สี่เหลี่ยมใหญ่ = ถมเต็ม", () => {
    expect(plan.pieces.find((p) => p.id === "a")?.type).toBe("fill");
    expect(plan.pieces.find((p) => p.id === "b")?.type).toBe("satin");
  });
  it("ฝีทุกฝีอยู่ในกรอบงาน (+ชดเชยผ้าหด) และไม่ยาวเกิน 12.1 มม.", () => {
    let prev = { x: 0, y: 0 };
    for (const c of plan.cmds) {
      if (c.t === "stitch") {
        expect(Math.abs(c.x)).toBeLessThanOrEqual(20 + 0.5);
        expect(Math.abs(c.y)).toBeLessThanOrEqual(14 + 0.5);
        expect(Math.hypot(c.x - prev.x, c.y - prev.y)).toBeLessThanOrEqual(12.11);
      }
      prev = c;
    }
  });
  it("เขียน DST แล้วอ่านกลับ: จำนวนฝี/สี/ตำแหน่งตรงกัน", () => {
    const bytes = buildDst(plan, "JEAN logo");
    expect(bytes.length % 3).toBe(512 % 3);
    const back = readDst(bytes);
    expect(back.label).toBe("JEAN logo");
    expect(back.colors).toBe(1);
    expect(back.stitches).toBe(plan.stitches);
    const head = new TextDecoder("latin1").decode(bytes.slice(0, 512));
    expect(head).toMatch(/ST:\s*\d+\r/);
    expect(head.indexOf("\x1a")).toBeGreaterThan(0);
    // ตำแหน่งฝีสุดท้ายก่อนจบ ตรงกับแผน (คลาด ≤ 0.1 มม. จากการปัด)
    const lastPlan = plan.cmds.filter((c) => c.t === "stitch").pop()!;
    const lastBack = back.cmds.filter((c) => c.t === "stitch").pop()!;
    expect(Math.abs(lastPlan.x - lastBack.x)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(lastPlan.y - lastBack.y)).toBeLessThanOrEqual(0.1);
  });
  it("ปิดสี = ไม่ปักสีนั้น", () => {
    const s2 = cleanSettings({ ...st, colors: { ...st.colors, "#993c1d": { ...st.colors["#993c1d"], on: false } } }, pieces);
    const p2 = buildPlan(pieces, s2);
    expect(p2.colors.length).toBe(1);
    expect(p2.colorChanges).toBe(0);
  });
  it("cleanSettings ตัดค่าเพี้ยน", () => {
    const s = cleanSettings({ width_mm: 99999, fill_spacing: -1, colors: { "#185fa5": { type: "zzz", angle: 270 } }, piece_types: { a: "run", nope: "fill" } }, pieces);
    expect(s.width_mm).toBe(400);
    expect(s.fill_spacing).toBe(0.2);
    expect(s.colors["#185fa5"].type).toBe("auto");
    expect(s.colors["#185fa5"].angle).toBe(90);
    expect(s.piece_types).toEqual({ a: "run" });
  });
});

describe("คำเตือน", () => {
  it("บาง/เล็ก", () => {
    expect(pieceWarning("fill", 0.5, { w: 10, h: 10 }).level).toBe("danger");
    expect(pieceWarning("satin", 1.2, { w: 10, h: 10 }).level).toBe("warn");
    expect(pieceWarning("run", 0.3, { w: 10, h: 10 }).level).toBe(null);
    expect(pieceWarning("fill", 3, { w: 1, h: 1 }).level).toBe("danger");
  });
  it("ชื่อไฟล์เป็นอังกฤษ", () => { expect(dstFileName("EMB-0001", "โลโก้ JEAN")).toBe("EMB-0001_JEAN.dst"); });
});


describe("รอบ 2: เลือกส่วน · ลดตัดด้าย · PES", () => {
  // ตัวหนังสือเล็ก 8 ตัวเรียงกัน (ห่าง 1 มม.) + โลโก้ใหญ่ 2 ชุด (หน้า/หลัง ห่างกัน 30 มม.)
  const letters = Array.from({ length: 8 }, (_, i) => rect(`t${i}`, i * 3, 0, 2, 4, "#000000"));
  const logoA = rect("A", 0, 20, 40, 15, "#000000");
  const logoB = rect("B", 70, 20, 40, 15, "#000000");

  it("pickGroups แยกโลโก้คนละกลุ่ม และติ๊กกลุ่มใหญ่ให้ก่อน", () => {
    const g = pickGroups([...letters, logoA, logoB], 3);
    const a = g.find((x) => x.ids.includes("A"))!, b = g.find((x) => x.ids.includes("B"))!;
    expect(a.key).not.toBe(b.key);
    expect(a.on).toBe(true);
    // B ขนาดเท่า A + จำนวนชิ้นเท่ากัน = ถือว่าซ้ำ ไม่ติ๊ก
    expect(b.on).toBe(false);
    expect(b.dupOf).toBeDefined();
    const t = g.find((x) => x.ids.includes("t0"))!;
    expect(t.ids.length).toBe(8);
  });
  it("ชิ้นที่ไม่ติ๊ก (on=false) ไม่ถูกปัก และขนาดงานคิดจากชิ้นที่ติ๊ก", () => {
    const ps = [{ ...logoA }, { ...logoB, on: false }];
    const plan = buildPlan(ps, defaultSettings(ps, 40));
    expect(plan.pieces.map((p) => p.id)).toEqual(["A"]);
    expect(plan.width).toBe(40);
    expect(plan.height).toBe(15);
  });
  it("เรียงใกล้สุดก่อน + ระยะตัดด้าย: ตัวหนังสือห่าง 1 มม. ไม่ตัดด้ายระหว่างตัว", () => {
    const st = { ...defaultSettings(letters, 23), underlay: false };
    const plan = buildPlan(letters, st);
    expect(plan.trims).toBeLessThanOrEqual(1);
    const far = buildPlan(letters, { ...st, trim_at: 2 });
    expect(far.trims).toBeLessThanOrEqual(plan.trims + 8);
  });
  it("ฝีรองพื้นเพิ่มฝีเข็ม แต่ไม่ล้นกรอบ", () => {
    const ps = [logoA];
    const off = buildPlan(ps, { ...defaultSettings(ps, 40), underlay: false });
    const on = buildPlan(ps, { ...defaultSettings(ps, 40), underlay: true });
    expect(on.stitches).toBeGreaterThan(off.stitches);
    for (const c of on.cmds) if (c.t === "stitch") { expect(Math.abs(c.x)).toBeLessThanOrEqual(20.5); expect(Math.abs(c.y)).toBeLessThanOrEqual(8); }
  });
  it("pieceAt คลิกโดนชิ้นที่ถูก", () => {
    const ps = [logoA, logoB];
    const plan = buildPlan(ps, defaultSettings(ps, 110));
    const a = plan.pieces.find((p) => p.id === "A")!, b = plan.pieces.find((p) => p.id === "B")!;
    expect(pieceAt(plan, a.box.x + a.box.w / 2, a.box.y + a.box.h / 2)?.id).toBe("A");
    expect(pieceAt(plan, b.box.x + 1, b.box.y + 1)?.id).toBe("B");
    expect(pieceAt(plan, 0, 0)).toBe(null);
  });
  it("warningGroups รวมตัวหนังสือบางที่อยู่ติดกันเป็น 1 แถว + บอกขนาดที่ควรขยาย", () => {
    const thin = Array.from({ length: 6 }, (_, i) => rect(`s${i}`, i * 2, 0, 1, 6, "#000000"));
    const st = defaultSettings(thin, 11);
    const plan = buildPlan(thin, st);
    const g = warningGroups(plan, st.width_mm);
    expect(g.length).toBe(1);
    expect(g[0].ids.length).toBe(6);
    expect(g[0].fixWidthMm).toBeGreaterThan(11);
  });
  it("PES: หัวไฟล์ + PEC อ่านกลับได้ จำนวนสี/เปลี่ยนสี/ฝีตรง", () => {
    const ps = [rect("a", 0, 0, 40, 20, "#185fa5"), rect("b", 5, 25, 30, 3, "#993c1d")];
    const plan = buildPlan(ps, defaultSettings(ps, 40));
    const bytes = buildPes(plan, "EMB-0001 JEAN");
    expect(new TextDecoder("latin1").decode(bytes.slice(0, 8))).toBe("#PES0001");
    const sum = readPesSummary(bytes);
    expect(sum.label).toBe("EMB-0001");
    expect(sum.colors).toBe(2);
    expect(sum.changes).toBe(1);
    expect(sum.end).toBe(true);
    expect(sum.stitches).toBeGreaterThanOrEqual(plan.stitches);
    // ไอคอน: 1 รวม + 1 ต่อสี = 3 × 228 ไบต์ ต่อท้าย
    expect(bytes.length - sum.pecAt).toBeGreaterThan(512 + 3 * 228);
  });
  it("nearestPec: ดำ = 20 Black · แดง = 5 Red", () => {
    expect(nearestPec("#000000")).toBe(20);
    expect(nearestPec("#ed171f")).toBe(5);
  });
});

describe("รอบ 3: ซิกแซกเลี้ยวตามเส้น · ขอบรอบพื้นถม · ไฟล์จากร้าน · ตรวจลาย", async () => {
  const { turningSatin, satinBorder, sizeAdvice, insideShape } = await import("@/lib/embroidery-satin");
  const { readPes } = await import("@/lib/embroidery-pes");
  const { b64ToBytes, bytesToB64, planFromCmds, readShopFile, shopKind } = await import("@/lib/embroidery-shop");
  type P = [number, number];
  /** วงแหวน (วงนอกทวนเข็ม วงในตามเข็ม = รู) */
  const ring = (r0: number, r1: number, n = 72): P[][] => {
    const c = (r: number, dir: 1 | -1) => Array.from({ length: n }, (_, i) => { const t = (dir * i * 2 * Math.PI) / n; return [r * Math.cos(t), r * Math.sin(t)] as P; });
    return [c(r1, 1), c(r0, -1)];
  };

  it("แท่งตรง 2×20 มม.: ฝีสลับฝั่งบน/ล่าง พาดเต็มความกว้าง ไม่ล้นขอบเกินชดเชย", () => {
    const bar: P[][] = [[[0, 0], [20, 0], [20, 2], [0, 2]]];
    const t = turningSatin(bar, "nonzero", { spacing: 0.4, comp: 0.2, underlay: true, meanWidth: meanWidth(bar) })!;
    expect(t).not.toBeNull();
    const pts = t.top.flat();
    expect(pts.length).toBeGreaterThan(60);
    for (const [x, y] of pts) { expect(y).toBeGreaterThanOrEqual(-0.25); expect(y).toBeLessThanOrEqual(2.25); expect(x).toBeGreaterThanOrEqual(-0.5); expect(x).toBeLessThanOrEqual(20.5); }
    // ฝีส่วนใหญ่ข้ามความกว้างเกือบเต็ม (≥ 1.8 มม.)
    const legs = pts.slice(1).map((p, i) => Math.abs(p[1] - pts[i][1]));
    expect(legs.filter((d) => d >= 1.8).length / legs.length).toBeGreaterThan(0.8);
    expect(t.under.length).toBeGreaterThan(0);
  });

  it("วงแหวน (ตัว o): ฝีเลี้ยวตามวง — ทุกฝีตั้งฉากกับวง (ปลายฝีอยู่ใกล้ขอบใน/นอก)", () => {
    const rs = ring(4, 6);
    const t = turningSatin(rs, "nonzero", { spacing: 0.4, comp: 0, underlay: false, meanWidth: meanWidth(rs) })!;
    expect(t).not.toBeNull();
    const radii = t.top.flat().map(([x, y]) => Math.hypot(x, y));
    const nearEdge = radii.filter((r) => Math.abs(r - 4) < 0.35 || Math.abs(r - 6) < 0.35).length;
    expect(nearEdge / radii.length).toBeGreaterThan(0.85);
  });

  it("ชิ้นทรงก้อน (วงกลมทึบ) → ใช้ซิกแซกทิศเดียวแทน (คืน null)", () => {
    const disk = ring(0.001, 3).slice(0, 1);
    expect(turningSatin(disk, "nonzero", { spacing: 0.4, comp: 0, underlay: false, meanWidth: meanWidth(disk) })).toBeNull();
  });

  it("buildPlan: ปิด satin_follow = แบบเดิม · เปิด = ฝีเลี้ยวตามเส้น (ได้ฝีต่างกัน)", () => {
    const L: BlockPiece = { ...rect("L", 0, 0, 20, 20), d: [OP.M, 0, 0, OP.L, 3, 0, OP.L, 3, 17, OP.L, 20, 17, OP.L, 20, 20, OP.L, 0, 20, OP.Z] };
    const on = buildPlan([L], { ...defaultSettings([L], 20) });
    const off = buildPlan([L], { ...defaultSettings([L], 20), satin_follow: false });
    expect(on.pieces[0].type).toBe("satin");
    expect(JSON.stringify(on.cmds)).not.toBe(JSON.stringify(off.cmds));
  });

  it("ขอบซิกแซกรอบพื้นถม: อยู่ในแถบกว้าง bw คร่อมขอบสี่เหลี่ยม", () => {
    const sq: P[][] = [[[0, 0], [20, 0], [20, 20], [0, 20]]];
    expect(insideShape(sq, "nonzero", 10, 10)).toBe(true);
    const e = satinBorder(sq, "nonzero", { width: 1.5, spacing: 0.4, comp: 0.2 });
    expect(e.length).toBe(1);
    for (const [x, y] of e[0]) {
      const dEdge = Math.min(x, y, 20 - x, 20 - y);
      expect(dEdge).toBeGreaterThanOrEqual(-0.3);
      expect(dEdge).toBeLessThanOrEqual(1.6);
    }
    const plan = buildPlan([rect("big", 0, 0, 20, 20)], defaultSettings([rect("big", 0, 0, 20, 20)], 20));
    const noBorder = buildPlan([rect("big", 0, 0, 20, 20)], { ...defaultSettings([rect("big", 0, 0, 20, 20)], 20), border_mm: 0 });
    expect(plan.stitches).toBeGreaterThan(noBorder.stitches);
  });

  it("ถมเต็มชิ้นแคบ (แคบกว่า 3 เท่าของขอบ) ยังเก็บขอบ = เดินเส้นรอบขอบ (บั๊กลาย good goods: 56/61 ชิ้นไม่มีขอบ)", () => {
    const thin = rect("t", 0, 0, 2, 30);
    const base = { ...defaultSettings([thin], 2), piece_types: { t: "fill" as const } };
    const withEdge = buildPlan([thin], base);
    const noEdge = buildPlan([thin], { ...base, border_mm: 0 });
    expect(withEdge.stitches).toBeGreaterThan(noEdge.stitches);
    // ฝีขอบอยู่บนเส้นขอบจริง: มีฝีที่แตะมุมทั้ง 4 ของชิ้น
    const pts = withEdge.cmds.filter((c) => c.t === "stitch");
    const near = (x: number, y: number) => pts.some((c) => Math.hypot(c.x - x, c.y - y) < 0.3);
    const hw = withEdge.width / 2, hh = withEdge.height / 2;
    expect(near(-hw, -hh) && near(hw, -hh) && near(hw, hh) && near(-hw, hh)).toBe(true);
  });

  it("cleanSettings: ค่าใหม่มีค่าเริ่มต้น + ตัดค่าเพี้ยน", () => {
    const p = [rect("a", 0, 0, 10, 10)];
    const s = cleanSettings({}, p);
    expect(s.satin_follow).toBe(true);
    expect(s.border_mm).toBe(1.2);
    expect(cleanSettings({ border_mm: 99, satin_follow: false }, p)).toMatchObject({ border_mm: 4, satin_follow: false });
  });

  it("ตรวจลาย: เส้นบาง 0.5 มม. ในงานกว้าง 40 มม. → ต้องปักกว้าง ≥ 120 มม.", () => {
    expect(sizeAdvice([0.5, 2, 2, 2, 2, 2, 2, 2, 2, 2], 40)).toEqual({ thinFile: 0.5, minWidthMm: 120 });
    expect(sizeAdvice([], 40)).toBeNull();
  });

  it("ไฟล์จากร้าน .PES: เขียนแล้วอ่านฝีเข็มกลับ ตำแหน่ง/สีตรง", () => {
    const pieces = [rect("a", 0, 0, 10, 4, "#000000"), rect("b", 0, 6, 10, 4, "#ff0000")];
    const plan = buildPlan(pieces, defaultSettings(pieces, 30));
    const bytes = buildPes(plan, "T");
    expect(shopKind(bytes)).toBe("pes");
    const r = readPes(bytes);
    const st = r.cmds.filter((c) => c.t === "stitch").length;
    expect(st).toBeGreaterThanOrEqual(plan.stitches);
    expect(r.colors.length).toBe(2);
    const p2 = planFromCmds(r.cmds, r.colors);
    expect(Math.abs(p2.width - plan.width)).toBeLessThan(1);
    expect(Math.abs(p2.height - plan.height)).toBeLessThan(1);
    expect(p2.colorChanges).toBe(1);
  });

  it("ไฟล์จากร้าน .DST: base64 ไปกลับ + อ่านเป็นแผน", () => {
    const pieces = [rect("a", 0, 0, 10, 4)];
    const plan = buildPlan(pieces, defaultSettings(pieces, 30));
    const bytes = buildDst(plan, "T");
    const back = b64ToBytes(bytesToB64(bytes));
    expect(back).toEqual(bytes);
    const r = readShopFile(back, ["#123456"]);
    expect(r.kind).toBe("dst");
    expect(r.plan.stitches).toBe(readDst(bytes).stitches);
    expect(r.plan.colors[0].color).toBe("#123456");
    expect(() => readShopFile(new Uint8Array(10))).toThrow();
  });
});

describe("รอบ 4: จุดต่อ · ลำดับปัก · ตั้งค่ารายชิ้น · เส้นทิศ", async () => {
  const { turningSatin, dirAt } = await import("@/lib/embroidery-satin");
  const { pieceAngle } = await import("@/lib/embroidery");
  type P = [number, number];
  it("ตัว T: ขาตั้งตัดปลายตรงที่ขอบคานบน (ฝีของขาไม่ขึ้นไปทับคานเกิน ~0.5 มม.)", () => {
    // คานบน y 0..3 กว้าง 20 · ขา x 8.5..11.5 ลงไปถึง y 20
    const T: P[][] = [[[0, 0], [20, 0], [20, 3], [11.5, 3], [11.5, 20], [8.5, 20], [8.5, 3], [0, 3]]];
    const t = turningSatin(T, "nonzero", { spacing: 0.4, comp: 0, underlay: false, meanWidth: meanWidth(T) })!;
    expect(t).not.toBeNull();
    // บล็อกที่เป็นขา = ฝีส่วนใหญ่อยู่ช่วง x 8..12 และ y > 3
    const stem = t.top.find((b) => b.filter(([x, y]) => x > 8 && x < 12 && y > 4).length > b.length * 0.7);
    expect(stem).toBeTruthy();
    expect(Math.min(...stem!.map((p) => p[1]))).toBeGreaterThan(2.4);
  });
  it("dirAt: เส้นเดียว = ทิศของเส้นนั้น · 2 เส้นตั้งฉาก จุดใกล้เส้นไหนได้ทิศเส้นนั้น", () => {
    const d = dirAt([[0, 0, 10, 0]], [5, 5])!;
    expect(Math.abs(d[1])).toBeLessThan(1e-6);
    const near = dirAt([[0, 0, 10, 0], [20, 0, 20, 10]], [19, 5])!;
    expect(Math.abs(near[0])).toBeLessThan(0.3);
  });
  it("มุมถมเต็ม: ตั้งรายชิ้น > เส้นทิศ > ตามรูปทรง > มุมสี", () => {
    const bar: P[][] = [[[0, 0], [40, 0], [40, 5], [0, 5]]];
    const st = defaultSettings([rect("a", 0, 0, 40, 5)], 40);
    expect(pieceAngle(bar, "fill", st, 45, { angle: 10 }, [])).toBe(10);
    expect(pieceAngle(bar, "fill", st, 45, {}, [[0, 0, 0, 5]])).toBeCloseTo(90, 0);
    expect(pieceAngle(bar, "fill", st, 45, {}, [])).toBe(45);   // แนวยาว 0° + 45
    expect(pieceAngle(bar, "fill", { ...st, fill_auto_angle: false }, 30, {}, [])).toBe(30);
  });
  it("ลำดับปักตั้งเอง: ปักตามลำดับ เปลี่ยนสีทุกครั้งที่สีต่างจากชิ้นก่อน", () => {
    const ps = [rect("a", 0, 0, 10, 10, "#000000"), rect("b", 20, 0, 10, 10, "#ff0000"), rect("c", 40, 0, 10, 10, "#000000")];
    const auto = buildPlan(ps, defaultSettings(ps, 50));
    expect(auto.colorChanges).toBe(1);   // ดำ (a,c) → แดง (b)
    const seq = buildPlan(ps, { ...defaultSettings(ps, 50), sequence: ["a", "b", "c"] });
    expect(seq.colorChanges).toBe(2);
    expect(seq.pieces.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
  it("cleanSettings: ตั้งค่ารายชิ้น/ลำดับ ตัดชิ้นที่ไม่มีและค่าเพี้ยน", () => {
    const ps = [rect("a", 0, 0, 10, 10)];
    const s = cleanSettings({ sequence: ["a", "zz", "a"], piece_opts: { a: { angle: 200, spacing: 9, lines: [[0, 0, 5, 5], [1, 1, 1, 1], "x"] }, zz: { angle: 1 } } }, ps);
    expect(s.sequence).toEqual(["a"]);
    expect(s.piece_opts).toEqual({ a: { angle: 20, spacing: 2, lines: [[0, 0, 5, 5]] } });
  });
  it("ความแน่นรายชิ้น: ห่างขึ้น = ฝีน้อยลง", () => {
    const ps = [rect("a", 0, 0, 20, 20)];
    const base = buildPlan(ps, defaultSettings(ps, 20));
    const loose = buildPlan(ps, { ...defaultSettings(ps, 20), piece_opts: { a: { spacing: 1 } } });
    expect(loose.stitches).toBeLessThan(base.stitches);
  });
});

describe("รอบ 4: ตัวช่วยหน้าจอแก้ลาย", async () => {
  const { planFrame, pieceHandles, moveHandle, textPiece, reorderSequence } = await import("@/lib/embroidery-edit");
  it("planFrame: แปลงพิกัดไฟล์ → งาน → ไฟล์ ได้ค่าเดิม · ตรงกับกรอบของ buildPlan", () => {
    const ps = [rect("a", 10, 20, 40, 10), rect("b", 10, 40, 40, 10)];
    const st = defaultSettings(ps, 80);
    const f = planFrame(ps, st);
    const [px, py] = f.toPlan(30, 35);
    expect(px).toBeCloseTo(0, 6); expect(py).toBeCloseTo(0, 6);   // กึ่งกลางงาน
    const [fx, fy] = f.toFile(...f.toPlan(12.5, 47));
    expect(fx).toBeCloseTo(12.5, 6); expect(fy).toBeCloseTo(47, 6);
    expect(f.scale).toBeCloseTo(2, 6);
  });
  it("แก้จุด: ลากมุมขวาล่างของสี่เหลี่ยมออก 5 มม. → ขนาดชิ้นโตตาม (กรอบคิดใหม่)", () => {
    const p = rect("a", 10, 10, 20, 10);
    const hs = pieceHandles(p);
    expect(hs.length).toBe(4);
    const br = hs.find((h) => h.x === 30 && h.y === 20)!;
    const q = moveHandle(p, br, 5, 5);
    expect(q.ow).toBeCloseTo(25, 6); expect(q.oh).toBeCloseTo(15, 6);
    expect(q.ax).toBe(10); expect(q.ay).toBe(10);
    // ลากมุมซ้ายบนเข้าไปข้างใน → ax/ay เลื่อนตาม
    const q2 = moveHandle(p, hs[0], 2, 3);
    expect(q2.ax).toBeCloseTo(10, 6); expect(q2.ow).toBeCloseTo(20, 6);
  });
  it("ตัวหนังสือ: ย่อขยายเส้นให้สูงตามที่ตั้ง วางตำแหน่งที่ขอ", () => {
    const t = { d: [OP.M, 0, 0, OP.L, 20, 0, OP.L, 20, 10, OP.L, 0, 10, OP.Z], w: 20, h: 10 };
    const p = textPiece(t, { id: "t", name: "AB", color: "#ff0000", heightFile: 5, at: [3, 4] });
    expect(p.oh).toBe(5); expect(p.ow).toBe(10); expect(p.ax).toBe(3); expect(p.color).toBe("#ff0000");
  });
  it("ลากเปลี่ยนลำดับปัก: ว่าง = เริ่มจากลำดับปัจจุบัน", () => {
    expect(reorderSequence([], ["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorderSequence(["b", "a"], ["a", "b", "c"], 0, 2)).toEqual(["a", "c", "b"]);
  });
});

describe("รอบ 5: ถมเต็มเลี้ยวตามเส้นทิศ", async () => {
  const { turningFill, insideShape } = await import("@/lib/embroidery-satin");
  type P = [number, number];
  it("แถบรูปตัว L + เส้นทิศ 2 เส้น: แถวแนวนอนในขาล่าง แนวตั้งในขาซ้าย · ฝีอยู่ในชิ้น · คลุมพื้นที่เกือบหมด", () => {
    const L: P[][] = [[[0, 0], [6, 0], [6, 24], [30, 24], [30, 30], [0, 30]]];
    const rows = turningFill(L, "nonzero", [[3, 2, 3, 20], [10, 27, 28, 27]], { spacing: 0.45, len: 3.5, comp: 0 })!;
    expect(rows).not.toBeNull();
    const dirNear = (x: number, y: number) => {
      let best: { d: number; ang: number } = { d: 9, ang: 0 };
      for (const r of rows) for (let i = 1; i < r.length; i++) {
        const a = r[i - 1], b = r[i], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(mx - x, my - y);
        if (d < best.d) best = { d, ang: Math.abs((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) % 180 };
      }
      return best.ang;
    };
    const v = dirNear(3, 8), h = dirNear(22, 27);
    expect(Math.min(v, 180 - v) > 60).toBe(true);   // ขาซ้าย ≈ แนวตั้ง
    expect(Math.min(h, 180 - h) < 30).toBe(true);   // ขาล่าง ≈ แนวนอน
    for (const r of rows) for (const [x, y] of r) expect(insideShape(L, "nonzero", Math.min(29.99, Math.max(0.01, x)), Math.min(29.99, Math.max(0.01, y))) || x < 0.3 || y > 29.7 || x > 29.7).toBe(true);
    let ins = 0, far = 0;
    for (let y = 0.25; y < 30; y += 0.5) for (let x = 0.25; x < 30; x += 0.5) {
      if (!insideShape(L, "nonzero", x, y)) continue; ins++;
      let best = 9;
      for (const r of rows) for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)); best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); }
      if (best > 0.5) far++;
    }
    expect(far / ins).toBeLessThan(0.03);
  });
  it("เส้นทิศเส้นเดียว = ไม่ใช้ (ใช้มุมเดียวแบบเดิม)", () => {
    expect(turningFill([[[0, 0], [10, 0], [10, 10], [0, 10]]], "nonzero", [[0, 0, 10, 0]], { spacing: 0.45, len: 3.5, comp: 0 })).toBeNull();
  });
});

describe("ตั้งชนิดฝี/เก็บขอบรายชิ้น", () => {
  const thin = rect("t", 0, 0, 3, 30);
  const base = (po: Record<string, unknown> = {}, type = "fill") => cleanSettings({ ...defaultSettings([thin], 3), width_mm: 3, piece_types: { t: type }, piece_opts: Object.keys(po).length ? { t: po } : {} }, [thin]);
  it("เดินเส้น 3 ทบ ≈ 3 เท่าของเดินเส้น", () => {
    const r1 = buildPlan([thin], base({}, "run")).pieces[0].stitches;
    const r3 = buildPlan([thin], base({}, "run3")).pieces[0].stitches;
    expect(r3).toBeGreaterThan(r1 * 2.5);
  });
  it("edge none = ไม่มีขอบ · run = มีขอบ · satin = ขอบซิกแซก (ฝีมากกว่าเดินเส้น)", () => {
    const none = buildPlan([thin], base({ edge: "none" })).stitches;
    const run = buildPlan([thin], base({ edge: "run" })).stitches;
    const sat = buildPlan([thin], base({ edge: "satin", edge_mm: 0.8 })).stitches;
    expect(run).toBeGreaterThan(none);
    expect(sat).toBeGreaterThan(run);
  });
  it("ทั้งงานปิดขอบ (border 0) แต่ตั้งรายชิ้น = ยังเก็บขอบ", () => {
    const off = cleanSettings({ ...base(), border_mm: 0 }, [thin]);
    const on = cleanSettings({ ...base({ edge: "run" }), border_mm: 0 }, [thin]);
    expect(buildPlan([thin], on).stitches).toBeGreaterThan(buildPlan([thin], off).stitches);
  });
  it("ซิกแซก + ตั้งเก็บขอบ = เดินเส้นรอบเพิ่ม", () => {
    expect(buildPlan([thin], base({ edge: "run" }, "satin")).stitches).toBeGreaterThan(buildPlan([thin], base({}, "satin")).stitches);
  });
  it("cleanSettings: edge ค่าเพี้ยนทิ้ง · edge_mm อยู่ในช่วง", () => {
    const s = cleanSettings({ piece_opts: { t: { edge: "zzz", edge_mm: 99 } } }, [thin]);
    expect(s.piece_opts.t).toEqual({ edge_mm: 4 });
    expect(cleanSettings({ piece_types: { t: "run3" } }, [thin]).piece_types).toEqual({ t: "run3" });
  });
});

describe("ชุด A: ตัดส่วนซ้อน · ฝีรองพื้นหลายชั้น · แตกซิกแซก · ชนิดผ้า", () => {
  // พื้นสี่เหลี่ยมใหญ่ (สีแรก ปักก่อน) + สี่เหลี่ยมเล็กสีอื่นทับกลาง (ปักทีหลัง)
  const big = rect("big", 0, 0, 40, 40, "#11395d");
  const top = rect("top", 10, 10, 20, 20, "#e07a2e");
  const both = [big, top];
  const st = (o: Record<string, unknown> = {}) => cleanSettings({ ...defaultSettings(both, 40), width_mm: 40, colors: { "#11395d": { type: "fill" }, "#e07a2e": { type: "fill" } }, color_order: ["#11395d", "#e07a2e"], ...o }, both);
  it("ตัดส่วนซ้อน: พื้นล่างฝีน้อยลง และไม่มีฝีพื้นลึกเข้าไปใต้ชิ้นบน", () => {
    const on = buildPlan(both, st()), off = buildPlan(both, st({ cut_overlap: false }));
    const bigOn = on.pieces.find((p) => p.id === "big")!, bigOff = off.pieces.find((p) => p.id === "big")!;
    expect(bigOn.stitches).toBeLessThan(bigOff.stitches - 100);
    // ชิ้นบนอยู่กลาง (พิกัดแผน -10..10) → ฝีของพื้นล่างต้องไม่อยู่ลึกกว่า 1 มม. ในกรอบนั้น
    const deep = on.cmds.slice(bigOn.cmdFrom, bigOn.cmdTo).filter((c) => c.t === "stitch" && Math.abs(c.x) < 9 && Math.abs(c.y) < 9);
    expect(deep.length).toBe(0);
  });
  it("ตั้งรายชิ้น keep_under = ไม่ตัด", () => {
    const keep = buildPlan(both, st({ piece_opts: { big: { keep_under: true } } })).pieces.find((p) => p.id === "big")!;
    const off = buildPlan(both, st({ cut_overlap: false })).pieces.find((p) => p.id === "big")!;
    expect(keep.stitches).toBe(off.stitches);
  });
  it("ฝีรองพื้นหลายชั้น: 3 ชั้นมากกว่า 1 ชั้น · cleanSettings ทิ้งค่าเพี้ยนและเรียงลำดับ", () => {
    const one = buildPlan([big], cleanSettings({ ...defaultSettings([big], 40), ul_layers: ["edge"] }, [big])).stitches;
    const three = buildPlan([big], cleanSettings({ ...defaultSettings([big], 40), ul_layers: ["fill", "zigzag", "edge"] }, [big])).stitches;
    expect(three).toBeGreaterThan(one);
    expect(cleanSettings({ ul_layers: ["fill", "xx", "edge", "edge"] }, [big]).ul_layers).toEqual(["edge", "fill"]);
  });
  it("แตกซิกแซก: ตั้ง 4 มม. → ฝีบนของซิกแซกกว้าง 9 มม. ไม่ยาวเกิน ~4 มม.", () => {
    const bar = rect("bar", 0, 0, 9, 60);
    const s = cleanSettings({ ...defaultSettings([bar], 9), width_mm: 9, piece_types: { bar: "satin" }, satin_split: 4, underlay: false, border_mm: 0 }, [bar]);
    const p = buildPlan([bar], s);
    const cs = p.cmds.slice(p.pieces[0].cmdFrom, p.pieces[0].cmdTo);
    let maxLeg = 0;
    for (let i = 1; i < cs.length; i++) if (cs[i].t === "stitch" && cs[i - 1].t === "stitch") maxLeg = Math.max(maxLeg, Math.hypot(cs[i].x - cs[i - 1].x, cs[i].y - cs[i - 1].y));
    expect(maxLeg).toBeLessThan(4.6);
  });
  it("cleanSettings: ชนิดผ้า/แตกซิกแซกอยู่ในช่วง · ค่าเริ่มต้นตัดส่วนซ้อน = เปิด", () => {
    const s = cleanSettings({ fabric_kind: "towel", satin_split: 99 }, [big]);
    expect(s.fabric_kind).toBe("towel");
    expect(s.satin_split).toBe(12);
    expect(s.cut_overlap).toBe(true);
    expect(cleanSettings({ fabric_kind: "zzz" }, [big]).fabric_kind).toBe("");
  });
});

describe("ชุด B: ไฟล์ยี่ห้ออื่น .JEF/.EXP", () => {
  const ps = [rect("a", 0, 0, 40, 20, "#185fa5"), rect("b", 5, 25, 30, 3, "#993c1d")];
  const plan = buildPlan(ps, defaultSettings(ps, 40));
  const endX = Math.round(plan.cmds[plan.cmds.length - 1].x * 10), endY = Math.round(plan.cmds[plan.cmds.length - 1].y * 10);
  it("EXP: อ่านกลับได้ ฝี/เปลี่ยนสี/ตัดด้ายครบ ตำแหน่งสุดท้ายตรง", () => {
    const r = readExpOrJef(buildExp(plan), "exp");
    expect(r.changes).toBe(plan.colorChanges);
    expect(r.trims).toBe(plan.cmds.filter((c) => c.t === "trim").length);
    expect(r.stitches).toBeGreaterThanOrEqual(plan.stitches);
    expect([r.x, r.y]).toEqual([endX, endY]);
  });
  it("JEF: หัวไฟล์ (offset/สี/จำนวนจุด) + จบด้วย 0x80 0x10", () => {
    const b = buildJef(plan, new Date(2026, 11, 4, 9, 5, 0));
    const u32 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
    expect(u32(0)).toBe(0x74 + 2 * 8);
    expect(new TextDecoder("latin1").decode(b.slice(8, 22))).toBe("20261204090500");
    expect(u32(24)).toBe(2);
    const r = readExpOrJef(b, "jef");
    expect(r.end).toBe(true);
    expect(r.changes).toBe(plan.colorChanges);
    expect([r.x, r.y]).toEqual([endX, endY]);
    expect([b[b.length - 2], b[b.length - 1]]).toEqual([0x80, 0x10]);
  });
});

describe("ชุด B: ลายถมเต็ม", () => {
  const big = [rect("a", 0, 0, 40, 30, "#185fa5")];
  const base = defaultSettings(big, 40);
  const run = (p: FillPattern) => buildPlan(big, { ...base, fill_pattern: p, piece_types: { a: "fill" } });
  it("ทุกลายปักได้ ฝียาวไม่เกิน 1.3 เท่าความยาวฝีถม (+ชดเชย) และลายต่างจากแบบเรียบ", () => {
    const std = run("standard");
    for (const p of FILL_PATTERNS.map((f) => f.key)) {
      const plan = run(p);
      expect(plan.stitches).toBeGreaterThan(100);
      let max = 0;
      for (let i = 1; i < plan.cmds.length; i++) if (plan.cmds[i].t === "stitch" && plan.cmds[i - 1].t === "stitch") max = Math.max(max, Math.hypot(plan.cmds[i].x - plan.cmds[i - 1].x, plan.cmds[i].y - plan.cmds[i - 1].y));
      expect(max).toBeLessThan(base.fill_len * 1.3 + 1);
      if (p !== "standard") expect(JSON.stringify(plan.cmds)).not.toBe(JSON.stringify(std.cmds));
    }
  });
  it("ตั้งรายชิ้นทับทั้งงาน + cleanSettings เก็บค่า", () => {
    const s = cleanSettings({ fill_pattern: "wave", piece_opts: { a: { pattern: "diamond" } } }, big);
    expect(s.fill_pattern).toBe("wave");
    expect(s.piece_opts.a.pattern).toBe("diamond");
    expect(cleanSettings({ fill_pattern: "zzz" }, big).fill_pattern).toBe("standard");
    const a = buildPlan(big, { ...base, fill_pattern: "wave", piece_opts: { a: { pattern: "diamond" } }, piece_types: { a: "fill" } }).stitches;
    const b = run("diamond").stitches;
    expect(a).toBe(b);
  });
});

describe("ชุด B: ผ้าติด (appliqué)", () => {
  const ps = [rect("a", 0, 0, 40, 30, "#185fa5"), rect("b", 50, 0, 6, 6, "#993c1d")];
  const base = defaultSettings(ps, 56);
  const plan = buildPlan(ps, { ...base, piece_types: { a: "applique" } });
  it("เดินเส้นวางผ้า → หยุด (เปลี่ยนสีด้ายเดิม) → ปักยึด + ซิกแซก · ช่วงสีครบตามจำนวนหยุด", () => {
    expect(plan.colors.length).toBe(plan.colorChanges + 1);
    expect(plan.colors.map((c) => c.applique ?? "")).toEqual(["place", "cover", ""]);
    expect(plan.colors[0].color).toBe(plan.colors[1].color);
    expect(plan.colors[0].stitches).toBeGreaterThan(20);      // เส้นวางผ้ารอบชิ้น
    expect(plan.colors[1].stitches).toBeGreaterThan(plan.colors[0].stitches);   // ยึด + ซิกแซก
    // ก่อนหยุดต้องตัดด้าย
    const ci = plan.cmds.findIndex((c) => c.t === "color");
    expect(plan.cmds.slice(0, ci).some((c) => c.t === "trim")).toBe(true);
    // ซิกแซกปิดขอบล้ำออกนอกชิ้น (ปิดขอบผ้าที่ตัด)
    const a = plan.pieces.find((p) => p.id === "a")!;
    const xs = plan.cmds.slice(a.cmdFrom, a.cmdTo).filter((c) => c.t === "stitch").map((c) => c.x);
    expect(Math.min(...xs)).toBeLessThan(a.box.x - 0.3);
  });
  it("ชิ้นเล็กกว่า 8 มม. = เตือน", () => {
    const p2 = buildPlan(ps, { ...base, piece_types: { b: "applique" } });
    expect(p2.pieces.find((p) => p.id === "b")!.warn).toMatch(/ผ้าติด/);
  });
});

describe("ชุด P: ปักแบบช่าง", () => {
  it("ทิศถมตามรูป: กว้าง = แนวนอน · ตั้ง/จตุรัส = แนวตั้ง", () => {
    const r = (w: number, h: number): [number, number][][] => [[[0, 0], [w, 0], [w, h], [0, h]]];
    expect(alongAngle(r(40, 10))).toBe(0);
    expect(alongAngle(r(10, 40))).toBe(90);
    expect(alongAngle(r(20, 20))).toBe(90);
  });
  it("proSettings: ล้างค่าตั้งรายชิ้น (เก็บเส้นทิศ) · ไม่เดินขอบ · ถมตามรูป · กันช่องไฟ", () => {
    const ps = [rect("a", 0, 0, 40, 20, "#185fa5")];
    const st0 = defaultSettings(ps, 40);
    const st = proSettings({ ...st0, border_mm: 0.4, piece_types: { a: "fill" }, piece_opts: { a: { angle: 30, lines: [[0, 0, 1, 1]] } as never } });
    expect(isProSettings(st0)).toBe(false);
    expect(isProSettings(st)).toBe(true);
    expect(st.piece_types.a).toBeUndefined();
    expect((st.piece_opts.a as { angle?: number; lines?: unknown }).angle).toBeUndefined();
    expect((st.piece_opts.a as { lines?: unknown }).lines).toBeTruthy();
    expect(st.gap_mm).toBe(PRO_GAP_MM);
    expect(st.fill_spacing).toBeLessThanOrEqual(0.4);
    expect(cleanSettings(st, ps).fill_dir).toBe("along");
  });
  it("แบบช่าง: ไม่มีฝียาวเกิน 7 มม. ในชิ้นอัตโนมัติ", () => {
    const ps = [rect("a", 0, 0, 40, 20, "#185fa5"), rect("b", 0, 25, 30, 3, "#185fa5"), rect("c", 0, 32, 9, 9, "#185fa5")];
    const plan = buildPlan(ps, proSettings(defaultSettings(ps, 40)));
    expect(plan.stitches).toBeGreaterThan(100);
    expect(planQuality(plan).long).toBe(0);
  });
  it("กันช่องไฟ: ชิ้นสีเดียวกันห่าง 0.2 มม. → ปลายฝีถอยออกจากกัน", () => {
    const ps = [rect("a", 0, 0, 20, 10, "#000000"), rect("b", 20.2, 0, 20, 10, "#000000")];
    const base = { ...defaultSettings(ps, 40.2), border_mm: 0, piece_types: { a: "fill", b: "fill" } } as ReturnType<typeof defaultSettings>;
    // ปลายฝีที่ชิดรอยต่อ (ภาพจัดกลาง 0,0 = รอยต่อ) ต้องลดลงมาก
    const nearSeam = (gap: number) => buildPlan(ps, { ...base, fill_dir: "along", gap_mm: gap }).cmds.filter((c) => c.t === "stitch" && Math.abs(c.x) < 0.25).length;
    expect(nearSeam(0)).toBeGreaterThan(20);
    expect(nearSeam(0.6)).toBeLessThan(nearSeam(0) / 2);
  });
  it("มีดตัดชิ้น → 2 ชิ้น · รวมกลับได้ชิ้นเดิม ฝีเท่าเดิม", () => {
    const p = rect("a", 0, 0, 40, 20, "#185fa5");
    const st = defaultSettings([p], 40);
    const halves = splitPiece(p, [20, -5, 20, 25], new Set(["a"]));
    expect(halves).not.toBeNull();
    const [h1, h2] = halves!;
    expect(cutBaseId(h1.id)).toBe("a");
    expect(cutBaseId(h2.id)).toBe("a");
    const cut = applySplit([p], st, "a", halves!);
    expect(cut.pieces).toHaveLength(2);
    expect(splitPiece(p, [-5, 0, -5, 10], new Set())).toBeNull();
    const back = mergeCut(cut.pieces, cut.settings, h1.id);
    expect(back?.pieces).toHaveLength(1);
    expect(back?.id).toBe("a");
    const s0 = buildPlan([p], st).stitches, s1 = buildPlan(back!.pieces, back!.settings).stitches;
    expect(Math.abs(s1 - s0) / s0).toBeLessThan(0.03);
  });
});

describe("ไฟล์ร้าน: นับตัดด้าย", () => {
  it(".DST ไม่มีคำสั่งตัด → กระโดดติดกัน ≥3 ครั้ง = ตัด 1 ครั้ง · กระโดดเดี่ยวไม่นับ", async () => {
    const { planFromCmds } = await import("@/lib/embroidery-shop");
    const S = (x: number) => ({ t: "stitch" as const, x, y: 0 }), J = (x: number) => ({ t: "jump" as const, x, y: 0 });
    const p = planFromCmds([S(0), S(1), J(2), S(3), J(5), J(8), J(11), S(12), S(13), J(14), J(15), J(16), J(17), S(18), { t: "end", x: 18, y: 0 }], []);
    expect(p.trims).toBe(2);
    expect(p.jumps).toBe(8);
  });
});

describe("ชุด Q: ปักแน่น + รวมชิ้นที่ติดกัน", () => {
  it("unionRings: สี่เหลี่ยม 2 ชิ้นชนกันพอดี → วงเดียว พื้นที่เท่าผลรวม", () => {
    const a: [number, number][] = [[0, 0], [10, 0], [10, 5], [0, 5]], b: [number, number][] = [[10, 0], [20, 0], [20, 5], [10, 5]];
    const u = unionRings([{ rings: [a], fill: "nonzero" }, { rings: [[...b].reverse()], fill: "evenodd" }]);
    expect(u.length).toBe(1);
    let s = 0; for (let i = 0; i < u[0].length; i++) { const p = u[0][i], q = u[0][(i + 1) % u[0].length]; s += p[0] * q[1] - q[0] * p[1]; }
    expect(Math.abs(s / 2)).toBeCloseTo(100, 3);
  });
  it("touchGroups: ติดกัน + สีเดียวกัน = กลุ่ม · ห่าง 0.3 มม. / ต่างสี = ไม่รวม", () => {
    const sq = (x: number): [number, number][][] => [[[x, 0], [x + 5, 0], [x + 5, 5], [x, 5]]];
    const it = (x: number, color = "#000") => ({ rings: sq(x), color, b: { x, y: 0, w: 5, h: 5 } });
    expect(touchGroups([it(0), it(5), it(10.3), it(15.3, "#f00"), null])).toEqual([[0, 1]]);
  });
  it("buildPlan merge_touch: 2 ท่อนติดกัน → ปักผืนเดียว แถวไม่ขาดที่รอยต่อ · ตั้งค่ารายชิ้น = แยก", () => {
    const ps = [rect("a", 0, 0, 20, 10, "#000000"), rect("b", 20, 0, 20, 10, "#000000")];
    const base = { ...defaultSettings(ps, 40), border_mm: 0, underlay: false, piece_types: {} } as ReturnType<typeof defaultSettings>;
    const off = buildPlan(ps, base), on = buildPlan(ps, { ...base, merge_touch: true });
    const lead = on.pieces.find((p) => p.mergedCount === 2);
    expect(lead).toBeTruthy();
    expect(on.pieces.find((p) => p.mergedInto === lead!.id)?.stitches).toBe(0);
    expect(on.trims).toBeLessThanOrEqual(off.trims);
    const sep = buildPlan(ps, { ...base, merge_touch: true, piece_opts: { b: { angle: 30 } } });
    expect(sep.pieces.some((p) => p.mergedCount)).toBe(false);
  });
  it("แบบช่าง: เปิดรวมชิ้น + ฝีรองพื้นถม = เดินขอบ+ถมรอง (ฝีเพิ่มจากไม่มีรองพื้น)", () => {
    const ps = [rect("a", 0, 0, 30, 20, "#185fa5")];
    const st = proSettings(defaultSettings(ps, 30));
    expect(st.merge_touch).toBe(true);
    expect(cleanSettings(st, ps).merge_touch).toBe(true);
    expect(buildPlan(ps, st).stitches).toBeGreaterThan(buildPlan(ps, { ...st, underlay: false }).stitches);
  });
});

describe("ชุด S — ถมแน่นแบบร้าน + เดินด้ายซ่อน", () => {
  const sq = (x: number, y: number, w: number): [number, number][][] => [[[x, y], [x + w, y], [x + w, y + w], [x, y + w]]];
  const box = (x: number, y: number, w: number) => ({ x, y, w, h: w });
  it("หาทางอ้อมใต้ชิ้นที่ยังไม่ปักได้ · ข้ามผ้าเปล่ากว้างไม่ได้", () => {
    const B = { rings: sq(12, 0, 10), fill: "nonzero" as const, b: box(12, 0, 10) };
    const M = { rings: sq(9, 3, 4), fill: "nonzero" as const, b: box(9, 3, 4) };
    const A = { rings: sq(0, 0, 10), fill: "nonzero" as const };
    expect(hiddenPath([5, 5], [18, 5], [B, M], 30, [A])).not.toBeNull();
    expect(hiddenPath([10, 5], [18, 5], [B], 30, [A])).toBeNull();   // ช่อง 2 มม. บนผ้าเปล่า
  });
  it("ข้ามช่องไฟแคบ (≤ 1.2 มม.) ได้ แทนการตัดด้าย", () => {
    const B = { rings: sq(10.8, 0, 10), fill: "nonzero" as const, b: box(10.8, 0, 10) };
    const A = { rings: sq(0, 0, 10), fill: "nonzero" as const };
    expect(hiddenPath([8, 5], [16, 5], [B], 30, [A])).not.toBeNull();
  });
  it("full_fill: ถมถี่ขึ้น (ด้ายยาวขึ้น) · ปิดได้ · แบบช่างเปิดให้", () => {
    const pieces = [rect("a", 0, 0, 40, 20, "#185fa5")];
    const base = { ...defaultSettings(pieces, 40) };
    const a = planQuality(buildPlan(pieces, base)).threadM;
    const b = planQuality(buildPlan(pieces, { ...base, full_fill: true })).threadM;
    expect(b).toBeGreaterThan(a * 1.3);
    expect(cleanSettings({ ...base, full_fill: true }, pieces).full_fill).toBe(true);
    expect(cleanSettings({}, pieces).full_fill).toBe(false);
    expect(proSettings(base).full_fill).toBe(true);
    expect(FULL_FILL_SPACING).toBeLessThan(0.4);
  });
  it("full_fill: ชิ้นถมใกล้กันใช้ทิศเดียวกับชิ้นใหญ่สุด", () => {
    const pieces = [rect("big", 0, 0, 30, 30, "#000000"), rect("strip", 0, 31, 30, 6, "#000000")];
    const st = { ...proSettings(defaultSettings(pieces, 37)), full_fill: true, merge_touch: false };
    const off = { ...st, full_fill: false };
    const dir = (plan: ReturnType<typeof buildPlan>, id: string) => {
      const p = plan.pieces.find((q) => q.id === id)!;
      const cs = plan.cmds.slice(p.cmdFrom, p.cmdTo).filter((c) => c.t === "stitch");
      let h = 0, v = 0; for (let i = 1; i < cs.length; i++) { const dx = Math.abs(cs[i].x - cs[i - 1].x), dy = Math.abs(cs[i].y - cs[i - 1].y); if (Math.hypot(dx, dy) > 1.5) { if (dx > dy) h++; else v++; } }
      return v > h ? "v" : "h";
    };
    expect(dir(buildPlan(pieces, off), "strip")).toBe("h");
    expect(dir(buildPlan(pieces, st), "strip")).toBe(dir(buildPlan(pieces, st), "big"));
  });
});

describe("ชุด S — เทียบไฟล์ร้าน", () => {
  it("ความแน่น: ถมแน่นแบบร้าน > ปกติ · compareNotes เสนอปุ่มแก้", async () => {
    const { fillDensity, compareNotes } = await import("@/lib/embroidery-shop");
    const pieces = [rect("a", 0, 0, 40, 20, "#185fa5")];
    const base = defaultSettings(pieces, 40);
    const loose = buildPlan(pieces, base), dense = buildPlan(pieces, { ...base, full_fill: true });
    expect(fillDensity(dense)).toBeGreaterThan(fillDensity(loose) * 1.3);
    const notes = compareNotes(dense, loose, { fullFill: false });
    expect(notes.find((n) => n.key === "dense")?.fix).toBe("full_fill");
    expect(compareNotes(dense, dense, { fullFill: true })).toEqual([]);
  });
});
