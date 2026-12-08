/**
 * 🔔 กติกาเตือน "งานส่งด่วน" ในแอปแพ็คกิ้ง (ไม่มี UI · ทดสอบได้) — เจ้าของเลือก 2026-12-01 แบบตัวอย่าง + ข้อเสนอ 1, 2, 3, 6
 *   งานส่งด่วน = ขนส่ง Instant (isAlarmCarrier · เจ้าของสั่ง 2026-12-01 เอาแค่ Instant — Express/Same day ไม่เด้ง)
 *     + ยังต้องแพ็ค (status new/confirmed · packed_at ว่าง) + จ่ายแล้ว + ไม่ใช่ยอดขายจากเมล + สั่งภายใน URGENT_LOOKBACK_HOURS
 *     + บัญชีนี้ยังไม่กดรับทราบ (ตาราง platform_order_urgent_acks — รับทราบเฉพาะคน · คนอื่นที่ยังไม่กดยังเด้ง · เจ้าของสั่ง 2026-12-08)
 *   เสียง = ชุดเสียงสถานีแพ็ค key "urgent" (lib/packing-sound · หัวหน้าอัป/อัดเองได้) ดังซ้ำทุก repeatSec จนกว่าจะกดรับทราบ
 *   ค่าตั้ง (ใช้ร่วมทุกเครื่อง) = ui_config URGENT_ALERT_CONFIG_KEY · แอปที่เตือน = appKeys (ค่าเริ่ม = แอปแพ็คกิ้ง)
 *   API: /api/packing/urgent · ป๊อป: components/packing-station/urgent-alarm.tsx (ติดที่เชลล์แอปเดี่ยว /app/<key>)
 */
export const URGENT_ALERT_CONFIG_KEY = "packing_urgent_alert";
/** เตือนเฉพาะ Instant (แพ็กใน 2 ชม.) — เจ้าของสั่ง 2026-12-01 "เอาแค่ Instant พอ" (Express/Same day ยังอยู่ในการ์ด "ส่งด่วน" หน้าออเดอร์ แต่ไม่เด้ง) */
export const isAlarmCarrier = (carrier: string | null | undefined): boolean => /instant/i.test(String(carrier ?? ""));
/** แอปแพ็คกิ้ง (แอปพนักงาน erp_app_groups.key) — ค่าเริ่มต้นของแอปที่เตือน */
export const PACKING_APP_KEY = "staff-rp4n";
export const URGENT_REPEAT_CHOICES = [3, 5, 10, 20] as const;
export const URGENT_LOOKBACK_HOURS = 48;
/** ถามงานด่วนใหม่ทุกกี่วิ (ออเดอร์เข้าระบบช้ากว่าลูกค้าสั่ง ~7 นาทีอยู่แล้ว) */
export const URGENT_POLL_MS = 30_000;

export type UrgentAlertConfig = { enabled: boolean; repeatSec: number; appKeys: string[] };
export const URGENT_ALERT_DEFAULT: UrgentAlertConfig = { enabled: true, repeatSec: 5, appKeys: [PACKING_APP_KEY] };

const APP_KEY_RE = /^[a-z][a-z0-9_-]{0,30}$/;
export function cleanUrgentConfig(v: unknown): UrgentAlertConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const rep = Number(o.repeatSec);
  const keys = Array.isArray(o.appKeys) ? [...new Set(o.appKeys.filter((k): k is string => typeof k === "string" && APP_KEY_RE.test(k)))].slice(0, 20) : URGENT_ALERT_DEFAULT.appKeys;
  return {
    enabled: o.enabled !== false,
    repeatSec: (URGENT_REPEAT_CHOICES as readonly number[]).includes(rep) ? rep : URGENT_ALERT_DEFAULT.repeatSec,
    appKeys: keys,
  };
}

/** แอปนี้ต้องเตือนไหม */
export const urgentAlertOn = (cfg: UrgentAlertConfig, appKey: string | null | undefined): boolean =>
  cfg.enabled && !!appKey && cfg.appKeys.includes(appKey);

/** สถานะแพลตฟอร์มที่ยังไม่ต้องแพ็ค (ยังไม่จ่าย / พักไว้) — ไม่เตือน */
export const URGENT_SKIP_PLATFORM_STATUS = ["UNPAID", "ON_HOLD", "unpaid", "LINE_UNPAID", "LINE_EXPIRED", "WEB_UNPAID", "WEB_VERIFYING"];
export const URGENT_OPEN_STATUSES = ["new", "confirmed"];

/** เวลาที่เหลือก่อนต้องส่ง (ข้อความสั้น) — null = ไม่รู้ */
export function dueLabel(shipByIso: string | null | undefined, now = Date.now(), lang: "th" | "en" = "th"): { text: string; late: boolean } | null {
  const en = lang === "en";
  if (!shipByIso) return null;
  const ms = new Date(shipByIso).getTime() - now;
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return { text: en ? "Past ship time" : "เลยเวลาส่งแล้ว", late: true };
  const min = Math.floor(ms / 60000);
  if (min < 60) return { text: en ? `${min} min left` : `เหลือ ${min} นาที`, late: min < 30 };
  const h = Math.floor(min / 60);
  if (h < 24) return { text: en ? `${h}:${String(min % 60).padStart(2, "0")} h left` : `เหลือ ${h}:${String(min % 60).padStart(2, "0")} ชม.`, late: false };
  return { text: en ? `${Math.floor(h / 24)} days left` : `เหลือ ${Math.floor(h / 24)} วัน`, late: false };
}
