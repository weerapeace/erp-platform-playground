import { describe, expect, it } from "vitest";
import { afterDelete, deletedEntries, planRestore, type DeletableLine } from "../stock-count-delete";

const L = (id: string, p: Partial<DeletableLine> = {}): DeletableLine => ({
  id, count_id: "c", product_id: "p1", new_item_id: null, product_sku: "S1", product_name: "n", location_code: "A-1",
  system_qty: 5, system_snap_at: "t0", counted_qty: 10, damaged_qty: 0, sample_qty: 0, ...p });
const blank = (id: string, p: Partial<DeletableLine> = {}) => L(id, { location_code: null, counted_qty: null, system_snap_at: null, ...p });
const log = (id: string, line: DeletableLine) => ({ id, created_at: "2026-12-24", metadata: { line, actor: "a@x" } as Record<string, unknown> });

describe("afterDelete", () => {
  it("ไม่เหลือยอดนับ → เพิ่มบรรทัดยังไม่นับ (ครั้งเดียวต่อสินค้า)", () => {
    expect(afterDelete([L("1"), L("2", { location_code: "A-2" })], []).add.map((l) => l.id)).toEqual(["1"]);
  });
  it("ช่องอื่นยังมียอด → ไม่ต้องทำอะไร", () => expect(afterDelete([L("1")], [L("2", { location_code: "A-2" })])).toEqual({ reset: [], add: [] }));
  it("มีบรรทัดว่างอยู่แล้ว → ถ่ายยอดใหม่", () => expect(afterDelete([L("1")], [blank("9")])).toEqual({ reset: ["9"], add: [] }));
  it("สินค้าใหม่ไม่มี SKU → ไม่เพิ่ม", () => expect(afterDelete([L("1", { product_id: null, new_item_id: "n1" })], []).add).toEqual([]));
});

describe("planRestore", () => {
  it("คืนครบ เสีย/ตัวอย่าง + เอาบรรทัดว่างออก", () => {
    const old = L("1", { counted_qty: 99, sample_qty: 1 });
    expect(planRestore([old], [blank("9")])).toEqual({ insert: [old], conflict: [], clear: ["9"] });
  });
  it("ช่องเดิมนับใหม่แล้ว → ไม่ทับ", () => {
    const r = planRestore([L("1")], [L("2", { counted_qty: 0 })]);
    expect(r.insert).toEqual([]); expect(r.conflict).toHaveLength(1); expect(r.clear).toEqual([]);
  });
  it("ช่องอื่นนับใหม่แล้ว → ใช้ยอดระบบล่าสุดให้เท่ากัน", () => {
    const r = planRestore([L("1")], [L("2", { location_code: "A-2", system_qty: 8, system_snap_at: "t1" })]);
    expect(r.insert[0]).toMatchObject({ system_qty: 8, system_snap_at: "t1", counted_qty: 10 });
  });
});

describe("deletedEntries", () => {
  it("ตัดที่กู้แล้ว · ลบซ้ำเอาครั้งล่าสุด · บอกช่องที่นับใหม่", () => {
    const logs = [log("a3", L("1", { counted_qty: 7 })), log("a2", L("1")), log("a1", L("2", { location_code: "A-2" }))];
    expect(deletedEntries(logs, new Set(["a2"]), [L("5", { location_code: "A-2" })]).map((e) => [e.audit_id, e.recounted])).toEqual([["a3", false], ["a1", true]]);
    expect(deletedEntries(logs, new Set(["a3", "a2", "a1"]), [])).toEqual([]);
  });
  it("ลบไม่สำเร็จ (บรรทัดยังอยู่) → ไม่โชว์", () => expect(deletedEntries([log("a", L("1"))], new Set(), [L("1")])).toEqual([]));
});
