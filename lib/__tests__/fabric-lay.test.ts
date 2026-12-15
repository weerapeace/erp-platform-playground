import { describe, expect, it } from "vitest";
import {
  aiPrompt, applyM, cleanFill, cleanGroups, pieceCodes, withAutoNames, fillOf, hardwareOf, plainLetterMap, bagLetters, bagPieces, bagStatus, cleanBagViews, cleanInnerPolylines, resolvePins, viewsOf, cleanSizes, guessPartFromName, partFromShapeType, piecesOfSize, scalePctFromMeasure, scalePiece, sizeName, sizeTabs, checkResults, cleanBags, cleanItems, cleanLayPieces, describePlaced, fabricLeftPct, fabricSize,
  findFreeSpot, invertM, itemMatrix, layIssues, letterOf, newItem, normRot, pieceLocal, placeAll, polyArea, polysOverlap, rectShape, regionLabel,
  type LayBag, type LayItem, type LayPiece,
} from "@/lib/fabric-lay";
import { parseSvgShapes, shapeBox } from "@/lib/pattern-shape";

const PID = "11111111-1111-1111-1111-111111111111";
const front: LayPiece = { id: "pf", part: "front", name: "ด้านหน้า", shape: rectShape(32, 24), count: 1, mirror: false, allow: 1, src: "rect" };
const side: LayPiece = { id: "ps", part: "side", name: "ด้านข้าง", shape: rectShape(10, 24), count: 2, mirror: true, allow: 0, src: "rect" };
const pats = { [PID]: { pieces: [front, side] } };
const bag: LayBag = { key: "b1", pattern_id: PID, label: "ใบที่ 1", color: "#2563eb" };

describe("รูปชิ้น + เผื่อเย็บ", () => {
  it("เส้นตัด = เส้นเย็บ + เผื่อรอบชิ้น", () => {
    const L = pieceLocal(front);
    expect(L.w).toBeCloseTo(34, 5);
    expect(L.h).toBeCloseTo(26, 5);
    expect(L.area).toBeCloseTo(34 * 26, 3);
  });
  it("ไม่เผื่อ = ขนาดเท่าเส้นเย็บ", () => {
    const L = pieceLocal(front, false);
    expect([L.w, L.h]).toEqual([32, 24]);
  });
});

describe("หมุน / พลิก / ย้าย", () => {
  it("กลางชิ้นอยู่ที่ x,y เสมอ ไม่ว่าหมุนกี่องศา", () => {
    for (const rot of [0, 90, 37, 180, 270]) {
      const m = itemMatrix({ x: 50, y: 40, rot, flip: false }, 34, 26);
      const [cx, cy] = applyM(m, [17, 13]);
      expect(cx).toBeCloseTo(50, 6); expect(cy).toBeCloseTo(40, 6);
    }
  });
  it("หมุน 90° = กว้างยาวสลับกัน", () => {
    const [p] = placeAll([{ id: "i1", bag: "b1", piece: "pf", copy: 0, x: 50, y: 40, rot: 90, flip: false }], [bag], pats);
    expect(p.box.w).toBeCloseTo(26, 5); expect(p.box.h).toBeCloseTo(34, 5);
  });
  it("พลิก = มุมซ้ายบนของชิ้นไปอยู่ขวา", () => {
    const m = itemMatrix({ x: 0, y: 0, rot: 0, flip: true }, 10, 4);
    expect(applyM(m, [0, 0])).toEqual([5, -2]);
  });
  it("เมทริกซ์ย้อนกลับได้", () => {
    const m = itemMatrix({ x: 12, y: 7, rot: 33, flip: true }, 20, 10);
    const back = applyM(invertM(m), applyM(m, [3, 4]));
    expect(back[0]).toBeCloseTo(3, 6); expect(back[1]).toBeCloseTo(4, 6);
  });
  it("normRot วนอยู่ใน 0–359.9", () => {
    expect(normRot(-90)).toBe(270); expect(normRot(450)).toBe(90);
  });
});

