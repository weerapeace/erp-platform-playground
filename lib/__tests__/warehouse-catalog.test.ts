import { describe, expect, it } from "vitest";
import { WH_CATALOG, MOUNT_KIND, CEIL_H, OBJ_KINDS } from "@/lib/warehouse-catalog";
import { LIB_CATS, libraryEntries, catOver, itemDisplayName, searchLibrary } from "@/lib/warehouse-library";
import { ITEM_DEF, cleanItem, itemElevation, isRaisedWallItem, itemFits, type WhFloorItem, type WhLayoutTree } from "@/lib/warehouse-layout";
import { floorModel } from "@/components/warehouse-3d/models";

const t = (th: string) => th;
const objCats = new Set(LIB_CATS.filter((c) => c.mode === "obj").map((c) => c.key));
const mk = (x: Partial<WhFloorItem>): WhFloorItem => ({ id: "i", floor_id: "f", kind: "obj", label: "", pos_x: 1, pos_y: 1, width: 1, depth: 0.5, height: 1, elev: 0, rot: 0, color: null, levels: 1, bins: 1, ...x } as WhFloorItem);

describe("คลังเฟอร์นิเจอร์ของคลัง (รอบ 3)", () => {
  it("key ไม่ซ้ำ · หมวดมีจริง · ชื่อไทย/อังกฤษไม่ว่างและต่างกัน · ขนาดสมเหตุผล", () => {
    expect(new Set(WH_CATALOG.map((c) => c.key)).size).toBe(WH_CATALOG.length);
    for (const c of WH_CATALOG) {
      expect(objCats.has(c.cat), c.key).toBe(true);
      expect(c.th && c.en && c.th !== c.en, c.key).toBeTruthy();
      expect(c.w >= 0.05 && c.d >= 0.01 && c.h > 0 && c.h <= 6, c.key).toBe(true);
      if (c.lv) expect(c.lv[0] <= c.lv[2] && c.lv[2] <= c.lv[1], c.key).toBe(true);
    }
  });
  it("หมวด 1-13 มีของใหม่ครบทุกหมวด และขึ้นในคลัง", () => {
    for (const k of ["shelf", "cabinet", "desk", "chair", "it", "print", "av", "safety", "whgear", "desktop", "break", "utility", "decor"]) expect(WH_CATALOG.some((c) => c.cat === k), k).toBe(true);
    const ids = new Set(libraryEntries().map((e) => e.id));
    for (const c of WH_CATALOG) expect(ids.has(`item:${MOUNT_KIND[c.mount]}:${c.key}`), c.key).toBe(true);
    expect(searchLibrary(libraryEntries(), "cctv").some((e) => e.id.endsWith(":cam-dome"))).toBe(true);
    expect(searchLibrary(libraryEntries(), "แอร์").length).toBeGreaterThanOrEqual(2);
  });
  it("ติดเพดาน = ชิดเพดาน ลอยไม่กันพื้น ย้าย/หมุนไม่ตก (บทเรียนไฟตกพื้น) · ติดผนัง = ความสูงตามคลัง", () => {
    const ac = WH_CATALOG.find((c) => c.key === "ut-ac-ceil")!;
    expect(catOver(ac).elev! + ac.h).toBeCloseTo(CEIL_H);
    const x = mk({ kind: "obj_ceil", ref: "ut-ac-ceil", elev: 2.55, height: 0.25 });
    expect(itemElevation({ ...x, rot: 1 }, [], [])).toBe(2.55);
    expect(isRaisedWallItem(x)).toBe(true);
    expect(cleanItem(x)).toMatchObject({ kind: "obj_ceil", ref: "ut-ac-ceil", elev: 2.55 });
    expect(catOver(WH_CATALOG.find((c) => c.key === "av-tv-wall")!).elev).toBe(1.4);
  });
  it("ของบนโต๊ะวางบนโต๊ะเอง · ชนิดกลาง 5 แบบมีกติกาตามการติดตั้ง", () => {
    expect(OBJ_KINDS.every((k) => ITEM_DEF[k].ref)).toBe(true);
    expect(ITEM_DEF.obj_table.surface && ITEM_DEF.obj_desk.small && ITEM_DEF.obj_wall.wall && ITEM_DEF.obj_ceil.ceil).toBeTruthy();
    const desk = mk({ id: "d", kind: "obj_table", ref: "desk-pack", pos_x: 0, pos_y: 0, width: 1.8, depth: 0.8, height: 0.85 });
    const phone = mk({ id: "p", kind: "obj_desk", ref: "dt-phone", pos_x: 0.5, pos_y: 0.3, width: 0.2, depth: 0.2, height: 0.1 });
    expect(itemElevation(phone, [desk], [])).toBeCloseTo(0.85);
    expect(itemFits({ ...phone, elev: 0.85 }, [desk], [], [], 10, 10)).toBe(true);
  });
  it("ชื่อชิ้น + วาดตามรูปทรง · จำนวนชั้นเปลี่ยน = แผ่นชั้นเปลี่ยน", () => {
    expect(itemDisplayName({ kind: "obj", ref: "wh-forklift" }, t)).toBe("โฟล์คลิฟต์");
    const tree = (x: WhFloorItem): WhLayoutTree => ({ sites: [], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 8, sort: 0 }], floors: [{ id: "f", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], items: [x] } as unknown as WhLayoutTree);
    const n = (lv: number) => floorModel(tree(mk({ ref: "shelf-steel", width: 1.2, depth: 0.45, height: 1.8, levels: lv })), "f", { editable: false, stockZones: [], zoneFilter: null }).boxes.filter((b) => b.pick === "i:i").length;
    expect(n(6)).toBe(n(3) + 3);
  });
});
