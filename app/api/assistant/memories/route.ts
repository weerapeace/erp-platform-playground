/**
 * 🧠 ความจำผู้ช่วย — รายการ / เพิ่ม (หน้า /account/assistant · ปุ่มไมค์ใน ERP)
 *   GET  ?trash=1 → ความจำในถัง (ของตัวเอง + ทีมถ้ามีสิทธิ์จัดการ) · ไม่ใส่ = ที่ใช้อยู่
 *   POST { text, scope?: "mine"|"team", source?: "manual"|"mic" } → ความจำใหม่ (ทีม = สิทธิ์ ai_connect.manage)
 *   กติกา lib/assistant-memory-server · ทุกการเปลี่ยนลง audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { browserPerson } from "@/lib/ai-connect-server";
import { addMemory, listMemories } from "@/lib/assistant-memory-server";
import { TEAM_MEMORY_PERM } from "@/lib/assistant-memory";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const trash = request.nextUrl.searchParams.get("trash") === "1";
  const canTeam = await apiCan(request, TEAM_MEMORY_PERM);
  const data = await listMemories(supabaseAdmin(), me.id, { trash, canTeam });
  return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const r = await addMemory(supabaseAdmin(), { id: me.id, name: me.name }, {
    text: body.text, scope: body.scope === "team" ? "team" : "mine", source: body.source === "mic" ? "mic" : "manual",
    canTeam: await apiCan(request, TEAM_MEMORY_PERM),
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ data: r.data, error: null });
}
