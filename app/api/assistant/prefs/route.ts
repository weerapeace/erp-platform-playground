/**
 * ⚙️ ค่าตั้งผู้ช่วยรายคน (หน้า /account/assistant แท็บ ตั้งค่า)
 *   PUT { remember?, voice_short?, links_to_line? } → ค่าใหม่ · คืนค่าก่อนหน้าไว้ทำปุ่มย้อน (before)
 *   ใช้ที่: ประตู Claude (whoami ส่งให้ AI) · สมองไมค์/LINE (remember = ใช้/จดความจำของคนนี้ไหม)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { loadPrefs, savePrefs } from "@/lib/assistant-memory-server";
import type { AssistantPrefs } from "@/lib/assistant-memory";

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Partial<AssistantPrefs> = {};
  for (const k of ["remember", "voice_short", "links_to_line"] as const) if (typeof body[k] === "boolean") patch[k] = body[k] as boolean;
  const admin = supabaseAdmin();
  const before = await loadPrefs(admin, me.id);
  const data = await savePrefs(admin, { id: me.id, name: me.name }, patch);
  return NextResponse.json({ data, before, error: null });
}
