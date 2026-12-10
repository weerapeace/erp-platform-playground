// กรอบวันนัดบนการ์ดใบงาน (Design Dashboard) — เจ้าของเลือก 2026-12-10
//   เฉพาะ 3 สถานะ: ออกแบบ (design) · กำลังทำตัวอย่าง/แก้ไขตาม Comment (revising) · รอส่งลูกค้า (quoted)
//   ยังไม่ตั้ง "วันส่งงาน / วันนัด" = กรอบส้ม · เลยวันแล้ว (ก่อนวันนี้) = กรอบแดง · ตั้งวันแล้วยังไม่ถึง = ไม่มีกรอบ
//   งานแบรนด์เรา (ไม่ใช่งานลูกค้า) = ไม่มีกรอบ
//   ⚠️ key สถานะเช็กกับ erp_workflow_states จริงแล้ว (2026-12-10) — ถ้าเปลี่ยนชื่อ key ต้องแก้ที่นี่

export const DUE_FRAME_STATUSES: ReadonlySet<string> = new Set(["design", "revising", "quoted"]);

export type DueFrame = { kind: "nodate" } | { kind: "overdue"; days: number } | null;

/** today = YYYY-MM-DD เวลาไทย (todayBangkok) · deadline = YYYY-MM-DD หรือ timestamp */
export function dueFrame(sheet: { status: string; deadline: string | null }, own: boolean, today: string): DueFrame {
  if (own || !DUE_FRAME_STATUSES.has(sheet.status)) return null;
  const d = sheet.deadline ? String(sheet.deadline).slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { kind: "nodate" };
  if (d >= today) return null;
  const days = Math.round((Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) - Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))) / 86400000);
  return { kind: "overdue", days };
}

/** เรียงการ์ดในคอลัมน์ (ข้อ 3 · 2026-12-10): เลยวัน (เลยนานสุดก่อน) → ยังไม่นัดวัน → ที่เหลือ (ลำดับเดิม · sort เสถียร) */
export function sortByDueFrame<T>(items: T[], frameOf: (item: T) => DueFrame): T[] {
  const rank = (f: DueFrame) => (!f ? 2 : f.kind === "overdue" ? 0 : 1);
  return items
    .map((item, i) => ({ item, i, f: frameOf(item) }))
    .sort((a, b) => rank(a.f) - rank(b.f) || (a.f?.kind === "overdue" && b.f?.kind === "overdue" ? b.f.days - a.f.days : 0) || a.i - b.i)
    .map((x) => x.item);
}
