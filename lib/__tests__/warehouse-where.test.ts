import { describe, expect, it } from "vitest";
import { wherePlaces, whereSummary, wherePlaceLines, boxHref } from "@/lib/warehouse-where";
import type { WhBinItem, WhBox, WhLayoutTree } from "@/lib/warehouse-layout";

const tree = {
  buildings: [{ id: "b1", site_id: "s1", code: "A", name: "ตึก A" }],
  floors: [{ id: "f1", building_id: "b1", name: "2F" }, { id: "fx", building_id: "gone", name: "9F" }],
  racks: [{ id: "r1", floor_id: "f1", code: "R-03", levels: 4, bins: 3, warehouse_id: "wh1" }, { id: "r9", floor_id: "fx", code: "R-99", levels: 2, bins: 2, warehouse_id: "wh1" }],
  items: [{ id: "st1", floor_id: "f1", kind: "box_stack", label: "กอง 1" }],
} as unknown as Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">;

const bi = (id: string, sku: string, rack: string, level: number, bin: number, qty: number) =>
  ({ id, floor_id: "f1", rack_id: rack, item_id: null, level, bin, sku_id: sku, code: sku, name: sku, qty, note: "" }) as unknown as WhBinItem;
const box = (p: Partial<WhBox>) => ({ id: "x", code: "BX-1", floor_id: "f1", stack_id: null, rack_id: null, level: null, bin: null, layer: 1, contents: [], ...p }) as unknown as WhBox;

describe("wherePlaces", () => {
  it("รวมของวางตรง + ในกล่องในช่อง + ในกองกล่อง · เฉพาะ SKU ที่ขอ", () => {
    const items = [bi("1", "S1", "r1", 2, 1, 3), bi("2", "S1", "r1", 2, 1, 2), bi("3", "S2", "r1", 1, 1, 9)];
    const boxes = [
      box({ id: "b1", code: "BX-1", rack_id: "r1", level: 3, bin: 2, contents: [{ sku_id: "S1", code: "S1", name: "S1", qty: 4 }] }),
      box({ id: "b2", code: "BX-2", stack_id: "st1", layer: 2, contents: [{ sku_id: "S1", code: "S1", name: "S1", qty: 1 }] }),
    ];
    const ps = wherePlaces(tree, items, boxes, ["S1"]);
    expect(ps.map((p) => [p.kind, p.bin_code, p.box_code, p.qty])).toEqual([
      ["bin", "A-2F-R-03-2-1", null, 5],
      ["box_in_bin", "A-2F-R-03-3-2", "BX-1", 4],
      ["box_in_stack", null, "BX-2", 1],
    ]);
    expect(ps[0].href).toBe("/inventory/layout?loc=A-2F-R-03-2-1");
    expect(ps[2].href).toBe(boxHref("BX-2"));
    expect(ps[2].holder).toBe("กอง 1");
  });
  it("ข้ามชั้นวางที่ตึกถูกลบ", () => {
    const items = [{ ...bi("9", "S1", "r9", 1, 1, 7), floor_id: "fx" } as WhBinItem];
    expect(wherePlaces(tree, items, [], ["S1"])).toEqual([]);
  });
});

describe("whereSummary", () => {
  const p = (qty: number) => ({ qty }) as never;
  it("ตรง / ขาด / เกิน / ยังไม่วาง", () => {
    expect(whereSummary([p(5)], 5).status).toBe("ok");
    expect(whereSummary([p(3), p(1)], 6)).toMatchObject({ status: "short", diff: -2, places: 2, placed: 4 });
    expect(whereSummary([p(8)], 6)).toMatchObject({ status: "over", diff: 2 });
    expect(whereSummary([], 6)).toMatchObject({ status: "none", placed: 0 });
    expect(whereSummary([p(2)], null)).toMatchObject({ status: "ok", system: null, diff: null });
  });
});

describe("wherePlaceLines", () => {
  const t = (th: string) => th;
  it("ป้ายช่อง / กล่อง / กอง", () => {
    const ps = wherePlaces(tree, [], [box({ code: "BX-7", rack_id: "r1", level: 1, bin: 3, contents: [{ sku_id: "S1", code: "S1", name: "S1", qty: 1 }] })], ["S1"]);
    expect(wherePlaceLines(t, ps[0])).toEqual({ where: "ตึก A · ชั้น 2F", spot: "ชั้นวาง R-03 · ระดับ 1 · ช่อง 3", box: "กล่อง BX-7" });
  });
});
