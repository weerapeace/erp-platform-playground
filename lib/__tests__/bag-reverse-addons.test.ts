import { describe, expect, it } from "vitest";
import { ADD_KINDS, MAX_ADDONS } from "@/lib/bag-reverse-addon-kinds";
import { ADD_SETS, addHosts, addNew, addonMarks, addonOf, addonRows, cloneAddon, cornersAddon, mirrorAddon, rehostAddons, removeAddon, restoreAddon, rowAddon } from "@/lib/bag-reverse-addons";
import { cleanReverse, newReverse, switchShape } from "@/lib/bag-reverse";
import { SHAPE_KEYS } from "@/lib/bag-reverse-kinds";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";
import { autoSteps, buildAt, stepsFor } from "@/lib/bag-reverse-steps";

describe("อะไหล่ที่วางเอง", () => {
  it("วางได้ทุกชนิดทุกทรง ผ่านตัวตรวจได้ค่าเดิม และแพทเทิร์นยังส่งออกได้", () => {
    for (const s of SHAPE_KEYS) { const S = newReverse(s), m = modelFor(() => S); ADD_KINDS.forEach((k) => { const id = addNew(S, m, k); expect(id, `${s} ${k}`).toBeTruthy(); expect(addHosts(m)).toContain(addonOf(S, id)!.on); }); expect(m.addons()).toHaveLength(ADD_KINDS.length); expect(cleanReverse(JSON.parse(JSON.stringify(S))).ad).toEqual(S.ad.filter((a) => a.kind !== "model")); expect(addonMarks(m)).toHaveLength(ADD_KINDS.length); const p = reverseToProject(S); expect(p.pieces.length).toBeGreaterThan(1); for (const x of p.pieces) expect((x.inner ?? []).length).toBeLessThanOrEqual(40); }
  });
  it("ทำซ้ำ อีกข้าง สี่มุม แถว ลบ คืน และไม่เกินจำนวนสูงสุด", () => {
    const S = newReverse("box"), m = modelFor(() => S); addNew(S, m, "rivet", "F", [-8, 5]); const a = S.ad[0]; mirrorAddon(S, a.k); expect(S.ad[1].x).toBeCloseTo(-a.x); cloneAddon(S, a.k, { y: 0.9 }); expect(S.ad).toHaveLength(3);
    const old = { ...S.ad[1] }; removeAddon(S, old.k); restoreAddon(S, old); expect(S.ad.map((x) => x.k)).toEqual([...S.ad.map((x) => x.k)].sort((p, q) => p - q));
    S.ad = [a]; cornersAddon(S, a.k); expect(S.ad).toHaveLength(4); S.ad = [a]; rowAddon(S, m, a.k, 6); expect(S.ad).toHaveLength(6); for (let i = 0; i < 90; i++) cloneAddon(S, a.k, {}); expect(S.ad.length).toBe(MAX_ADDONS); expect(addonRows(m).reduce((n, r) => n + r.n, 0)).toBe(MAX_ADDONS);
  });
  it("ชุดสำเร็จทุกชุดวางได้ในทรงที่รองรับ", () => { for (const s of SHAPE_KEYS) for (const q of ADD_SETS) { const S = newReverse(s), m = modelFor(() => S); if (q.need && !m.ids().includes(q.need)) continue; q.make(S, m); expect(m.addons().length, `${s} ${q.key}`).toBeGreaterThan(0); expect(m.addons().length).toBe(S.ad.length); } });
  it("ขั้นตอนทำงานได้ขั้นติดอะไหล่เอง และจบแล้วทุกชิ้นอยู่ครบ", () => { for (const s of SHAPE_KEYS) { const S = newReverse(s), m = modelFor(() => S), n = autoSteps(m).length; addNew(S, m, "rivet"); addNew(S, m, "strip"); const l = stepsFor(m); expect(l.length, s).toBeGreaterThan(n); expect(l.some((x) => /^ad(set|sew)_/.test(x.key)), s).toBe(true); expect(buildAt(m, l, l.length - 1, 0, 0).hide.size).toBe(0); expect(l.findIndex((x) => /^ad/.test(x.key))).toBeLessThan(l.length - 1); } });
  it("เปลี่ยนทรงแล้วอะไหล่ไม่หาย และขยะไม่ผ่าน", () => { const S = newReverse("box"), m = modelFor(() => S); for (const h of addHosts(m)) addNew(S, m, "snap", h, [0, 2]); const n = S.ad.length; for (const s of SHAPE_KEYS) { switchShape(S, s); rehostAddons(S, modelFor(() => S)); expect(S.ad).toHaveLength(n); expect(modelFor(() => S).addons(), s).toHaveLength(n); } const bad = cleanReverse({ ...newReverse("box"), ad: [{ k: 1, kind: "constructor", on: "F" }, { k: 2, kind: "rivet", on: "toString" }, 5, null, { k: 3, kind: "rivet", on: "F", x: 1e9, w: "x", col: "red" }] } as never); expect(bad.ad.length).toBeLessThanOrEqual(1); for (const x of bad.ad) { expect(Math.abs(x.x)).toBeLessThanOrEqual(0.5); expect(x.col).toBeUndefined(); } });
});
