/**
 * Vector Editor — เปิดไฟล์ (นำเข้า) ทุกชนิดเป็นรูปแบบเดียวกัน · เซสชัน 1 (สเปก 1 · 24.1 นำเข้า · 5 รูปฝัง · 3 ต้นไม้ · 22.2 · 20.6 ตรวจฟอนต์)
 *   SVG → ล้าง · PDF / AI (PDF compatible) → MuPDF (lib/pdf-to-svg) · EPS / AI รุ่นเก่า → Ghostscript (lib/eps-convert) → PDF → MuPDF
 *   DXF → lib/pattern-dxf-import (parseDxfDrawing — ตัวอ่าน DXF ตัวเดียวของระบบ) · PNG/JPG → รูปอ้างอิง
 *   PSD → ./import-psd (ag-psd ใน public/vendor) · เลเยอร์รูป = รูปฝัง · ข้อความ/shape = แก้ได้ (เซสชัน 1b)
 *   ทุกหน้าเข้า lib/vector-editor/import-svg (prepareSvgPage) → ต้นไม้ + data-vid + รูปฝังแยกเป็น bytes
 *   รันใน Web Worker ได้ (lib/vector-editor/import.worker.ts) — ไม่แตะ DOM · ข้อความแจ้งทุกข้อเป็นภาษาคน
 *
 *   ผลลัพธ์ (VectorImportDoc) = ข้อมูลที่เซสชัน 2 เอาไปใส่แกน "Paper.js = ข้อมูล · Canvas2D = วาด":
 *     pages[].svg (ล้างแล้ว · ทุกชิ้นมี data-vid · เลเยอร์ <g data-layer> · ชื่อ data-name · spot data-spot · รูป href="vector-img:<id>")
 *     + pages[].tree (ต้นไม้โครงสร้าง) + images[] (ไบต์รูปฝัง) — ดู docs/vector-editor.md หัวข้อ "รูปแบบข้อมูลหลังเปิดไฟล์"
 * ⚠️ ห้าม import จาก API route (ตัวแปลงเป็นของฝั่งเบราว์เซอร์)
 */
import { pdfToSvgPages } from "@/lib/pdf-to-svg";
import { epsToPdf } from "@/lib/eps-convert";
import { dxfDrawingToSvg, dxfGaps, parseDxfDrawing } from "@/lib/pattern-dxf-import";
import { bakeSoftMasks, browserImageCodec, type ImageCodec } from "./bake-masks";
import { prepareSvgPage, type VFontUse, type VImage, type VTreeNode } from "./import-svg";
import { psdToSvg } from "./import-psd";
import { hpglToSvg, parseHpgl } from "./import-plt";
import { sniffVectorKind, type VectorKind } from "./shared";
import { readEditablePdf } from "./editable-pdf";

export type VIssueCode =
  | "ai-regrouped" | "font-missing" | "link-missing" | "script-removed" | "external-removed"
  | "dxf-unit" | "dxf-gaps" | "dxf-duplicates" | "dxf-skipped" | "page-limit" | "spot-colors" | "reference-image"
  | "psd-raster" | "psd-unsupported" | "plt-info" | "plt-unknown" | "pdf-raster" | "pdf-images";
export type VIssue = { code: VIssueCode; level: "info" | "warn" | "error"; title: string; detail?: string; items?: string[] };

