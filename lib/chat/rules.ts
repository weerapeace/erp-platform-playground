/**
 * ห้องแชทรวม — กติกาล้วน (ไม่มี I/O · ใช้ได้ทั้งหน้าเว็บและเซิร์ฟเวอร์ · เทสต์ lib/__tests__/chat-rules.test.ts)
 *   - ข้อมูลช่องทาง (ชื่อ · ไอคอน · ความยาวข้อความ · ช่วงเวลาตอบ) — ตัวเลขจากคู่มือทางการ ดู docs/chat-inbox.md
 *   - LINE ตอบฟรีได้ไหม (โทเคนตอบกลับใช้ได้ 1 นาที ครั้งเดียว → เผื่อ 10 วิ)
 *   - ข้อความเข้า/ออก → ห้องเปลี่ยนเป็นอะไร · ต้องแจ้งเตือนไหม (แจ้ง 1 ครั้งต่อรอบที่ลูกค้ารอ ไม่ใช่ทุกข้อความ)
 *   - ตัวกรองรายการห้อง · ค่าตั้ง · ข้อความสำเร็จรูป (ใช้ตัวแทนค่าตัวแปรกลาง renderCaption)
 */
import { renderCaption, type CaptionVars } from "@/lib/caption-template";
import {
  CHAT_CHANNELS, CHAT_TAG_COLORS, isShopChatChannel,
  type ChatAttachment, type ChatAutoReply, type ChatAutoRule, type ChatChannel, type ChatQuickReply, type ChatSettings, type ChatStatus,
  type ChatTagColor, type ChatTagDef, type ShopChatChannel,
} from "./types";

export type ChatChannelInfo = {
  label: string;
  /** code ที่ PlatformIcon / platformColor รู้จัก */
  platformCode: string;
  /** ความยาวข้อความสูงสุดที่ช่องทางรับ */
  maxText: number;
  /** ตอบได้ภายในกี่ ms หลังลูกค้าทักล่าสุด (null = ไม่จำกัด) */
  replyWindowMs: number | null;
};

const HOUR = 3600_000;

export const CHAT_CHANNEL_INFO: Record<ChatChannel, ChatChannelInfo> = {
  line: { label: "LINE", platformCode: "line_oa", maxText: 5000, replyWindowMs: null },
  lazada: { label: "Lazada", platformCode: "lazada", maxText: 2000, replyWindowMs: null },
  shopee: { label: "Shopee", platformCode: "shopee", maxText: 2000, replyWindowMs: null },
  tiktok: { label: "TikTok Shop", platformCode: "tiktok", maxText: 2000, replyWindowMs: 7 * 24 * HOUR },
  facebook: { label: "Facebook", platformCode: "facebook", maxText: 2000, replyWindowMs: 24 * HOUR },
  instagram: { label: "Instagram", platformCode: "instagram", maxText: 1000, replyWindowMs: 24 * HOUR },
};

export const isChatChannel = (v: unknown): v is ChatChannel => typeof v === "string" && (CHAT_CHANNELS as readonly string[]).includes(v);

// ---------------------------------------------------------------- LINE: ตอบฟรี vs push

/** โทเคนตอบกลับของ LINE ใช้ได้ 1 นาทีหลังได้รับ (ครั้งเดียว) — เผื่อเวลาส่ง 10 วินาที */
export const LINE_REPLY_TOKEN_MS = 50_000;

/** ตอบฟรีได้ไหม = มีโทเคนที่ยังไม่ใช้ และได้มาไม่เกิน 50 วินาที */
export function lineCanReplyFree(tokenAt: string | null | undefined, hasToken: boolean, now = Date.now()): boolean {
  if (!hasToken || !tokenAt) return false;
  const t = Date.parse(tokenAt);
  return Number.isFinite(t) && now - t >= 0 && now - t < LINE_REPLY_TOKEN_MS;
}

