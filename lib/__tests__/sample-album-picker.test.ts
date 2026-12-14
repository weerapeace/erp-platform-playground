import { describe, expect, it } from "vitest";
import { pageNumbers } from "@/lib/page-numbers";
import { albumInRange, priorityFirst } from "@/lib/sample-images";

describe("pageNumbers (Pager numbers)", () => {
  it("7 หน้าลงมาโชว์ครบ", () => {
    expect(pageNumbers(0, 1)).toEqual([0]);
    expect(pageNumbers(3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("หน้าแรก · หน้าปัจจุบัน ±1 · หน้าสุดท้าย + …", () => {
    expect(pageNumbers(0, 15)).toEqual([0, 1, 2, 3, null, 14]);
    expect(pageNumbers(7, 15)).toEqual([0, null, 6, 7, 8, null, 14]);
    expect(pageNumbers(14, 15)).toEqual([0, null, 11, 12, 13, 14]);
  });
  it("ไม่มีเลขซ้ำ และมีหน้าปัจจุบันเสมอ", () => {
    for (let pages = 1; pages <= 30; pages++) for (let p = 0; p < pages; p++) {
      const nums = pageNumbers(p, pages).filter((n): n is number => n !== null);
      expect(new Set(nums).size).toBe(nums.length);
      expect(nums).toContain(p);
      expect(nums[0]).toBe(0);
      expect(nums[nums.length - 1]).toBe(pages - 1);
    }
  });
});

describe("albumInRange (เวลาไทย)", () => {
  const now = new Date("2026-12-14T03:00:00Z");   // 14 ธ.ค. 10:00 เวลาไทย
  it("วันนี้ = วันที่ไทย ไม่ใช่ UTC", () => {
    expect(albumInRange("2026-12-13T18:00:00Z", "today", now)).toBe(true);    // 14 ธ.ค. 01:00 ไทย
    expect(albumInRange("2026-12-13T16:00:00Z", "today", now)).toBe(false);   // 13 ธ.ค. 23:00 ไทย
  });
  it("7 วัน / เดือนนี้ / ทุกวัน", () => {
    expect(albumInRange("2026-12-08T05:00:00Z", "7d", now)).toBe(true);
    expect(albumInRange("2026-12-07T05:00:00Z", "7d", now)).toBe(false);
    expect(albumInRange("2026-12-01T00:00:00Z", "month", now)).toBe(true);
    expect(albumInRange("2026-11-30T16:00:00Z", "month", now)).toBe(false);
    expect(albumInRange(null, "all", now)).toBe(true);
    expect(albumInRange(null, "today", now)).toBe(false);
  });
});

describe("priorityFirst", () => {
  const a = (id: string, parent: string[] = [], sku: string[] = []) => ({ id, parent_sku_codes: parent, sku_codes: sku });
  it("อัลบั้มที่มีสินค้าของงานขึ้นก่อน คงลำดับเดิม", () => {
    const list = [a("1"), a("2", ["KCPB018"]), a("3"), a("4", [], ["KCPB018-RD"])];
    expect(priorityFirst(list, ["kcpb018"]).map((x) => x.id)).toEqual(["2", "4", "1", "3"]);
  });
  it("ไม่มีรหัส = ลำดับเดิม", () => {
    const list = [a("1"), a("2", ["X"])];
    expect(priorityFirst(list, undefined).map((x) => x.id)).toEqual(["1", "2"]);
    expect(priorityFirst(list, []).map((x) => x.id)).toEqual(["1", "2"]);
  });
});
