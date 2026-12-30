import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanReverse, newReverse } from "@/lib/bag-reverse";
import { modelFor, reverseToProject } from "@/lib/bag-reverse-shapes";
import { SHAPES, SHAPE_KEYS } from "@/lib/bag-reverse-kinds";
import { ADD_SETS } from "@/lib/bag-reverse-addons";
import { stepsFor } from "@/lib/bag-reverse-steps";
import { SKINS } from "@/lib/surface-skins";
import { TEMPLATES, TPL_GROUP, findTemplates, makeTemplate, startFrom, type TplGroup } from "@/lib/bag-reverse-templates";

describe("แม่แบบกระเป๋า", () => {
  it("ชื่อไม่ซ้ำ ครบทุกหมวดและทุกทรง", () => {
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length); for (const i of [0, 1]) expect(new Set(TEMPLATES.map((t) => t.name[i])).size).toBe(TEMPLATES.length);
    for (const g of Object.keys(TPL_GROUP)) expect(findTemplates("", g as TplGroup).length).toBeGreaterThan(2); for (const k of SHAPE_KEYS) expect(TEMPLATES.some((t) => t.shape === k)).toBe(true);
  });
  it.each(TEMPLATES.map((t) => [t.key, t] as const))("%s: ค่าอยู่ในช่วง ของครบ ส่งกระดานได้", (_k, t) => {
    const S = makeTemplate(t), d = SHAPES[t.shape]; for (const [k, v] of Object.entries(t.P)) { expect([k, S.P[k as "W"]]).toEqual([k, v]); expect(d.sizes).toContain(k); }
    for (const [k, v] of Object.entries(t.X ?? {})) expect([k, S.X[k as "r"]]).toEqual([k, v]); for (const [k, v] of Object.entries(t.hw ?? {})) expect([k, S.hw[k as "zip"]]).toEqual([k, v]); for (const [k, v] of Object.entries(t.hz ?? {})) expect([k, S.hz[k as "zipL"]]).toEqual([k, v]);
    if (t.tex) expect(SKINS.some((s) => s.key === t.tex)).toBe(true); for (const s of t.sets ?? []) expect(ADD_SETS.some((q) => q.key === s)).toBe(true);
    const m = modelFor(() => S); expect(m.pockets().length).toBe(t.pk ? t.pk.length : d.pk.length); expect(m.addons().length).toBe(S.ad.length); expect(S.ad.length).toBeGreaterThanOrEqual(t.ad?.length ?? 0);
    for (const p of m.pockets()) { const w = S.pk.find((q) => q.k === p.k)!; expect([t.key, p.k, Math.round(p.w * 10)]).toEqual([t.key, p.k, Math.round(w.w * 10)]); }
    expect(cleanReverse(S)).toEqual(S); expect(reverseToProject(S).pieces.length).toBeGreaterThan(1); expect(stepsFor(m).length).toBeGreaterThan(3);
    expect(existsSync(`public/bag-templates/${t.key}.webp`), `ยังไม่มีรูปของ ${t.key}`).toBe(true);
  });
  it("ค้นได้ทั้งไทยและอังกฤษ", () => { expect(findTemplates("คาดเอว").map((t) => t.key)).toEqual(["belt"]); expect(findTemplates("DUFFLE").length).toBeGreaterThan(1); expect(findTemplates("ไม่มีแน่")).toEqual([]); });
  it("เริ่มจากใบอื่น: รูปและรุ่นของงานนี้อยู่ครบ การยืนยันเริ่มใหม่", () => {
    const S = newReverse("box"); S.shots.front = { key: "a.jpg", x: 0, y: 0, s: 1, o: 0.5 }; S.text = "MY"; const src = makeTemplate(TEMPLATES[0]); src.ok.front = { by: "a", at: "b" }; src.sure.W = true;
    const n = startFrom(S, src); expect(n).toMatchObject({ text: "MY", P: src.P, ok: {}, sure: {} }); expect(n.shots.front?.key).toBe("a.jpg"); expect(src.ok.front).toBeTruthy();
  });
});
