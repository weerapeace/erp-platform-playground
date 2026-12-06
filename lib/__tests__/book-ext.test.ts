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

describe("อ่านว่าเป็นเล่มไหน (ฟรีจากข้อความ · ผล AI)", () => {
  const lib = [
    { id: "7", title: "ดาบพิฆาตอสูร เล่ม 7", series: "ดาบพิฆาตอสูร", volume: "7", has_cover: false },
    { id: "17", title: "ดาบพิฆาตอสูร เล่ม 17", series: "ดาบพิฆาตอสูร", volume: "17", has_cover: false },
    { id: "95", title: "ดาบพิฆาตอสูร เล่ม 95", series: "ดาบพิฆาตอสูร", volume: "95", has_cover: false },
  ];
  it("เลขเล่มที่บอกชัด ชนะเลขอื่นในข้อความ · เลขไทยได้ · Vol.07 ได้", async () => {
    const { explicitVol, bestBooks } = await import("../../extensions/book-cover-chrome/match.js");
    expect(explicitVol("ดาบพิฆาตอสูร เล่ม 7 NEW EDITION ราคา 95")).toBe("7");
    expect(explicitVol("Kimetsu Vol. 07")).toBe("7");
    expect(explicitVol("ดาบพิฆาตอสูร เล่ม ๑๗")).toBe("17");
    expect(explicitVol("ดาบพิฆาตอสูร")).toBe("");
    expect(bestBooks("ดาบพิฆาตอสูร เล่ม 7 ราคา 95 บาท", lib).map((b) => b.id)).toEqual(["7"]);
    expect(bestBooks("ดาบพิฆาตอสูร เล่ม ๑๗", lib).map((b) => b.id)).toEqual(["17"]);
  });
  it("ไล่แหล่งข้อความตามลำดับ ใช้แหล่งแรกที่เจอ", async () => {
    const { matchFromTexts, aiText } = await import("../../extensions/book-cover-chrome/match.js");
    const r = matchFromTexts([{ from: "AI", text: "" }, { from: "ชื่อรูป", text: "ปกหนังสือ" }, { from: "ชื่อหน้า", text: "ดาบพิฆาตอสูร เล่ม 17" }], lib);
    expect(r.from).toBe("ชื่อหน้า");
    expect(r.books[0].id).toBe("17");
    expect(matchFromTexts([{ from: "x", text: "วันพีช เล่ม 7" }], lib).books).toEqual([]);
    expect(aiText({ title: "ดาบพิฆาตอสูร 7", series: "ดาบพิฆาตอสูร", volume: "7" })).toBe("ดาบพิฆาตอสูร เล่ม 7 · ดาบพิฆาตอสูร 7");
    expect(matchFromTexts([{ from: "AI", text: aiText({ title: "", series: "ดาบพิฆาตอสูร", volume: "7" }) }], lib).books[0].id).toBe("7");
  });
  it("คลิปบอร์ด HTML → ลิงก์รูป + alt · ชื่อไฟล์ทั่วไปไม่นับ", async () => {
    const { htmlImg, fileText } = await import("../../extensions/book-cover-chrome/match.js");
    expect(htmlImg(`<meta charset="utf-8"><img src="https://x.com/a.jpg?v=1&amp;w=2" alt="ดาบพิฆาตอสูร เล่ม 7"/>`))
      .toEqual({ src: "https://x.com/a.jpg?v=1&w=2", alt: "ดาบพิฆาตอสูร เล่ม 7" });
    expect(htmlImg(`<img src='https://x.com/b.png'>`)).toEqual({ src: "https://x.com/b.png", alt: "" });
    expect(htmlImg("")).toEqual({ src: "", alt: "" });
    expect(fileText("image.png")).toBe("");
    expect(fileText("IMG_20261206_1234.jpg")).toBe("");
    expect(fileText("ภาพหน้าจอ 2026-12-06 101010.png")).toBe("");
    expect(fileText("ดาบพิฆาตอสูร_เล่ม_7.jpg")).toBe("ดาบพิฆาตอสูร เล่ม 7");
  });
  it("AI เจอหลายเล่มในรูป → เลือกหน้าปกที่มั่นใจสุด", async () => {
    const { pickCoverDraft } = await import("@/lib/book-photo");
    const d = (o: Record<string, unknown>) => ({ title: "", series: "", volume: "", author: "", kind: "cover", confidence: 0.5, box: null, photo: 0, ...o }) as never;
    expect(pickCoverDraft([])).toBeNull();
    expect(pickCoverDraft([d({ title: "" })])).toBeNull();
    expect(pickCoverDraft([d({ title: "A", kind: "spine", confidence: 0.99 }), d({ title: "B", confidence: 0.6 })])?.title).toBe("B");
  });
});

