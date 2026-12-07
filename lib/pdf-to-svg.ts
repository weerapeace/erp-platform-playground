/**
 * แปลงหน้า PDF (.ai PDF Compatible / .pdf / .eps ที่แปลงแล้ว) → SVG เส้นเวกเตอร์จริง ในเบราว์เซอร์ (ฝั่งหน้าเว็บ / Web Worker เท่านั้น)
 *   ใช้ MuPDF.js (public/vendor/mupdf-1.27.0 · AGPL ไม่ได้แก้ — ดู README.txt) · ตัวอักษรแปลงเป็นเส้น (text=path) เปลี่ยนสีได้เหมือนรูปทรง
 *   โหลดเฉพาะตอนใช้ (~10MB ครั้งแรก แล้วเบราว์เซอร์จำ) · ไม่ผ่าน webpack (ไลบรารีหนักอยู่ public/vendor)
 *   Vector Editor เซสชัน 1 (2026-12-07): เปิดเอกสารครั้งเดียวแล้ววนหน้า (pdfToSvgPages) + อ่าน "รายละเอียด" ด้วย mupdf.Device
 *     → ชื่อสี spot ต่อการวาด (เช่น CutContour — หายไปตอนเป็น SVG ถ้าไม่อ่านตรงนี้) · ชื่อฟอนต์ · ชื่อเลเยอร์
 * ใช้โดย: components/vector-splitter (เก็บ SVG คู่ PNG) · components/fabric-lay/import-modal (ชิ้นแพทเทิร์นจาก .ai/.pdf)
 *         · lib/vector-editor/import.ts (เปิดไฟล์ใน Vector Editor) · ⚠️ ห้าม import จาก API route
 */
const MUPDF_URL = "/vendor/mupdf-1.27.0/mupdf.js";

type MuBuffer = { asString: () => string; destroy?: () => void };
type MuDevice = { close?: () => void; destroy?: () => void };
type MuColorSpace = { getName: () => string };
type MuFont = { getName: () => string };
type MuText = { walk: (w: { beginSpan?: (font: MuFont) => void }) => void };
type MuPage = { getBounds: () => [number, number, number, number]; run: (dev: unknown, m: unknown) => void; destroy?: () => void };
type MuPdfDoc = { countLayers?: () => number; getLayerName?: (i: number) => string };
type MuDoc = { loadPage: (i: number) => MuPage; countPages?: () => number; asPDF?: () => MuPdfDoc | null; destroy?: () => void };
type DeviceCallbacks = {
  fillPath?: (path: unknown, evenOdd: boolean, ctm: unknown, cs: MuColorSpace) => void;
  strokePath?: (path: unknown, stroke: unknown, ctm: unknown, cs: MuColorSpace) => void;
  fillText?: (text: MuText, ctm: unknown, cs: MuColorSpace) => void;
  strokeText?: (text: MuText, stroke: unknown, ctm: unknown, cs: MuColorSpace) => void;
  beginLayer?: (name: string) => void;
};
type MuPdf = {
  Document: { openDocument: (b: Uint8Array, magic: string) => MuDoc };
  Buffer: new () => MuBuffer;
  DocumentWriter: new (b: MuBuffer, fmt: string, opts: string) => { beginPage: (r: [number, number, number, number]) => MuDevice; endPage: () => void; close: () => void; destroy?: () => void };
  Device?: new (cb: DeviceCallbacks) => MuDevice;
  Matrix: { identity: unknown };
};

let loader: Promise<MuPdf> | null = null;
function loadMuPdf(): Promise<MuPdf> {
  // เทสต์ใน Node ตั้ง globalThis.__MUPDF_URL__ = file:///.../mupdf.js ได้
  const url = (globalThis as { __MUPDF_URL__?: string }).__MUPDF_URL__ ?? MUPDF_URL;
  loader ??= (import(/* webpackIgnore: true */ url) as Promise<MuPdf>).catch((e) => {
    loader = null;   // ล้มแล้วลองใหม่ได้
    throw new Error("โหลดตัวแปลงเวกเตอร์ไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่" + (e instanceof Error ? ` (${e.message})` : ""));
  });
  return loader;
}

/**
 * ชื่อสี spot จากชื่อ colorspace ของ MuPDF
 *   "Separation(DeviceCMYK,CutContour)" → "CutContour" · "Separation(ICCBased(RGB,sRGB),All)" → null (สีลงทะเบียน All/None ไม่นับ)
 *   "DeviceN(DeviceCMYK,Cut)" ชื่อเดียว → "Cut" · สีธรรมดา → null
 */
export function spotNameOf(csName: string | null | undefined): string | null {
  const s = (csName ?? "").trim();
  const m = /^(Separation|DeviceN)\((.*)\)$/.exec(s);
  if (!m) return null;
  // ตัวสุดท้ายหลังจุลภาคที่ไม่อยู่ในวงเล็บ = ชื่อสี
  let depth = 0, cut = -1;
  for (let i = 0; i < m[2].length; i++) { const c = m[2][i]; if (c === "(") depth++; else if (c === ")") depth--; else if (c === "," && depth === 0) cut = i; }
  const name = (cut >= 0 ? m[2].slice(cut + 1) : m[2]).trim();
  if (!name || /^(all|none)$/i.test(name)) return null;
  return name;
}

/** ชื่อฟอนต์ใน PDF: "ABCDEF+DBHelvethaicaX-Bd" → "DBHelvethaicaX-Bd" (ตัดรหัสฟอนต์ย่อย) */
export const cleanPdfFontName = (n: string) => (n || "").replace(/^[A-Z]{6}\+/, "").trim();

