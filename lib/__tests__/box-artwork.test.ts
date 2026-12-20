/** 🎨 Box Studio — เทสต์ลายบนกล่อง (lib/box-artwork) */
import { describe, expect, it } from "vitest";
import { cleanDoc, defaultDoc, foldPoint, generateParts, templateDoc, TEMPLATE_IDS, type BoxDoc, type Pt } from "@/lib/box-studio";
import { artSheets, coverNotes, foldFor } from "@/app/misc/box-studio/artwork-glue";
import {
  artworkDiffText, buildArtSheet, checkArtwork, cleanArtwork, copyPanelArt, emptyArtwork, frameToSheet, hasArtwork, offsetPolygon,
  pointInPoly, polyArea, printFace, snapItem, type ArtText, type BoxArtwork, type FoldFn,
} from "@/lib/box-artwork";

const doc = defaultDoc();
const g = generateParts(doc);
const fold: FoldFn = (id, pt) => foldPoint(doc, id, pt, 100);
const sheet = buildArtSheet(g.body, fold, { bleed: 3, safe: 4 });
const panel = (id: string) => sheet.panels.find((p) => p.id === id)!;
const text = (patch: Partial<ArtText> = {}): ArtText => ({ id: "t1", kind: "text", text: "สวัสดี", font: "Sarabun", color: "#111111", bold: false, align: "center", x: 0, y: 0, w: 30, h: 8, rot: 0, ...patch });

describe("ด้านพิมพ์ + ทิศตั้งตรง", () => {
  it("กล่องทรงลาด: แบบคลี่บนจอเป็นด้านใน → ใส่ลายแบบกลับซ้าย-ขวา", () => {
    expect(printFace(g.body, fold)).toBe("bottom");
    expect(sheet.mirrored).toBe(true);
  });
  it("ไม่ให้ใส่ลายบนปีกกาว", () => {
    expect(sheet.panels.map((p) => p.id).sort()).toEqual(["back", "base", "front", "left", "right"]);
  });
  it("มุมหมุนของแต่ละผนังบนแบบคลี่ (ผนังหน้ากลับหัว · ผนังข้างหมุน 90°)", () => {
    expect(panel("back").rot).toBe(0);
    expect(panel("front").rot).toBe(180);
    expect([90, 270]).toContain(panel("left").rot);
    expect([90, 270]).toContain(panel("right").rot);
  });
  it("หัวลายของทุกผนังชี้ขึ้นจริงเมื่อพับเสร็จ (ตรวจจากผลพับ 3D)", () => {
    for (const id of ["back", "front", "left", "right"]) {
      const pn = panel(id);
      const unmirror = ([x, y]: Pt): Pt => [sheet.mirrorAxis - x, y];
      const c = fold(id, unmirror(frameToSheet(pn, [0, 0])))!;
      const top = fold(id, unmirror(frameToSheet(pn, [0, -10])))!;
      expect(top[1] - c[1], id).toBeGreaterThan(5);
    }
  });
  it("ไม่มีข้อมูลพับ → ใช้ทิศจากเส้นพับ (ผนังหน้ายังกลับหัว)", () => {
    const s = buildArtSheet(g.body, null, { bleed: 3, safe: 4 });
    expect(s.mirrored).toBe(false);
    expect(s.panels.find((p) => p.id === "front")!.rot).toBe(180);
    expect(s.panels.find((p) => p.id === "back")!.rot).toBe(0);
  });
});

