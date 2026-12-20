"use client";
/**
 * 📦 Box Studio — เขียน PDF (ฝั่งหน้าเว็บเท่านั้น · jsPDF จาก public/vendor ผ่าน loadJsPdf ของกลาง)
 *   buildPdf11 : PDF เวกเตอร์ 1:1 แยกหน้าละชิ้น · ขอบกันเส้นตก 10 มม. · หน่วย มม. (jsPDF แปลงเป็น 72/25.4 pt ต่อ มม. ให้เอง)
 *                เส้น CUT แดง / CREASE น้ำเงิน ต่อเนื่อง · ไม่มีข้อความ/มิติ/กาว (ไฟล์มีดล้วน)
 *   buildPdfA4 : คู่มือพิมพ์ทดสอบ — หน้า 1 คู่มือภาษาไทย (ภาพจากเบราว์เซอร์: jsPDF จัดสระ/วรรณยุกต์ไทยไม่ได้ จึงวาดเป็นภาพคมชัด)
 *                แล้วแบบจริงแบ่งหน้า A4: เลขแถว/คอลัมน์ · กรอบตัดต่อ · เส้นตรวจ 50 มม. ทุกหน้า · ปีกกาวสีเขียว · พับเป็นเส้นประ (แบบอ่าน)
 *   ทั้งสองใช้ชิ้นจาก generateParts ตัวเดียวกับหน้าจอ · คำสั่งพิมพ์: ขนาดจริง 100% (ไม่ย่อให้พอดีหน้า)
 */
import { loadJsPdf } from "@/lib/block-print-pdf";
import { polyBounds, round, STATUS_LABEL, type BoxDoc, type Generated, type Part, type ProjectStatus } from "@/lib/box-studio";
import { a4Tiles, A4, A4_CONTENT, DEFAULT_LAYERS, type LayerProfile } from "@/lib/box-studio-export";

type JsPdf = any;
type Win = Window & { jspdf?: { jsPDF: new (o: Record<string, unknown>) => JsPdf } };
const hex = (h: string): [number, number, number] => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

function tracePoly(doc: JsPdf, pts: [number, number][], ox: number, oy: number, close = true) {
  pts.forEach(([x, y], i) => (i ? doc.lineTo(x + ox, y + oy) : doc.moveTo(x + ox, y + oy)));
  if (close) doc.close();
}
function drawPart(doc: JsPdf, part: Part, ox: number, oy: number, L: LayerProfile, readable: boolean) {
  const b = polyBounds(part.outline);
  const x = ox - b.minX, y = oy - b.minY;
  if (readable && part.glue.length) {
    doc.setFillColor(216, 239, 201);
    for (const g of part.glue) { tracePoly(doc, g, x, y); doc.fill(); }
  }
  doc.setLineWidth(readable ? 0.35 : L.strokeWidth);
  doc.setDrawColor(...hex(L.cutColor));
  doc.setLineDashPattern([], 0);
  tracePoly(doc, part.outline, x, y); doc.stroke();
  doc.setDrawColor(...hex(L.creaseColor));
  if (readable) doc.setLineDashPattern([2, 1.2], 0);
  for (const c of part.creases) { doc.moveTo(c.a[0] + x, c.a[1] + y); doc.lineTo(c.b[0] + x, c.b[1] + y); doc.stroke(); }
  doc.setLineDashPattern([], 0);
}

async function newDoc(o: Record<string, unknown>): Promise<JsPdf> {
  await loadJsPdf();
  const { jsPDF } = (window as Win).jspdf!;
  return new jsPDF({ unit: "mm", compress: true, ...o });
}

export async function buildPdf11(g: Generated, opts: { title: string; layers?: LayerProfile }): Promise<Blob> {
  const L = opts.layers ?? DEFAULT_LAYERS;
  const m = 10;
  let doc: JsPdf | null = null;
  for (const part of g.parts) {
    const w = round(part.w + 2 * m, 3), h = round(part.h + 2 * m, 3);
    const orient = w > h ? "landscape" : "portrait";
    if (!doc) doc = await newDoc({ format: [w, h], orientation: orient });
    else doc.addPage([w, h], orient);
    drawPart(doc, part, m, m, L, false);
  }
  doc.setProperties({ title: opts.title, creator: "ERP Box Studio" });
  return doc.output("blob");
}

