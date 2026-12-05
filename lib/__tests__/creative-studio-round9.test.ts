/** 🎨 Creative Studio รอบ 9 — อ่านรูปแม่นขึ้น: กล่องชนิดใหม่ · เอฟเฟกต์ · ฟอนต์จากคลังเรา · คำเดียวหลายฟอนต์ · จดที่คนแก้ */
import { describe, expect, it } from "vitest";
import { diffRead, normalizeResult, readSystemPrompt, snapFonts, summarizeChanges, zoneFillKind, type RefAiResult } from "@/lib/creative-studio-refs";
import { docFromRead, layerOrder } from "@/lib/creative-studio-drafts";
import { cleanStyle, textCss } from "@/lib/gift-card-design";
import { buildPsSpec } from "@/lib/creative-studio-ps";

const SQ = { w: 1080, h: 1080 };
const base = (zones: unknown[]): RefAiResult => normalizeResult({ palette: [{ hex: "#112233", name: "a" }], zones, fonts: [{ name: "Kanit", role: "หัวข้อ" }], mood: "หรู", notes: "" });

describe("ผลอ่าน: ช่องใหม่รอบ 9", () => {
  it("เก็บ layer / fx / mask / font / spans / n ที่ถูกต้อง และทิ้งค่าแปลก", () => {
    const r = base([
      { t: "headline", x: 0.1, y: 0.1, w: 0.5, h: 0.2, c: "SALE", layer: "back", fx: ["outline", "outline", "nope"], font: "Kanit", spans: [{ s: "SA", font: "Kanit" }, { s: "LE", font: "Prompt" }] },
      { t: "product", x: 0.2, y: 0.3, w: 0.5, h: 0.6, c: "", mask: "circle", layer: "middle" },
      { t: "deco", x: 0, y: 0, w: 0.1, h: 0.1, c: "", n: 12 },
      { t: "image", x: 0, y: 0, w: 0.1, h: 0.1, c: "", mask: "rect" },
    ]);
    expect(r.zones[0]).toMatchObject({ layer: "back", fx: ["outline"], font: "Kanit" });
    expect(r.zones[0].spans).toHaveLength(2);
    expect(r.zones[1].mask).toBe("circle");
    expect(r.zones[1].layer).toBeUndefined();
    expect(r.zones[2].n).toBe(12);
    expect(r.zones[3].mask).toBeUndefined();
  });
  it("ชนิดกล่องใหม่ใส่ของได้ถูกปุ่ม", () => {
    expect(zoneFillKind("icon")).toBe("element");
    expect(zoneFillKind("deco")).toBe("element");
    expect(zoneFillKind("barcode")).toBe("asset");
    expect(zoneFillKind("pill")).toBe("copy");
  });
  it("คำสั่ง AI บอกรายชื่อฟอนต์ในคลังเรา", () => {
    const p = readSystemPrompt(["Kanit", "Brand X"]);
    expect(p).toContain("Brand X");
    expect(p).toContain("spans");
  });
});

describe("ฟอนต์เฉพาะคลังเรา", () => {
  it("จับคู่ไม่สนตัวพิมพ์ · ฟอนต์นอกคลังถูกทิ้ง · ช่วงเหลือ <2 = ทิ้งทั้งชุด", () => {
    const r = base([
      { t: "headline", x: 0, y: 0, w: 0.5, h: 0.2, c: "A", font: "kanit", spans: [{ s: "A", font: "KANIT" }, { s: "B", font: "Helvetica" }] },
      { t: "text", x: 0, y: 0.5, w: 0.5, h: 0.2, c: "B", font: "Comic Sans" },
    ]);
    const s = snapFonts({ ...r, fonts: [{ name: "kanit", role: "" }, { name: "Arial", role: "" }] }, ["Kanit", "Prompt"]);
    expect(s.zones[0].font).toBe("Kanit");
    expect(s.zones[0].spans).toBeUndefined();
    expect(s.zones[1].font).toBeUndefined();
    expect(s.fonts.map((f) => f.name)).toEqual(["Kanit"]);
  });
});

