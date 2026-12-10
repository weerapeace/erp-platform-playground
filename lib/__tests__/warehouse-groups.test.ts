import { describe, expect, it } from "vitest";
import { rotatePieces, groupBBox } from "@/lib/warehouse-layout";
import { planToGroup, planEntry, shopPlanIdOf } from "@/lib/warehouse-library";
import type { PlanItem } from "@/lib/shop-planner";

const pi = (x: Partial<PlanItem>): PlanItem => ({ id: "p", cat: "table-center", name: "โต๊ะโชว์กลางร้าน", w: 120, d: 60, h: 75, elev: 0, x: 100, y: 100, rot: 0, color: "#ffffff", price: 0, ...x } as PlanItem);

describe("แผนร้านทั้งชุด → กลุ่มวัตถุ (รอบ 2b)", () => {
  it("ซม./จุดกลาง/องศา → ม./มุมซ้ายบน/×90 · กรอบเริ่มที่ 0,0", () => {
    const g = planToGroup({ id: "abc", name: "สาขา 1", data: { items: [pi({ x: 100, y: 100 }), pi({ id: "q", x: 300, y: 200, rot: 90 })] } })!;
    expect(g.src).toBe("shop_plan:abc");
    expect(g.label).toBe("แผนร้าน: สาขา 1");
    const [a, b] = g.pieces;
    expect(a).toMatchObject({ kind: "shop", ref: "table-center", pos_x: 0, pos_y: 0, width: 1.2, depth: 0.6, rot: 0, label: "" });
    // หมุน 90 = กรอบสลับ (ลึก 1.2 กว้าง 0.6) จุดกลาง (3, 2)
    expect(b).toMatchObject({ width: 0.6, depth: 1.2, rot: 1 });
    expect(b.pos_x + b.width / 2 - (a.pos_x + a.width / 2)).toBeCloseTo(2);
    expect(g.w).toBeCloseTo(groupBBox(g.pieces).w);
    expect(g.pieces.every((p) => p.color === "#FFFFFF")).toBe(true);
  });
  it("ไฟ/ถังดับเพลิง = ชิ้นจริงของคลัง 3D · โมเดลอัปเอง = kind model · ชื่อที่เปลี่ยนเอง = ป้าย", () => {
    const g = planToGroup({ id: "x", name: "A", data: { items: [
      pi({ cat: "downlight", name: "ดาวน์ไลท์", w: 15, d: 15, h: 5, elev: 275 }),
      pi({ cat: "custom-box", name: "ชั้นชมพู", model: { ref: "sb:erp-files/shop_models/a.glb", name: "ชั้นชมพู" } }),
      pi({ name: "โต๊ะโชว์ใหม่" }),
    ] } })!;
    expect(g.pieces.map((p) => p.kind)).toEqual(["lamp_downlight", "model", "shop"]);
    expect(g.pieces[0]).toMatchObject({ ref: null, elev: 2.75 });
    expect(g.pieces[1]).toMatchObject({ ref: "sb:erp-files/shop_models/a.glb", label: "ชั้นชมพู" });
    expect(g.pieces[2].label).toBe("โต๊ะโชว์ใหม่");
  });
  it("ผังว่าง = ไม่มีกลุ่ม · ช่องในคลัง/ลิงก์กลับ", () => {
    expect(planToGroup({ id: "x", name: "A", data: { items: [] } })).toBeNull();
    expect(planToGroup({ id: "x", name: "A", data: null })).toBeNull();
    expect(planEntry({ id: "x", name: "A", total_price: 900 })).toMatchObject({ id: "plan:x", cat: "shopplan", act: { t: "plan", id: "x" }, price: 900 });
    expect(shopPlanIdOf("shop_plan:x")).toBe("x");
    expect(shopPlanIdOf("preset:y")).toBeNull();
  });
  it("หมุนกลุ่ม: 4 ครั้งกลับที่เดิม · หมุน 1 ครั้งกรอบสลับและยังอยู่ในกรอบ", () => {
    const pcs = [{ id: "a", pos_x: 0, pos_y: 0, width: 2, depth: 1, rot: 0 }, { id: "b", pos_x: 2.5, pos_y: 0.2, width: 0.5, depth: 0.5, rot: 0 }];
    const one = rotatePieces(pcs, 3, 1, 1);
    expect([one.w, one.d]).toEqual([1, 3]);
    for (const p of one.pieces) { expect(p.pos_x).toBeGreaterThanOrEqual(-1e-9); expect(p.pos_y + p.depth).toBeLessThanOrEqual(3 + 1e-9); expect(p.rot).toBe(1); }
    expect(one.pieces[0]).toMatchObject({ width: 1, depth: 2, pos_x: 0, pos_y: 0 });
    const back = rotatePieces(pcs, 3, 1, 4);
    expect(back.pieces).toEqual(pcs);
  });
});