/** ข้อความไทยเป็นภาพ (canvas) — คืน dataURL + ขนาด มม. */
function thaiGuideImage(lines: { text: string; size?: number; bold?: boolean; color?: string; gap?: number }[], widthMm: number, snapshot?: string | null): Promise<{ url: string; hMm: number }> {
  const pxPerMm = 8;
  const W = Math.round(widthMm * pxPerMm);
  const font = (s: number, b?: boolean) => `${b ? "600 " : ""}${s * pxPerMm}px Sarabun, "Noto Sans Thai", Tahoma, sans-serif`;
  const measure = document.createElement("canvas").getContext("2d")!;
  const wrapped: { text: string; size: number; bold?: boolean; color?: string; gap: number }[] = [];
  for (const l of lines) {
    const size = l.size ?? 3.6;
    measure.font = font(size, l.bold);
    let cur = "";
    const words = l.text.split(/(\s+)/);
    for (const w of words) {
      if (measure.measureText(cur + w).width > W - 4 && cur.trim()) { wrapped.push({ text: cur.trimEnd(), size, bold: l.bold, color: l.color, gap: 0 }); cur = w.trimStart(); }
      else cur += w;
    }
    wrapped.push({ text: cur, size, bold: l.bold, color: l.color, gap: l.gap ?? 1.2 });
  }
  const textH = wrapped.reduce((s, l) => s + l.size * 1.55 + l.gap, 0);
  return new Promise((resolve) => {
    const finish = (img: HTMLImageElement | null) => {
      const imgH = img ? Math.min(90, (img.height / img.width) * widthMm * 0.6) : 0;
      const H = Math.round((textH + (img ? imgH + 4 : 0)) * pxPerMm);
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const c = cv.getContext("2d")!;
      c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
      let y = 0;
      for (const l of wrapped) {
        y += l.size * 1.3 * pxPerMm;
        c.font = font(l.size, l.bold); c.fillStyle = l.color ?? "#1f2937"; c.fillText(l.text, 0, y);
        y += (l.size * 0.25 + l.gap) * pxPerMm;
      }
      if (img) { const iw = widthMm * 0.6 * pxPerMm, ih = imgH * pxPerMm; c.drawImage(img, (W - iw) / 2, y + 2 * pxPerMm, iw, ih); }
      resolve({ url: cv.toDataURL("image/jpeg", 0.92), hMm: H / pxPerMm });
    };
    if (!snapshot) return finish(null);
    const img = new Image(); img.onload = () => finish(img); img.onerror = () => finish(null); img.src = snapshot;
  });
}

