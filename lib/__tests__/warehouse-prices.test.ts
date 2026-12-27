import { describe, expect, it } from "vitest";
import { itemPrice, floorBudget, rackPrice, WH_PRICE, KIND_PRICE, baht } from "@/lib/warehouse-prices";
import { WH_CATALOG } from "@/lib/warehouse-catalog";
import { CATALOG_BY_KEY } from "@/lib/shop-planner";
import { ITEM_KINDS, ITEM_DEF } from "@/lib/warehouse-layout";

describe("ราคาประมาณ + งบต่อโซน (รอบ 5b · ข้อเสนอ 11)", () => {
  it("ราคาประมาณครบทุกของในคลังเฟอร์นิเจอร์ และทุกชนิดเดิมที่ไม่ใช่ของจากคลัง", () => {
    for (const c of WH_CATALOG) if (c.shape === "person") expect(WH_PRICE[c.key], c.key).toBe(0); else expect(WH_PRICE[c.key], c.key).toBeGreaterThan(0);   // คนไม่ใช่ของซื้อ
    for (const k of ITEM_KINDS) if (!ITEM_DEF[k].catalog && !ITEM_DEF[k].ref && k !== "box_stack") expect(KIND_PRICE[k], k).toBeGreaterThan(0);
    expect(Object.keys(WH_PRICE).every((k) => WH_CATALOG.some((c) => c.key === k))).toBe(true);   // ไม่มีรหัสค้าง
  });
  it("ลำดับราคา: ของร้าน = คลังแอปจัดร้าน · โมเดล = คลังโมเดล · คลังเฟอร์นิเจอร์ · ชนิดเดิม", () => {
    expect(itemPrice({ kind: "shop", ref: "gondola" })).toBe(CATALOG_BY_KEY.gondola.price);
    expect(itemPrice({ kind: "model", ref: "m.glb" }, { "m.glb": 1234 })).toBe(1234);
    expect(itemPrice({ kind: "model", ref: "x.glb" })).toBe(0);
    expect(itemPrice({ kind: "obj_table", ref: "desk-meeting" })).toBe(12000);
    expect(itemPrice({ kind: "chair", ref: null })).toBe(1500);
    expect(rackPrice({ levels: 4, bins: 3 })).toBe(12 * 450);
  });
  it("สรุปงบ: ต่อโซน (โซนเล็กสุดที่ครอบ) · นอกโซน · ต่อกลุ่ม · ไม่นับของที่พักไว้", () => {
    const zones = [{ id: "big", pos_x: 0, pos_y: 0, width: 10, depth: 10 }, { id: "small", pos_x: 0, pos_y: 0, width: 3, depth: 3 }];
    const it = (x: number, y: number, ref: string, extra = {}) => ({ kind: "obj_table" as const, ref, pos_x: x, pos_y: y, width: 1, depth: 1, parked: false, grp: null, grp_label: null, ...extra });
    const b = floorBudget([it(1, 1, "desk-meeting", { grp: "g1", grp_label: "ห้องประชุม" }), it(5, 5, "desk-fold"), it(20, 20, "desk-l"), it(1, 1, "desk-cut", { parked: true })],
      [{ pos_x: 6, pos_y: 6, width: 1, depth: 1, levels: 2, bins: 2, parked: false }], zones, (id) => id.toUpperCase());
    expect(b.count).toBe(4);
    expect(b.total).toBe(12000 + 1500 + 5500 + 4 * 450);
    expect(b.zones.map((z) => [z.label, z.total])).toEqual([["SMALL", 12000], ["BIG", 1500 + 1800]]);
    expect(b.outside.total).toBe(5500);
    expect(b.groups).toEqual([{ key: "g1", label: "ห้องประชุม", count: 1, total: 12000 }]);
    expect(baht(12345.6)).toBe("฿12,346");
  });
});