export type PdfSvgPage = {
  svg: string; width: number; height: number;
  /** ชื่อ spot ต่อการวาด 1 ครั้ง (fill/stroke) ตามลำดับเดียวกับ <path> ใน SVG · null = สีธรรมดา */
  spotOps: (string | null)[];
  fonts: { name: string; count: number }[];
  /** เลเยอร์ที่หน้านี้วาดถึง */
  layers: string[];
};

function renderSvg(mu: MuPdf, page: MuPage): { svg: string; width: number; height: number } {
  const b = page.getBounds();
  const buf = new mu.Buffer();
  const w = new mu.DocumentWriter(buf, "svg", "text=path");
  const dev = w.beginPage(b);
  page.run(dev, mu.Matrix.identity);
  w.endPage(); w.close();
  const svg = buf.asString();
  w.destroy?.(); buf.destroy?.();
  return { svg, width: b[2] - b[0], height: b[3] - b[1] };
}

function inspectPage(mu: MuPdf, page: MuPage): Pick<PdfSvgPage, "spotOps" | "fonts" | "layers"> {
  const spotOps: (string | null)[] = [];
  const fonts = new Map<string, number>();
  const layers: string[] = [];
  if (!mu.Device) return { spotOps, fonts: [], layers };
  const cs = (c: MuColorSpace) => { try { return spotNameOf(c?.getName?.()); } catch { return null; } };
  const textFonts = (t: MuText) => {
    try { t.walk({ beginSpan: (f) => { const n = cleanPdfFontName(f?.getName?.() ?? ""); if (n) fonts.set(n, (fonts.get(n) ?? 0) + 1); } }); } catch { /* ไม่รู้ชื่อฟอนต์ = ข้าม */ }
  };
  const dev = new mu.Device({
    fillPath: (_p, _eo, _m, c) => { spotOps.push(cs(c)); },
    strokePath: (_p, _s, _m, c) => { spotOps.push(cs(c)); },
    fillText: (t) => textFonts(t),
    strokeText: (t) => textFonts(t),
    beginLayer: (n) => { if (n && !layers.includes(n)) layers.push(n); },
  });
  try { page.run(dev, mu.Matrix.identity); dev.close?.(); } finally { dev.destroy?.(); }
  return { spotOps, fonts: [...fonts].map(([name, count]) => ({ name, count })), layers };
}

/**
 * เปิดเอกสารครั้งเดียว → SVG ทุกหน้า (สูงสุด max หน้า) + รายละเอียด (spot / ฟอนต์ / เลเยอร์) ถ้า inspect
 *   onPage(เสร็จแล้วกี่หน้า, ทั้งหมด) — ใช้ทำแถบคืบหน้า
 */
export async function pdfToSvgPages(bytes: Uint8Array, opts: { max?: number; inspect?: boolean; onPage?: (done: number, total: number) => void } = {}): Promise<{ pages: PdfSvgPage[]; pageCount: number; layers: string[] }> {
  const mu = await loadMuPdf();
  let doc: MuDoc;
  try { doc = mu.Document.openDocument(bytes, "application/pdf"); }
  catch { throw new Error("เปิดไฟล์ไม่ได้ — ไฟล์อาจเสีย หรือไม่ใช่ PDF/AI แบบ PDF compatible"); }
  try {
    const pageCount = Math.max(1, doc.countPages?.() ?? 1);
    const n = Math.min(pageCount, opts.max ?? 10);
    const docLayers: string[] = [];
    try { const pdf = doc.asPDF?.(); const c = pdf?.countLayers?.() ?? 0; for (let i = 0; i < c; i++) { const nm = pdf?.getLayerName?.(i); if (nm) docLayers.push(nm); } } catch { /* ไม่มีเลเยอร์ */ }
    const pages: PdfSvgPage[] = [];
    for (let i = 0; i < n; i++) {
      const page = doc.loadPage(i);
      try {
        const r = renderSvg(mu, page);
        const info = opts.inspect ? inspectPage(mu, page) : { spotOps: [], fonts: [], layers: [] };
        pages.push({ ...r, ...info });
      } finally { page.destroy?.(); }
      opts.onPage?.(i + 1, n);
    }
    return { pages, pageCount, layers: docLayers };
  } finally { doc.destroy?.(); }
}

/** หน้า pageIndex (เริ่ม 0) → ข้อความ SVG (viewBox = 0 0 กว้าง สูง หน่วย point ตรงกับ pdf.js scale 1) */
export async function pdfPageToSvg(bytes: Uint8Array, pageIndex = 0): Promise<{ svg: string; width: number; height: number }> {
  const mu = await loadMuPdf();
  const doc = mu.Document.openDocument(bytes, "application/pdf");
  try {
    const page = doc.loadPage(pageIndex);
    try { return renderSvg(mu, page); } finally { page.destroy?.(); }
  } finally { doc.destroy?.(); }
}

/** ทุกหน้า (สูงสุด max หน้า) → SVG ทีละหน้า · ใช้โดย วางแบบบนผ้าลาย (โยนไฟล์ .ai/.pdf แพทเทิร์น → อ่านชิ้นทุกหน้า) */
export async function pdfPagesToSvg(bytes: Uint8Array, max = 10): Promise<{ svg: string; width: number; height: number }[]> {
  const { pages } = await pdfToSvgPages(bytes, { max });
  return pages.map(({ svg, width, height }) => ({ svg, width, height }));
}
