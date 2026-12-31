import { describe, expect, it } from "vitest";
import { plateFit, ripple, stripFit } from "@/lib/bag-reverse-lining";
import { GROUP_IDS, PIECE_IDS, flapModel, cleanReverse, lineLen, mergeReverse, newReverse, reverseProgress, reverseText, seamSig, seamSure, sideLine, toggleGroup, type ReverseState } from "@/lib/bag-reverse";
import { reverseToProject } from "@/lib/bag-reverse-shapes";
import { createCloth } from "@/lib/bag-reverse-cloth";
import { TEMPLATE_MAX_CHARS, cleanProjectPieces, projectSummary } from "@/lib/pattern-project";
import { checkSeam, cleanSeams, pieceEdges } from "@/lib/pattern-seams";
import { bindRuns, slitList } from "@/lib/pattern-trims";

const make = (f?: (S: ReverseState) => void) => { const S = newReverse(); f?.(S); return { S, m: flapModel(() => S) }; };

describe("ชิ้นและขนาด", () => {
  it("ปรับทั้งใบ ซับในตามทุกชิ้น", () => {
    const { m } = make((S) => { S.P.W = 20; S.P.H = 25; });
    for (const id of ["F", "LF", "B", "LB"] as const) expect(m.plate(id)).toMatchObject({ wt: 20, wb: 20, h: 25 });
    expect(m.gLen("LG")).toBeCloseTo(m.gLen("G"), 6);
    expect(m.mismatches()).toEqual([]);
  });
  it("ดัดเฉพาะชิ้น: ซับตามเมื่อผูก ชิ้นอื่นไม่ขยับ และเตือนพร้อมวิธีแก้", () => {
    const { m, S } = make();
    m.setEdit("F", "wb", 3);
    expect(m.plate("LF").wb).toBe(17); expect(m.plate("B").wb).toBe(14);
    const bad = m.mismatches(); expect(bad.some((x) => x.a === "F" && x.b === "G")).toBe(true);
    for (let i = 0; i < 4 && m.mismatches().length; i++) m.mismatches()[0].fix();
    expect(m.mismatches()).toEqual([]);
    S.link.F = false; m.setEdit("LF", "h", 4);
    expect(m.plate("F").h).toBe(18.5); expect(m.plate("LF").h).toBe(22.5);
  });
  it("เอาชิ้นออก วิธีเย็บและค่าเผื่อเปลี่ยนตาม", () => {
    const { m, S } = make(); const keys = () => m.seams().map((s) => s.key);
    expect(m.seams()).toHaveLength(10); expect(m.piece("B").as).toBe(0);
    S.off.bind = true; expect(m.piece("B").as).toBe(1); expect(m.seams().at(-1)!.type).toBe("turn");
    S.off.lin = true; expect(keys()).not.toContain("lining"); expect(m.piece("F").at).toBe(2); expect(m.seams().find((s) => s.key === "mouth")!.type).toBe("hem");
  });
  it("ช่างแก้ค่าเผื่อ เส้นตัดเปลี่ยนทั้งสองชิ้น และยืนยันเดิมกลายเป็นต้องยืนยันใหม่", () => {
    const { m, S } = make(), seam = () => m.seams().find((s) => s.key === "front")!;
    S.ok.front = { by: "ช่างเอ", at: "2026-12-30", sig: seamSig(seam()) }; expect(seamSure(S, seam())).toBe("ok");
    S.cut.front = 0.7; expect(m.piece("F").as).toBe(0.7); expect(m.piece("G").as).toBe(0.7); expect(m.piece("LF").as).toBe(1); expect(seamSure(S, seam())).toBe("changed");
    expect(reverseToProject(S).pieces.find((p) => p.pid === "rv_F")!.allowEdges).toEqual([0.7, 0.7, 0.7, 0.7, 0.7, 1]);
    S.cut.around = 0.5; toggleGroup(S, "bind"); expect(m.piece("B").as).toBe(1);
  });
  it("ทุกตะเข็บชี้ไปที่ขอบที่มีจริง ไม่ว่าจะเอากลุ่มไหนออก", () => {
    for (let bits = 0; bits < 64; bits++) {
      const { m } = make((S) => GROUP_IDS.forEach((g, i) => { if (bits & (1 << i)) S.off[g] = true; }));
      for (const s of m.seams()) for (const [id, k] of Object.entries(s.edges)) { expect(m.shown(id as "F")).toBe(true); for (const l of m.edge(id as "F", k!)) expect(lineLen(l)).toBeGreaterThan(0.5); }
    }
  });
});

