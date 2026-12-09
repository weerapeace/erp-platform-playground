import { describe, it, expect } from "vitest";
import {
  rectsOverlap, canPlace, findFreeSpot, binCode, nextBuildingCode, nextFloorName, nextRackCode,
  copyFloorLayout, cleanRack, cleanZone, cleanBuilding, snap, type WhRack, type WhFloorZone,
  rotateRect, findNearestFreeSpot, aisleWarnings, gapsAround, alignRects, rowBlock, rackColor, shade, rackLevelHeights, resizeLevelHeights, DEFAULT_LEVEL_H, STOCK_KIND_COLOR,
  wallSegments, snapOpening, doorClearance, structureBlockers, partFits, openingsOnWall, cleanPart, WALL_T, templateFromRack, cleanTemplate, SYSTEM_RACK_TEMPLATES,
  diffSnapshot, snapshotKey, type WhFloorPart, type WhRackTemplate,
  itemElevation, itemFits, cleanItem, mobileUnits, mobileUnitCode, nextItemCode, PACK_TABLE_H, type WhFloorItem,
  boxColor, searchBoxes, cleanBoxFields, boxSummary, boxesOfStack, boxesInBin, stackHeight, CARDBOARD, snapWallItem, isRaisedWallItem, itemBlockers, stairRailings, nogoHits, type WhBox,
  parkArea, parkSpot, toStage, inPark, canParkItem, parkedOfFloor, withFloorSnapshot, nextDraftLabel, compareDraft, draftSummary, draftHasChanges, draftApplyCheck, goodsCount, PARK_GAP, PARK_MIN_W,
  lightScene, lightZones, nextZoneName, lampLumen, illuminanceAt, sunPosition, sunPlanDir, outdoorLight, windowsOf, floorLux, luxColor, darkBins,
  findBinByCode, floorBinIndex, layoutBinHref, countBinHref, binCountStatus,
} from "@/lib/warehouse-layout";
import { buildFloorPlanPrint, buildBoxLabels, buildRackLabels } from "@/lib/warehouse-layout-print";
import { rackLines, binCounts, searchBinItems, cleanBinFields, sameProduct, floorContents, cleanImageUrl, cleanBoxLines, holderOf, holderBinLabel, holderBinCode, locatedQty, stockBadge, unlocatedRows, primaryLocation, isLayoutLocation, stockKey, openingVert, cleanOpeningHeights, glassLevelsOf, ITEM_PRESETS, shrinkBlock, orphanLines, rackTotalHeight, levelHeightsForTotal, rackTotalLimit, toLenUnit, fromLenUnit, type WhBinItem, type WhHolder } from "@/lib/warehouse-layout";

const r = (x: number, y: number, w: number, d: number, id?: string) => ({ id, pos_x: x, pos_y: y, width: w, depth: d });

describe("ผังคลัง: ชนกัน / วางได้", () => {
  it("ขอบชนกันพอดี = ไม่ทับ", () => {
    expect(rectsOverlap(r(0, 0, 3, 1), r(3, 0, 3, 1))).toBe(false);
    expect(rectsOverlap(r(0, 0, 3, 1), r(2.5, 0.5, 3, 1))).toBe(true);
  });
  it("ออกนอกพื้น = วางไม่ได้ · ทับตัวเองไม่นับ", () => {
    expect(canPlace(r(22, 0, 3, 1), [], 24, 16)).toBe(false);
    expect(canPlace(r(0, 0, 3, 1, "a"), [r(0, 0, 3, 1, "a")], 24, 16)).toBe(true);
    expect(canPlace(r(0, 0, 3, 1, "a"), [r(1, 0, 3, 1, "b")], 24, 16)).toBe(false);
  });
  it("หาที่ว่างถัดไป · เต็มแล้ว = null", () => {
    expect(findFreeSpot(3, 1, [r(0, 0, 3, 1)], 24, 16)).toEqual({ x: 3, y: 0 });
    expect(findFreeSpot(3, 1, [r(0, 0, 4, 2)], 4, 2)).toBeNull();
  });
  it("ปัดครึ่งเมตร", () => { expect(snap(1.26)).toBe(1.5); expect(snap(1.24)).toBe(1); });
});

describe("ผังคลัง: รหัส", () => {
  it("รหัสช่องมีตึก+ชั้น", () => {
    expect(binCode({ code: "A" }, { name: "2F" }, { code: "A-03" }, 2, 1)).toBe("A-2F-A-03-2-1");
  });
  it("รหัสตึก/ชั้น/ชั้นวางถัดไป ข้ามที่มีแล้ว", () => {
    expect(nextBuildingCode(["A", "B"])).toBe("C");
    expect(nextBuildingCode(["a", "C"])).toBe("B");
    expect(nextFloorName(["1F", "3F"])).toBe("4F");
    expect(nextFloorName([])).toBe("1F");
    expect(nextRackCode(["R-01", "R-03"])).toBe("R-02");
  });
});

describe("ผังคลัง: คัดลอกชั้น + ทำความสะอาดค่า", () => {
  it("คัดลอกได้ id ใหม่ ผูกชั้นใหม่ ตัวเดิมไม่เปลี่ยน", () => {
    const racks: WhRack[] = [{ id: "r1", floor_id: "f1", code: "A-01", pos_x: 0, pos_y: 0, width: 3, depth: 1, levels: 4, bins: 3, warehouse_id: null }];
    const zones: WhFloorZone[] = [{ id: "z1", floor_id: "f1", label: "ลิฟต์", kind: "lift", pos_x: 0, pos_y: 5, width: 2, depth: 2 }];
    let n = 0;
    const out = copyFloorLayout(racks, zones, "f2", () => `n${++n}`);
    expect(out.racks[0]).toMatchObject({ id: "n1", floor_id: "f2", code: "A-01" });
    expect(out.zones[0]).toMatchObject({ id: "n2", floor_id: "f2" });
    expect(racks[0].floor_id).toBe("f1");
  });
  it("ค่าเกินขีดถูกบีบ · ค่าว่างได้ค่าเริ่ม", () => {
    expect(cleanRack({ levels: 99, bins: 0, width: -1 })).toMatchObject({ levels: 12, bins: 1, width: 0.5, code: "R-01", warehouse_id: null });
    expect(cleanZone({ kind: "bogus" as never })).toMatchObject({ kind: "other", label: "โซนอื่น" });
    expect(cleanBuilding({ code: "b" })).toMatchObject({ code: "B", name: "ตึก b" });
  });
});

const ri = (x: number, y: number, w: number, d: number, id: string) => ({ id, pos_x: x, pos_y: y, width: w, depth: d });

describe("ผังคลัง รอบ 1.5: หมุน / หาที่ว่าง / ทางเดิน / จัดแนว", () => {
  it("หมุนรอบจุดกลาง — เคสจริง R-01 อยู่ใกล้ขอบหลัง (y 5.5 พื้นลึก 8) หมุนได้ไม่ยื่นออกนอกพื้น", () => {
    // เดิม: ยึดมุมซ้ายบน → 1×3 ที่ y 5.5 ยื่นถึง 8.5 > 8 → หมุนไม่ได้
    const rack = r(2.5, 5.5, 3, 1, "a");
    const out = rotateRect(rack, [rack, r(5.5, 5.5, 3, 1, "b")], 12, 8);
    expect(out).not.toBeNull();
    expect(out).toMatchObject({ width: 1, depth: 3 });
    expect(out!.pos_y + out!.depth).toBeLessThanOrEqual(8);
    expect(canPlace({ ...out!, id: "a" }, [r(5.5, 5.5, 3, 1, "b")], 12, 8)).toBe(true);
  });
  it("หมุนกลางพื้นโล่ง = ศูนย์กลางเดิม", () => {
    expect(rotateRect(r(4, 4, 3, 1, "a"), [], 12, 10)).toEqual({ pos_x: 5, pos_y: 3, width: 1, depth: 3 });
  });
  it("หมุนแล้วชน = เลื่อนไปที่ว่างใกล้สุด · ไม่มีที่ = null", () => {
    const out = rotateRect(r(4, 4, 3, 1, "a"), [r(5, 2, 1, 1, "x")], 12, 10);
    expect(out).not.toBeNull();
    expect(canPlace({ ...out!, id: "a" }, [r(5, 2, 1, 1, "x")], 12, 10)).toBe(true);
    expect(rotateRect(r(0, 0, 3, 1, "a"), [], 3, 1)).toBeNull();
  });
  it("หาที่ว่างใกล้จุดที่ต้องการ", () => {
    expect(findNearestFreeSpot(1, 1, [r(0, 0, 2, 2)], 10, 10, 2.5, 0.5)).toEqual({ x: 2, y: 0 });
  });
  it("ทางเดินแคบกว่า 1 ม. = เตือน · ชนหลังกัน (0) / กว้างพอ = ไม่เตือน", () => {
    const ws = aisleWarnings([ri(0, 0, 3, 1, "a"), ri(0, 1.6, 3, 1, "b"), ri(0, 2.6, 3, 1, "c"), ri(0, 5, 3, 1, "d")]);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toMatchObject({ a: "a", b: "b", gap: 0.6 });
    expect(aisleWarnings([ri(0, 0, 1, 3, "a"), ri(1.5, 0, 1, 3, "b")])[0]).toMatchObject({ gap: 0.5, w: 0.5, d: 3 });
  });
  it("ระยะรอบตัว ถึงผนัง/ตัวข้าง ๆ", () => {
    expect(gapsAround(r(4, 2, 3, 1, "a"), [r(0, 2, 3, 1, "b"), r(4, 5, 3, 1, "c")], 12, 8)).toEqual({ left: 1, right: 5, back: 2, front: 2 });
  });
  it("จัดแนวชิดซ้าย / เว้นระยะเท่ากัน", () => {
    const items = [ri(1, 0, 2, 1, "a"), ri(3.5, 2, 2, 1, "b"), ri(9, 4, 2, 1, "c")];
    expect(alignRects(items, "left").get("c")).toEqual({ x: 1, y: 4 });
    const sp = alignRects(items, "spreadX");
    expect(sp.get("a")!.x).toBe(1); expect(sp.get("b")!.x).toBe(5); expect(sp.get("c")!.x).toBe(9);
  });
  it("วางเป็นแถว 3×2 เว้นทางเดิน 1.2", () => {
    const b = rowBlock(3, 2, 3, 1, 1.2);
    expect(b.cells).toHaveLength(6);
    expect(b).toMatchObject({ w: 9, d: 3.2 });
    expect(b.cells[3]).toEqual({ x: 0, y: 2.2 });
  });
});

