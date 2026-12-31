import { describe, expect, it } from "vitest";
import { cleanReverse, newReverse } from "@/lib/bag-reverse";
import { SHAPE_KEYS, type ShapeKey } from "@/lib/bag-reverse-kinds";
import { applyStitch, modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";
import { OPS, stepsFor } from "@/lib/bag-reverse-steps";
import { ENDS, HEADS, MAKES, PULLS, STITCHES, STRAPS, TEETH, ZIP_SETS, applyMake, applyOwn, applyStrap, applyTooth, applyZipSet, cleanOwn, endFits, endOf, headFits, headOf, isBought, makeWide, ownOf, rankReal, realWant, sameZip, stitchWhy, stitchesFor, strapLook, toothOf } from "@/lib/bag-reverse-library";
import { artKeys } from "@/components/bag-reverse/library-art";

const make = (k: ShapeKey) => { const S = newReverse(k); return { S, m: modelFor(() => S) }; }, n = (o: object) => Object.keys(o).length, again = <X,>(v: X): X => JSON.parse(JSON.stringify(v));

describe("คลังสำเร็จรูป 122 แบบ", () => {
  it("จำนวนครบตามที่เจ้าของเลือก ชื่อสองภาษา ไม่ซ้ำ และทุกแบบมีรูป", () => {
    expect(n(TEETH) + n(HEADS) + n(PULLS) + n(ENDS)).toBe(65); expect(n(STRAPS)).toBe(32); expect(n(MAKES)).toBe(11); expect(n(STITCHES)).toBe(14); expect(n(ZIP_SETS)).toBe(10);
    for (const t of [TEETH, HEADS, ENDS, STRAPS, MAKES, STITCHES, ZIP_SETS]) { const names = Object.values(t as Record<string, { name: readonly [string, string] }>).map((x) => x.name); for (const [a, b] of names) { expect(a.length * b.length).toBeGreaterThan(0); expect(/[ก-๙]/.test(b)).toBe(false); } expect(new Set(names.map((x) => x[0])).size).toBe(names.length); }
    for (const [k, t] of [["pull", PULLS], ["end", ENDS], ["strap", STRAPS], ["make", MAKES], ["stitch", STITCHES]] as const) for (const q of Object.keys(t)) if (q !== "open") expect(artKeys[k][q]?.().length, `${k} ${q}`).toBeGreaterThan(20);
  });
  it("ทุกแบบบันทึกแล้วเปิดใหม่ได้เหมือนเดิม งานเก่าที่ไม่มีช่องพวกนี้เปิดได้", () => {
    const { S } = make("pouch");
    for (const k of Object.keys(TEETH)) { applyTooth(S, k); expect(toothOf(cleanReverse(again(S)).hw)).toBe(TEETH[k]); expect(headFits(S.hw.zip, headOf(S.hw))).toBe(true); }
    for (const k of Object.keys(PULLS)) { S.hw.pull = k; expect(cleanReverse(again(S)).hw.pull).toBe(k); }
    for (const k of Object.keys(ENDS)) { S.hw.end = k; expect(endOf("pouch", cleanReverse(again(S)).hw)).toBe(endFits("pouch", k) ? k : "hide"); }
    for (const z of Object.values(ZIP_SETS)) { applyZipSet(S, z); expect(sameZip(cleanReverse(again(S)), z)).toBe(true); }
    const old = again(newReverse("tote")); for (const k of ["tooth", "head", "end", "sp", "mk"]) delete (old.hw as Record<string, unknown>)[k]; const o = cleanReverse(old); expect(headOf(o.hw)).toBe("std"); expect(strapLook(o.hw, "hand")).toBeNull();
    const bad = again(newReverse("tote")); Object.assign(bad.hw, { tooth: "constructor", head: "<b>", end: 5, sp: "toString", mk: {} }); const b = cleanReverse(bad); expect(toothOf(b.hw)).toBeFalsy(); expect(headOf(b.hw)).toBe("std");
  });
});
describe("สายสำเร็จและวิธีทำสาย เปลี่ยนชิ้นตัดและของที่ซื้อจริง", () => {
  it("โท้ทใช้สายสำเร็จ = ไม่มีชิ้นหูให้ตัด และมีสายในรายการซื้อ · กลับมาเย็บเองได้ชิ้นคืน", () => {
    for (const k of Object.keys(STRAPS)) { const { S, m } = make("tote"); expect(m.ids().includes("HD")).toBe(true); const cloth = JSON.stringify(m.supplies().find((s) => s.slot === "outer")!.amount); applyStrap(S, k, { sling: false, hands: true }); expect(isBought(S.hw, "HD"), k).toBe(true); expect(JSON.stringify(m.supplies().find((s) => s.slot === "outer")!.amount)).not.toBe(cloth); expect(reverseToProject(S).pieces.length, k).toBe(m.ids().length - 1); expect(m.supplies().some((s) => s.slot === "strap"), k).toBe(true); applyMake(S, "lam", false); expect(isBought(S.hw, "HD")).toBe(false); expect(reverseToProject(S).pieces.length).toBe(m.ids().length); }
  });
  it("วิธีทำสายเปลี่ยนความกว้างที่ตัดตามสูตร และขั้นตอนเปลี่ยนตาม", () => {
    const seen = new Set<string>();
    for (const k of Object.keys(MAKES)) { const { S, m } = make("tote"), was = m.piece("HD").w; applyMake(S, k, false); const step = stepsFor(m).find((s) => s.seam?.key === "handle"); expect(step, k).toBeTruthy(); expect(step!.ops).toEqual(MAKES[k].ops); for (const o of step!.ops) expect(OPS[o]).toBeTruthy(); seen.add(step!.ops.join()); if (k !== "bought") { const p = m.piece("HD"); expect(Math.min(p.w, p.h)).toBeGreaterThan(0.9); expect(makeWide(k, 3)).toBeGreaterThan(1.7); } expect(was).toBeGreaterThan(0); expect(m.seams().find((s) => s.key === "handle")!.name).toEqual(MAKES[k].name); }
    expect(seen.size).toBeGreaterThanOrEqual(9);
  });
});
describe("วิธีเย็บ", () => {
  it("ทุกตะเข็บของทุกทรง: ใช้วิธีที่เข้ากันได้แล้วยังคิดแพทเทิร์นได้ กลับแบบเดิมได้ค่าเดิม และแบบที่ใช้ไม่ได้บอกเหตุผล", () => {
    const used = new Set<string>();
    for (const sh of SHAPE_KEYS) { const { S, m } = make(sh); for (const key of m.seams().map((s) => s.key)) { if (key === "handle") continue; const q = m.seams().find((s) => s.key === key)!, fit = stitchesFor(key, q.type, q.colors.length), was = JSON.stringify(m.ids().map((i) => m.piece(i)).map((p) => p.cut));
      for (const k of Object.keys(STITCHES)) { if (!fit.includes(k)) { expect(stitchWhy(k, key, q.type, q.colors.length)[0].length).toBeGreaterThan(3); continue; } used.add(k); applyStitch(S, m.seams().find((s) => s.key === key)!, k); const s2 = m.seams().find((s) => s.key === key)!; expect(s2.alt, `${sh} ${key} ${k}`).toBe(k); expect(m.ids().map((i) => m.piece(i)).every((p) => p.cut.every(([x, y]) => Number.isFinite(x + y)))).toBe(true); expect(stepsFor(m).find((s) => s.seam?.key === key)?.ops.length).toBeGreaterThan(0); }
      if (fit.length) { applyStitch(S, m.seams().find((s) => s.key === key)!, null); expect(JSON.stringify(m.ids().map((i) => m.piece(i)).map((p) => p.cut)), `${sh} ${key}`).toBe(was); } } }
    expect(used.size).toBe(14);
  });
});
describe("ของจริงในระบบ และแบบของเราเอง", () => {
  it("เรียงของที่ชนิด เบอร์ และสีตรงก่อน ของคนละชนิดไม่ขึ้น", () => {
    const { S } = make("pouch"); applyTooth(S, "m_gold"); S.hz.zipS = 5; const w = realWant(S, "zip"), item = (id: string, name: string) => ({ id, code: id, name }) as never;
    const r = rankReal([item("a", "ซิปไนล่อน #5"), item("b", "ซิปฟันเหล็ก #3"), item("c", "ซิปฟันเหล็ก #5"), item("d", "หัวซิปฟันเหล็ก #5")], w).map((x) => (x.item as { id: string }).id); expect(r[0]).toBe("c"); expect(r).not.toContain("a");
  });
  it("เปลี่ยนชนิดแล้วของจริงที่ไม่ตรงหลุดออก ที่ยังตรงอยู่ต่อ (กันต้นทุนผิด)", () => {
    const { S } = make("tote"), use = { sling: false, hands: true }, ref = (name: string) => ({ id: "1", code: "x", name, image: null }); applyStrap(S, "chround", use); S.mat.strap = ref("โซ่ 10 มม."); applyStrap(S, "chlong", use); expect(S.mat.strap).toBeTruthy(); applyMake(S, "lam", false); expect(S.mat.strap).toBeUndefined();
    const p = make("pouch").S; applyTooth(p, "m_gold"); p.mat.zip = ref("ซิปฟันเหล็ก #5"); applyTooth(p, "m_black"); expect(p.mat.zip).toBeTruthy(); applyTooth(p, "c_match"); expect(p.mat.zip).toBeUndefined();
    const b = make("backpack").S; b.mat.strap = ref("สายเทปไนล่อน 1 นิ้ว"); applyMake(b, "turn", false); expect(b.mat.strap).toBeTruthy();
  });
  it("เก็บแล้วใช้กับอีกใบได้ค่าเดิม ค่าที่ไม่รู้จักถูกทิ้ง", () => {
    const a = make("pouch").S, b = make("box").S; applyZipSet(a, ZIP_SETS.lux); const d = cleanOwn("zip", again(ownOf(a, "zip")))!; applyOwn(b, "zip", d, { sling: true, hands: false, fab: true }); expect(b.hw.tooth).toBe(a.hw.tooth); expect(b.hw.pull).toBe(a.hw.pull); expect(b.col.zip).toBe(a.col.zip);
    const t = make("tote").S, u = make("tote").S; applyStrap(t, "chround", { sling: false, hands: true }); applyOwn(u, "strap", cleanOwn("strap", again(ownOf(t, "strap")))!, { sling: false, hands: true, fab: true }); expect(strapLook(u.hw, "hand")).toBe(STRAPS.chround);
    for (const x of [null, 5, "x", [], { hw: 3 }]) expect(() => cleanOwn("zip", x)).not.toThrow(); expect(JSON.stringify(cleanOwn("zip", { hw: { tooth: "<script>", evil: 1 }, col: "red" }) ?? {})).not.toMatch(/script|evil|red/);
  });
});
