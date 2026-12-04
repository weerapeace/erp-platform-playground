/**
 * 🤖 ระบบ prompt กลาง (โหมด prompt แทน API) — lib/ai-prompt-mode.ts
 * GET    /api/ai-prompts?key=<serviceKey>   → { data: { status, template, is_custom, default_prompt, saved, history?, can } }
 * POST   /api/ai-prompts  { service_key, body, title? }   → กดดาวเก็บ prompt (ของฉัน · ปุ่มละไม่เกิน 50)
 * PUT    /api/ai-prompts  { service_key, body }           → แอดมินตั้ง prompt กลางของปุ่ม (อันเดิมเก็บเป็นประวัติ · ย้อนได้)
 * DELETE /api/ai-prompts?key=<serviceKey>                 → แอดมินคืนค่าเดิม (อันที่ใช้อยู่ไปอยู่ในประวัติ)
 * สิทธิ์: ใช้/ดาว = ผู้ล็อกอินที่มีสิทธิ์ดูหน้าเจ้าของปุ่ม (เช็กที่หน้า) · prompt กลาง = admin.paid_services · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { AI_PROMPTS_TABLE, SAVED_PER_BUTTON_MAX, cleanPromptBody, cleanPromptTitle, isPromptKey, promptButton } from "@/lib/ai-prompt-mode";
import { loadSaved, loadTemplate, loadTemplateHistory, promptStatus } from "@/lib/ai-prompt-mode-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ADMIN_PERM = "admin.paid_services";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function me(request: Request): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.id ?? null; } catch { return null; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const uid = await me(request);
  if (!uid) return bad("กรุณาเข้าสู่ระบบ", 401);
  const key = new URL(request.url).searchParams.get("key");
  if (!isPromptKey(key)) return bad("ไม่รู้จักปุ่ม AI นี้", 404);
  const admin = supabaseAdmin();
  const [status, tpl, saved, isAdmin] = await Promise.all([promptStatus(key, request), loadTemplate(admin, key), loadSaved(admin, uid, key), apiCan(request, ADMIN_PERM)]);
  const def = promptButton(key)!.defaultPrompt;
  return NextResponse.json({ data: {
    status, template: tpl?.body ?? def, is_custom: !!tpl, template_by: tpl?.created_by_name ?? null, template_at: tpl?.updated_at ?? null,
    default_prompt: def, saved, history: isAdmin ? await loadTemplateHistory(admin, key) : [], can: { admin: isAdmin },
  }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const uid = await me(request);
  if (!uid) return bad("กรุณาเข้าสู่ระบบ", 401);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (!isPromptKey(b.service_key)) return bad("ไม่รู้จักปุ่ม AI นี้");
  const body = cleanPromptBody(b.body);
  if (!body) return bad("prompt ว่างอยู่");
  const admin = supabaseAdmin();
  const { count } = await admin.from(AI_PROMPTS_TABLE).select("id", { count: "exact", head: true }).eq("kind", "saved").eq("user_id", uid).eq("service_key", b.service_key).eq("is_active", true);
  if ((count ?? 0) >= SAVED_PER_BUTTON_MAX) return bad(`เก็บได้ปุ่มละ ${SAVED_PER_BUTTON_MAX} อัน — ลบอันที่ไม่ใช้ก่อน`);
  const { data, error } = await admin.from(AI_PROMPTS_TABLE).insert({
    kind: "saved", service_key: b.service_key, user_id: uid, created_by: uid, title: cleanPromptTitle(b.title) || null, body,
  }).select("id, service_key, title, body, deleted_at, created_at, updated_at").single();
  if (error || !data) return bad("เก็บ prompt ไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "create", entityType: AI_PROMPTS_TABLE, entityId: (data as { id: string }).id, metadata: { kind: "saved", service_key: b.service_key } });
  return NextResponse.json({ data, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, ADMIN_PERM); if (denied) return denied;
  const uid = await me(request);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (!isPromptKey(b.service_key)) return bad("ไม่รู้จักปุ่ม AI นี้");
  const body = cleanPromptBody(b.body);
  if (!body) return bad("prompt ว่างอยู่ — ถ้าจะใช้ค่าเดิมกด \"คืนค่าเดิม\"");
  const key = b.service_key;
  const admin = supabaseAdmin();
  const before = await loadTemplate(admin, key);
  const def = promptButton(key)!.defaultPrompt;
  if ((before?.body ?? def) === body) return NextResponse.json({ data: { unchanged: true }, error: null });
  const now = new Date().toISOString();
  if (before) await admin.from(AI_PROMPTS_TABLE).update({ is_active: false, updated_at: now }).eq("id", before.id);
  let newId: string | null = null;
  if (body !== def) {
    const { data, error } = await admin.from(AI_PROMPTS_TABLE).insert({ kind: "template", service_key: key, body, created_by: uid }).select("id").single();
    if (error || !data) {
      if (before) await admin.from(AI_PROMPTS_TABLE).update({ is_active: true }).eq("id", before.id);   // คืนอันเดิม
      return bad("บันทึก prompt กลางไม่สำเร็จ กรุณาลองใหม่", 500);
    }
    newId = (data as { id: string }).id;
  }
  await writeAuditFor(request, admin, { action: "update", entityType: AI_PROMPTS_TABLE, entityId: newId ?? before?.id ?? null,
    metadata: { kind: "template", service_key: key, changes: auditDiff({ body: before?.body ?? def }, { body }) } });
  return NextResponse.json({ data: { id: newId }, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, ADMIN_PERM); if (denied) return denied;
  const key = new URL(request.url).searchParams.get("key");
  if (!isPromptKey(key)) return bad("ไม่รู้จักปุ่ม AI นี้");
  const admin = supabaseAdmin();
  const before = await loadTemplate(admin, key);
  if (!before) return NextResponse.json({ data: { unchanged: true }, error: null });
  const { error } = await admin.from(AI_PROMPTS_TABLE).update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", before.id);
  if (error) return bad("คืนค่าเดิมไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "update", entityType: AI_PROMPTS_TABLE, entityId: before.id,
    metadata: { kind: "template", service_key: key, reset: true, changes: auditDiff({ body: before.body }, { body: promptButton(key)!.defaultPrompt }) } });
  return NextResponse.json({ data: { reset: true }, error: null });
}
