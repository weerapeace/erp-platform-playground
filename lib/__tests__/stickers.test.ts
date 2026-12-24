import { describe, expect, it } from "vitest";
import { brandColorMap, cleanPalettes, cleanStickerMap, filterStickers, hexToHsl, hslToHex, sameMap, stickerFiles, type StickerRow } from "@/lib/stickers";
import { LOTTIE_KEY_RE, listLottieColors, recolorLottie, sanitizeLottie } from "@/lib/lottie-recolor";
import { overlayOf, overlayQuery, parseOverlayQuery, sanitizeOverlay, sanitizeStickers, sanitizeStorySettings } from "@/lib/social-publish/story-overlay";

const row = (id: string, p: Partial<StickerRow> & { title?: string }): StickerRow => ({
  id, asset: { title: p.title ?? id, keywords: null } as unknown as StickerRow["asset"], name_en: null, category: "other", lottie_key: null, has_svg: false,
  origin: "upload", origin_page: null, brand_id: null, palettes: [], created_at: "", ...p,
});
const lot = () => ({ w: 1, h: 1, layers: [{ ty: 4, shapes: [
  { ty: "fl", c: { a: 0, k: [1, 0, 0, 1], sid: "c1" } },
  { ty: "st", c: { a: 1, k: [{ s: [0, 1, 0, 1], e: [1, 0, 0, 1] }] } },
  { ty: "gf", g: { p: 2, k: { a: 0, k: [0, 1, 0, 0, 1, 0, 0, 1] } } },
] }], slots: { c1: { p: { a: 0, k: [1, 0, 0, 1] } }, zz: { p: { a: 0, k: [1, 0, 0, 1] } } } });

describe("คลังสติกเกอร์", () => {
  const rows = [row("a", { title: "หัวใจ", name_en: "Heart", category: "heart", has_svg: true, lottie_key: "k" }), row("b", { has_svg: true, brand_id: "B" }), row("c", { origin: "ai" })];
  it("แยกประเภทไฟล์ + ตัวนับไม่เปลี่ยนตามแถบที่กด", () => {
    expect(filterStickers(rows, {}).counts).toEqual({ all: 3, lottie: 1, svg: 2, png: 1 });
    const r = filterStickers(rows, { kind: "png" });
    expect(r.rows.map((x) => x.id)).toEqual(["c"]);
    expect(r.counts.all).toBe(3);
    expect(stickerFiles(rows[0])).toEqual(["Lottie", "SVG", "PNG"]);
  });
  it("ค้นชื่อไทย/อังกฤษ/หมวด + ที่มา + แบรนด์", () => {
    expect(filterStickers(rows, { q: "heart" }).rows).toHaveLength(1);
    expect(filterStickers(rows, { q: "หัวใจ" }).rows).toHaveLength(1);
    expect(filterStickers(rows, { origin: "ai" }).rows[0].id).toBe("c");
    expect(filterStickers(rows, { brand: "B" }).rows[0].id).toBe("b");
  });
  it("ชุดสี: ตัดตัวเสีย · * = ทั้งชิ้น · เทียบสีไม่สนลำดับ", () => {
    expect(cleanStickerMap({ "*": "#FF0000" })).toEqual({ "*": "#ff0000" });
    expect(cleanPalettes([{ id: "abcd", name: " x ", map: { "#ff0000": "#00ff00" } }, { id: "abcd", name: "ซ้ำ", map: { "#ff0000": "#0000ff" } }, { id: "efgh", name: "", map: {} }])).toHaveLength(1);
    expect(sameMap({ "#a": "#b", "#c": "#c" }, { "#a": "#b" })).toBe(true);
  });
  it("สีแบรนด์: คงความเข้ม เปลี่ยนเฉด · เกือบขาวไม่เปลี่ยน", () => {
    expect(hslToHex(hexToHsl("#0b68ea"))).toBe("#0b68ea");
    const m = brandColorMap(["#ff70e5", "#ffffff", "#401030"], "#0b68ea");
    expect(m["#ffffff"]).toBeUndefined();
    for (const [a, b] of Object.entries(m)) {
      expect(Math.abs(hexToHsl(a)[2] - hexToHsl(b)[2])).toBeLessThan(0.01);
      expect(Math.abs(hexToHsl(b)[0] - hexToHsl("#0b68ea")[0])).toBeLessThan(4);
    }
    expect(Object.keys(m)).toHaveLength(2);
  });
});

