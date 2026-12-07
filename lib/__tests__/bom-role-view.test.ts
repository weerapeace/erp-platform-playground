import { describe, expect, it } from "vitest";
import { buyerRows, buyerTotal, cutterRows, type RoleViewLine } from "@/lib/bom-role-view";

const L = (o: Partial<RoleViewLine>): RoleViewLine => ({
  id: String(Math.random()), sequence: 1, component_sku: "PU-CR", component_name: "หนัง PU ครีม", qty: 0.12, uom: "หลา", waste_percent: null,
  slot_code: null, piece_name: null, cut_width: null, cut_length: null, pieces: null, no_rotate: false, is_optional: false,
  material_type: "หนัง", image_key: null, unit_price: null, ...o,
});

describe("bom-role-view (ช่างตัด / จัดซื้อ)", () => {
  it("ช่างตัด: ขนาดตัด + จำนวนชิ้น ไม่มีขนาด = null · เรียงตาม sequence", () => {
    const rows = cutterRows([
      L({ sequence: 2, component_name: "ซิป", cut_width: null }),
      L({ sequence: 1, piece_name: "ชิ้นหน้า", cut_width: 32, cut_length: 24, pieces: 2, no_rotate: true }),
    ]);
    expect(rows[0]).toMatchObject({ piece: "ชิ้นหน้า", size: "32 × 24 ซม.", pieces: 2, no_rotate: true });
    expect(rows[1]).toMatchObject({ material: "ซิป", size: null, pieces: null });
    expect(Object.keys(rows[0])).not.toContain("unit_price");
  });

  it("จัดซื้อ: รวมรหัส+หน่วยเดียวกัน × จำนวนผลิต · คนละหน่วยไม่รวม", () => {
    const rows = buyerRows([
      L({ qty: 0.12, unit_price: 100 }), L({ qty: 0.08, unit_price: 100 }),
      L({ qty: 2, uom: "ชิ้น" }),
    ], 300);
    const yard = rows.find((r) => r.uom === "หลา")!;
    expect(yard).toMatchObject({ per_unit: 0.2, total: 60, amount: 6000, lines: 2 });
    expect(rows.find((r) => r.uom === "ชิ้น")).toMatchObject({ total: 600, amount: null });
    expect(buyerTotal(rows)).toBe(6000);
  });

  it("จำนวนผลิตผิด = นับ 1 · ไม่มีราคาเลย = รวมเงินเป็น null", () => {
    expect(buyerRows([L({ qty: 0.5 })], 0)[0].total).toBe(0.5);
    expect(buyerTotal(buyerRows([L({})], 10))).toBeNull();
  });
});
