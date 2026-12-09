/**
 * Vector Editor เซสชัน 9 — PDF ขนาดจริง 1:1 แยกสีตามประเภทงาน (ฝั่งหน้าเว็บเท่านั้น · jsPDF จาก public/vendor)
 *   หน้า = ขนาดงาน + ขอบ (มม.) · เส้นสีตรงตามโปรไฟล์ (RGB บริสุทธิ์ เช่น แดง 255,0,0 = ตัด) · เส้นบางมาก 0.01 มม. (hairline ที่เลเซอร์อ่านเป็นเส้นตัด)
 *   ตั้งค่าไฟล์ "พิมพ์ไม่ย่อขยาย" (PrintScaling = None) กันโปรแกรมเปิดไฟล์ย่อ/ขยายอัตโนมัติ
 *   ข้อจำกัด: jsPDF ทำสี spot แบบแยกเพลต (Separation) ไม่ได้ — ใช้สี RGB ตรงค่าแทน (เครื่องเลเซอร์ส่วนใหญ่แยกงานด้วยค่าสี RGB)
 * ตรรกะหน้า/ลำดับ: cutPdfPage ใน ./cut-export (เทสต์ได้)
 */
import { loadJsPdf } from "@/lib/block-print-pdf";
import { cutPdfPage, type CutItem, type CutProfile } from "./cut-export";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Win = Window & { jspdf?: { jsPDF: new (o: Record<string, unknown>) => any } };
const rgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export async function buildCutPdf(items: CutItem[], o: { profile?: CutProfile; margin?: number; stamp?: string; lineWidthMm?: number } = {}): Promise<Blob> {
  const page = cutPdfPage(items, o);
  if (!page.layers.length) throw new Error("ไม่มีชิ้นงานที่ส่งออกได้ — เลือกเส้นก่อน หรือเปิดเลเยอร์ในโปรไฟล์");
  if (page.w > 5000 || page.h > 5000) throw new Error("งานใหญ่เกิน 5 เมตร — แยกไฟล์ก่อนส่งออก");
  await loadJsPdf();
  const J = (window as Win).jspdf;
  if (!J) throw new Error("โหลดตัวทำ PDF ไม่สำเร็จ ลองใหม่อีกครั้ง");
  const doc = new J.jsPDF({ unit: "mm", format: [page.w, page.h], orientation: page.w > page.h ? "landscape" : "portrait", compress: true });
  if (typeof doc.viewerPreferences === "function") doc.viewerPreferences({ PrintScaling: "None" }, true);
  doc.setLineWidth(o.lineWidthMm ?? 0.01);
  doc.setLineJoin?.("round"); doc.setLineCap?.("round");
  for (const L of page.layers) {
    const [r, g, b] = rgb(L.color);
    doc.setDrawColor(r, g, b); doc.setTextColor(r, g, b);
    for (const it of L.items) {
      if ("pts" in it) {
        const [p0, ...rest] = it.pts;
        doc.moveTo(p0[0], p0[1]);
        for (const p of rest) doc.lineTo(p[0], p[1]);
        if (it.closed) doc.close();
        doc.stroke();
      } else if ("circle" in it) doc.circle(it.circle.c[0], it.circle.c[1], it.circle.r, "S");
      else { doc.setFontSize(Math.max(4, it.text.h * 2.835)); doc.text(it.text.s.replace(/[^\x20-\x7E]/g, "") || "-", it.text.at[0], it.text.at[1]); }
    }
  }
  if (page.stamp) { doc.setTextColor(128, 128, 128); doc.setFontSize(8); doc.text(page.stamp, page.margin, page.h - 3); }
  return doc.output("blob") as Blob;
}