describe("เช็กปัญหา", () => {
  const items: LayItem[] = [
    { id: "a", bag: "b1", piece: "pf", copy: 0, x: 20, y: 15, rot: 0, flip: false },
    { id: "b", bag: "b1", piece: "pf", copy: 0, x: 30, y: 15, rot: 0, flip: false },
    { id: "c", bag: "b1", piece: "ps", copy: 0, x: 88, y: 15, rot: 0, flip: false },
  ];
  it("ทับกัน + ล้นผ้า", () => {
    const placed = placeAll(items, [bag], pats);
    const is = layIssues(placed, 90, 60);
    expect(is.overlaps).toEqual([["a", "b"]]);
    expect(is.outside).toEqual(["c"]);
  });
  it("ขอบแตะพอดีไม่นับว่าทับ", () => {
    const A: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const B: [number, number][] = [[10, 0], [20, 0], [20, 10], [10, 10]];
    expect(polysOverlap(A, B)).toBe(false);
    expect(polysOverlap(A, [[5, 5], [15, 5], [15, 15], [5, 15]])).toBe(true);
    expect(polysOverlap(A, [[2, 2], [4, 2], [4, 4], [2, 4]])).toBe(true);   // อยู่ข้างในทั้งชิ้น
  });
  it("ทับส่วนที่ตัดไปแล้ว", () => {
    const placed = placeAll([items[0]], [bag], pats);
    const zone: [number, number][][] = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
    expect(layIssues(placed, 90, 60, zone).onCut).toEqual(["a"]);
  });
});

describe("กระเป๋าครบไหม + ชิ้นคู่", () => {
  it("นับชิ้นที่ขาดตามจำนวน", () => {
    const st = bagStatus([bag], [{ id: "a", bag: "b1", piece: "pf", copy: 0, x: 20, y: 15, rot: 0, flip: false }], pats)[0];
    expect(st.need).toBe(3); expect(st.placed).toBe(1);
    expect(st.missing.map((m) => `${m.piece.id}#${m.copy}`)).toEqual(["ps#0", "ps#1"]);
  });
  it("ชิ้นคู่ ตัวที่ 2 พลิกให้เอง", () => {
    expect(newItem("b1", side, 0, [5, 5]).flip).toBe(false);
    expect(newItem("b1", side, 1, [5, 5]).flip).toBe(true);
  });
  it("หาที่ว่างไม่ทับชิ้นเดิม", () => {
    const placed = placeAll([{ id: "a", bag: "b1", piece: "pf", copy: 0, x: 17, y: 13, rot: 0, flip: false }], [bag], pats);
    const L = pieceLocal(side);
    const at = findFreeSpot(L, 90, 60, placed.map((p) => p.cut));
    const [q] = placeAll([{ id: "n", bag: "b1", piece: "ps", copy: 0, x: at[0], y: at[1], rot: 0, flip: false }], [bag], pats);
    expect(polysOverlap(q.cut, placed[0].cut)).toBe(false);
  });
});

describe("ป้าย + คำอธิบาย", () => {
  it("letterOf", () => { expect(letterOf(0)).toBe("A"); expect(letterOf(25)).toBe("Z"); expect(letterOf(26)).toBe("AA"); });
  it("เรียงป้ายตามลำดับชิ้นในแบบตัด", () => {
    const placed = placeAll([
      { id: "s2", bag: "b1", piece: "ps", copy: 1, x: 70, y: 20, rot: 0, flip: true },
      { id: "f", bag: "b1", piece: "pf", copy: 0, x: 20, y: 15, rot: 0, flip: false },
      { id: "s1", bag: "b1", piece: "ps", copy: 0, x: 55, y: 20, rot: 0, flip: false },
    ], [bag], pats);
    const L = bagLetters(placed, "b1", [front, side]);
    expect([L.get("f"), L.get("s1"), L.get("s2")]).toEqual(["A", "B", "C"]);
  });
  it("ตำแหน่งเป็นคำ", () => {
    expect(regionLabel(5, 5, 90, 60)).toBe("ซ้ายบน");
    expect(regionLabel(45, 30, 90, 60)).toBe("กลางผืน");
    expect(regionLabel(85, 30, 90, 60)).toBe("ขวากลาง");
  });
  it("คำอธิบายมีส่วน ขนาด และตำแหน่งบนผ้า", () => {
    const [p] = placeAll([{ id: "f", bag: "b1", piece: "pf", copy: 0, x: 18, y: 14, rot: 0, flip: false, note: "กวางอยู่กลาง" }], [bag], pats);
    const t = describePlaced(p, "A", 90, 60);
    expect(t).toContain("ด้านหน้า");
    expect(t).toContain("32×24 ซม.");
    expect(t).toContain("ซ้ายบน");
    expect(t).toContain("กวางอยู่กลาง");
  });
});

