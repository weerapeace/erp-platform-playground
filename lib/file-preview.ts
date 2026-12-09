/**
 * 🖼 รูปพรีวิว JPEG ของไฟล์งาน (PDF / AI / EPS / PSD) — ของกลาง (SAMPLE Images รอบ 4 · 2026-12-09 · สเปกใบเสนอราคา "พรีวิวต้องเป็นรูปเสมอ")
 *   makeFilePreview(file) → { jpeg ≤2400px, via, width, height } · ทำในเครื่องผู้ใช้ ไม่อัปไฟล์ใหญ่ขึ้นเว็บ
 *   ลำดับ (สเปก): 1) ภาพที่ฝังในไฟล์ (PDF/AI = หน้าแรก · PSD = ภาพรวมที่ Photoshop เก็บไว้) → 2) แปลงไฟล์ (EPS/AI รุ่นเก่า = Ghostscript→PDF · PSD = รวมเลเยอร์เอง)
 *               → 3) ตัวแปลงสำรอง (MuPDF) → 4) ไม่ได้จริง ๆ = via "none" (หน้าจอขึ้นปุ่ม "แนบรูปพรีวิว" · components/file-preview)
 *   ตัวแปลงทุกตัวอยู่ public/vendor โหลดตอนใช้ครั้งแรก (pdf.js · MuPDF · Ghostscript ~16MB · ag-psd) — ไม่ผ่าน build
 *   ใช้ที่: หน้า SAMPLE Images (ลงไฟล์งาน) · ห้องใบเสนอราคา/ใบสั่งขาย (แนบไฟล์ลูกค้า)
 *   ไม่ทำ: อัปโหลด/บันทึก — คืน Blob ให้ผู้เรียกเก็บเอง · ฟังก์ชันบนสุด (previewKindOf/fitWithin) ใช้ฝั่งเซิร์ฟเวอร์/เทสต์ได้
 */

import { PREVIEW_JPEG_QUALITY, PREVIEW_MAX_PX, fitWithin, previewKindOf, type FilePreview, type PreviewVia } from "@/lib/file-preview-kind";
export { PREVIEW_EXTS, PREVIEW_JPEG_QUALITY, PREVIEW_MAX_PX, fitWithin, previewKindOf, type FilePreview, type PreviewKind, type PreviewVia } from "@/lib/file-preview-kind";

const extOfName = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();

/* ───────── ฝั่งเบราว์เซอร์ ───────── */

type PdfViewport = { width: number; height: number };
type PdfPage = { getViewport: (o: { scale: number }) => PdfViewport; render: (o: Record<string, unknown>) => { promise: Promise<void> }; cleanup: () => void };
type PdfDoc = { getPage: (n: number) => Promise<PdfPage>; destroy: () => Promise<void> };
type PdfJsLib = { getDocument: (o: { data: Uint8Array }) => { promise: Promise<PdfDoc> } };

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

/** canvas ใด ๆ → JPEG พื้นขาว ด้านยาว ≤ max */
async function toJpeg(src: CanvasImageSource, w: number, h: number, max: number): Promise<FilePreview> {
  const fit = fitWithin(w, h, max);
  if (!fit.width) throw new Error("ภาพว่าง");
  const c = canvasOf(fit.width, fit.height);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์วาดภาพไม่ได้");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);   // ไฟล์งานพื้นใส → พื้นขาว (JPEG ไม่มีความใส)
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const jpeg = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", PREVIEW_JPEG_QUALITY));
  if (!jpeg) throw new Error("แปลงเป็น JPEG ไม่ได้");
  return { jpeg, via: "embedded", width: c.width, height: c.height };
}

/** PDF หน้าแรก ด้วย pdf.js (คมตามขนาดที่ขอ) */
async function pdfFirstPage(bytes: Uint8Array, max: number): Promise<FilePreview> {
  const { loadPdfJs } = await import("@/lib/pdf-merge-engine");
  const lib = (await loadPdfJs()) as unknown as PdfJsLib;
  const doc = await lib.getDocument({ data: bytes.slice() }).promise;
  try {
    const page = await doc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(max / Math.max(vp1.width, vp1.height), 6);
    const vp = page.getViewport({ scale });
    const c = canvasOf(vp.width, vp.height);
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("เบราว์เซอร์วาดภาพไม่ได้");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, canvas: c, viewport: vp }).promise;
    page.cleanup();
    return await toJpeg(c, c.width, c.height, max);
  } finally { void doc.destroy(); }
}

/** ตัวแปลงสำรอง: MuPDF → SVG → วาดลง canvas */
async function pdfViaMuPdf(bytes: Uint8Array, max: number): Promise<FilePreview> {
  const { pdfPageToSvg } = await import("@/lib/pdf-to-svg");
  const { svg, width, height } = await pdfPageToSvg(bytes, 0);
  // SVG เป็นเวกเตอร์ = ขยายได้คม → วาดให้ด้านยาวเต็ม max (ไม่เกิน 6 เท่า)
  const s = Math.min(max / Math.max(width, height, 1), 6);
  const big = { width: Math.round(width * s), height: Math.round(height * s) };
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("วาด SVG ไม่ได้")); img.src = url; });
    return await toJpeg(img, big.width, big.height, max);
  } finally { URL.revokeObjectURL(url); }
}

