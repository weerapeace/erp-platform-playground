/**
 * ข้อความวันกำหนดของใบสั่งผลิต (ของกลาง · ย้ายมาจากบอร์ดจ่ายงาน 2026-12-11 — ค่าและสีเหมือนเดิมทุกตัว)
 *   ใช้ที่: app/master/work-board/page.tsx · components/mo-job-row (แถวงานบนแดชบอร์ดผลิต)
 */
export const daysUntil = (due: string | null): number | null => {
  if (!due) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.floor((new Date(due + "T00:00:00").getTime() - today.getTime()) / 86400000);
};
export const daysLeftText = (due: string | null) => {
  if (!due) return "—";
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const d = new Date(due + "T00:00:00");
  const days = Math.floor((d.getTime() - today.getTime()) / 86400000);
  if (days < 0) return `เลย ${-days} วัน`;
  if (days === 0) return "วันนี้";
  return `เหลือ ${days} วัน`;
};
// สีตามจำนวนวัน: <7 แดง · <15 เหลือง · อื่นๆ เทา
export const daysLeftClass = (due: string | null): string => {
  const d = daysUntil(due);
  if (d == null) return "text-slate-400";
  if (d < 7) return "text-rose-600 font-semibold";
  if (d < 15) return "text-amber-600 font-semibold";
  return "text-slate-400";
};
export const dueDateText = (due: string | null): string => (due ? new Date(due + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "—");
/** อายุใบ (วันนับจากสร้าง) */
export const ageDays = (createdAt: string): number => Math.max(0, Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000));