describe("เส้นนำ", () => {
  it("เลื่อนขอบสี่เหลี่ยมออก/เข้า", () => {
    const sq: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(Math.abs(polyArea(offsetPolygon(sq, 3)))).toBeCloseTo(256, 5);
    expect(Math.abs(polyArea(offsetPolygon(sq, -2)))).toBeCloseTo(36, 5);
    expect(Math.abs(polyArea(offsetPolygon([...sq].reverse(), 3)))).toBeCloseTo(256, 5);
  });
  it("ฐานล้อมด้วยเส้นพับทุกด้าน → ไม่มีขอบตัดตก · ผนังหลังมีตัดตกที่ขอบบน", () => {
    expect(Math.abs(polyArea(panel("base").bleedPoly))).toBeCloseTo(Math.abs(polyArea(panel("base").poly)), 3);
    const back = panel("back");
    expect(Math.abs(polyArea(back.bleedPoly))).toBeGreaterThan(Math.abs(polyArea(back.poly)) + 3 * 100);
    expect(Math.abs(polyArea(back.safePoly))).toBeLessThan(Math.abs(polyArea(back.poly)));
  });
});

describe("ตรวจลาย", () => {
  const art = (items: BoxArtwork["panels"][string]["items"]): BoxArtwork => ({ ...emptyArtwork(), panels: { "body:front": { bg: null, items } } });
  it("ข้อความกลางผนัง = ไม่เตือน · ชิดขอบเกินเขตปลอดภัย = เตือน", () => {
    expect(checkArtwork(art([text()]), [sheet])).toEqual([]);
    const fr = panel("front");
    const w = checkArtwork(art([text({ x: fr.frameW / 2 - 5 })]), [sheet]);
    expect(w).toHaveLength(1);
    expect(w[0].itemId).toBe("t1");
  });
  it("รูปความละเอียดต่ำเมื่อพิมพ์ขนาดจริง = เตือน", () => {
    const im = { id: "i1", kind: "image" as const, key: "k.jpg", opacity: 1, x: 0, y: 0, w: 100, h: 50, rot: 0 };
    expect(checkArtwork(art([im]), [sheet], { "k.jpg": { w: 400, h: 200 } })[0]?.th).toContain("dpi");
    expect(checkArtwork(art([im]), [sheet], { "k.jpg": { w: 1300, h: 650 } })).toEqual([]);
  });
  it("QR เล็กกว่า 15 มม. = เตือน", () => {
    const qr = { id: "q", kind: "code" as const, format: "qr" as const, value: "x", color: "#000000", x: 0, y: 0, w: 10, h: 10, rot: 0 };
    expect(checkArtwork(art([qr]), [sheet])[0]?.th).toContain("QR");
  });
});

describe("ดูดเข้าแนว + ใช้ซ้ำ", () => {
  it("ใกล้กึ่งกลาง → ดูดเข้ากึ่งกลาง", () => {
    const s = snapItem(panel("back"), text({ x: 1.2, y: -0.8 }), 4, 2);
    expect(s.x).toBe(0); expect(s.y).toBe(0);
    expect(s.guides.map((x) => x.axis).sort()).toEqual(["x", "y"]);
  });
  it("คัดลอกไปด้านที่เล็กกว่า → ย่อให้อยู่ในกรอบ · id ใหม่", () => {
    const big = text({ w: panel("base").frameW * 0.9, h: 20 });
    const a: BoxArtwork = { ...emptyArtwork(), panels: { "body:base": { bg: "#ff0000", items: [big] } } };
    const out = copyPanelArt(a, panel("base"), [panel("front")]);
    const it = out.panels["body:front"].items[0];
    expect(it.id).not.toBe(big.id);
    expect(it.w).toBeLessThanOrEqual(panel("front").frameW + 1e-6);
    expect(out.panels["body:front"].bg).toBe("#ff0000");
  });
});