describe("ผังคลัง รอบ 1.5: สี / ความสูงระดับ", () => {
  it("สีชั้นวาง: สีเฉพาะตัว → สีโซนที่ตั้งเอง → สีเริ่มของประเภทโซน", () => {
    const z = { id: "z1", code: "WH-FG", name: "FG", kind: "fg" };
    expect(rackColor({ color: "#112233" }, z, { z1: "#ABCDEF" })).toBe("#112233");
    expect(rackColor({ color: null }, z, { z1: "#ABCDEF" })).toBe("#ABCDEF");
    expect(rackColor({ color: null }, z, {})).toBe(STOCK_KIND_COLOR.fg.tone[1]);
    expect(shade("#000000", 0.5)).toBe("#808080");
  });
  it("ความสูงระดับ: ไม่ตั้ง = เท่ากัน · เปลี่ยนจำนวนระดับ = เติม/ตัดบน · เท่าค่าเริ่มหมด = null", () => {
    expect(rackLevelHeights({ levels: 3, level_heights: null })).toEqual([DEFAULT_LEVEL_H, DEFAULT_LEVEL_H, DEFAULT_LEVEL_H]);
    expect(resizeLevelHeights({ levels: 2, level_heights: [0.8, 0.4] }, 4)).toEqual([0.8, 0.4, 0.4, 0.4]);
    expect(resizeLevelHeights({ levels: 2, level_heights: [0.8, 0.45] }, 1)).toEqual([0.8]);
    expect(resizeLevelHeights({ levels: 2, level_heights: null }, 3)).toBeNull();
  });
  it("ทำความสะอาด: สีผิดรูปแบบ = null · ความสูงจำนวนไม่ตรงระดับ = null · บีบค่าเกินขีด", () => {
    expect(cleanRack({ color: "red" }).color).toBeNull();
    expect(cleanRack({ color: "#a1b2c3" }).color).toBe("#A1B2C3");
    expect(cleanRack({ levels: 2, level_heights: [1, 1, 1] }).level_heights).toBeNull();
    expect(cleanRack({ levels: 2, level_heights: [9, 0.01] }).level_heights).toEqual([3, 0.15]);
  });
});

describe("ผังคลัง รอบ 2: โครงอาคาร", () => {
  const W = 12, D = 8;
  const part = (kind: WhFloorPart["kind"], x: number, y: number, w: number, d: number, id: string = kind): WhFloorPart => ({ id, floor_id: "f", kind, label: "", pos_x: x, pos_y: y, width: w, depth: d });
  it("ผนังรอบตึก 4 ด้านอยู่นอกพื้น + ผนังภายใน", () => {
    const segs = wallSegments([part("wall", 6, 0, 0.2, 4)], W, D);
    expect(segs).toHaveLength(5);
    expect(segs[0]).toMatchObject({ id: "edge:n", y: -WALL_T, w: W, horiz: true });
    expect(segs[4]).toMatchObject({ id: "wall", horiz: false, side: null });
  });
  it("ประตูเลื่อนไปติดผนังที่ใกล้สุด และอยู่ในความยาวผนัง", () => {
    const segs = wallSegments([], W, D);
    expect(snapOpening(1, 5, 0.3, segs)).toMatchObject({ pos_x: 4.5, pos_y: -WALL_T, width: 1, depth: WALL_T });
    expect(snapOpening(1, 11.9, 7.9, segs)).toMatchObject({ pos_y: D, pos_x: 11 });
    expect(snapOpening(1, 0.1, 4, segs)).toMatchObject({ pos_x: -WALL_T, width: WALL_T, depth: 1 });
  });
  it("ที่เปิดประตูอยู่ด้านในตึก · ชั้นวางทับที่เปิดประตู/เสา ไม่ได้ · หน้าต่างไม่กันพื้น", () => {
    const door = part("door", 4, D, 1, WALL_T, "d1");
    const segs = wallSegments([], W, D);
    expect(doorClearance(door, segs, W, D)).toEqual({ pos_x: 4, pos_y: D - 1, width: 1, depth: 1 });
    const blockers = structureBlockers([door, part("column", 2, 2, 0.4, 0.4, "c1"), part("window", 2, -WALL_T, 1.2, WALL_T, "w1")], W, D);
    expect(blockers.map((b) => b.id)).toEqual(["swing:d1", "c1"]);
    expect(canPlace(r(3.5, 6.5, 2, 1), blockers, W, D)).toBe(false);
    expect(canPlace(r(6, 6.5, 2, 1), blockers, W, D)).toBe(true);
  });
  it("partFits: ประตูต้องอยู่บนผนัง · ที่เปิดประตูห้ามทับชั้นวาง · เสาห้ามทับชั้นวาง", () => {
    const racks = [r(4, 7, 2, 1)];
    expect(partFits(part("door", 6.5, D, 1, WALL_T), [], racks, W, D)).toBe(true);
    expect(partFits(part("door", 4.5, D, 1, WALL_T), [], racks, W, D)).toBe(false);
    expect(partFits(part("door", 4.5, 3, 1, WALL_T), [], racks, W, D)).toBe(false);
    expect(partFits(part("column", 4.5, 7.2, 0.4, 0.4), [], racks, W, D)).toBe(false);
  });
  it("ประตูบนผนังภายใน: ย้ายผนัง = หาได้ว่าประตูไหนอยู่บนผนังนั้น", () => {
    const wall = part("wall", 2, 4, 6, 0.2, "wl");
    const door = part("door", 3, 4, 1, 0.2, "dr");
    expect(openingsOnWall(wall, [wall, door], W, D).map((o) => o.id)).toEqual(["dr"]);
    expect(doorClearance(door, wallSegments([wall], W, D), W, D)).toEqual({ pos_x: 3, pos_y: 3, width: 1, depth: 2.2 });
  });
  it("ทำความสะอาด: ชนิดผิด = เสา · ตำแหน่งติดลบได้ถึง -1 (ผนังรอบตึก)", () => {
    expect(cleanPart({ kind: "x" as WhFloorPart["kind"] }).kind).toBe("column");
    expect(cleanPart({ kind: "door", pos_y: -0.2 }).pos_y).toBe(-0.2);
    expect(cleanPart({ kind: "door", pos_y: -9 }).pos_y).toBe(-1);
  });
});