/** เหลือกี่วินาทีที่ยังตอบฟรีได้ (0 = หมดแล้ว) */
export function lineFreeSecondsLeft(tokenAt: string | null | undefined, hasToken: boolean, now = Date.now()): number {
  if (!lineCanReplyFree(tokenAt, hasToken, now)) return 0;
  return Math.max(0, Math.ceil((LINE_REPLY_TOKEN_MS - (now - Date.parse(String(tokenAt)))) / 1000));
}

// ---------------------------------------------------------------- ช่วงเวลาตอบ

export type ReplyWindow = { state: "none" | "open" | "closing" | "closed"; minutesLeft: number | null };

/** ช่วงเวลาที่ยังตอบได้ (ป้ายเตือนในหน้าแชท) — closing = เหลือไม่ถึง 2 ชม. */
export function replyWindowState(replyUntil: string | null | undefined, now = Date.now()): ReplyWindow {
  if (!replyUntil) return { state: "none", minutesLeft: null };
  const t = Date.parse(replyUntil);
  if (!Number.isFinite(t)) return { state: "none", minutesLeft: null };
  const left = Math.floor((t - now) / 60_000);
  if (left <= 0) return { state: "closed", minutesLeft: 0 };
  return { state: left < 120 ? "closing" : "open", minutesLeft: left };
}

/** ตอบได้ถึงเมื่อไหร่ หลังลูกค้าทักเวลา at (null = ไม่จำกัด) */
export function replyUntilFor(channel: ChatChannel, at: string): string | null {
  const w = CHAT_CHANNEL_INFO[channel].replyWindowMs;
  const t = Date.parse(at);
  return w && Number.isFinite(t) ? new Date(t + w).toISOString() : null;
}

// ---------------------------------------------------------------- ข้อความ

/** ข้อความย่อในรายการห้อง */
export function chatPreview(text: string | null | undefined, attachments: ChatAttachment[] = []): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (t) return t.slice(0, 80);
  const a = attachments[0];
  if (!a) return "";
  switch (a.kind) {
    case "image": return "[รูปภาพ]";
    case "product": return `[สินค้า] ${a.name}`.slice(0, 80);
    case "sticker": return "[สติกเกอร์]";
    case "video": return "[วิดีโอ]";
    case "audio": return "[ข้อความเสียง]";
    case "file": return `[ไฟล์] ${a.label ?? ""}`.trim().slice(0, 80);
    case "location": return `[ตำแหน่ง] ${a.label ?? ""}`.trim().slice(0, 80);
    case "order": return `[ออเดอร์] ${a.order_no}`.slice(0, 80);
  }
}

/** ข้อความยาวเกินที่ช่องทางรับไหม — คืนข้อความเตือนภาษาคน หรือ null */
export function chatTextError(channel: ChatChannel, text: string): string | null {
  const max = CHAT_CHANNEL_INFO[channel].maxText;
  const n = [...text].length;
  return n > max ? `ข้อความยาวเกิน ${max.toLocaleString("th-TH")} ตัวอักษร (ตอนนี้ ${n.toLocaleString("th-TH")}) — ${CHAT_CHANNEL_INFO[channel].label} ไม่รับ` : null;
}

/** รูปสติกเกอร์ LINE (CDN สาธารณะของ LINE) */
export function lineStickerUrl(stickerId: string | null | undefined): string | null {
  return stickerId && /^\d{1,20}$/.test(stickerId) ? `https://stickershop.line-scdn.net/stickershop/v1/sticker/${stickerId}/android/sticker.png` : null;
}

