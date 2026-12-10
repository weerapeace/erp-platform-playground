"use client";
/**
 * Vector Editor — บันทึกงานหลายหน้า (PDF/AI) เป็น PDF ไฟล์เดียว (E3 · 2026-12-10)
 *   หน้าที่ไม่ได้แก้ = ก๊อปหน้าจาก PDF ต้นฉบับตรง ๆ · หน้าที่แก้ = วาดใหม่เป็นเวกเตอร์ด้วยตัวส่งออก PDF กลาง (export-run buildMultiPagePdf)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import type { VImage } from "./import-svg";
import { collectDrawOps } from "./export";
import { buildMultiPagePdf, type PdfVectorPage } from "./export-run";
import { loadPdfLib } from "@/lib/pdf-merge-engine";

// ───────── ไฟล์หลายหน้า → PDF ไฟล์เดียว (E3) ─────────
type PdfPageX = { getSize?: () => { width: number; height: number } };
type PdfDocLike = {
  getPageCount(): number;
  copyPages(src: PdfDocLike, idx: number[]): Promise<PdfPageX[]>;
  addPage(p: PdfPageX): void;
  setTitle(t: string): void; setCreator(t: string): void;
  save(): Promise<Uint8Array>;
};
type PdfLibLike = { PDFDocument: { create(): Promise<PdfDocLike>; load(b: Uint8Array, o?: { ignoreEncryption?: boolean }): Promise<PdfDocLike> } };

/**
 * บันทึกงานหลายหน้าเป็น PDF ไฟล์เดียว · หน้าที่ไม่ได้แก้ = ก๊อปหน้าจาก PDF ต้นฉบับตรง ๆ (ไม่ผ่านการแปลง คมเท่าเดิม)
 * ต้นฉบับไม่ใช่ PDF / จำนวนหน้าไม่ตรง → วาดทุกหน้าใหม่จาก SVG (เวกเตอร์)
 */
export async function pagesToPdf(o: {
  pageSvgs: string[]; mmPerUnit: number[]; editedIdx: number; origPdf: Uint8Array | null; images: VImage[]; title: string;
}): Promise<Uint8Array> {
  const L = (await loadPdfLib()) as unknown as PdfLibLike;
  const vec = (i: number): PdfVectorPage => { const { ops, page } = collectDrawOps(o.pageSvgs[i]); return { ops, box: page, mmPerUnit: o.mmPerUnit[i] ?? o.mmPerUnit[0] }; };
  if (o.origPdf) {
    try {
      const src = await L.PDFDocument.load(o.origPdf, { ignoreEncryption: true });
      if (src.getPageCount() === o.pageSvgs.length) {
        const ed = await L.PDFDocument.load(await buildMultiPagePdf(L, [vec(o.editedIdx)], o.images, o.title));
        const out = await L.PDFDocument.create();
        out.setTitle(o.title); out.setCreator("ERP Vector Editor");
        for (let i = 0; i < o.pageSvgs.length; i++) {
          const [p] = i === o.editedIdx ? await out.copyPages(ed, [0]) : await out.copyPages(src, [i]);
          out.addPage(p);
        }
        return out.save();
      }
    } catch { /* ต้นฉบับอ่านไม่ได้ (เข้ารหัส/เสีย) → วาดใหม่ทุกหน้า */ }
  }
  return buildMultiPagePdf(L, o.pageSvgs.map((_, i) => vec(i)), o.images, o.title);
}
