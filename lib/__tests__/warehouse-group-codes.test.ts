import { describe, expect, it } from "vitest";
import { binCodeLabel, binCodeParts, groupCovers, groupsOfBin, GroupAwareMap, GroupAwareSet, holderGroupCode, isGroupCode, levelGroupCode } from "../warehouse-layout";
import { binProgress } from "../stock-count-round";

describe("นับทั้งชั้น / ทั้งตู้ (รหัสกลุ่ม)", () => {
  it("แยกส่วนรหัส · รหัสชั้นวางมีขีดก็ได้", () => {
    expect(binCodeParts("A-2F-A-03-2-1")).toEqual({ base: "A-2F-A-03", level: 2, bin: 1 });
    expect(levelGroupCode("A-2F-A-03-2-1")).toBe("A-2F-A-03-2-0");
    expect(holderGroupCode("A-2F-A-03-2-1")).toBe("A-2F-A-03-0-0");
    expect(isGroupCode("A-2F-A-03-2-0")).toBe(true);
    expect(isGroupCode("A-2F-A-03-2-1")).toBe(false);
  });
  it("กลุ่มครอบช่อง", () => {
    expect(groupsOfBin("A-1F-R-1-3")).toEqual(["A-1F-R-1-0", "A-1F-R-0-0"]);
    expect(groupCovers("A-1F-R-1-0", "A-1F-R-1-3")).toBe(true);
    expect(groupCovers("A-1F-R-1-0", "A-1F-R-10-3")).toBe(false);
    expect(groupCovers("A-1F-R-0-0", "A-1F-R-10-3")).toBe(true);
    expect(groupCovers("A-1F-R-0-0", "A-1F-R2-1-1")).toBe(false);
  });
  it("สถานะ/นับแล้ว ดูกลุ่มด้วย", () => {
    const m = new GroupAwareMap<string>([["A-1F-R-2-0", "ok"]]);
    expect(m.get("A-1F-R-2-3")).toBe("ok");
    expect(m.has("A-1F-R-1-3")).toBe(false);
    const s = new GroupAwareSet(["A-1F-R-0-0"]);
    expect(s.has("A-1F-R-4-1")).toBe(true);
  });
  it("ความคืบหน้ารอบ: นับทั้งชั้น = ทุกช่องในชั้นนับแล้ว", () => {
    const bins = ["A-1F-R-1-1", "A-1F-R-1-2", "A-1F-R-2-1"];
    const p = binProgress(bins, [{ product_id: "x", system_qty: 0, counted_qty: 5, location_code: "A-1F-R-1-0" } as never], []);
    expect(p.counted).toBe(2);
  });
  it("ชื่อที่โชว์", () => {
    expect(binCodeLabel("A-1F-R-2-0")).toContain("2");
    expect(binCodeLabel("A-1F-R-2-1")).toBe("A-1F-R-2-1");
  });
});
