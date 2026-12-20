"use client";
/**
 * 📦 Box Studio รอบ 4 — PDF ฝั่งหน้าเว็บ (jsPDF จาก public/vendor ผ่าน loadJsPdf ของกลาง · ชุดเดียวกับ lib/box-studio-pdf)
 *   buildSheetPdf      : ผังแผ่น 1:1 หน้าละแบบผัง (ขนาดหน้า = ขนาดแผ่นจริง) · เส้น CUT แดง / CREASE น้ำเงิน · กรอบแผ่นเทา · ไม่มีข้อความ (ไฟล์มีดล้วน)
 *   buildShopSummaryPdf: ใบสรุปส่งร้านทำบล็อก A4 1 หน้า — ขนาด · วัสดุ · จำนวน · ความยาวเส้นตัด/พับ · จัดแผ่น · รายการชิ้น · ภาพ 3D + ผังแผ่นย่อส่วน
 *                        ไม่มีราคา (ส่งคนนอก) · ข้อความไทยวาดเป็นภาพ (thaiGuideImage · jsPDF จัดสระไทยไม่ได้)
 *   ใช้ที่: app/misc/box-studio/nesting-panel.tsx
 */
import { loadJsPdf } from "@/lib/block-print-pdf";
import { partRows, round, type BoxDoc, type Generated, type Pt } from "@/lib/box-studio";
import { thaiGuideImage } from "@/lib/box-studio-pdf";
import { DEFAULT_LAYERS, type LayerProfile } from "@/lib/box-studio-export";
import { setLines, type BoxNestOpts, type BoxNestSummary, type SheetPattern } from "@/lib/box-nesting";

type JsPdf = any;   // eslint-disable-line @typescript-eslint/no-explicit-any
type Win = Window & { jspdf?: { jsPDF: new (o: Record<string, unknown>) => JsPdf } };
const hex = (h: string): [number, number, number] => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

async function newDoc(o: Record<string, unknown>): Promise<JsPdf> {
  await loadJsPdf();
  const { jsPDF } = (window as Win).jspdf!;
  return new jsPDF({ unit: "mm", compress: true, ...o });
}

function drawPattern(doc: JsPdf, p: SheetPattern, sheetW: number, sheetH: number, ox: number, oy: number, k: number, L: LayerProfile, lineW: number) {
  const tr = ([x, y]: Pt): Pt => [ox + x * k, oy + y * k];
  doc.setLineDashPattern([], 0);
  doc.setLineWidth(lineW); doc.setDrawColor(160, 160, 160);
  doc.rect(ox, oy, sheetW * k, sheetH * k);
  doc.setDrawColor(...hex(L.cutColor));
  for (const pc of p.pieces) for (const ring of [pc.outline, ...pc.holes]) {
    ring.forEach((pt, i) => { const [x, y] = tr(pt); if (i) doc.lineTo(x, y); else doc.moveTo(x, y); });
    doc.close(); doc.stroke();
  }
  doc.setDrawColor(...hex(L.creaseColor));
  for (const pc of p.pieces) for (const [a, b] of pc.creases) { const A = tr(a), B = tr(b); doc.moveTo(A[0], A[1]); doc.lineTo(B[0], B[1]); doc.stroke(); }
}

export async function buildSheetPdf(s: BoxNestSummary, o: BoxNestOpts, opts: { title: string; layers?: LayerProfile }): Promise<Blob> {
  const L = opts.layers ?? DEFAULT_LAYERS;
  const orient = o.sheetW > o.sheetH ? "landscape" : "portrait";
  let doc: JsPdf | null = null;
  for (const p of s.patterns) {
    if (!doc) doc = await newDoc({ format: [o.sheetW, o.sheetH], orientation: orient });
    else doc.addPage([o.sheetW, o.sheetH], orient);
    drawPattern(doc, p, o.sheetW, o.sheetH, 0, 0, 1, L, L.strokeWidth);
  }
  if (!doc) doc = await newDoc({ format: [o.sheetW, o.sheetH], orientation: orient });
  doc.setProperties({ title: opts.title, creator: "ERP Box Studio" });
  return doc.output("blob");
}

const mFmt = (mm: number) => `${round(mm / 1000, 2).toLocaleString("en-US", { maximumFractionDigits: 2 })} ม.`;

