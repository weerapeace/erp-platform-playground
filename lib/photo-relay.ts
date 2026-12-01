/**
 * กติกาไฟล์พักชั่วคราวของ "ถ่ายจากมือถือ → จอ PC" (app/api/photo-relay · ตัวล้าง app/api/cron/photo-relay-purge)
 *   ชื่อไฟล์: tmp/photo-relay/<token>/<เวลา ms>-<สุ่ม>.<ext>
 */
export const RELAY_MAX_AGE_MS = 24 * 60 * 60 * 1000;   // ค้างเกิน 1 วัน = ลบ (เจ้าของกำหนด 2026-12-01)

/** เวลาที่ฝังในชื่อไฟล์ (ms) · อ่านไม่ได้ = null */
export function relayKeyTime(key: string): number | null {
  const m = key.split("/").pop()?.match(/^(\d{12,14})-/);
  return m ? Number(m[1]) : null;
}

/** ไฟล์นี้ควรลบไหม — เก่ากว่า 1 วัน หรือชื่อผิดรูป (ไม่ใช่ไฟล์ของระบบนี้) */
export function relayKeyExpired(key: string, now: number, maxAge = RELAY_MAX_AGE_MS): boolean {
  const t = relayKeyTime(key);
  return t == null || now - t > maxAge;
}
