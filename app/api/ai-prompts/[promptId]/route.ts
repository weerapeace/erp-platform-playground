/**
 * 🤖 prompt ที่กดดาวไว้ 1 อัน (ของฉันเท่านั้น)
 * PATCH  /api/ai-prompts/<id>  { title?, body? } หรือ { restore: true }
 * DELETE /api/ai-prompts/<id>  → ถังขยะ (กู้คืนได้ด้วย restore)
 * audit ทุกการเขียน (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { AI_PROMPTS_TABLE, cleanPromptBody, cleanPromptTitle } from "@/lib/ai-prompt-mode";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ promptId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const COLS = "id, service_key, title, body, user_id, kind, is_active, deleted_at, created_at, updated_at";

async function mine(request: Request, ctx: Ctx) {
  const { promptId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(promptId)) return { error: bad("ไม่พบ prompt นี้", 404) };
  let uid: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); uid = user?.id ?? null; } catch { /* ไม่มีตัวตน */ }
  if (!uid) return { error: bad("กรุณาเข้าสู่ระบบ", 401) };
  const { data } = await supabaseAdmin().from(AI_PROMPTS_TABLE).select(COLS).eq("id", promptId).maybeSingle();
  const r = data as { id: string; kind: string; user_id: string | null; title: string | null; body: string; is_active: boolean } | null;
  if (!r || r.kind !== "saved" || r.user_id !== uid) return { error: bad("ไม่พบ prompt นี้", 404) };
  return { row: r };
}
const view = (r: Record<string, unknown>) => ({ id: r.id, service_key: r.service_key, title: r.title, body: r.body, deleted_at: r.deleted_at, created_at: r.created_at, updated_at: r.updated_at });

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const m = await mine(request, ctx); if (m.error) return m.error;
  const r = m.row!;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (b.restore === true) { if (r.is_active) return bad("prompt นี้ไม่ได้อยู่ในถังขยะ"); patch.is_active = true; patch.deleted_at = null; }
  else {
    if (!r.is_active) return bad("prompt นี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
    if ("title" in b) patch.title = cleanPromptTitle(b.title) || null;
    if ("body" in b) { const body = cleanPromptBody(b.body); if (!body) return bad("prompt ว่างอยู่"); patch.body = body; }
  }
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(AI_PROMPTS_TABLE).update(patch).eq("id", r.id).select(COLS).single();
  if (error || !data) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: b.restore === true ? "restore" : "update", entityType: AI_PROMPTS_TABLE, entityId: r.id,
    metadata: { kind: "saved", changes: auditDiff({ title: r.title, body: r.body, is_active: r.is_active }, { title: (data as Record<string, unknown>).title, body: (data as Record<string, unknown>).body, is_active: (data as Record<string, unknown>).is_active }) } });
  return NextResponse.json({ data: view(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const m = await mine(request, ctx); if (m.error) return m.error;
  const r = m.row!;
  if (!r.is_active) return bad("prompt นี้อยู่ในถังขยะแล้ว");
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from(AI_PROMPTS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", r.id);
  if (error) return bad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: AI_PROMPTS_TABLE, entityId: r.id, metadata: { kind: "saved", soft: true, changes: auditDiff({ is_active: true }, { is_active: false }) } });
  return NextResponse.json({ data: { id: r.id, deleted_at: now }, error: null });
}