describe("ตรวจค่าที่ส่งมา", () => {
  it("ชิ้นรหัสซ้ำ = ไม่ผ่าน", () => {
    expect(cleanLayPieces([front, front]).ok).toBe(false);
    const r = cleanLayPieces([{ ...front, count: 99, allow: 50, part: "xx" }]);
    expect(r.ok && r.value[0]).toMatchObject({ count: 20, allow: 5, part: "other" });
  });
  it("ชิ้นที่อ้างกระเป๋าที่ไม่มี = ไม่ผ่าน", () => {
    const bags = cleanBags([bag]);
    expect(bags.ok).toBe(true);
    expect(cleanItems([{ id: "a", bag: "zz", piece: "pf", x: 1, y: 1 }], bags.ok ? bags.value : []).ok).toBe(false);
    expect(cleanItems([{ id: "a", bag: "b1", piece: "pf", x: 1, y: 1, rot: -90 }], bags.ok ? bags.value : [])).toMatchObject({ ok: true, value: [{ rot: 270, copy: 0, flip: false }] });
  });
});

describe("ผ้า", () => {
  it("ตรวจระยะ: คลาดเกิน 1% (ขั้นต่ำ 5 มม.) = เตือน", () => {
    const r = checkResults([{ a: [0, 0], b: [50, 0], real: 50 }, { a: [0, 0], b: [0, 52], real: 50 }]);
    expect(r[0].ok).toBe(true); expect(r[1].ok).toBe(false); expect(r[1].err).toBe(2);
  });
  it("ขนาด เล็ก/กลาง/ใหญ่ + เหลือกี่ %", () => {
    expect(fabricSize(45, 45)).toBe("s"); expect(fabricSize(90, 60)).toBe("m"); expect(fabricSize(140, 95)).toBe("l"); expect(fabricSize(null, null)).toBe(null);
    expect(fabricLeftPct(100, 100, 2500)).toBe(75);
  });
  it("พื้นที่รูปหลายเหลี่ยม", () => { expect(polyArea([[0, 0], [10, 0], [10, 5], [0, 5]])).toBe(50); });
});

describe("ไซส์ + นำเข้าไฟล์", () => {
  const sized: LayPiece[] = [{ ...front, id: "m1" }, { ...front, id: "l1", size: "sL" }, { ...side, id: "l2", size: "sL" }];
  it("ชิ้นแยกตามไซส์ · ไม่ตั้งไซส์ = ไซส์แรก", () => {
    expect(piecesOfSize(sized, "").map((p) => p.id)).toEqual(["m1"]);
    expect(piecesOfSize(sized, "sL").map((p) => p.id)).toEqual(["l1", "l2"]);
    expect(sizeTabs([])).toEqual([{ key: "", label: "ไซส์เดียว" }]);
    expect(sizeName([{ key: "", label: "M" }, { key: "sL", label: "L" }], "sL")).toBe("L");
  });
  it("กระเป๋าไซส์ L ต้องใช้ชิ้นของไซส์ L เท่านั้น", () => {
    const p = { [PID]: { pieces: sized, sizes: [{ key: "", label: "M" }, { key: "sL", label: "L" }] } };
    expect(bagPieces({ pattern_id: PID, size: "sL" }, p).map((x) => x.id)).toEqual(["l1", "l2"]);
    expect(bagStatus([{ ...bag, size: "sL" }], [], p)[0].need).toBe(3);   // หน้า 1 + ข้าง 2
    expect(bagStatus([bag], [], p)[0].need).toBe(1);
  });
  it("ตรวจไซส์: ชื่อซ้าย/ว่าง = ไม่ผ่าน · ชิ้นอ้างไซส์ที่ไม่มี = ไม่ผ่าน", () => {
    expect(cleanSizes([{ key: "", label: "M" }, { key: "a1", label: "m" }]).ok).toBe(false);
    expect(cleanSizes([{ key: "a1", label: " " }]).ok).toBe(false);
    expect(cleanSizes([{ key: "", label: "M" }, { key: "sL", label: "L" }]).ok).toBe(true);
    expect(cleanLayPieces([{ ...front, size: "zz" }], [{ key: "", label: "M" }]).ok).toBe(false);
    expect(cleanLayPieces([{ ...front, size: "sL" }], [{ key: "sL", label: "L" }])).toMatchObject({ ok: true, value: [{ size: "sL" }] });
    expect(cleanBags([{ ...bag, size: "sL" }])).toMatchObject({ ok: true, value: [{ size: "sL" }] });
  });
  it("ย่อ/ขยายชิ้น + รูปเจาะตามไปด้วย", () => {
    const p = scalePiece({ shape: rectShape(20, 10), holes: [{ k: "rect", x: 5, y: 2, w: 2, h: 2 }] }, 1.5);
    expect(shapeBox(p.shape)).toMatchObject({ w: 30, h: 15 });
    expect(shapeBox(p.holes![0])).toMatchObject({ x: 7.5, y: 3, w: 3, h: 3 });
  });
  it("วัดเส้นจริง → %", () => {
    expect(scalePctFromMeasure(16, 32)).toBe(200);
    expect(scalePctFromMeasure(0, 32)).toBe(null);
  });
  it("เดาส่วนจากชื่อชิ้น (CLO3D / ไทย)", () => {
    expect(guessPartFromName("Front_Panel")).toBe("front");
    expect(guessPartFromName("Gusset L")).toBe("side");
    expect(guessPartFromName("ซับในหน้า")).toBe("lining");
    expect(guessPartFromName("ฐานกระเป๋า")).toBe("bottom");
    expect(guessPartFromName("Pattern_31621")).toBe(null);
    expect(partFromShapeType("body", 1)).toBe("back");
  });
});

