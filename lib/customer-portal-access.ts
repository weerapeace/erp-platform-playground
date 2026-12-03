/**
 * พอร์ทัลลูกค้า — เข้าด้วย "รหัสลูกค้า + รหัสผ่าน 6 หลัก" (กติกาล้วน · เทสต์ lib/__tests__/customer-portal-access.test.ts)
 * เจ้าของเลือก 2026-12-03: ข้อ 1 รหัสผ่านสุ่ม 6 หลักเห็นครั้งเดียว ลืม = ตั้งใหม่ · 2 ผิด 5 ครั้งล็อก 15 นาที + ลงประวัติ
 *   · 3 จำเครื่อง 30 วัน + พนักงานปิดการเข้าใช้ได้ทันที · 6 ปุ่มเข้าด้วย LINE บน PC
 * หลังบ้าน lib/customer-portal-access-server.ts · หน้าเข้าใช้ app/portal/page.tsx (isgtrading.com/portal)
 */

export const PIN_LENGTH = 6;
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
export const REMEMBER_DAYS = 30;
/** ไม่ติ๊ก "จำเครื่องนี้" = ใช้ได้ 12 ชั่วโมง (ปิดเบราว์เซอร์ก็หลุด) */
export const SESSION_HOURS = 12;
export const PORTAL_SESSION_COOKIE = "cp_sess";
export const PORTAL_WEB_PATH = "/portal";

/** รหัสลูกค้า: C + ตัวเลข 5 หลัก (ระบบออกให้) — รับพิมพ์เล็ก/ช่องว่าง/ขีดได้ */
export const LOGIN_CODE_RE = /^C\d{5}$/;
export function normalizeLoginCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
}
export const normalizePin = (raw: unknown): string => String(raw ?? "").replace(/\D/g, "");
export const isPinShape = (pin: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);

/** ล็อกอยู่ไหม (ถึงเวลาแล้ว = ปลดเอง) */
export const isLocked = (lockedUntil: string | null | undefined, now = Date.now()) => !!lockedUntil && new Date(lockedUntil).getTime() > now;

/** ผลหลังกดผิด 1 ครั้ง: นับเพิ่ม · ครบ MAX_FAILED = ล็อก LOCK_MINUTES แล้วเริ่มนับใหม่ */
export function afterFailedAttempt(failed: number, now = Date.now()): { failed_count: number; locked_until: string | null } {
  const next = failed + 1;
  if (next >= MAX_FAILED) return { failed_count: 0, locked_until: new Date(now + LOCK_MINUTES * 60_000).toISOString() };
  return { failed_count: next, locked_until: null };
}

export type PortalSessionPayload = { p: string; v: number; e: number };
export const sessionExpiry = (remember: boolean, now = Date.now()) => now + (remember ? REMEMBER_DAYS * 86_400_000 : SESSION_HOURS * 3_600_000);

/** ข้อความเมื่อเข้าไม่ได้ — ไม่บอกว่ารหัสลูกค้าหรือรหัสผ่านผิด (กันคนสุ่มหารหัสลูกค้า) */
export const LOGIN_FAIL_TEXT = "รหัสลูกค้าหรือรหัสผ่านไม่ถูกต้อง";
export const lockedText = (lockedUntil: string) => {
  const mins = Math.max(1, Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 60_000));
  return `กรอกผิดหลายครั้ง ล็อกไว้ชั่วคราว ลองใหม่ในอีก ${mins} นาที หรือทักแชตไลน์บริษัท`;
};

/** สถานะที่หน้าพนักงานเห็น (ไม่มี hash) */
export type PortalAccessInfo = {
  login_code: string; enabled: boolean; has_pin: boolean; pin_set_at: string | null; pin_set_by: string | null;
  last_login_at: string | null; locked: boolean;
};
