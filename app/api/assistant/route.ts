/**
 * 🧠 หน้า "ผู้ช่วยของฉัน" (/account/assistant) — ข้อมูลทั้งหน้าในครั้งเดียว
 *   GET → { memories (ส่วนตัว + ทีม · ใช้อยู่+ปิดไว้), prefs, can_team, perms {manage, content}, brands, channels, capabilities }
 *   perms = แก้ความจำทีมได้หมวดไหน (lib/assistant-memory canEditTeam · ทีมคอนเทนต์ = แบรนด์ + กฎการโพสต์)
 *   channels = ช่องทางที่บัญชีนี้ใช้ได้ (Claude · ไมค์ใน ERP · LINE) · capabilities = รายการ "สั่งอะไรได้" (lib/assistant-capabilities)
 *   ล็อกอินก็ดูได้ (ข้อมูลของตัวเอง) · แก้ความจำ = /api/assistant/memories · ค่าตั้ง = /api/assistant/prefs
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { browserPerson, myAiConnectState } from "@/lib/ai-connect-server";
import { listMemories, loadPrefs } from "@/lib/assistant-memory-server";
import { canEditAnyTeam } from "@/lib/assistant-memory";
import { memoryPermsFor } from "@/lib/assistant-memory-perms-server";
import { buildCapabilities } from "@/lib/assistant-capabilities";
import { loadVoiceSettings, voiceAllowed } from "@/lib/voice-assistant-server";
import { aiAvailable } from "@/lib/paid-services-server";
import { openAiKey } from "@/lib/ai-caption";
import { loadUserAccess } from "@/lib/menu-pages-server";
import { ALL_TOOLS } from "@/lib/mcp/erp-tools-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const admin = supabaseAdmin();
  const ctx = { request, userId: me.id };
  const [memories, prefs, perms, ai, voiceSettings, micAllowed, micOn, access, { data: prof }, { data: brandRows }] = await Promise.all([
    listMemories(admin, me.id), loadPrefs(admin, me.id), memoryPermsFor(request), myAiConnectState(me.id), loadVoiceSettings(),
    openAiKey() ? voiceAllowed(request, me.id) : Promise.resolve(false),
    openAiKey() ? aiAvailable("ai.voice_assistant", ctx).catch(() => false) : Promise.resolve(false),
    loadUserAccess(me.id),
    admin.from("user_profiles").select("line_user_id").eq("id", me.id).maybeSingle(),
    // แบรนด์ให้เลือกตอนจำ (ไม่รวมแบรนด์งานลูกค้า)
    admin.from("brands").select("id, name").not("is_active", "is", false).not("is_customer_job", "is", true).order("name").limit(200),
  ]);
  const lineLinked = !!(prof as { line_user_id?: string | null } | null)?.line_user_id;
  const mic = micAllowed && micOn;
  const line = mic && lineLinked && voiceSettings.line?.enabled !== false;
  const claude = ai.mode !== "off";
  const capabilities = buildCapabilities({
    claudeTools: ALL_TOOLS.map((t) => t.name), can: (p) => access.can(p), voiceSettings, claudeOn: claude, micOn: mic, lineOn: line,
  });
  return NextResponse.json({
    data: {
      memories, prefs, can_team: canEditAnyTeam(perms), perms, brands: (brandRows ?? []) as { id: string; name: string }[],
      channels: { claude, claude_mode: ai.mode, lang: ai.lang, mic, line, line_linked: lineLinked, can_manage_voice: await apiCan(request, "admin.paid_services") },
      capabilities,
    },
    error: null,
  }, { headers: { "Cache-Control": "no-store" } });
}