describe("เส้นพับ / เส้นใน", () => {
  it("อ่านเส้นเปิดจาก SVG (path 2 จุด · <line>) แยกจากชิ้น", () => {
    const r = parseSvgShapes(`<svg xmlns="http://www.w3.org/2000/svg" width="20cm" height="20cm" viewBox="0 0 20 20"><path d="M0 0H10V10H0Z"/><path stroke="#f00" d="M5 0V10"/><line x1="0" y1="5" x2="10" y2="5"/></svg>`);
    expect(r?.pieces.length).toBe(1);
    expect(r?.lines?.length).toBe(2);
  });
  it("ตรวจเส้นใน: ทิ้งเส้นผิดรูปแบบ · ย่อ/ขยายตามชิ้น · ย้ายตามชิ้นบนผ้า", () => {
    expect(cleanInnerPolylines([[[0, 0], [1, 1]], [[0, 0]], "x", [[0, NaN], [1, 1]]])).toEqual([[[0, 0], [1, 1]]]);
    expect(scalePiece({ shape: rectShape(10, 10), inner: [[[5, 0], [5, 10]]] }, 2).inner).toEqual([[[10, 0], [10, 20]]]);
    const p: LayPiece = { ...front, allow: 0, inner: [[[16, 0], [16, 24]]] };
    const [pl] = placeAll([{ id: "a", bag: "b1", piece: "pf", copy: 0, x: 50, y: 40, rot: 0, flip: false }], [bag], { [PID]: { pieces: [p] } });
    expect(pl.inner[0][0][0]).toBeCloseTo(50, 5);   // เส้นกลางชิ้นอยู่กลางชิ้นบนผ้า
  });
});

