/**
 * 📦 Box Studio — ใบปะหน้าสำหรับช่างเลเซอร์ (PDF A4 · เจ้าของเลือก 2026-12-21 ข้อเสนอ 6)
 *   หน้า 1: ชื่องาน · เครื่อง · ไฟล์ในชุด · ค่าเครื่องแนะนำต่อชั้น (จากตารางค่าเครื่อง) · ลำดับยิง · ข้อควรระวัง
 *   หน้าถัดไป: รูปแท่นทีละแบบ (ย่อพอดีหน้า) สีเส้นตามชั้นเลเซอร์
 *   ข้อความไทยวาดเป็นภาพ (thaiGuideImage ของ Box Studio · jsPDF จัดสระไทยไม่ได้)
 */
import { loadJsPdf } from "@/lib/block-print-pdf";
import { round, type Pt } from "@/lib/box-studio";
import { thaiGuideImage } from "@/lib/box-studio-pdf";
import { LASER_COLORS, type LaserPath, type LaserProfile, type LaserStats } from "@/lib/box-laser";

type JsPdf = any;
type Win = Window & { jspdf?: { jsPDF: new (o: Record<string, unknown>) => JsPdf } };
const hex = (h: string): [number, number, number] => { const n = parseInt(h.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export type LaserBedOut = { index: number; count: number; paths: LaserPath[]; stats: LaserStats; file: string };

const CREASE_TH: Record<LaserProfile["crease_mode"], string> = { score: "ยิงเบาไม่ให้ทะลุ (ชั้นน้ำเงิน)", perf: "ปรุเป็นเส้นประ (อยู่ชั้นตัด)", off: "ไม่มีในไฟล์ — พับมือเอง" };
const m = (mm: number) => `${round(mm / 1000, 2)} ม.`;

export async function buildLaserCoverPdf(meta: { title: string; version: number; material: string; sets: number; files: string[]; engrave: boolean; mirroredArt: boolean; test?: boolean; skipped?: string[] }, p: LaserProfile, beds: LaserBedOut[]): Promise<Blob> {
  await loadJsPdf();
  const { jsPDF } = (window as Win).jspdf!;
  const doc: JsPdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = 210, M = 14;
  const totalBeds = beds.reduce((s, b) => s + b.count, 0);
  const cut = beds.reduce((s, b) => s + b.stats.cut * b.count, 0), score = beds.reduce((s, b) => s + b.stats.score * b.count, 0);
  const s = p.settings ?? {};
  const row = (k: "cut" | "score" | "engrave", label: string) => {
    const v = s[k];
    const f = (x: number | null | undefined, u: string) => (x == null ? "— (ช่างตั้งเอง)" : `${x}${u}`);
    return `• ${label}: กำลัง ${f(v?.power, "%")} · ความเร็ว ${f(v?.speed, " มม./วิ")} · รอบ ${f(v?.passes, "")}`;
  };
  const lines: { text: string; size?: number; bold?: boolean; color?: string; gap?: number }[] = [
    { text: `ใบงานตัดเลเซอร์ — ${meta.title} (v${meta.version})${meta.test ? " · ชิ้นทดสอบ" : ""}`, size: 5.2, bold: true, gap: 2 },
    { text: `เครื่อง: ${p.name} · แท่น ${p.bed_w} × ${p.bed_h} มม. · ไฟล์ ${p.format === "both" ? "SVG + DXF" : p.format.toUpperCase()}`, size: 3.6 },
    { text: `วัสดุ: ${meta.material || "-"} · จำนวน ${meta.sets} ชุด · ต้องยิง ${totalBeds} แผ่น (${beds.length} แบบแผ่น)`, size: 3.6 },
    { text: `ความยาวรวม: ตัด ${m(cut)} · ยิงเบา ${m(score)}`, size: 3.6, gap: meta.skipped?.length ? 1 : 2 },
    ...(meta.skipped?.length ? [{ text: `ชิ้นที่ไม่ได้ตัดครบครั้งนี้ (ตั้งใจ): ${meta.skipped.join(" · ")}`, size: 3.6, bold: true, color: "#b45309", gap: 2 }] : []),
    { text: "ไฟล์ในชุด", size: 4, bold: true },
    ...beds.map((b) => ({ text: `• ${b.file} — ยิง ${b.count} แผ่น`, size: 3.4 })),
    { text: "", gap: 1 },
    { text: "สีเส้น → ตั้งค่าในโปรแกรมเลเซอร์", size: 4, bold: true },
    { text: "• แดง #FF0000 = ตัดขาด · น้ำเงิน #0000FF = ยิงเบาทำรอยพับ · ดำ = แกะลาย (เฉพาะไฟล์ SVG)", size: 3.4 },
    { text: `• รอยพับ: ${CREASE_TH[p.crease_mode]}${p.crease_mode === "perf" ? ` ตัด ${p.perf_cut} มม. เว้น ${p.perf_gap} มม.` : ""}`, size: 3.4 },
    { text: `• ชดเชยลำแสงในไฟล์แล้ว ${p.kerf} มม. — ปิดการชดเชยในโปรแกรม (ไม่งั้นชดเชยซ้ำ)`, size: 3.4 },
    { text: "• ลำดับยิงในไฟล์: แกะลาย → รูด้านใน → รอยพับ → ขอบนอกสุดท้าย (ตั้งโปรแกรมให้ยิงตามลำดับเลเยอร์/ด้านในก่อน)", size: 3.4, gap: 2 },
    { text: "ค่าเครื่องแนะนำ (จากตารางค่าเครื่อง)", size: 4, bold: true },
    { text: row("cut", "ตัดขาด"), size: 3.4 }, { text: row("score", "ยิงเบา"), size: 3.4 }, { text: row("engrave", "แกะลาย"), size: 3.4, gap: 2 },
    { text: "ก่อนตัดจริง", size: 4, bold: true },
    { text: "• ยิงชิ้นทดสอบ (แถบ 40 × 20 มม. มีรอยพับกลาง + รู 6 มม.) กับกระดาษจริงก่อน — วัดขนาด ลองพับ ปรับกำลังจนรอยพับไม่ขาด", size: 3.4 },
    { text: "• วางกระดาษให้ลอนวิ่งตามด้านกว้างของแท่น (ชิ้นถูกจัดให้ลอนไปทางเดียวกันแล้ว)", size: 3.4 },
    ...(meta.engrave && meta.mirroredArt ? [{ text: "• บางชิ้นด้านนอกกล่องอยู่ใต้แผ่น — ลายที่แกะจะอยู่ด้านในกล่อง ถ้าต้องการลายด้านนอกให้พลิกกระดาษ/กลับด้านงาน", size: 3.4, color: "#b91c1c" }] : []),
    ...(p.note ? [{ text: `หมายเหตุเครื่อง: ${p.note}`, size: 3.4, gap: 1 }] : []),
  ];
  const img = await thaiGuideImage(lines, W - 2 * M);
  doc.addImage(img.url, "PNG", M, M, W - 2 * M, img.hMm);
  // รูปแท่น
  for (const b of beds) {
    doc.addPage("a4", "portrait");
    const head = await thaiGuideImage([{ text: `${b.file} — ยิง ${b.count} แผ่น · ตัด ${m(b.stats.cut)} · ยิงเบา ${m(b.stats.score)}${b.stats.removed ? ` · ลบเส้นซ้อน ${m(b.stats.removed)}` : ""}`, size: 3.6, bold: true }], W - 2 * M);
    doc.addImage(head.url, "PNG", M, M, W - 2 * M, head.hMm);
    const top = M + head.hMm + 4, availW = W - 2 * M, availH = 297 - top - M;
    const k = Math.min(availW / p.bed_w, availH / p.bed_h);
    const tr = ([x, y]: Pt): Pt => [M + x * k, top + y * k];
    doc.setLineWidth(0.2); doc.setDrawColor(170, 170, 170); doc.rect(M, top, p.bed_w * k, p.bed_h * k);
    doc.setLineWidth(0.25);
    for (const x of b.paths) {
      doc.setDrawColor(...hex(LASER_COLORS[x.layer].hex));
      if (x.dashes) { for (const [a, c] of x.dashes) { const A = tr(a), C = tr(c); doc.line(A[0], A[1], C[0], C[1]); } continue; }
      x.pts.forEach((pt, i) => { const [px, py] = tr(pt); if (i) doc.lineTo(px, py); else doc.moveTo(px, py); });
      if (x.closed) doc.close();
      doc.stroke();
    }
  }
  doc.setProperties({ title: `${meta.title} laser`, creator: "ERP Box Studio" });
  return doc.output("blob");
}
