/**
 * /api/meta/webhook — ตัวรับแชทจาก Meta (Facebook Messenger + Instagram DM) → ห้องแชทรวม /chat
 *   ตั้งใน Meta App Dashboard › Webhooks: Callback URL = ลิงก์นี้ · Verify token = ดูที่ตั้งค่าห้องแชท (คิดจาก META_APP_SECRET)
 *   สมัครช่อง: Page = messages, message_echoes, message_reads, messaging_postbacks · Instagram = messages, messaging_postbacks
 *   GET  = Meta ยืนยัน URL (hub.challenge)
 *   POST = ตรวจลายเซ็น X-Hub-Signature-256 ก่อนทุกครั้ง → ตอบ 200 ทันที แล้วบันทึกใน after() (lib/chat/meta-chat)
 *   เพจ/บัญชีที่ยังไม่ติ๊ก "รับแชท" ในตั้งค่าห้องแชท = ไม่บันทึก
 */
import { NextRequest, NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { metaVerifySignature, metaWebhookVerifyToken } from "@/lib/meta-graph";
import { ingestMetaWebhook } from "@/lib/chat/meta-chat";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = new URL(request.url).searchParams;
  const token = await metaWebhookVerifyToken();
  if (sp.get("hub.mode") === "subscribe" && token && sp.get("hub.verify_token") === token) {
    return new NextResponse(sp.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ ok: false, hint: "Meta webhook — ใช้ POST จาก Meta" }, { status: 403 });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const raw = await request.text().catch(() => "");
  if (!(await metaVerifySignature(raw, request.headers.get("x-hub-signature-256")))) {
    return NextResponse.json({ ok: false }, { status: 403 });   // ไม่ใช่ Meta ส่งมา
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  after(() => ingestMetaWebhook(supabaseAdmin(), body).then(() => undefined).catch((e) => console.error("[meta-webhook] chat", e)));
  return NextResponse.json({ ok: true });
}