describe("เก็บใน doc", () => {
  it("cleanArtwork ทิ้งชิ้นเสีย/คีย์แปลก · ว่าง = undefined", () => {
    expect(cleanArtwork(null)).toBeUndefined();
    expect(cleanArtwork({ panels: { "body:front": { items: [] } } })).toBeUndefined();
    const a = cleanArtwork({ panels: { "body:front": { bg: "#ABCDEF", items: [text(), { kind: "image" }, { kind: "evil", x: 1 }] }, "<script>": { bg: "#000000", items: [] } } })!;
    expect(Object.keys(a.panels)).toEqual(["body:front"]);
    expect(a.panels["body:front"].bg).toBe("#abcdef");
    expect(a.panels["body:front"].items).toHaveLength(1);
  });
  it("cleanDoc เก็บลายไว้ (บันทึก/นำเข้าไม่หาย)", () => {
    const d: BoxDoc = { ...defaultDoc(), artwork: { ...emptyArtwork(), panels: { "body:front": { bg: null, items: [text()] } } } };
    const c = cleanDoc(JSON.parse(JSON.stringify(d)));
    expect(c.ok && hasArtwork(c.doc.artwork)).toBe(true);
    expect(c.ok && c.doc.artwork!.panels["body:front"].items[0]).toMatchObject({ kind: "text", text: "สวัสดี" });
    expect(cleanDoc(JSON.parse(JSON.stringify(defaultDoc())))).toMatchObject({ ok: true });
  });
  it("สรุปความต่างของลายลง audit", () => {
    const a: BoxArtwork = { ...emptyArtwork(), panels: { "body:front": { bg: null, items: [text()] } } };
    expect(artworkDiffText(undefined, a)).toEqual(["ใส่ลายด้าน front (1 ชิ้น)"]);
    expect(artworkDiffText(a, a)).toEqual([]);
    expect(artworkDiffText(a, undefined)).toEqual(["ลบลายด้าน front"]);
  });
  it("จุดอยู่ในรูปหลายเหลี่ยม", () => {
    expect(pointInPoly([5, 5], [[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(true);
    expect(pointInPoly([15, 5], [[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(false);
  });
});

describe("ทุกแบบในคลัง", () => {
  it.each(TEMPLATE_IDS)("%s: ลายบนผนังตั้งทุกด้านหัวชี้ขึ้นเมื่อพับเสร็จ · มีแผ่นให้ใส่ลาย", (id) => {
    const d = templateDoc(id);
    const gg = generateParts(d);
    const sheets = artSheets(d, gg);
    expect(sheets.length).toBeGreaterThan(0);
    expect(sheets.map((s) => s.partCode)).toContain("body");
    let checked = 0;
    for (const s of sheets) {
      const fold = foldFor(d, gg, s.partCode)!;
      expect(fold, s.partCode).toBeTruthy();
      for (const pn of s.panels) {
        const unmirror = ([x, y]: Pt): Pt => (s.mirrored ? [s.mirrorAxis - x, y] : [x, y]);
        const c = fold(pn.id, unmirror(frameToSheet(pn, [0, 0])));
        const top = fold(pn.id, unmirror(frameToSheet(pn, [0, -10])));
        if (!c || !top) continue;
        const dy = top[1] - c[1];
        if (Math.abs(dy) < 1) continue;   // แผงนอน (ฐาน/หลังคา)
        expect(dy, `${s.partCode}:${pn.id}`).toBeGreaterThan(5);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(4);
  });
  it("กล่องหน้าต่าง: ข้อความกลางผนังหน้าทับช่องหน้าต่าง → เตือน · ช่องเป็นเส้นตัดในแผ่น", () => {
    const d = templateDoc("lid-box");
    const body = artSheets(d, generateParts(d)).find((x) => x.partCode === "body")!;
    expect(body.holes.length).toBeGreaterThan(0);
    const a: BoxArtwork = { ...emptyArtwork(), panels: { "body:front": { bg: null, items: [text()] } } };
    expect(checkArtwork(a, [body]).some((x) => x.en.includes("cut-out"))).toBe(true);
  });
  it("ผนังที่ฝาครอบทับ / ด้านในปลอกลิ้นชัก → มีคำเตือน", () => {
    expect(Object.keys(coverNotes(templateDoc("lid-box")))).toContain("body:front");
    expect(Object.keys(coverNotes(templateDoc("drawer-box")))).toContain("drawer:left");
  });
});
