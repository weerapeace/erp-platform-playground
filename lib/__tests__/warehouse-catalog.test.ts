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

describe("รอบ 4: ประตู·หน้าต่าง·ผนัง·บันได·ไฟ", () => {
  it("แบบใหม่เข้าคลังครบ + มีชื่ออังกฤษ · บันไดทุกแบบมีขนาดตั้งต้น", async () => {
    const { PART_STYLES, styleDef, wallGlassFrom, cleanPart } = await import("@/lib/warehouse-layout");
    const ids = new Set(libraryEntries().map((e) => e.id));
    for (const id of ["part:door:double", "part:door:fire", "part:door:open", "part:window:fixed", "wstyle:smart", "wstyle:half", "wstyle:fence", "part:stairs:landing", "part:stairs:ramp", "part:stairs:lift", "item:lamp_exit", "item:lamp_pole"]) expect(ids.has(id), id).toBe(true);
    expect(PART_STYLES.stairs.every((s) => s.d > 0)).toBe(true);
    expect(styleDef("stairs", "lift")).toMatchObject({ w: 2, d: 2 });
    expect(wallGlassFrom({ kind: "wall", style: "smart" })).toBe(1.2);
    expect(wallGlassFrom({ kind: "wall", style: "fence" })).toBeNull();
    expect(cleanPart({ id: "s", floor_id: "f", kind: "stairs", label: "", pos_x: 1, pos_y: 1, width: 2, depth: 2, style: "lift" })?.style).toBe("lift");
  });
  it("ไฟติดผนังดูดผนัง + ยังเป็นโคม (นับวัตต์) · เสาไฟลอยไม่กันพื้น", () => {
    expect(ITEM_DEF.lamp_exit.wall && ITEM_DEF.lamp_exit.light).toBeTruthy();
    expect(isRaisedWallItem(mk({ kind: "lamp_pole", elev: 6 }))).toBe(true);
    expect(itemElevation(mk({ kind: "lamp_flood", elev: 3 }), [], [])).toBe(3);
  });
});

describe("รอบ 4: วาด 3D แบบใหม่ไม่พัง", () => {
  const base = { sites: [], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 }], floors: [{ id: "f", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [] };
  const opts = { editable: true, stockZones: [], zoneFilter: null };
  it("ประตู/หน้าต่าง/ผนัง/บันไดทุกแบบ วาดได้", () => {
    const parts = [
      ...["double", "sliding", "fire", "open"].map((s, i) => ({ id: `d${i}`, floor_id: "f", kind: "door", label: "", pos_x: 1 + i * 2.5, pos_y: -0.2, width: 1.6, depth: 0.2, style: s })),
      { id: "w1", floor_id: "f", kind: "window", label: "", pos_x: 2, pos_y: 8, width: 1.2, depth: 0.2, style: "fixed" },
      ...["smart", "half", "fence"].map((s, i) => ({ id: `iw${i}`, floor_id: "f", kind: "wall", label: "", pos_x: 1 + i * 3.5, pos_y: 4, width: 3, depth: 0.15, style: s })),
      ...["landing", "ramp", "lift"].map((s, i) => ({ id: `s${i}`, floor_id: "f", kind: "stairs", label: "", pos_x: 1 + i * 3.5, pos_y: 4.5, width: 2.5, depth: 3, style: s })),
    ];
    const m = floorModel({ ...base, parts, items: [] } as unknown as WhLayoutTree, "f", opts);
    for (const p of parts) expect(m.boxes.some((b) => b.pick === `p:${p.id}`), p.id).toBe(true);
  });
  it("กล้องเปิดมุมมอง = มีพัดบนพื้น ไม่ล้นนอกตึก · ปิด = ไม่มี", () => {
    const cam = mk({ id: "c", kind: "obj_ceil", ref: "cam-dome", pos_x: 1, pos_y: 1, width: 0.13, depth: 0.13, height: 0.1, elev: 2.7 });
    const n = (on: boolean) => floorModel({ ...base, parts: [], items: [cam] } as unknown as WhLayoutTree, "f", { ...opts, editable: false, camCones: on }).boxes.filter((b) => b.color === "#F59E0B");
    expect(n(false)).toHaveLength(0);
    const on = n(true);
    expect(on.length).toBeGreaterThan(5);
    expect(on.every((b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= 12 + 1e-6 && b.y + b.d <= 8 + 1e-6 && b.z < 0.1)).toBe(true);
  });
  it("โคมใหม่ทุกแบบวาดได้", () => {
    const kinds = ["lamp_wall", "lamp_under", "lamp_task", "lamp_emergency", "lamp_exit", "lamp_pole", "lamp_flood", "lamp_bollard"] as const;
    const items = kinds.map((k, i) => mk({ id: k, kind: k, pos_x: 1 + i, pos_y: 2, width: 0.3, depth: 0.15, height: 0.2, elev: ITEM_DEF[k].light!.elev }));
    const m = floorModel({ ...base, parts: [], items } as unknown as WhLayoutTree, "f", opts);
    for (const k of kinds) expect(m.boxes.some((b) => b.pick === `i:${k}`), k).toBe(true);
    expect(m.boxes.some((b) => b.pick === "i:lamp_pole" && b.z < 0.01)).toBe(true);   // เสาลงถึงพื้น
  });
});
