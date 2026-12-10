import { describe, expect, it } from "vitest";
import { ITEM_DEF, ITEM_KINDS } from "@/lib/warehouse-layout";
import { LIB_CATS, ITEM_CAT, libraryEntries, libraryCats, searchLibrary, pushLibRecent, toggleLibFav, parseIdList } from "@/lib/warehouse-library";

const all = libraryEntries();
describe("คลังวัตถุ 3 โหมด (2026-12-10)", () => {
  it("ทุกชนิดวัตถุอยู่ในหมวดที่มีจริง และโหมดตรงกัน (ไฟ = โหมดไฟ)", () => {
    for (const k of ITEM_KINDS) {
      if (ITEM_DEF[k].ref) continue;   // คลังเฟอร์นิเจอร์: หมวดตามแต่ละรายการ (เทสต์ warehouse-catalog)
      const c = LIB_CATS.find((x) => x.key === ITEM_CAT[k]);
      expect(c, k).toBeTruthy();
      expect(c!.mode).toBe(ITEM_DEF[k].light ? "light" : "obj");
    }
  });
  it("id ไม่ซ้ำ และทุกชิ้นมีชื่อไทย+อังกฤษ", () => {
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    for (const e of all) { expect(e.th.length, e.id).toBeGreaterThan(0); expect(e.en.length, e.id).toBeGreaterThan(0); expect(e.en).not.toBe(e.th); }
  });
  it("ประตู·หน้าต่างมีประตู หน้าต่าง ผนังพิเศษ บันได", () => {
    const keys = libraryCats("open", all).map((c) => c.key);
    expect(keys).toEqual(["door", "window", "wallsp", "struct"]);
    expect(all.some((e) => e.id === "part:stairs")).toBe(true);
  });
  it("หมวดที่ยังไม่มีของซ่อน", () => {
    expect(libraryCats("light", all).map((c) => c.key)).toEqual(["ceiling", "wallspot", "emergency", "outdoor"]);   // รอบ 4 เติมครบทุกหมวดไฟ
  });
  it("ค้นได้ทั้งไทยและอังกฤษ ทุกคำต้องเจอ", () => {
    expect(searchLibrary(all, "locker").map((e) => e.id)).toContain("item:locker");
    expect(searchLibrary(all, "ล็อกเกอร์").map((e) => e.id)).toContain("item:locker");
    expect(searchLibrary(all, "ประตู กระจก").map((e) => e.id)).toContain("part:door:glass");
    expect(searchLibrary(all, "ประตู กระจก").map((e) => e.id)).not.toContain("part:door:roller");
    expect(searchLibrary(all, "ไฟเพดาน").every((e) => e.mode === "light")).toBe(true);   // ชื่อหมวดก็ค้นได้
    expect(searchLibrary(all, "  ").length).toBe(all.length);
  });
  it("ใช้ล่าสุด: ล่าสุดก่อน ไม่ซ้ำ จำกัดจำนวน · โปรด: กดซ้ำ = เอาออก", () => {
    expect(pushLibRecent(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(pushLibRecent(["a", "b"], "x", 2)).toEqual(["x", "a"]);
    expect(toggleLibFav(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleLibFav(["a", "b"], "a")).toEqual(["b"]);
    expect(parseIdList(["a", 3, "b"])).toEqual(["a", "b"]);
    expect(parseIdList("x")).toBeNull();
  });
});
