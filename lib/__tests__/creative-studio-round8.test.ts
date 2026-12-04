/** 🎨 Creative Studio รอบ 8 — ฟอนต์ Google · ป้าย/สติกเกอร์ · ข้อความ AI · Freepik · ของจริงในกล่อง */
import { describe, expect, it } from "vitest";
import { GOOGLE_PICK_MAX, GOOGLE_THAI_FONTS, cleanGooglePicks, findGoogleFont, googleFontName, googleFontUrl } from "@/lib/brand-fonts-catalog";
import { ELEMENT_STYLES, cleanFreepikHits, cleanFreepikTerm, cleanWhat, elementPrompt, freepikSearchUrl, parseCopyOptions } from "@/lib/creative-studio-elements";
import { cleanFill, normalizeResult, priceFromSkus, zoneFillKind } from "@/lib/creative-studio-refs";
import { docFromRead } from "@/lib/creative-studio-drafts";

const UUID = "11111111-2222-3333-4444-555555555555";

describe("คลังฟอนต์ Google (ไทย ฟรี)", () => {
  it("มีอย่างน้อย 30 ฟอนต์ และชื่อโฟลเดอร์ไม่ซ้ำ", () => {
    expect(GOOGLE_THAI_FONTS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(GOOGLE_THAI_FONTS.map((f) => f.dir)).size).toBe(GOOGLE_THAI_FONTS.length);
  });
  it("ลิงก์ไฟล์ = google/fonts บน GitHub · น้ำหนักที่ไม่มี = null", () => {
    const kanit = findGoogleFont("kanit")!;
    expect(googleFontUrl(kanit, "Bold")).toBe("https://raw.githubusercontent.com/google/fonts/main/ofl/kanit/Kanit-Bold.ttf");
    expect(googleFontUrl(kanit, "Nope")).toBeNull();
    expect(googleFontName(kanit, "Regular")).toBe("Kanit");
    expect(googleFontName(kanit, "Bold")).toBe("Kanit Bold");
  });
  it("ฟอนต์แบบ variable ใช้ไฟล์เดียว", () => {
    const v = GOOGLE_THAI_FONTS.find((f) => f.variable)!;
    expect(googleFontUrl(v, v.weights[0])).toContain(encodeURIComponent(v.variable!));
  });
  it("cleanGooglePicks: ตัดของนอกคลัง/ซ้ำ · ไม่เกินเพดาน", () => {
    const picks = cleanGooglePicks([{ dir: "kanit", weight: "Bold" }, { dir: "kanit", weight: "Bold" }, { dir: "hack", weight: "Bold" }, { dir: "kanit", weight: "Nope" }, null]);
    expect(picks).toEqual([{ dir: "kanit", weight: "Bold" }]);
    const many = GOOGLE_THAI_FONTS.flatMap((f) => f.weights.map((w) => ({ dir: f.dir, weight: w })));
    expect(cleanGooglePicks(many).length).toBe(GOOGLE_PICK_MAX);
    expect(cleanGooglePicks("x")).toEqual([]);
  });
});

describe("ป้าย/สติกเกอร์ + ข้อความ AI", () => {
  it("prompt ป้ายใส่สิ่งที่ขอ + พื้นใส + สีที่ถูกต้องเท่านั้น", () => {
    const p = elementPrompt({ what: "  SALE   50% ", styleKey: ELEMENT_STYLES[0].key, colors: ["#ff0000", "red", "#00ff00"], mood: "สดใส" });
    expect(p).toContain("SALE 50%");
    expect(p.toLowerCase()).toContain("transparent");
    expect(p).toContain("#ff0000");
    expect(p).not.toContain(" red");
  });
  it("cleanWhat ยุบช่องว่าง + จำกัดความยาว", () => {
    expect(cleanWhat("  a   b ")).toBe("a b");
    expect(cleanWhat("x".repeat(500)).length).toBeLessThanOrEqual(200);
  });
  it("parseCopyOptions: JSON ในข้อความ · รายการเลขนำหน้า · ไม่ซ้ำ · ไม่เกิน 5", () => {
    expect(parseCopyOptions('ok ```json\n{"options":["ลด 50%","ซื้อ 1 แถม 1"]}\n```')).toEqual(["ลด 50%", "ซื้อ 1 แถม 1"]);
    expect(parseCopyOptions("1. หนึ่ง\n2) สอง\n- \"สาม\"\nสอง")).toEqual(["หนึ่ง", "สอง", "สาม"]);
    expect(parseCopyOptions(["a", "b", "c", "d", "e", "f"]).length).toBe(5);
    expect(parseCopyOptions("")).toEqual([]);
  });
});

