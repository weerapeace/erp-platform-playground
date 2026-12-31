import { describe, expect, it } from "vitest";
import { cleanReverse, isReverse, lineLen, newReverse, reverseText, seamSig, seamSure, setFinish, switchShape, type PieceId, type PlateId, type ReverseState } from "@/lib/bag-reverse";
import { FINISH_KEYS, SHAPES, SHAPE_KEYS, type ShapeKey } from "@/lib/bag-reverse-kinds";
import { addPocket, pocketSpot, removePocket } from "@/lib/bag-reverse-pockets";
import { modelFor, reverseToProject, type ShapeModel } from "@/lib/bag-reverse-shapes";
import { createShapeCloth } from "@/lib/bag-reverse-cloth-shapes";
import { cleanProjectPieces } from "@/lib/pattern-project";
import { checkSeam, cleanSeams } from "@/lib/pattern-seams";

const make = (k: ShapeKey, f?: (S: ReverseState) => void) => { const S = newReverse(k); f?.(S); return { S, m: modelFor(() => S) }; };
const NEW = SHAPE_KEYS.filter((k) => k !== "flap");
const VARIANTS: [string, (S: ReverseState) => void][] = [
  ["ตั้งต้น", () => {}], ["ไม่มีซับ ไม่มีหู", (S) => { S.off.lin = true; S.off.hand = true; }],
  ...FINISH_KEYS.map((f): [string, (S: ReverseState) => void] => [`เก็บขอบ ${f}`, (S) => setFinish(S, f)]),
  ["เล็กสุด", (S) => { for (const k of ["W", "H", "D"] as const) S.P[k] = SHAPES[S.shape].lim[k][0]; }], ["ใหญ่สุด", (S) => { for (const k of ["W", "H", "D"] as const) S.P[k] = SHAPES[S.shape].lim[k][1]; }],
  ["มุมโค้งมาก", (S) => { S.X.r = 9; if (S.X.rt) S.X.rt = 9; if (S.X.zd) S.X.zd = 12; }], ["ทุกช่อง", (S) => { addPocket(S, "zip"); addPocket(S, "patch"); addPocket(S, "card"); }],
  ["ป่องข้าง ปากกว้าง", (S) => { if (S.shape !== "wallet") for (const id of ["F", "B", "LF", "LB"] as const) S.E[id] = { wt: 3, wb: -2, h: 1, bl: 1, r: 0.5, rt: 0.5 }; const m = modelFor(() => S); for (let i = 0; i < 4 && m.mismatches().length; i++) m.mismatches()[0].fix(); }],
];
const all = NEW.flatMap((k) => VARIANTS.map(([n, f]) => [k, n, f] as const));