describe("จดที่คนแก้จากผล AI", () => {
  const ai = base([
    { t: "headline", x: 0.1, y: 0.1, w: 0.5, h: 0.2, c: "SALE" },
    { t: "logo", x: 0.8, y: 0.8, w: 0.1, h: 0.1, c: "" },
  ]);
  it("ผลเดิม = ไม่มีอะไรเปลี่ยน", () => { expect(diffRead(ai, ai)).toEqual([]); });
  it("จับชนิด/ตำแหน่ง/ข้อความ/เอฟเฟกต์/กล่องเพิ่ม-ลบ/สี", () => {
    const ed = base([
      { t: "subhead", x: 0.15, y: 0.1, w: 0.5, h: 0.2, c: "SALE 50%", fx: ["shadow"] },
      { t: "cta", x: 0.1, y: 0.7, w: 0.3, h: 0.1, c: "ซื้อ" },
    ]);
    ed.palette = [{ hex: "#ffffff", name: "" }];
    const kinds = diffRead(ai, ed).map((c) => c.kind);
    expect(kinds).toEqual(expect.arrayContaining(["type", "move", "text", "fx", "added", "removed", "palette"]));
  });
  it("สรุป: นับต่อรูปไม่ซ้ำ + จำนวนครั้ง เรียงมากไปน้อย", () => {
    const s = summarizeChanges([[{ kind: "move" }, { kind: "move" }, { kind: "fx" }], [{ kind: "move" }]]);
    expect(s[0]).toEqual({ kind: "move", refs: 2, times: 3 });
    expect(s[1]).toEqual({ kind: "fx", refs: 1, times: 1 });
  });
});

describe("แบบร่างจากผลอ่าน", () => {

  it("กล่องหลังตัวแบบมาก่อนรูปสินค้า", () => {
    const zs = base([
      { t: "product", x: 0.2, y: 0.2, w: 0.6, h: 0.6, c: "" },
      { t: "headline", x: 0.1, y: 0.1, w: 0.8, h: 0.3, c: "BIG", layer: "back" },
      { t: "cta", x: 0.1, y: 0.8, w: 0.3, h: 0.1, c: "ซื้อ" },
    ]).zones;
    expect(layerOrder(zs).map((z) => z.t)).toEqual(["headline", "product", "cta"]);
  });
  it("คำเดียวหลายฟอนต์ = แยกเป็นหลายข้อความ ฟอนต์ตามช่วง · จาง = ทึบน้อย · ฟอนต์แบรนด์ = upload:<id>", () => {
    const read = base([
      { t: "headline", x: 0.1, y: 0.1, w: 0.6, h: 0.2, c: "SALE", spans: [{ s: "SA", font: "Kanit" }, { s: "LE", font: "Brand X" }] },
      { t: "text", x: 0.1, y: 0.5, w: 0.6, h: 0.1, c: "ghost", fx: ["ghost", "outline"], font: "Brand X" },
    ]);
    const doc = docFromRead(read, SQ, { uploads: { "Brand X": "upload:abc" } });
    const texts = doc.els.filter((e) => e.kind === "text");
    expect(texts.map((e) => e.text)).toEqual(["SA", "LE", "ghost"]);
    expect(texts[1].style?.font).toBe("upload:abc");
    expect(texts[2].opacity).toBeLessThan(0.3);
    expect(texts[2].style?.fx).toEqual(["outline"]);
  });
  it("ป้ายแคปซูล/แถบรอง มีรูปทรงรองข้อความ", () => {
    const doc = docFromRead(base([{ t: "pill", x: 0.1, y: 0.1, w: 0.3, h: 0.08, c: "NEW" }, { t: "textbar", x: 0.1, y: 0.5, w: 0.8, h: 0.1, c: "ส่งฟรี" }]), SQ);
    expect(doc.els.filter((e) => e.kind === "shape")).toHaveLength(2);
  });
});

describe("เอฟเฟกต์ตัวอักษร (เว็บ + Photoshop)", () => {
  it("cleanStyle เก็บเฉพาะเอฟเฟกต์ที่รู้จัก", () => {
    expect(cleanStyle({ fx: ["shadow", "bogus", "glow"] }).fx).toEqual(["shadow", "glow"]);
  });
  it("textCss: เงา/ขอบ เป็น CSS", () => {
    const css = textCss(cleanStyle({ fx: ["shadow", "outline"], color: "#ff0000" }));
    expect(String(css.textShadow)).toContain("em");
    expect(css.WebkitTextStroke).toBeTruthy();
  });
  it("buildPsSpec ส่ง fx ไปเลเยอร์ข้อความ (ไม่ส่งเกรน)", () => {
    const doc = docFromRead(base([{ t: "headline", x: 0.1, y: 0.1, w: 0.6, h: 0.2, c: "SALE", fx: ["shadow", "grain", "curve"] }]), SQ);
    const spec = buildPsSpec(doc, { ...SQ, label: "1080" }, "t");
    const L = spec.layers.find((l) => l.t === "text") as { fx?: string[] } | undefined;
    expect(L?.fx).toEqual(["shadow", "curve"]);
  });
});
