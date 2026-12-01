/**
 * ป้ายประกาศเลื่อน — กฎกลาง (ไฟล์ pure ห้ามใส่ "use client") · ตัวแสดง = components/ticker-banner
 * เจ้าของเลือก 2026-12-01: ทั่วไป = เลื่อนขึ้นทีละข้อ · สำคัญ = วิ่งซ้าย · ด่วน = วิ่ง + กระพริบ · ความเร็ว 14 วิ
 *   ค่าของแอปต่อระดับ = erp_app_groups.announce_style · ประกาศแต่ละอันเปลี่ยนเฉพาะตัวได้ = erp_app_announcements.style
 */

export const TICKER_ANIMS = ["none", "slide", "scroll", "scroll_blink", "shimmer", "blink", "pulse", "shake"] as const;
export type TickerAnim = (typeof TICKER_ANIMS)[number];

export const TICKER_ANIM_LABEL: Record<TickerAnim, [string, string]> = {
  none: ["นิ่ง (ไม่ขยับ)", "Static"],
  slide: ["เลื่อนขึ้นทีละข้อ", "Slide up"],
  scroll: ["วิ่งซ้าย", "Scroll left"],
  scroll_blink: ["วิ่ง + กระพริบ", "Scroll + blink"],
  shimmer: ["แสงวิ่งผ่าน", "Shimmer"],
  blink: ["ป้ายระดับกระพริบ", "Blinking label"],
  pulse: ["ขอบเต้น", "Pulsing border"],
  shake: ["สั่นเตือนเป็นระยะ", "Shake"],
};

export type TickerLevel = "info" | "warn" | "urgent";
export const TICKER_SIZES = ["sm", "md", "lg", "xl"] as const;
export type TickerSize = (typeof TICKER_SIZES)[number];
export const TICKER_COLORS = ["red", "blue", "green", "purple", "black"] as const;
export type TickerColor = (typeof TICKER_COLORS)[number];

/** หน้าตาต่อประกาศ — ช่องที่ไม่ใส่ = ตามค่าของแอป/ระดับ */
export type AnnounceStyle = {
  anim?: TickerAnim; speed?: number; size?: TickerSize; color?: TickerColor;
  bold?: boolean; italic?: boolean; underline?: boolean; highlight?: boolean;
};
/** ค่าเริ่มต้นของแอปต่อระดับ */
export type AnnounceDefaults = { info: TickerAnim; warn: TickerAnim; urgent: TickerAnim; speed: number };

export const DEFAULT_ANNOUNCE: AnnounceDefaults = { info: "slide", warn: "scroll", urgent: "scroll_blink", speed: 14 };
export const SPEED_MIN = 6;
export const SPEED_MAX = 30;

const isAnim = (v: unknown): v is TickerAnim => typeof v === "string" && (TICKER_ANIMS as readonly string[]).includes(v);
const speedOf = (v: unknown): number | undefined => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(SPEED_MAX, Math.max(SPEED_MIN, n)) : undefined;
};
const obj = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;

/** ตรวจ/ล้างค่าหน้าตาต่อประกาศ — เก็บเฉพาะช่องที่ถูกต้อง */
export function cleanAnnounceStyle(raw: unknown): AnnounceStyle {
  const r = obj(raw);
  const out: AnnounceStyle = {};
  if (isAnim(r.anim)) out.anim = r.anim;
  const sp = speedOf(r.speed); if (sp) out.speed = sp;
  if ((TICKER_SIZES as readonly unknown[]).includes(r.size)) out.size = r.size as TickerSize;
  if ((TICKER_COLORS as readonly unknown[]).includes(r.color)) out.color = r.color as TickerColor;
  for (const k of ["bold", "italic", "underline", "highlight"] as const) if (r[k] === true) out[k] = true;
  return out;
}

/** ตรวจค่าของแอป — ช่องที่ผิด/ไม่มี = ค่าที่เจ้าของเลือกไว้ */
export function cleanAnnounceDefaults(raw: unknown): AnnounceDefaults {
  const r = obj(raw);
  return {
    info: isAnim(r.info) ? r.info : DEFAULT_ANNOUNCE.info,
    warn: isAnim(r.warn) ? r.warn : DEFAULT_ANNOUNCE.warn,
    urgent: isAnim(r.urgent) ? r.urgent : DEFAULT_ANNOUNCE.urgent,
    speed: speedOf(r.speed) ?? DEFAULT_ANNOUNCE.speed,
  };
}

/** แอนิเมชัน + ความเร็วที่ใช้จริงของประกาศนี้ (ปิดการเคลื่อนไหว = นิ่ง) */
export function resolveTicker(level: TickerLevel, style: AnnounceStyle | null | undefined, defaults: AnnounceDefaults, motionOff = false): { anim: TickerAnim; speed: number } {
  const s = style ?? {};
  return { anim: motionOff ? "none" : s.anim ?? defaults[level], speed: s.speed ?? defaults.speed };
}

/** แตกข้อความเป็นข้อ ๆ สำหรับแบบ "เลื่อนขึ้นทีละข้อ" — หัวข้อ แล้วตามด้วยบรรทัดของรายละเอียด */
export function tickerSegments(title: string, body: string | null | undefined): string[] {
  const lines = String(body ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return [title.trim(), ...lines].filter(Boolean);
}

/** ข้อความต่อกันบรรทัดเดียว สำหรับแบบวิ่ง */
export function tickerLine(title: string, body: string | null | undefined): string {
  const rest = String(body ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean).join(" · ");
  return rest ? `${title.trim()} — ${rest}` : title.trim();
}
