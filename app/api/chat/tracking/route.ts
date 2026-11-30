/**
 * /api/chat/tracking — คิวแจ้งเลขพัสดุทางแชท (เจ้าของเลือกแบบ A: ได้เลขแล้ว "รอส่ง" → พนักงานกดส่งเอง · ระบบไม่ส่งเอง)
 *   คิวเกิดจาก trigger ในฐานข้อมูล: ออเดอร์ที่สร้างจากแชท (platform_orders.chat_conversation_id) ได้เลขพัสดุใหม่ → tracking_notice.status = pending
 *   GET  ?status=open (ค่าเริ่ม: รอส่ง + ส่งไม่สำเร็จ) | sent | all  → รายการ + ข้อความที่จะส่ง (คัดลอกไปส่งเองได้) · chat.view
 *   POST { order_id, action:"send" }   ส่งข้อความถึงลูกค้าทางห้องแชทเดิม (ส่งแล้วดึงกลับไม่ได้ — หน้าเว็บถามยืนยันก่อน) · chat.reply · audit
 *        { order_id, action:"skip" }   ไม่ส่ง (เช่น แจ้งลูกค้าเองแล้ว) · { action:"reopen" } กลับเป็นรอส่ง · chat.reply · audit
 *   LINE = นับโควตา OA 1 ข้อความ · Facebook/IG = ส่งได้เฉพาะภายใน 24 ชม. หลังลูกค้าทักล่าสุด
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { trackingOf } from "@/lib/parcel-tracking";
import { carrierKeyOf, isUuid, renderTrackingMessage, replyWindowState, type TrackingNotice } from "@/lib/chat/rules";
import { CONV_SERVER_COLS, recordOutbound, type ConvServerRow } from "@/lib/chat/store";
import { chatAdapter } from "@/lib/chat/registry";
import { loadChatSettings } from "@/lib/chat/settings";
import type { ChatChannel } from "@/lib/chat/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };
const ORDER_COLS = "id, order_no, external_order_id, customer_name, tracking_no, carrier, tracking_notice, chat_conversation_id, created_at";
type OrderRow = { id: string; order_no: string | null; external_order_id: string | null; customer_name: string | null; tracking_no: string | null; carrier: string | null; tracking_notice: TrackingNotice | null; chat_conversation_id: string | null; created_at: string };
type ConvLite = { id: string; channel: ChatChannel; customer_name: string | null; customer_avatar: string | null; brand_id: string | null; reply_until: string | null; brands?: { name?: string } | null };

const messageFor = (tpl: string, o: OrderRow, customer: string | null) => renderTrackingMessage(tpl, {
  customer, order_no: o.order_no || o.external_order_id, carrier: o.carrier, tracking: o.tracking_no,
  track_url: trackingOf(carrierKeyOf(o.carrier), o.tracking_no)?.url ?? null,
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.view"); if (denied) return denied;
  const st = new URL(request.url).searchParams.get("status") ?? "open";
  const admin = supabaseAdmin();
  let q = admin.from("platform_orders").select(ORDER_COLS).not("chat_conversation_id", "is", null).not("tracking_notice", "is", null)
    .order("updated_at", { ascending: false }).limit(100);
  if (st === "open") q = q.in("tracking_notice->>status", ["pending", "failed"]);
  else if (st === "sent") q = q.eq("tracking_notice->>status", "sent");
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], pending: 0, error: "โหลดคิวเลขพัสดุไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  const orders = (data ?? []) as unknown as OrderRow[];
  const convIds = [...new Set(orders.map((o) => o.chat_conversation_id!).filter(Boolean))];
  const { data: cs } = convIds.length
    ? await admin.from("chat_conversations").select("id, channel, customer_name, customer_avatar, brand_id, reply_until, brands(name)").in("id", convIds)
    : { data: [] };
  const convOf = new Map(((cs ?? []) as unknown as ConvLite[]).map((c) => [c.id, c]));
  const tpl = (await loadChatSettings(admin)).tracking_template;
  const { count } = await admin.from("platform_orders").select("id", { count: "exact", head: true })
    .not("chat_conversation_id", "is", null).eq("tracking_notice->>status", "pending");
  return NextResponse.json({
    data: orders.map((o) => {
      const c = convOf.get(o.chat_conversation_id!);
      const win = replyWindowState(c?.reply_until ?? null);
      return {
        order_id: o.id, order_no: o.order_no || o.external_order_id, tracking_no: o.tracking_no, carrier: o.carrier, notice: o.tracking_notice,
        conversation: c ? { id: c.id, channel: c.channel, customer_name: c.customer_name, customer_avatar: c.customer_avatar, brand_name: c.brands?.name ?? null } : null,
        message: messageFor(tpl, o, c?.customer_name ?? o.customer_name),
        // Facebook/IG เกิน 24 ชม. หลังลูกค้าทักล่าสุด = แพลตฟอร์มไม่ให้ส่ง → คัดลอกไปส่งเอง
        window_closed: win.state === "closed",
      };
    }),
    pending: count ?? 0, error: null,
  }, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.reply"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { order_id?: unknown; action?: string };
  if (!isUuid(body.order_id)) return NextResponse.json({ error: "ไม่พบออเดอร์นี้" }, { status: 400 });
  const action = body.action;
  if (action !== "send" && action !== "skip" && action !== "reopen") return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: od } = await admin.from("platform_orders").select(ORDER_COLS).eq("id", body.order_id).maybeSingle();
  const o = od as unknown as OrderRow | null;
  if (!o || !o.chat_conversation_id) return NextResponse.json({ error: "ออเดอร์นี้ไม่ได้สร้างจากห้องแชท" }, { status: 400 });
  const notice: TrackingNotice = o.tracking_notice ?? { status: "pending", tracking_no: o.tracking_no, carrier: o.carrier };
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const orderNo = o.order_no || o.external_order_id;

  if (action === "skip" || action === "reopen") {
    const next: TrackingNotice = { ...notice, status: action === "skip" ? "skipped" : "pending", done_at: action === "skip" ? now : null, by: actor.name, error: null };
    await admin.from("platform_orders").update({ tracking_notice: next }).eq("id", o.id);
    await writeAuditFor(request, admin, {
      action: "chat.tracking_notice", entityType: "platform_order", entityId: o.id,
      metadata: { order_no: orderNo, changes: [{ field: "tracking_notice", label: "แจ้งเลขพัสดุ", old: notice.status, new: next.status }] },
    });
    return NextResponse.json({ ok: true, notice: next, error: null });
  }

  // ---- ส่ง
  if (!o.tracking_no) return NextResponse.json({ error: "ออเดอร์นี้ยังไม่มีเลขพัสดุ" }, { status: 400 });
  if (notice.status === "sent") return NextResponse.json({ error: "ส่งเลขพัสดุนี้ให้ลูกค้าไปแล้ว" }, { status: 409 });
  const { data: cr } = await admin.from("chat_conversations").select(CONV_SERVER_COLS).eq("id", o.chat_conversation_id).maybeSingle();
  const conv = cr as unknown as ConvServerRow | null;
  if (!conv) return NextResponse.json({ error: "ไม่พบห้องแชทของออเดอร์นี้ (อาจถูกลบไปแล้ว)" }, { status: 400 });
  const adapter = chatAdapter(conv.channel);
  if (!adapter) return NextResponse.json({ error: "ช่องทางนี้ยังส่งจาก ERP ไม่ได้ — คัดลอกข้อความไปส่งเอง" }, { status: 400 });

  const text = messageFor((await loadChatSettings(admin)).tracking_template, o, conv.customer_name ?? o.customer_name);
  const result = await adapter.send(admin, conv, { text }, { origin: "" });
  await recordOutbound(admin, conv.id, { text, attachments: [], actorId: actor.id, actorName: actor.name, result });
  const next: TrackingNotice = {
    ...notice, status: result.ok ? "sent" : "failed", done_at: now, by: actor.name, via: result.via, error: result.ok ? null : result.error,
  };
  await admin.from("platform_orders").update({ tracking_notice: next }).eq("id", o.id);
  await writeAuditFor(request, admin, {
    action: "chat.tracking_notice", entityType: "platform_order", entityId: o.id,
    metadata: { order_no: orderNo, channel: conv.channel, ok: result.ok, via: result.via, error: result.ok ? null : result.error, tracking_no: o.tracking_no,
      changes: [{ field: "tracking_notice", label: "แจ้งเลขพัสดุ", old: notice.status, new: next.status }] },
  });
  if (!result.ok) return NextResponse.json({ ok: false, notice: next, error: result.error ?? "ส่งไม่สำเร็จ" }, { status: 502 });
  return NextResponse.json({ ok: true, notice: next, via: result.via, error: null });
}
