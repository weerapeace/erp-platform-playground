/** เมนูคลิกขวาของงานแกะแพทเทิร์น: กดทุกคำสั่งกับทุกชิ้นในทุกทรง แล้วแบบต้องยังใช้ได้ */
import { describe, expect, it } from "vitest";
import { menuFor, type MenuCtx, type Target } from "@/components/bag-reverse/right-click";
import type { ContextMenuItem as Item } from "@/components/context-menu";
import { cleanReverse, newReverse, type PartId, type ReverseState } from "@/lib/bag-reverse";
import { SHAPES, type ShapeKey } from "@/lib/bag-reverse-kinds";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";

function setup(shape: ShapeKey, canEdit = true) {
  const box = { S: newReverse(shape) as ReverseState, edits: 0, picked: [] as PartId[], back: null as null | (() => void) }, m = modelFor(() => box.S), no = () => {};
  const ctx = (): MenuCtx => ({ S: box.S, m, t: (a) => a, canEdit, userName: "ช่าง", sel: null, seamOpen: null, zips: { get: () => 0, set: () => {} }, change: (fn) => { box.edits++; box.S = structuredClone(box.S); fn(box.S); }, pick: (id) => box.picked.push(id), seam: no, clear: no, undoToast: (_, f) => { box.back = f; },
    view: { grav: 1, setGrav: no, ex: 0, setEx: no, lining: false, setLining: no, turns: [{ key: "a", name: "หน้า", go: no }] }, undo: null, redo: null });
  return { box, m, open: (q: Target) => menuFor(ctx(), q).items };
}
const flat = (l: Item[], path = ""): { path: string; run: () => void }[] => l.flatMap((i) => i.type === "divider" || i.type === "section" || ("disabled" in i && i.disabled) ? [] : i.type === "submenu" ? flat(i.items ?? [], `${path}${i.key}/`) : "onSelect" in i && i.onSelect ? [{ path: path + i.key, run: i.onSelect }] : []);
const valid = (S: ReverseState, m: ReturnType<typeof modelFor>) => { expect(cleanReverse(S)).toEqual(S); expect(m.mismatches()).toEqual([]); for (const id of m.ids()) for (const p of m.piece(id).cut) expect(p.every(Number.isFinite)).toBe(true); expect(reverseToProject(S)).toBeTruthy(); };

describe.each(Object.keys(SHAPES) as ShapeKey[])("เมนูคลิกขวา ทรง %s", (shape) => {
  it("กดทุกคำสั่งแล้วแบบยังใช้ได้", () => {
    const first = setup(shape), targets: Target[] = [{}, { id: "TR" }, ...first.m.ids().map((id) => ({ id, at: [2, 5] as [number, number] })), ...first.m.seams().map((s) => ({ seam: s.key }))];
    for (const q of targets) for (const { path } of flat(first.open(q))) { const w = setup(shape), hit = flat(w.open(q)).find((x) => x.path === path)!; hit.run(); valid(w.box.S, w.m); w.box.back?.(); valid(w.box.S, w.m); }
  });
  it("เพิ่มช่องตรงจุดที่คลิก แล้วสั่งช่องได้ครบ", () => {
    const w = setup(shape), on = w.m.hosts[0]; w.box.S.pk = []; flat(w.open({ id: on, at: [2, 6] })).find((x) => x.path === "add/add-patch")!.run();
    const p = w.box.S.pk[0], id = w.box.picked[0]; expect(p.on).toBe(on); expect(w.m.pockets()[0].cx).toBeGreaterThan(0); expect(id).toBe("Q1");
    for (const { path } of flat(w.open({ id }))) { const S = w.box.S; w.box.back = null; flat(w.open({ id })).find((x) => x.path === path)!.run(); valid(w.box.S, w.m); if (path === "dup") expect(w.box.S.pk).toHaveLength(2); if (path === "del") { expect(w.box.S.pk).toHaveLength(0); w.box.back!(); expect(w.box.S).toEqual(S); } w.box.S = S; }
  });
  it("ดูอย่างเดียว = ไม่มีคำสั่งที่แก้แบบ", () => {
    const w = setup(shape, false); for (const q of [{}, ...w.m.ids().map((id) => ({ id, at: [0, 5] as [number, number] })), ...w.m.seams().map((s) => ({ seam: s.key }))]) for (const x of flat(w.open(q))) x.run(); expect(w.box.edits).toBe(0);
  });
});