describe("ผังคลัง รอบ 2: เทมเพลต / ประวัติผัง / พิมพ์", () => {
  const rk = (id: string, code: string, x: number): WhRack => ({ id, floor_id: "f", code, pos_x: x, pos_y: 0, width: 2, depth: 1, levels: 3, bins: 2, warehouse_id: null, color: null, level_heights: null });
  it("เทมเพลตจากชั้นวาง + ทำความสะอาด", () => {
    const t = templateFromRack({ ...rk("a", "R-01", 0), level_heights: [0.6, 0.6, 0.6] }, "แบบผ้า");
    expect(t).toMatchObject({ name: "แบบผ้า", width: 2, levels: 3, level_heights: [0.6, 0.6, 0.6] });
    expect(cleanTemplate({ name: " ", levels: 99 } as Partial<WhRackTemplate>)).toMatchObject({ name: "เทมเพลตชั้นวาง", levels: 12 });
    expect(SYSTEM_RACK_TEMPLATES.every((x) => x.system && (!x.level_heights || x.level_heights.length === x.levels))).toBe(true);
  });
  it("เทียบเวอร์ชัน: ได้คืน / หายไป / ย้าย · ลายนิ้วมือไม่สนลำดับ", () => {
    const cur = { racks: [rk("a", "R-01", 0), rk("b", "R-02", 3)], zones: [], parts: [] };
    const ver = { racks: [rk("a", "R-01", 1), rk("c", "R-03", 6)], zones: [], parts: [] };
    const d = diffSnapshot(cur, ver);
    expect(d.back.map((x) => x.label)).toEqual(["R-03"]);
    expect(d.gone.map((x) => x.label)).toEqual(["R-02"]);
    expect(d.changed.map((x) => x.label)).toEqual(["R-01"]);
    expect(snapshotKey(cur)).toBe(snapshotKey({ ...cur, racks: [...cur.racks].reverse() }));
    expect(snapshotKey(cur)).not.toBe(snapshotKey(ver));
  });
  it("ใบพิมพ์: มีผัง SVG + รหัสชั้นวาง + ตารางรหัสช่อง (ปิดตารางได้) · กันตัวอักษรพิเศษ", () => {
    const building = { id: "b", site_id: "s", code: "A", name: "ตึก A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 };
    const floor = { id: "f", building_id: "b", name: "2F", sort: 1 };
    const base = { siteName: "สาขา<1>", building, floor, racks: [rk("a", "R-01", 0)], zones: [], parts: [], stockZones: [], zoneColors: {}, binTable: true, color: true, sizes: true, printedAt: "วันนี้" };
    const html = buildFloorPlanPrint(base);
    expect(html).toContain("<svg");
    expect(html).toContain("R-01");
    expect(html).toContain("A-2F-R-01-3-2");
    expect(html).toContain("สาขา&lt;1&gt;");
    expect(buildFloorPlanPrint({ ...base, binTable: false })).not.toContain("A-2F-R-01-3-2");
  });
});

describe("ผังคลัง รอบ 2.5: วัตถุ / แบบโซน", () => {
  const W = 12, D = 8;
  const item = (kind: WhFloorItem["kind"], x: number, y: number, w: number, d: number, id: string, extra: Partial<WhFloorItem> = {}): WhFloorItem =>
    ({ id, floor_id: "f", kind, label: "", pos_x: x, pos_y: y, width: w, depth: d, height: 1, elev: 0, rot: 0, color: null, levels: 1, bins: 1, ...extra });
  it("ของชิ้นเล็กบนโต๊ะได้ ยกสูงเท่าโต๊ะ · โต๊ะแพ็ก (โซน) สูง 0.8 · บนพื้น = 0", () => {
    const desk = item("worktable", 2, 2, 1.8, 0.8, "t", { height: 0.8 });
    expect(itemElevation(item("scale", 2.5, 2.2, 0.4, 0.4, "s"), [desk], [])).toBe(0.8);
    expect(itemElevation(item("scale", 6, 6, 0.4, 0.4, "s"), [desk], [{ kind: "pack", pos_x: 5.5, pos_y: 5.5, width: 2, depth: 1 }])).toBe(PACK_TABLE_H);
    expect(itemElevation(item("scale", 9, 6, 0.4, 0.4, "s"), [desk], [])).toBe(0);
    expect(itemElevation(item("cabinet", 2.5, 2.2, 1, 0.5, "c"), [desk], [])).toBe(0);
  });
  it("itemFits: ทับชั้นวางไม่ได้ · ทับวัตถุใหญ่ไม่ได้ · ชิ้นเล็กทับโต๊ะได้ · ทับที่เปิดประตูไม่ได้", () => {
    const desk = item("worktable", 2, 2, 1.8, 0.8, "t");
    const racks = [r(6, 2, 2, 1)];
    expect(itemFits(item("cabinet", 6.5, 2, 1, 0.5, "c"), [desk], racks, [], W, D)).toBe(false);
    expect(itemFits(item("cabinet", 2.5, 2, 1, 0.5, "c"), [desk], racks, [], W, D)).toBe(false);
    expect(itemFits(item("scale", 2.5, 2.2, 0.4, 0.4, "s"), [desk], racks, [], W, D)).toBe(true);
    const door: WhFloorPart = { id: "d", floor_id: "f", kind: "door", label: "", pos_x: 4, pos_y: D, width: 1, depth: WALL_T };
    expect(itemFits(item("pallet", 4, 7, 1.2, 1, "p"), [], [], [door], W, D)).toBe(false);
  });
  it("ทำความสะอาด: ชนิดผิด = กองกล่อง · ตู้ได้ระดับ/ช่องเริ่ม · ของไม่มีช่อง = 1×1 · rot วนใน 0-3", () => {
    expect(cleanItem({ kind: "x" as WhFloorItem["kind"] }).kind).toBe("box_stack");
    expect(cleanItem({ kind: "locker" })).toMatchObject({ levels: 3, bins: 3, height: 1.8 });
    expect(cleanItem({ kind: "pallet", levels: 5, bins: 5 })).toMatchObject({ levels: 1, bins: 1 });
    expect(cleanItem({ kind: "chair", rot: 5 }).rot).toBe(1);
    expect(cleanItem({ kind: "chair", rot: -1 }).rot).toBe(3);
  });
  it("ชั้นเลื่อน: จำนวนตู้ตามความลึก · รหัสตู้ย่อย · รหัสถัดไปของตู้", () => {
    expect(mobileUnits({ width: 3, depth: 2.4, rot: 0 })).toBe(3);
    expect(mobileUnits({ width: 2.4, depth: 3, rot: 1 })).toBe(3);
    expect(mobileUnitCode("M-01", 1)).toBe("M-01B");
    expect(nextItemCode("locker", ["L-01", "R-01"])).toBe("L-02");
    expect(nextItemCode("pallet", [])).toBe("");
  });
  it("แบบโซน: ค่าที่ไม่มีในรายการ = null", () => {
    expect(cleanZone({ kind: "lift", style: "down" }).style).toBe("down");
    expect(cleanZone({ kind: "lift", style: "zz" }).style).toBeNull();
    expect(cleanZone({ kind: "pack", style: "up" }).style).toBeNull();
  });
  it("ใบพิมพ์: วัตถุขึ้นบนผัง + ตารางรหัสช่องของตู้/ชั้นเลื่อน", () => {
    const building = { id: "b", site_id: "s", code: "A", name: "ตึก A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 };
    const floor = { id: "f", building_id: "b", name: "2F", sort: 1 };
    const html = buildFloorPlanPrint({ siteName: "", building, floor, racks: [], zones: [], parts: [], stockZones: [], zoneColors: {}, binTable: true, color: true, sizes: true, printedAt: "",
      items: [item("locker", 1, 1, 0.9, 0.5, "l", { label: "L-01", levels: 2, bins: 2 }), item("mobile_shelf", 4, 1, 3, 2.4, "m", { label: "M-01", levels: 2, bins: 1 }), item("chair", 8, 1, 0.5, 0.5, "c")] });
    expect(html).toContain("A-2F-L-01-2-2");
    expect(html).toContain("A-2F-M-01C-1-1");
    expect(html).toContain("เก้าอี้");
  });
});

describe("ผังคลัง: กองกล่อง / ตัวกั้น / ของติดผนัง", () => {
  const W = 12, D = 8;
  const bx = (id: string, extra: Partial<WhBox> = {}): WhBox => ({ id, code: "BX-" + id, floor_id: "f", stack_id: "k", rack_id: null, level: null, bin: null, layer: 1, w_cm: 40, d_cm: 30, h_cm: 25, size_name: "M", color: null, contents: [], note: "", ...extra });
  it("สีกล่อง: ตั้งเอง → ตามสินค้า (รุ่นเดียวกันสีเดียวกัน) → กล่องเปล่าสีกระดาษ", () => {
    expect(boxColor(bx("1"))).toBe(CARDBOARD);
    expect(boxColor(bx("2", { color: "#112233" }))).toBe("#112233");
    const a = boxColor(bx("3", { contents: [{ sku_id: null, code: "KCPB018-BK", name: "", parent_code: "KCPB018", qty: 1 }] }));
    const b = boxColor(bx("4", { contents: [{ sku_id: null, code: "KCPB018-RD", name: "", parent_code: "KCPB018", qty: 3 }] }));
    expect(a).toBe(b);
  });
  it("ค้นของในกล่อง: รหัสกล่อง/รหัสสินค้า/ชื่อ · ไม่สนตัวพิมพ์ · ว่าง = ไม่มีผล", () => {
    const list = [bx("1", { contents: [{ sku_id: null, code: "KCPB018", name: "กระเป๋าผ้า", qty: 20 }] }), bx("2", { code: "BX-0099" })];
    expect(searchBoxes(list, "kcpb").map((b) => b.id)).toEqual(["1"]);
    expect(searchBoxes(list, "กระเป๋า").map((b) => b.id)).toEqual(["1"]);
    expect(searchBoxes(list, "0099").map((b) => b.id)).toEqual(["2"]);
    expect(searchBoxes(list, "  ")).toEqual([]);
  });
  it("ทำความสะอาด: ของจำนวน 0 ทิ้ง · ขนาดบีบในช่วง 5-300 ซม. · สรุปสั้น", () => {
    const f = cleanBoxFields({ w_cm: 1, d_cm: 999, h_cm: 25, contents: [{ sku_id: "x", code: "A", name: "a", qty: 0 }, { sku_id: null, code: "B", name: "b", qty: 2 }] as WhBox["contents"] });
    expect(f).toMatchObject({ w_cm: 5, d_cm: 300 });
    expect(f.contents.map((x) => x.code)).toEqual(["B"]);
    expect(f.contents[0].sku_id).toBeNull();
    expect(boxSummary({ contents: [{ sku_id: null, code: "A", name: "", qty: 2 }, { sku_id: null, code: "B", name: "", qty: 1 }] })).toBe("A ×2 · อีก 1 รายการ");
    expect(boxSummary({ contents: [] })).toBe("กล่องว่าง");
  });
  it("กล่องในกอง/ในช่อง เรียงล่าง→บน + ความสูงรวม", () => {
    const list = [bx("a", { layer: 2 }), bx("b", { layer: 1, h_cm: 35 }), bx("c", { stack_id: null, rack_id: "r", level: 2, bin: 1 })];
    expect(boxesOfStack(list, "k").map((b) => b.id)).toEqual(["b", "a"]);
    expect(boxesInBin(list, "r", 2, 1).map((b) => b.id)).toEqual(["c"]);
    expect(stackHeight(boxesOfStack(list, "k"))).toBeCloseTo(0.6);
  });
  it("ของติดผนัง: ชิดผิวในของผนังรอบตึก หันหน้าเข้าห้อง · ผนังภายในเลือกฝั่งที่ใกล้", () => {
    const segs = wallSegments([], W, D);
    expect(snapWallItem({ w: 1.2, d: 0.05 }, 5, 0.3, segs)).toMatchObject({ pos_y: 0, rot: 0, width: 1.2, depth: 0.05 });
    expect(snapWallItem({ w: 1.2, d: 0.3 }, 5, 7.8, segs)).toMatchObject({ pos_y: 7.7, rot: 2 });
    expect(snapWallItem({ w: 1, d: 0.3 }, 11.8, 4, segs)).toMatchObject({ pos_x: 11.7, rot: 1, width: 0.3, depth: 1 });
    const wall: WhFloorPart = { id: "w", floor_id: "f", kind: "wall", label: "", pos_x: 2, pos_y: 4, width: 6, depth: 0.2 };
    const s2 = wallSegments([wall], W, D).slice(4);
    expect(snapWallItem({ w: 1, d: 0.3 }, 5, 3.6, s2)).toMatchObject({ pos_y: 3.7, rot: 2 });
    expect(snapWallItem({ w: 1, d: 0.3 }, 5, 4.6, s2)).toMatchObject({ pos_y: 4.2, rot: 0 });
  });
  it("ของติดผนังยกสูง: ไม่กันชั้นวาง/ของเตี้ยข้างใต้ · ของสูงทับกันไม่ได้", () => {
    const shelf = { id: "s", floor_id: "f", kind: "wall_shelf" as const, label: "", pos_x: 1, pos_y: 0, width: 1.2, depth: 0.3, height: 0.25, elev: 1.5, rot: 0, color: null, levels: 1, bins: 1 };
    expect(isRaisedWallItem(shelf)).toBe(true);
    expect(itemBlockers([shelf])).toEqual([]);
    const bin = { ...shelf, id: "t", kind: "trash_bin" as const, width: 0.5, depth: 0.5, height: 0.9, elev: 0 };
    expect(itemFits({ ...bin, pos_x: 1.2, pos_y: 0 }, [shelf], [], [], W, D)).toBe(true);
    expect(itemFits({ ...shelf, id: "s2", pos_x: 1.5 }, [shelf], [], [], W, D)).toBe(false);
  });
  it("ราวรอบบันได: 3 ด้าน เว้นทางขึ้น · ด้านที่เกินพื้นข้าม", () => {
    const rails = stairRailings({ pos_x: 4, pos_y: 2, width: 3, depth: 1.2, style: "up" }, W, D);
    expect(rails).toHaveLength(3);
    expect(rails[2]).toMatchObject({ pos_x: 7, width: 0.08 });
    expect(stairRailings({ pos_x: 4, pos_y: 0, width: 3, depth: 1.2 }, W, D)).toHaveLength(2);
    expect(stairRailings({ pos_x: 4, pos_y: 2, width: 3, depth: 1.2, style: "down" }, W, D)[2]).toMatchObject({ pos_x: 3.92 });
  });
  it("โซนห้ามเข้า: เตือนเมื่อทับ", () => {
    const z = [{ id: "z", floor_id: "f", label: "ห้ามเข้า", kind: "nogo" as const, pos_x: 2, pos_y: 2, width: 2, depth: 2 }];
    expect(nogoHits(r(3, 3, 1, 1), z)).toHaveLength(1);
    expect(nogoHits(r(5, 5, 1, 1), z)).toHaveLength(0);
  });
  it("ป้ายกล่อง: รหัส + ของ + QR", () => {
    const html = buildBoxLabels({ boxes: [bx("1", { code: "BX-0001", contents: [{ sku_id: null, code: "KCPB018", name: "กระเป๋า", qty: 20, unit: "ใบ" }] })], where: () => "A-2F · กอง K-01 ชั้นที่ 1", qr: { "1": "data:image/png;base64,AAA" }, layout: "a4", printedAt: "" });
    expect(html).toContain("BX-0001");
    expect(html).toContain("KCPB018");
    expect(html).toContain("data:image/png;base64,AAA");
  });
});

describe("ของในช่องชั้นวาง", () => {
  const rack = { id: "r1", floor_id: "f1", code: "R-03", pos_x: 0, pos_y: 0, width: 2, depth: 0.6, levels: 3, bins: 2, warehouse_id: null } as unknown as WhRack;
  const it1: WhBinItem = { id: "i1", floor_id: "f1", rack_id: "r1", level: 1, bin: 2, sku_id: "s1", code: "JN-1023", name: "กางเกงยีนส์", qty: 24, unit: "ตัว", note: "" };
  const it2: WhBinItem = { id: "i2", floor_id: "f1", rack_id: "r1", level: 3, bin: 1, sku_id: null, code: "BL-220", name: "เข็มขัด", qty: 4, unit: null, note: "ของคืน" };
  const box = { id: "b1", code: "BX-0007", floor_id: "f1", stack_id: null, rack_id: "r1", level: 1, bin: 2, layer: 1, w_cm: 40, d_cm: 30, h_cm: 25, size_name: "M", color: null, note: "",
    contents: [{ sku_id: "s9", code: "TS-01", name: "เสื้อยืด", qty: 60, unit: "ตัว" }, { sku_id: "s8", code: "TS-02", name: "เสื้อโปโล", qty: 5 }] } as WhBox;
  const stackBox = { ...box, id: "b2", code: "BX-0008", rack_id: null, level: null, bin: null, stack_id: "st1", contents: [{ sku_id: null, code: "X1", name: "ผ้า", qty: 3 }] } as WhBox;
  it("rackLines เรียงระดับบน→ล่าง และวางตรงก่อนของในกล่อง", () => {
    const ls = rackLines("r1", [it1, it2], [box]);
    expect(ls.map((x) => x.line.code)).toEqual(["BL-220", "JN-1023", "TS-01", "TS-02"]);
    expect(ls[2].kind).toBe("box");
  });
  it("binCounts นับวางตรง + ของในกล่อง (กล่องว่างนับ 1)", () => {
    const m = binCounts("r1", [it1, it2], [box, { ...box, id: "b3", level: 2, bin: 1, contents: [] }]);
    expect(m.get("1:2")).toBe(3);
    expect(m.get("3:1")).toBe(1);
    expect(m.get("2:1")).toBe(1);
  });
  it("ค้นของในช่อง ตามรหัส/ชื่อ/หมายเหตุ", () => {
    expect(searchBinItems([it1, it2], "jn-10").map((x) => x.id)).toEqual(["i1"]);
    expect(searchBinItems([it1, it2], "ของคืน").map((x) => x.id)).toEqual(["i2"]);
    expect(searchBinItems([it1, it2], " ")).toEqual([]);
  });
  it("cleanBinFields: ไม่มีรหัส/ชื่อ = null · จำนวน 0 = null · รูปต้องเป็น https หรือ path ในเว็บ", () => {
    expect(cleanBinFields({ code: "", name: "", qty: 1 })).toBeNull();
    expect(cleanBinFields({ code: "A", qty: 0 })).toBeNull();
    expect(cleanBinFields({ code: "A", qty: 2, image_url: "javascript:alert(1)" })?.image_url).toBeNull();
    expect(cleanBinFields({ code: "A", qty: 2, image_url: "/api/r2-image?k=x" })?.image_url).toBe("/api/r2-image?k=x");
    expect(cleanImageUrl("http://x.com/a.jpg")).toBeNull();
    expect(cleanBoxLines([{ code: "A", qty: 1, image_url: "https://cdn/x.webp" }])[0].image_url).toBe("https://cdn/x.webp");
  });
  it("sameProduct: ตาม sku_id · ไม่มี sku ใช้รหัส (ไม่สนตัวพิมพ์)", () => {
    expect(sameProduct({ sku_id: "s1", code: "A" }, { sku_id: "s1", code: "B" })).toBe(true);
    expect(sameProduct({ sku_id: "s1", code: "A" }, { sku_id: null, code: "A" })).toBe(false);
    expect(sameProduct({ sku_id: null, code: "bl-220" }, { sku_id: null, code: "BL-220" })).toBe(true);
  });
  it("floorContents: ชั้นวาง (ตรง + กล่อง) แล้วกองกล่อง", () => {
    const st = { id: "st1", floor_id: "f1", kind: "box_stack", label: "K-01" } as WhFloorItem;
    const rows = floorContents({ racks: [rack], items: [st] }, "f1", [it1, it2], [box, stackBox]);
    expect(rows.map((r) => r.where)).toEqual(["R-03-1-2", "R-03-1-2", "R-03-1-2", "R-03-3-1", "กอง K-01 ชั้นที่ 1"]);
    expect(rows[0].holder).toBe("วางในช่อง");
    expect(rows[1].holder).toBe("กล่อง BX-0007");
    expect(rows[4].box_id).toBe("b2");
  });
  it("ป้ายชั้นวาง: รหัส + ระดับ + ของ + กล่อง + QR", () => {
    const html = buildRackLabels({ racks: [{ rack: holderOf({ racks: [rack], items: [] }, "r1")!, where: "ตึก A ชั้น 2F" }], items: [it1], boxes: [box], qr: { r1: "data:image/png;base64,QQ" }, printedAt: "3 ธ.ค." });
    expect(html).toContain("R-03");
    expect(html).toContain("ระดับ 3 (บนสุด)");
    expect(html).toContain("JN-1023");
    expect(html).toContain("กล่อง BX-0007");
    expect(html).toContain("data:image/png;base64,QQ");
    expect(html).toContain("ว่าง");
  });
});

describe("ตู้/ชั้นเลื่อน + ผูกสต็อกแบบ A", () => {
  const rack = { id: "r1", floor_id: "f1", code: "R-03", pos_x: 0, pos_y: 0, width: 2, depth: 0.6, levels: 3, bins: 2, warehouse_id: "FG" } as unknown as import("@/lib/warehouse-layout").WhRack;
  const cab = { id: "c1", floor_id: "f1", kind: "cabinet", label: "C-01", pos_x: 3, pos_y: 0, width: 1, depth: 0.5, height: 1.8, elev: 0, rot: 0, color: null, levels: 4, bins: 2, warehouse_id: "FG" } as import("@/lib/warehouse-layout").WhFloorItem;
  const mob = { id: "m1", floor_id: "f1", kind: "mobile_shelf", label: "M-01", pos_x: 5, pos_y: 0, width: 3, depth: 2.4, height: 2, elev: 0, rot: 0, color: null, levels: 5, bins: 3, warehouse_id: null } as import("@/lib/warehouse-layout").WhFloorItem;
  const desk = { ...cab, id: "d1", kind: "pc_desk", label: "" } as import("@/lib/warehouse-layout").WhFloorItem;
  const tree = { racks: [rack], items: [cab, mob, desk] };
  it("holderOf: ชั้นวาง / ตู้ / ชั้นเลื่อน (ตู้ย่อย) · ของไม่มีช่อง = null", () => {
    expect(holderOf(tree, "r1")).toMatchObject({ kind: "rack", code: "R-03", warehouse_id: "FG", units: ["R-03"] });
    expect(holderOf(tree, "c1")).toMatchObject({ kind: "item", code: "C-01", levels: 4, bins: 2, warehouse_id: "FG" });
    const m = holderOf(tree, "m1")!;
    expect(m.units.length).toBeGreaterThan(1);
    expect(m.units[0]).toBe("M-01A");
    expect(holderBinLabel(m, 4)).toBe("M-01B ช.1");
    expect(holderBinCode("A-2F-", m, 2, 4)).toBe("A-2F-M-01B-2-1");
    expect(holderBinLabel(holderOf(tree, "c1")!, 2)).toBe("ช.2");
    expect(holderOf(tree, "d1")).toBeNull();
  });
  it("cleanItem เก็บโซนเฉพาะของที่มีช่อง", () => {
    expect(cleanItem({ ...cab, warehouse_id: "11111111-1111-4111-8111-111111111111" }).warehouse_id).toBe("11111111-1111-4111-8111-111111111111");
    expect(cleanItem({ ...desk, warehouse_id: "11111111-1111-4111-8111-111111111111" }).warehouse_id).toBeNull();
  });
  const bi = (id: string, h: { rack_id?: string; item_id?: string }, sku: string, qty: number) => ({ id, floor_id: "f1", rack_id: h.rack_id ?? null, item_id: h.item_id ?? null, level: 1, bin: 1, sku_id: sku, code: sku, name: sku, qty, note: "" });
  const box = { id: "b1", code: "BX-1", floor_id: "f1", stack_id: null, rack_id: "r1", level: 2, bin: 1, layer: 1, w_cm: 40, d_cm: 30, h_cm: 25, size_name: "", color: null, note: "", contents: [{ sku_id: "A", code: "A", name: "A", qty: 5 }] } as import("@/lib/warehouse-layout").WhBox;
  it("locatedQty รวมของวางตรง (ชั้นวาง+ตู้) + ของในกล่องบนชั้นวาง ตามโซน · ที่ไม่มีโซนไม่นับ", () => {
    const m = locatedQty(tree, [bi("1", { rack_id: "r1" }, "A", 10), bi("2", { item_id: "c1" }, "A", 3), bi("3", { item_id: "m1" }, "A", 99)], [box]);
    expect(m.get(stockKey("FG", "A"))).toBe(18);
    expect(m.size).toBe(1);
  });
  it("stockBadge: ตรง / ยังไม่มีที่อยู่ / ในช่องเกิน / ไม่มียอด", () => {
    expect(stockBadge(18, 18).tone).toBe("ok");
    expect(stockBadge(50, 30)).toEqual({ tone: "short", diff: 20 });
    expect(stockBadge(10, 12)).toEqual({ tone: "over", diff: -2 });
    expect(stockBadge(undefined, 4).tone).toBe("nostock");
    expect(stockBadge(-5, 0).tone).toBe("nostock");
  });
  it("unlocatedRows: เฉพาะยอดบวกที่ในช่องยังไม่ครบ เรียงขาดมาก→น้อย", () => {
    const stock = [{ product_id: "A", warehouse_id: "FG", qty_on_hand: 20, code: "A", name: "A", unit: null }, { product_id: "B", warehouse_id: "FG", qty_on_hand: 100, code: "B", name: "B", unit: null }, { product_id: "C", warehouse_id: "FG", qty_on_hand: 5, code: "C", name: "C", unit: null }, { product_id: "D", warehouse_id: "RAW", qty_on_hand: 9, code: "D", name: "D", unit: null }];
    const loc = new Map([[stockKey("FG", "A"), 18], [stockKey("FG", "C"), 5]]);
    expect(unlocatedRows(stock, loc, "FG").map((r) => [r.code, r.missing])).toEqual([["B", 100], ["A", 2]]);
  });
  it("primaryLocation + isLayoutLocation", () => {
    expect(primaryLocation([])).toBeNull();
    expect(primaryLocation([{ code: "A-2F-R-03-1-2", qty: 5 }, { code: "A-2F-R-01-2-1", qty: 9 }])).toBe("A-2F-R-01-2-1 (+1)");
    expect(isLayoutLocation("A-2F-R-01-2-1 (+1)")).toBe(true);
    expect(isLayoutLocation("A-2F-M-01B-3-2")).toBe(true);
    expect(isLayoutLocation("ชั้นหลังร้าน")).toBe(false);
  });
  it("floorContents รวมตู้ด้วย", () => {
    const rows = floorContents(tree, "f1", [bi("1", { item_id: "c1" }, "A", 2)], []);
    expect(rows[0]).toMatchObject({ where: "C-01-1-1", holder: "วางในตู้", holder_kind: "item" });
  });
});

describe("ผังคลัง: โหมดทดลอง (ร่าง) + ที่พักชั้นวาง", () => {
  const rk = (id: string, code: string, x: number, parked = false): WhRack => ({ id, floor_id: "f", code, pos_x: x, pos_y: 0, width: 2, depth: 1, levels: 3, bins: 2, warehouse_id: null, color: null, level_heights: null, parked });
  it("ที่พักอยู่ข้างตึก · โตตามของที่พัก · จุดกลางตกในที่พัก", () => {
    const a = parkArea(12, 8, []);
    expect(a).toEqual({ x: 12 + PARK_GAP, y: 0, w: PARK_MIN_W, d: 8 });
    const b = parkArea(12, 8, [{ pos_x: 7, pos_y: 9, width: 2, depth: 1 }]);
    expect(b.w).toBe(9.5); expect(b.d).toBe(10.5);
    expect(inPark(a.x + 1, 1, a)).toBe(true);
    expect(inPark(5, 1, a)).toBe(false);
    expect(inPark(1, 1, null)).toBe(false);
  });
  it("หาที่ว่างในที่พัก ไม่ทับชิ้นที่พักอยู่ · พิกัดภาพเลื่อนเฉพาะชิ้นที่พัก", () => {
    const s = parkSpot(2, 1, [{ id: "x", pos_x: 0, pos_y: 0, width: 2, depth: 1 }], 12, 8);
    expect(s.x >= 2 || s.y >= 1).toBe(true);
    const pk = parkArea(12, 8, []);
    expect(toStage(rk("a", "R-01", 1, true), pk).pos_x).toBe(1 + pk.x);
    expect(toStage(rk("a", "R-01", 1, false), pk).pos_x).toBe(1);
  });
  it("พักได้เฉพาะชั้นวาง/วัตถุตั้งพื้น · ค่า parked ผ่านตัวทำความสะอาด", () => {
    expect(canParkItem({ kind: "box_stack" })).toBe(true);
    expect(canParkItem({ kind: "railing" })).toBe(false);
    expect(cleanRack({ ...rk("a", "R-01", 0), parked: true }).parked).toBe(true);
    expect(cleanRack({ ...rk("a", "R-01", 0) }).parked).toBe(false);
    expect(cleanItem({ kind: "box_stack", parked: true }).parked).toBe(true);
    expect(cleanItem({ kind: "railing", parked: true }).parked).toBe(false);
  });
  it("ชิ้นที่พักในชั้น + ใส่ร่างแทนชั้นเดียว · ชื่อร่างถัดไป", () => {
    const tree = { racks: [rk("a", "R-01", 0, true), rk("b", "R-02", 3), { ...rk("z", "Z-01", 0), floor_id: "g" }], zones: [], parts: [], items: [] };
    expect(parkedOfFloor(tree, "f").map((x) => x.id)).toEqual(["a"]);
    const t2 = withFloorSnapshot(tree, "f", { racks: [rk("c", "R-03", 5)], zones: [], parts: [], items: [] });
    expect(t2.racks.map((r) => r.id).sort()).toEqual(["c", "z"]);
    expect(nextDraftLabel([])).toBe("ร่าง A");
    expect(nextDraftLabel(["ร่าง A", "ร่าง B"])).toBe("ร่าง C");
  });
  it("เทียบร่างกับผังจริง: ย้าย / ฝากที่พัก / เอากลับ / เพิ่ม / เอาออก + เงาแดง", () => {
    const real = { racks: [rk("a", "R-01", 0), rk("b", "R-02", 3), rk("c", "R-03", 6), rk("d", "R-04", 0, true)], zones: [], parts: [], items: [] };
    const same = compareDraft(real, real);
    expect(draftHasChanges(same)).toBe(false);
    expect(draftSummary(same)).toBe("ยังเหมือนผังจริง");
    const draft = { racks: [rk("a", "R-01", 1), rk("b", "R-02", 0, true), rk("d", "R-04", 9), rk("e", "R-05", 10)], zones: [], parts: [], items: [] };
    const c = compareDraft(real, draft);
    expect(c.moved.map((x) => x.id)).toEqual(["a"]);
    expect(c.parked.map((x) => x.id)).toEqual(["b"]);
    expect(c.unparked.map((x) => x.id)).toEqual(["d"]);
    expect(c.added.map((x) => x.id)).toEqual(["e"]);
    expect(c.removed.map((x) => x.id)).toEqual(["c"]);
    expect(c.ghosts.map((x) => x.id).sort()).toEqual(["a", "b", "c"]);
    expect(draftHasChanges(c)).toBe(true);
    expect(draftSummary(c)).toBe("ย้าย 1 · ฝาก 1 · เอากลับ 1 · เพิ่ม 1 · เอาออก 1");
    // ชิ้นที่พักอยู่ทั้งสองฝั่งขยับในที่พัก = ไม่นับว่าย้าย
    expect(compareDraft({ ...real, racks: [rk("d", "R-04", 0, true)] }, { ...real, racks: [rk("d", "R-04", 2, true)] }).moved).toEqual([]);
  });
  it("ก่อนใช้ร่าง: เตือนชิ้นที่ยังพัก + ของข้างใน · กันเอาชั้นวางที่มีของออก", () => {
    const real = { racks: [rk("a", "R-01", 0), rk("b", "R-02", 3)], zones: [], parts: [], items: [] };
    const draft = { racks: [rk("a", "R-01", 0, true)], zones: [], parts: [], items: [] };
    const bins = [{ rack_id: "a", item_id: null }, { rack_id: "b", item_id: null }] as Pick<WhBinItem, "rack_id" | "item_id">[];
    const boxes = [{ rack_id: "a", stack_id: null }] as Pick<WhBox, "rack_id" | "stack_id">[];
    expect(goodsCount("a", bins, boxes)).toBe(2);
    const chk = draftApplyCheck(real, draft, bins, boxes);
    expect(chk.parked).toEqual([{ id: "a", label: "R-01", goods: 2 }]);
    expect(chk.parkedGoods).toBe(2);
    expect(chk.blocked.map((x) => x.id)).toEqual(["b"]);
    expect(draftApplyCheck(real, { ...draft, racks: [...draft.racks, rk("b", "R-02", 3)] }, bins, boxes).blocked).toEqual([]);
  });
  it("ใบพิมพ์ไม่วาดชิ้นที่พัก · ร่างมีชื่อบนหัว", () => {
    const building = { id: "b", site_id: "s", code: "A", name: "ตึก A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 };
    const floor = { id: "f", building_id: "b", name: "1F", sort: 0 };
    const html = buildFloorPlanPrint({ siteName: "สาขา", building, floor, racks: [rk("a", "R-01", 0), rk("p", "R-PARK", 3, true)], zones: [], parts: [], stockZones: [], zoneColors: {}, binTable: true, color: true, sizes: true, printedAt: "วันนี้", draftLabel: "ร่าง A" });
    expect(html).toContain("R-01");
    expect(html).not.toContain("R-PARK");
    expect(html).toContain("ร่าง A");
  });
});

describe("ความสูงหน้าต่าง/ประตู", () => {
  it("ค่าเริ่ม: หน้าต่าง 0.8 + 1.2 · ประตู 2.1", () => {
    expect(openingVert({ kind: "window" })).toEqual({ sill: 0.8, top: 2 });
    expect(openingVert({ kind: "door" })).toEqual({ sill: 0, top: 2.1 });
    expect(openingVert({ kind: "window", sill_h: 1.8, height: 0.6 })).toEqual({ sill: 1.8, top: 2.4 });
  });
  it("cleanOpeningHeights: จำกัดช่วง · ไม่ใช่ช่องเปิด = null", () => {
    expect(cleanOpeningHeights("window", { sill_h: 2.5, height: 2 })).toEqual({ sill_h: 2.5, height: 0.3 });
    expect(cleanOpeningHeights("window", { sill_h: -1, height: 0.05 })).toEqual({ sill_h: 0, height: 0.2 });
    expect(cleanOpeningHeights("door", { sill_h: 1, height: 5 })).toEqual({ sill_h: null, height: 2.8 });
    expect(cleanOpeningHeights("column", { sill_h: 1, height: 1 })).toEqual({ sill_h: null, height: null });
    expect(cleanPart({ kind: "window", width: 1.2, depth: 0.2 }).sill_h).toBeNull();
  });
});

describe("ผังคลัง: ระบบแสง (โคม · สวิตช์ · แดดตามเวลา · แผนที่ความสว่าง · ช่องมืด)", () => {
  const W = 10, D = 8;
  const lamp = (id: string, x: number, y: number, extra: Partial<WhFloorItem> = {}): WhFloorItem =>
    ({ id, floor_id: "f", kind: "lamp_panel", label: "", pos_x: x, pos_y: y, width: 0.6, depth: 0.6, height: 0.05, elev: 2.8, rot: 0, color: null, levels: 1, bins: 1, watts: 40, light_zone: null, ...extra });
  const scene = (items: WhFloorItem[], o: Partial<{ hour: number; month: number; northDeg: number; offZones: string[]; parts: WhFloorPart[]; racks: WhRack[] }> = {}) =>
    lightScene({ racks: o.racks ?? [], items, parts: o.parts ?? [], W, D, hour: o.hour ?? 22, month: o.month ?? 6, northDeg: o.northDeg ?? 0, offZones: o.offZones ?? [] });

  it("โคม: ลูเมน = วัตต์ × ประสิทธิภาพ · cleanItem เก็บวัตต์/สวิตช์เฉพาะโคม · โคมไม่กินพื้น", () => {
    expect(lampLumen({ kind: "lamp_panel", watts: 40 })).toBe(4000);
    expect(lampLumen({ kind: "lamp_highbay", watts: null })).toBe(13000);
    const c = cleanItem({ kind: "lamp_tube", watts: 5000, light_zone: "  สวิตช์ A  " });
    expect(c.watts).toBe(2000); expect(c.light_zone).toBe("สวิตช์ A"); expect(c.elev).toBe(2.8);
    expect(cleanItem({ kind: "worktable", watts: 40, light_zone: "x" }).watts).toBeNull();
    expect(isRaisedWallItem({ kind: "lamp_panel", elev: 2.8 })).toBe(true);
    expect(canParkItem(lamp("l", 1, 1))).toBe(false);
  });

  it("สวิตช์: นับโคม/วัตต์ต่อสวิตช์ (ไม่มีสวิตช์ไว้ท้าย · ไม่นับที่พัก) · ชื่อถัดไปไม่ซ้ำ", () => {
    const z = lightZones([lamp("a", 1, 1, { light_zone: "หน้า" }), lamp("b", 3, 1, { light_zone: "หน้า", watts: 20 }), lamp("c", 5, 1), lamp("d", 7, 1, { light_zone: "หน้า", parked: true })]);
    expect(z).toEqual([{ name: "หน้า", count: 2, watts: 60 }, { name: "", count: 1, watts: 40 }]);
    expect(nextZoneName(["สวิตช์ 1", "สวิตช์ 2"])).toBe("สวิตช์ 3");
  });

  it("ปิดสวิตช์ = โคมนั้นไม่ให้แสง · ใต้โคมสว่างกว่ามุมห้อง", () => {
    const items = [lamp("a", 4.7, 3.7, { light_zone: "A" })];
    const on = scene(items), off = scene(items, { offZones: ["A"] });
    expect(on.lamps).toHaveLength(1); expect(off.lamps).toHaveLength(0);
    const up = { x: 0, y: 0, z: 1 };
    const under = illuminanceAt({ x: 5, y: 4, z: 0 }, up, on), corner = illuminanceAt({ x: 0.2, y: 0.2, z: 0 }, up, on);
    expect(under).toBeGreaterThan(150); expect(corner).toBeLessThan(under / 3);
    expect(illuminanceAt({ x: 5, y: 4, z: 0 }, up, off)).toBe(0);
  });

  it("ดวงอาทิตย์: เที่ยงสูง · กลางคืนไม่มี · หมุนทิศเหนือแล้วทิศแดดในผังหมุนตาม", () => {
    const noon = sunPosition(12, 6), night = sunPosition(22, 6);
    expect(noon.el).toBeGreaterThan(1.2); expect(night.el).toBeLessThan(0);
    expect(sunPlanDir(night, 0)).toBeNull();
    expect(outdoorLight(night)).toEqual({ sky: 0, direct: 0 });
    const am = sunPosition(8, 3);
    const d0 = sunPlanDir(am, 0)!, d90 = sunPlanDir(am, 90)!;
    expect(d0.x).toBeGreaterThan(0.5);               // เช้า แดดมาจากตะวันออก = ขวาของผัง (เหนืออยู่บน)
    expect(d90.y).toBeGreaterThan(0.5);              // เหนือหมุนไปขวา → ตะวันออกอยู่ล่างผัง
  });

  it("หน้าต่างหันเข้าห้อง · กลางวันพื้นหลังหน้าต่างสว่างกว่าฝั่งตรงข้าม · ชั้นวางบังแสงได้", () => {
    const parts = [{ id: "w", floor_id: "f", kind: "window", pos_x: 4, pos_y: 0, width: 2, depth: 0.15 } as unknown as WhFloorPart];
    expect(windowsOf(parts, W, D)[0]).toMatchObject({ nx: 0, ny: 1, w: 2 });
    const sc = scene([], { parts, hour: 10, month: 3 });
    const up = { x: 0, y: 0, z: 1 };
    expect(illuminanceAt({ x: 5, y: 1, z: 0 }, up, sc)).toBeGreaterThan(illuminanceAt({ x: 5, y: 7.5, z: 0 }, up, sc));
    const items = [lamp("a", 1.7, 3.7)];
    const wall = { id: "r", floor_id: "f", code: "R-01", pos_x: 3, pos_y: 2, width: 0.6, depth: 4, levels: 4, bins: 2, warehouse_id: null } as unknown as WhRack;
    const open = scene(items), shaded = scene(items, { racks: [wall] });
    const p = { x: 6, y: 4, z: 0.5 }, toLamp = { x: -1, y: 0, z: 0 };
    expect(illuminanceAt(p, toLamp, shaded)).toBeLessThan(illuminanceAt(p, toLamp, open));
  });

  it("แผนที่ความสว่าง: ใต้ชั้นวาง = -1 · นับ % พื้นที่มืด · สีไล่จากน้ำเงินถึงครีม", () => {
    const rack = { id: "r", floor_id: "f", code: "R-01", pos_x: 0, pos_y: 0, width: 2, depth: 1, levels: 3, bins: 2, warehouse_id: null } as unknown as WhRack;
    const fl = floorLux(scene([lamp("a", 6.8, 4.8, { kind: "lamp_highbay", watts: 150, elev: 4.5 })], { racks: [rack] }), W, D, 200, 1);
    expect(fl.cols).toBe(10); expect(fl.rows).toBe(8);
    expect(fl.values[0]).toBe(-1);
    expect(fl.darkPct).toBeGreaterThan(0); expect(fl.darkPct).toBeLessThan(100);
    expect(luxColor(0, 200)).toEqual([24, 95, 165]);
    expect(luxColor(10000, 200)[0]).toBeGreaterThan(240);
  });

  it("ช่องมืด: ชั้นวางไกลโคมติดรายการ เรียงมืดสุดก่อน · มีโคมเหนือหัว = ไม่ติด", () => {
    const rack = { id: "r", floor_id: "f", code: "R-01", pos_x: 8, pos_y: 6, width: 1.8, depth: 0.6, levels: 2, bins: 2, warehouse_id: null } as unknown as WhRack;
    const far = darkBins([rack], [], scene([lamp("a", 0.2, 0.2, { watts: 10 })]), 200);
    expect(far).toHaveLength(4);
    expect(far[0].lux).toBeLessThanOrEqual(far[3].lux);
    expect(far[0]).toMatchObject({ holderId: "r", kind: "rack" });
    const lit = darkBins([rack], [], scene([lamp("a", 8.6, 4.8, { kind: "lamp_highbay", watts: 150, elev: 4.5 }), lamp("b", 8.6, 7.2, { kind: "lamp_highbay", watts: 150, elev: 4.5 })]), 200);
    expect(lit).toHaveLength(0);
  });
});

describe("ตู้เหล็กบานกระจก + ชั้นหนังสือ", () => {
  const base = { id: "g1", floor_id: "f1", label: "", pos_x: 0, pos_y: 0, width: 0.9, depth: 0.4, height: 1.85, elev: 0, rot: 0, color: null, bins: 2 } as const;
  it("ช่องกระจก: ค่าเริ่ม = ระดับ - 1 · ไม่เกินระดับ · ตู้อื่น = 0", () => {
    expect(glassLevelsOf({ kind: "glass_cabinet", levels: 4, glass_levels: null })).toBe(3);
    expect(glassLevelsOf({ kind: "glass_cabinet", levels: 2, glass_levels: 5 })).toBe(2);
    expect(glassLevelsOf({ kind: "bookcase", levels: 6, glass_levels: 3 })).toBe(0);
  });
  it("cleanItem เก็บ glass_levels เฉพาะตู้กระจก · ชั้นหนังสือมีช่องเก็บของ", () => {
    expect(cleanItem({ ...base, kind: "glass_cabinet", levels: 4, glass_levels: 2 }).glass_levels).toBe(2);
    expect(cleanItem({ ...base, kind: "bookcase", levels: 6, glass_levels: 2 }).glass_levels).toBeNull();
    expect(cleanItem({ ...base, kind: "bookcase" } as never).levels).toBe(6);
    expect(ITEM_PRESETS.glass_cabinet?.map((p) => p.height)).toEqual([1.85, 0.9]);
  });
});

describe("ลดระดับ/ช่องที่ยังมีของ (เจ้าของสั่ง 2026-12-05)", () => {
  const H = (levels: number, bins: number, units = ["R-1"]): WhHolder => ({ id: "r1", kind: "rack", code: "R-1", floor_id: "f1", levels, bins, units, warehouse_id: null, title: "ชั้นวาง R-1" });
  const L = (level: number, bin: number): WhBinItem => ({ id: `i${level}${bin}`, floor_id: "f1", rack_id: "r1", item_id: null, level, bin, sku_id: "s", code: "S", name: "S", qty: 1, note: "" } as WhBinItem);
  it("ลดระดับที่ยังมีของ = ห้าม พร้อมบอกระดับ", () => {
    expect(shrinkBlock(H(4, 3), H(2, 3), [L(3, 1), L(4, 2)], [])).toContain("ระดับ 3–4");
    expect(shrinkBlock(H(4, 3), H(3, 3), [L(4, 1)], [])).toContain("R-1 ระดับ 4 ยังมีของ 1 รายการ");
  });
  it("ลดในส่วนที่ว่าง / เพิ่ม = ได้", () => {
    expect(shrinkBlock(H(4, 3), H(3, 3), [L(2, 1)], [])).toBeNull();
    expect(shrinkBlock(H(4, 3), H(6, 4), [L(4, 3)], [])).toBeNull();
  });
  it("ลดช่องที่ยังมีของ = ห้าม", () => {
    expect(shrinkBlock(H(4, 3), H(4, 2), [L(1, 3)], [])).toContain("ช่องที่ 3");
  });
  it("ชั้นเลื่อน: เปลี่ยนจำนวนช่องตอนมีของ = ห้าม (ของจะสลับตู้ย่อย)", () => {
    expect(shrinkBlock(H(4, 3, ["M1", "M2"]), H(4, 4, ["M1", "M2"]), [L(1, 1)], [])).toContain("สลับตู้ย่อย");
    expect(shrinkBlock(H(4, 3, ["M1", "M2"]), H(4, 3, ["M1"]), [L(1, 5)], [])).toContain("ช่องที่ 4");
  });
  it("ของที่หลุดออกนอกช่องแล้ว = ยังเห็นในรายการ", () => {
    expect(orphanLines(H(2, 3), [L(1, 1), L(4, 1), L(1, 5)], []).map((x) => x.kind === "bin" && x.line.id)).toEqual(["i41", "i15"]);
  });
});

describe("เชื่อมนับสต๊อก (S2): รหัสช่อง ↔ ผัง · ลิงก์ · สีความคืบหน้า", () => {
  const rack = { id: "r1", floor_id: "f1", code: "A-03", pos_x: 0, pos_y: 0, width: 2, depth: 0.6, levels: 3, bins: 2, warehouse_id: "FG" } as unknown as import("@/lib/warehouse-layout").WhRack;
  const mob = { id: "m1", floor_id: "f1", kind: "mobile_shelf", label: "M-01", pos_x: 5, pos_y: 0, width: 3, depth: 2.4, height: 2, elev: 0, rot: 0, color: null, levels: 5, bins: 3, warehouse_id: null } as import("@/lib/warehouse-layout").WhFloorItem;
  const tree = {
    buildings: [{ id: "b1", site_id: "s1", code: "A" }], floors: [{ id: "f1", building_id: "b1", name: "2F" }, { id: "f2", building_id: "b1", name: "3F" }],
    racks: [rack], items: [mob],
  } as unknown as Pick<import("@/lib/warehouse-layout").WhLayoutTree, "buildings" | "floors" | "racks" | "items">;
  it("findBinByCode แปลงกลับได้ตรงกับ holderBinCode (ชั้นวาง + ชั้นเลื่อน) · ตัวพิมพ์เล็กก็เจอ", () => {
    const hit = findBinByCode(tree, "a-2f-a-03-2-1")!;
    expect(hit).toMatchObject({ floorId: "f1", buildingId: "b1", siteId: "s1", level: 2, bin: 1, code: "A-2F-A-03-2-1" });
    expect(hit.holder.id).toBe("r1");
    const idx = floorBinIndex(tree, { code: "A" }, { id: "f1", name: "2F" });
    for (const [code, b] of idx) expect(holderBinCode("A-2F-", b.holder, b.level, b.bin).toUpperCase()).toBe(code);
    const m = findBinByCode(tree, "A-2F-M-01B-2-1")!;
    expect(m).toMatchObject({ level: 2, bin: 4 });
    expect(findBinByCode(tree, "A-2F-A-03-9-1")).toBeNull();
    expect(findBinByCode(tree, "A-3F-A-03-2-1")).toBeNull();
    expect(findBinByCode(tree, "")).toBeNull();
  });
  it("ลิงก์ไปผัง / ไปหน้านับ", () => {
    expect(layoutBinHref("A-2F-A-03-2-1")).toBe("/inventory/layout?loc=A-2F-A-03-2-1");
    expect(layoutBinHref("A-2F-A-03-2-1", "c9")).toBe("/inventory/layout?loc=A-2F-A-03-2-1&count=c9");
    expect(countBinHref("A-2F-A-03-2-1", "c9", "FG")).toBe("/inventory/count?count=c9&loc=A-2F-A-03-2-1");
    expect(countBinHref("A-2F-A-03-2-1", null, "FG")).toBe("/inventory/count?wh=FG&loc=A-2F-A-03-2-1");
  });
  it("binCountStatus: ผลต่างคิดรวมทุกช่องของ SKU · ยังไม่กรอก = ไม่นับ", () => {
    const L = (p: string, loc: string | null, sys: number, qty: number | null) => ({ product_id: p, product_sku: p, system_qty: sys, counted_qty: qty, location_code: loc });
    const st = binCountStatus([
      L("p1", "A-2F-A-03-1-1", 10, 6), L("p1", "A-2F-A-03-1-2", 10, 4),   // รวม 10 = ตรง
      L("p2", "A-2F-A-03-1-2", 5, 3),                                        // ขาด 2 → ช่อง 1-2 มีผลต่าง
      L("p3", "A-2F-A-03-2-1", 1, null),                                     // ยังไม่นับ
      L("p4", null, 2, 2),                                                   // ไม่มีช่อง ไม่ระบาย
    ]);
    expect(st.get("A-2F-A-03-1-1")).toBe("ok");
    expect(st.get("A-2F-A-03-1-2")).toBe("diff");
    expect(st.has("A-2F-A-03-2-1")).toBe(false);
    expect(st.size).toBe(2);
  });
});

describe("ความสูงรวมชั้นวาง + หน่วย (เจ้าของเลือก 2026-12-07 แบบ A)", () => {
  const R = (levels: number, level_heights: number[] | null) => ({ levels, level_heights });
  it("ความสูงรวม = ผลรวมระดับ + ขาตั้ง/แผ่นบน 0.11", () => {
    expect(rackTotalHeight(R(4, null))).toBe(1.91);
    expect(rackTotalHeight(R(2, [0.6, 0.4]))).toBe(1.11);
  });
  it("ตั้งความสูงรวม → แบ่งตามสัดส่วนเดิม ผลรวมตรงเป๊ะ", () => {
    const h = levelHeightsForTotal(R(4, [0.6, 0.4, 0.4, 0.4]), 2.11)!;
    expect(Math.round(h.reduce((s, x) => s + x, 0) * 100) / 100).toBe(2);
    expect(h[0]).toBeGreaterThan(h[1]);
    const eq = levelHeightsForTotal(R(4, null), 1.61)!;
    expect(Math.max(...eq) - Math.min(...eq)).toBeLessThanOrEqual(0.0101);
    expect(Math.round(eq.reduce((s, x) => s + x, 0) * 100)).toBe(150);
  });
  it("กลับมาเท่าค่าเริ่ม = null · เกินขอบเขต = ตัดที่ขอบ", () => {
    expect(levelHeightsForTotal(R(4, [0.5, 0.5, 0.5, 0.5]), 1.91)).toBeNull();
    const [lo, hi] = rackTotalLimit(2);
    expect(rackTotalHeight(R(2, levelHeightsForTotal(R(2, null), 99)))).toBe(hi);
    expect(rackTotalHeight(R(2, levelHeightsForTotal(R(2, null), 0)))).toBe(lo);
  });
  it("แปลงหน่วย ม. ↔ ซม./มม. ไม่มีเศษทศนิยมเพี้ยน · ละเอียด 1 ซม.", () => {
    expect(toLenUnit(0.6, "cm")).toBe(60);
    expect(toLenUnit(1.23, "mm")).toBe(1230);
    expect(toLenUnit(0.07, "m")).toBe(0.07);
    expect(fromLenUnit(75, "cm")).toBe(0.75);
    expect(fromLenUnit(1234, "mm")).toBe(1.23);
  });
});

// ── หน้าตาตึกจากข้างนอก + ของตกแต่ง (2026-12-09) ──
import { buildingStyle, cleanBuildingStyle, cleanDecor, cleanSite } from "../warehouse-layout";
import { perimeterOpenings, autoOpenings } from "../../components/warehouse-3d/exterior";
describe("ดีไซน์ตึก + ของตกแต่ง", () => {
  it("ค่าเริ่ม = ปูน หลังคาแบน ป้าย+ลายหน้าต่างเปิด · เก็บเฉพาะค่าที่ต่าง", () => {
    const st = buildingStyle({ style: null });
    expect(st).toMatchObject({ material: "concrete", roof: "flat", sign: true, autoWindows: true, wall: "#E9E4DA" });
    expect(cleanBuildingStyle({ material: "concrete", roof: "flat", sign: true, frame: "#444441" })).toBeNull();
    expect(cleanBuildingStyle({ material: "brick", roof: "saw", wall: "#abcdef", sign: false, auto_windows: false, junk: 1 } as never))
      .toEqual({ material: "brick", roof: "saw", wall: "#ABCDEF", sign: false, auto_windows: false });
    expect(cleanBuildingStyle({ material: "gold", wall: "red" } as never)).toBeNull();
    expect(buildingStyle({ style: { material: "metal" } }).wall).toBe("#B9C3CC");
    expect(cleanBuilding({ code: "a", style: { roof: "gable" } }).style).toEqual({ roof: "gable" });
  });
  it("ของตกแต่ง: ตัดชนิดแปลก/ขนาดเพี้ยน · ว่าง = null", () => {
    expect(cleanDecor([])).toBeNull();
    expect(cleanDecor("x")).toBeNull();
    const d = cleanDecor([{ id: "a1", kind: "tree", x: -3, y: 2, w: 0.01, d: 999 }, { id: "b", kind: "ufo", x: 0, y: 0, w: 1, d: 1 }, { kind: "car" }]);
    expect(d).toEqual([{ id: "a1", kind: "tree", x: 0, y: 2, w: 0.3, d: 200 }]);
    expect(cleanSite({ name: "s", decor: [{ id: "c", kind: "car", x: 1, y: 1, w: 1.8, d: 4.5, color: "#ff0000" }] }).decor).toEqual([{ id: "c", kind: "car", x: 1, y: 1, w: 1.8, d: 4.5, color: "#FF0000" }]);
  });
  it("หน้าต่างด้านนอก = หน้าต่างบนผนังรอบตึกจริง (ผนังภายในไม่นับ)", () => {
    const W = 9, D = 20, T = 0.2;
    const parts = [
      { id: "w1", floor_id: "f", kind: "window" as const, label: "", pos_x: W, pos_y: 2.5, width: T, depth: 1.4 },
      { id: "d1", floor_id: "f", kind: "door" as const, label: "", pos_x: 3, pos_y: D, width: 1.5, depth: T },
      { id: "iw", floor_id: "f", kind: "wall" as const, label: "", pos_x: 4, pos_y: 5, width: T, depth: 6 },
      { id: "w2", floor_id: "f", kind: "window" as const, label: "", pos_x: 4, pos_y: 6, width: T, depth: 1 },
    ];
    const ops = perimeterOpenings(parts, W, D, 3);
    expect(ops.map((o) => [o.face, o.a, o.len, o.door])).toEqual([["e", 2.5, 1.4, false], ["s", 3, 1.5, true]]);
    expect(ops[0].sill).toBe(0.8);
  });
  it("ลายหน้าต่างอัตโนมัติ: ชั้นล่างมีประตูหน้า ไม่มีหน้าต่างทับประตู", () => {
    const g = autoOpenings(9, 20, 3, true);
    const door = g.find((o) => o.door)!;
    expect(door.face).toBe("s");
    expect(g.filter((o) => !o.door && o.face === "s").every((o) => o.a + o.len <= door.a - 0.3 || o.a >= door.a + door.len + 0.3)).toBe(true);
    expect(autoOpenings(9, 20, 3, false).some((o) => o.door)).toBe(false);
    expect(autoOpenings(9, 20, 3, false).filter((o) => o.face === "e").length).toBe(6);
  });
});

// ── ของอยู่ช่องไหน (ภาพรวมคลัง · 2026-12-09) ──
import { binLocations, placedByZone } from "../warehouse-layout";
describe("binLocations", () => {
  const tree = {
    buildings: [{ id: "b1", site_id: "s", code: "A", name: "ตึก A", pos_x: 0, pos_y: 0, width: 10, depth: 10, sort: 0 }],
    floors: [{ id: "f1", building_id: "b1", name: "2F", sort: 0 }],
    racks: [{ id: "r1", floor_id: "f1", code: "R-03", pos_x: 0, pos_y: 0, width: 2, depth: 0.6, levels: 3, bins: 2, warehouse_id: "FG" },
            { id: "r2", floor_id: "f1", code: "R-04", pos_x: 3, pos_y: 0, width: 2, depth: 0.6, levels: 3, bins: 2, warehouse_id: null }],
    items: [],
  } as never;
  it("รวมของวางตรง + ในกล่องช่องเดียวกัน · ไม่มีโซน = ไม่นับ", () => {
    const items = [
      { id: "i1", floor_id: "f1", rack_id: "r1", level: 1, bin: 2, sku_id: "S1", code: "S1", name: "", qty: 3, note: "" },
      { id: "i2", floor_id: "f1", rack_id: "r2", level: 1, bin: 1, sku_id: "S1", code: "S1", name: "", qty: 9, note: "" },
    ] as never;
    const boxes = [{ id: "x", rack_id: "r1", level: 1, bin: 2, contents: [{ sku_id: "S1", code: "S1", name: "", qty: 2 }, { sku_id: "S2", code: "S2", name: "", qty: 1 }] }] as never;
    const locs = binLocations(tree, items, boxes);
    expect(locs).toEqual([
      { warehouse_id: "FG", sku_id: "S1", code: "A-2F-R-03-1-2", qty: 5 },
      { warehouse_id: "FG", sku_id: "S2", code: "A-2F-R-03-1-2", qty: 1 },
    ]);
    expect(placedByZone(locs)).toEqual({ FG: 6 });
  });
});
