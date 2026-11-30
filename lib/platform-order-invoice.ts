/**
 * 🧾 กติกาเล็ก ๆ ของใบกำกับภาษีจากออเดอร์ออนไลน์ (ใช้ทั้ง API /api/platform-orders/invoice และป๊อปออกใบ)
 * - วันที่ใบกำกับ ตั้งต้น = วันที่ลูกค้าสั่ง (เวลาไทย) · แก้ได้
 * - วันที่อยู่เดือนก่อนเดือนนี้ = เตือน (ภ.พ.30 ของเดือนนั้นอาจยื่นไปแล้ว)
 */

/** วันที่ตามเวลาไทย (YYYY-MM-DD) จากเวลา ISO — อ่านไม่ได้ = null */
export function thaiDateOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
}

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) */
export function thaiToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** ตรวจวันที่ที่ผู้ใช้กรอก: ต้องเป็น YYYY-MM-DD ที่มีจริง และไม่เลยวันนี้ */
export function cleanInvoiceDate(raw: unknown, today: string = thaiToday()): { ok: true; value: string } | { ok: false; error: string } {
  const s = String(raw ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false, error: "วันที่ใบกำกับไม่ถูกต้อง" };
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { ok: false, error: "วันที่ใบกำกับไม่ถูกต้อง" };
  if (s > today) return { ok: false, error: "วันที่ใบกำกับต้องไม่เลยวันนี้" };
  return { ok: true, value: s };
}

/** วันที่ใบกำกับอยู่เดือนก่อนเดือนนี้ไหม (เทียบ YYYY-MM) */
export function isPastMonth(date: string, today: string = thaiToday()): boolean {
  return date.slice(0, 7) < today.slice(0, 7);
}

export const PAST_MONTH_WARNING = "วันที่ใบกำกับอยู่เดือนก่อน — ถ้ายื่น ภ.พ.30 ของเดือนนั้นไปแล้ว ให้เปลี่ยนเป็นวันนี้ (ใบจะเข้ารายงานภาษีขายของเดือนตามวันที่นี้)";
