/** ช่องชนิดใหม่ + จัดข้างในแบบกดครั้งเดียว (lib/bag-reverse-pockets) */
import { describe, expect, it } from "vitest";
import { cleanReverse, newReverse, type ReverseState } from "@/lib/bag-reverse";
import { POCKET_NAME, SHAPE_KEYS, type PocketKind } from "@/lib/bag-reverse-kinds";
import { PRESETS, addPocket, applyInside, dropPreset, flapDrop, insideHosts, insideSets, isFlapPiece, presetFits, removePocket, setPocketKind, type PocketModel } from "@/lib/bag-reverse-pockets";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";

const start = (shape: ReverseState["shape"]) => { const S = newReverse(shape); S.pk = []; return { S, m: modelFor(() => S) as PocketModel }; };
describe("ช่องชนิดใหม่", () => {
  for (const shape of SHAPE_KEYS) for (const kind of Object.keys(POCKET_NAME) as PocketKind[]) it(`${shape} ${kind}: มีตะเข็บ ส่งเข้ากระดานได้ และเก็บแล้วเหมือนเดิม`, () => {
    const { S, m } = start(shape), id = addPocket(S, kind)!; expect(m.shown(id)).toBe(true);
    const own = m.seams().filter((s) => s.key.startsWith("pk1")); expect(own.length).toBe(kind === "zip" || kind === "flap" ? 2 : 1);
    for (const s of own) { expect(s.how.every((x) => x && !/undefined|NaN/.test(x))).toBe(true); expect(s.cut.every((x) => !/undefined|NaN/.test(x))).toBe(true); for (const [p, e] of Object.entries(s.edges)) for (const l of m.edge(p as never, e as never)) for (const q of l) expect(q.every(Number.isFinite)).toBe(true); }
    const out = reverseToProject(S, [], 0), pids = out.pieces.map((p) => p.pid); expect(new Set(pids).size).toBe(pids.length); expect(pids.filter((p) => /[QW]1$/.test(p)).length).toBe(kind === "flap" ? 2 : 1);
    for (const s of out.seams) for (const e of [s.a, s.b]) { const p = out.pieces.find((q) => q.pid === e.pid)!; expect(p).toBeTruthy(); if ("inner" in e && e.inner) expect(p.inner?.some((l) => l.id === e.inner)).toBe(true); }
    expect(cleanReverse(JSON.parse(JSON.stringify(S))).pk).toEqual(S.pk);
  });
  it("ช่องมีฝา: ฝาเป็นชิ้นที่สอง ตัด 2 ชิ้น หายไปเมื่อเปลี่ยนชนิด", () => {
    const { S, m } = start("box"); addPocket(S, "flap"); const w = m.ids().find(isFlapPiece)!; expect(m.count(w)).toBe(2); expect(m.piece(w).h).toBe(flapDrop(m.pockets()[0].h));
    setPocketKind(S, 1, "patch"); expect(m.ids().some(isFlapPiece)).toBe(false); expect(m.shown(w)).toBe(false);
  });
  it("ช่องยางยืดตัดกว้างกว่าช่องสำเร็จ · ช่องแบ่งมีเส้นแบ่งครบ", () => {
    const { S, m } = start("tote"); addPocket(S, "elastic"); expect(m.piece("Q1").w).toBeGreaterThan(m.pockets()[0].w * 1.3);
    setPocketKind(S, 1, "pen"); S.pk[0].n = 4; expect(m.marks("Q1")).toHaveLength(3); expect(reverseToProject(S, [], 0).pieces.find((p) => /Q1$/.test(p.pid))!.inner).toHaveLength(3);
  });
});
describe("จัดข้างใน", () => {
  it("ของสำเร็จทุกแบบวางในชิ้นได้ทุกทรง", () => { for (const shape of SHAPE_KEYS) for (const d of PRESETS) { const { S, m } = start(shape), on = insideHosts(m)[0] ?? m.hosts[0], r = dropPreset(S, m, d, on)!, p = m.pockets()[0], H = m.piece(on).h; expect(r.tight).toBe(false); expect(p.cy - p.h / 2).toBeGreaterThanOrEqual(0); expect(p.cy + p.h / 2).toBeLessThanOrEqual(H); } });
  it("ใส่สองช่องไม่ทับกันเมื่อมีที่พอ", () => { const { S, m } = start("tote"), on = insideHosts(m)[0]; dropPreset(S, m, PRESETS[0], on); expect(dropPreset(S, m, PRESETS[2], on)!.tight).toBe(false); });
  it("ชุดสำเร็จแทนของเดิมข้างใน แต่ไม่แตะช่องข้างนอก", () => {
    for (const shape of SHAPE_KEYS) for (const set of insideSets(start(shape).m)) { const { S, m } = start(shape); if (!insideHosts(m).length) continue; addPocket(S, "patch"); S.pk[0].on = m.hosts.find((h) => !insideHosts(m).includes(h))!; const out = S.pk[0].on, r = applyInside(S, m, set.key); expect(r.added + r.skipped.length).toBe(set.back.length + set.front.length); expect(r.added).toBeGreaterThan(0); applyInside(S, m, set.key); expect(S.pk.length).toBe(1 + r.added); expect(S.pk[0].on).toBe(out); }
  });
  it("ของขนาดตายตัวที่ใส่ไม่ลงถูกปิด ไม่ย่อจนใช้ไม่ได้", () => { const { m } = start("wallet"), fit = (k: string) => presetFits(m, PRESETS.find((d) => d.key === k)!, "IN"); expect(fit("laptop")).toBe(false); expect(fit("phone")).toBe(false); expect(fit("cards")).toBe(true); expect(insideSets(m).map((s) => s.key)).toEqual(["slim", "coin"]); });
  it("กระเป๋าสตางค์: ชุดบัตรลงครบสองฝั่ง", () => { const { S, m } = start("wallet"); expect(applyInside(S, m, "slim")).toEqual({ added: 2, skipped: [] }); expect(applyInside(S, m, "coin")).toEqual({ added: 2, skipped: [] }); });
  it("เอาช่องออกแล้วค่าเผื่อของฝาหายด้วย", () => { const { S } = start("box"); addPocket(S, "flap"); S.cut.pk1f = 1.2; removePocket(S, 1); expect(S.cut.pk1f).toBeUndefined(); });
});
