import { describe, expect, it } from "vitest";
import { nestItemsFromPieces, nestPanels, panelNestToFabric, rollNestToFabric } from "../fabric-nest";
import { nestShapes } from "../pattern-nest";

// ทรงสามเหลี่ยมมุมฉาก 20×20 — วางเป็นกรอบเปลืองครึ่ง · ทรงจริงกลับหัวเข้าคู่กันได้
const tri: [number, number][] = [[0, 0], [20, 0], [0, 20]];
const pieces = [{ key: "t", label: "สามเหลี่ยม", width_cm: 20, length_cm: 20, per_unit: 1, outline: tri }];

describe("วางทรงจริงในหน้าคำนวณผ้า (fabric-nest)", () => {
  it("แปลงชิ้นเป็นชิ้นของตัววาง: จำนวน = ต่อใบ × ผลิต · หมุนได้ = free", () => {
    const it0 = nestItemsFromPieces(pieces, 30, { rotate: true })[0];
    expect(it0.qty).toBe(30);
    expect(it0.rot).toBe("free");
  });
  it("ม้วน: ทรงจริงสั้นกว่ากรอบ · ผังมีจุดทรงต่อชิ้น", () => {
    const items = nestItemsFromPieces(pieces, 30, { rotate: true });
    const r = nestShapes(items, { width: 60, gap: 0 });
    expect(r.ok).toBe(true);
    expect(r.length).toBeLessThan(10 * 20);   // กรอบ: 3 ต่อแถว × 10 แถว = 200 ซม.
    const f = rollNestToFabric(r, 60);
    expect(f.rows[0].items[0].pts?.length).toBe(3);
  });
  it("แผ่น: แผ่นที่วางเหมือนกันนับซ้ำ · รวมแผ่นครบทุกชิ้น", () => {
    const items = nestItemsFromPieces(pieces, 40, { rotate: true });
    const r = nestPanels(items, 60, 40, 0);
    expect(r.ok).toBe(true);
    const placed = r.sheets.reduce((s, sh) => s + sh.count * sh.places.length, 0);
    expect(placed).toBeGreaterThanOrEqual(40);
    expect(r.total_sheets).toBeLessThan(Math.ceil(40 / 6));   // กรอบ: 3×2 = 6 ชิ้น/แผ่น
    const f = panelNestToFabric(r, 60, 40, 43);
    expect(f.sheetsUsed).toBe(r.total_sheets);
    expect(f.usedLengthCm).toBe(r.total_sheets * 43);
  });
});
