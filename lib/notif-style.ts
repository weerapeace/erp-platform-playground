/**
 * 🔔 หน้าตาแจ้งเตือนในระบบแบบแต่งได้ (ของกลาง · pure · รอบ 4 แต่งข้อความแจ้งเตือน · เจ้าของเลือก 2026-12-14)
 *   เก็บที่ erp_notifications.style (jsonb · null = แบบเดิม) · body เดิมยังเป็นข้อความธรรมดาทุกครั้ง (หน้าเก่ายังอ่านได้)
 *   ตั้งต่อกฎ = EvAppSpec (rule.app ใน lib/flow-steps) · ตัวส่ง = deliver (lib/doc-events-server)
 *   วาด = components/notification-bell/styled (กระดิ่ง · ศูนย์แจ้งเตือน · การ์ดเด้งมุมจอ)
 *   แอนิเมชันเข้า (ข้อ 21/party) ใช้ร่วมกับป๊อปทีวี
 * เทสต์: lib/__tests__/notif-style.test.ts
 */
import { isMsgFont } from "@/lib/msg-format";

export type NotifAnim = "none" | "pop" | "slide" | "shake" | "blink" | "party";
export const NOTIF_ANIMS: Record<NotifAnim, { th: string; en: string; icon: string }> = {
  none: { th: "นิ่ง", en: "Still", icon: "i:minus" },
  pop: { th: "เด้ง", en: "Pop", icon: "i:sparkles" },
  slide: { th: "เลื่อนเข้า", en: "Slide in", icon: "i:chevron-right" },
  shake: { th: "สั่น", en: "Shake", icon: "i:wave-sine" },
  blink: { th: "กะพริบ", en: "Blink", icon: "i:bulb" },
  party: { th: "ฉลอง (พลุกระดาษ)", en: "Party (confetti)", icon: "i:confetti" },
};
export type NotifTone = "info" | "good" | "warn" | "bad";
export const NOTIF_TONES: Record<NotifTone, { th: string; en: string; color: string; soft: string }> = {
  info: { th: "ทั่วไป", en: "Info", color: "#2563eb", soft: "#eff6ff" },
  good: { th: "ดี / เสร็จ", en: "Good / done", color: "#16a34a", soft: "#f0fdf4" },
  warn: { th: "ระวัง", en: "Warning", color: "#d97706", soft: "#fffbeb" },
  bad: { th: "ด่วน / ผิดปกติ", en: "Urgent", color: "#dc2626", soft: "#fef2f2" },
};
export type NotifButton = "open" | "ack" | "copy";
export const NOTIF_BUTTONS: Record<NotifButton, { th: string; en: string; icon: string }> = {
  open: { th: "เปิดเอกสาร", en: "Open", icon: "i:external-link" },
  ack: { th: "รับทราบ", en: "Got it", icon: "i:check" },
  copy: { th: "คัดลอกเลขที่", en: "Copy no.", icon: "i:copy" },
};

/** ตั้งต่อกฎ (ป๊อปตั้งค่าแจ้งเตือน) */
export type EvAppSpec = { anim: NotifAnim; tone: NotifTone; icon?: string; popup: boolean; sound: boolean; buttons: NotifButton[] };
export const DEFAULT_APP: EvAppSpec = { anim: "pop", tone: "info", popup: false, sound: false, buttons: ["open", "ack", "copy"] };

/** ที่เก็บในแถวแจ้งเตือน */
export type NotifStyle = {
  text: string; font?: string; icon?: string; anim: NotifAnim; tone: NotifTone;
  images?: string[]; round?: boolean; imgMode?: "thumb" | "big" | "gallery";
  popup?: boolean; sound?: boolean; buttons: NotifButton[]; copy?: string;
  /** GIF ขยับ (รอบ 6) — ลิงก์ (/api/r2-image?key=… หรือ https) */
  gif?: string;
};