type AgPsd = { width: number; height: number; canvas?: HTMLCanvasElement };
type AgModule = { readPsd: (buf: ArrayBuffer, opts?: Record<string, unknown>) => AgPsd };

/** PSD ภาพรวมที่ Photoshop ฝังไว้ (ต้องบันทึกแบบ Maximize Compatibility) — ไม่อ่านเลเยอร์ = เร็ว */
async function psdEmbedded(file: File, max: number): Promise<FilePreview> {
  const { loadAgPsd } = await import("@/components/psd-splitter/read");
  const ag = (await loadAgPsd()) as unknown as AgModule;
  const psd = ag.readPsd(await file.arrayBuffer(), { skipLayerImageData: true, skipThumbnail: true });
  if (!psd.canvas) throw new Error("ไฟล์ไม่มีภาพรวมฝังไว้");
  return toJpeg(psd.canvas, psd.canvas.width, psd.canvas.height, max);
}

/** PSD รวมเลเยอร์เอง (ไฟล์ที่ไม่ได้ฝังภาพรวม) */
async function psdRender(file: File, max: number): Promise<FilePreview> {
  const { openPsd } = await import("@/components/psd-splitter/read");
  const p = await openPsd(file);
  return toJpeg(p.composite, p.composite.width, p.composite.height, max);
}

const tryStep = async (via: PreviewVia, run: () => Promise<FilePreview>, errs: string[]): Promise<FilePreview | null> => {
  try { const r = await run(); return { ...r, via }; }
  catch (e) { errs.push(e instanceof Error ? e.message : String(e)); return null; }
};

/**
 * ทำรูปพรีวิว JPEG ของไฟล์งาน · ไม่ throw — ทำไม่ได้ = { jpeg: null, via: "none", error }
 * onStatus = ข้อความระหว่างรอ (เช่น ครั้งแรกโหลดตัวแปลง EPS ~16MB)
 */
export async function makeFilePreview(file: File, opts: { max?: number; onStatus?: (msg: string) => void } = {}): Promise<FilePreview> {
  const max = opts.max ?? PREVIEW_MAX_PX;
  const kind = previewKindOf(file.name, file.type);
  const none = (error: string): FilePreview => ({ jpeg: null, via: "none", width: 0, height: 0, error });
  if (!kind) return none("ไม่ใช่ไฟล์งาน PDF/AI/EPS/PSD");
  const errs: string[] = [];
  if (kind === "psd") {
    return (await tryStep("embedded", () => psdEmbedded(file, max), errs))
      ?? (await tryStep("render", () => psdRender(file, max), errs))
      ?? none(errs.join(" · "));
  }
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return none("อ่านไฟล์ไม่ได้ (ไฟล์อาจยังโหลดจาก Drive ไม่เสร็จ)"); }
  const { isPostScript } = await import("@/lib/vector-split");
  if (kind === "pdf" && !isPostScript(bytes, file.name)) {
    return (await tryStep("embedded", () => pdfFirstPage(bytes, max), errs))
      ?? (await tryStep("render2", () => pdfViaMuPdf(bytes, max), errs))
      ?? none(errs.join(" · "));
  }
  // EPS / .ai รุ่นเก่า (PostScript) → Ghostscript แปลงเป็น PDF ก่อน
  opts.onStatus?.("กำลังแปลงไฟล์ (ครั้งแรกต้องโหลดตัวแปลง ~16MB)…");
  let pdf: Uint8Array | null = null;
  try { const { epsToPdf } = await import("@/lib/eps-convert"); pdf = await epsToPdf(bytes); }
  catch (e) { errs.push(e instanceof Error ? e.message : String(e)); }
  if (!pdf) return none(errs.join(" · "));
  const doc = pdf;
  return (await tryStep("render", () => pdfFirstPage(doc, max), errs))
    ?? (await tryStep("render2", () => pdfViaMuPdf(doc, max), errs))
    ?? none(errs.join(" · "));
}

/** รูปแทนชั่วคราว (ทำพรีวิวไม่ได้): พื้นเทา + ป้ายชนิดไฟล์ + ชื่อไฟล์ — ให้การ์ด/ตัวดูรูปทุกที่ยังโชว์ได้ */
export async function makePlaceholderJpeg(name: string): Promise<Blob> {
  const c = canvasOf(800, 800);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์วาดภาพไม่ได้");
  ctx.fillStyle = "#f1f5f9"; ctx.fillRect(0, 0, 800, 800);
  ctx.fillStyle = "#475569"; ctx.textAlign = "center";
  ctx.font = "bold 150px system-ui, sans-serif";
  ctx.fillText((extOfName(name) || "FILE").toUpperCase(), 400, 400);
  ctx.font = "34px system-ui, sans-serif";
  const label = name.length > 36 ? `${name.slice(0, 33)}…` : name;
  ctx.fillText(label, 400, 480);
  ctx.fillStyle = "#94a3b8"; ctx.font = "28px system-ui, sans-serif";
  ctx.fillText("ยังไม่มีรูปพรีวิว", 400, 540);
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
  if (!b) throw new Error("ทำรูปแทนไม่ได้");
  return b;
}
