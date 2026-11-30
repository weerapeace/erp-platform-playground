/**
 * 🔌 เชื่อมต่อ Claude/Codex — ของฉัน (หน้า /account/ai-connect)
 *   GET            → { mode, lang, role, canManage, tokens[], drafts[] (ร่างของฉัน 20 ใบล่าสุด) }
 *   POST           { name, client, scope, days } → สร้างรหัสใหม่ (คืนตัวรหัสครั้งเดียว)
 *   PATCH          { id, name } → แก้ชื่อรหัส/การเชื่อมต่อ  |  { id, scope: read|write } → สลับ "ดูอย่างเดียว"  |  { lang } → ภาษาที่คุยกับ AI ของฉัน
 *   (tokens[] รวมการเชื่อมต่อแบบล็อกอินจากแอป Claude ด้วย — แถวที่ oauth_client_id มีค่า · lib/ai-connect-oauth-server)
 *   DELETE ?id=    → เพิกถอนรหัสของฉัน (ใช้ไม่ได้ทันที · ไม่ลบแถว เก็บประวัติ)
 * ทุกการแก้ลง audit · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { browserPerson, createToken, loadAiConnectSettings, myAiConnectState, saveAiConnectSettings, TOKEN_COLS, type TokenRow } from "@/lib/ai-connect-server";
import { draftProductLabels, listDrafts } from "@/lib/ai-drafts-server";
import { AI_CONNECT_CLIENTS, DEFAULT_TOKEN_DAYS, isLang, type AiConnectClient } from "@/lib/ai-connect";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const need = () => NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  const admin = supabaseAdmin();
  const [state, { data: tokens }, drafts] = await Promise.all([
    myAiConnectState(me.id),
    admin.from("erp_api_tokens").select(TOKEN_COLS).eq("user_id", me.id).order("created_at", { ascending: false }).limit(30),
    listDrafts(admin, { createdBy: me.id, limit: 20 }),
  ]);
  const labels = await draftProductLabels(admin, drafts.map((d) => d.entity_id));
  return NextResponse.json({
    data: { ...state, me: { id: me.id, name: me.name }, tokens: tokens ?? [], drafts: drafts.map((d) => ({ ...d, product: labels[d.entity_id] ?? null })) },
    error: null,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  const state = await myAiConnectState(me.id);
  if (state.mode === "off") return NextResponse.json({ error: "บัญชีนี้ยังไม่ได้เปิดให้ใช้ Claude/Codex — ขอผู้ดูแลเปิดให้ก่อน" }, { status: 403 });
  let body: { name?: string; client?: string; scope?: string; days?: number | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const client = (AI_CONNECT_CLIENTS.some((c) => c.key === body.client) ? body.client : "other") as AiConnectClient;
  const scope = body.scope === "read" ? "read" : "write";
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ตั้งชื่อรหัสก่อน เช่น 'คอมออฟฟิศ — Claude Code'" }, { status: 400 });
  const admin = supabaseAdmin();
  try {
    const { token, row } = await createToken(admin, me.id, { name, client, scope, days: body.days === null ? null : Number(body.days) || DEFAULT_TOKEN_DAYS });
    await writeAudit(admin, {
      action: "ai_connect.token_create", entityType: "erp_api_tokens", entityId: row.id, actorId: me.id, actorName: me.name,
      metadata: { name: row.name, client, scope, expires_at: row.expires_at, hint: row.token_hint },
    });
    return NextResponse.json({ data: { token, row }, error: null });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  let body: { id?: string; name?: string; lang?: string; scope?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();

  if (body.lang !== undefined) {
    if (!isLang(body.lang)) return NextResponse.json({ error: "ภาษาไม่ถูกต้อง" }, { status: 400 });
    const s = await loadAiConnectSettings(admin);
    const before = s.users[me.id]?.lang ?? "th";
    s.users[me.id] = { ...(s.users[me.id] ?? {}), lang: body.lang };
    await saveAiConnectSettings(admin, s);
    await writeAudit(admin, {
      action: "ai_connect.lang", entityType: "user_profiles", entityId: me.id, actorId: me.id, actorName: me.name,
      metadata: { changes: auditDiff({ lang: before }, { lang: body.lang }) },
    });
    return NextResponse.json({ data: { lang: body.lang }, error: null });
  }

  const id = String(body.id ?? "");
  // สลับ "ดูอย่างเดียว" ↔ "อ่าน + บันทึกตามสิทธิ์" (แก้ได้หลังสร้าง ไม่ต้องเชื่อมต่อใหม่)
  if (body.scope !== undefined) {
    const scope = body.scope === "read" ? "read" : body.scope === "write" ? "write" : null;
    if (!UUID.test(id) || !scope) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
    const { data: cur } = await admin.from("erp_api_tokens").select("id, user_id, scope, revoked_at").eq("id", id).maybeSingle();
    const c = cur as { user_id: string; scope: string; revoked_at: string | null } | null;
    if (!c || c.user_id !== me.id || c.revoked_at) return NextResponse.json({ error: "ไม่พบรายการนี้" }, { status: 404 });
    const { data, error } = await admin.from("erp_api_tokens").update({ scope }).eq("id", id).select(TOKEN_COLS).single();
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
    await writeAudit(admin, {
      action: "ai_connect.token_scope", entityType: "erp_api_tokens", entityId: id, actorId: me.id, actorName: me.name,
      metadata: { changes: auditDiff({ scope: c.scope }, { scope }) },
    });
    return NextResponse.json({ data: data as unknown as TokenRow, error: null });
  }
  const name = String(body.name ?? "").trim().slice(0, 60);
  if (!UUID.test(id) || !name) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const { data: cur } = await admin.from("erp_api_tokens").select("id, user_id, name").eq("id", id).maybeSingle();
  if (!cur || (cur as { user_id: string }).user_id !== me.id) return NextResponse.json({ error: "ไม่พบรหัสนี้" }, { status: 404 });
  const { data, error } = await admin.from("erp_api_tokens").update({ name }).eq("id", id).select(TOKEN_COLS).single();
  if (error) return NextResponse.json({ error: "แก้ชื่อไม่สำเร็จ" }, { status: 500 });
  await writeAudit(admin, {
    action: "ai_connect.token_rename", entityType: "erp_api_tokens", entityId: id, actorId: me.id, actorName: me.name,
    metadata: { changes: auditDiff({ name: (cur as { name: string }).name }, { name }) },
  });
  return NextResponse.json({ data: data as unknown as TokenRow, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("erp_api_tokens").select("id, user_id, name, revoked_at").eq("id", id).maybeSingle();
  const c = cur as { user_id: string; name: string; revoked_at: string | null } | null;
  if (!c || c.user_id !== me.id) return NextResponse.json({ error: "ไม่พบรหัสนี้" }, { status: 404 });
  if (c.revoked_at) return NextResponse.json({ data: { already: true }, error: null });
  const { error } = await admin.from("erp_api_tokens").update({ revoked_at: new Date().toISOString(), revoked_by: me.id }).eq("id", id);
  if (error) return NextResponse.json({ error: "เพิกถอนไม่สำเร็จ ลองใหม่" }, { status: 500 });
  await writeAudit(admin, {
    action: "ai_connect.token_revoke", entityType: "erp_api_tokens", entityId: id, actorId: me.id, actorName: me.name, metadata: { name: c.name },
  });
  return NextResponse.json({ data: { revoked: true }, error: null });
}
