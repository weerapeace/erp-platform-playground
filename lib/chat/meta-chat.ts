/**
 * ห้องแชทรวม — ตัวต่อ Facebook Messenger + Instagram DM ส่วนที่คุยกับ Meta จริง (server เท่านั้น)
 *   รับ: webhook /api/meta/webhook → ingestMetaWebhook (เพจ/บัญชี IG ไหนเป็นของแบรนด์ไหน = platform_credentials ของ Facebook ที่เชื่อมไว้แล้ว)
 *        ทำเฉพาะแบรนด์ที่ติ๊ก "รับแชท Facebook / Instagram" ในตั้งค่าห้องแชท · รูปลูกค้าดึงลง R2 ทันที (ลิงก์ Meta หมดอายุ)
 *   ส่ง: Send API ผ่านเพจ (IG = เพจที่ผูกบัญชี IG) · ส่งได้เฉพาะภายใน 24 ชม. หลังลูกค้าทักล่าสุด (กติกา Meta)
 *   กติกาแปลง event = lib/chat/meta.ts (pure) · Graph API = lib/meta-graph
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { decryptSecret } from "@/lib/secret-box";
import { MetaApiError, metaGetFields, metaMarkSeen, metaSendMessage } from "@/lib/meta-graph";
import { replyWindowState } from "./rules";
import { metaEventToInbound, parseMetaWebhook, type MetaChannel } from "./meta";
import { loadChatSettings } from "./settings";
import { ingestInbound, type ConvServerRow, type CustomerProfile } from "./store";
import { storeRemoteImage } from "./shop-common";
import { lineImageUrl } from "./line-server";
import type { ChatChannelAdapter } from "./registry";
import type { ChatAttachment, ChatSendRequest, ChatSendResult } from "./types";

type Admin = ReturnType<typeof supabaseAdmin>;

export type MetaConn = { brandId: string; pageId: string; pageName: string | null; igId: string | null; token: string };

const DEFAULT_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_BASE_URL || "https://erp-platform-playground.vercel.app").replace(/\/$/, "");
let connCache: { at: number; list: MetaConn[] } | null = null;

/** เพจ Facebook ที่เชื่อมไว้ทุกแบรนด์ (token ถอดรหัสแล้ว · จำไว้ 60 วิ) */
export async function loadMetaConns(admin: Admin, fresh = false): Promise<MetaConn[]> {
  if (!fresh && connCache && Date.now() - connCache.at < 60_000) return connCache.list;
  const { data: pf } = await admin.from("erp_platforms").select("id").eq("code", "facebook").maybeSingle();
  const pfId = (pf as { id?: string } | null)?.id;
  if (!pfId) return [];
  const { data } = await admin.from("platform_credentials").select("brand_id, api_key, meta").eq("platform_id", pfId);
  const list: MetaConn[] = [];
  for (const r of (data ?? []) as { brand_id: string; api_key: string | null; meta: Record<string, unknown> | null }[]) {
    const m = r.meta ?? {};
    if (!r.api_key || m.stage !== "connected" || typeof m.page_id !== "string") continue;
    const token = await decryptSecret(r.api_key).catch(() => null);
    if (!token) continue;
    list.push({ brandId: r.brand_id, pageId: m.page_id, pageName: typeof m.page_name === "string" ? m.page_name : null, igId: typeof m.ig_user_id === "string" && m.ig_user_id ? m.ig_user_id : null, token });
  }
  connCache = { at: Date.now(), list };
  return list;
}

const connFor = (conns: MetaConn[], channel: MetaChannel, accountId: string) =>
  conns.find((c) => (channel === "facebook" ? c.pageId === accountId : c.igId === accountId)) ?? null;

/** ชื่อ/รูปลูกค้า (Messenger: ชื่อจริง · IG: ชื่อ/ชื่อผู้ใช้) — ไม่ได้ = null */
async function metaProfile(channel: MetaChannel, userId: string, token: string): Promise<CustomerProfile | null> {
  try {
    const j = await metaGetFields(userId, channel === "facebook" ? "first_name,last_name,profile_pic" : "name,username,profile_pic", token);
    const name = channel === "facebook"
      ? [j.first_name, j.last_name].filter((x) => typeof x === "string" && x).join(" ")
      : String(j.name || j.username || "");
    const pic = String(j.profile_pic ?? "");
    return { name: name.trim().slice(0, 120) || null, avatar: pic.startsWith("https://") ? pic.slice(0, 1000) : null };
  } catch { return null; }
}

