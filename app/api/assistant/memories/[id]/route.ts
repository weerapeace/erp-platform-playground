/**
 * 🧠 ความจำผู้ช่วย 1 รายการ
 *   PATCH { text?, scope? } = แก้ · { op: "archive" | "restore" } = เก็บเข้าถัง / กู้คืน
 *   DELETE = ลบถาวร (ต้องอยู่ในถังก่อน)
 *   ของตัวเอง = เจ้าตัว · ทีม = สิทธิ์ ai_connect.manage · กติกา lib/assistant-memory-server
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { browserPerson } from "@/lib/ai-connect-server";
import { setMemoryState, updateMemory } from "@/lib/assistant-memory-server";
import { isMemoryScope, TEAM_MEMORY_PERM } from "@/lib/assistant-memory";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  const actor = { id: me.id, name: me.name };
  const canTeam = await apiCan(request, TEAM_MEMORY_PERM);
  if (body.op === "archive" || body.op === "restore") {
    const r = await setMemoryState(admin, actor, id, body.op, canTeam);
    return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error }, { status: r.status });
  }
  const r = await updateMemory(admin, actor, id, { text: body.text, scope: isMemoryScope(body.scope) ? body.scope : undefined }, canTeam);
  return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error }, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const r = await setMemoryState(supabaseAdmin(), { id: me.id, name: me.name }, id, "purge", await apiCan(request, TEAM_MEMORY_PERM));
  return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error }, { status: r.status });
}