describe("รูปกระเป๋าแต่ละด้าน + หมุด + คำสั่ง AI", () => {
  it("ตรวจรูปด้าน: หมุดนอกกรอบ/รหัสผิด = ทิ้ง · รูปผิด = ไม่ผ่าน", () => {
    const r = cleanBagViews([{ key: "v1", label: "ด้านหน้า", image: "fabric-lay/a.jpg", pins: [{ piece: "pf", name: "ด้านหน้า", part: "front", x: 0.5, y: 0.4 }, { piece: "pf", x: 2, y: 0 }, { piece: "!!", x: 0.1, y: 0.1 }] }]);
    expect(r).toMatchObject({ ok: true, value: [{ pins: [{ piece: "pf", x: 0.5, y: 0.4 }] }] });
    expect(cleanBagViews([{ key: "v1", label: "x", image: "<script>" }]).ok).toBe(false);
  });
  it("ยังไม่ตั้งรูปด้าน = รูปกระเป๋าเดิมเป็นด้านหน้า", () => {
    expect(viewsOf({ bag_image: "a.jpg" })).toMatchObject([{ label: "ด้านหน้า", image: "a.jpg", pins: [] }]);
    expect(viewsOf({})).toEqual([]);
  });
  it("ชิ้นเดียวหลายจุด + ชื่อจุด + จุดบนชิ้น (ไม่มี = กลางชิ้น)", () => {
    const r = cleanBagViews([{ key: "v1", label: "ด้านหน้า", image: "a.jpg", pins: [
      { id: "q1", piece: "pf", name: "ด้านหน้า", part: "front", x: 0.5, y: 0.2, px: 0.5, py: 0.1, label: "ฝา" },
      { id: "q2", piece: "pf", name: "ด้านหน้า", part: "front", x: 0.5, y: 0.7, px: 3, py: 0 },
    ] }]);
    const pins = r.ok ? r.value[0].pins : [];
    expect(pins[0]).toMatchObject({ id: "q1", label: "ฝา", px: 0.5, py: 0.1 });
    expect(pins[1].px).toBeUndefined();
    const got = resolvePins(pins, [front]);
    expect(got.map((g) => [g.piece.id, g.label, g.px])).toEqual([["pf", "ฝา", 0.5], ["pf", "", 0.5]]);
  });
  it("หมุดใช้กับไซส์อื่นที่ชื่อ+ส่วนเดียวกันได้", () => {
    const L = { ...front, id: "lf", size: "sL" };
    const got = resolvePins([{ piece: "pf", name: "ด้านหน้า", part: "front", x: 0.3, y: 0.6 }], [L, side]);
    expect(got.map((g) => g.piece.id)).toEqual(["lf"]);
  });
  it("คำสั่ง AI มีตัวอักษร = ส่วน (อังกฤษ) + คำสั่งตั้งต้นของผู้ใช้", () => {
    const pr = aiPrompt({ bagName: "Kelly", fabricName: "Deer", views: ["ด้านหน้า", "ด้านข้าง"], lines: [{ letters: "A", part: "front", name: "หน้า", size: "" }, { letters: "B,C", part: "side", name: "ข้าง", size: "" }], style: "Black background." });
    expect(pr.en).toContain("A = front panel, B,C = side gusset");
    expect(pr.en).toContain("set of 4 photorealistic product photos");
    expect(pr.en).toContain("3/4 front view");
    expect(pr.th).toContain("4 มุม");
    expect(pr.en).toContain("Black background.");
    expect(pr.th).toContain("B,C = ด้านข้าง");
  });
});

describe("ชิ้นสีพื้น + วัตถุดิบ + อะไหล่", () => {
  const plainSide: LayPiece = { ...side, fill: { kind: "plain", color: "#1f1f1f", th: "ดำ", en: "black", material: { id: "11111111-2222-3333-4444-555555555555", code: "LT-001", name: "หนังวัวดำ" } } };
  it("ตรวจค่า: สีผิด = ทิ้ง · ใบเปลี่ยนเฉพาะใบได้ · อะไหล่", () => {
    expect(cleanFill({ kind: "plain", color: "red" })).toBe(null);
    expect(cleanFill({ kind: "plain", color: "#ABCDEF", material: { id: "x" } })).toEqual({ kind: "plain", color: "#abcdef" });
    const r = cleanBags([{ ...bag, fills: { ps: { kind: "fabric" }, "!!": { kind: "fabric" } }, hardware: { color: "#d4a72c", th: "ทอง", en: "gold" }, results: [{ key: "r1", image: "a.jpg", star: true }, { key: "r1", image: "b.jpg" }] }]);
    expect(r).toMatchObject({ ok: true, value: [{ fills: { ps: { kind: "fabric" } }, hardware: { en: "gold" }, results: [{ key: "r1", star: true }] }] });
    expect(r.ok && Object.keys(r.value[0].fills!)).toEqual(["ps"]);
  });
  it("ใบ → แบบตัด → ผ้าลาย · ชิ้นสีพื้นไม่ต้องวางบนผ้า", () => {
    const p2 = { [PID]: { pieces: [front, plainSide] } };
    expect(fillOf(bag, plainSide).kind).toBe("plain");
    expect(fillOf({ fills: { ps: { kind: "fabric" } } }, plainSide).kind).toBe("fabric");
    expect(bagStatus([bag], [], p2)[0].need).toBe(1);
    expect(bagStatus([bag], [], { [PID]: { pieces: [{ ...front, skip: true }, side] } })[0].need).toBe(2);   // ติ๊ก "ไม่ต้องวาง" = ไม่นับ
    expect(cleanLayPieces([{ ...front, skip: true }])).toMatchObject({ ok: true, value: [{ skip: true }] });
    expect(hardwareOf(null, { hardware: { color: "#c0c4c8", th: "เงิน", en: "silver" } })?.en).toBe("silver");
  });
  it("ตัวอักษรชิ้นสีพื้นต่อจากชิ้นที่วาง · คำสั่ง AI บอกสี+วัตถุดิบ+อะไหล่", () => {
    expect(plainLetterMap(bag, [front, plainSide], 1).get("ps")).toBe("B,C");
    const pr = aiPrompt({ bagName: "K", fabricName: "D", views: [], lines: [{ letters: "A", part: "front", name: "", size: "" }, { letters: "B,C", part: "side", name: "", size: "", plain: { th: "ดำ", en: "black", hex: "#1f1f1f", material: "cowhide leather" } }], hardware: { color: "#d4a72c", th: "ทอง", en: "gold" } });
    expect(pr.en).toContain("B,C = plain black (#1f1f1f) cowhide leather (side gusset)");
    expect(pr.en).toContain("hardware (zip pulls, rings, buckles, lock) is gold");
    expect(pr.th).toContain("อะไหล่สีทอง");
  });
});

