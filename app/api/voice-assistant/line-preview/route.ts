/**
 * POST /api/voice-assistant/line-preview { text } — "ลองพิมพ์แบบ LINE" ในหน้าตั้งค่าผู้ช่วย (แท็บ LINE)
 * รันคำสั่งแบบเดียวกับแชต LINE จริง (lib/voice-line-server · สิทธิ์ = บัญชีที่ล็อกอินอยู่) แต่ไม่ส่งอะไรเข้า LINE และไม่จำบทสนทนา
 * คืน { say, messages } — messages = ข้อความ/การ์ดที่บอทจะตอบ (หน้าจอวาดเป็นตัวอย่าง) · ประวัติคำสั่งติดป้าย "ทดสอบ"
 * สิทธิ์ admin.paid_services · เสียค่า AI เท่าคำสั่งจริง 1 ครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { openAiKey } from "@/lib/ai-caption";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadUserAccess } from "@/lib/menu-pages-server";
import { loadVoiceSettings } from "@/lib/voice-assistant-server";
import { isVoiceGateError } from "@/lib/voice-assistant-brain-server";
import { runLineTurn, voiceLineCtx } from "@/lib/voice-line-server";
import { VOICE_LIMITS } from "@/lib/voice-assistant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "admin.paid_services");
  if (denied) return denied;
  if (!openAiKey()) return NextResponse.json({ error: "ระบบยังไม่ได้ตั้งรหัส AI (OPENAI_API_KEY)" }, { status: 503 });
  const { data } = await supabaseFromRequest(request).auth.getUser();
  if (!data.user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { text?: unknown };
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, VOICE_LIMITS.textChars) : "";
  if (!text) return NextResponse.json({ error: "พิมพ์คำสั่งก่อน" }, { status: 400 });
  try {
    const [access, settings] = await Promise.all([loadUserAccess(data.user.id), loadVoiceSettings()]);
    const ctx = voiceLineCtx(supabaseAdmin(), { userId: data.user.id, name: data.user.email ?? "" }, access.can, settings, { dry: true, lineUserId: null });
    const res = await runLineTurn(ctx, { turns: [], pending: null }, { text });
    return NextResponse.json({ say: res.out.say, messages: res.out.messages, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (isVoiceGateError(e)) return NextResponse.json({ error: (e as Error).message }, { status: 409 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "ลองไม่สำเร็จ" }, { status: 502 });
  }
}
