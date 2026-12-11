import { describe, expect, it } from "vitest";
import {
  ITEM_DEF, binCells, binCellCm, binItemSize, binSizeList, boxSizeList, cleanBinCfg, cleanItem, holderOf, holderBinCode, SYSTEM_BIN_SIZES, SYSTEM_BOX_SIZES,
  BIN_KINDS, type WhFloorItem,
} from "@/lib/warehouse-layout";
import { ITEM_CAT, ITEM_EN } from "@/lib/warehouse-library";

const C1 = SYSTEM_BIN_SIZES[0], C3 = SYSTEM_BIN_SIZES[2];
const mk = (over: Partial<WhFloorItem>): WhFloorItem => ({ id: "it1", floor_id: "f1", ...cleanItem(over) }) as WhFloorItem;

describe("กล่องอะไหล่ / แผงแขวนกล่อง", () => {
  it("ขนาดเริ่มใน ITEM_DEF ตรงกับขนาดกล่องสำเร็จ (C3 / C1 / C1)", () => {
    const want = { parts_bin: C3, louver_panel: C1, wall_louver: C1 } as const;
    for (const k of BIN_KINDS) {
      const d = ITEM_DEF[k], sz = binItemSize(k, d.storage!.levels, d.storage!.bins, want[k]);
      expect([sz.width, sz.depth, sz.height]).toEqual([d.w, d.d, d.h]);
      expect(ITEM_CAT[k]).toBe("whgear");
      expect(ITEM_EN[k]).toBeTruthy();
    }
  });
  it("ขนาดกล่อง 1 ใบ คิดกลับจากขนาดวัตถุได้ตรง · ลากขยายวัตถุ = กล่องโตตาม", () => {
    for (const k of BIN_KINDS) {
      const sz = binItemSize(k, 3, 4, C3);
      expect(binCellCm({ kind: k, ...sz, levels: 3, bins: 4 })).toEqual({ w_cm: 30, d_cm: 47, h_cm: 18 });
    }
    const it = mk({ kind: "parts_bin", width: 1.2, depth: 0.47, height: 0.54, levels: 3, bins: 2 });
    expect(binCellCm(it).w_cm).toBe(60);
  });
  it("ตำแหน่งกล่อง: ชั้น × ใบ · ซ้อนชิดกันพอดีความสูง (ตั้งพื้น) · อยู่ในตัววัตถุทั้งหมด", () => {
    const it = mk({ kind: "parts_bin", ...binItemSize("parts_bin", 3, 2, C3), levels: 3, bins: 2 });
    const cells = binCells(it);
    expect(cells).toHaveLength(6);
    const top = cells.find((c) => c.level === 3 && c.bin === 2)!;
    expect(top.z + top.h).toBeCloseTo(it.height, 6);
    expect(top.x + top.w).toBeCloseTo(it.width, 6);
    const pan = mk({ kind: "louver_panel", ...binItemSize("louver_panel", 4, 4, C1), levels: 4, bins: 4 });
    for (const c of binCells(pan)) { expect(c.x + c.w).toBeLessThanOrEqual(pan.width + 1e-9); expect(c.z + c.h).toBeLessThanOrEqual(pan.height + 1e-9); expect(c.y + c.d).toBeCloseTo(pan.depth, 6); }
  });
  it("กล่อง 1 ใบ = 1 ช่องเก็บ: ใช้ระบบช่องของตู้เดิม (รหัสช่อง PB-ชั้น-ใบ)", () => {
    const it = mk({ kind: "parts_bin", label: "PB1", levels: 3, bins: 2 });
    const h = holderOf({ racks: [], items: [it] }, it.id)!;
    expect(h).toMatchObject({ kind: "item", levels: 3, bins: 2, code: "PB1" });
    expect(holderBinCode("A-1F-", h, 2, 1)).toBe("A-1F-PB1-2-1");
  });
  it("ค่าตั้งกล่อง: ค่าเริ่มไม่เก็บ · ค่าแปลกตัดทิ้ง · ชนิดอื่นไม่มี", () => {
    expect(cleanBinCfg("parts_bin", { shape: "hopper", label: "code" })).toBeNull();
    expect(cleanBinCfg("parts_bin", { shape: "basket", label: "product", size: " C2 ", junk: 1 })).toEqual({ shape: "basket", label: "product", size: "C2" });
    expect(cleanBinCfg("parts_bin", { shape: "sphere" })).toBeNull();
    expect(cleanBinCfg("cabinet", { shape: "crate" })).toBeNull();
    expect(mk({ kind: "wall_louver", bin_cfg: { shape: "crate" } }).bin_cfg).toEqual({ shape: "crate" });
  });
  it("รายการขนาด: กล่องลังไม่ปนกล่องอะไหล่ · ยังไม่บันทึกขนาดกล่องอะไหล่ = ใช้ชุดสำเร็จ", () => {
    const own = [{ id: "a", name: "ลังผ้า", w_cm: 50, d_cm: 40, h_cm: 30 }, { id: "b", name: "C9", w_cm: 10, d_cm: 20, h_cm: 9, kind: "bin" as const }];
    expect(boxSizeList([...SYSTEM_BOX_SIZES, ...own]).map((s) => s.id)).not.toContain("b");
    expect(binSizeList(own).map((s) => s.id)).toEqual(["b"]);
    expect(binSizeList([...SYSTEM_BOX_SIZES])).toEqual(SYSTEM_BIN_SIZES);
  });
});
