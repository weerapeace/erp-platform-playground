/**
 * 🛡 ตั้งค่าเชื่อมต่อ Claude/Codex (แอดมิน · สิทธิ์ ai_connect.manage)
 *   GET             → { settings, roles[], people[] (คนที่มีค่ารายคน + ทุกคนให้เลือก), tokens[] (ทุกคน) }
 *   PUT  { roles, users } → บันทึก "ใครบันทึกได้แค่ไหน" ตามตำแหน่ง + ยกเว้นรายคน (+ ภาษา)
 *   DELETE ?token=  → เพิกถอนรหัสของใครก็ได้
 * ทุกการแก้ลง audit (changes) · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { browserPerson, loadAiConnectSettings, saveAiConnectSettings, TOKEN_COLS } from "@/lib/ai-connect-server";
import { normalizeSettings } from "@/lib/ai-connect";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [settings, { data: roles }, { data: people }, { data: tokens }] = await Promise.all([
    loadAiConnectSettings(admin),
    admin.from("erp_roles").select("key, label").eq("active", true).order("key"),
    admin.from("user_profiles").select("id, display_name, username, role").eq("active", true).order("display_name"),
    admin.from("erp_api_tokens").select(TOKEN_COLS).order("created_at", { ascending: false }).limit(200),
  ]);
  return NextResponse.json({ data: { settings, roles: roles ?? [], people: people ?? [], tokens: tokens ?? [] }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadAiConnectSettings(admin);
  const next = normalizeSettings(body);
  await saveAiConnectSettings(admin, next);
  const flat = (s: typeof next) => ({
    ...Object.fromEntries(Object.entries(s.roles).map(([k, v]) => [`role:${k}`, v])),
    ...Object.fromEntries(Object.entries(s.users).map(([k, v]) => [`user:${k}`, [v.mode ?? "", v.lang ?? ""].join("/")])),
  });
  await writeAudit(admin, {
    action: "ai_connect.settings", entityType: "ui_config", entityId: null, actorId: me.id, actorName: me.name,
    metadata: { changes: auditDiff(flat(before), flat(next)) },
  });
  return NextResponse.json({ data: next, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "ai_connect.manage"); if (denied) return denied;
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("token") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "token ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("erp_api_tokens").select("id, user_id, name, revoked_at").eq("id", id).maybeSingle();
  const c = cur as { user_id: string; name: string; revoked_at: string | null } | null;
  if (!c) return NextResponse.json({ error: "ไม่พบรหัสนี้" }, { status: 404 });
  if (c.revoked_at) return NextResponse.json({ data: { already: true }, error: null });
  const { error } = await admin.from("erp_api_tokens").update({ revoked_at: new Date().toISOString(), revoked_by: me.id }).eq("id", id);
  if (error) return NextResponse.json({ error: "เพิกถอนไม่สำเร็จ ลองใหม่" }, { status: 500 });
  await writeAudit(admin, {
    action: "ai_connect.token_revoke", entityType: "erp_api_tokens", entityId: id, actorId: me.id, actorName: me.name,
    metadata: { name: c.name, owner: c.user_id, by_admin: true },
  });
  return NextResponse.json({ data: { revoked: true }, error: null });
}