describe("กลุ่มวัสดุ", () => {
  const groups = [{ key: "g1", name: "หนังหลัก", color: "#1f1f1f", th: "ดำ", en: "black", material: { id: "11111111-2222-3333-4444-555555555555", code: "LT-001", name: "หนังวัว" } }];
  const gSide: LayPiece = { ...side, fill: { kind: "group", group: "g1" } };
  const gBottom: LayPiece = { ...front, id: "pb", part: "bottom", fill: { kind: "group", group: "g1" } };
  it("ชิ้นชี้กลุ่ม = สีกลุ่ม · ใบเปลี่ยนทั้งกลุ่มได้ · กลุ่มถูกลบ = ผ้าลาย", () => {
    expect(fillOf(bag, gSide, groups)).toMatchObject({ kind: "plain", color: "#1f1f1f", group: "g1" });
    expect(fillOf({ groups: { g1: { color: "#7c4a1e", th: "น้ำตาล", en: "brown" } } }, gSide, groups)).toMatchObject({ color: "#7c4a1e", en: "brown", group: "g1" });
    expect(fillOf(bag, gSide, []).kind).toBe("fabric");
    expect(bagStatus([bag], [], { [PID]: { pieces: [front, gSide], defaults: { groups } } })[0].need).toBe(1);
  });
  it("ตรวจกลุ่ม + ค่าที่ใบเปลี่ยน", () => {
    expect(cleanGroups([{ key: "g1", name: "หนัง", color: "#000000" }, { key: "g1", color: "#111111" }, { key: "x", color: "red" }])).toEqual([{ key: "g1", name: "หนัง", color: "#000000" }]);
    expect(cleanBags([{ ...bag, groups: { g1: { color: "#7C4A1E" }, "!!": { color: "#000000" } } }])).toMatchObject({ ok: true, value: [{ groups: { g1: { color: "#7c4a1e" } } }] });
    expect(cleanLayPieces([gSide])).toMatchObject({ ok: true, value: [{ fill: { kind: "group", group: "g1" } }] });
  });
  it("คำสั่ง AI รวมชิ้นกลุ่มเดียวกันเป็นบรรทัดเดียว", () => {
    const plain = { th: "ดำ", en: "black", hex: "#1f1f1f", material: "หนังวัว", group: "g1" };
    const pr = aiPrompt({ bagName: "K", fabricName: "D", views: [], lines: [{ letters: "A", part: "front", name: "", size: "" }, { letters: "B,C", part: "side", name: "", size: "", plain }, { letters: "D", part: "bottom", name: "", size: "", plain }] });
    expect(pr.en).toContain("B,C,D = plain black (#1f1f1f) หนังวัว (side gusset, bottom / base)");
  });
});

