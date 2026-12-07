/**
 * Vector Editor เซสชัน 1 — ตัวเปิดไฟล์ (SVG · PDF หลายหน้า · DXF) + ตัวอ่านหัวฟอนต์
 * ไฟล์ทดสอบ = docs/vector-editor/test-files (สร้างเองทั้งหมด · ห้ามใส่ไฟล์ลูกค้า)
 * PDF ใช้ MuPDF จริงจาก public/vendor (ตั้ง __MUPDF_URL__ เป็น file URL) · EPS ต้องใช้ Ghostscript ในเบราว์เซอร์ → ตรวจในหน้าเว็บ
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseXml, serializeXml, attr, type XEl } from "@/lib/vector-editor/svg-xml";
import { countTree, prepareSvgPage, resolveImageRefs, type VTreeNode } from "@/lib/vector-editor/import-svg";
import { importVectorBytes, missingFonts, dxfSizeLooksRight } from "@/lib/vector-editor/import";
import { spotNameOf, cleanPdfFontName } from "@/lib/pdf-to-svg";
import { bsplineToBezier, dxfGaps, parseDxfDrawing } from "@/lib/pattern-dxf-import";
import { fontCoversThai, fontTables, thaiNoGpos } from "@/lib/font-tables";
import { cleanFontMap } from "@/lib/vector-editor/shared";
import { cleanFontUses } from "@/lib/creative-studio-type";

const D = "docs/vector-editor/test-files/";
const read = (f: string) => new Uint8Array(readFileSync(D + f));
const names = (n: VTreeNode): string[] => [n.name, ...(n.children ?? []).flatMap(names)];
const find = (n: VTreeNode, p: (x: VTreeNode) => boolean): VTreeNode | null => (p(n) ? n : (n.children ?? []).map((c) => find(c, p)).find(Boolean) ?? null);

beforeAll(() => {
  (globalThis as Record<string, unknown>).__MUPDF_URL__ = pathToFileURL("public/vendor/mupdf-1.27.0/mupdf.js").href;
});

describe("svg-xml", () => {
  it("parse → serialize คงโครงเดิม + ถอด entity", () => {
    const src = `<svg a="1"><g id="x"><path d="M0 0"/>t&amp;x</g><!--c--></svg>`;
    const nodes = parseXml(src);
    const svg = nodes.find((n): n is XEl => n.t === "el")!;
    expect(attr(svg, "a")).toBe("1");
    expect(serializeXml(nodes)).toContain(`<path d="M0 0"/>`);
  });
});

describe("prepareSvgPage — ตัวกรองความปลอดภัย + ต้นไม้", () => {
  const src = new TextDecoder().decode(read("sample-complex.svg"));
  const p = prepareSvgPage(src, { page: 1, topGroupsAsLayers: true });

  it("ตัดสคริปต์ / on* / javascript: / foreignObject / ลิงก์ภายนอก", () => {
    expect(p.svg).not.toMatch(/<script|onload=|javascript:|foreignObject|evil\.example|@import/i);
    expect(p.removed.scripts).toBeGreaterThanOrEqual(2);
    expect(p.removed.external).toBeGreaterThanOrEqual(1);
  });
  it("รูปฝังแยกเป็น bytes · รูปลิงก์หายถูกจดชื่อ", () => {
    expect(p.images).toHaveLength(1);
    expect(p.images[0].mime).toBe("image/png");
    expect(p.svg).toContain("vector-img:img1-1");
    expect(p.missingLinks).toContain("logo-final.png");
    expect(resolveImageRefs(p.svg, () => "blob:x")).toContain(`href="blob:x"`);
  });
  it("เลเยอร์ Inkscape + ชื่อชิ้นจากไฟล์ · id อัตโนมัติไม่ใช้เป็นชื่อ", () => {
    expect(p.layers).toEqual(["เส้นตัด", "ข้อความ", "รูป"]);
    const all = names(p.tree);
    expect(all).toContain("กรอบป้าย");
    expect(all).not.toContain("path123");
    expect(all.some((n) => n.startsWith("ข้อความ \"สวัสดี"))).toBe(true);
    expect(p.fonts.map((f) => f.name)).toEqual(expect.arrayContaining(["Louis Serif", "Kanit"]));
  });
  it("ทุกชิ้นมี data-vid ไม่ซ้ำ", () => {
    const vids = [...p.svg.matchAll(/data-vid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(vids).size).toBe(vids.length);
    expect(vids.length).toBeGreaterThan(8);
  });
  it("SVG ไม่มีกลุ่ม = ห่อเป็น เลเยอร์ 1", () => {
    const q = prepareSvgPage(`<svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>`, { page: 1, topGroupsAsLayers: true });
    expect(q.layers).toEqual(["เลเยอร์ 1"]);
    expect(countTree(q.tree)).toMatchObject({ layer: 1, shape: 1 });
  });
});

describe("PDF (MuPDF จริง)", () => {
  it("หลายหน้า + ชื่อเลเยอร์ + สี spot CutContour + ฟอนต์", async () => {
    const d = await importVectorBytes(read("sample-multipage.pdf"), "pdf");
    expect(d.pages).toHaveLength(2);
    expect(d.layers).toEqual(expect.arrayContaining(["CutLines", "Artwork"]));
    expect(d.spots.map((s) => s.name)).toEqual(["CutContour"]);
    expect(d.fonts.map((f) => f.name)).toContain("Helvetica");
    expect(find(d.pages[0].tree, (n) => n.spot === "CutContour")).not.toBeNull();
    expect(d.issues.map((i) => i.code)).toContain("spot-colors");
  }, 30000);
  it("ชื่อสี spot จาก colorspace", () => {
    expect(spotNameOf("Separation(DeviceCMYK,CutContour)")).toBe("CutContour");
    expect(spotNameOf("Separation(DeviceCMYK,All)")).toBeNull();
    expect(spotNameOf("DeviceRGB")).toBeNull();
    expect(cleanPdfFontName("ABCDEF+Kanit-Bold")).toBe("Kanit-Bold");
  });
  it(".ai ที่ไม่ใช่ PDF → ข้อความภาษาคน", async () => {
    await expect(importVectorBytes(new TextEncoder().encode("garbage not a pdf"), "ai")).rejects.toThrow();
  });
});

describe("DXF", () => {
  it("ไม่มีหน่วย → ถาม · เส้นขาด 1 จุด · เส้นซ้ำ 1 · spline · block · ข้ามมิติ", async () => {
    const d = await importVectorBytes(read("sample-gaps-nounit.dxf"), "dxf");
    expect(d.dxf?.fileUnitMm).toBeNull();
    expect(d.dxf?.gaps).toBe(1);
    expect(d.dxf?.gapPoints).toHaveLength(1);
    expect(d.dxf?.duplicates).toBe(1);
    expect(d.dxf?.splines).toBe(1);
    expect(d.dxf?.skipped).toBe(1);
    expect(d.layers).toEqual(["CUT", "MARK"]);
    expect(d.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["dxf-unit", "dxf-gaps", "dxf-duplicates", "dxf-skipped"]));
    expect(names(d.pages[0].tree).some((n) => n.includes("SIZE M"))).toBe(true);
  });
  it("เลือกหน่วยนิ้ว → ขนาดคูณ 25.4 · ไม่ถามหน่วยแล้ว", async () => {
    const d = await importVectorBytes(read("sample-gaps-nounit.dxf"), "dxf", { dxfUnitMm: 25.4 });
    expect(d.pages[0].width).toBeCloseTo(170 * 25.4, 0);
    expect(d.issues.map((i) => i.code)).not.toContain("dxf-unit");
  });
  it("ขยายระยะเชื่อมเส้น → นับเพิ่ม/เท่าเดิม", async () => {
    const d = await importVectorBytes(read("sample-gaps-nounit.dxf"), "dxf", { gapTolMm: 0.01 });
    expect(d.dxf?.gaps).toBe(0);
  });
  it("bsplineToBezier: clamped องศา 3 4 จุด = 1 โค้ง", () => {
    const segs = bsplineToBezier(3, [0, 0, 0, 0, 1, 1, 1, 1], [[0, 0], [1, 2], [2, 2], [3, 0]]);
    expect(segs).not.toBeNull();
    expect(segs!.length).toBe(1);
  });
  it("dxfGaps หาเฉพาะปลายที่ใกล้แต่ไม่ทับ", () => {
    // ends เป็นคู่ต่อเส้น (0-1 = เส้นแรก, 2-3 = เส้นที่สอง ...)
    expect(dxfGaps([[0, 0], [5, 0], [5.05, 0], [9, 0], [9, 0], [12, 3]], 0.1)).toHaveLength(1);
  });
  it("binary DXF → ข้อความภาษาคน", async () => {
    await expect(importVectorBytes(new TextEncoder().encode("AutoCAD Binary DXF\r\n\x1a\x00"), "dxf")).rejects.toThrow(/ไบนารี/);
  });
  it("ไฟล์เก่า sample-shapes.dxf ยังอ่านได้", () => {
    const dr = parseDxfDrawing(new TextDecoder().decode(read("sample-shapes.dxf")));
    expect(dr?.entities.length).toBe(2);
  });
  it("ป้ายขนาดสมเหตุสมผล", () => {
    expect(dxfSizeLooksRight(170, 130)).toBe(true);
    expect(dxfSizeLooksRight(170000, 130000)).toBe(false);
  });
});

describe("ฟอนต์", () => {
  it("missingFonts เทียบชื่อ/ชื่อ Photoshop ไม่สนตัวพิมพ์ + ข้ามที่เลือกแทนแล้ว", () => {
    const used = [{ name: "Kanit", count: 3 }, { name: "Louis Serif", count: 1 }, { name: "Helvetica", count: 2 }];
    const lib = [{ name: "kanit regular", ps_name: null }, { name: "Louis", ps_name: "LouisSerif" }];
    expect(missingFonts(used, lib).map((f) => f.name)).toEqual(["Helvetica"]);
    expect(missingFonts(used, lib, { Helvetica: { action: "outline" } })).toEqual([]);
  });
  it("cleanFontMap กรองค่าผิด", () => {
    expect(cleanFontMap({ A: { action: "outline" }, B: { action: "substitute", font: "upload:x" }, C: { action: "zz" }, D: "x" }))
      .toEqual({ A: { action: "outline" }, B: { action: "substitute", font: "upload:x" } });
    expect(cleanFontMap([1, 2])).toEqual({});
  });
  it("cleanFontUses เก็บเฉพาะ สลัก/ปัก/พิมพ์ เรียงตามลำดับกลาง", () => {
    expect(cleanFontUses(["print", "x", "engrave"])).toEqual(["engrave", "print"]);
    expect(cleanFontUses("print")).toEqual([]);
  });

  /** ฟอนต์จำลอง: หัว sfnt + ตารางตามชื่อ · OS/2 ตั้งบิตไทย (ulUnicodeRange1 บิต 24) ได้ */
  function fakeFont(tags: string[], thai: boolean | null): Uint8Array {
    const n = tags.length, dir = 12 + n * 16, os2Len = 96;
    const b = new Uint8Array(dir + os2Len);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, 0x00010000); dv.setUint16(4, n);
    tags.forEach((t, i) => {
      const o = 12 + i * 16;
      for (let k = 0; k < 4; k++) b[o + k] = t.charCodeAt(k);
      dv.setUint32(o + 8, t === "OS/2" ? dir : 0); dv.setUint32(o + 12, t === "OS/2" ? os2Len : 0);
    });
    if (thai != null) dv.setUint32(dir + 42, thai ? 1 << 24 : 1);
    return b;
  }
  it("font-tables: ไทยไม่มี GPOS = เตือน · มี GPOS = ไม่เตือน · ไม่ใช่ไทย = ไม่เตือน", () => {
    expect(fontTables(fakeFont(["cmap", "OS/2"], true))?.map((t) => t.tag)).toEqual(["cmap", "OS/2"]);
    expect(fontCoversThai(fakeFont(["OS/2"], true))).toBe(true);
    expect(thaiNoGpos(fakeFont(["cmap", "OS/2"], true))).toBe(true);
    expect(thaiNoGpos(fakeFont(["cmap", "OS/2", "GPOS"], true))).toBe(false);
    expect(thaiNoGpos(fakeFont(["cmap", "OS/2"], false))).toBe(false);
    expect(thaiNoGpos(new TextEncoder().encode("wOF2xxxxxxxxxxxx"))).toBeNull();
  });
});
