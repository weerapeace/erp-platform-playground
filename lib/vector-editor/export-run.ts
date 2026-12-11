"use client";

/**
 * Vector Editor — ส่งออกฝั่งเบราว์เซอร์ (เซสชัน 4)
 *   makeExport(...)  → { blob, name, mime, info } ของ PNG / SVG / PDF (ทั้งหน้า หรือเฉพาะที่เลือก)
 *   copyPng / copySvg → คัดลอกไปวางใน Photoshop (ภาพ) / Affinity · Illustrator (เวกเตอร์)
 *   logExport        → ลงประวัติ "ส่งออก" (ดาวน์โหลด/คัดลอก) · บันทึกลง Drive ใช้ uploadVectorBlob(kind:"export") ซึ่งลงประวัติเอง
 * ทำในเครื่องทั้งหมด ไม่ส่งไฟล์ไปที่อื่น · PDF ใช้ pdf-lib ใน public/vendor (โหลดตอนกดเท่านั้น)
 * ส่วน pure (ล้าง SVG / คำสั่งวาด / ขนาด) = lib/vector-editor/export.ts
 */
import { outlineSvgTexts, type FontResolver, type HbLib } from "@/lib/vector-editor/text-outline";
import { apiFetch } from "@/lib/api";
import { canCopyImage } from "@/lib/image-clipboard";
import { loadPdfLib } from "@/lib/pdf-merge-engine";
import type { VImage } from "./import-svg";
import {
  buildExportSvg, collectDrawOps, exportFileName, exportPixelSize, opsBox,
  type Box, type DrawOp, type ExportFormat, type ExportScope, type ExportWarnings, type Seg,
} from "./export";
import { effectiveDpi, sizeWarning } from "./export-size";
import { outlineStrokesInSvg } from "./outline-strokes";
import { blobWithDpi } from "./image-dpi";

export type PdfMode = "vector" | "raster";
export type ExportRequest = {
  svg: string; mmPerUnit: number; images: VImage[];
  format: ExportFormat; scope: ExportScope; vids?: string[];
  dpi?: number; background?: "transparent" | "white"; marginMm?: number; pdfMode?: PdfMode;
  baseName: string; page?: number; pages?: number;
  /** ไฟล์ฟอนต์สำหรับแปลงข้อความเป็นเส้นตอนทำ PDF เวกเตอร์ (ไม่ส่ง/หาไม่เจอ = เปลี่ยนเป็น PDF แบบภาพให้เอง) */
  fontFor?: FontResolver;
  /** SVG: แปลงข้อความเป็นเส้นก่อน (ต้องมี fontFor · หาฟอนต์ไม่เจอ = คงเป็นข้อความ + บอกใน fellBack) */
  outlineText?: boolean;
  /** PNG/JPG/PDF แบบภาพ: ขนาดพิกเซลที่ผู้ใช้กำหนดเอง (ช่องกว้าง×สูง) · ไม่ส่ง = คิดจาก dpi · สัดส่วนต่างจากชิ้นงาน = ยืด/บีบตามนั้น */
  pixelSize?: { w: number; h: number };
  /** SVG/PDF: แปลงเส้นขอบเป็นรูปทรงก่อน (งานเลเซอร์/โรงงาน · เคารพตำแหน่งเส้น ใน/กลาง/นอก) */
  outlineStrokes?: boolean;
  /** PPI ที่ฝังในไฟล์ PNG/JPG (ขนาดจริงที่ตั้งในหน้าต่าง = พิกเซล ÷ ค่านี้) · ไม่ส่ง = dpi เทียบเท่าที่ขนาดชิ้นงาน */
  fileDpi?: number;
  /** คุณภาพ JPG 0.6–1 (ไม่ส่ง = 0.92) */
  jpgQuality?: number;
};
export type ExportResult = {
  blob: Blob; name: string; mime: string; px?: { w: number; h: number; dpi: number; scaled: boolean }; box: Box;
  /** PDF: ข้อความแปลงเป็นเส้นกี่จุด · fellBack = เปลี่ยนเป็นแบบภาพเพราะฟอนต์ขาด (missing) */
  outlined?: number; fellBack?: { missing: string[] };
};

