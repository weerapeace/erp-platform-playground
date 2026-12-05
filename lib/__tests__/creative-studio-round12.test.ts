import { describe, expect, it } from "vitest";
import {
  cleanPaletteColors, cleanPsPalette, docColors, extractColors, matchPalette, normHex, parseHexList, recolorDoc, recolorDocs, swatchNames, toneStops,
} from "@/lib/creative-studio-palette";
import { buildPsSpec } from "@/lib/creative-studio-ps";
import type { CardDoc, CardEl } from "@/lib/gift-card-design";

const text = (color: string, fx?: string[]): CardEl => ({ id: Math.random().toString(36), kind: "text", x: 1, y: 1, w: 50, h: 10, rot: 0, opacity: 1, text: "SALE", style: { font: "Kanit", size: 20, color, bold: false, italic: false, underline: false, align: "left", valign: "top", lineHeight: 1.3, letterSpacing: 0, ...(fx ? { fx: fx as never } : {}) } } as CardEl);
const box = (fill: string, stroke = ""): CardEl => ({ id: Math.random().toString(36), kind: "shape", shape: "rect", x: 1, y: 20, w: 40, h: 20, rot: 0, opacity: 1, fill, stroke, strokeW: 1, radius: 0 } as CardEl);
const doc = (bg: string, els: CardEl[]): CardDoc => ({ v: 1, w: 135, h: 135, bg: { color: bg, image: null, fit: "cover" }, els });

describe("รอบ 12 — โทนสี", () => {
  it("normHex / parseHexList อ่านรหัสสีจาก Coolors, ข้อความ, rgb()", () => {
    expect(normHex("ABC")).toBe("#aabbcc");
    expect(normHex("#F4B6C2")).toBe("#f4b6c2");
    expect(normHex("pink")).toBeNull();
    expect(parseHexList("https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51")).toEqual(["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"]);
    expect(parseHexList("#FFF, #000000 rgb(255, 0, 0) #fff")).toEqual(["#ffffff", "#000000", "#ff0000"]);
    expect(parseHexList("ราคา 100 บาท 123456")).toEqual([]);
  });

  it("docColors นับสีทุกขนาด เรียงจากใช้บ่อย", () => {
    const docs = { a: doc("#ffffff", [text("#7a2e3b"), box("#f4b6c2", "#7a2e3b")]), b: doc("#ffffff", [text("#7a2e3b")]) };
    const used = docColors(docs);
    expect(used[0]).toMatchObject({ hex: "#7a2e3b", count: 3 });
    expect(used.find((u) => u.hex === "#ffffff")?.count).toBe(2);
    expect(used.find((u) => u.hex === "#7a2e3b")?.where.sort()).toEqual(["line", "text"]);
  });

  it("recolorDocs เปลี่ยนทุกจุดทุกขนาด (พื้น ตัวหนังสือ กล่อง เส้น เวกเตอร์) ไม่แตะสีอื่น", () => {
    const vec = { id: "v", kind: "image", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, vec: "library/x-vec.svg", recolor: { "#000000": "#f4b6c2" } } as CardEl;
    const docs = { a: doc("#f4b6c2", [text("#7a2e3b"), box("#f4b6c2", "#111111"), vec]), b: doc("#ffffff", [box("#f4b6c2")]) };
    const out = recolorDocs(docs, { "#F4B6C2": "#9fd3f0", "#123456": "#123456" });
    expect(out.a.bg.color).toBe("#9fd3f0");
    expect(out.a.els[1]).toMatchObject({ fill: "#9fd3f0", stroke: "#111111" });
    expect((out.a.els[2] as CardEl).recolor).toEqual({ "#000000": "#9fd3f0" });
    expect(out.a.els[0].style?.color).toBe("#7a2e3b");
    expect(out.b.els[0]).toMatchObject({ fill: "#9fd3f0" });
    // ไม่มีอะไรเปลี่ยน = คืนตัวเดิม
    expect(recolorDoc(docs.a, {})).toBe(docs.a);
  });

  it("matchPalette จับคู่ตามความสว่าง (มืดคู่มืด สว่างคู่สว่าง)", () => {
    const m = matchPalette(["#ffffff", "#000000", "#888888"], ["#e9c46a", "#264653", "#f4f4f4"]);
    expect(m["#000000"]).toBe("#264653");
    expect(m["#ffffff"]).toBe("#f4f4f4");
    expect(m["#888888"]).toBe("#e9c46a");
    expect(Object.keys(matchPalette(["#000000", "#ffffff", "#777777", "#333333"], ["#111111", "#eeeeee"]))).toHaveLength(4);
  });

  it("extractColors หาสีหลักจากพิกเซล ข้ามพื้นโปร่งใส", () => {
    const px: number[] = [];
    for (let i = 0; i < 70; i++) px.push(240, 30, 30, 255);
    for (let i = 0; i < 30; i++) px.push(20, 40, 200, 255);
    for (let i = 0; i < 100; i++) px.push(0, 255, 0, 0);
    const c = extractColors(px, { k: 5 });
    expect(c).toHaveLength(2);
    expect(c[0]).toBe("#f01e1e");
  });

  it("cleanPaletteColors / cleanPsPalette กรองข้อมูลจากหน้าเว็บ", () => {
    expect(cleanPaletteColors(["#fff"])).toBeNull();
    expect(cleanPaletteColors(["#fff", { hex: "000", name: "ดำ" }, "#FFFFFF"])).toEqual([{ hex: "#ffffff", name: "" }, { hex: "#000000", name: "ดำ" }]);
    expect(cleanPsPalette({ colors: ["#fff", "#000"], swatches: false, bar: false })).toBeNull();
    const p = cleanPsPalette({ name: "โปร", colors: ["#ffffff", "#000000", "#ff0000"], bar: false, tone: 140 });
    expect(p).toMatchObject({ swatches: true, bar: false, tone: 100 });
    expect(toneStops(p!.colors)).toEqual(["#000000", "#ff0000", "#ffffff"]);
    expect(swatchNames(p!)[1].name).toBe("โปร · สี 2");
  });

  it("buildPsSpec ส่งชุดสีให้แผง Photoshop", () => {
    const d = doc("#ffffff", [text("#7a2e3b")]);
    const size = { w: 1080, h: 1080, label: "Square" };
    expect(buildPsSpec(d, size, "x").palette).toBeNull();
    const spec = buildPsSpec(d, size, "x", {}, cleanPsPalette({ name: "A", colors: ["#ffffff", "#7a2e3b"], tone: 35 }));
    expect(spec.palette).toMatchObject({ addSwatches: true, bar: true, tone: 35, stops: ["#7a2e3b", "#ffffff"] });
  });
});