describe("รหัสชิ้นอัตโนมัติ", () => {
  it("ส่วน + ลำดับในส่วน แยกตามไซส์ · ไม่มีชื่อ = ใช้รหัส", () => {
    const ps: LayPiece[] = [{ ...front, name: "" }, { ...side, name: "" }, { ...side, id: "ps2", name: "ข้างขวา" }, { ...front, id: "pL", name: "", size: "sL" }];
    const c = pieceCodes(ps);
    expect([c.get("pf"), c.get("ps"), c.get("ps2"), c.get("pL")]).toEqual(["F-1", "S-1", "S-2", "F-1"]);
    expect(withAutoNames(ps).map((p) => p.name)).toEqual(["F-1", "S-1", "ข้างขวา", "F-1"]);
    expect(cleanLayPieces([{ ...front, name: "" }])).toMatchObject({ ok: true, value: [{ name: "" }] });
  });
});

describe("ตัดต่อชิ้นเฉพาะแผน (bag.splits)", () => {
  const rect = { id: "pc1", part: "side", name: "Side bottom", shape: { k: "rect", x: 0, y: 0, w: 134, h: 36 }, count: 1, mirror: false, allow: 1, src: "rect" } as unknown as LayPiece;
  it("แบ่ง 2 ส่วน: ขอบรอยต่อเผื่อเย็บต่อ · ขอบอื่นเท่าเดิม · ชื่อบอกส่วน", async () => {
    const { splitPiece, pieceLocal } = await import("@/lib/fabric-lay");
    const ps = splitPiece(rect, { dir: "v", at: [67], seam: 1.5 });
    expect(ps.map((p) => p.id)).toEqual(["pc1-j0", "pc1-j1"]);
    expect(ps[0].name).toBe("Side bottom · 1/2");
    const L0 = pieceLocal(ps[0]), L1 = pieceLocal(ps[1]);
    expect(L0.w).toBeCloseTo(67 + 1 + 1.5, 1); expect(L0.h).toBeCloseTo(38, 1);
    expect(L1.w).toBeCloseTo(67 + 1 + 1.5, 1);
    expect(ps[0].inner?.length).toBe(1);   // เส้นรอยต่อ
  });
  it("หลายจุดตัด + จุดตัดนอกชิ้นไม่นับ · ไม่มีจุดตัด = ชิ้นเดิม", async () => {
    const { splitPiece } = await import("@/lib/fabric-lay");
    expect(splitPiece(rect, { dir: "v", at: [40, 90, 200], seam: 1 }).length).toBe(3);
    expect(splitPiece(rect, { dir: "v", at: [0.2], seam: 1 })).toEqual([rect]);
  });
  it("แนะนำจุดตัดเมื่อยาวเกินผ้า · ใช้กับสถานะครบ/ขาด และสีของชิ้นเดิม", async () => {
    const { suggestSplit, bagStatus, fillOf, cleanBags } = await import("@/lib/fabric-lay");
    expect(suggestSplit(rect, 130, 115)).toEqual({ dir: "v", at: [67], seam: 1 });
    expect(suggestSplit(rect, 170, 115)).toBeNull();
    const pid = "00000000-0000-0000-0000-000000000001";
    const r = cleanBags([{ key: "b1", pattern_id: pid, label: "ใบ", color: "#112233", splits: { pc1: { dir: "v", at: [67], seam: 1 }, "bad id!": { dir: "v", at: [1] } }, fills: { pc1: { kind: "plain", color: "#ff0000" } } }]);
    expect(r.ok && r.value[0].splits).toEqual({ pc1: { dir: "v", at: [67], seam: 1 } });
    const bag = r.ok ? { ...r.value[0], fills: undefined } : null!;
    const st = bagStatus([bag], [], { [pid]: { pieces: [rect] } });
    expect(st[0].missing.map((m) => m.piece.id)).toEqual(["pc1-j0", "pc1-j1"]);
    expect(fillOf({ fills: { pc1: { kind: "plain", color: "#ff0000" } } }, { id: "pc1-j1", joinOf: "pc1" }).kind).toBe("plain");
  });
});

