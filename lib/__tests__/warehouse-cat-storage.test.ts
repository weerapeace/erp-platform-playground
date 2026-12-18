import { describe, expect, it } from "vitest";
import { cleanItem, holderOf, holdersOfFloor, isStorageItem, itemStorage, nextItemCode, floorBinIndex, type WhFloorItem } from "@/lib/warehouse-layout";
import { catStorable } from "@/lib/warehouse-catalog";

const mk = (over: Partial<WhFloorItem>): WhFloorItem => ({ ...cleanItem({ kind: "obj", ref: "shelf-steel", ...over }), id: over.id ?? "s1", floor_id: "f" } as WhFloorItem);
const tree = (items: WhFloorItem[]) => ({ racks: [], items });

describe("ชั้น/ตู้จากคลัง เปิดเก็บสินค้าได้ (ชั้นเหล็กนับสต๊อก)", () => {
  it("ชั้นเหล็กโล่ง/ชั้นพาเลท เปิดได้ · โต๊ะ/เก้าอี้/ตู้กุญแจ เปิดไม่ได้", () => {
    expect(catStorable("shelf-steel")).toBe(true);
    expect(catStorable("nope")).toBe(false);
    expect(catStorable(null)).toBe(false);
  });
  it("ยังไม่ติ๊ก = ไม่ใช่ที่เก็บ (เหมือนเดิม) · ติ๊กแล้ว = ที่เก็บ ระดับ = จำนวนชั้น", () => {
    const off = mk({ levels: 5 });
    expect(isStorageItem(off)).toBe(false);
    expect(off.bin_cfg).toBeNull();
    const on = mk({ levels: 5, bins: 2, label: "S-01", bin_cfg: { store: true } });
    expect(on.bin_cfg).toEqual({ store: true });
    expect(on.bins).toBe(2);
    expect(itemStorage(on)?.prefix).toBe("S");
    const h = holderOf(tree([on]), "s1")!;
    expect(h).toMatchObject({ code: "S-01", levels: 5, bins: 2, units: ["S-01"] });
    expect(h.title).toContain("S-01");
  });
  it("ติ๊กกับของที่ไม่ใช่ชั้น/ตู้ = ระบบตัดทิ้ง · ไม่ใช่วัตถุจากคลัง = ตัดทิ้ง", () => {
    expect(cleanItem({ kind: "obj", ref: "nope", bin_cfg: { store: true } }).bin_cfg).toBeNull();
    expect(cleanItem({ kind: "cabinet", bin_cfg: { store: true } }).bin_cfg).toBeNull();
    expect(cleanItem({ kind: "obj", ref: "shelf-steel", bins: 4 }).bins).toBe(1);   // ไม่ได้ติ๊ก = ช่องไม่มีผล
  });
  it("อยู่ในรายการที่เก็บของชั้น + รหัสช่องครบ · รหัสถัดไป S-02", () => {
    const on = mk({ levels: 3, bins: 2, label: "S-01", bin_cfg: { store: true } });
    expect(holdersOfFloor(tree([on, mk({ id: "s2" })]), "f").map((h) => h.id)).toEqual(["s1"]);
    expect(nextItemCode("obj", ["S-01"], { ref: "shelf-steel", bin_cfg: { store: true } })).toBe("S-02");
    expect(nextItemCode("obj", ["S-01"], { ref: "shelf-steel" })).toBe("");
    const idx = floorBinIndex(tree([on]), { code: "B1" }, { id: "f", name: "1" });
    expect(idx.size).toBe(6);
  });
});