describe("ทรงใหม่ 5 ทรง", () => {
  it.each(all)("%s · %s: ตะเข็บชี้ขอบจริง และกระดานรับครบยาวเท่ากันทุกคู่", (k, _n, f) => {
    const { S, m } = make(k, f); expect(m.mismatches()).toEqual([]);
    for (const s of m.seams()) for (const [id, e] of Object.entries(s.edges)) { expect([s.key, id, m.shown(id as PieceId)]).toEqual([s.key, id, true]); for (const l of m.edge(id as PieceId, e!)) expect(lineLen(l)).toBeGreaterThan(0.4); }
    for (const id of m.ids()) for (const [x, y] of m.piece(id).cut) expect(Number.isFinite(x + y)).toBe(true);
    const keys = m.seams().map((s) => s.key); expect(new Set(keys).size).toBe(keys.length);
    const out = reverseToProject(S), clean = cleanProjectPieces(out.pieces), seams = cleanSeams(out.seams, new Set(clean.map((p) => p.pid)));
    expect(clean).toHaveLength(m.ids().length); expect(seams).toHaveLength(out.seams.length);
    const shapes = new Map(clean.map((p) => [p.pid, { shape: p.shape, inner: p.inner, meta: p.edgeMeta ?? null }]));
    for (const s of seams) { const c = checkSeam(shapes, s); expect([s.id, c.status, c.la, c.lb]).toEqual([s.id, "ok", c.la, c.lb]); }
  });
  it("ขอบชิ้นหน้าทั้งวง = ข้าง + แถบซิป พอดี", () => {
    for (const k of ["box", "backpack"] as const) { const { m } = make(k); expect(lineLen(m.edge("F", "all")[0])).toBeCloseTo(lineLen(m.edge("G", "front")[0]) + lineLen(m.edge("ZF", "front")[0]), 1); }
  });
  it("ค่าเผื่อตามวิธีเก็บขอบ เส้นตัดห่างเส้นเย็บตามนั้น", () => {
    for (const k of NEW) for (const [f, a] of [["bind", 0], ["turn", 1], ["fold", 1], ["paint", 0.5]] as const) {
      const { m, S } = make(k, (q) => setFinish(q, f)), p = m.piece("F"), low = (l: number[][]) => Math.min(...l.map((q) => q[1]));
      expect([k, f, p.as]).toEqual([k, f, a]); expect(low(p.sew) - low(p.cut)).toBeCloseTo(a, 2);
      expect(m.seams().find((s) => s.key === "around")!.type).toBe(f); expect(m.shown("BN")).toBe(f === "bind"); expect(cleanReverse(S)).toEqual(S);
    }
  });
  it("พลิก = ถุงซับแยก · วิธีอื่น = ซับเย็บรวมกับตัวนอก", () => {
    const has = (f: "turn" | "paint") => make("box", (S) => setFinish(S, f)).m.seams().some((s) => s.key === "lining");
    expect(has("turn")).toBe(true); expect(has("paint")).toBe(false);
  });
});

describe("เปลี่ยนทรงกลางทาง", () => {
  it("รูป สี ขนาดที่วัดแล้ว และช่องที่เพิ่มอยู่ครบ · การยืนยันตะเข็บเริ่มใหม่", () => {
    const { S } = make("box", (q) => { q.P.W = 26; q.sure.W = true; q.col.body = "#112233"; q.shots.front = { key: "a.jpg", x: 0, y: 0, s: 1, o: 0.5 }; q.hw.lab = "metal"; addPocket(q, "zip"); q.ok.front = { by: "a", at: "b" }; q.E.F.wb = 2; });
    switchShape(S, "backpack");
    expect(S).toMatchObject({ shape: "backpack", P: { W: 26 }, sure: { W: true }, col: { body: "#112233" }, hw: { lab: "metal" }, ok: {} }); expect(S.shots.front).toBeTruthy(); expect(S.pk).toHaveLength(1); expect(S.E.F.wb).toBe(0);
    expect(cleanReverse(S)).toEqual(S);
  });
  it("ยังไม่ได้แตะขนาด = ใช้ขนาดตั้งต้นของทรงใหม่ · สลับครบทุกคู่แล้วข้อมูลยังถูก", () => {
    for (const a of SHAPE_KEYS) for (const b of SHAPE_KEYS) { const { S } = make(a); switchShape(S, b); expect([a, b, S.P, S.pk]).toEqual([a, b, SHAPES[b].P, SHAPES[b].pk]); expect(cleanReverse(S)).toEqual(S); expect(modelFor(() => S).seams().length).toBeGreaterThan(1); }
  });
});

