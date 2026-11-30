/**
 * ห้องแชทรวม — ตัวต่อ Facebook Messenger + Instagram DM ส่วน "กติกาล้วน" (ไม่มี I/O · เทสต์ lib/__tests__/chat-meta.test.ts)
 *   แปลง webhook ของ Meta (object "page" = Messenger · "instagram" = IG DM) → ข้อความกลาง ChatInbound
 *   ข้อความที่เพจตอบเอง (Business Suite / แอป Messenger / ที่ ERP ส่ง) มาเป็น echo → "out" (ห้องนับว่าตอบแล้ว · ที่ ERP ส่งเองกันซ้ำด้วยรหัสข้อความ)
 *   ส่วนที่คุยกับ Meta จริง (ดึงรูป · ชื่อลูกค้า · ส่ง) อยู่ lib/chat/meta-chat.ts
 */
import type { ChatAttachment, ChatInbound } from "./types";

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

export type MetaChannel = "facebook" | "instagram";

/** กลุ่ม event ต่อบัญชี: Messenger = id เพจ · IG = id บัญชี IG ธุรกิจ */
export type MetaEntry = { channel: MetaChannel; accountId: string; events: Rec[] };

/** แยก webhook เป็นกลุ่มต่อเพจ/บัญชี IG (object อื่น = ไม่ใช่แชท) */
export function parseMetaWebhook(body: unknown): MetaEntry[] {
  const b = (body && typeof body === "object" ? body : {}) as Rec;
  const channel: MetaChannel | null = b.object === "page" ? "facebook" : b.object === "instagram" ? "instagram" : null;
  if (!channel) return [];
  const out: MetaEntry[] = [];
  for (const e of (Array.isArray(b.entry) ? b.entry : []).slice(0, 50) as Rec[]) {
    const accountId = str(e?.id);
    const events = (Array.isArray(e?.messaging) ? e.messaging : []) as Rec[];
    if (accountId && /^\d{5,30}$/.test(accountId) && events.length) out.push({ channel, accountId, events: events.slice(0, 100) });
  }
  return out;
}

export type MetaParsed = { inbound: ChatInbound; imageUrls: string[] };

const ATT_LABEL: Record<string, ChatAttachment["kind"]> = { video: "video", audio: "audio", file: "file", location: "location" };

/**
 * event 1 ตัว → ข้อความกลาง · accountId = id เพจ/บัญชี IG ที่รับ · คืน null = ไม่ใช่ข้อความ (อ่านแล้ว/ส่งถึงแล้ว/ลบ)
 * รูป → imageUrls (ลิงก์ CDN ของ Meta หมดอายุ — ฝั่งเซิร์ฟเวอร์ดึงลง R2 ทันที)
 */
export function metaEventToInbound(ev: Rec, channel: MetaChannel, accountId: string, ownAppId?: string | null): MetaParsed | null {
  const sender = str((ev.sender as Rec | undefined)?.id);
  const recipient = str((ev.recipient as Rec | undefined)?.id);
  const ts = Number(ev.timestamp);
  const sentAt = new Date(Number.isFinite(ts) && ts > 0 ? ts : Date.now()).toISOString();
  const m = ev.message as Rec | undefined;
  const pb = ev.postback as Rec | undefined;

  if (pb) {   // ลูกค้ากดปุ่ม (เช่น เริ่มต้นใช้งาน) = ข้อความจากลูกค้า
    const mid = str(pb.mid) || `pb:${sender}:${ts}`;
    if (!sender || sender === accountId) return null;
    return { inbound: { channel, accountRef: accountId, externalConvId: sender, kind: "message", externalMessageId: mid.slice(0, 120), text: `[กดปุ่ม] ${str(pb.title) || str(pb.payload) || "เริ่มต้นใช้งาน"}`.slice(0, 500), attachments: [], sentAt }, imageUrls: [] };
  }
  if (!m || m.is_deleted === true) return null;
  const mid = str(m.mid);
  if (!mid) return null;
  const echo = m.is_echo === true;
  // สำเนาข้อความที่ ERP ส่งเอง (app_id = แอปเรา) — บันทึกไว้ตอนส่งแล้ว ไม่ต้องบันทึกซ้ำ
  if (echo && ownAppId && str(m.app_id) === ownAppId) return null;
  const customer = echo ? recipient : sender;   // echo = เพจส่ง → ลูกค้าคือผู้รับ
  if (!customer || customer === accountId) return null;

  const imageUrls: string[] = [];
  const attachments: ChatAttachment[] = [];
  for (const a of (Array.isArray(m.attachments) ? m.attachments : []).slice(0, 10) as Rec[]) {
    const type = str(a.type);
    const url = str((a.payload as Rec | undefined)?.url);
    if (type === "image" && url.startsWith("https://")) {
      if (m.sticker_id != null) attachments.push({ kind: "sticker", url });
      else imageUrls.push(url);
    } else if (ATT_LABEL[type]) attachments.push({ kind: ATT_LABEL[type] as "video" | "audio" | "file" | "location", label: str((a.payload as Rec | undefined)?.title) || null });
    else if (type === "share" || type === "ig_reel" || type === "reel" || type === "story_mention") {
      attachments.push({ kind: "file", label: type === "story_mention" ? "แท็กร้านในสตอรี่" : "แชร์โพสต์/คลิป" });
    } else if (type === "fallback" && str((a.payload as Rec | undefined)?.url)) {
      attachments.push({ kind: "file", label: str(a.title) || "ลิงก์" });
    }
  }
  let text = str(m.text).slice(0, 5000) || null;
  if (!text && !attachments.length && !imageUrls.length) text = m.is_unsupported === true ? "[ข้อความชนิดที่ยังแสดงไม่ได้ — เปิดดูในแอป]" : null;
  if (!text && !attachments.length && !imageUrls.length) return null;

  return {
    inbound: {
      channel, accountRef: accountId, externalConvId: customer, kind: "message", externalMessageId: mid.slice(0, 200),
      text, attachments, sentAt, direction: echo ? "out" : "in",
    },
    imageUrls,
  };
}