describe("ซับในย่นหรือตึงตามแพทเทิร์น", () => {
  const p = { wt: 30, wb: 30, h: 30, bl: 0, r: 0.1 };
  it("ความยาวคลื่นรวมเท่าผ้าที่เหลือ · เท่ากันแล้วไม่ขยับ · ไม่ทะลุอีกฝั่ง", () => {
    const { wave, amp } = ripple(3, 30); let len = 0; for (let i = 0; i < 3000; i++) { const y = (x: number) => amp * Math.sin((2 * Math.PI * x) / wave); len += Math.hypot(0.01, y((i + 1) / 100) - y(i / 100)); } expect(len).toBeGreaterThan(32.2); expect(len).toBeLessThan(33.5);
    expect(plateFit(p, { ...p }, "flat", 5)(0.3, 0.4)).toEqual({ in: 0, dx: 0, up: 0 }); expect(stripFit(80, 80, () => 10, () => 10, 4)(0.4, 0.5)).toBe(0);
    const big = plateFit(p, { ...p, wt: 45, wb: 45, h: 40 }, "flat", 1.5); for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) { const q = big(i / 10 - 1, j / 20); expect(q.in).toBeGreaterThanOrEqual(0); expect(q.in).toBeLessThanOrEqual(1.5); }
    expect(plateFit(p, { ...p, wt: 26, wb: 26 }, "flat", 5)(1, 0.5).dx).toBeCloseTo(-2, 2); expect(plateFit(p, { ...p, h: 26 }, "flat", 5)(0, 0).up).toBeCloseTo(4, 2); expect(plateFit(p, { ...p, h: 26 }, "flat", 5)(0, 1).up).toBe(0);
  });
});

describe("ส่งเข้ากระดานแพทเทิร์น", () => {
  const cases: [string, (S: ReverseState) => void][] = [["ใบตั้งต้น", () => {}], ["ไม่มีข้าง", (S) => { S.off.gus = true; }], ["ไม่มีซับ ไม่มีฝา", (S) => { S.off.lin = true; S.off.flap = true; }], ["ไม่มีกุ๊น", (S) => { S.off.bind = true; }], ["หนา 12", (S) => { S.P.D = 12; }]];
  it.each(cases)("%s: ผ่านตัวตรวจของกระดาน ตะเข็บยาวเท่ากันทุกคู่", (_n, f) => {
    const { S, m } = make(f), out = reverseToProject(S), clean = cleanProjectPieces(out.pieces);
    expect(clean).toHaveLength(out.pieces.length);
    expect(clean.length).toBe(PIECE_IDS.filter((i) => m.shown(i)).length);
    const seams = cleanSeams(out.seams, new Set(clean.map((p) => p.pid))); expect(seams).toHaveLength(out.seams.length);
    const shapes = new Map(clean.map((p) => [p.pid, { shape: p.shape, inner: p.inner, meta: p.edgeMeta ?? null }]));
    for (const s of seams) expect([s.id, checkSeam(shapes, s).status]).toEqual([s.id, "ok"]);
  });
  it("รูปโค้งบนกระดานยาวเท่ากับที่คิดในหน้าแกะ (มีป่องข้างและปากสอบ)", () => {
    const { S, m } = make((q) => { q.E.F = { rt: 0, wt: -3, wb: 2, h: 0, bl: 1.5, r: 2 }; });
    const p = reverseToProject(S).pieces.find((x) => x.pid === "rv_F")!, len = pieceEdges(p.shape).slice(0, 5).reduce((a, e) => a + e.len, 0);
    expect(Math.abs(len - lineLen(sideLine(m.plate("F"))))).toBeLessThan(0.1);
  });
  it("ค่าเผื่อต่อขอบ ช่องซิป และความยาวกุ๊นไปครบ", () => {
    const { S, m } = make(), { pieces, seams } = reverseToProject(S);
    expect(pieces.find((p) => p.pid === "rv_B")!.allowEdges).toEqual([0, 0, 0, 0, 0, 1]);
    expect(slitList(pieces)[0].len).toBeCloseTo(m.zipW(), 2);
    expect(Math.abs(bindRuns(pieces, seams).total - (m.bindLen() - 3))).toBeLessThan(0.5);
    expect(projectSummary(pieces).areaCm2).toBeGreaterThan(500);
  });
  it("กุ๊นตัดเองออกเป็นแถบ ยาวรวมพอดีหักเผื่อต่อ · เลือกเทปสำเร็จแล้วไม่มีชิ้น", () => {
    const { S, m } = make(), tape = (q = S) => reverseToProject(q).pieces.find((p) => p.pid === "rv_BN"), p = tape()!, w = (p.shape as { w: number }).w;
    expect(p.count * w - (p.count - 1) * 2).toBeGreaterThanOrEqual(m.bindLen()); expect(p.count * w).toBeLessThan(m.bindLen() + 2 * p.count + 4); expect((p.shape as { h: number }).h).toBeCloseTo(3.4, 2); expect(m.supplies().find((s) => s.slot === "bind")!.amount[0]).toContain("ตัดเอง");
    S.fab = "pu"; expect((tape()!.shape as { h: number }).h).toBeCloseTo(2.2, 2); expect(cleanProjectPieces([tape()!])).toHaveLength(1);
    S.mat.bind = { id: "x1", code: "T", name: "เทป", image: null }; expect(tape()).toBeUndefined(); expect(m.supplies().find((s) => s.slot === "bind")!.amount[0]).toContain("ซม."); expect(m.supplies().find((s) => s.slot === "bind")!.amount[0]).not.toContain("ตัดเอง");
  });
  it("ส่งซ้ำแทนที่เฉพาะชุดเดิม เก็บวัสดุ ตำแหน่ง และชิ้นที่ทำเอง", () => {
    const { S } = make(), first = reverseToProject(S);
    first.pieces[0].mats = [{ id: "m1", name: "ไนลอนแดง" }]; first.pieces[0].at = [77, 5];
    const mine = { ...first.pieces[1], pid: "mine" }, cur = { pieces: [mine, ...first.pieces], seams: first.seams };
    S.off.lin = true; const next = mergeReverse(cur, reverseToProject(S, cur.pieces));
    expect(next.pieces.some((p) => p.pid === "mine")).toBe(true); expect(next.pieces.some((p) => p.pid === "rv_LF")).toBe(false);
    expect(next.pieces.find((p) => p.pid === "rv_F")).toMatchObject({ mats: [{ id: "m1", name: "ไนลอนแดง" }], at: [77, 5] });
  });
});

