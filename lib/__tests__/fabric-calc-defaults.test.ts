import { describe, expect, it } from "vitest";
import { calcFabricBuy, type BuyInput, type BuyPiece } from "../fabric-buy";
import { FABRIC_CALC_BUILTIN, buyInputFromDefaults, fabricDefaultsSource, mergeFabricDefaults } from "../fabric-calc-defaults";

// กันเลขไม่ตรง (เจ้าของสั่ง 2026-12-21): ป๊อป "คำนวณจำนวนผ้า" ในใบออกแบบ / คิดเร็ว / ใบพิมพ์แพทเทิร์น
// ต้องได้เลขเดียวกับแอปคำนวณผ้าเมื่อชิ้น หน้าผ้า จำนวน และค่าตั้งเท่ากัน
const pieces: BuyPiece[] = [
  { key: "a", label: "ตัวหน้า", width_cm: 40, length_cm: 35, per_unit: 2 },
  { key: "b", label: "หูหิ้ว", width_cm: 8, length_cm: 60, per_unit: 2 },
  { key: "c", label: "ก้น", width_cm: 40, length_cm: 12, per_unit: 1 },
];

/** ค่าที่หน้าแอป (buy-calc baseIn) ส่งเข้า calcFabricBuy — เขียนตรง ๆ ไว้เทียบ */
function appInput(d: typeof FABRIC_CALC_BUILTIN, qty: number, face: number): BuyInput {
  return {
    pieces, qty, face_width_cm: face, trim_cm: d.trim, form: "roll", sheet_length_cm: null, allow_rotate: d.rotate,
    gap_cm: d.gap, waste_pct: d.waste, shrink_pct: d.shrink, repeat_cm: 0, unit: d.unit, round: d.round, roll_length: d.rollLen,
    price: null, stock: null,
    panel: d.panelOn && d.panelMax > 0 ? { max_cm: d.panelMax, edge_cm: d.panelEdge, length_cm: null } : null,
  };
}

describe("ค่าตั้งผ้ากลาง (fabric-calc-defaults)", () => {
  it("ชั้นค่า: ระบบ ← ค่าแผ่นเดิม ← บริษัท ← ของฉัน", () => {
    const d = mergeFabricDefaults({ trim: 2, waste: 5 }, { waste: 7 }, { on: true, max: 120, edge: 2 });
    expect(d.trim).toBe(2);
    expect(d.waste).toBe(7);
    expect(d.gap).toBe(FABRIC_CALC_BUILTIN.gap);
    expect(d.panelOn).toBe(true);
    expect(d.panelMax).toBe(120);
    expect(fabricDefaultsSource({ trim: 2 }, {})).toBe("company");
    expect(fabricDefaultsSource({}, { trim: 1 })).toBe("mine");
    expect(fabricDefaultsSource(null, null)).toBe("system");
  });

  it("ค่าระบบ: ป๊อปได้เลขเดียวกับแอป", () => {
    const d = FABRIC_CALC_BUILTIN;
    const pop = calcFabricBuy(buyInputFromDefaults(d, { pieces, qty: 100, face_width_cm: 150 }));
    const app = calcFabricBuy(appInput(d, 100, 150));
    expect(pop.ok).toBe(true);
    expect(pop.need).toBe(app.need);
    expect(pop.need_rounded).toBe(app.need_rounded);
    expect(pop.used_length_cm).toBe(app.used_length_cm);
    expect(pop.usable_width_cm).toBe(147);   // หักริม 3 ซม.
  });

  it("ค่าบริษัท (ตัดเป็นแผ่น · เมตร · ไม่ปัด): ป๊อปได้เลขเดียวกับแอป", () => {
    const d = mergeFabricDefaults({ trim: 2, gap: 0.5, waste: 5, unit: "m", round: "none", panelOn: true, panelMax: 110, panelEdge: 1 }, {});
    const pop = calcFabricBuy(buyInputFromDefaults(d, { pieces, qty: 40, face_width_cm: 112 }));
    const app = calcFabricBuy(appInput(d, 40, 112));
    expect(pop.ok).toBe(true);
    expect(pop.panel?.length_cm).toBe(app.panel?.length_cm);
    expect(pop.need).toBe(app.need);
  });

  it("แก้เฉพาะงาน (over) ทับค่าตั้ง", () => {
    const i = buyInputFromDefaults(FABRIC_CALC_BUILTIN, { pieces, qty: 10, face_width_cm: 150 }, { trim: 0, waste: 10, rotate: false });
    expect(i.trim_cm).toBe(0);
    expect(i.waste_pct).toBe(10);
    expect(i.allow_rotate).toBe(false);
    expect(i.gap_cm).toBe(FABRIC_CALC_BUILTIN.gap);
  });

  it("ผ้าผืนไม่ตัดเป็นแผ่น", () => {
    const d = mergeFabricDefaults({ panelOn: true, panelMax: 100 }, {});
    const i = buyInputFromDefaults(d, { pieces, qty: 10, face_width_cm: 150, form: "sheet", sheet_length_cm: 180 });
    expect(i.panel).toBeNull();
    expect(i.sheet_length_cm).toBe(180);
  });
});
