/**
 * /api/voice-assistant/command — ผู้ช่วยเสียง: เข้าใจคำสั่ง (กติกา lib/voice-assistant · คู่มือ docs/voice-assistant.md)
 *
 * GET  → { enabled, listen, commands, can_manage } — ปุ่มไมค์โชว์ไหม (enabled = ฟีเจอร์เปิด + คนนี้ได้รับสิทธิ์ + ไม่เกินงบ) · listen = ใช้ตัวฟังของ OpenAI ได้ไหม
 *        commands = ค่าตั้งรายคำสั่ง (เปิด/โหมด/ตัวอย่าง จากหน้า /admin/voice-assistant) · can_manage = โชว์ปุ่มไปหน้าตั้งค่า
 * POST { text, history?, choices?, path?, page_caps?, dry? } → VoiceReply { say, action, page?, sku?, query?, values?, target?, choiceId? }
 *        page_caps = ตัวทำงานที่หน้าปัจจุบันมี (เช่น search_here จากตารางกลาง) — ชั้น 2 · components/voice-assistant/page-handlers
 *        dry = ลองพูดทดสอบจากหน้าตั้งค่า (หน้าจอไม่ทำตาม · ประวัติติดป้าย dry)
 *
 * - ตัวเข้าใจคำสั่งจริง = ของกลาง lib/voice-assistant-brain-server (แชต LINE ใช้ตัวเดียวกัน)
 * - AI เลือกหน้าได้เฉพาะ "หน้าที่คนนี้เห็นได้" (ของกลาง lib/menu-pages-server — กฎเดียวกับค้นหารวม)
 * - เพิ่ม SKU = แค่ส่งค่าร่างกลับไปเปิดตัวเพิ่ม SKU ของเดิม · การบันทึกจริงผ่าน /api/skus/wizard-create (สิทธิ์ products.create + audit) ตามปกติ
 * - ทุกคำสั่งลง audit (action voice_command) — ใครพูดอะไร ระบบทำอะไรต่อ
 */
import { NextRequest, NextResponse } from "next/server";
import { openAiKey } from "@/lib/ai-caption";
import { aiAvailable } from "@/lib/paid-services-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan } from "@/lib/api-auth";
import { loadMyAccess } from "@/lib/menu-pages-server";
import { loadVoiceSettings, voiceAllowed } from "@/lib/voice-assistant-server";
import { isVoiceGateError, runVoiceCommand } from "@/lib/voice-assistant-brain-server";
import { cleanChoices, cleanHistory, cleanPageCaps, VOICE_LIMITS } from "@/lib/voice-assistant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function currentUser(request: NextRequest) {
  const sb = supabaseFromRequest(request);
  const { data } = await sb.auth.getUser().catch(() => ({ data: { user: null } }));
  return { sb, user: data.user };
}

export async function GET(request: NextRequest) {
  const { user } = await currentUser(request);
  if (!user) return NextResponse.json({ enabled: false, listen: false }, { status: 401 });
  if (!openAiKey()) return NextResponse.json({ enabled: false, listen: false });
  const ctx = { request, userId: user.id };
  const [allowed, on, listen, settings, canManage] = await Promise.all([
    voiceAllowed(request, user.id), aiAvailable("ai.voice_assistant", ctx), aiAvailable("ai.voice_listen", ctx), loadVoiceSettings(), apiCan(request, "admin.paid_services"),
  ]);
  return NextResponse.json({ enabled: allowed && on, listen, commands: settings.commands, can_manage: canManage }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const { sb, user } = await currentUser(request);
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  if (!openAiKey()) return NextResponse.json({ error: "ระบบยังไม่ได้ตั้งรหัส AI (OPENAI_API_KEY)" }, { status: 503 });
  if (!(await voiceAllowed(request, user.id))) return NextResponse.json({ error: "ผู้ดูแลยังไม่ได้เปิดผู้ช่วยเสียงให้บัญชีนี้" }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim().slice(0, VOICE_LIMITS.textChars) : "";
  if (!text) return NextResponse.json({ error: "ยังไม่มีคำสั่ง ลองพูดหรือพิมพ์ใหม่" }, { status: 400 });

  try {
    const [access, settings] = await Promise.all([
      loadMyAccess(sb, user.id).catch(() => ({ can: (k: string | null | undefined) => !k })),
      loadVoiceSettings(),
    ]);
    const reply = await runVoiceCommand({
      userId: user.id, actorName: user.email ?? null, can: access.can, settings, channel: "web", request,
      text, history: cleanHistory(body.history), choices: cleanChoices(body.choices),
      path: typeof body.path === "string" ? body.path.slice(0, 200) : "", pageCaps: cleanPageCaps(body.page_caps), dry: body.dry === true,
    });
    return NextResponse.json(reply, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (isVoiceGateError(e)) return NextResponse.json({ error: (e as Error).message }, { status: 409 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "ผู้ช่วยตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
