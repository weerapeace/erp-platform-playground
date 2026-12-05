import { describe, expect, it } from "vitest";
import { decodePairCode, encodePairCode, isExtTokenShape } from "@/lib/book-ext";
import { bestBooks, decodePair, missingInSeries, pickResult, seriesWithMissing, shopUrl, SHOPS } from "../../extensions/book-cover-chrome/match.js";

const TOKEN = "erp_ext_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6";

describe("ส่วนเสริมปกหนังสือ — รหัสจับคู่", () => {
  it("เข้ารหัส/ถอดได้ตรง ทั้งฝั่งเว็บและฝั่งส่วนเสริม", () => {
    const code = encodePairCode("https://isgtrading.com/", TOKEN);
    expect(decodePairCode(code)).toEqual({ base: "https://isgtrading.com", token: TOKEN });
    expect(decodePair(code)).toEqual({ base: "https://isgtrading.com", token: TOKEN });
  });
  it("รับ http เฉพาะ localhost · กุญแจผิดรูป/รหัสมั่ว = null", () => {
    expect(decodePairCode(encodePairCode("http://localhost:3000", TOKEN))).not.toBeNull();
    expect(decodePairCode(encodePairCode("http://evil.com", TOKEN))).toBeNull();
    expect(decodePairCode(encodePairCode("https://isgtrading.com", "erp_pat_" + "x".repeat(32)))).toBeNull();
    expect(decodePairCode("bookext1.!!!")).toBeNull();
    expect(decodePair("hello")).toBeNull();
    expect(isExtTokenShape(TOKEN)).toBe(true);
    expect(isExtTokenShape("erp_pat_" + "a".repeat(32))).toBe(false);
  });
});

describe("ส่วนเสริมปกหนังสือ — จับคู่ชื่อ", () => {
  const books = [
    { id: "1", title: "ดาบพิฆาตอสูร เล่ม 5", series: "ดาบพิฆาตอสูร", volume: "5", has_cover: false },
    { id: "2", title: "ดาบพิฆาตอสูร เล่ม 15", series: "ดาบพิฆาตอสูร", volume: "15", has_cover: true },
    { id: "3", title: "ดาบ เล่ม 5", series: "ดาบ", volume: "5", has_cover: false },
    { id: "4", title: "ดาบพิฆาตอสูร เล่ม 6", series: "ดาบพิฆาตอสูร", volume: "6", has_cover: false },
  ];
  it("หน้าสินค้า → เล่มที่ใช่ (ชื่อชุดยาวชนะ · 5 ≠ 15)", () => {
    const r = bestBooks("ดาบพิฆาตอสูร เล่ม 5 (Mg)", books);
    expect(r[0].id).toBe("1");
    expect(r.map((b: { id: string }) => b.id)).not.toContain("2");
  });
  it("ผลค้นร้าน → ฉบับปกติ (ชื่อสั้นสุด + มีรูป) · เล่มไม่ตรง = ไม่เอา", () => {
    const results = [
      { title: "ดาบพิฆาตอสูร เล่ม 15", img: "https://x/15.jpg", href: "https://x/15" },
      { title: "ดาบพิฆาตอสูร เล่ม 5 สู่นรกภูมิ", img: "https://x/n.jpg", href: "https://x/n" },
      { title: "ดาบพิฆาตอสูร เล่ม 5", img: "https://x/5.jpg", href: "https://x/5" },
    ];
    expect(pickResult(results, books[0])?.href).toBe("https://x/5");
    expect(pickResult(results, books[3])).toBeNull();
  });
  it("ชุดที่ยังขาดปก + เล่มที่ต้องหาเรียงตามเลข · ลิงก์ร้านใส่คำค้น", () => {
    expect(seriesWithMissing(books)[0]).toEqual({ series: "ดาบพิฆาตอสูร", missing: 2, total: 3 });
    expect(missingInSeries(books, "ดาบพิฆาตอสูร").map((b: { volume: string }) => b.volume)).toEqual(["5", "6"]);
    expect(shopUrl(SHOPS[0], "ก ข")).toBe("https://www.naiin.com/search-result?title=%E0%B8%81%20%E0%B8%82");
  });
});
