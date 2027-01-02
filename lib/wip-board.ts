/**
 * 🔨 บอร์ด WIP (งานค้าง) — ตรรกะกลางแบบ pure (เจ้าของเลือก 2026-12-04 · ปิดแล้ว A · งานอื่นๆ X · ค้น S1 · ข้อ 1 2 3 4 7)
 *  • งานอื่นๆ = งานที่ประเภทอยู่ในรายการที่ติ๊กใน ⚙️ ตั้งค่า WIP (ค่าเริ่มต้น = งานที่ไม่ใช่งานสินค้า เช่น Banner / เรียงพิมพ์ / วิดีโอ)
 *  • ปิดแล้ว = สถานะปิดงาน (เสร็จ/เผยแพร่/ยกเลิก) ที่ปิดภายใน 14 วัน · ค้นหา = ค้นงานที่ปิดทั้งหมดย้อนหลัง
 *  • ต้องแก้ = ไม่มีช่องแยกแล้ว อยู่ในช่องกำลังดำเนินการ + ป้ายแดง
 * ใช้ที่ app/tasks/overview-kanban (WipBoard) + mobile-task-board · เทสต์ lib/__tests__/wip-board.test.ts
 */

/** ประเภทงานที่นับเป็น "งานอื่นๆ" ถ้ายังไม่เคยตั้ง (งานที่ไม่ผูกรูปสินค้า) */
export const DEFAULT_OTHER_TYPES = ["promote_banner", "banner", "print_arrange", "video", "social_post", "caption", "hashtag", "campaign_plan", "approval", "other"];

/** สถานะปิดงาน (ตรงกับ erp_creative_statuses.is_terminal) */
export const CLOSED_STATUSES = ["done", "published", "cancelled"];
export const CLOSED_RECENT_DAYS = 14;

type TaskLike = { task_type?: string | null; status: string; completed_at?: string | null; updated_at?: string | null; due_date?: string | null; task_no?: string | null; title?: string | null; sku_code?: string | null; product_name?: string | null; parent_sku_code?: string | null };

export const otherTypesOf = (picked?: string[] | null): string[] => (Array.isArray(picked) ? picked : DEFAULT_OTHER_TYPES);
export const isOtherTask = (t: TaskLike, types: string[]): boolean => !!t.task_type && types.includes(t.task_type);
export const isClosedStatus = (s?: string | null, terminal?: Set<string>): boolean => !!s && (terminal ? terminal.has(s) : CLOSED_STATUSES.includes(s));

/** วันที่ปิดงาน (completed_at · ไม่มี = updated_at) เป็นเวลา ms */
export const closedAtMs = (t: TaskLike): number => Date.parse(t.completed_at || t.updated_at || "") || 0;

/** งานที่ปิดภายใน N วัน เรียงปิดล่าสุดก่อน */
export function closedRecent<T extends TaskLike>(tasks: T[], now = Date.now(), days = CLOSED_RECENT_DAYS, terminal?: Set<string>): T[] {
  const from = now - days * 86_400_000;
  return tasks.filter((t) => isClosedStatus(t.status, terminal) && closedAtMs(t) >= from).sort((a, b) => closedAtMs(b) - closedAtMs(a));
}

/** ค้นงานที่ปิดแล้ว: ชื่องาน / เลขงาน / SKU / ชื่อสินค้า (ไม่สนตัวพิมพ์เล็ก-ใหญ่) */
export function matchClosed(t: TaskLike, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [t.task_no, t.title, t.sku_code, t.parent_sku_code, t.product_name].some((v) => !!v && String(v).toLowerCase().includes(s));
}

/** ผลค้น: งานที่ปิดทั้งหมด (ไม่จำกัด 14 วัน) ที่ตรงคำค้น · รวมผลจากเซิร์ฟเวอร์ (งานเก่าที่ไม่ได้โหลดมา) ไม่ซ้ำ */
export function searchClosed<T extends TaskLike & { id: string }>(loaded: T[], q: string, extra: T[] = [], terminal?: Set<string>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const t of [...loaded, ...extra]) {
    if (seen.has(t.id) || !isClosedStatus(t.status, terminal) || !matchClosed(t, q)) continue;
    seen.add(t.id); out.push(t);
  }
  return out.sort((a, b) => closedAtMs(b) - closedAtMs(a));
}

/** 🃏 การ์ดในช่องงานอื่นๆ (เจ้าของเลือก 2026-12-04 · แบบ B + ติ๊กข้อมูลได้ · จำต่อคน)
 *  row = แถว 1 บรรทัด · wide = การ์ดยาว 2 บรรทัด ไอคอนใหญ่ซ้าย · tile = กล่องเรียงตาราง */
export type OtherLook = "row" | "wide" | "tile";
export type OtherField = "icon" | "taskNo" | "brand" | "status" | "due" | "assignee" | "priority" | "progress" | "cover";
export type OtherCardCfg = { look?: OtherLook; size?: "sm" | "md" | "lg"; fields?: OtherField[] };
export const OTHER_FIELDS: OtherField[] = ["icon", "taskNo", "brand", "status", "due", "assignee", "priority", "progress", "cover"];
export const DEFAULT_OTHER_FIELDS: OtherField[] = ["icon", "brand", "status", "due", "assignee"];
/** ค่าที่ใช้จริง (ยังไม่ตั้ง = แบบ B ขนาดกลาง + ข้อมูลค่าเริ่มต้น) */
export const otherCardOf = (c?: OtherCardCfg | null): Required<OtherCardCfg> => ({
  look: c?.look ?? "wide", size: c?.size ?? "md", fields: Array.isArray(c?.fields) ? c!.fields : DEFAULT_OTHER_FIELDS,
});
/** ความกว้างขั้นต่ำต่อการ์ดตอนขยายช่อง (การ์ดยืดเต็มความกว้าง · แบ่งคอลัมน์อัตโนมัติ) */
export const OTHER_MIN_W: Record<OtherLook, number> = { row: 420, wide: 340, tile: 220 };

/** งานเกินกำหนด (วันส่งก่อนวันนี้ · today = YYYY-MM-DD เวลาไทย) */
export const isLate = (t: TaskLike, today: string): boolean => !!t.due_date && String(t.due_date).slice(0, 10) < today;

/** ย่อช่องที่ยาว: รอตรวจโชว์ 10 ใบ · คอลัมน์ในช่องกำลังดำเนินการโชว์ 4 แถว · ที่เหลือกด "+N" เปิดป๊อป (เจ้าของเลือก 2027-01-02) */
export const LANE_PREVIEW = 10;
export const STAGE_PREVIEW_ROWS = 4;
export function previewCut<T>(list: T[], limit: number): { shown: T[]; hidden: number } {
  return list.length > limit ? { shown: list.slice(0, limit), hidden: list.length - limit } : { shown: list, hidden: 0 };
}