/** รูปสติกเกอร์ที่จะโชว์: LINE = จากรหัส · ร้านค้าออนไลน์ = ลิงก์ https ที่แพลตฟอร์มให้มา */
export function stickerImageUrl(a: { sticker_id?: string | null; url?: string | null }): string | null {
  if (typeof a.url === "string" && /^https:\/\/[^\s"'<>]+$/.test(a.url) && a.url.length <= 1000) return a.url;
  return lineStickerUrl(a.sticker_id ?? null);
}

// ---------------------------------------------------------------- สถานะห้องเมื่อมีข้อความเข้า/ออก

export type ConvState = {
  status: ChatStatus;
  last_message_at: string | null;
  last_direction: "in" | "out" | null;
  waiting_since: string | null;
  unread_count: number;
};

export type ConvPatch = Partial<ConvState> & { last_preview?: string; reply_until?: string | null };

/**
 * ลูกค้าส่งข้อความมา → ห้องเปลี่ยนอย่างไร + ต้องแจ้งเตือนไหม
 * - แจ้งเตือนเฉพาะ "เริ่มรอ" (ก่อนหน้านี้ตอบแล้ว / ห้องใหม่ / ห้องที่จบไปแล้ว) — ลูกค้าส่งรัว ๆ ไม่เด้งซ้ำ
 * - ข้อความเก่าที่มาช้า (LINE ส่งซ้ำ/สลับลำดับ) ไม่ทับข้อความล่าสุด และไม่ทำให้ห้องที่ตอบแล้วกลับเป็น "รอ"
 */
export function inboundPatch(prev: ConvState | null, at: string, preview: string, channel: ChatChannel): { patch: ConvPatch; notify: boolean } {
  const newer = !prev?.last_message_at || Date.parse(at) >= Date.parse(prev.last_message_at);
  const unread = (prev?.unread_count ?? 0) + 1;
  if (!newer) return { patch: { unread_count: unread }, notify: false };
  const wasWaiting = !!prev?.waiting_since && prev.status === "open";
  return {
    patch: {
      status: "open",
      last_message_at: at,
      last_preview: preview,
      last_direction: "in",
      waiting_since: wasWaiting ? prev!.waiting_since : at,
      unread_count: unread,
      reply_until: replyUntilFor(channel, at),
    },
    notify: !wasWaiting,
  };
}

/** เราส่งข้อความสำเร็จ → ห้องเป็น "ตอบแล้ว" */
export function outboundPatch(at: string, preview: string): ConvPatch {
  return { last_message_at: at, last_preview: preview, last_direction: "out", waiting_since: null, unread_count: 0 };
}

/**
 * (ร้านค้าออนไลน์) ข้อความที่ร้านตอบเองนอก ERP (แอป Shopee / Seller Centre / BigSeller) ที่ดึงมาได้
 * ใหม่กว่าข้อความล่าสุดในห้อง = ห้องเป็น "ตอบแล้ว" · เก่ากว่า (ดึงย้อนหลัง) = ไม่เปลี่ยนสถานะห้อง
 */
export function pulledOutboundPatch(prev: Pick<ConvState, "last_message_at"> | null, at: string, preview: string): ConvPatch | null {
  const newer = !prev?.last_message_at || Date.parse(at) >= Date.parse(prev.last_message_at);
  return newer ? outboundPatch(at, preview) : null;
}

/** ข้อความที่ดึงมาเก่ากว่านี้ไม่เด้งกระดิ่ง (เช่น ตอนเปิดรับร้านครั้งแรก ดึงย้อนหลังมาหลายวัน) */
export const PULL_NOTIFY_MAX_AGE_MS = 30 * 60_000;
export const isFreshForNotify = (sentAt: string, now = Date.now()) => {
  const t = Date.parse(sentAt);
  return Number.isFinite(t) && now - t <= PULL_NOTIFY_MAX_AGE_MS;
};

/** ห้องนี้ยังไม่มีใครตอบไหม */
export const isUnanswered = (c: { status: ChatStatus; waiting_since: string | null }) => c.status === "open" && !!c.waiting_since;

/** ป้าย "รอมานานเท่าไหร่" */
export function waitingText(since: string | null | undefined, now = Date.now()): string {
  if (!since) return "";
  const m = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  if (m < 1) return "เพิ่งทัก";
  if (m < 60) return `รอ ${m} นาที`;
  const h = Math.floor(m / 60);
  if (h < 24) return `รอ ${h} ชม.`;
  return `รอ ${Math.floor(h / 24)} วัน`;
}

// ---------------------------------------------------------------- ตัวกรองรายการห้อง

export type ChatListFilter = {
  channel: ChatChannel | null;
  brand: string | null;
  status: ChatStatus | "all";
  unanswered: boolean;
  mine: boolean;
  q: string;
  limit: number;
  /** กรองตามป้าย (key) */
  tag: string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export function parseChatFilter(sp: URLSearchParams): ChatListFilter {
  const ch = sp.get("channel");
  const st = sp.get("status");
  const brand = sp.get("brand");
  const limit = Number(sp.get("limit"));
  return {
    channel: isChatChannel(ch) ? ch : null,
    brand: isUuid(brand) ? brand : null,
    status: st === "done" || st === "all" ? st : "open",
    unanswered: sp.get("unanswered") === "1",
    mine: sp.get("mine") === "1",
    // ตัดอักขระที่มีความหมายพิเศษในตัวกรอง PostgREST (, ( ) * %) ออก
    q: (sp.get("q") ?? "").replace(/[,()*%\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60),
    limit: Number.isFinite(limit) && limit >= 1 ? Math.min(100, Math.floor(limit)) : 60,
    tag: isTagKey(sp.get("tag")) ? sp.get("tag") : null,
  };
}

// ---------------------------------------------------------------- ป้ายลูกค้า

/** ป้ายที่ระบบติดเอง: ใหม่ = ยังไม่พบออเดอร์ของลูกค้าคนนี้ · เก่า = พบออเดอร์แล้ว (สร้างจากแชท / ชื่อผู้ซื้อตรงกัน) */
export const AUTO_TAG_NEW = "@new";
export const AUTO_TAG_RETURNING = "@returning";
export const AUTO_TAGS: Record<string, { label: string; color: ChatTagColor }> = {
  [AUTO_TAG_NEW]: { label: "ลูกค้าใหม่", color: "blue" },
  [AUTO_TAG_RETURNING]: { label: "ลูกค้าเก่า", color: "green" },
};
export const isAutoTag = (k: string) => k in AUTO_TAGS;

/** key ป้าย: ป้ายระบบ (@new/@returning) หรือ ตัวอักษร/ตัวเลข/ขีด 1-30 ตัว */
export const isTagKey = (v: unknown): v is string => typeof v === "string" && (isAutoTag(v) || /^[a-z0-9_-]{1,30}$/.test(v));

/** ชื่อ + สีของป้าย (ป้ายที่ถูกลบออกจากค่าตั้งแล้ว = null ไม่โชว์) */
export function tagView(key: string, defs: ChatTagDef[]): { label: string; color: ChatTagColor } | null {
  if (AUTO_TAGS[key]) return AUTO_TAGS[key];
  const d = defs.find((x) => x.key === key);
  return d ? { label: d.label, color: d.color } : null;
}

/** ป้ายของห้องหลังเพิ่ม/เอาออก (ป้ายระบบมีได้ตัวเดียว · ไม่ซ้ำ · ไม่เกิน 20 ป้าย) */
export function applyTagOp(tags: string[], op: { add?: string[]; remove?: string[] }): string[] {
  const remove = new Set(op.remove ?? []);
  let out = tags.filter((t) => !remove.has(t));
  for (const t of op.add ?? []) {
    if (!isTagKey(t) || out.includes(t)) continue;
    if (isAutoTag(t)) out = out.filter((x) => !isAutoTag(x));   // ใหม่ ↔ เก่า สลับกัน
    out.push(t);
  }
  const auto = out.filter(isAutoTag);
  return [...auto, ...out.filter((t) => !isAutoTag(t))].slice(0, 20);
}

/** พบออเดอร์ของลูกค้าแล้ว → "ลูกค้าใหม่" เป็น "ลูกค้าเก่า" (ไม่มีป้ายระบบเลย = ใส่ลูกค้าเก่า) · ไม่เปลี่ยน = null */
export function markReturning(tags: string[]): string[] | null {
  if (tags.includes(AUTO_TAG_RETURNING)) return null;
  return applyTagOp(tags, { add: [AUTO_TAG_RETURNING] });
}

/** ป้ายที่ส่งมาจากหน้าเว็บ (ตั้งทั้งชุด) — ตัดค่าแปลก */
export const cleanConvTags = (raw: unknown): string[] => applyTagOp([], { add: Array.isArray(raw) ? raw.filter(isTagKey) : [] });

// ---------------------------------------------------------------- ตอบอัตโนมัติตามคีย์เวิร์ด

export const DEFAULT_AUTO_REPLY: ChatAutoReply = { mode: "off", off_hours_only: true, off_start: "18:00", off_end: "09:00", cooldown_min: 120, rules: [] };
/** ช่องทางที่กฎใหม่ใช้เป็นค่าเริ่ม (ร้านค้าออนไลน์มีตอบอัตโนมัติของแพลตฟอร์มเองอยู่แล้ว — ติ๊กเพิ่มเองได้) */
export const AUTO_REPLY_DEFAULT_CHANNELS: ChatChannel[] = ["line", "facebook", "instagram"];
/** ตอบเฉพาะข้อความที่เพิ่งเข้า (ดึงข้อความเก่าย้อนหลังจากร้านค้า = ไม่ตอบ) */
export const AUTO_REPLY_FRESH_MS = 10 * 60_000;

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** เวลาไทยตอนนี้อยู่ในช่วง "นอกเวลาทำการ" ไหม (start → end ข้ามเที่ยงคืนได้ · start = end = ทั้งวัน) */
export function inOffHours(now: Date, start: string, end: string): boolean {
  const th = new Date(now.getTime() + 7 * HOUR);   // เวลาไทย UTC+7 (ไม่มีเวลาออมแสง)
  const m = th.getUTCHours() * 60 + th.getUTCMinutes();
  const s = minutesOf(start), e = minutesOf(end);
  if (s === e) return true;
  return s < e ? m >= s && m < e : m >= s || m < e;
}

/** ทำข้อความให้เทียบง่าย (ตัวเล็ก · ช่องว่างเดียว) */
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** กฎที่ตรงกับข้อความนี้ (ข้อแรกที่ตรง) — กฎปิด/ช่องทางไม่ตรง/แบรนด์ไม่ตรง = ข้าม */
export function matchAutoRule(text: string | null | undefined, rules: ChatAutoRule[], ctx: { channel: ChatChannel; brandId: string | null }): ChatAutoRule | null {
  const t = norm(text ?? "");
  if (!t) return null;
  for (const r of rules) {
    if (!r.enabled || !r.channels.includes(ctx.channel)) continue;
    if (r.brand_id && r.brand_id !== ctx.brandId) continue;
    if (r.keywords.some((k) => { const kk = norm(k); return kk && t.includes(kk); })) return r;
  }
  return null;
}

export type AutoReplyDecision =
  | { act: false; why: "off" | "not_text" | "stale" | "office_hours" | "no_rule" | "cooldown" }
  | { act: true; rule: ChatAutoRule; trial: boolean };

/**
 * ข้อความลูกค้าเข้ามา → ตอบอัตโนมัติไหม
 * lastAutoAt = เวลาที่บอทตอบห้องนี้ครั้งล่าสุด (meta.auto_reply_at)
 */
export function autoReplyDecision(
  cfg: ChatAutoReply,
  msg: { text: string | null; sentAt: string; channel: ChatChannel; brandId: string | null },
  lastAutoAt: string | null | undefined,
  now = new Date(),
): AutoReplyDecision {
  if (cfg.mode === "off") return { act: false, why: "off" };
  if (!msg.text?.trim()) return { act: false, why: "not_text" };
  const at = Date.parse(msg.sentAt);
  if (!Number.isFinite(at) || now.getTime() - at > AUTO_REPLY_FRESH_MS) return { act: false, why: "stale" };
  if (cfg.off_hours_only && !inOffHours(now, cfg.off_start, cfg.off_end)) return { act: false, why: "office_hours" };
  const rule = matchAutoRule(msg.text, cfg.rules, { channel: msg.channel, brandId: msg.brandId });
  if (!rule) return { act: false, why: "no_rule" };
  const last = Date.parse(lastAutoAt ?? "");
  if (Number.isFinite(last) && now.getTime() - last < cfg.cooldown_min * 60_000) return { act: false, why: "cooldown" };
  return { act: true, rule, trial: cfg.mode === "trial" };
}

function cleanAutoReply(raw: unknown): ChatAutoReply {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rules: ChatAutoRule[] = [];
  const seen = new Set<string>();
  for (const [i, v] of (Array.isArray(r.rules) ? r.rules : []).slice(0, 100).entries()) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const keywords = [...new Set((Array.isArray(o.keywords) ? o.keywords : String(o.keywords ?? "").split(","))
      .map((k) => String(k).trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
    const reply = String(o.reply ?? "").trim().slice(0, 1000);
    if (!keywords.length || !reply) continue;
    let id = /^[A-Za-z0-9_-]{1,40}$/.test(String(o.id ?? "")) ? String(o.id) : `ar${i + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    const channels = (Array.isArray(o.channels) ? o.channels : []).filter(isChatChannel);
    rules.push({ id, keywords, reply, channels: channels.length ? [...new Set(channels)] : AUTO_REPLY_DEFAULT_CHANNELS, brand_id: isUuid(o.brand_id) ? o.brand_id : null, enabled: o.enabled !== false });
  }
  const cd = Number(r.cooldown_min);
  return {
    mode: r.mode === "trial" || r.mode === "on" ? r.mode : "off",
    off_hours_only: r.off_hours_only !== false,
    off_start: HHMM_RE.test(String(r.off_start)) ? String(r.off_start) : DEFAULT_AUTO_REPLY.off_start,
    off_end: HHMM_RE.test(String(r.off_end)) ? String(r.off_end) : DEFAULT_AUTO_REPLY.off_end,
    cooldown_min: Number.isFinite(cd) ? Math.min(24 * 60, Math.max(5, Math.round(cd))) : DEFAULT_AUTO_REPLY.cooldown_min,
    rules,
  };
}

// ---------------------------------------------------------------- แจ้งเลขพัสดุทางแชท

export const TRACKING_TEMPLATE_DEFAULT = "แจ้งเลขพัสดุค่ะ {customer}\nออเดอร์ {order_no}\n{carrier} เลขพัสดุ {tracking}\nติดตามพัสดุ: {track_url}";
export const TRACKING_VARS = [
  { key: "customer", label: "ชื่อลูกค้า" }, { key: "order_no", label: "เลขออเดอร์" }, { key: "carrier", label: "ขนส่ง" },
  { key: "tracking", label: "เลขพัสดุ" }, { key: "track_url", label: "ลิงก์ติดตาม" },
] as const;

/** ประกอบข้อความแจ้งเลขพัสดุ — บรรทัดที่ตัวแปรว่างหมดตัดทิ้ง (เช่น ไม่มีลิงก์ติดตาม) */
export function renderTrackingMessage(template: string | null | undefined, v: { customer?: string | null; order_no?: string | null; carrier?: string | null; tracking?: string | null; track_url?: string | null }): string {
  const map: Record<string, string> = {
    customer: (v.customer ?? "").trim() || "คุณลูกค้า", order_no: (v.order_no ?? "").trim(), carrier: (v.carrier ?? "").trim(),
    tracking: (v.tracking ?? "").trim(), track_url: (v.track_url ?? "").trim(),
  };
  const out: string[] = [];
  for (const line of (template?.trim() || TRACKING_TEMPLATE_DEFAULT).split("\n")) {
    const refs = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => k in map);
    if (refs.length > 0 && refs.every((k) => !map[k])) continue;
    out.push(line.replace(/\{(\w+)\}/g, (all, k: string) => (k in map ? map[k] : all)));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export type TrackingNoticeStatus = "pending" | "sent" | "failed" | "skipped";
export type TrackingNotice = {
  status: TrackingNoticeStatus; tracking_no?: string | null; carrier?: string | null; queued_at?: string | null;
  done_at?: string | null; by?: string | null; error?: string | null; via?: string | null;
};
export const TRACKING_NOTICE_LABEL: Record<TrackingNoticeStatus, string> = {
  pending: "รอส่งเลขพัสดุ", sent: "แจ้งเลขพัสดุแล้ว", failed: "ส่งเลขพัสดุไม่สำเร็จ", skipped: "ไม่ส่งเลขพัสดุ",
};

/** ชื่อขนส่งในออเดอร์ (ป้ายจากผู้ให้บริการขนส่ง) → key ขนส่งของ lib/parcel-tracking (ไว้สร้างลิงก์ติดตาม) */
export function carrierKeyOf(label: string | null | undefined): string {
  const s = (label ?? "").toLowerCase();
  if (s.includes("flash")) return "flash";
  if (/kerry|kex/.test(s)) return "kerry";
  if (/j\s*&\s*t|jnt/.test(s)) return "jt";
  if (/ไปรษณีย์|thailand ?post|thaipost|\bems\b/.test(s)) return "thaipost";
  if (s.includes("ninja")) return "ninjavan";
  if (/\bbest\b/.test(s)) return "best";
  if (/\bscg\b/.test(s)) return "scg";
  if (/\bdhl\b/.test(s)) return "dhl";
  return "other";
}

/** ช่องทางแชท → ช่องทางสั่งซื้อในฟอร์มสร้างออเดอร์ (MANUAL_CHANNELS ใน lib/order-shipping) */
export const CHAT_TO_ORDER_CHANNEL: Partial<Record<ChatChannel, string>> = { line: "line_oa", facebook: "facebook", instagram: "instagram" };

// ---------------------------------------------------------------- ค่าตั้ง + ข้อความสำเร็จรูป

export const CHAT_SETTINGS_KEY = "chat_settings";
export const EMPTY_CHAT_SETTINGS: ChatSettings = {
  line_bots: {}, quick_replies: [], shops: {}, notify: {}, tags: [], auto_reply: DEFAULT_AUTO_REPLY, tracking_template: "", meta_pages: {},
};
const BOT_KEY_RE = /^[a-z0-9_]{2,24}$/;

/** กุญแจร้านในค่าตั้ง = "<ช่องทาง>:<brand_id>" */
export const shopChatKey = (channel: ShopChatChannel, brandId: string) => `${channel}:${brandId}`;
export function parseShopChatKey(key: string): { channel: ShopChatChannel; brandId: string } | null {
  const i = key.indexOf(":");
  if (i < 0) return null;
  const channel = key.slice(0, i), brandId = key.slice(i + 1);
  return isShopChatChannel(channel) && isUuid(brandId) ? { channel, brandId } : null;
}

/** ช่องทางนี้เด้งกระดิ่งไหม (ไม่ได้ตั้ง = เด้ง) */
export const chatNotifyOn = (s: Pick<ChatSettings, "notify">, channel: ChatChannel) => s.notify?.[channel] !== false;

/** ทำความสะอาดค่าตั้งที่อ่าน/รับมา (ค่าแปลกตัดทิ้ง) */
export function cleanChatSettings(raw: unknown): ChatSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const line_bots: ChatSettings["line_bots"] = {};
  const lb = (r.line_bots && typeof r.line_bots === "object" ? r.line_bots : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(lb)) {
    if (!BOT_KEY_RE.test(k) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    line_bots[k] = { enabled: o.enabled === true, brand_id: isUuid(o.brand_id) ? o.brand_id : null };
  }
  const quick_replies: ChatQuickReply[] = [];
  const seen = new Set<string>();
  for (const [i, v] of (Array.isArray(r.quick_replies) ? r.quick_replies : []).slice(0, 200).entries()) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const label = String(o.label ?? "").trim().slice(0, 40);
    const body = String(o.body ?? "").trim().slice(0, 1000);
    if (!label || !body) continue;
    let id = /^[A-Za-z0-9_-]{1,40}$/.test(String(o.id ?? "")) ? String(o.id) : `qr${i + 1}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    quick_replies.push({ id, label, body, brand_id: isUuid(o.brand_id) ? o.brand_id : null });
  }
  const shops: ChatSettings["shops"] = {};
  const sh = (r.shops && typeof r.shops === "object" ? r.shops : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(sh).slice(0, 100)) {
    if (!parseShopChatKey(k) || !v || typeof v !== "object") continue;
    shops[k] = { enabled: (v as Record<string, unknown>).enabled === true };
  }
  const notify: ChatSettings["notify"] = {};
  const nf = (r.notify && typeof r.notify === "object" ? r.notify : {}) as Record<string, unknown>;
  for (const c of CHAT_CHANNELS) if (nf[c] === false) notify[c] = false;   // เก็บเฉพาะช่องทางที่ปิด (ค่าเริ่ม = เปิด)

  const tags: ChatTagDef[] = [];
  for (const v of (Array.isArray(r.tags) ? r.tags : []).slice(0, 50)) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const key = String(o.key ?? "").trim().toLowerCase();
    const label = String(o.label ?? "").trim().slice(0, 24);
    if (!/^[a-z0-9_-]{1,30}$/.test(key) || !label || tags.some((t) => t.key === key)) continue;
    const color = (CHAT_TAG_COLORS as readonly string[]).includes(String(o.color)) ? (o.color as ChatTagColor) : "slate";
    tags.push({ key, label, color });
  }

  const meta_pages: ChatSettings["meta_pages"] = {};
  const mp = (r.meta_pages && typeof r.meta_pages === "object" ? r.meta_pages : {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(mp).slice(0, 50)) {
    if (!isUuid(k) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    meta_pages[k] = { facebook: o.facebook === true, instagram: o.instagram === true };
  }

  return {
    line_bots, quick_replies, shops, notify, tags,
    auto_reply: cleanAutoReply(r.auto_reply),
    tracking_template: String(r.tracking_template ?? "").trim().slice(0, 1000),
    meta_pages,
  };
}

/** key ป้ายใหม่จากชื่อ (ไม่ซ้ำกับที่มี) */
export function newTagKey(label: string, existing: string[]): string {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "tag";
  let k = base, i = 2;
  while (existing.includes(k)) k = `${base}-${i++}`.slice(0, 30);
  return k;
}

/** ข้อความสำเร็จรูปที่ใช้กับแบรนด์นี้ได้ (ของแบรนด์ก่อน แล้วค่ากลาง) */
export function quickRepliesFor(list: ChatQuickReply[], brandId: string | null | undefined): ChatQuickReply[] {
  const own = brandId ? list.filter((q) => q.brand_id === brandId) : [];
  return [...own, ...list.filter((q) => !q.brand_id)];
}

/** ตัวแปรเพิ่มของแชท (นอกจากตัวแปรแคปชั่นกลาง {product} {sku} {price} {link} …) */
export const CHAT_VARS = [{ key: "customer", label: "ชื่อลูกค้า" }] as const;

/** ประกอบข้อความสำเร็จรูป — {customer} = ชื่อลูกค้า (ไม่มี = "คุณลูกค้า") แล้วส่งต่อให้ตัวแทนค่ากลาง renderCaption */
export function renderQuickReply(body: string, vars: CaptionVars & { customer?: string | null } = {}): string {
  const { customer, ...rest } = vars;
  return renderCaption(body.replace(/\{customer\}/g, (customer ?? "").trim() || "คุณลูกค้า"), rest);
}
