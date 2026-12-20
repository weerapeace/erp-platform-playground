/**
 * พิมพ์ป้าย QR กล่อง QC (ข้อเสนอ 2 · เจ้าของเลือก 2026-12-20)
 *   QR ชี้ /s/<รหัสกล่อง> ผ่านทะเบียนรหัสสแกนกลาง (lib/scan-code) — สแกนแล้วเปิดกล่องนั้นในโหมดจัดการสถานะ
 *   ป้ายที่พิมพ์แล้วแก้ไม่ได้ → ห้ามฝังลิงก์ปลายทางตรง (เปลี่ยนปลายทางที่ /api/scan/resolve ที่เดียว)
 *   ขนาดป้าย 6×4 ซม. เรียงต่อกันบนกระดาษ A4 · เปิดหน้าต่างพิมพ์ของเบราว์เซอร์ (ไม่บันทึกอะไร)
 */
import { scanQrDataUrl, scanUrl } from "@/lib/scan-code";
import { tr } from "@/lib/lang";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

export async function printBoxLabels(boxes: { code: string; name: string; sub?: string }[]): Promise<boolean> {
  if (!boxes.length) return false;
  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) return false;
  const cells = await Promise.all(boxes.map(async (b) => {
    const img = await scanQrDataUrl(scanUrl(b.code), { width: 260 }).catch(() => "");
    return `<div class="lb">${img ? `<img src="${img}" alt="QR" />` : ""}<div class="tx"><div class="cd">${esc(b.code)}</div><div class="nm">${esc(b.name === b.code ? "" : b.name)}</div><div class="sb">${esc(b.sub ?? "")}</div></div></div>`;
  }));
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(tr("ป้าย QR กล่อง QC", "QC box QR labels"))}</title>
<style>
  @page { size: A4; margin: 8mm; }
  body { font-family: system-ui, "Noto Sans Thai", sans-serif; margin: 0; }
  .grid { display: flex; flex-wrap: wrap; gap: 3mm; }
  .lb { width: 60mm; height: 40mm; border: 1px dashed #94a3b8; border-radius: 2mm; display: flex; align-items: center; gap: 3mm; padding: 3mm; box-sizing: border-box; break-inside: avoid; }
  .lb img { width: 30mm; height: 30mm; }
  .tx { min-width: 0; }
  .cd { font-size: 16pt; font-weight: 700; font-family: ui-monospace, monospace; }
  .nm { font-size: 10pt; margin-top: 1mm; word-break: break-word; }
  .sb { font-size: 8pt; color: #64748b; margin-top: 1mm; }
</style></head><body><div class="grid">${cells.join("")}</div>
<script>window.onload = () => { setTimeout(() => window.print(), 200); };</script></body></html>`);
  w.document.close();
  return true;
}