describe("ข้อมูลที่เก็บ", () => {
  it("ล้างค่าผิดและเก็บค่าดี", () => {
    const S = cleanReverse({ v: 1, P: { W: 9999, H: "x" }, E: { F: { wb: 2, evil: 1 } }, off: { lin: true, zzz: true }, col: { body: "red", zip: "#ABCDEF" }, shots: { front: { key: "a/b.jpg", x: 9 }, back: { key: "https://x.com/a.jpg" }, side: { key: "../x" } }, mold: { ring: { ref: "r2:m/a.glb", mm: 25 }, lab: { ref: "http://bad" } }, ok: { front: { by: "ช่างเอ", at: "2026-12-30" }, "<b>": { at: "x" } } });
    expect(S.P).toMatchObject({ W: 40, H: 18.5 }); expect(S.E.F).toEqual({ wt: 0, wb: 2, h: 0, bl: 0, r: 0, rt: 0 }); expect(S.off).toEqual({ lin: true });
    expect(S.col).toMatchObject({ body: "#c8142c", zip: "#abcdef" }); expect(Object.keys(S.shots)).toEqual(["front"]); expect(S.shots.front!.x).toBe(2);
    expect(Object.keys(S.mold)).toEqual(["ring"]); expect(Object.keys(S.ok)).toEqual(["front"]); expect(cleanReverse(S)).toEqual(S);
  });
  it("เก็บเต็มทุกช่องแล้วยังเล็กกว่าเพดานมาก + ข้อความประวัติ + ความคืบหน้า", () => {
    const { S, m } = make();
    for (const s of m.seams()) S.ok[s.key] = { by: "ช่างทดสอบชื่อยาว ๆ", at: "2026-12-30T10:00:00.000Z", note: "ก".repeat(300) };
    S.sure.W = true;
    expect(JSON.stringify(cleanReverse(S)).length).toBeLessThan(TEMPLATE_MAX_CHARS / 3);
    expect(reverseText(S).reverse_size).toContain("14 × 18.5 × 3"); expect(reverseText(null).reverse_size).toBeNull();
    expect(reverseProgress(S, m)).toMatchObject({ seams: 10, seamsAll: 10, sizes: 1, sizesAll: 4 });
  });
});

describe("ผ้าจำลอง", () => {
  const run = (f: (S: ReverseState) => void, grav: 0 | 1 | 2, open = 0) => { const { m } = make(f), c = createCloth(m, { open, grav, ex: 0 }); c.place(); for (let i = 0; i < 60; i++) c.step(); c.normals(); return { c, m }; };
  it.each([["ตั้งต้น", () => {}, 1], ["แขวน ไม่มีข้าง", (S: ReverseState) => { S.off.gus = true; S.off.flap = true; }, 2], ["หนา 12 คงทรง", (S: ReverseState) => { S.P.D = 12; }, 0]] as [string, (S: ReverseState) => void, 0 | 1 | 2][])("%s: ไม่ระเบิด ไม่จมพื้น", (_n, f, g) => {
    const { c, m } = run(f, g); let far = 0, low = 0;
    for (let i = 0; i < c.X.length; i += 3) { far = Math.max(far, Math.abs(c.X[i]), Math.abs(c.X[i + 1]), Math.abs(c.X[i + 2])); low = Math.min(low, c.X[i + 1]); }
    expect(far).toBeLessThan(45); if (g !== 2) expect(low).toBeGreaterThan(-0.6);
    for (const s of m.seams()) for (const [id, k] of Object.entries(s.edges)) { const p = m.edge(id as "F", k!)[0][3]; expect(p === undefined || c.map3(id as "F", p[0], p[1]).every(Number.isFinite)).toBe(true); }
  });
  it("ปรับแพทเทิร์นให้กว้าง กระเป๋ากว้างตาม", () => {
    const w = (n: number) => { const { c, m } = run((S) => { S.P.W = n; }, 0), h = m.plate("F").h / 2; return c.map3("F", n / 2, h)[0] - c.map3("F", -n / 2, h)[0]; };
    expect(w(24) - w(14)).toBeGreaterThan(7);
  });
});
