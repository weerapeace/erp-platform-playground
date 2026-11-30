/**
 * /api/chat/settings — ค่าตั้งห้องแชท (ui_config chat_settings · lib/chat/settings)
 *   GET              ข้อความสำเร็จรูป (ทุกคนที่มี chat.view) + บอท LINE ทุกตัว/สถานะ (เฉพาะ chat.settings)
 *   GET ?check=<bot> ดูว่า webhook ของ OA ตอนนี้ชี้ไปไหน — อ่านอย่างเดียว ไม่เปลี่ยนอะไรที่ LINE · chat.settings
 *   PUT { line_bots?, quick_replies?, shops?, notify? }  บันทึก · chat.settings · audit "chat.settings"
 *   shop_status = ร้าน Shopee/Lazada/TikTok ที่เชื่อมไว้ + เปิดรับแชทไหม + ดึงล่าสุดเป็นยังไง (ทุกคนที่ chat.view เห็น — ไม่มีรหัสลับ)
 * เพิ่ม/ลบบอท + ใส่ token/Channel secret = ศูนย์ LINE เดิม (components/line-console) — หน้านี้แค่เลือกว่าบอทไหนรับแชท + แบรนด์
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { isLineBotKey, lineBot, lineBots, loadLineConfig, MAIN_BOT } from "@/lib/line-send";
import { cleanChatSettings } from "@/lib/chat/rules";
import { loadChatSettings, saveChatSettings } from "@/lib/chat/settings";
import { lineWebhookEndpoint } from "@/lib/chat/line-server";
import { listShopChatStatus } from "@/lib/chat/shop-sync";
import { CHAT_CHANNEL_INFO, EMPTY_CHAT_SETTINGS } from "@/lib/chat/rules";
import { CHAT_CHANNELS, type ChatSettings } from "@/lib/chat/types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const AUTO_MODE_LABEL: Record<ChatSettings["auto_reply"]["mode"], string> = { off: "ปิด", trial: "ทดลอง (ไม่ส่งจริง)", on: "เปิดส่งจริง" };
const metaList = (s: ChatSettings) => Object.entries(s.meta_pages)
  .flatMap(([b, v]) => [v.facebook ? `facebook:${b}` : "", v.instagram ? `instagram:${b}` : ""]).filter(Boolean).sort().join(", ");

function appOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
  const proto = request.headers.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}
const webhookUrl = (origin: string, key: string) => `${origin}/api/china-pay/line-webhook${key === MAIN_BOT ? "" : `?bot=${key}`}`;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const canManage = await apiCan(request, "chat.settings");
  const settings = await loadChatSettings(admin);
  const origin = appOrigin(request);

  const check = new URL(request.url).searchParams.get("check");
  if (check) {
    if (!canManage) return NextResponse.json({ error: "ต้องมีสิทธิ์ตั้งค่าแชท (chat.settings)" }, { status: 401, headers: NO_STORE });
    if (check !== MAIN_BOT && !isLineBotKey(check)) return NextResponse.json({ error: "ไม่รู้จักบอทนี้" }, { status: 400, headers: NO_STORE });
    const bot = lineBot(await loadLineConfig(admin), check);
    if (!bot?.token) return NextResponse.json({ error: "บอทนี้ยังไม่มีโทเคน — ใส่ที่ศูนย์ LINE ก่อน" }, { status: 400, headers: NO_STORE });
    const r = await lineWebhookEndpoint(bot.token);
    if (!r.ok) return NextResponse.json({ error: "ถาม LINE ไม่ได้ — โทเคนอาจหมดอายุ" }, { status: 502, headers: NO_STORE });
    const ours = webhookUrl(origin, bot.key);
    return NextResponse.json({ endpoint: r.endpoint, active: r.active, points_here: !!r.endpoint && r.endpoint === ours, ours, error: null }, { headers: NO_STORE });
  }

  let bots: unknown[] = [];
  if (canManage) {
    const cfg = await loadLineConfig(admin);
    bots = lineBots(cfg).map((b) => ({
      key: b.key, label: b.label, is_main: b.isMain, bot_name: b.bot_name, basic_id: b.basic_id,
      has_token: !!b.token,
      has_secret: b.isMain ? !!(process.env.LINE_CHANNEL_SECRET || b.channel_secret) : !!b.channel_secret,
      webhook: webhookUrl(origin, b.key),
      groups: b.isMain ? Object.values(cfg.groups ?? {}).filter(Boolean).length : 0,
    }));
  }
  const shop_status = await listShopChatStatus(admin).catch(() => []);
  return NextResponse.json({
    // คนที่ไม่ได้ตั้งค่า: ไม่ส่งบอท/กฎตอบอัตโนมัติ/เพจ (ส่งเฉพาะที่หน้าแชทต้องใช้ — ข้อความสำเร็จรูป · ป้าย · ข้อความแจ้งเลขพัสดุ)
    settings: canManage ? settings : {
      ...EMPTY_CHAT_SETTINGS, quick_replies: settings.quick_replies, shops: settings.shops, notify: settings.notify,
      tags: settings.tags, tracking_template: settings.tracking_template,
    },
    bots, shop_status, can_manage: canManage, error: null,
  }, { headers: NO_STORE });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.settings"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Partial<Record<keyof ChatSettings, unknown>>;
  const admin = supabaseAdmin();
  const cur = await loadChatSettings(admin);
  // ช่องที่ไม่ได้ส่งมา = คงค่าเดิม
  const pick = <K extends keyof ChatSettings>(k: K) => (body[k] !== undefined ? body[k] : cur[k]);
  const next = cleanChatSettings({
    line_bots: pick("line_bots"), quick_replies: pick("quick_replies"), shops: pick("shops"), notify: pick("notify"),
    tags: pick("tags"), auto_reply: pick("auto_reply"), tracking_template: pick("tracking_template"), meta_pages: pick("meta_pages"),
  });
  const err = await saveChatSettings(admin, next);
  if (err) return NextResponse.json({ error: err }, { status: 500 });

  const onList = (s: typeof cur) => Object.entries(s.line_bots).filter(([, v]) => v.enabled).map(([k, v]) => `${k}${v.brand_id ? `:${v.brand_id}` : ""}`).sort().join(", ");
  const shopList = (x: typeof cur) => Object.entries(x.shops).filter(([, v]) => v.enabled).map(([k]) => k).sort().join(", ");
  const muted = (x: typeof cur) => CHAT_CHANNELS.filter((c) => x.notify[c] === false).map((c) => CHAT_CHANNEL_INFO[c].label).join(", ");
  const changes = [
    ...(shopList(cur) !== shopList(next) ? [{ field: "shops", label: "ร้านที่รับแชท", old: shopList(cur) || "—", new: shopList(next) || "—" }] : []),
    ...(muted(cur) !== muted(next) ? [{ field: "notify", label: "ช่องทางที่ปิดกระดิ่ง", old: muted(cur) || "—", new: muted(next) || "—" }] : []),
    ...(onList(cur) !== onList(next) ? [{ field: "line_bots", label: "บอทที่รับแชท", old: onList(cur) || "—", new: onList(next) || "—" }] : []),
    ...(JSON.stringify(cur.quick_replies) !== JSON.stringify(next.quick_replies) ? [{ field: "quick_replies", label: "ข้อความสำเร็จรูป", old: `${cur.quick_replies.length} ข้อความ`, new: `${next.quick_replies.length} ข้อความ` }] : []),
    ...(JSON.stringify(cur.tags) !== JSON.stringify(next.tags) ? [{ field: "tags", label: "ป้ายลูกค้า", old: cur.tags.map((t) => t.label).join(", ") || "—", new: next.tags.map((t) => t.label).join(", ") || "—" }] : []),
    ...(cur.auto_reply.mode !== next.auto_reply.mode ? [{ field: "auto_reply.mode", label: "ตอบอัตโนมัติ", old: AUTO_MODE_LABEL[cur.auto_reply.mode], new: AUTO_MODE_LABEL[next.auto_reply.mode] }] : []),
    ...(JSON.stringify({ ...cur.auto_reply, mode: 0 }) !== JSON.stringify({ ...next.auto_reply, mode: 0 })
      ? [{ field: "auto_reply.rules", label: "กฎตอบอัตโนมัติ", old: `${cur.auto_reply.rules.length} กฎ`, new: `${next.auto_reply.rules.length} กฎ` }] : []),
    ...(cur.tracking_template !== next.tracking_template ? [{ field: "tracking_template", label: "ข้อความแจ้งเลขพัสดุ", old: cur.tracking_template || "(มาตรฐาน)", new: next.tracking_template || "(มาตรฐาน)" }] : []),
    ...(JSON.stringify(cur.meta_pages) !== JSON.stringify(next.meta_pages) ? [{ field: "meta_pages", label: "เพจ Facebook/IG ที่รับแชท", old: metaList(cur) || "—", new: metaList(next) || "—" }] : []),
  ];
  if (changes.length) await writeAuditFor(request, admin, { action: "chat.settings", entityType: "chat_settings", entityId: null, metadata: { name: "ตั้งค่าห้องแชท", changes } });
  return NextResponse.json({ settings: next, error: null });
}
