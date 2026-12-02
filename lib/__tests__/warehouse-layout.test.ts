import { describe, it, expect } from "vitest";
import {
  rectsOverlap, canPlace, findFreeSpot, binCode, nextBuildingCode, nextFloorName, nextRackCode,
  copyFloorLayout, cleanRack, cleanZone, cleanBuilding, snap, type WhRack, type WhFloorZone,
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
