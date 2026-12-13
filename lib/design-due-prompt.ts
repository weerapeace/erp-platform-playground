/**
 * ป๊อปถามงานถึงกำหนดส่ง (Design Dashboard · เจ้าของเลือก 2026-12-13)
 * ถึง/เลยวันส่งแล้ว แต่ใบงานยังอยู่ขั้น "ทำตัวอย่าง" → ถามทีละงาน: ส่งลูกค้าแล้ว / เลื่อนวัน / ยกเลิก
 * กฎล้วน ไม่แตะ React — หน้าจออยู่ components/design-dashboard/due-prompt.tsx
 */
import { nextOpenStatus, type StatusMeta } from "@/lib/design-sheets-meta";

/** สถานะ "ขั้นทำตัวอย่าง" = สถานะที่ยังเปิดอยู่ ก่อนขั้นแรกของงานลูกค้า (รอส่งลูกค้า / ส่งลูกค้าดู)
 *  ตามลำดับใน workflow (แก้ที่ /admin/workflows ได้ — ไม่ฮาร์ดโค้ด key) · ไม่มีขั้นงานลูกค้าเลย = ใช้ design/revising */
export function dueTriggerStatuses(meta: StatusMeta): Set<string> {
  const keys = meta.opts.map(([k]) => k);
  const firstCustomer = keys.findIndex((k) => meta.customerOnly.has(k));
  const pool = firstCustomer > 0 ? keys.slice(0, firstCustomer) : keys.filter((k) => k === "design" || k === "revising");
  return new Set(pool.filter((k) => !meta.finished.has(k)));
}

/** ใบนี้ต้องถามไหม: อยู่ขั้นทำตัวอย่าง + มีวันส่ง + วันส่ง ≤ วันนี้ */
export function isDuePromptJob(sheet: { status: string; deadline: string | null }, trigger: Set<string>, today: string): boolean {
  if (!sheet.deadline || !trigger.has(sheet.status)) return false;
  return String(sheet.deadline).slice(0, 10) <= today;
}

/** ปุ่ม "ส่งลูกค้าแล้ว" ย้ายไปไหน — งานลูกค้า = สถานะ sent_customer (ถ้ามีใน workflow) ·
 *  แบรนด์เรา (ไม่มีขั้นส่งลูกค้า) หรือไม่มี sent_customer = ขั้นถัดไปที่ยังเปิด · ไม่มีเลย = null (ซ่อนปุ่ม) */
export function dueSentTarget(meta: StatusMeta, own: boolean, current: string): { key: string; label: string; own: boolean } | null {
  if (!own && meta.map.sent_customer && current !== "sent_customer") return { key: "sent_customer", label: meta.map.sent_customer.label, own: false };
  const next = nextOpenStatus(meta, own, current);
  return next ? { key: next[0], label: next[1], own: true } : null;
}

/** ปุ่ม "ยกเลิกงาน" → สถานะ cancelled (ต้องมีใน workflow ไม่งั้นซ่อนปุ่ม) */
export function dueCancelTarget(meta: StatusMeta): string | null {
  return meta.map.cancelled ? "cancelled" : null;
}

/** YYYY-MM-DD + n วัน (คิดแบบวันล้วน ไม่มีเรื่อง timezone) */
export function addDaysYmd(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** เลยกำหนดกี่วัน (0 = วันนี้) */
export function daysLate(deadline: string, today: string): number {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(deadline).slice(0, 10)}T00:00:00Z`)) / 86400000);
}

// ---- "ถามอีกทีพรุ่งนี้" (จำต่อเครื่อง ต่อผู้ใช้) ----
const SNOOZE_KEY = "ds_due_prompt_snooze";
export function dueSnoozed(userId: string | null | undefined, today: string): boolean {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(`${SNOOZE_KEY}:${userId ?? "anon"}`) === today; } catch { return false; }
}
export function setDueSnooze(userId: string | null | undefined, today: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const k = `${SNOOZE_KEY}:${userId ?? "anon"}`;
    if (today) localStorage.setItem(k, today); else localStorage.removeItem(k);
  } catch { /* โหมดส่วนตัว — ไม่จำ */ }
}
