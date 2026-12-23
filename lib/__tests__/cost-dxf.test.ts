import { describe, expect, it } from "vitest";
import { dxfCostRows, dxfHasAllow, dxfPieceSize, dxfUnitLooksOff } from "../cost-dxf";
import { parseDxfPattern } from "../pattern-dxf-import";

type Pt = [number, number];
const E = (...kv: (string | number)[]) => kv.map(String);
const poly = (layer: string, pts: Pt[]) => [...E(0, "POLYLINE", 8, layer, 66, 1, 70, 1), ...pts.flatMap(([x, y]) => E(0, "VERTEX", 8, layer, 10, x, 20, y)), ...E(0, "SEQEND")];
const text = (s: string) => E(0, "TEXT", 8, "1", 10, 10, 20, 10, 40, 5, 1, s);
const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const block = (n: string, body: string[]) => [...E(0, "BLOCK", 8, 0, 2, n, 10, 0, 20, 0), ...body, ...E(0, "ENDBLK")];
const insert = (n: string, x: number) => E(0, "INSERT", 8, 0, 2, n, 10, x, 20, 0);
const file = (blocks: string[][], ents: string[]) => [...E(0, "SECTION", 2, "BLOCKS"), ...blocks.flat(), ...E(0, "ENDSEC"), ...E(0, "SECTION", 2, "ENTITIES"), ...ents, ...E(0, "ENDSEC", 0, "EOF")].join("\r\n");
/** ชิ้น 30×20 ซม. (เส้นเย็บ) เผื่อ 1 ซม. */
const panel = (n: string, ...t: string[]) => block(n, [...poly("1", rect(0, 0, 320, 220)), ...poly("14", rect(10, 10, 300, 200)), ...t.flatMap(text)]);
const strap = block("S", [...poly("1", rect(0, 0, 40, 500)), ...text("Piece Name: STRAP"), ...text("Quantity: 2")]);
const pieces = parseDxfPattern(file([panel("A", "Piece Name: FRONT"), panel("B", "Piece Name: BACK"), strap], [...insert("A", 0), ...insert("B", 400), ...insert("S", 800)]))!.pieces;

describe("ไฟล์ .dxf → แถวตีราคา", () => {
  it("รวมเผื่อเย็บ = ขนาดเส้นตัด · ไม่รวม = ขนาดเส้นเย็บ · ชิ้นเส้นเดียวไม่เปลี่ยน", () => {
    const on = dxfCostRows(pieces, { withAllow: true, merge: false }), off = dxfCostRows(pieces, { withAllow: false, merge: false });
    const f = (rs: typeof on, n: string) => rs.find((r) => r.name === n)!;
    expect(f(on, "FRONT")).toMatchObject({ w: 32, h: 22, qty: 1 });
    expect(f(off, "FRONT")).toMatchObject({ w: 30, h: 20 });
    expect(f(on, "STRAP")).toMatchObject({ w: 4, h: 50, qty: 2 });
    expect(f(off, "STRAP")).toMatchObject({ w: 4, h: 50 });
    expect(dxfHasAllow(pieces)).toBe(true);
  });
  it("รวมชิ้นเหมือนกันเป็นแถวเดียว นับชิ้นรวม · ไม่รวม = แยกทุกชิ้น", () => {
    const m = dxfCostRows(pieces, { withAllow: true, merge: true });
    expect(m).toHaveLength(2);
    const body = m.find((r) => r.pieces.length === 2)!;
    expect(body).toMatchObject({ name: "FRONT / BACK", qty: 2 });
    expect(m.flatMap((r) => r.pieces).sort()).toEqual([0, 1, 2]);
    expect(dxfCostRows(pieces, { withAllow: true, merge: false })).toHaveLength(3);
  });
  it("ชิ้นเหมือนกันแต่คนละวัสดุ = ไม่รวม · ชื่อวัสดุในไฟล์เป็นหัวกลุ่ม", () => {
    const two = pieces.map((p) => (p.name === "FRONT" ? { ...p, material: "PU" } : p));
    const m = dxfCostRows(two, { withAllow: true, merge: true });
    expect(m).toHaveLength(3);
    expect(m.find((r) => r.name === "FRONT")!.group).toBe("PU");
  });
  it("ชื่อที่โปรแกรมตั้งเป็นเลข → ชื่อตามชนิดชิ้น", () => {
    const anon = pieces.map((p, i) => ({ ...p, name: `Pattern_${31621 + i}` }));
    const rs = dxfCostRows(anon, { withAllow: true, merge: false });
    expect(rs.every((r) => r.name && !/pattern/i.test(r.name))).toBe(true);
    expect(rs.map((r) => r.name)).toContain("ตัวหน้า");
  });
  it("เตือนเมื่อขนาดดูไม่ใช่กระเป๋า (หน่วยผิด)", () => {
    expect(dxfUnitLooksOff(pieces)).toBe(false);
    expect(dxfUnitLooksOff([{ w: 0.5, h: 1.2 }])).toBe(true);
    expect(dxfUnitLooksOff([{ w: 320, h: 220 }])).toBe(true);
    expect(dxfPieceSize({ w: 30, h: 20, allow: 0.7 }, true)).toEqual({ w: 31.4, h: 21.4 });
  });
});