export type VPage = {
  index: number; name: string; svg: string; tree: VTreeNode;
  /** ขนาดหน้าในหน่วยของ SVG + มม. ต่อหน่วย (ขนาดจริง = width × mmPerUnit) */
  width: number; height: number; mmPerUnit: number;
  objects: number; nodes: number;
};
export type DxfInfo = {
  /** หน่วยตามหัวไฟล์ (มม./หน่วย) · null = ไฟล์ไม่บอก ต้องถามผู้ใช้ */
  fileUnitMm: number | null;
  /** หน่วยที่ใช้แปลงรอบนี้ */
  unitMm: number;
  /** ขนาดในหน่วยของไฟล์ (ใช้แสดง "ถ้าเลือกหน่วยนี้จะได้ขนาดเท่าไร") */
  fileW: number; fileH: number;
  gaps: number; gapTolMm: number; duplicates: number; splines: number; skipped: number;
  /** จุดที่เส้นไม่เชื่อม (พิกัดมม. บนหน้า — ใช้ไฮไลต์) · ไม่เกิน 500 จุด */
  gapPoints: { x: number; y: number }[];
};
export type VectorImportDoc = {
  kind: VectorKind; pages: VPage[]; pageCount: number;
  images: VImage[]; fonts: VFontUse[]; spots: VFontUse[]; layers: string[]; missingLinks: string[];
  issues: VIssue[]; dxf?: DxfInfo; ms: number;
};
export type ImportOptions = {
  /** DXF: หน่วยที่ผู้ใช้เลือก (มม. ต่อหน่วยไฟล์) — ไม่ส่ง = ตามหัวไฟล์ ไม่มี = มม. (แล้ว dxf.fileUnitMm = null ให้หน้าจอถาม) */
  dxfUnitMm?: number;
  /** DXF: ปลายเส้นห่างกันไม่เกินกี่มม. ถือว่า "ควรเชื่อม" (ค่าเริ่ม 0.1) */
  gapTolMm?: number;
  /** PLT/HPGL: หน่วยไฟล์ต่อ 1 มม. (ค่าเริ่ม 40 ตามมาตรฐาน) */
  pltUnitsPerMm?: number;
  maxPages?: number;
  /** ไม่ใช้สำเนาแก้ต่อได้ที่ฝังใน PDF (editable-pdf) — อ่านจากภาพใน PDF ตรง ๆ */
  ignoreEditable?: boolean;
  /** ตัวแปลงรูปสำหรับอบหน้ากากความโปร่งใส (SMask) เข้ารูป · ไม่ส่ง = ของเบราว์เซอร์ · null = ไม่อบ (bake-masks.ts) */
  imageCodec?: ImageCodec | null;
  onProgress?: (step: string, pct: number) => void;
};

export const VECTOR_IMPORT_MAX_PAGES = 30;
export const DXF_GAP_TOL_MM = 0.1;
/** หน่วยที่ให้เลือกตอนไฟล์ DXF ไม่บอกหน่วย */
export const DXF_UNIT_CHOICES: { mm: number; label: string }[] = [
  { mm: 1, label: "มิลลิเมตร" }, { mm: 10, label: "เซนติเมตร" }, { mm: 25.4, label: "นิ้ว" }, { mm: 1000, label: "เมตร" },
];
/** ขนาดที่ "ดูสมเหตุสมผล" สำหรับงานโรงงาน (กว้าง/ยาวสุด 5 มม. – 3 เมตร) — ใช้ติดป้ายแนะนำในหน้าถามหน่วย */
export const dxfSizeLooksRight = (wMm: number, hMm: number) => { const m = Math.max(wMm, hMm); return m >= 5 && m <= 3000; };

export const AI_NOT_PDF_MESSAGE = "ไฟล์ .ai นี้ไม่ได้เซฟแบบ PDF compatible จึงเปิดไม่ได้ — ขอไฟล์ PDF หรือ SVG จากลูกค้า หรือเปิดใน Illustrator แล้ว Save As ติ๊ก \"Create PDF Compatible File\"";

const td = new TextDecoder("utf-8");

/** ขนาดรูป PNG/JPG จากหัวไฟล์ (ไม่ต้องถอดรูปทั้งไฟล์) */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1], L = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + L;
    }
  }
  return null;
}

function mergeUses(lists: VFontUse[][]): VFontUse[] {
  const m = new Map<string, number>(), live = new Set<string>();
  for (const l of lists) for (const f of l) { m.set(f.name, (m.get(f.name) ?? 0) + f.count); if (!f.outlined) live.add(f.name); }
  return [...m].map(([name, count]) => (live.has(name) ? { name, count } : { name, count, outlined: true })).sort((a, b) => b.count - a.count);
}

