import { describe, expect, it } from "vitest";
import { newReverse } from "@/lib/bag-reverse";
import { SHAPE_KEYS } from "@/lib/bag-reverse-kinds";
import { modelFor } from "@/lib/bag-reverse-shapes";
import { addNew } from "@/lib/bag-reverse-addons";
import { costSlots, fitsSlot, sendPlan, slotCosts, type Board, type CostMat } from "@/lib/bag-reverse-send";
import { openTrims, trimRows } from "@/lib/pattern-trims";
const none: Board = { pieces: [], seams: [], trims: [] };
const cloth: CostMat = { id: "c1", name: "ไนลอน", group: "ผ้า", calc: "area_face" }, zip: CostMat = { id: "z1", name: "ซิป #5", group: "ซิป", calc: "length" }, pc: CostMat = { id: "p1", name: "ห่วง", group: "อะไหล่", calc: "count" };
const pickAll = (S: ReturnType<typeof newReverse>, b = none) => Object.fromEntries(costSlots(S, b).flatMap((s) => { const m = [cloth, zip, pc].find((q) => fitsSlot(s, q)); return m ? [[s.key, m]] : []; }));
describe("ส่งวัสดุเข้าตีราคา", () => {
  it("ทุกทรง: ผ้าครบทุกชิ้น · ซิปหลักนับเส้นเดียวและไม่ค้างว่ายังไม่เลือก", () => {
    for (const shape of SHAPE_KEYS) {
      const S = newReverse(shape), p = sendPlan(S, none, pickAll(S)), len = modelFor(() => S).supplies().find((s) => s.slot === "zip")?.len;
      expect(p.pieces.every((q) => q.mats?.[0]?.id === "c1"), shape).toBe(true);
      const rows = trimRows(p.trims, p.pieces, p.seams); expect(rows.some((r) => r.gone), shape).toBe(false);
      if (len) { const z = rows.filter((r) => r.trim.id === "rv_zip"); expect(z).toHaveLength(1); expect(Math.abs(z[0].total - len), `${shape} ${z[0].total} ${len}`).toBeLessThan(0.2); const o = openTrims(p.trims, p.pieces, p.seams); expect(o.edges.length + o.slits.length, shape).toBe(0); }
    }
  });
  it("ของที่เลือกไว้บนกระดานไม่ถูกทับ · ส่งซ้ำอัปเดตจำนวน · แถวที่เพิ่มเองอยู่ครบ", () => {
    const S = newReverse("box"), m = modelFor(() => S); addNew(S, m, "dring"); const one = sendPlan(S, none, pickAll(S)), ad = one.trims.find((t) => t.id.startsWith("rv_ad_"))!; expect(ad.qty).toBe(1);
    addNew(S, m, "dring"); const board: Board = { pieces: one.pieces, seams: one.seams, trims: [...one.trims, { id: "mine", mat: { id: "x", name: "ของฉัน", mode: "count" }, qty: 3 }] };
    expect(costSlots(S, board).every((s) => s.has)).toBe(true);
    const two = sendPlan(S, board, Object.fromEntries(costSlots(S, board).map((s) => [s.key, { ...(s.use === "cloth" ? cloth : pc), id: "new" }])));
    expect(two.trims.find((t) => t.id === ad.id)).toMatchObject({ qty: 2, mat: { id: "p1" } }); expect(two.trims.some((t) => t.id === "mine")).toBe(true); expect(two.pieces[0].mats![0].id).toBe("c1");
  });
  it("กุ๊น: ตัดเอง = ไม่มีแถวอะไหล่ (อยู่ในชิ้นตัด) · เทปสำเร็จ = มีแถวตามยาว", () => {
    const S = newReverse("flap"); expect(costSlots(S, none).some((s) => s.key === "bind")).toBe(false); S.mat.bind = { id: "b", code: "B", name: "เทป", image: null };
    const p = sendPlan(S, none, pickAll(S)), r = trimRows(p.trims, p.pieces, p.seams).find((q) => q.trim.id === "rv_bind")!, len = modelFor(() => S).supplies().find((s) => s.slot === "bind")!.len!; expect(p.pieces.some((q) => q.pid === "rv_BN")).toBe(false); expect(r.total).toBeGreaterThanOrEqual(len - 0.2);
  });
  it("ไม่เลือกวัสดุ = ส่งชิ้นตามเดิม ไม่มีแถวใหม่ · วัสดุผิดชนิดใช้ไม่ได้", () => {
    const S = newReverse("tote"), p = sendPlan(S, none, {}); expect(p.trims).toHaveLength(0); expect(p.pieces.some((q) => q.mats)).toBe(false);
    const s = costSlots(S, none)[0]; expect(fitsSlot(s, zip)).toBe(false); expect(fitsSlot(s, cloth)).toBe(true);
  });
  it("ต้นทุนโดยประมาณใช้สูตรตีราคา", () => {
    const S = newReverse("pouch"), items = new Map([["c1", { id: "c1", name: "ไนลอน", price_per_unit: 100, uom: "หลา", face_width_cm: 140, width_cm: null, length_cm: null, group_name: "ผ้า", group_code: "fabric", calc_method: "area_face", loss_percent: 5, divisor: 90, uom_default: "หลา" }]]);
    const c = slotCosts(S, none, pickAll(S), items); expect(c.outer!).toBeGreaterThan(0); expect(c.zip ?? null).toBeNull();
  });
});
