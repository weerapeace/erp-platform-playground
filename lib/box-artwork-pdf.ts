"use client";
/**
 * 🎨 Box Studio — PDF ของลาย (ฝั่งเบราว์เซอร์ · jsPDF ของกลาง loadJsPdf)
 *   buildPrintPdf    : ไฟล์โรงพิมพ์ 1:1 ต่อชิ้น 3 หน้า ขนาดหน้า/จุดเริ่มเท่ากันทุกหน้า (วางทับกันได้พอดี)
 *                      หน้า 1 ART   = ลาย + ขอบตัดตก (ภาพ 300 dpi แบ่งเป็นแผ่นย่อย) + เครื่องหมายตัดมุม
 *                      หน้า 2 DIE   = เส้นตัด (แดง) / พับ (น้ำเงินประ) เวกเตอร์ ไม่พิมพ์ — ให้ร้านทำมีด/ซ้อนตรวจ
 *                      หน้า 3 PROOF = ลาย + เส้นตัด/พับ + เส้นนำ (ภาพ 100 dpi) ไว้ตรวจ
 *                      ทุกหน้ามองจากด้านพิมพ์ (ถ้าแบบคลี่บนจอเป็นด้านใน = กลับซ้าย-ขวาทั้งลายและเส้น)
 *   buildApprovalPdf : ใบอนุมัติแบบ A4 (ภาพ: ชื่องาน ขนาด แบบคลี่มีลาย ภาพ 3D คำเตือน ช่องเซ็น) — วาดบน canvas เพราะ jsPDF เขียนไทยไม่ได้
 */
import { loadJsPdf } from "@/lib/block-print-pdf";
import type { BoxDoc, Generated, Pt } from "@/lib/box-studio";
import { sheetHasArt, type ArtIssue, type ArtSheet, type BoxArtwork } from "@/lib/box-artwork";
import { drawDieline, drawSheetArt, type ArtAssets } from "@/lib/box-artwork-render";

type JsPdf = any;   // eslint-disable-line @typescript-eslint/no-explicit-any
type Win = Window & { jspdf?: { jsPDF: new (o: Record<string, unknown>) => JsPdf } };
async function newDoc(o: Record<string, unknown>): Promise<JsPdf> {
  await loadJsPdf();
  const { jsPDF } = (window as Win).jspdf!;
  return new jsPDF({ unit: "mm", compress: true, ...o });
}
const PRINT_DPI = 300;
const TILE_PX = 2800;
const MARGIN = 12;

function trimMarks(doc: JsPdf, x0: number, y0: number, x1: number, y1: number, gap: number) {
  doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.15); doc.setLineDashPattern([], 0);
  const L = 6;
  for (const [x, sx] of [[x0, -1], [x1, 1]] as const) for (const [y, sy] of [[y0, -1], [y1, 1]] as const) {
    doc.line(x + sx * gap, y, x + sx * (gap + L), y);
    doc.line(x, y + sy * gap, x, y + sy * (gap + L));
  }
}

