/**
 * 🔣 ไอคอนในข้อความแจ้งเตือน (ของกลาง · pure · เจ้าของเลือก 2026-12-13 ข้อ A · C · E · F1 · G)
 *   ข้อความเก็บไอคอนเป็นโทเคน "{i:<key>}" — key = ไอคอนเส้นกลาง (lib/erp-icons ก่อน แล้ว lib/website-icons)
 *   ปลายทางแต่ละช่องทางแปลงเอง:
 *     Discord   → อีโมจิของแอปบอท "<:erp_x:id>" (ฝั่งเซิร์ฟเวอร์ lib/discord-emoji-server — วาด PNG สีเทาแล้วอัปโหลดครั้งแรกที่ใช้)
 *     LINE / อีเมล / ในระบบ / ทีวี → อีโมจิความหมายเดียวกัน (iconEmoji · ตาราง ICON_MEANINGS + EXTRA_EMOJI) — ไม่มีคู่ = ตัดทิ้ง
 *     หน้าจอ (ช่องพิมพ์ · ตัวอย่าง Discord) → วาด <Icon> จริง (components/discord-card-editor)
 *   MSG_ICON_SETS = ชุดเริ่มต้น ~60 ตัว แบ่งหมวด · searchMsgIcons = ค้นทั้งคลังไอคอนกลาง
 *   เทสต์: lib/__tests__/msg-icons.test.ts (ทุก key ในชุดต้องมีจริง + มีอีโมจิคู่)
 */
import { ERP_ICONS, erpIconDef } from "@/lib/erp-icons";
import { SITE_ICONS, siteIconDef } from "@/lib/website-icons";
import { ICON_MEANINGS } from "@/lib/icon-registry";
import { DIVIDER, toDiscordText, toPlainText } from "@/lib/msg-format";

export type MsgIconSet = { key: string; th: string; en: string; icons: string[] };

/** ชุดเริ่มต้น (หมวดตามที่เจ้าของเลือก: เอกสาร · สถานะ · เงิน · คน · เวลา · สินค้า · ทั่วไป) */
export const MSG_ICON_SETS: MsgIconSet[] = [
  { key: "doc", th: "เอกสาร", en: "Documents", icons: ["file-text", "files", "receipt", "file-invoice", "clipboard-list", "notes", "printer", "file-type-pdf", "paperclip"] },
  { key: "status", th: "สถานะ", en: "Status", icons: ["circle-check", "circle-x", "alert-triangle", "hourglass", "bell", "flag", "star", "flame", "bolt", "info-circle", "ban", "check", "x"] },
  { key: "money", th: "เงิน", en: "Money", icons: ["coin", "cash", "cash-banknote", "moneybag", "credit-card", "receipt-2", "calculator", "percentage", "building-bank", "transfer-out"] },
  { key: "people", th: "คน", en: "People", icons: ["user", "users", "user-star", "id", "building", "heart-handshake", "user-check", "phone"] },
  { key: "time", th: "เวลา", en: "Time", icons: ["clock", "calendar", "calendar-event", "alarm", "history"] },
  { key: "goods", th: "สินค้า", en: "Goods", icons: ["package", "truck", "shopping-cart", "building-factory", "building-warehouse", "tag", "box", "scissors", "ruler-measure", "shirt"] },
  { key: "general", th: "ทั่วไป", en: "General", icons: ["link", "external-link", "message-circle", "mail", "map-pin", "photo", "sparkles", "arrows-exchange", "chevron-right", "thumb-up", "eye", "home", "target", "trophy", "gift"] },
];
export const MSG_STARTER_ICONS: string[] = [...new Set(MSG_ICON_SETS.flatMap((s) => s.icons))];

/** ไอคอนที่ไม่มีในตารางความหมาย → อีโมจิที่ใกล้ที่สุด (F1) */
const EXTRA_EMOJI: Record<string, string> = {
  "file-invoice": "🧾", "file-type-pdf": "📄", "receipt-2": "🧾", "percentage": "％", "user-check": "✅", "calendar-event": "📅",
  "box": "📦", "map-pin": "📍", "chevron-right": "▸", "thumb-up": "👍", "check": "✔️", "x": "✖️", "arrows-exchange": "🔄",
  "user-star": "👤", "id": "🪪", "photo": "🖼️", "sparkles": "✨", "external-link": "↗️", "cash": "💵",
};
const BY_ICON: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const x of ICON_MEANINGS) if (!m.has(x.icon)) m.set(x.icon, x.emoji);
  for (const [k, e] of Object.entries(EXTRA_EMOJI)) m.set(k, e);
  return m;
})();
/** อีโมจิแทนไอคอนเส้น (LINE / อีเมล / ในระบบ / ทีวี) — ไม่มีคู่ = "" */
export const iconEmoji = (key: string): string => BY_ICON.get(key) ?? "";

