/**
 * ค่าตั้งของศูนย์ออเดอร์ออนไลน์ที่ทั้งทีมใช้ร่วม (เก็บใน ui_config) + ตัวช่วยตัวกรองวันที่ — ไฟล์ล้วน ใช้ได้ทั้ง API และหน้าจอ
 *
 * ใบปะหน้าของระบบเรา (เจ้าของเลือก 2026-12-17 ข้อ 2.1): ตอนนี้ใช้ใบปะหน้าจากแพลตฟอร์ม → ค่าเริ่ม = ปิด
 *   ปิดอยู่ = ซ่อนป้าย "ปะหน้า" · แท็บรอพิมพ์ใบปะหน้า · ตัวกรองใบปะหน้า · ปุ่ม/เมนูพิมพ์ใบปะหน้าของเรา · รายการ "พิมพ์ใบปะหน้า" ในประวัติ
 *   ไม่กระทบ: สถานะออเดอร์ · ใบปะหน้าจริงจากร้าน (พร้อมส่ง) · ใบปะหน้าของออเดอร์ที่จองขนส่งเอง (SHIPPOP) · ข้อมูลที่เคยพิมพ์
 *   เปิด/ปิดที่ศูนย์ออเดอร์ › เมนู ⋯ (สิทธิ์ platform_orders.manage · ลงประวัติ)
 */
export const OWN_LABEL_KEY = "platform_orders_own_label";
/** ค่าใน ui_config → เปิดใช้ไหม (ไม่มีค่า/ค่าแปลก = ปิด) */
export const parseOwnLabel = (v: unknown): boolean => !!v && typeof v === "object" && (v as { on?: unknown }).on === true;

/** "YYYY-MM-DD" ที่ถูกต้อง หรือ "" */
export const cleanDay = (s: string | null | undefined): string => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? "")) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? String(s) : "");
/** ช่วงวันที่ (เวลาไทย) → ขอบเวลา ISO สำหรับกรอง ordered_at: [gte, lt) · ว่าง = ไม่กรองฝั่งนั้น */
export function bangkokDayBounds(from: string, to: string): { gte: string | null; lt: string | null } {
  const f = cleanDay(from), t = cleanDay(to);
  const next = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10); };
  return { gte: f ? `${f}T00:00:00+07:00` : null, lt: t ? `${next(t)}T00:00:00+07:00` : null };
}

/** หัวกองวันที่ (เวลาไทย): key = YYYY-MM-DD · ไม่มีวันที่ = "" */
export function bangkokDayKey(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
}