export async function buildPrintPdf(allSheets: ArtSheet[], art: BoxArtwork, assets: ArtAssets, meta: { title: string }): Promise<Blob> {
  const sheets = allSheets.filter((s) => sheetHasArt(s, art));
  let doc: JsPdf | null = null;
  const k = PRINT_DPI / 25.4;
  for (const s of sheets) {
    const b = s.bbox;
    const ex = art.bleed + MARGIN;
    const W = b.w + 2 * ex, H = b.h + 2 * ex;
    const ox = b.minX - ex, oy = b.minY - ex;   // พิกัดด้านพิมพ์ที่มุมซ้ายบนของหน้า
    const orient = W > H ? "landscape" : "portrait";
    const label = (txt: string) => { doc.setFont("helvetica", "normal"); doc.setFontSize(7); doc.setTextColor(90, 90, 90); doc.text(txt, 4, 5); };
    // ── หน้า ART ──
    if (!doc) doc = await newDoc({ format: [W, H], orientation: orient }); else doc.addPage([W, H], orient);
    const ax0 = b.minX - art.bleed - 0.5, ay0 = b.minY - art.bleed - 0.5;
    const aw = b.w + 2 * art.bleed + 1, ah = b.h + 2 * art.bleed + 1;
    const tileMm = TILE_PX / k;
    for (let ty = 0; ty < ah; ty += tileMm) {
      for (let tx = 0; tx < aw; tx += tileMm) {
        const tw = Math.min(tileMm, aw - tx), th = Math.min(tileMm, ah - ty);
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(tw * k)); cv.height = Math.max(1, Math.round(th * k));
        const ctx = cv.getContext("2d");
        if (!ctx) throw new Error("เครื่องนี้สร้างภาพลายไม่ได้ (canvas)");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height);
        drawSheetArt(ctx, s, art, assets, { k, ox: ax0 + tx, oy: ay0 + ty });
        doc.addImage(cv.toDataURL("image/jpeg", 0.93), "JPEG", ax0 + tx - ox, ay0 + ty - oy, tw, th, undefined, "FAST");
      }
    }
    trimMarks(doc, b.minX - ox, b.minY - oy, b.maxX - ox, b.maxY - oy, art.bleed + 1);
    label(`ART  ${meta.title}  [${s.partCode}]  ${Math.round(b.w)} x ${Math.round(b.h)} mm + ${art.bleed} mm bleed  ${PRINT_DPI} dpi  print-side view${s.mirrored ? " (mirrored from die view)" : ""}  scale 100%`);
    // ── หน้า DIE ──
    doc.addPage([W, H], orient);
    const tr = (pts: Pt[]) => { pts.forEach(([x, y], i) => (i ? doc.lineTo(x - ox, y - oy) : doc.moveTo(x - ox, y - oy))); doc.close(); };
    doc.setLineDashPattern([], 0); doc.setLineWidth(0.25); doc.setDrawColor(207, 57, 44);
    tr(s.outline); doc.stroke();
    for (const h of s.holes) { tr(h); doc.stroke(); }   // ช่องหน้าต่าง/รู = เส้นตัด
    doc.setDrawColor(17, 100, 187); doc.setLineDashPattern([3, 1.5], 0);
    for (const [p, q] of s.creases) { doc.moveTo(p[0] - ox, p[1] - oy); doc.lineTo(q[0] - ox, q[1] - oy); doc.stroke(); }
    doc.setLineDashPattern([], 0);
    trimMarks(doc, b.minX - ox, b.minY - oy, b.maxX - ox, b.maxY - oy, art.bleed + 1);
    label(`DIELINE (do not print)  ${meta.title}  [${s.partCode}]  red = CUT  blue dashed = CREASE  same origin as ART page`);
    // ── หน้า PROOF ──
    doc.addPage([W, H], orient);
    const pk = 100 / 25.4;
    const cv = document.createElement("canvas");
    cv.width = Math.round(W * pk); cv.height = Math.round(H * pk);
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height);
    drawSheetArt(ctx, s, art, assets, { k: pk, ox, oy });
    drawDieline(ctx, s, { k: pk, ox, oy }, { guides: { bleed: true, safe: true } });
    doc.addImage(cv.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, W, H, undefined, "FAST");
    label(`PROOF  ${meta.title}  [${s.partCode}]  art + dieline + guides (red dashed = bleed, blue dashed = safe area)`);
  }
  if (!doc) throw new Error("ยังไม่มีชิ้นที่ใส่ลายได้");
  doc.setProperties({ title: `${meta.title} (print)`, creator: "ERP Box Studio" });
  return doc.output("blob");
}