const HAS_TEXT = /<text[\s>]/i;
/**
 * ข้อความ → เส้น ก่อนทำ PDF เวกเตอร์ (ของกลาง outlineSvgTexts · harfbuzz)
 *   ok=false = ยังเหลือข้อความ (ฟอนต์ขาด/โหลดตัวจัดเรียงไม่ได้) → ผู้เรียกใช้ PDF แบบภาพแทน
 */
export async function outlineForPdf(svg: string, fontFor?: FontResolver, hb?: HbLib): Promise<{ ok: boolean; svg: string; converted: number; missing: string[] }> {
  if (!HAS_TEXT.test(svg)) return { ok: true, svg, converted: 0, missing: [] };
  if (!fontFor) return { ok: false, svg, converted: 0, missing: [] };
  try {
    const r = await outlineSvgTexts(svg, fontFor, hb);
    return { ok: r.missing.length === 0 && !HAS_TEXT.test(r.svg), svg: r.svg, converted: r.converted, missing: r.missing };
  } catch { return { ok: false, svg, converted: 0, missing: [] }; }
}

const toB64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
/** vector-img:<id> → data URL (SVG ที่ส่งออกต้องฝังรูปในตัว เปิดที่เครื่องอื่นได้) */
export function imageHrefResolver(images: VImage[]): (href: string) => string | undefined {
  const cache = new Map<string, string>();
  return (href) => {
    if (!href.startsWith("vector-img:")) return undefined;
    const id = href.slice(11);
    if (cache.has(id)) return cache.get(id);
    const im = images.find((x) => x.id === id);
    if (!im) return undefined;
    const url = `data:${im.mime || "image/png"};base64,${toB64(im.bytes)}`;
    cache.set(id, url);
    return url;
  };
}

/** ตรวจก่อนส่งออก: มีอะไรที่ PDF เวกเตอร์ใส่ไม่ได้บ้าง + กรอบของที่จะส่งออก */
export function inspectExport(svg: string, vids: string[] | null): { warnings: ExportWarnings; box: Box | null; empty: boolean } {
  const { ops, page, warnings } = collectDrawOps(svg, { onlyVids: vids?.length ? vids : null });
  const box = vids?.length ? opsBox(ops) : page;
  return { warnings, box, empty: vids?.length ? !box && warnings.text === 0 : false };
}

/* ───────── PNG ───────── */

function loadImg(url: string, timeoutMs = 60000): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    // ค้างนานเกิน = แจ้ง ไม่ปล่อยปุ่มหมุนค้างเงียบ ๆ
    const t = setTimeout(() => rej(new Error("วาดภาพนานเกินไป — ไฟล์อาจใหญ่ ลองลด dpi หรือเลือกชิ้นให้น้อยลง")), timeoutMs);
    im.onload = () => { clearTimeout(t); res(im); };
    im.onerror = () => { clearTimeout(t); rej(new Error("วาดภาพไม่สำเร็จ — ไฟล์อาจใหญ่เกินไป ลองลด dpi")); };
    im.src = url;
  });
}
/** ภาพว่างทั้งภาพไหม (ย่อลงก่อนตรวจ ไม่หนักเครื่อง) */
export function canvasLooksEmpty(src: CanvasImageSource, w: number, h: number): boolean {
  const s = 96, c = document.createElement("canvas");
  c.width = Math.max(1, Math.min(s, w)); c.height = Math.max(1, Math.min(s, h));
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return false;
  try {
    x.drawImage(src, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return false;
    return true;
  } catch { return false; } finally { c.width = c.height = 0; }
}
export async function svgToPng(svg: string, w: number, h: number, background: "transparent" | "white" = "transparent", mime: "image/png" | "image/jpeg" = "image/png", quality = 0.92): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const im = await loadImg(url);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("เบราว์เซอร์นี้วาดภาพขนาดนี้ไม่ได้ — ลองลด dpi");
    if (background === "white" || mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingQuality = "high";   // รูปฝังที่ถูกย่อ/ขยาย ใช้การเกลี่ยแบบดีสุด
    ctx.drawImage(im, 0, 0, w, h);
    if (background === "transparent" && mime === "image/png" && canvasLooksEmpty(c, w, h)) {
      c.width = c.height = 0;
      throw new Error("ภาพที่ได้ว่างเปล่า — ชิ้นที่เลือกอาจอยู่นอกกรอบตัดขอบ หรือเป็นรูปที่เบราว์เซอร์อ่านไม่ได้ ลองส่งออกเป็น SVG/PDF แทน");
    }
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, mime, mime === "image/jpeg" ? Math.min(1, Math.max(0.6, quality)) : undefined));
    c.width = c.height = 0;
    if (!blob) throw new Error(`สร้างไฟล์ ${mime === "image/jpeg" ? "JPG" : "PNG"} ไม่สำเร็จ — ลองลด dpi`);
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

