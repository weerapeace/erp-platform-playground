import { describe, expect, it } from "vitest";
import { countImages, flattenTrendImages, groupByTheme, nextThemes, withThemes, SEARCH_TERM_MAX, cleanSearchTerms, pinterestSearchUrl } from "../trend-themes";
import { cleanTrendRefMeta } from "../creative-trends-meta";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const trends: Parameters<typeof flattenTrendImages>[0] = [
  { id: "q1", title: "2027 Q1", is_active: true, ref_images: ["a", "b", "c"], ref_meta: { a: { themes: [A, B] }, b: { themes: [A], note: "x" } } },
  { id: "old", title: "เก่า", is_active: false, ref_images: ["z"], ref_meta: {} },
];

describe("เทรนด์ 2 ชั้น", () => {
  it("รูปเดียวอยู่ได้หลายหมวด · ในกรุไม่นับ · รวมประเภทไม่นับซ้ำ", () => {
    const g = groupByTheme(flattenTrendImages(trends), [A, B]);
    expect(g.byTheme.get(A)!.map((x) => x.key)).toEqual(["a", "b"]);
    expect(g.byTheme.get(B)!.map((x) => x.key)).toEqual(["a"]);
    expect(g.unsorted.map((x) => x.key)).toEqual(["c"]);
    expect(countImages(g.byTheme, [A, B])).toBe(2);
  });
  it("ลบหมวดแล้วรูปกลับไปยังไม่แยกหมวด", () => {
    expect(groupByTheme(flattenTrendImages(trends), [B]).unsorted.map((x) => x.key)).toEqual(["b", "c"]);
  });
  it("เพิ่ม / ย้าย / เอาออก", () => {
    expect(nextThemes([A], [A, B])).toEqual([A, B]);
    expect(nextThemes([A], [B], [A])).toEqual([B]);
    expect(nextThemes([A, B], [], [A])).toEqual([B]);
  });
  it("แก้หมวดไม่ทำโน้ตหาย · เหลือว่าง = ไม่เก็บ", () => {
    expect(withThemes(trends[0].ref_meta, "b", [])).toEqual({ a: { themes: [A, B] }, b: { note: "x" } });
    expect(withThemes({ a: { themes: [A] } }, "a", [])).toEqual({});
  });
  it("ล้างค่า: เก็บเฉพาะรหัสที่ถูกรูปแบบ ไม่ซ้ำ", () => {
    expect(cleanTrendRefMeta({ a: { themes: [A, A, "x", 5] }, b: { themes: ["bad"] } })).toEqual({ a: { themes: [A] } });
  });
});

describe("คำค้น Pinterest", () => {
  it("ตัดช่องว่าง คำซ้ำ และเกินจำนวน", () => {
    expect(cleanSearchTerms(["  flash   photo ", "Flash Photo", "", 5, "bag"])).toEqual(["flash photo", "bag"]);
    expect(cleanSearchTerms(Array.from({ length: 30 }, (_, i) => `w${i}`))).toHaveLength(SEARCH_TERM_MAX);
    expect(cleanSearchTerms(null)).toEqual([]);
  });
  it("ลิงก์ค้นหาเข้ารหัสอักขระพิเศษ", () => {
    expect(pinterestSearchUrl("bag & ลายเสือ")).toBe(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent("bag & ลายเสือ")}`);
  });
});
