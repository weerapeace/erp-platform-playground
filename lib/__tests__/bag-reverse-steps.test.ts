import { describe, expect, it } from "vitest";
import { cleanReverse, newReverse, setFinish, switchShape, type PartId } from "@/lib/bag-reverse";
import { SHAPE_KEYS } from "@/lib/bag-reverse-kinds";
import { addPocket } from "@/lib/bag-reverse-pockets";
import { modelFor } from "@/lib/bag-reverse-shapes";
import { addStep, autoSteps, buildAt, cleanSteps, editStep, hideStep, moveStep, removeStep, stepsFor, stepsTouched } from "@/lib/bag-reverse-steps";

describe("ขั้นตอนการทำ", () => {
  it("ทุกทรงได้ขั้นครบทุกตะเข็บ เริ่มที่ตัด จบที่ตรวจ และรหัสไม่ซ้ำ", () => {
    for (const k of SHAPE_KEYS) { const S = newReverse(k), m = modelFor(() => S), l = stepsFor(m), keys = l.map((s) => s.key); expect(keys[0]).toBe("cut"); expect(keys.at(-1)).toBe("finish"); expect(new Set(keys).size).toBe(keys.length); for (const s of m.seams()) expect(keys).toContain(s.key); expect(l.every((s) => s.ops.length > 0)).toBe(true); }
  });
  it("เปลี่ยนวิธีเก็บขอบแล้วท่าเปลี่ยนตาม", () => {
    const S = newReverse("box"), m = modelFor(() => S), ops = () => stepsFor(m).find((s) => s.key === "around")!.ops;
    setFinish(S, "bind"); expect(ops()).toContain("bind"); setFinish(S, "paint"); expect(ops()).toEqual(expect.arrayContaining(["trim", "paint"])); expect(stepsFor(m).some((s) => s.key === "turn")).toBe(false); setFinish(S, "turn"); expect(stepsFor(m).some((s) => s.key === "turn")).toBe(true);
  });
  it("Tote พลิกก่อนใส่ซับและเก็บปาก", () => { const S = newReverse("tote"), k = stepsFor(modelFor(() => S)).map((s) => s.key); expect(k.indexOf("turn")).toBeGreaterThan(k.indexOf("around")); expect(k.indexOf("turn")).toBeLessThan(k.indexOf("mouth")); });
  it("สลับ ซ่อน แก้ชื่อ เพิ่ม ลบ แล้วผ่านตัวตรวจได้ค่าเดิม", () => {
    const S = newReverse("tote"), m = modelFor(() => S), first = stepsFor(m).map((s) => s.key); expect(stepsTouched(S)).toBe(false);
    moveStep(S, m, 2, 1); expect(stepsFor(m, true)[1].key).toBe(first[2]);
    hideStep(S, "label", true); expect(stepsFor(m).some((s) => s.key === "label")).toBe(false); expect(stepsFor(m, true).some((s) => s.key === "label")).toBe(true);
    editStep(S, "around", { t: "เย็บหลัง", n: "ระวังมุม", m: 4, ops: ["lay", "sew"] }); const k = addStep(S, m, "รีดผ้ากาว", ["iron"], "cut")!; expect(stepsFor(m, true)[1].key).toBe(k);
    const C = cleanReverse(JSON.parse(JSON.stringify(S))); expect(C.st).toEqual(S.st); const a = stepsFor(modelFor(() => C)).find((s) => s.key === "around")!; expect([a.title[0], a.note, a.min, a.ops.length]).toEqual(["เย็บหลัง", "ระวังมุม", 4, 2]);
    removeStep(S, k); expect(stepsFor(m, true).some((s) => s.key === k)).toBe(false); editStep(S, "around", { t: "", n: "", m: undefined, ops: [] }); expect(S.st.e.around).toBeUndefined();
  });
  it("เพิ่มช่องหลังจัดลำดับไว้แล้ว ขั้นของช่องแทรกตามที่ควรอยู่ ไม่ไปท้ายสุด", () => {
    const S = newReverse("box"), m = modelFor(() => S); moveStep(S, m, 1, 2); addPocket(S, "patch"); const k = stepsFor(m).map((s) => s.key), auto = autoSteps(m).map((s) => s.key), pk = k.find((q) => q.startsWith("pk"))!; expect(pk).toBeTruthy(); expect(k.at(-1)).toBe("finish"); expect(k.indexOf(pk)).toBeLessThan(auto.length - 1);
  });
  it("ขยะจากภายนอกไม่ผ่าน", () => { expect(cleanSteps({ o: ["ok", 5, "<b>", "ok"], x: "no", e: { "a b": { t: "x" }, front: { ops: ["sew", "rm"], m: 1e9 } }, c: [{ k: "zzz", t: "x", ops: ["sew"] }, { k: "own1", t: "ดี", ops: ["sew"] }] })).toEqual({ o: ["ok"], x: [], e: { front: { ops: ["sew"], m: 999 } }, c: [{ k: "own1", t: "ดี", ops: ["sew"] }] }); });
  it("ประกอบทีละขั้น: ก่อนถึงคิวซ่อน ถึงคิวลอยเข้า จบแล้วอยู่ที่ และจบทุกขั้นไม่มีชิ้นตกหล่น", () => {
    for (const shape of SHAPE_KEYS) {
      const S = newReverse(shape), m = modelFor(() => S), l = stepsFor(m); let hidden = Infinity;
      l.forEach((s, i) => { if (s.kind !== "seam") return; const b = buildAt(m, l, i, s.ops.length - 1, 1); expect(b.hide.size).toBeLessThanOrEqual(hidden); hidden = b.hide.size; for (const id of s.ids) if (id !== "TR") { expect(b.hide.has(id)).toBe(false); const a = b.at.get(id)!; expect(a.far === 0 || a.rep !== "F").toBe(true); } });
      expect(hidden, shape).toBe(0); const e = buildAt(m, l, l.length - 1, 0, 0); expect(e.hide.size).toBe(0);
    }
    for (const shape of SHAPE_KEYS) { const S = newReverse(shape), m = modelFor(() => S), l = stepsFor(m), spot = (b: ReturnType<typeof buildAt>, id: PartId) => { const a = b.at.get(id)!, v: Record<string, number> = {}; v[a.rep] = a.far; if (a.to) v[a.to] = (v[a.to] ?? 0) + a.near!; return Object.entries(v).filter(([, x]) => x > 1e-6).map(([k, x]) => `${k}${x.toFixed(3)}`).sort().join(); };
      for (let i = 1; i < l.length - 1; i++) { if (l[i].kind !== "seam" || l[i + 1].kind !== "seam") continue; const a = buildAt(m, l, i, l[i].ops.length - 1, 1), b = buildAt(m, l, i + 1, 0, 0); for (const id of a.at.keys()) if (id !== "TR") expect(spot(b, id), `${shape} ${l[i].key} ${id}`).toBe(spot(a, id)); } }
    const S = newReverse("box"), m = modelFor(() => S), l = stepsFor(m), i = l.findIndex((s) => s.key === "front"), a = buildAt(m, l, i, 0, 0), far = [...a.at.values()].map((v) => v.far); expect(Math.max(...far)).toBeGreaterThan(0.5); expect(buildAt(m, l, i, 2, 0.5).seam?.key).toBe("front");
  });
  it("เปลี่ยนทรงแล้วลำดับที่จัดไว้เริ่มใหม่ แต่ขั้นที่เพิ่มเองอยู่", () => { const S = newReverse("tote"), m = modelFor(() => S); addStep(S, m, "รีด", ["iron"], "cut"); switchShape(S, "box"); expect(S.st.o).toEqual([]); expect(S.st.c).toHaveLength(1); });
});