/* ───────── PDF ───────── */

type PL = Awaited<ReturnType<typeof loadPdfLib>> & Record<string, unknown>;
type Op = unknown;
type PdfPageX = {
  pushOperators: (...o: Op[]) => void;
  drawImage: (img: unknown, o: { x: number; y: number; width: number; height: number; opacity?: number }) => void;
  node: { newExtGState: (tag: string, d: unknown) => string };
};
type PdfDocX = { addPage: (s: [number, number]) => PdfPageX; embedPng: (b: Uint8Array) => Promise<unknown>; embedJpg: (b: Uint8Array) => Promise<unknown>; context: { obj: (o: unknown) => unknown }; save: () => Promise<Uint8Array>; setCreator: (s: string) => void; setTitle: (s: string) => void };

const PT_PER_MM = 72 / 25.4;

async function toPngBytes(im: VImage): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([im.bytes as BlobPart], { type: im.mime }));
  try {
    const el = await loadImg(url);
    const c = document.createElement("canvas");
    c.width = el.naturalWidth || 1; c.height = el.naturalHeight || 1;
    c.getContext("2d")?.drawImage(el, 0, 0);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    return new Uint8Array(await (b ?? new Blob()).arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
const dataUrlBytes = (u: string): { mime: string; bytes: Uint8Array } | null => {
  const m = u.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
  if (!m) return null;
  const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { mime: m[1] || "image/png", bytes };
};

async function newPdfDoc(L: PL, title: string): Promise<PdfDocX> {
  const doc = (await (L.PDFDocument.create as () => Promise<unknown>)()) as PdfDocX;
  doc.setCreator("ERP Vector Editor"); doc.setTitle(title);
  return doc;
}

/** หน้าเวกเตอร์ 1 หน้า (รับ pdf-lib เข้ามา → เทสต์ใน Node ได้ · รูปที่ไม่ใช่ PNG/JPG ต้องใช้เบราว์เซอร์แปลง) */
export type PdfVectorPage = { ops: DrawOp[]; box: Box; mmPerUnit: number };
async function addVectorPage(L: PL, doc: PdfDocX, { ops, box, mmPerUnit }: PdfVectorPage, images: VImage[], embedded: Map<string, unknown>): Promise<void> {
  const f = <T,>(n: string) => L[n] as T;
  const k = mmPerUnit * PT_PER_MM;
  const page = doc.addPage([box.w * k, box.h * k]);
  const [moveTo, lineTo, curve, closePath, fill, fillEO, stroke, fillStroke, endPath, clip, clipEO, cm, push, pop, rgbF, rgbS, lw, join, cap, dash, gs] = [
    "moveTo", "lineTo", "appendBezierCurve", "closePath", "fill", "fillEvenOdd", "stroke", "fillAndStroke", "endPath", "clip", "clipEvenOdd",
    "concatTransformationMatrix", "pushGraphicsState", "popGraphicsState", "setFillingRgbColor", "setStrokingRgbColor", "setLineWidth",
    "setLineJoin", "setLineCap", "setDashPattern", "setGraphicsState",
  ].map((n) => f<(...a: unknown[]) => Op>(n));
  const pathOps = (segs: Seg[]): Op[] => segs.map((s) => (s.op === "M" ? moveTo(s.p[0], s.p[1]) : s.op === "L" ? lineTo(s.p[0], s.p[1]) : s.op === "C" ? curve(...s.p) : closePath()));
  const alphaCache = new Map<string, string>();
  const alpha = (fa: number, sa: number): Op[] => {
    if (fa >= 0.999 && sa >= 0.999) return [];
    const key = `${fa.toFixed(3)}/${sa.toFixed(3)}`;
    let name = alphaCache.get(key);
    if (!name) { name = page.node.newExtGState("GS", doc.context.obj({ Type: "ExtGState", ca: fa, CA: sa })); alphaCache.set(key, name); }
    return [gs(name)];
  };
  // พิกัด SVG (ลงล่าง) → PDF (ขึ้นบน) · หน่วย = pt
  page.pushOperators(push(), cm(k, 0, 0, -k, -box.x * k, (box.y + box.h) * k));
  const resolve = imageHrefResolver(images);
  for (const o of ops) {
    const clipOps = o.clips.flatMap((c) => [...pathOps(c.segs), c.evenOdd ? clipEO() : clip(), endPath()]);
    if (o.kind === "path") {
      const paint = o.fill && o.stroke ? fillStroke() : o.fill ? (o.evenOdd ? fillEO() : fill()) : stroke();
      // fill+stroke แบบ even-odd ไม่มีในไลบรารี → วาด 2 รอบ
      const twoPass = !!(o.fill && o.stroke && o.evenOdd);
      const st: Op[] = [];
      if (o.fill) st.push(rgbF(o.fill.r, o.fill.g, o.fill.b));
      if (o.stroke) st.push(rgbS(o.stroke.r, o.stroke.g, o.stroke.b), lw(o.strokeWidth), join(o.join === "round" ? 1 : o.join === "bevel" ? 2 : 0), cap(o.cap === "round" ? 1 : o.cap === "square" ? 2 : 0), dash(o.dash, 0));
      st.push(...alpha(o.fill?.a ?? 1, o.stroke?.a ?? 1));
      if (twoPass) page.pushOperators(push(), ...clipOps, ...st, ...pathOps(o.segs), fillEO(), ...pathOps(o.segs), stroke(), pop());
      else page.pushOperators(push(), ...clipOps, ...st, ...pathOps(o.segs), paint, pop());
      continue;
    }
    // รูป
    let img = embedded.get(o.href);
    if (img === undefined) {
      const src = o.href.startsWith("data:") ? dataUrlBytes(o.href) : (() => { const u = resolve(o.href); return u ? dataUrlBytes(u) : null; })();
      img = null;
      if (src) {
        try {
          if (/jpe?g/i.test(src.mime)) img = await doc.embedJpg(src.bytes);
          else if (/png/i.test(src.mime)) img = await doc.embedPng(src.bytes);
          else img = await doc.embedPng(await toPngBytes({ id: "", mime: src.mime, bytes: src.bytes, width: null, height: null, page: 0, name: "" }));
        } catch { img = null; }
      }
      embedded.set(o.href, img);
    }
    if (!img || o.w <= 0 || o.h <= 0) continue;
    page.pushOperators(push(), ...clipOps, cm(...o.m), cm(1, 0, 0, -1, 0, 0));
    page.drawImage(img, { x: o.x, y: -(o.y + o.h), width: o.w, height: o.h, opacity: o.opacity < 1 ? o.opacity : undefined });
    page.pushOperators(pop());
  }
  page.pushOperators(pop());
}

async function addRasterPage(doc: PdfDocX, png: Blob, box: Box, mmPerUnit: number): Promise<void> {
  const k = mmPerUnit * PT_PER_MM, w = box.w * k, h = box.h * k;
  const page = doc.addPage([w, h]);
  page.drawImage(await doc.embedPng(new Uint8Array(await png.arrayBuffer())), { x: 0, y: 0, width: w, height: h });
}

/** คำสั่งวาด → PDF เวกเตอร์ 1 หน้า */
export async function buildVectorPdf(lib: unknown, ops: DrawOp[], box: Box, mmPerUnit: number, images: VImage[], title: string): Promise<Uint8Array> {
  return buildMultiPagePdf(lib, [{ ops, box, mmPerUnit }], images, title);
}
/** หลายหน้า → PDF ไฟล์เดียว (รูปฝังซ้ำใช้ก้อนเดียวกันทั้งไฟล์) */
export async function buildMultiPagePdf(lib: unknown, pages: PdfVectorPage[], images: VImage[], title: string): Promise<Uint8Array> {
  const L = lib as PL;
  const doc = await newPdfDoc(L, title);
  const embedded = new Map<string, unknown>();
  for (const pg of pages) await addVectorPage(L, doc, pg, images, embedded);
  return doc.save();
}
async function rasterPdf(pngs: { png: Blob; box: Box; mmPerUnit: number }[], title: string): Promise<Uint8Array> {
  const doc = await newPdfDoc((await loadPdfLib()) as PL, title);
  for (const x of pngs) await addRasterPage(doc, x.png, x.box, x.mmPerUnit);
  return doc.save();
}

/* ───────── รวม ───────── */

export async function makeExport(r0: ExportRequest): Promise<ExportResult> {
  const r = r0.outlineStrokes && (r0.format === "svg" || r0.format === "pdf") ? { ...r0, svg: (await outlineStrokesInSvg(r0.svg)).svg } : r0;
  const vids = r.scope === "selection" && r.vids?.length ? r.vids : null;
  if (r.scope === "selection" && !vids) throw new Error("ยังไม่ได้เลือกชิ้นงาน — คลิกเลือกในภาพหรือในโครงสร้างก่อน");
  const resolveHref = imageHrefResolver(r.images);
  const built = buildExportSvg(r.svg, { onlyVids: vids, marginMm: vids ? r.marginMm ?? 0 : 0, mmPerUnit: r.mmPerUnit, resolveHref });
  if (built.box.w <= 0 || built.box.h <= 0) throw new Error("ชิ้นที่เลือกไม่มีขนาด (อาจเป็นข้อความหรือชิ้นที่ซ่อนอยู่)");
  const name = exportFileName(r.baseName, r.format, { scope: r.scope, page: r.page, pages: r.pages, dpi: r.dpi });
  if (r.format === "svg") {
    // ข้อความ → เส้น (ไฟล์ไปเปิดเครื่องที่ไม่มีฟอนต์บริษัทก็ยังตรง) · ฟอนต์ขาด = คงข้อความไว้ + บอก
    if (r.outlineText && HAS_TEXT.test(built.svg)) {
      const o = await outlineForPdf(r.svg, r.fontFor);
      if (o.ok) {
        const b2 = buildExportSvg(o.svg, { onlyVids: vids, marginMm: vids ? r.marginMm ?? 0 : 0, mmPerUnit: r.mmPerUnit, resolveHref });
        return { blob: new Blob([b2.svg], { type: "image/svg+xml" }), name, mime: "image/svg+xml", box: b2.box, outlined: o.converted };
      }
      return { blob: new Blob([built.svg], { type: "image/svg+xml" }), name, mime: "image/svg+xml", box: built.box, fellBack: { missing: o.missing } };
    }
    return { blob: new Blob([built.svg], { type: "image/svg+xml" }), name, mime: "image/svg+xml", box: built.box };
  }
  const dpi = r.dpi ?? 300;
  let px = exportPixelSize(built.box, r.mmPerUnit, dpi);
  if (r.pixelSize) {
    const { w, h } = r.pixelSize;
    const warn = sizeWarning(w, h);
    if (warn?.level === "block") throw new Error(warn.text);
    px = { w, h, dpi: effectiveDpi(w, built.box.w * r.mmPerUnit), scaled: false };
    // ขนาดตามที่พิมพ์ (ปลดล็อกสัดส่วน = ยืด/บีบจริง) — ตั้งขนาดตั้งต้นของ SVG ให้ตรงพิกเซล
    built.svg = built.svg.replace(/<svg([^>]*)>/, (_m, a: string) => `<svg${a.replace(/s(width|height|preserveAspectRatio)="[^"]*"/g, "")} width="${w}px" height="${h}px" preserveAspectRatio="none">`);
  }
  if (r.fileDpi && r.fileDpi > 0) px = { ...px, dpi: Math.round(r.fileDpi) };
  if (r.format === "png") {
    // ใส่ DPI ลงไฟล์ → Photoshop/โปรแกรมพิมพ์เปิดได้ขนาดจริง (ไม่ใช่ 72 ppi) · lib/vector-editor/image-dpi
    const blob = await blobWithDpi(await svgToPng(built.svg, px.w, px.h, r.background), px.dpi);
    return { blob, name: exportFileName(r.baseName, "png", { scope: r.scope, page: r.page, pages: r.pages, dpi: px.dpi }), mime: "image/png", px, box: built.box };
  }
  if (r.format === "jpg") {
    const blob = await blobWithDpi(await svgToPng(built.svg, px.w, px.h, "white", "image/jpeg", r.jpgQuality), px.dpi);
    return { blob, name: exportFileName(r.baseName, "jpg", { scope: r.scope, page: r.page, pages: r.pages, dpi: px.dpi }), mime: "image/jpeg", px, box: built.box };
  }
  const title = name.replace(/\.pdf$/, "");
  let bytes: Uint8Array;
  let raster = r.pdfMode === "raster", outlined = 0, fellBack: ExportResult["fellBack"];
  let vecSvg = r.svg;
  if (!raster) {
    const o = await outlineForPdf(r.svg, r.fontFor);
    if (o.ok) { vecSvg = o.svg; outlined = o.converted; } else { raster = true; fellBack = { missing: o.missing }; }
  }
  if (raster) bytes = await rasterPdf([{ png: await svgToPng(built.svg, px.w, px.h, "white"), box: built.box, mmPerUnit: r.mmPerUnit }], title);
  else {
    const { ops } = collectDrawOps(vecSvg, { onlyVids: vids });
    bytes = await buildVectorPdf(await loadPdfLib(), ops, built.box, r.mmPerUnit, r.images, title);
  }
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name, mime: "application/pdf", px: raster ? px : undefined, box: built.box, outlined, fellBack };
}

export type AllPagesRequest = {
  pages: { svg: string; mmPerUnit: number }[]; images: VImage[];
  pdfMode: PdfMode; dpi?: number; baseName: string;
  onProgress?: (done: number, total: number) => void;
  fontFor?: FontResolver;
  outlineStrokes?: boolean;
};
/** ทุกหน้า → PDF ไฟล์เดียว (ข้ามชิ้นที่ซ่อน · ขนาดหน้า = ขนาดจริงของแต่ละหน้า) */
export async function makeAllPagesPdf(r0: AllPagesRequest): Promise<ExportResult & { pages: number }> {
  if (!r0.pages.length) throw new Error("ไฟล์นี้ไม่มีหน้าให้ส่งออก");
  const r = r0.outlineStrokes ? { ...r0, pages: await Promise.all(r0.pages.map(async (pg) => ({ ...pg, svg: (await outlineStrokesInSvg(pg.svg)).svg }))) } : r0;
  const resolveHref = imageHrefResolver(r.images);
  const name = exportFileName(r.baseName, "pdf", { scope: "page" }).replace(/\.pdf$/, "-ทุกหน้า.pdf");
  const title = name.replace(/\.pdf$/, "");
  let bytes: Uint8Array;
  let first: Box | null = null;
  // เวกเตอร์: แปลงข้อความทุกหน้าเป็นเส้นก่อน · หน้าไหนแปลงไม่ครบ → ทั้งไฟล์เป็นแบบภาพ (หน้าตาเสมอกันทั้งไฟล์)
  let raster = r.pdfMode === "raster", outlined = 0, fellBack: ExportResult["fellBack"];
  let vecPages = r.pages;
  if (!raster) {
    const res: Awaited<ReturnType<typeof outlineForPdf>>[] = [];
    for (const pg of r.pages) res.push(await outlineForPdf(pg.svg, r.fontFor));
    if (res.every((x) => x.ok)) { vecPages = r.pages.map((pg, i) => ({ ...pg, svg: res[i].svg })); outlined = res.reduce((a, x) => a + x.converted, 0); }
    else { raster = true; fellBack = { missing: [...new Set(res.flatMap((x) => x.missing))] }; }
  }
  if (raster) {
    const pngs: { png: Blob; box: Box; mmPerUnit: number }[] = [];
    for (let i = 0; i < r.pages.length; i++) {
      const pg = r.pages[i];
      const built = buildExportSvg(pg.svg, { mmPerUnit: pg.mmPerUnit, resolveHref });
      const px = exportPixelSize(built.box, pg.mmPerUnit, r.dpi ?? 300);
      pngs.push({ png: await svgToPng(built.svg, px.w, px.h, "white"), box: built.box, mmPerUnit: pg.mmPerUnit });
      first ??= built.box;
      r.onProgress?.(i + 1, r.pages.length);
    }
    bytes = await rasterPdf(pngs, title);
  } else {
    const pages: PdfVectorPage[] = vecPages.map((pg) => { const c = collectDrawOps(pg.svg); return { ops: c.ops, box: c.page, mmPerUnit: pg.mmPerUnit }; });
    first = pages[0].box;
    bytes = await buildMultiPagePdf(await loadPdfLib(), pages, r.images, title);
    r.onProgress?.(r.pages.length, r.pages.length);
  }
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), name, mime: "application/pdf", box: first ?? { x: 0, y: 0, w: 0, h: 0 }, pages: r.pages.length, outlined, fellBack };
}