describe("ช่องที่เพิ่มเอง", () => {
  it("เพิ่มได้ถึงเพดาน ลบได้ ไม่เลยขอบชิ้น ทุกทรงรวมซองฝาปิด", () => {
    for (const k of SHAPE_KEYS) {
      const { S, m } = make(k); S.pk = []; for (const kind of ["zip", "patch", "card", "zip", "patch", "card", "zip", "patch"] as const) expect(addPocket(S, kind)).toBeTruthy();
      expect(addPocket(S, "zip")).toBeNull(); S.pk.forEach((p, i) => { p.w = 40; p.h = 40; p.x = i % 2 ? 0.5 : -0.5; p.y = i % 3 ? 1 : 0; });
      for (const p of m.pockets()) { const s = m.plate(p.on as PlateId), h = m.piece(p.on).h; expect(Math.abs(p.cx) + p.w / 2).toBeLessThan(Math.max(s.wt, s.wb) / 2 + 0.5); expect(p.cy - p.h / 2).toBeGreaterThan(0); expect(p.cy + p.h / 2).toBeLessThan(h + 0.01); }
      const n = S.pk[0].k; removePocket(S, n); expect(S.pk.some((p) => p.k === n)).toBe(false); expect(cleanReverse(S)).toEqual(S);
    }
  });
  it("ช่องบนซับหายจากรายการเมื่อเอาซับออก แต่ค่ายังอยู่ เอาซับกลับมาแล้วได้คืน", () => {
    const { S, m } = make("tote", (q) => { addPocket(q, "patch"); q.pk[0].on = "LB"; }); expect(m.ids()).toContain("Q1"); S.off.lin = true; expect(m.ids()).not.toContain("Q1"); delete S.off.lin; expect(m.ids()).toContain("Q1");
  });
  it("ลากช่องแล้วขยับตามระยะจริง", () => { const { S, m } = make("backpack"), from = structuredClone(S), x = m.pockets()[0].cx; m.move("Q1", "mv", 2, 0, from); expect(m.pockets()[0].cx - x).toBeCloseTo(2, 1); });
  it("ช่างแก้ค่าเผื่อช่องได้ และเก็บอยู่", () => { const { S, m } = make("backpack"), s = () => m.seams().find((q) => q.key === "pk1")!; S.ok.pk1 = { by: "a", at: "2026-12-30", sig: seamSig(s()) }; S.cut.pk1 = 0.7; expect(m.piece("Q1").as).toBe(0.7); expect(seamSure(S, s())).toBe("changed"); expect(cleanReverse(S).cut.pk1).toBe(0.7); });
});

describe("ข้อมูลเก่าและข้อมูลเสีย", () => {
  it("งานเก่าที่ไม่มีช่องทรง = ซองฝาปิดเหมือนเดิม", () => { const old = JSON.parse(JSON.stringify(newReverse())); for (const k of ["shape", "X", "fin", "pk", "from"]) delete old[k]; old.off = { bind: true }; const S = cleanReverse(old); expect(isReverse(old)).toBe(true); expect(S).toMatchObject({ shape: "flap", pk: [], off: { bind: true }, fin: "turn", from: null }); });
  it("ค่าเสียถูกล้าง", () => { const S = cleanReverse({ v: 1, shape: "tote", X: { r: 999, evil: 1 }, pk: [{ k: 1, kind: "zzz", on: "XX", w: 1e9 }, { k: 1 }, { k: "a" }], from: { id: "<x>", code: "A" }, fin: "evil" }); expect(S.X.r).toBe(12); expect(S.pk).toHaveLength(1); expect(S.pk[0]).toMatchObject({ kind: "patch", on: "F", w: 40 }); expect(S.from).toBeNull(); expect(S.fin).toBe("turn"); });
  it("ข้อความประวัติบอกทรง", () => { expect(reverseText(newReverse("backpack")).reverse_shape).toContain("เป้"); });
});