/** มีไอคอนนี้ในคลังกลางไหม */
export const isMsgIcon = (key: string): boolean => /^[a-z0-9-]{1,48}$/.test(key) && !!(erpIconDef(key) ?? siteIconDef(key));
/** เส้น path ของไอคอน (วาดบนจอ / วาด PNG ฝั่งเซิร์ฟเวอร์) */
export const msgIconPaths = (key: string): string[] | null => (erpIconDef(key) ?? siteIconDef(key))?.d ?? null;
export const msgIconLabel = (key: string): string => erpIconDef(key)?.label ?? siteIconDef(key)?.label ?? key;

/** ค้นทั้งคลัง (ชื่อไทย/อังกฤษ/คำค้น) — ชุดเริ่มต้นขึ้นก่อน */
export function searchMsgIcons(q: string, limit = 80): string[] {
  const s = q.trim().toLowerCase();
  if (!s) return MSG_STARTER_ICONS.slice(0, limit);
  const hit = (key: string, label: string, tags = "") => key.includes(s) || label.toLowerCase().includes(s) || tags.toLowerCase().includes(s);
  const out = new Set<string>();
  for (const k of MSG_STARTER_ICONS) if (hit(k, msgIconLabel(k))) out.add(k);
  for (const i of ERP_ICONS) if (hit(i.key, i.label)) out.add(i.key);
  for (const i of SITE_ICONS) if (hit(i.key, i.label, i.tags)) out.add(i.key);
  return [...out].slice(0, limit);
}

// ── โทเคน {i:key} ──
export const ICON_TOKEN_RE = /\{i:([a-z0-9-]{1,48})\}/g;
export const iconToken = (key: string) => `{i:${key}}`;
/** ไอคอนทั้งหมดที่ใช้ในข้อความ (ไม่ซ้ำ · เฉพาะที่มีจริง) */
export const iconsIn = (text: string): string[] => [...new Set([...text.matchAll(ICON_TOKEN_RE)].map((m) => m[1]).filter(isMsgIcon))];
/** แทนโทเคนด้วยฟังก์ชัน (ไม่รู้จัก = ตัดทิ้ง) · เก็บช่องว่างให้สวย */
export function replaceIcons(text: string, fn: (key: string) => string): string {
  return text.replace(ICON_TOKEN_RE, (_, k: string) => (isMsgIcon(k) ? fn(k) : ""));
}
/** อีโมจิที่ข้อความเดิมของระบบใช้ แต่ตารางความหมายไม่มีคู่ตรง */
const EMOJI_TO_ICON_EXTRA: Record<string, string> = { "🆕": "sparkles", "🔗": "link", "📣": "bell", "📥": "package", "📺": "device-tv", "🛍": "shopping-cart", "⏰": "alarm", "⚠": "alert-triangle", "✅": "circle-check", "🔔": "bell", "🖼": "photo", "📅": "calendar", "📸": "photo", "🧪": "flask" };
const EMOJI_TO_ICON: [string, string][] = (() => {
  const m = new Map<string, string>();
  const norm = (e: string) => e.replace(/\uFE0F/g, "");
  for (const [e, k] of Object.entries(EMOJI_TO_ICON_EXTRA)) if (isMsgIcon(k)) m.set(norm(e), k);
  for (const [k, e] of BY_ICON) if (e && !m.has(norm(e)) && isMsgIcon(k)) m.set(norm(e), k);
  return [...m.entries()].sort((a, b) => b[0].length - a[0].length);
})();
/** ข้อความเดิมที่ยังใช้อีโมจิ → โทเคนไอคอนเส้น {i:key} (เปิดช่องพิมพ์กลางแล้วเห็นเป็นไอคอน · ไม่มีคู่ = คงอีโมจิไว้) */
export function emojiToIconTokens(text: string): string {
  let s = text.replace(/\uFE0F/g, "");
  for (const [e, k] of EMOJI_TO_ICON) if (s.includes(e)) s = s.split(e).join(iconToken(k));
  return s;
}
/** LINE / อีเมล / ในระบบ / ทีวี: ไอคอน → อีโมจิ (ไอคอนไม่มีคู่ = ตัดทิ้ง พร้อมช่องว่างหัวบรรทัด) */
export const iconsToEmoji = (text: string): string => replaceIcons(text, iconEmoji).replace(/^ +(?=\S)/gm, "");

// ── จัดข้อความ (ข้อ B · 2026-12-14 กติกาทั้งหมดย้ายไป lib/msg-format: หนา/เอียง/ขีด/สี/ขนาด/กล่องก๊อป ฯลฯ) ──
export const DIVIDER_LINE = DIVIDER;
/** ช่องทางที่ไม่รองรับการแต่ง: ตัดเครื่องหมายทิ้งทั้งหมด · เส้นคั่น = ───── */
export const stripMarks = (text: string): string => toPlainText(text);
/** Discord: markdown ของ Discord (สี/ไฮไลต์/บาง = ตัดทิ้ง · ขนาดทั้งบรรทัด = หัวข้อ) · เส้นคั่น = ━━━ */
export const discordMarks = (text: string): string => toDiscordText(text);
/** ข้อความสำหรับช่องทางที่ไม่ใช่ Discord (ตัดเครื่องหมาย + ไอคอนเป็นอีโมจิ) */
export const plainChannelText = (text: string): string => iconsToEmoji(stripMarks(text));