export async function buildShopSummaryPdf(box: BoxDoc, g: Generated, s: BoxNestSummary, o: BoxNestOpts, meta: {
  name: string; version: number; styleLabel: string; snapshot?: string | null; sheetsTotal?: number; spoilPct?: number; blockMode: "sheet" | "set";
}): Promise<Blob> {
  const doc = await newDoc({ format: "a4", orientation: "portrait" });
  doc.setProperties({ title: `${meta.name} v${meta.version} — ใบสรุปส่งร้านทำบล็อก`, creator: "ERP Box Studio" });
  const PW = 210, PH = 297, MX = 12, TOP = 12;
  const W = PW - 2 * MX;
  const set = setLines(g);
  const main = s.patterns[0];
  const rows = partRows(g, o.sets);
  const blockCut = meta.blockMode === "sheet" && main ? main.cut : set.cut;
  const blockCrease = meta.blockMode === "sheet" && main ? main.crease : set.crease;
  const lines = [
    { text: `ใบสรุปส่งร้านทำบล็อก — ${meta.name}  (เวอร์ชัน ${meta.version})`, size: 5.6, bold: true, gap: 1.6 },
    { text: `แบบกล่อง: ${meta.styleLabel} · วัสดุ: ${box.material} หนา ${box.parameters.t} มม.`, size: 3.6, gap: 0.6 },
    { text: `ขนาดหลังพับโดยประมาณ (ซองนอก): ${g.envelope[0]} × ${g.envelope[1]} × ${g.envelope[2]} มม. · ขนาดแบบคลี่ตัวกล่อง: ${round(g.body.w, 1)} × ${round(g.body.h, 1)} มม.`, size: 3.6, gap: 0.6 },
    { text: `จำนวนผลิต: ${o.sets.toLocaleString("en-US")} ชุด · ${g.piecesPerSet} ชิ้นต่อชุด`, size: 3.6, bold: true, gap: 2 },
    { text: "ความยาวเส้น", size: 4.2, bold: true },
    { text: `ต่อ 1 ชุด: เส้นตัด ${mFmt(set.cut)} · เส้นพับ ${mFmt(set.crease)}`, gap: 0.4 },
    ...(main ? [{ text: `บล็อกทั้งแผ่นตามผัง (${main.setsFull || "-"} ชุด/แผ่น): เส้นตัด ${mFmt(main.cut)} · เส้นพับ ${mFmt(main.crease)}`, gap: 0.4 }] : []),
    { text: `ทำบล็อกแบบ: ${meta.blockMode === "sheet" ? "ทั้งแผ่นตามผัง" : "1 ชุด"} → เส้นตัด ${mFmt(blockCut)} · เส้นพับ ${mFmt(blockCrease)}`, bold: true, gap: 2 },
    { text: "จัดลงแผ่น", size: 4.2, bold: true },
    { text: `แผ่น ${o.sheetW} × ${o.sheetH} มม. · ขอบกันชน ${o.margin} มม. · เว้นระหว่างชิ้น ${o.gap} มม. · ${o.rot === "grain" ? "ตามลอน (หมุน 0°/180°)" : "หมุนได้ทุกทาง"} · ${s.mode === "die" ? "ผังเดียวทุกแผ่น" : `ผสม ${s.patterns.length} แบบผัง`}`, gap: 0.4 },
    { text: `ได้${s.mode === "die" ? "" : "เฉลี่ย"} ${s.setsPerSheet} ชุด/แผ่น · ใช้กระดาษคุ้ม ${s.efficiency}% · ต้องใช้ ${s.sheets.toLocaleString("en-US")} แผ่น${meta.sheetsTotal && meta.sheetsTotal > s.sheets ? ` (รวมเผื่อเสีย ${meta.spoilPct ?? 0}% = ${meta.sheetsTotal.toLocaleString("en-US")} แผ่น)` : ""}`, bold: true, gap: 2 },
    { text: "รายการชิ้น", size: 4.2, bold: true },
    ...rows.map((r) => ({ text: `• ${r.th}  ${round(r.w, 1)} × ${round(r.h, 1)} มม. × ${r.perSet} ชิ้น/ชุด = ${r.total.toLocaleString("en-US")} ชิ้น${r.note ? `  (${r.note})` : ""}`, gap: 0.2 })),
    { text: "ไฟล์มีดแนบแยก: DXF / PDF 1:1 (เส้นแดง = ตัด · เส้นน้ำเงิน = พับ) · ขนาดวัดที่แนวกึ่งกลางรอยพับ · ภาพ 3D เป็นภาพจำลอง", size: 3, color: "#64748b", gap: 1.5 },
  ];
  const img = await thaiGuideImage(lines, W, meta.snapshot);
  const maxImgH = 170;
  const ih = Math.min(img.hMm, maxImgH);
  doc.addImage(img.url, "JPEG", MX, TOP, W * (ih / img.hMm), ih);
  // ผังแผ่นย่อส่วน (เวกเตอร์)
  if (main) {
    const y0 = TOP + ih + 4, availH = PH - y0 - 14;
    const k = Math.min(W / o.sheetW, availH / o.sheetH);
    if (k > 0) {
      const w = o.sheetW * k, ox = MX + (W - w) / 2;
      drawPattern(doc, main, o.sheetW, o.sheetH, ox, y0, k, DEFAULT_LAYERS, 0.2);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
      doc.text(`Sheet layout ${o.sheetW} x ${o.sheetH} mm · scale 1:${round(1 / k, 1)}${s.patterns.length > 1 ? ` · pattern 1 of ${s.patterns.length}` : ""}`, PW / 2, y0 + o.sheetH * k + 5, { align: "center" });
    }
  }
  return doc.output("blob");
}