/** รับ webhook ของ Meta (เรียกใน after() หลังตอบ 200) — คืนจำนวนข้อความที่บันทึกใหม่ */
export async function ingestMetaWebhook(admin: Admin, body: unknown): Promise<number> {
  const entries = parseMetaWebhook(body);
  if (!entries.length) return 0;
  const [settings, conns] = await Promise.all([loadChatSettings(admin), loadMetaConns(admin)]);
  let saved = 0;
  for (const entry of entries) {
    const conn = connFor(conns, entry.channel, entry.accountId);
    if (!conn || settings.meta_pages[conn.brandId]?.[entry.channel] !== true) continue;   // ไม่รู้จักเพจ / ยังไม่เปิดรับแชท
    for (const ev of entry.events) {
      const p = metaEventToInbound(ev, entry.channel, entry.accountId, (process.env.META_APP_ID ?? "").trim() || null);
      if (!p) continue;
      const imgs: ChatAttachment[] = [];
      for (const url of p.imageUrls) {
        const key = await storeRemoteImage(entry.channel, url);
        if (key) imgs.push({ kind: "image", key });
      }
      p.inbound.attachments = [...imgs, ...p.inbound.attachments];
      if (p.imageUrls.length && !imgs.length && !p.inbound.text) p.inbound.text = "[รูปภาพ — ดึงไม่สำเร็จ เปิดดูในแอป]";
      const customerId = p.inbound.externalConvId;
      const r = await ingestInbound(admin, p.inbound, { brandId: conn.brandId, getProfile: () => metaProfile(entry.channel, customerId, conn.token) })
        .catch((e) => { console.error("[chat/meta] ingest", e instanceof Error ? e.message : e); return null; });
      if (r?.inserted) saved++;
    }
  }
  return saved;
}

/** ข้อผิดพลาดจาก Meta → ภาษาคน */
export function metaSendError(e: unknown): string {
  if (e instanceof MetaApiError) {
    if (e.code === 10 || e.subcode === 2018278 || e.subcode === 2534022) return "เกิน 24 ชม. หลังลูกค้าทักล่าสุด — Meta ไม่ให้ส่ง (คัดลอกไปตอบเองใน Business Suite)";
    if (e.code === 551 || e.subcode === 1545041) return "ลูกค้าคนนี้รับข้อความไม่ได้ตอนนี้ (อาจบล็อกเพจหรือปิดรับข้อความ)";
    if (e.code === 190) return "เพจหลุดการเชื่อมต่อ — กดเชื่อมเพจใหม่ที่ตั้งค่าห้องแชท";
    if (e.code === 200 || e.code === 230 || e.code === 3) return "ยังไม่ได้สิทธิ์ส่งแชท — กด \"ขอสิทธิ์แชท\" ที่ตั้งค่าห้องแชท และรอ Meta อนุมัติแอป";
    if (e.code === 4 || e.code === 613 || e.code === 32) return "ส่งถี่เกินไป — รอสักครู่แล้วลองใหม่";
    return `Meta ไม่รับข้อความ: ${e.message}`.slice(0, 200);
  }
  return "ติดต่อ Meta ไม่ได้ กรุณาลองใหม่";
}

/** ข้อความที่จะส่ง (ข้อความ · รูป · การ์ดสินค้าแบบ generic template) */
function metaMessagesFor(req: ChatSendRequest, origin: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const text = (req.text ?? "").trim();
  if (text) out.push({ text });
  if (req.imageKey) out.push({ attachment: { type: "image", payload: { url: lineImageUrl(origin, req.imageKey), is_reusable: false } } });
  if (req.product) {
    const p = req.product;
    const price = p.price != null && p.price > 0 ? `฿${Number(p.price).toLocaleString("th-TH", { maximumFractionDigits: 2 })}` : "";
    const el: Record<string, unknown> = { title: (p.name || p.code).slice(0, 80), subtitle: [price, p.code].filter(Boolean).join(" · ").slice(0, 80) || " " };
    if (p.image_key) el.image_url = `${lineImageUrl(origin, p.image_key)}&w=800&sq=1`;
    if (p.url && /^https:\/\//.test(p.url)) el.buttons = [{ type: "web_url", url: p.url, title: "ดูสินค้า" }];
    out.push({ attachment: { type: "template", payload: { template_type: "generic", elements: [el] } } });
  }
  return out;
}

async function connOfConv(admin: Admin, conv: ConvServerRow): Promise<MetaConn | null> {
  const conns = await loadMetaConns(admin);
  return connFor(conns, conv.channel as MetaChannel, conv.account_ref);
}

export const metaChatAdapter: ChatChannelAdapter = {
  supports: { image: true, product: true },
  async send(admin, conv, req, ctx): Promise<ChatSendResult> {
    const conn = await connOfConv(admin, conv);
    if (!conn) return { ok: false, via: "api", error: "ยังไม่ได้เชื่อมเพจ Facebook ของแบรนด์นี้ — เชื่อมที่หน้าบัญชีแพลตฟอร์ม" };
    if (replyWindowState(conv.reply_until).state === "closed") return { ok: false, via: "api", error: metaSendError(new MetaApiError("window", 10)) };
    const messages = metaMessagesFor(req, ctx.origin || DEFAULT_ORIGIN);
    if (!messages.length) return { ok: false, via: null, error: "ไม่มีข้อความจะส่ง" };
    let lastId: string | null = null;
    for (const m of messages) {
      try { lastId = (await metaSendMessage(conn.pageId, conn.token, conv.external_id, m)).id ?? lastId; }
      catch (e) { return { ok: false, via: "api", error: metaSendError(e), externalId: lastId }; }
    }
    return { ok: true, via: "api", error: null, externalId: lastId };
  },
  async markRead(admin, conv) {
    if (conv.channel !== "facebook") return;   // IG ไม่มีคำสั่งอ่านแล้วแบบเดียวกัน
    const conn = await connOfConv(admin, conv);
    if (conn) await metaMarkSeen(conn.pageId, conn.token, conv.external_id);
  },
};