const ICON_RE = /^(i:[a-z0-9-]{1,48}(#[0-9a-fA-F]{6})?|a:[a-z0-9-]{1,60})$/;
const KEY_RE = /^[\w\-./%()]{1,300}$/;
const pick = <K extends string>(v: unknown, rec: Record<K, unknown>, d: K): K => (typeof v === "string" && v in rec ? (v as K) : d);
const buttons = (v: unknown, d: NotifButton[]): NotifButton[] => (Array.isArray(v) ? v.filter((b): b is NotifButton => typeof b === "string" && b in NOTIF_BUTTONS).filter((b, i, a) => a.indexOf(b) === i) : d);

export function cleanAppSpec(v: unknown): EvAppSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  return {
    anim: pick(o.anim, NOTIF_ANIMS, "pop"), tone: pick(o.tone, NOTIF_TONES, "info"),
    ...(typeof o.icon === "string" && ICON_RE.test(o.icon) ? { icon: o.icon } : {}),
    popup: o.popup === true, sound: o.sound === true, buttons: buttons(o.buttons, DEFAULT_APP.buttons),
  };
}

export function cleanNotifStyle(v: unknown): NotifStyle | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.text !== "string") return null;
  const images = Array.isArray(o.images) ? o.images.filter((k): k is string => typeof k === "string" && KEY_RE.test(k)).slice(0, 4) : [];
  return {
    text: o.text.slice(0, 4000), ...(isMsgFont(o.font) ? { font: o.font } : {}),
    ...(typeof o.icon === "string" && ICON_RE.test(o.icon) ? { icon: o.icon } : {}),
    anim: pick(o.anim, NOTIF_ANIMS, "none"), tone: pick(o.tone, NOTIF_TONES, "info"),
    ...(images.length ? { images, round: o.round !== false, imgMode: o.imgMode === "big" || o.imgMode === "gallery" ? o.imgMode : "thumb" } : {}),
    ...(o.popup === true ? { popup: true } : {}), ...(o.sound === true ? { sound: true } : {}),
    buttons: buttons(o.buttons, []), ...(typeof o.gif === "string" && /^(https:\/\/|\/api\/r2-image\?)[^\s"'<>]{1,600}$/.test(o.gif) ? { gif: o.gif } : {}), ...(typeof o.copy === "string" && o.copy.trim() ? { copy: o.copy.trim().slice(0, 80) } : {}),
  };
}

/** CSS แอนิเมชันเข้า (ใช้ทั้งกระดิ่ง/การ์ดมุมจอ/ทีวี) — ชื่อคลาส notif-anim-<anim> */
export const NOTIF_ANIM_CSS = `
@keyframes notifPop{0%{transform:scale(.8);opacity:0}60%{transform:scale(1.04);opacity:1}100%{transform:scale(1)}}
@keyframes notifSlide{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
@keyframes notifShake{0%,100%{transform:none}20%{transform:translateX(-6px) rotate(-1deg)}40%{transform:translateX(6px) rotate(1deg)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
@keyframes notifBlink{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes notifConfetti{0%{transform:translate(0,0) rotate(0);opacity:1}100%{transform:translate(var(--dx),var(--dy)) rotate(var(--rot));opacity:0}}
.notif-anim-pop{animation:notifPop .45s ease-out}
.notif-anim-slide{animation:notifSlide .4s ease-out}
.notif-anim-shake{animation:notifShake .6s ease-in-out 2}
.notif-anim-blink{animation:notifBlink .8s ease-in-out 3}
.notif-anim-party{animation:notifPop .45s ease-out}
@media (prefers-reduced-motion:reduce){[class*=notif-anim-],.notif-confetti i{animation:none!important}}
`;
/** พลุกระดาษ: ตำแหน่ง/สีของแต่ละชิ้น (คงที่ต่อ seed — วาดซ้ำได้เหมือนเดิม) */
export function confettiPieces(n = 18, seed = 7): { dx: number; dy: number; rot: number; color: string; delay: number }[] {
  const colors = ["#f59e0b", "#ef4444", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];
  let s = seed;
  const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  return Array.from({ length: n }, (_, i) => ({ dx: Math.round((r() - 0.5) * 220), dy: Math.round(-40 - r() * 110), rot: Math.round(r() * 540), color: colors[i % colors.length], delay: Math.round(r() * 150) }));
}