describe("Freepik", () => {
  it("ลิงก์หน้าค้นหา (ฟรี) — สติกเกอร์ไป Flaticon · อื่น ๆ ไป Freepik", () => {
    expect(freepikSearchUrl("star", "sticker")).toBe("https://www.flaticon.com/search?word=star&type=sticker");
    expect(freepikSearchUrl("ดาว", "vector")).toContain("freepik.com/search");
    expect(freepikSearchUrl("ดาว", "vector")).toContain("type=vector");
    expect(freepikSearchUrl("")).toContain("query=sticker");
  });
  it("cleanFreepikTerm / cleanFreepikHits ตัดของแปลก", () => {
    expect(cleanFreepikTerm("  a  b ")).toBe("a b");
    const hits = cleanFreepikHits({ data: [
      { id: 123, name: "Star", thumbnails: [{ url: "https://cdn-icons-png.flaticon.com/512/1/1.png" }] },
      { id: "x1", name: "bad id", thumbnails: [{ url: "https://a/b.png" }] },
      { id: 5, name: "http thumb", thumbnails: [{ url: "http://a/b.png" }] },
    ] });
    expect(hits).toEqual([{ id: "123", title: "Star", thumb: "https://cdn-icons-png.flaticon.com/512/1/1.png" }]);
    expect(cleanFreepikHits(null)).toEqual([]);
  });
});

describe("ของจริงในกล่อง", () => {
  it("ชนิดกล่อง → ปุ่มที่โชว์", () => {
    expect(zoneFillKind("logo")).toBe("asset");
    expect(zoneFillKind("image")).toBe("asset");
    expect(zoneFillKind("product")).toBe("sku");
    expect(zoneFillKind("price")).toBe("price");
    expect(zoneFillKind("badge")).toBe("element");
    expect(zoneFillKind("headline")).toBe("copy");
  });
  it("cleanFill เก็บเฉพาะค่าที่ถูก", () => {
    expect(cleanFill(null)).toBeUndefined();
    expect(cleanFill({ r2: "../etc", price: -1 })).toBeUndefined();
    expect(cleanFill({ r2: "assets/a.png", label: "Logo", src: { kind: "asset", id: UUID } })).toEqual({ r2: "assets/a.png", label: "Logo", src: { kind: "asset", id: UUID } });
    expect(cleanFill({ price: 199, compare: 150 })).toEqual({ price: 199 });
    expect(cleanFill({ price: 199, compare: 299 })).toEqual({ price: 199, compare: 299 });
    expect(cleanFill({ src: { kind: "hack", id: UUID } })).toBeUndefined();
  });
  it("priceFromSkus: ราคาต่ำสุด + ราคาเต็มถ้าสูงกว่า", () => {
    expect(priceFromSkus([])).toBeNull();
    expect(priceFromSkus([{ list_price: 0 }, { list_price: null }])).toBeNull();
    expect(priceFromSkus([{ list_price: 299, fake_price: 399 }, { list_price: 259, fake_price: 399 }])).toEqual({ price: 259, compare: 399, range: true });
    expect(priceFromSkus([{ list_price: 299, fake_price: 199 }])).toEqual({ price: 299, range: false });
  });
  it("ผลอ่านเก็บของในกล่องไว้ แล้วแบบร่างใช้รูป/ราคาจริง", () => {
    const read = normalizeResult({ palette: [], fonts: [], mood: "", notes: "", zones: [
      { t: "logo", x: 0.1, y: 0.1, w: 0.2, h: 0.1, c: "", f: { r2: "assets/logo.png", src: { kind: "asset", id: UUID } } },
      { t: "price", x: 0.5, y: 0.6, w: 0.3, h: 0.1, c: "", f: { price: 259, compare: 399 } },
    ] });
    expect(read.zones[0].f?.r2).toBe("assets/logo.png");
    const doc = docFromRead(read, { w: 1080, h: 1080 });
    const imgEl = doc.els.find((e) => e.kind === "image") as { src?: string } | undefined;
    expect(imgEl?.src).toBe("r2:assets/logo.png");
    const texts = doc.els.filter((e) => e.kind === "text").map((e) => (e as { text?: string }).text ?? "");
    expect(texts.some((t) => t.includes("259"))).toBe(true);
    expect(texts.some((t) => t.includes("399"))).toBe(true);
  });
});