/** เปิดไฟล์ (bytes ทั้งไฟล์) → เอกสารพร้อมแสดง + ต้นไม้ + รายการปัญหา · ล้ม = throw Error ภาษาคน */
export async function importVectorBytes(bytes: Uint8Array, kind: VectorKind, opts: ImportOptions = {}): Promise<VectorImportDoc> {
  const t0 = Date.now();
  const prog = opts.onProgress ?? (() => {});
  const maxPages = opts.maxPages ?? VECTOR_IMPORT_MAX_PAGES;
  const issues: VIssue[] = [];
  const raw: { svg: string; spotOps?: (string | null)[]; pdfFonts?: VFontUse[]; topGroupsAsLayers?: boolean; fallbackLayer?: string }[] = [];
  let pageCount = 1;
  let dxf: DxfInfo | undefined;
  const extraImages: VImage[] = [];
  const head = sniffVectorKind(bytes.subarray(0, 1024));
  const editable = (kind === "pdf" || (kind === "ai" && head === "pdf")) && !opts.ignoreEditable ? await readEditablePdf(bytes) : null;

  const fromPdf = async (pdf: Uint8Array, base: number) => {
    const r = await pdfToSvgPages(pdf, { max: maxPages, inspect: true, onPage: (d, n) => prog(`แปลงหน้า ${d}/${n}`, base + Math.round(((100 - base) * 0.8 * d) / n)) });
    pageCount = r.pageCount;
    const codec = opts.imageCodec === undefined ? browserImageCodec() : opts.imageCodec;
    for (const p of r.pages) {
      // รูปที่มีพื้นใส (SMask) → อบเป็น PNG มีช่องใสก่อน ไม่งั้นผ้าใบวาดเป็นพื้นดำ/ขอบหยัก (บั๊กเจ้าของ 2026-12-10)
      const b = await bakeSoftMasks(p.svg, codec);
      raw.push({ svg: b.svg, spotOps: p.spotOps, pdfFonts: p.fonts });
    }
  };

  if (kind === "svg") {
    prog("อ่านไฟล์ SVG", 10);
    // ไฟล์ที่บันทึกจากตัวแก้ไขก่อนแก้บั๊กพื้นดำ ยังมี <mask> ค้าง → อบตอนเปิดด้วย (เปิดใหม่แล้วหายเอง)
    const codec = opts.imageCodec === undefined ? browserImageCodec() : opts.imageCodec;
    raw.push({ svg: (await bakeSoftMasks(td.decode(bytes), codec)).svg, topGroupsAsLayers: true });
  } else if (editable) {
    // PDF ที่บันทึกจากตัวแก้ไขนี้ (หลายอาร์ตบอร์ด) → เปิดจากสำเนาแก้ต่อได้ที่ฝังไว้: กลุ่ม · ชื่อ · ล็อก/ซ่อน · ตำแหน่งเส้น · อาร์ตบอร์ด ครบ
    prog("อ่านงานที่บันทึกจากตัวแก้ไข", 10);
    const codec = opts.imageCodec === undefined ? browserImageCodec() : opts.imageCodec;
    raw.push({ svg: (await bakeSoftMasks(editable.svg, codec)).svg, topGroupsAsLayers: true });
  } else if (kind === "pdf" || (kind === "ai" && head === "pdf")) {
    prog("โหลดตัวแปลง PDF", 5);
    await fromPdf(bytes, 10);
    if (kind === "ai") issues.push({ code: "ai-regrouped", level: "info", title: "ไฟล์ .ai: เลเยอร์มาครบ แต่กลุ่ม/ชื่อชิ้นจะถูกจัดใหม่", detail: "Illustrator ไม่ได้เก็บกลุ่มและชื่อชิ้นไว้ในส่วนที่อ่านได้ — รูปทรง สี และขนาดถูกต้องครบ" });
  } else if (kind === "eps" || kind === "ai") {
    prog("โหลดตัวแปลง EPS (ครั้งแรกนานหน่อย)", 5);
    let pdf: Uint8Array;
    try { pdf = await epsToPdf(bytes); }
    catch (e) { if (kind === "ai") throw new Error(AI_NOT_PDF_MESSAGE); throw e; }
    prog("แปลง EPS เป็น PDF แล้ว", 30);
    await fromPdf(pdf, 30);
    if (kind === "ai") issues.push({ code: "ai-regrouped", level: "info", title: "ไฟล์ .ai รุ่นเก่า: เปิดได้ แต่กลุ่ม/ชื่อชิ้นจะถูกจัดใหม่", detail: "ถ้ารูปผิดเพี้ยน ให้ขอไฟล์ PDF หรือ SVG จากลูกค้า" });
  } else if (kind === "dxf") {
    prog("อ่านไฟล์ DXF", 10);
    const text = td.decode(bytes);
    if (text.startsWith("AutoCAD Binary DXF")) throw new Error("ไฟล์ DXF นี้เป็นแบบไบนารี (binary) ยังเปิดไม่ได้ — ขอให้ลูกค้าเซฟเป็น DXF แบบข้อความ (ASCII) หรือส่ง PDF/SVG มาแทน");
    const dr = parseDxfDrawing(text);
    if (!dr || (!dr.entities.length && !dr.texts.length)) throw new Error("อ่านไฟล์ DXF ไม่ได้ หรือไม่มีเส้นในไฟล์ — ไฟล์อาจเสีย ลองขอไฟล์ใหม่จากลูกค้า");
    const unitMm = opts.dxfUnitMm ?? dr.unitMm ?? 1;
    const tolMm = opts.gapTolMm ?? DXF_GAP_TOL_MM;
    const gapList = dxfGaps(dr.ends, tolMm / unitMm);
    const gaps = gapList.length;
    const bx = dr.box ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    const gapPoints = gapList.slice(0, 500).map(([gx, gy]) => ({ x: (gx - bx.minX) * unitMm, y: (bx.maxY - gy) * unitMm }));
    const fileW = dr.box ? dr.box.maxX - dr.box.minX : 0, fileH = dr.box ? dr.box.maxY - dr.box.minY : 0;
    dxf = { fileUnitMm: dr.unitMm, unitMm, fileW, fileH, gaps, gapPoints, gapTolMm: tolMm, duplicates: dr.duplicates, splines: dr.splines, skipped: dr.skipped };
    prog("สร้างภาพจาก DXF", 50);
    raw.push({ svg: dxfDrawingToSvg(dr, unitMm), fallbackLayer: "0" });
    if (dr.unitMm == null && opts.dxfUnitMm == null) issues.push({ code: "dxf-unit", level: "warn", title: "ไฟล์ DXF ไม่ได้บอกหน่วย — ตอนนี้ถือเป็นมิลลิเมตร", detail: "กดเลือกหน่วยเพื่อดูขนาดจริงที่จะได้" });
    if (gaps) issues.push({ code: "dxf-gaps", level: "warn", title: `พบเส้นไม่เชื่อมกัน ${gaps} จุด (ช่องว่างไม่เกิน ${tolMm} มม.)`, detail: "เครื่องตัดอาจตัดไม่ขาด · ไฮไลต์บนภาพแล้ว · เครื่องมือเชื่อมเส้นมาในเซสชันวาดเส้น" });
    if (dr.duplicates) issues.push({ code: "dxf-duplicates", level: "warn", title: `พบเส้นซ้ำทับกัน ${dr.duplicates} เส้น`, detail: "เครื่องตัดจะตัดซ้ำที่เดิม" });
    if (dr.skipped) issues.push({ code: "dxf-skipped", level: "info", title: `มีของในไฟล์ ${dr.skipped} ชิ้นที่ยังอ่านไม่ได้ (เช่น เส้นบอกขนาด/ลวดลาย 3 มิติ)`, detail: "เส้นตัดและข้อความหลักอ่านครบแล้ว" });
  } else if (kind === "plt") {
    prog("อ่านไฟล์ PLT", 10);
    const dr = parseHpgl(td.decode(bytes));
    if (!dr.box) throw new Error("อ่านไฟล์ PLT ไม่ได้ หรือไม่มีเส้นในไฟล์ — ไฟล์อาจเสีย หรือเป็นไฟล์ของเครื่องรุ่นเฉพาะ ลองส่งออกจากโปรแกรมเครื่องตัดเป็น HPGL/DXF ใหม่");
    prog("สร้างภาพจาก PLT", 50);
    const r = hpglToSvg(dr, opts.pltUnitsPerMm);
    raw.push({ svg: r.svg, fallbackLayer: "ปากกา 1" });
    issues.push({ code: "plt-info", level: "info", title: `ไฟล์ PLT: ${dr.paths.length} เส้น · ${dr.circles.length} วงกลม · ปากกา ${dr.pens.join(", ") || "-"} (แยกเป็นเลเยอร์)`, detail: `ขนาด ${Math.round(r.widthMm * 10) / 10} × ${Math.round(r.heightMm * 10) / 10} มม. (คิด 40 หน่วย = 1 มม. ตามมาตรฐาน HPGL) — ถ้าขนาดไม่ตรงของจริง แจ้งทีมเพื่อตั้งหน่วยของเครื่อง` });
    if (dr.unknown.length) issues.push({ code: "plt-unknown", level: "warn", title: "มีคำสั่งในไฟล์ PLT ที่ยังอ่านไม่ได้ (ข้ามไป)", detail: "เส้นหลักอ่านครบ — คำสั่งพวกนี้มักเป็นค่าตั้งเครื่อง", items: dr.unknown.slice(0, 20) });
  } else if (kind === "psd") {
    const r = await psdToSvg(bytes, prog);
    raw.push({ svg: r.svg });
    extraImages.push(...r.images);
    const c = r.counts;
    issues.push({ code: "psd-raster", level: "info", title: "ไฟล์ PSD เป็นภาพพิกเซล — ส่วนที่เป็นรูปแก้ได้แบบรูป ไม่ใช่เส้น",
      detail: `เลเยอร์รูป ${c.image} · ข้อความ ${c.text} (แก้ข้อความได้) · รูปทรง ${c.shape} (เป็นเส้นแล้ว) · ความละเอียด ${Math.round(r.notes.dpi)} dpi${r.notes.composite ? " · ไฟล์ถูกรวมเลเยอร์มาแล้ว เปิดเป็นภาพเดียว" : ""} · ต้องการเส้นจากรูป ใช้เครื่องมือ Trace` });
    const miss = [r.notes.effects && "เอฟเฟกต์เลเยอร์ (เงา/ขอบ/เรืองแสง)", r.notes.blend && "โหมดผสมสี (Multiply/Screen ฯลฯ — แสดงเป็นปกติ)", r.notes.clipping && "clipping mask (แสดงแบบไม่ตัดขอบ)", r.notes.limited && "เลเยอร์รูปเกิน 400 ชั้น (เปิดให้ 400 ชั้นแรก)"].filter(Boolean) as string[];
    if (miss.length) issues.push({ code: "psd-unsupported", level: "warn", title: "บางอย่างในไฟล์ PSD ยังแสดงไม่ได้", detail: "ถ้าหน้าตาต่างจาก Photoshop ให้รวมเลเยอร์ส่วนนั้นก่อนบันทึก", items: miss });
  } else {
    // png / jpg = รูปอ้างอิง (ยังไม่ใช่เวกเตอร์)
    const sz = imageSize(bytes) ?? { w: 1000, h: 1000 };
    const mime = kind === "png" ? "image/png" : "image/jpeg";
    extraImages.push({ id: "img1-ref", mime, bytes, width: sz.w, height: sz.h, page: 1, name: `reference.${kind}` });
    raw.push({ svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sz.w} ${sz.h}" width="${sz.w}px" height="${sz.h}px"><g inkscape:groupmode="layer" inkscape:label="รูปอ้างอิง" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"><image href="vector-img:img1-ref" width="${sz.w}" height="${sz.h}"/></g></svg>` });
    issues.push({ code: "reference-image", level: "info", title: "รูป PNG/JPG เปิดเป็นรูปอ้างอิง (ยังไม่ใช่เวกเตอร์)", detail: "แปลงเป็นเส้นได้ในเครื่องมือ Trace (เซสชันถัดไป)" });
  }

  if (pageCount > raw.length && kind !== "dxf" && kind !== "plt") issues.push({ code: "page-limit", level: "warn", title: `ไฟล์มี ${pageCount} หน้า เปิดให้ ${raw.length} หน้าแรก`, detail: "ถ้าต้องใช้หน้าอื่น แยกไฟล์ก่อนอัป" });

  prog("จัดโครงสร้างไฟล์", 92);
  const pages: VPage[] = [];
  const images: VImage[] = [...extraImages];
  const fontLists: VFontUse[][] = [], spotLists: VFontUse[][] = [];
  const layers: string[] = [], missing: string[] = [];
  let scripts = 0, external = 0;
  raw.forEach((r, i) => {
    const p = prepareSvgPage(r.svg, { page: i + 1, spotOps: r.spotOps, pdfFonts: r.pdfFonts, topGroupsAsLayers: r.topGroupsAsLayers, fallbackLayer: r.fallbackLayer });
    pages.push({ index: i + 1, name: kind === "ai" && raw.length > 1 ? `${String(i + 1).padStart(2, "0")} - Artboard ${i + 1}` : `หน้า ${i + 1}`, svg: p.svg, tree: p.tree, width: p.width, height: p.height, mmPerUnit: kind === "dxf" || kind === "plt" ? 1 : kind === "png" || kind === "jpg" ? 25.4 / 96 : p.mmPerUnit, objects: p.objects, nodes: p.nodes });
    images.push(...p.images);
    // หน้าจาก PDF ที่ไม่มี <text> = ตัวอักษรเป็นเส้นแล้ว (ใช้ฟอนต์ที่ฝังในไฟล์) → ฟอนต์หน้านี้ไม่ต้องเตือนว่าหาย
    const outlinedPage = !!r.pdfFonts && !/<text[\s>]/.test(p.svg);
    fontLists.push(outlinedPage ? p.fonts.map((f) => ({ ...f, outlined: true })) : p.fonts); spotLists.push(p.spots);
    for (const l of p.layers) if (!layers.includes(l)) layers.push(l);
    missing.push(...p.missingLinks);
    scripts += p.removed.scripts; external += p.removed.external;
  });
  // PDF/AI/EPS ที่ภาพหลักเป็นรูปภาพ (สแกน · export แบบรูป · วางรูปถ่าย) → บอกชัด ๆ ตั้งแต่เปิด + ปุ่มแปลงรูปเป็นเส้น (editor-view) — ขึ้นเป็นเรื่องแรก
  if (kind === "pdf" || kind === "ai" || kind === "eps") {
    const c = { img: 0, vec: 0 };
    const walk = (n: VTreeNode) => { if (n.type === "image") c.img++; else if (n.type === "path" || n.type === "shape") c.vec++; for (const k of n.children ?? []) walk(k); };
    for (const p of pages) walk(p.tree);
    const label = kind === "pdf" ? "PDF" : kind.toUpperCase();
    if (c.img && !c.vec) issues.unshift({ code: "pdf-raster", level: "warn", title: `ไฟล์ ${label} นี้เป็นรูปภาพ (ไม่มีเส้นเวกเตอร์ข้างใน) — แก้เป็นเส้นไม่ได้ ใช้ "แปลงรูปเป็นเส้น" ได้`, detail: "มักเป็นไฟล์สแกน หรือส่งออกจากโปรแกรมแบบรูปภาพ — ขอไฟล์ต้นฉบับ (AI/PDF แบบเวกเตอร์ หรือ SVG) จากลูกค้าจะได้เส้นที่คมกว่า" });
    else if (c.img) issues.unshift({ code: "pdf-images", level: "warn", title: `ไฟล์ ${label} นี้มีรูปภาพฝังอยู่ ${c.img} รูป — ส่วนที่เป็นรูปแก้เป็นเส้นไม่ได้ ใช้ "แปลงรูปเป็นเส้น" ได้`, detail: `ส่วนที่เป็นเส้นเวกเตอร์ (${c.vec} ชิ้น) แก้ได้ตามปกติ · รูปภาพ (เช่น รูปถ่าย/ลายที่ส่งออกเป็นรูป) ต้องแปลงเป็นเส้นก่อน หรือขอไฟล์ต้นฉบับแบบเวกเตอร์จากลูกค้า` });
  }
  const spots = mergeUses(spotLists);
  const missingLinks = [...new Set(missing)];
  if (missingLinks.length) issues.push({ code: "link-missing", level: "warn", title: `รูปลิงก์หาย ${missingLinks.length} รูป`, detail: "ไฟล์อ้างถึงรูปที่อยู่ในเครื่องลูกค้า ไม่ได้ฝังมาด้วย — ขอรูปจากลูกค้า หรือให้ฝังรูปแล้วส่งใหม่", items: missingLinks });
  if (scripts) issues.push({ code: "script-removed", level: "info", title: `ตัดสคริปต์/คำสั่งที่ซ่อนในไฟล์ออก ${scripts} จุด (เพื่อความปลอดภัย)`, detail: "ไม่กระทบรูปทรงและสี" });
  if (external) issues.push({ code: "external-removed", level: "info", title: `ตัดลิงก์ไปเว็บภายนอกออก ${external} จุด`, detail: "ไฟล์ไม่ดึงอะไรจากอินเทอร์เน็ตตอนเปิด" });
  if (spots.length) issues.push({ code: "spot-colors", level: "info", title: `สี spot ในไฟล์: ${spots.map((s) => s.name).join(", ")}`, detail: "เก็บชื่อสีไว้กับเส้นแล้ว (ใช้ตอนส่งเครื่องตัด)" });
  prog("เสร็จ", 100);
  return { kind, pages, pageCount, images, fonts: mergeUses(fontLists), spots, layers, missingLinks, issues, dxf, ms: Date.now() - t0 };
}

/** ฟอนต์ในไฟล์ที่ไม่มีในคลังฟอนต์บริษัท (เทียบชื่อแบบไม่สนตัวพิมพ์/ช่องว่าง/ขีด) */
export function missingFonts(used: VFontUse[], library: { name: string; ps_name?: string | null }[], resolved: Record<string, unknown> = {}): VFontUse[] {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "").replace(/(regular|normal|roman)$/, "");
  const have = new Set(library.flatMap((f) => [norm(f.name), f.ps_name ? norm(f.ps_name) : ""]).filter(Boolean));
  return used.filter((f) => !f.outlined && !have.has(norm(f.name)) && !resolved[f.name]);
}