describe("ผ้าจำลองของทรงใหม่", () => {
  const sim = (k: ShapeKey, grav: 0 | 1 | 2, open = 0.6, f?: (S: ReverseState) => void) => { const S = newReverse(k); f?.(S); const m = modelFor(() => S), c = createShapeCloth(m as unknown as ShapeModel, { open, grav, ex: 0 }); c.place(); for (let i = 0; i < 80; i++) c.step(); c.normals(); return { c, m, S }; };
  const cases = NEW.flatMap((k) => ([0, 1, 2] as const).map((g) => [k, g] as const));
  it.each(cases)("%s แรงโน้มถ่วง %s: ไม่ระเบิด ไม่จมพื้น ทุกขอบวางบนกระเป๋าได้", (k, g) => {
    const { c, m, S } = sim(k, g); let far = 0, low = 0; for (let i = 0; i < c.X.length; i += 3) { far = Math.max(far, Math.abs(c.X[i]), Math.abs(c.X[i + 1]), Math.abs(c.X[i + 2])); low = Math.min(low, c.X[i + 1]); }
    expect(far).toBeLessThan(Math.max(S.P.W, S.P.H) * 1.4 + 4); if (g !== 2) expect(low).toBeGreaterThan(-0.6);
    const at = (id: PieceId, x: number, y: number) => (/^Q/.test(id) ? pocketSpot(m, c.map3, id, x, y) : c.map3(id, x, y));
    for (const s of m.seams()) for (const [id, e] of Object.entries(s.edges)) for (const l of m.edge(id as PieceId, e!)) for (const p of l) expect(at(id as PieceId, p[0], p[1]).every(Number.isFinite)).toBe(true);
    for (const id of m.ids()) expect(at(id, ...m.anchor(id)).every(Number.isFinite)).toBe(true);
  });
  it("ขอบที่เย็บติดกันอยู่ที่เดียวกันบนกระเป๋า", () => {
    const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const k of ["box", "backpack", "tote"] as const) {
      const { c, m } = sim(k, 1), f = m.edge("F", "side")[0], g = m.edge("G", "front")[0]; expect(d(c.map3("F", ...f[0]), c.map3("G", ...g[0]))).toBeLessThan(1.2); expect(d(c.map3("F", 0, 0), c.map3("G", ...g[30]))).toBeLessThan(1.5);
      if (k !== "tote") { const z = m.edge("ZF", "front")[0], t = m.edge("F", "top")[0]; expect(d(c.map3("ZF", ...z[0]), c.map3("F", ...t[0]))).toBeLessThan(1.2); expect(d(c.map3("ZF", ...z[24]), c.map3("G", ...g[60]))).toBeLessThan(1.2); }
    }
  });
  it("กระบอกนอน: หัวท้ายกลมพอดีรอบตัว ตั้งแล้วยังกลม และขอบหัวท้ายติดตัวหน้าตัวหลัง", () => {
    const { c, m, S } = sim("barrel", 0), R = (m as unknown as ShapeModel).disc(), d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); expect(2 * R).toBeCloseTo(S.P.H, 1);
    const mid = c.map3("F", 0, m.plate("F").h / 2), back = c.map3("B", 0, m.plate("B").h / 2); expect(mid[2] - back[2]).toBeGreaterThan(R * 1.6); expect(mid[2] - back[2]).toBeLessThan(R * 2.4); expect(c.map3("F", 0, m.plate("F").h)[1]).toBeGreaterThan(R * 1.6);
    expect(d(c.map3("G", 0, 2 * R), c.map3("F", -S.P.W / 2, m.plate("F").h / 2))).toBeLessThan(1.5); expect(d(c.map3("G", 0, 0), c.map3("B", -S.P.W / 2, m.plate("B").h / 2))).toBeLessThan(1.5); expect(m.count("G")).toBe(2); expect(m.count("HD")).toBe(2);
  });
  it("ซับที่ปรับแยก: ใหญ่กว่า = ย่นเข้าใน · เตี้ยกว่า = ก้นซับลอย · เท่ากัน = ภาพเดิม", () => {
    const deep = (f?: (S: ReverseState) => void) => { const { c, m } = sim("tote", 1, 0.6, (S) => { S.link.F = false; f?.(S); }), l = c.lin(false), n = c.sR; void n; let dip = 0; for (let j = 4; j < 33; j++) for (let i = 4; i < 27; i++) { const k = (j * 31 + i) * 3, p = l(i, j); dip = Math.max(dip, Math.hypot(p[0] - c.X[k], p[1] - c.X[k + 1], p[2] - c.X[k + 2])); } return { dip, low: l(15, 0)[1] - c.X[15 * 3 + 1], m }; };
    const same = deep(), big = deep((S) => { S.E.LF.wt = 6; S.E.LF.wb = 6; }), short = deep((S) => { S.E.LF.h = -4; }); expect(same.dip).toBeCloseTo(0.2, 3); expect(big.dip).toBeGreaterThan(0.9); expect(short.low).toBeGreaterThan(3);
  });
  it("กระเป๋าสตางค์พับปิดและกางออกได้จริง", () => { const x = (o: number) => { const { c, S } = sim("wallet", 1, o); return c.map3("F", S.P.W - 0.5, 4); }; expect(x(1)[0]).toBeGreaterThan(9.5); expect(x(0)[0]).toBeLessThan(1.5); expect(x(0)[2]).toBeGreaterThan(8.5); });
});
