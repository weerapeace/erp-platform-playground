"use client";

/**
 * 🏷 รวมไฟล์ใบปะหน้าหลายใบเป็น PDF เดียว + วางลงขนาดกระดาษที่เลือก (ย่อ/หมุนให้พอดี) — ทำในเบราว์เซอร์ ไฟล์ไม่ออกจากเครื่อง
 *   ไลบรารี pdf-lib ตัวเดียวกับตัวรวม PDF กลาง (public/vendor · loadPdfLib ใน lib/pdf-merge-engine) — ไม่ลง npm (กัน build หน่วยความจำหมด)
 *   กติกาวางใบ (fitPage/paperSlots) = lib/shipping-label (มีเทสต์)
 */
import { loadPdfLib } from "@/lib/pdf-merge-engine";
import { fitPage, labelNoteText, paperSlots, type LabelNote, type LabelPaper } from "@/lib/shipping-label";

type Embedded = { width: number; height: number };
type Page = { drawPage: (e: Embedded, o: { x: number; y: number; width: number; height: number; rotate?: unknown }) => void; drawImage: (e: Embedded, o: { x: number; y: number; width: number; height: number; rotate?: unknown }) => void };
type Doc = {
  getPageCount: () => number;
  copyPages: (src: Doc, idx: number[]) => Promise<Page[]>;
  addPage: (p?: Page | [number, number]) => Page;
  embedPdf: (src: Doc, idx?: number[]) => Promise<Embedded[]>;
  embedPng: (b: Uint8Array) => Promise<Embedded>;
  setTitle: (s: string) => void; setCreator: (s: string) => void; setProducer: (s: string) => void;
  save: () => Promise<Uint8Array>;
};
type Lib = { PDFDocument: { create: () => Promise<Doc>; load: (b: Uint8Array, o?: { ignoreEncryption?: boolean }) => Promise<Doc> }; degrees: (n: number) => unknown };

export const b64ToBytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** ตัดข้อความให้พอดีความกว้าง (ภาษาไทยไม่มีช่องว่าง → ตัดทีละตัวอักษรเมื่อคำยาวเกิน) */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const ch of Array.from(para)) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch.trimStart(); } else line += ch;
    }
    out.push(line);
  }
  return out;
}
/**
 * หน้าโน้ตต่อท้ายใบปะหน้า (ข้อ 5 · 2026-11-30) → รูป PNG ขนาด 4×6 นิ้ว (800×1200 px)
 * วาดด้วยฟอนต์ของเครื่อง (ภาษาไทยขึ้นแน่นอน ไม่ต้องฝังฟอนต์ใน PDF) · ไม่มีข้อมูลที่อยู่/เบอร์ลูกค้า
 */
export async function renderNotePng(note: LabelNote): Promise<Uint8Array> {
  const W = 800, H = 1200, P = 48;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#000"; ctx.textBaseline = "top";
  const font = (px: number, bold = false) => { ctx.font = `${bold ? "bold " : ""}${px}px "Sarabun","Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif`; };
  const t = labelNoteText(note);
  let y = P;
  font(30); ctx.fillText("ใบโน้ตแนบใบปะหน้า", P, y); y += 46;
  font(44, true); for (const l of wrap(ctx, t.title, W - P * 2)) { ctx.fillText(l, P, y); y += 56; }
  ctx.fillRect(P, y + 6, W - P * 2, 3); y += 30;
  font(38);
  for (const row of t.lines) for (const l of wrap(ctx, row, W - P * 2)) { if (y > H - 220) break; ctx.fillText(l, P, y); y += 50; }
  if (t.message && y < H - 160) {
    y += 20; ctx.fillRect(P, y, W - P * 2, 2); y += 22;
    font(32, true); ctx.fillText("ข้อความลูกค้า", P, y); y += 46;
    font(36); for (const l of wrap(ctx, t.message, W - P * 2)) { if (y > H - P - 44) { ctx.fillText("…", P, y); break; } ctx.fillText(l, P, y); y += 48; }
  }
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
  if (!blob) throw new Error("วาดหน้าโน้ตไม่สำเร็จ");
  return new Uint8Array(await blob.arrayBuffer());
}

/** ใบที่ได้ (เรียงตามที่เลือก) → ไฟล์ PDF เดียว · note = หน้าโน้ตต่อท้ายใบนั้น · minScale = ย่อมากสุดกี่เท่า (ต่ำกว่า SMALL_SCALE = เตือนลองสแกน) */
export async function buildLabelPdf(labels: { pdf: Uint8Array; note?: LabelNote | null }[], paper: LabelPaper, title = "ใบปะหน้า"): Promise<{ blob: Blob; pages: number; minScale: number }> {
  const lib = (await loadPdfLib()) as unknown as Lib;
  const out = await lib.PDFDocument.create();
  let minScale = 1;
  const slots = paper.code === "original" ? [] : paperSlots(paper);
  let sheet: Page | null = null;
  let slot = 0;
  for (const l of labels) {
    const src = await lib.PDFDocument.load(l.pdf, { ignoreEncryption: true });
    const idx = Array.from({ length: src.getPageCount() }, (_, i) => i);
    const noteImg = l.note ? await out.embedPng(await renderNotePng(l.note)) : null;
    if (paper.code === "original") {
      for (const p of await out.copyPages(src, idx)) out.addPage(p);
      if (noteImg) out.addPage([288, 432]).drawImage(noteImg, { x: 0, y: 0, width: 288, height: 432 });   // 4×6 นิ้ว
      continue;
    }
    const place = (emb: Embedded, isImage: boolean) => {
      if (!sheet || slot >= slots.length) { sheet = out.addPage([slots[0].w * (paper.perPage === 4 ? 2 : 1), slots[0].h * (paper.perPage === 4 ? 2 : 1)]); slot = 0; }
      const f = fitPage(emb.width, emb.height, slots[slot], paper.perPage === 4 ? 6 : 2);
      const o = { x: f.x, y: f.y, width: emb.width * f.scale, height: emb.height * f.scale, ...(f.rotate ? { rotate: lib.degrees(90) } : {}) };
      if (isImage) sheet.drawImage(emb, o); else { minScale = Math.min(minScale, f.scale); sheet.drawPage(emb, o); }
      slot++;
    };
    for (const emb of await out.embedPdf(src, idx)) place(emb, false);
    if (noteImg) place(noteImg, true);
  }
  out.setTitle(title); out.setCreator("ERP"); out.setProducer("ERP shipping label");
  const bytes = await out.save();
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), pages: out.getPageCount(), minScale };
}
