/**
 * ✂️ วางแบบบนผ้าลาย — โหมดลูกค้า: กติกาล้วน (ไม่มี import ฝั่งเซิร์ฟเวอร์ · เทสต์ lib/__tests__/fabric-lay-customer.test.ts)
 * เจ้าของเลือก 2026-12-10 (รอบ 2): ลิงก์ผูกร้านเดียว · รหัสใช้ครั้งเดียว (สุ่ม 6 หลัก หรือพนักงานตั้งเอง 4–12 ตัว)
 *   · อายุรหัส 1 ชม.–30 วัน หรือเลือกวันเวลาเอง · ผิด 5 ครั้งล็อก 15 นาที · หมดอายุ = ขอรหัสใหม่ (แจ้งพนักงาน)
 *   · ลูกค้าเห็นแค่ 2 หน้า: อัลบั้มผ้า + แผนวาง · โควตารูป AI ต่อลิงก์ + เพดานรวมต่อวัน
 * หลังบ้าน lib/fabric-lay-customer-server.ts · หน้า app/lay/[slug] · API /api/lay/[slug]/* · พนักงาน /api/fabric-lay/customer-links
 */

export const CODE_LEN = 6;
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
export const MAX_AI_QUOTA = 200;
/** เพดานรูป AI รวมทุกลิงก์ต่อวัน (กันเงินบานถ้าหลายร้านใช้พร้อมกัน · ข้อ 14) */
export const AI_DAILY_CAP_DEFAULT = 60;
/** บริการในศูนย์ AI (เปิด/ปิด · งบ) + ค่าใช้จ่ายประมาณต่อรูป · รูปต้นแบบสูงสุดต่อครั้ง */
export const LAY_AI_KEY = "ai.fabric_lay_customer" as const;
export const LAY_AI_THB = 3;
export const LAY_AI_MAX_REFS = 6;
/** เวลาเริ่มวันนี้ (เวลาไทย) เป็น ISO — นับเพดานรายวัน */
export function bangkokDayStartIso(now = Date.now()): string {
  const th = new Date(now + 7 * 3600_000);
  return new Date(Date.UTC(th.getUTCFullYear(), th.getUTCMonth(), th.getUTCDate()) - 7 * 3600_000).toISOString();
}
export const LAY_COOKIE = "lay_cs";
export const LAY_PATH = "/lay";
export const MAX_EXPIRE_DAYS = 90;

export type ExpirePreset = "1h" | "1d" | "3d" | "7d" | "30d";
export const EXPIRE_PRESETS: { key: ExpirePreset; ms: number; th: string; en: string }[] = [
  { key: "1h", ms: 3600e3, th: "1 ชม.", en: "1 hour" },
  { key: "1d", ms: 86400e3, th: "1 วัน", en: "1 day" },
  { key: "3d", ms: 3 * 86400e3, th: "3 วัน", en: "3 days" },
  { key: "7d", ms: 7 * 86400e3, th: "7 วัน", en: "7 days" },
  { key: "30d", ms: 30 * 86400e3, th: "30 วัน", en: "30 days" },
];

/** วันหมดอายุจากปุ่มลัด หรือวันเวลาที่เลือกเอง (ISO) → ISO หรือ null ถ้าไม่ถูก (อดีต / เกิน 90 วัน) */
export function resolveExpiry(input: unknown, now = Date.now()): string | null {
  const p = EXPIRE_PRESETS.find((x) => x.key === input);
  if (p) return new Date(now + p.ms).toISOString();
  if (typeof input !== "string" || !input.trim()) return null;
  const t = Date.parse(input);
  if (!Number.isFinite(t) || t <= now + 60e3 || t > now + MAX_EXPIRE_DAYS * 86400e3) return null;
  return new Date(t).toISOString();
}

export const isExpired = (expiresAt: string | null | undefined, now = Date.now()) => !expiresAt || Date.parse(expiresAt) <= now;
export const isLocked = (lockedUntil: string | null | undefined, now = Date.now()) => !!lockedUntil && Date.parse(lockedUntil) > now;

export function afterFailed(failed: number, now = Date.now()): { failed_count: number; locked_until: string | null } {
  const n = failed + 1;
  return n >= MAX_FAILED ? { failed_count: 0, locked_until: new Date(now + LOCK_MINUTES * 60e3).toISOString() } : { failed_count: n, locked_until: null };
}

/** รหัสที่พนักงานตั้งเอง: 4–12 ตัว อักษรอังกฤษ/ตัวเลข (ไม่สนตัวเล็กใหญ่) */
export const normalizeCode = (raw: unknown) => String(raw ?? "").toUpperCase().replace(/[\s-]/g, "");
export const isCustomCodeShape = (c: string) => /^[A-Z0-9]{4,12}$/.test(c);
export const isCodeShape = (c: string) => isCustomCodeShape(c);

/** slug ของลิงก์ (ส่วนท้าย URL) — 10 ตัว a-z0-9 */
export const SLUG_RE = /^[a-z0-9]{10}$/;

/** สถานะลิงก์ที่พนักงานเห็น */
export type LinkStatus = "off" | "expired" | "waiting" | "active" | "renew";
export function linkStatus(r: { is_active: boolean; expires_at: string; code_used_at: string | null; renew_requested_at: string | null; code_issued_at: string | null }, now = Date.now()): LinkStatus {
  if (!r.is_active) return "off";
  if (r.renew_requested_at && (!r.code_issued_at || r.renew_requested_at > r.code_issued_at)) return "renew";
  if (isExpired(r.expires_at, now)) return "expired";
  return r.code_used_at ? "active" : "waiting";
}
export const LINK_STATUS_LABEL: Record<LinkStatus, { th: string; en: string; tone: "muted" | "danger" | "info" | "success" | "warning" }> = {
  off: { th: "ปิดลิงก์แล้ว", en: "Closed", tone: "muted" },
  expired: { th: "รหัสหมดอายุ", en: "Expired", tone: "danger" },
  waiting: { th: "รอลูกค้าใส่รหัส", en: "Waiting for code", tone: "info" },
  active: { th: "ใช้งานอยู่", en: "In use", tone: "success" },
  renew: { th: "ลูกค้าขอรหัสใหม่", en: "New code requested", tone: "warning" },
};

/** ข้อความส่ง LINE (พนักงานกดคัดลอก) */
export function shareText(o: { url: string; code: string; expires: string; label: string; en?: boolean }): string {
  const d = new Date(o.expires);
  const when = d.toLocaleString(o.en ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return o.en
    ? `Fabric layout for ${o.label}\nOpen: ${o.url}\nCode: ${o.code} (one-time use)\nValid until ${when}`
    : `วางแบบกระเป๋าบนผ้า — ${o.label}\nเปิดลิงก์: ${o.url}\nรหัส: ${o.code} (ใช้ได้ครั้งเดียว)\nใช้ได้ถึง ${when}`;
}

/** โควตารูป AI: เหลือกี่รูป (ต่อลิงก์ + เพดานรวมวันนี้) */
export function aiLeft(o: { quota: number; used: number; todayAll: number; dailyCap: number }): { left: number; reason: "ok" | "link" | "daily" | "off" } {
  if (o.quota <= 0) return { left: 0, reason: "off" };
  const link = Math.max(0, o.quota - o.used);
  const daily = Math.max(0, o.dailyCap - o.todayAll);
  if (link === 0) return { left: 0, reason: "link" };
  if (daily === 0) return { left: 0, reason: "daily" };
  return { left: Math.min(link, daily), reason: "ok" };
}
