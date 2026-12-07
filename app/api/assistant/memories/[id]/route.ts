/**
 * 🧠 ความจำผู้ช่วย 1 รายการ
 *   PATCH { text?, scope?, category?, brand? } = แก้ (ด่านข้อมูลอ่อนไหว + สิทธิ์ตามหมวด)
 *   PATCH { op: "forget" | "undo_add" | "restore" | "disable" | "enable", source?: "mic" } = ลืม (ซ่อนทันที ลบจริงหลัง 24 ชม.) / ย้อนการจำที่เพิ่งกด (ไม่ติดป้ายลืม) / ย้อนการลืม / ปิดไว้ / เปิดใช้  ("archive" = forget)
 *   DELETE = ลบจริงเดี๋ยวนี้ (ต้องสั่งลืมก่อน · ล้างข้อความในประวัติด้วย)
 *   ของตัวเอง = เจ้าตัว · ทีม = ตามหมวด (lib/assistant-memory canEditTeam) · กติกา lib/assistant-memory-server
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { setMemoryState, updateMemory, type MemoryOp } from "@/lib/assistant-memory-server";
import { memoryPermsFor } from "@/lib/assistant-memory-perms-server";
import { isMemoryScope } from "@/lib/assistant-memory";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPS: Record<string, MemoryOp> = { forget: "forget", archive: "forget", undo_add: "undo_add", restore: "restore", disable: "disable", enable: "enable" };

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  const actor = { id: me.id, name: me.name };
  const perms = await memoryPermsFor(request);
  const op = typeof body.op === "string" ? OPS[body.op] : undefined;
  if (op) {
    const mic = body.source === "mic";
    const r = await setMemoryState(admin, actor, id, op, perms, mic ? "mic" : "manual", mic ? "ไมค์ใน ERP" : "หน้าเว็บ");
    return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
  }
  const r = await updateMemory(admin, actor, id, {
    text: body.text, scope: isMemoryScope(body.scope) ? body.scope : undefined, category: body.category, brand: body.brand,
  }, perms, "manual", "หน้าเว็บ");
  return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error, code: r.code, kinds: r.kinds }, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const r = await setMemoryState(supabaseAdmin(), { id: me.id, name: me.name }, id, "purge", await memoryPermsFor(request), "manual", "หน้าเว็บ");
  return r.ok ? NextResponse.json({ data: r.data, error: null }) : NextResponse.json({ error: r.error, code: r.code }, { status: r.status });
}