describe("ตัดต่อ — ส่วนที่ได้อยู่ตรงที่ชิ้นเดิมวางไว้", () => {
  it("หมุน 90° แล้วตัด: เส้นเย็บของแต่ละส่วนทับตำแหน่งเดิมบนผ้า", async () => {
    const { splitPiece, pieceLocal, itemMatrix, applyM, flattenSewBox } = await import("@/lib/fabric-lay");
    const rect = { id: "pc1", part: "side", name: "S", shape: { k: "rect", x: 5, y: 3, w: 134, h: 36 }, count: 1, mirror: false, allow: 1, src: "rect" } as unknown as LayPiece;
    const L = pieceLocal(rect), it = { x: 60, y: 80, rot: 90, flip: true };
    const mA = itemMatrix(it, L.w, L.h), A = flattenSewBox(rect);
    const world = (q: [number, number]) => applyM(mA, [q[0] - A.x, q[1] - A.y]);
    for (const p of splitPiece(rect, { dir: "v", at: [50], seam: 1 })) {
      const B = flattenSewBox(p), c = world([B.x + B.w / 2, B.y + B.h / 2]);
      const mB = itemMatrix({ ...it, x: c[0], y: c[1] }, B.w, B.h);
      const LB = pieceLocal(p);
      // จุดเส้นเย็บแรกของส่วนนี้ ต้องตรงกับจุดเดียวกันเมื่อคิดจากชิ้นเดิม
      const q = p.shape.k === "path" ? p.shape.nodes[0] : null!;
      const viaPart = applyM(mB, [q.x - B.x, q.y - B.y]), viaOrig = world([q.x, q.y]);
      expect(viaPart[0]).toBeCloseTo(viaOrig[0], 4); expect(viaPart[1]).toBeCloseTo(viaOrig[1], 4);
      expect(LB.w).toBeGreaterThan(0);
    }
  });
});

describe("ซับใน: ชั้น + ติดกับ (แบบ A)", () => {
  const sq = (id: string, part: string, name: string, extra: Record<string, unknown> = {}) => ({ id, part, name, shape: { k: "rect", x: 0, y: 0, w: 30, h: 20 }, count: 1, mirror: false, allow: 1, src: "rect", ...extra });
  it("เก็บชั้น/ติดกับ · ติดกับชิ้นที่ไม่มี/ตัวเอง/คนละไซส์ = ตัดทิ้ง · รหัส LF-1", async () => {
    const { cleanLayPieces, pieceCodes } = await import("@/lib/fabric-lay");
    const r = cleanLayPieces([sq("f1", "front", "หน้า"), sq("l1", "front", "ซับหน้า", { layer: "lining", attach: { to: "f1", how: "backs" } }),
      sq("l2", "back", "ซับหลัง", { layer: "lining", attach: { to: "zz", how: "backs" } }), sq("p1", "pocket", "ช่องใน", { layer: "lining", attach: { to: "p1", how: "sewn" } })]);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.value[1]).toMatchObject({ layer: "lining", attach: { to: "f1", how: "backs" } });
    expect(r.value[2].attach).toBeUndefined(); expect(r.value[3].attach).toBeUndefined();
    const c = pieceCodes(r.value);
    expect([c.get("f1"), c.get("l1"), c.get("l2"), c.get("p1")]).toEqual(["F-1", "LF-1", "LB-1", "LP-1"]);
  });
  it("สร้างซับจากชิ้น · แปลงชิ้นเก่าแบบเดา (ไม่แก้เอง) · บรรทัดใบตัด", async () => {
    const { liningFrom, legacyLiningFix, layerNotes, isLining } = await import("@/lib/fabric-lay");
    const f = sq("f1", "front", "ชิ้นหน้า") as never;
    const l = liningFrom(f, "n1", "g1");
    expect(l).toMatchObject({ id: "n1", part: "front", name: "ซับชิ้นหน้า", layer: "lining", attach: { to: "f1", how: "backs" }, fill: { kind: "group", group: "g1" } });
    const old = [f, sq("o1", "lining", "ซับในหลัง"), sq("b1", "back", "ชิ้นหลัง"), sq("o2", "lining", "ซับ")] as never[];
    expect(legacyLiningFix(old)).toEqual([{ id: "o1", part: "back", attach: { to: "b1", how: "backs" } }, { id: "o2", part: "other" }]);
    expect(isLining(old[1])).toBe(true);
    const notes = layerNotes({}, [f, l], [{ key: "g1", name: "ผ้าซับ", color: "#eeeeee", th: "ครีม" }]);
    expect(notes[0]).toBe("ชั้นนอก: ชิ้นหน้า");
    expect(notes[1]).toBe("ชั้นซับใน: ซับชิ้นหน้า (ครีม · ประกบ ชิ้นหน้า)");
    expect(layerNotes({}, [f], [])).toEqual([]);
  });
});