export async function buildPdfA4(box: BoxDoc, g: Generated, meta: { name: string; version: number; status: ProjectStatus; snapshot?: string | null; layers?: LayerProfile }): Promise<Blob> {
  const L = meta.layers ?? DEFAULT_LAYERS;
  const p = box.parameters;
  const tiles = a4Tiles(g.parts);
  const doc = await newDoc({ format: "a4", orientation: "portrait" });
  doc.setProperties({ title: `${meta.name} v${meta.version} (A4)`, creator: "ERP Box Studio" });

  // หน้า 1: คู่มือภาษาไทย
  const st = STATUS_LABEL[meta.status];
  const partLines = g.parts.map((x) => ({ text: `• ${x.th}  ${round(x.w, 1)} × ${round(x.h, 1)} มม.  × ${x.perSet} ชิ้น/ชุด${x.note ? `  (${x.note})` : ""}` }));
  const pagesByPart = g.parts.map((x) => { const t0 = tiles.find((t) => t.code === x.code)!; return `${x.th} ${t0.rows}×${t0.cols} หน้า`; }).join(" · ");
  const guide = await thaiGuideImage([
    { text: `${meta.name}  (เวอร์ชัน ${meta.version} · ${st.th})`, size: 6, bold: true, gap: 2 },
    { text: `กล่องทรงลาด W ${p.W} × D ${p.D} มม. · สูงหน้า ${p.F} · สูงหลัง ${p.H} · ช่วงราบ ${p.L} · กระดาษ ${box.material} หนา ${p.t} มม. · ขนาดวัดระหว่างแนวกึ่งกลางรอยพับ`, size: 3.4, color: "#475569", gap: 3 },
    { text: "ก่อนพิมพ์", size: 4.2, bold: true },
    { text: "1. สั่งพิมพ์ \"ขนาดจริง / 100%\" ห้ามเลือกย่อให้พอดีหน้า", gap: 0.4 },
    { text: "2. วัดเส้นตรวจ 50 มม. ที่มุมล่างของทุกหน้า ต้องยาว 50 มม. พอดี ถ้าไม่ตรงอย่าตัด", gap: 0.4 },
    { text: `3. ต่อหน้าตามเลขแถว (R) และคอลัมน์ (C) ที่หัวกระดาษ ตัดตามกรอบเทาแล้วชนขอบกัน — ${pagesByPart}`, gap: 0.4 },
    { text: "4. เส้นแดงทึบ = ตัด · เส้นน้ำเงินประ = พับ · พื้นเขียว = ปีกทากาว", gap: 3 },
    { text: "ลำดับพับ", size: 4.2, bold: true },
    { text: "ยกผนังหน้าและหลังขึ้น 90° → พับปีกกาวเข้าด้านใน → ยกผนังข้างประกบปีก (ปีกอยู่ด้านใน) → ติดชิ้นเสริม A ใต้ก้น / C ข้างนอก / B ครอบขอบหน้า และติดรางด้านใน → เสียบแผ่นกั้นจากด้านบน", gap: 3 },
    { text: "รายการชิ้นต่อชุด", size: 4.2, bold: true },
    ...partLines,
    { text: `รวม ${g.piecesPerSet} ชิ้นต่อชุด · ผลิต ${box.quantity} ชุด = ${g.piecesPerSet * box.quantity} ชิ้น`, bold: true, gap: 2 },
    { text: `ขนาดหลังพับโดยประมาณ ${g.envelope[0]} × ${g.envelope[1]} × ${g.envelope[2]} มม. (ซองครอบภายนอก) · ช่องในประมาณ ${g.inner[0]} × ${g.inner[1]} มม.${g.divider?.approx ? " · แผ่นกั้นกว้างประมาณ (ยังไม่วัดร่องจริง)" : ""}`, size: 3.2, color: "#475569", gap: 1 },
    { text: "หมายเหตุ: ภาพ 3D เป็นการจำลองตำแหน่ง ไม่ใช่ผลทดสอบรับน้ำหนัก ทดลองตัดพับ 1 ใบ และบันทึกผลก่อนใช้กับงานล็อตใหญ่", size: 3, color: "#64748b" },
  ], A4.w - 2 * A4.mx, meta.snapshot);
  doc.addImage(guide.url, "JPEG", A4.mx, A4.top, A4.w - 2 * A4.mx, Math.min(guide.hMm, A4.h - A4.top - A4.bottom));
  checkBar(doc, 1, tiles.length + 1);

  // หน้าแบบจริง
  const byCode = new Map(g.parts.map((x) => [x.code, x]));
  tiles.forEach((tile, i) => {
    doc.addPage("a4", "portrait");
    const part = byCode.get(tile.code)!;
    doc.saveGraphicsState();
    doc.rect(A4.mx, A4.top, A4_CONTENT.w, A4_CONTENT.h, null);
    doc.clip(); doc.discardPath();
    drawPart(doc, part, A4.mx - tile.ox, A4.top - tile.oy, L, true);
    doc.restoreGraphicsState();
    // กรอบตัดต่อ + มุม
    doc.setDrawColor(160, 160, 160); doc.setLineWidth(0.2); doc.setLineDashPattern([1, 1], 0);
    doc.rect(A4.mx, A4.top, A4_CONTENT.w, A4_CONTENT.h);
    doc.setLineDashPattern([], 0);
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(30, 41, 59);
    doc.text(`${codeLabel(tile.code)}  R${tile.row} C${tile.col}`, A4.mx, A4.top - 4);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(100, 116, 139);
    doc.text(`${tile.rows} x ${tile.cols} pages · ${round(part.w, 1)} x ${round(part.h, 1)} mm · print 100%`, A4.w - A4.mx, A4.top - 4, { align: "right" });
    checkBar(doc, i + 2, tiles.length + 1);
  });
  return doc.output("blob");
}

const codeLabel = (c: string) => ({ body: "BODY", rail: "RAIL", divider: "DIVIDER" } as Record<string, string>)[c] ?? `PART ${c}`;

/** เส้นตรวจสเกล 50 มม. + เลขหน้า (ขอบล่าง) */
function checkBar(doc: JsPdf, page: number, total: number) {
  const y = A4.h - A4.bottom + 9;
  doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.3); doc.setLineDashPattern([], 0);
  doc.line(A4.mx, y, A4.mx + 50, y);
  for (let k = 0; k <= 50; k += 10) doc.line(A4.mx + k, y - (k % 50 === 0 ? 2.5 : 1.2), A4.mx + k, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(0, 0, 0);
  doc.text("50 mm", A4.mx + 52, y + 1);
  doc.text(`${page} / ${total}`, A4.w - A4.mx, y + 1, { align: "right" });
}