describe("ร้านหาปก — Yaakz (เพิ่ม 2026-12-06)", () => {
  it("มีในส่วนเสริม + ลิงก์ค้นถูก", () => {
    const y = SHOPS.find((s) => s.id === "yaakz")!;
    expect(shopUrl(y, "One Piece เล่ม 6")).toBe("https://www.yaakz.com/search?q=One%20Piece%20%E0%B9%80%E0%B8%A5%E0%B9%88%E0%B8%A1%206");
  });
  it("ป๊อปเติมปกใน ERP: รายชื่อที่ตั้งเองได้ Yaakz ต่อท้ายครั้งเดียว", async () => {
    const { addNewDefaultShops, DEFAULT_COVER_SHOPS } = await import("@/lib/book-cover-shops");
    const mine = [{ id: "naiin", label: "นายอินทร์", url: "https://www.naiin.com/search-result?title={q}" }];
    expect(addNewDefaultShops(mine, null).map((s) => s.id)).toEqual(["naiin", "yaakz"]);
    expect(addNewDefaultShops(mine, DEFAULT_COVER_SHOPS.map((s) => s.id))).toBe(mine);
  });
});

describe("ตั้งร้านหาปก — ลำดับ + เปิด/ปิด เก็บในบัญชี (2026-12-06)", () => {
  it("ยังไม่เคยตั้ง = ค่าเริ่มต้น · ตั้งแล้ว = ตามลำดับ · ปิด = ไม่อยู่ในรายการที่ใช้หา", async () => {
    const m = await import("@/lib/book-cover-shops");
    expect(m.resolveCoverShops(null)).toBe(m.DEFAULT_COVER_SHOPS);
    const mine = m.moveShop(m.DEFAULT_COVER_SHOPS, 1, -1).map((s) => (s.id === "meb" ? { ...s, off: true } : s));
    const pref = m.parseCoverShopPref(JSON.parse(JSON.stringify(m.coverShopPrefOf(mine))))!;
    const ids = m.enabledCoverShops(m.resolveCoverShops(pref)).map((s) => s.id);
    expect(ids[0]).toBe("yaakz");
    expect(ids).not.toContain("meb");
  });
  it("ค่าผิดรูป = null · ย้ายเกินขอบ = เหมือนเดิม", async () => {
    const m = await import("@/lib/book-cover-shops");
    expect(m.parseCoverShopPref("x")).toBeNull();
    expect(m.moveShop(m.DEFAULT_COVER_SHOPS, 0, -1)).toBe(m.DEFAULT_COVER_SHOPS);
  });
});

describe("ส่วนเสริมตั้งร้านเอง (set_shops)", () => {
  it("เรียงใหม่ + ปิดร้าน · ร้านที่ไม่ได้ส่งมาต่อท้าย · id แปลกถูกข้าม", async () => {
    const { applyShopOrder } = await import("@/lib/book-cover-shops-server");
    const { DEFAULT_COVER_SHOPS } = await import("@/lib/book-cover-shops");
    const out = applyShopOrder(DEFAULT_COVER_SHOPS, [{ id: "yaakz" }, { id: "naiin", off: true }, { id: "zzz" }]);
    expect(out.map((s) => s.id).slice(0, 3)).toEqual(["yaakz", "naiin", "seed"]);
    expect(out[1].off).toBe(true);
    expect(out[0].off).toBeUndefined();
    expect(out).toHaveLength(DEFAULT_COVER_SHOPS.length);
  });
});

describe("เติมข้อมูลชุดฟรี — อ่านหน้าร้าน + รวมผล AniList", () => {
  const html = `<meta property="og:description" content="ข้ามเวลามาป่วนรัก เล่ม 6 E-Book การ์ตูน My Wife Is Wagatsuma-san เล่ม 6 ภารกิจ ผู้เขียน YUU KURAISHI">
<script type="application/ld+json">{"@type":"Product","name":"ข้ามเวลามาป่วนรัก เล่ม 6","category":"Media > E-Books","author":{"@type":"Person","name":"YUU KURAISHI"},"publisher":{"name":"วิบูลย์กิจ"},"offers":{"price":69},"isbn":"9000072581"}</script>`;
  it("JSON-LD → ผู้แต่ง/สำนักพิมพ์/ราคา · คำอธิบาย → ชื่ออังกฤษ (ไม่เอาชื่อผู้แต่ง)", async () => {
    const m = await import("@/lib/book-series-lookup");
    const ld = m.readJsonLd(html)!;
    expect(ld).toMatchObject({ author: "YUU KURAISHI", publisher: "วิบูลย์กิจ", price: 69 });
    expect(m.englishTitleFrom("ข้ามเวลามาป่วนรัก เล่ม 6 E-Book การ์ตูน My Wife Is Wagatsuma-san เล่ม 6 ผู้เขียน YUU KURAISHI", ["YUU KURAISHI"])).toBe("My Wife Is Wagatsuma-san");
  });
  it("รวมผล: AniList ให้จำนวนเล่ม/จบ/หมวดไทย · ร้านให้ราคา (อีบุ๊กติดป้าย)", async () => {
    const m = await import("@/lib/book-series-lookup");
    const r = m.mergeSeriesInfo({ title_en: "x y", author: "A", price: 69, ebook: true }, { title_en: "My Wife", genres: ["Comedy", "Romance", "Weird"], volumes: 13, status: "FINISHED" });
    expect(r.info).toMatchObject({ title_en: "My Wife", author: "A", price: 69, price_ebook: true, total_volumes: 13, series_status: "ended", category: "ตลก, โรแมนซ์" });
    expect(r.from.total_volumes).toBe("AniList");
  });
});