/** ใบอนุมัติแบบ A4 (หน้าละชิ้น) */
export async function buildApprovalPdf(box: BoxDoc, g: Generated, allSheets: ArtSheet[], art: BoxArtwork, assets: ArtAssets, meta: {
  name: string; version: number; snapshot?: string | null; issues: ArtIssue[];
  tx: (th: string, en: string) => string;
}): Promise<Blob> {
  const t = meta.tx;
  const sheets = allSheets.filter((s) => sheetHasArt(s, art));
  const doc = await newDoc({ format: "a4", orientation: "portrait" });
  const PX = 150 / 25.4, Wmm = 210, Hmm = 297;
  const snap = meta.snapshot ? await new Promise<HTMLImageElement | null>((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = meta.snapshot!; }) : null;
  const font = (mm: number, bold = false) => `${bold ? 700 : 400} ${mm * PX}px Sarabun, "Noto Sans Thai", Tahoma, sans-serif`;
  const today = new Date().toLocaleDateString("th-TH", { year: "numeric", month: "short", day: "numeric" });
  sheets.forEach((s, idx) => {
    if (idx) doc.addPage("a4", "portrait");
    const cv = document.createElement("canvas");
    cv.width = Math.round(Wmm * PX); cv.height = Math.round(Hmm * PX);
    const c = cv.getContext("2d")!;
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    const text = (s0: string, x: number, y: number, mm: number, o?: { bold?: boolean; color?: string; align?: CanvasTextAlign }) => {
      c.font = font(mm, o?.bold); c.fillStyle = o?.color ?? "#1f2937"; c.textAlign = o?.align ?? "left"; c.textBaseline = "alphabetic"; c.fillText(s0, x * PX, y * PX);
    };
    const m = 14;
    text(t("ใบอนุมัติแบบกล่อง", "Box artwork approval"), m, 18, 7, { bold: true });
    text(`${meta.name} · v${meta.version}${sheets.length > 1 ? ` · ${t(s.th, s.en)}` : ""}`, m, 25, 4.2, { color: "#334155" });
    text(today, Wmm - m, 18, 3.6, { align: "right", color: "#64748b" });
    const p = box.parameters;
    text(`${t("ขนาด", "Size")} ${p.W} × ${p.D} × ${p.H} ${t("มม.", "mm")} · ${t("แผ่นคลี่", "Sheet")} ${Math.round(s.bbox.w)} × ${Math.round(s.bbox.h)} ${t("มม.", "mm")} · ${box.material} · ${t("จำนวน", "Qty")} ${box.quantity}`, m, 31, 3.4, { color: "#475569" });
    c.strokeStyle = "#e2e8f0"; c.lineWidth = 0.3 * PX; c.beginPath(); c.moveTo(m * PX, 34 * PX); c.lineTo((Wmm - m) * PX, 34 * PX); c.stroke();
    // แบบคลี่มีลาย
    const boxW = Wmm - 2 * m, boxH = snap ? 128 : 170;
    const pad = (art.bleed || 3) + 2;
    const sw = s.bbox.w + 2 * pad, sh = s.bbox.h + 2 * pad;
    const sc = Math.min(boxW / sw, boxH / sh);
    const offX = m + (boxW - sw * sc) / 2, offY = 38 + (boxH - sh * sc) / 2;
    const k = sc * PX;
    const view = { k, ox: s.bbox.minX - pad - offX / sc, oy: s.bbox.minY - pad - offY / sc };
    drawSheetArt(c, s, art, assets, view);
    drawDieline(c, s, view, { lineMm: 0.4 / sc });
    text(s.mirrored ? t("มองจากด้านพิมพ์ (ด้านนอกกล่อง) · เส้นแดง = ตัด · เส้นน้ำเงินประ = พับ", "Print-side view (outside) · red = cut · blue dashed = crease") : t("เส้นแดง = ตัด · เส้นน้ำเงินประ = พับ", "Red = cut · blue dashed = crease"), m, 38 + boxH + 4, 3, { color: "#64748b" });
    let y = 38 + boxH + 9;
    if (snap) {
      const ih = 62, iw = Math.min(boxW * 0.55, (snap.width / snap.height) * ih);
      c.drawImage(snap, m * PX, y * PX, iw * PX, (iw / (snap.width / snap.height)) * PX);
      text(t("ภาพจำลอง 3D", "3D preview"), m, y + ih + 4, 3, { color: "#64748b" });
      // คำเตือนข้างภาพ 3D
      let wy = y + 4;
      const wx = m + iw + 6;
      text(t("รายการตรวจ", "Checks"), wx, wy, 3.8, { bold: true }); wy += 5;
      const lines = meta.issues.length ? meta.issues.slice(0, 7).map((x) => `• ${t(x.th, x.en)}`) : [t("• ไม่พบปัญหาจากการตรวจอัตโนมัติ", "• No automatic check problems")];
      c.font = font(2.9);
      for (const ln of lines) {
        const words = ln.split(/(\s+)/); let cur = "";
        for (const w of words) { if (c.measureText(cur + w).width > (Wmm - m - wx) * PX && cur.trim()) { text(cur, wx, wy, 2.9, { color: "#92400e" }); wy += 4; cur = w.trimStart(); } else cur += w; }
        text(cur, wx, wy, 2.9, { color: meta.issues.length ? "#92400e" : "#047857" }); wy += 4.6;
      }
      y += ih + 9;
    }
    text(t("สีบนจอและงานพิมพ์จริงอาจต่างกันเล็กน้อย · ตรวจข้อความ สะกด สี และตำแหน่งก่อนเซ็นอนุมัติ", "Screen and print colors may differ · check text, spelling, colors and positions before signing"), m, y, 3, { color: "#64748b" });
    // ช่องเซ็น
    const sy = Hmm - 42, bw = (Wmm - 2 * m - 12) / 3;
    [t("ผู้ออกแบบ", "Designer"), t("ผู้ตรวจ", "Checked by"), t("ลูกค้า / ผู้อนุมัติ", "Customer / approver")].forEach((lb, i) => {
      const x = m + i * (bw + 6);
      c.strokeStyle = "#94a3b8"; c.lineWidth = 0.3 * PX; c.strokeRect(x * PX, sy * PX, bw * PX, 26 * PX);
      text(lb, x + 2, sy + 5, 3.2, { bold: true, color: "#334155" });
      c.beginPath(); c.moveTo((x + 3) * PX, (sy + 17) * PX); c.lineTo((x + bw - 3) * PX, (sy + 17) * PX); c.stroke();
      text(t("ลงชื่อ / วันที่", "Signature / date"), x + 2, sy + 22, 2.8, { color: "#64748b" });
    });
    text(t("[  ] อนุมัติ   [  ] แก้ไขตามที่ระบุ", "[  ] Approved   [  ] Revise as noted"), m, sy - 4, 3.4, { color: "#334155" });
    doc.addImage(cv.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, Wmm, Hmm, undefined, "FAST");
  });
  doc.setProperties({ title: `${meta.name} v${meta.version} (approval)`, creator: "ERP Box Studio" });
  void g;
  return doc.output("blob");
}