describe("Lottie", () => {
  it("หาสีและแทนสีครบ (พื้น · เส้นขยับ · ไล่สี · slot) โดยไม่แก้ตัวเดิม", () => {
    const src = lot();
    expect(listLottieColors(src).map((c) => c.color).sort()).toEqual(["#0000ff", "#00ff00", "#ff0000"]);
    const out = recolorLottie(src, { "#ff0000": "#0b68ea" });
    expect(listLottieColors(out).map((c) => c.color)).toContain("#0b68ea");
    expect(listLottieColors(out).map((c) => c.color)).not.toContain("#ff0000");
    expect(src).toEqual(lot());
    expect((out as ReturnType<typeof lot>).slots.zz.p.k).toEqual([1, 0, 0, 1]);
  });
  it("ตัดโค้ดฝัง · ไม่รับรูปนอกไฟล์ · ไม่ใช่ Lottie", () => {
    const r = sanitizeLottie(JSON.stringify({ w: 1, h: 1, layers: [{ ks: { r: { k: 0, x: "alert(1)" }, p: { x: { k: 1 } } } }] }));
    expect(r.ok && r.json.includes("alert")).toBe(false);
    expect(r.ok && r.json.includes('"x":{"k":1}')).toBe(true);
    expect(sanitizeLottie(JSON.stringify({ w: 1, h: 1, layers: [], assets: [{ u: "https://x/", p: "a.png" }] })).ok).toBe(false);
    expect(sanitizeLottie("{}").ok).toBe(false);
    expect(sanitizeLottie("x").ok).toBe(false);
  });
  it("ขอได้เฉพาะไฟล์ขยับของคลัง", () => {
    expect(LOTTIE_KEY_RE.test("library/1-a-anim.json")).toBe(true);
    for (const k of ["library/a.json", "payroll/x-anim.json", "library/../x-anim.json"]) expect(LOTTIE_KEY_RE.test(k)).toBe(false);
  });
});

describe("สติกเกอร์บน Story", () => {
  const st = { key: "library/1-a.png", x: 0.5, y: 0.25, w: 0.35, r: -15 };
  it("ส่งผ่านลิงก์ภาพแล้วได้ค่าเดิม", () => {
    const q = new URLSearchParams();
    const s = sanitizeStorySettings({ stickers: [st], mode: "auto" });
    const o = overlayOf({ ...s, text: "", link_url: null });
    expect(o?.stickers).toEqual([st]);
    q.set("probe", "1");
    const full = overlayQuery(o!) as unknown as string | URLSearchParams;
    const back = parseOverlayQuery(new URLSearchParams(String(full).replace(/^[?&]/, "")));
    expect(back?.stickers).toEqual([st]);
    expect(sanitizeOverlay({ text: "", link: "", y: 0.5, stickers: [st] })?.stickers).toEqual([st]);
  });
  it("ไม่มีสติกเกอร์ = รูปแบบเดิมทุกอย่าง · กันไฟล์โฟลเดอร์อื่น · ไม่เกิน 8", () => {
    expect("stickers" in sanitizeStorySettings({})).toBe(false);
    expect(sanitizeStickers([{ key: "payroll/a.png" }, { key: "library/../a.png" }, { key: "library/a.svg" }])).toEqual([]);
    expect(sanitizeStickers(Array(12).fill(st))).toHaveLength(8);
    expect(sanitizeStickers([{ key: "library/a.png", x: 9, y: "z", w: 0 }])[0]).toEqual({ key: "library/a.png", x: 1, y: 0.3, w: 0.05, r: 0 });
  });
});
