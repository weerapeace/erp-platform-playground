import { describe, it, expect } from "vitest";
import {
  rectsOverlap, canPlace, findFreeSpot, binCode, nextBuildingCode, nextFloorName, nextRackCode,
  copyFloorLayout, cleanRack, cleanZone, cleanBuilding, snap, type WhRack, type WhFloorZone,
  rotateRect, findNearestFreeSpot, aisleWarnings, gapsAround, alignRects, rowBlock, rackColor, shade, rackLevelHeights, resizeLevelHeights, DEFAULT_LEVEL_H, STOCK_KIND_COLOR,
} from "@/lib/warehouse-layout";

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
