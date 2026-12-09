import { describe, it, expect } from "vitest";
import type { WhLayoutTree, WhRack } from "@/lib/warehouse-layout";
import { allHolders, busyHolders, cleanPartInput, codeRange, myPartHolders, partOverlaps, scopeLabel, scopePreset, splitByZone, type CountPart } from "@/lib/stock-count-parts";

const rack = (id: string, code: string, floor: string, wh: string | null, parked = false): WhRack =>
  ({ id, floor_id: floor, code, pos_x: 0, pos_y: 0, width: 2, depth: 0.5, levels: 2, bins: 2, warehouse_id: wh, level_heights: null, parked });
const tree: Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items"> = {
  buildings: [{ id: "b1", site_id: "s1", code: "A", name: "ตึก NCM", pos_x: 0, pos_y: 0, width: 10, depth: 10, sort: 0 }],
  floors: [{ id: "f2", building_id: "b1", name: "2F", sort: 0 }, { id: "f3", building_id: "b1", name: "3F", sort: 1 }],
  racks: [
    rack("r1", "R-01", "f2", "fg"), rack("r2", "R-02", "f2", "online"), rack("r3", "R-03", "f2", "fg"), rack("r4", "R-04", "f2", "fg"),
    rack("r5", "R-05", "f2", "fg"), rack("r6", "R-06", "f2", null), rack("rp", "R-99", "f2", "fg", true), rack("t1", "T-01", "f3", "fg"),
  ],
  items: [],
};
const part = (id: string, holders: string[], by: string | null, cancelled = false): CountPart =>
  ({ id, label: id, holders, by, by_name: by ? by.split("@")[0] : null, cancelled_at: cancelled ? "2026-12-09T00:00:00Z" : null });

describe("ส่วนนับจากผังคลัง 3D", () => {
  it("ที่เก็บที่จอดไว้ที่พักไม่นับ · ชิปลัด ทั้งตึก/ชั้น/โซน", () => {
    expect(allHolders(tree).map((h) => h.id)).not.toContain("rp");
    expect(scopePreset(tree, { kind: "building", id: "b1" })).toHaveLength(7);
    expect(scopePreset(tree, { kind: "floor", id: "f2" })).toEqual(["r1", "r2", "r3", "r4", "r5", "r6"]);
    expect(scopePreset(tree, { kind: "zone", id: "online" })).toEqual(["r2"]);
  });

  it("ชื่อขอบเขต: ทั้งตึก / ทั้งชั้น / บางชั้นวาง", () => {
    expect(scopeLabel(tree, scopePreset(tree, { kind: "building", id: "b1" }))).toBe("ตึก NCM");
    expect(scopeLabel(tree, scopePreset(tree, { kind: "floor", id: "f2" }))).toBe("ตึก NCM ชั้น 2F");
    expect(scopeLabel(tree, ["r1", "r3"])).toBe("ตึก NCM 2F · R-01, R-03");
    expect(scopeLabel(tree, ["r1", "r3", "r4", "r5", "r2"])).toBe("ตึก NCM 2F · R-01–R-05");
    expect(scopeLabel(tree, ["r1", "r3", "r4", "r5"])).toBe("ตึก NCM 2F · R-01, R-03–R-05");
    expect(scopeLabel(tree, ["r1", "t1"])).toBe("ตึก NCM 2F · R-01 + ตึก NCM ชั้น 3F");
    expect(codeRange(["R-10", "R-2", "R-1"])).toBe("R-1, R-2, R-10");
    expect(codeRange(["R-01", "R-03", "R-05", "R-07", "R-09"])).toBe("R-01 … R-09 (5 ตัว)");
  });

  it("คละโซน → แยกตามโซน · ยังไม่ตั้งโซน = แยกไว้เตือน", () => {
    const s = splitByZone(tree, ["r1", "r2", "r6", "t1"]);
    expect(s.zones.get("fg")).toEqual(["r1", "t1"]);
    expect(s.zones.get("online")).toEqual(["r2"]);
    expect(s.noZone).toEqual(["r6"]);
  });

  it("กันซ้อน: เฉพาะส่วนที่ยังเปิดของรอบที่กำลังนับ", () => {
    const rounds = [
      { id: "c1", count_no: "SC-1", status: "counting", parts: [part("p1", ["r1", "r3"], "malee@x"), part("p2", ["r4"], "a@x", true)] },
      { id: "c2", count_no: "SC-2", status: "applied", parts: [part("p3", ["r5"], "b@x")] },
    ];
    expect([...busyHolders(rounds).keys()]).toEqual(["r1", "r3"]);
    const ov = partOverlaps(rounds, ["r3", "r4", "r5"]);
    expect(ov.map((o) => o.holder)).toEqual(["r3"]);
    expect(ov[0].count_no).toBe("SC-1");
  });

  it("ส่วนของฉัน = ที่เก็บในส่วนที่ฉันนับ (ไม่สนตัวพิมพ์ · ไม่รวมส่วนที่ยกเลิก)", () => {
    const parts = [part("p1", ["r1", "r3"], "Malee@X"), part("p2", ["r4"], "malee@x", true), part("p3", ["r5"], "other@x")];
    expect(myPartHolders(parts, "malee@x")).toEqual(["r1", "r3"]);
    expect(myPartHolders(parts, null)).toEqual([]);
  });

  it("ตรวจข้อมูลจากหน้าเว็บ", () => {
    expect(cleanPartInput({ holders: [] })).toBeNull();
    expect(cleanPartInput({ holders: ["r1", "r1", 5, ""], by: "  a@x ", by_name: "" })).toEqual({ holders: ["r1"], label: "", by: "a@x", by_name: null });
  });
});