/* ───────── คัดลอก ───────── */

/** คัดลอกภาพ PNG (วางใน Photoshop / แชต / Canva ได้) · เรียกใน onClick ทันที (ส่ง Promise ได้) */
export async function copyPng(blob: Blob | Promise<Blob>): Promise<void> {
  if (!canCopyImage()) throw new Error("เบราว์เซอร์นี้ไม่รองรับการคัดลอกรูป — ใช้ดาวน์โหลดแทน");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": Promise.resolve(blob) })]);
}

/**
 * คัดลอกเวกเตอร์เป็นข้อความ SVG (Affinity · Illustrator · Inkscape · Figma วางแล้วได้เส้นแก้ต่อได้)
 *   เบราว์เซอร์ที่รองรับ image/svg+xml ในคลิปบอร์ด = ใส่ทั้งสองแบบ · ไม่รองรับ = ข้อความอย่างเดียว
 */
export async function copySvg(svg: string | Promise<string>): Promise<"svg+text" | "text"> {
  const nav = navigator.clipboard;
  if (!nav) throw new Error("เบราว์เซอร์นี้ไม่รองรับการคัดลอก — ใช้ดาวน์โหลด SVG แทน");
  const CI = typeof ClipboardItem !== "undefined" ? (ClipboardItem as unknown as { supports?: (t: string) => boolean }) : null;
  const text = Promise.resolve(svg);
  if (CI && typeof nav.write === "function") {
    const rich = CI.supports?.("image/svg+xml") === true;
    const item: Record<string, Promise<Blob>> = { "text/plain": text.then((s) => new Blob([s], { type: "text/plain" })) };
    if (rich) item["image/svg+xml"] = text.then((s) => new Blob([s], { type: "image/svg+xml" }));
    try { await nav.write([new ClipboardItem(item)]); return rich ? "svg+text" : "text"; } catch { /* ลองแบบข้อความ */ }
  }
  await nav.writeText(await text);
  return "text";
}

/** ลงประวัติการส่งออก (ดาวน์โหลด / คัดลอก) — พลาดไม่เป็นไร (ไม่ขวางผู้ใช้) */
export function logExport(fileId: string, d: { action: "download" | "copy" | "library"; format: ExportFormat | "svg-text"; scope: ExportScope; name: string; page?: number; size?: number }): void {
  void apiFetch(`/api/vector-files/${fileId}/export-log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).catch(() => undefined);
}

/** ทางลัด "คัดลอก PNG ชิ้นที่เลือก" (เมนูส่งออก · 3 คลิก) — เรียกใน onClick ทันที · PNG พื้นใส 300 dpi */
export async function quickCopyPng(r: Omit<ExportRequest, "format">, fileId?: string): Promise<ExportResult> {
  const job = makeExport({ dpi: 300, background: "transparent", ...r, format: "png" });
  await copyPng(job.then((x) => x.blob));
  const res = await job;
  if (fileId) logExport(fileId, { action: "copy", format: "png", scope: r.scope, name: res.name, page: r.page, size: res.blob.size });
  return res;
}
