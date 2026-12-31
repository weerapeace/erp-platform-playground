/** แบบซิป/สายของทีม 1 แบบ: PATCH { name?, name_en?, config?, restore? } แก้หรือกู้คืน · DELETE ลบแบบเก็บไว้ (is_active=false) · สิทธิ์ pattern_studio.edit · audit เก็บค่าเดิม */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { cleanOwn, type OwnKind } from "@/lib/bag-reverse-library";
import { PROJECT_PERM, loadProjectActor } from "@/lib/pattern-project-server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ ownId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, gone = () => NextResponse.json({ error: "ไม่พบแบบนี้ อาจถูกลบไปแล้ว" }, { status: 404 });

async function change(request: NextRequest, ctx: Ctx, make: (before: Record<string, unknown>) => { patch: Record<string, unknown>; action: string } | string): Promise<NextResponse> {
  const denied = await guardApi(request, PROJECT_PERM.edit); if (denied) return denied;
  const { ownId } = await ctx.params; if (!UUID.test(ownId)) return gone();
  const admin = supabaseAdmin(), { data: before } = await admin.from("pattern_own_parts").select("kind, name, name_en, config, is_active").eq("id", ownId).maybeSingle(); if (!before) return gone();
  const todo = make(before); if (typeof todo === "string") return NextResponse.json({ error: todo }, { status: 400 });
  const who = await loadProjectActor(request, admin), { error } = await admin.from("pattern_own_parts").update({ ...todo.patch, updated_by: who.userId, updated_at: new Date().toISOString() }).eq("id", ownId);
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่" }, { status: 400 });
  await writeAudit(admin, { action: todo.action, entityType: "pattern_own_part", entityId: ownId, actorId: who.userId, actorName: who.name, metadata: { kind: before.kind, name: before.name, changes: auditDiff(before, todo.patch) } });
  return NextResponse.json({ data: { id: ownId }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  return change(request, ctx, (before) => {
    if (body.restore === true) return { patch: { is_active: true }, action: "pattern_own_part_restore" };
    if (!before.is_active) return "แบบนี้ถูกลบไปแล้ว";
    const patch: Record<string, unknown> = {};
    if (typeof body.name === "string") { const n = body.name.trim().slice(0, 80); if (!n) return "ตั้งชื่อก่อน"; patch.name = n; }
    if (typeof body.name_en === "string") patch.name_en = body.name_en.trim().slice(0, 80) || null;
    if (body.config !== undefined) { const c = cleanOwn(before.kind as OwnKind, body.config); if (!c) return "ข้อมูลไม่ถูกต้อง"; patch.config = c; }
    return Object.keys(patch).length ? { patch, action: "pattern_own_part_update" } : "ไม่มีอะไรเปลี่ยน";
  });
}
export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> { return change(request, ctx, () => ({ patch: { is_active: false }, action: "pattern_own_part_delete" })); }
