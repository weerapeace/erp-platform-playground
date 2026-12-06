/**
 * 🔑 /api/oauth/authorize — หลังบ้านของหน้าอนุญาต /auth/authorize (ต้องล็อกอิน ERP ผ่านเบราว์เซอร์)
 *   GET  ?client_id&redirect_uri&response_type&state&code_challenge&code_challenge_method&scope&resource
 *        → { client, me, mode, lang, redirect_host }  |  401 ยังไม่ล็อกอิน  |  400 { error, error_description, redirect? }
 *   POST { params, decision: "allow" | "deny", read_only } → { redirect } (ลิงก์กลับแอปพร้อม code หรือ error)
 * ตัวทำงาน lib/ai-connect-oauth-server · docs/ai-connect.md
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson, myAiConnectState } from "@/lib/ai-connect-server";
import { issueCode, validateAuthorize } from "@/lib/ai-connect-oauth-server";
import { clientLabel, readAuthorizeParams, requestOrigin, scopeOf, withParams } from "@/lib/ai-connect-oauth";

export const dynamic = "force-dynamic";
const H = { "Cache-Control": "no-store" };
const need = () => NextResponse.json({ error: "login_required", error_description: "ต้องเข้าสู่ระบบ ERP ก่อน" }, { status: 401, headers: H });

export async function GET(request: Request): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  const url = new URL(request.url);
  const p = readAuthorizeParams((k) => url.searchParams.get(k));
  const origin = requestOrigin(request);
  const admin = supabaseAdmin();
  const v = await validateAuthorize(admin, p, origin);
  if (!v.ok) {
    return NextResponse.json({
      ...v.err,
      redirect: v.redirectable ? withParams(p.redirect_uri, { error: v.err.error, error_description: v.err.error_description, state: p.state, iss: origin }) : null,
    }, { status: 400, headers: H });
  }
  const state = await myAiConnectState(me.id);
  return NextResponse.json({
    data: {
      client: { label: clientLabel(v.client.kind, v.client.client_name), name: v.client.client_name, kind: v.client.kind },
      me: { name: me.name, role: me.role },
      mode: state.mode, lang: state.lang,
      redirect_host: new URL(p.redirect_uri).host,
    },
  }, { headers: H });
}

export async function POST(request: Request): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return need();
  // ต้องเป็น JSON เท่านั้น (กันฟอร์มจากเว็บอื่นยิงมาแทนผู้ใช้ — JSON ข้ามเว็บติด preflight ที่เราไม่เปิด)
  if (!(request.headers.get("content-type") ?? "").includes("application/json"))
    return NextResponse.json({ error: "invalid_request", error_description: "ข้อมูลไม่ถูกต้อง" }, { status: 415, headers: H });
  let body: { params?: Record<string, unknown>; decision?: string; read_only?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid_request", error_description: "ข้อมูลไม่ถูกต้อง" }, { status: 400, headers: H }); }
  const raw = body.params && typeof body.params === "object" ? body.params : {};
  const p = readAuthorizeParams((k) => (typeof raw[k] === "string" ? (raw[k] as string) : ""));
  const origin = requestOrigin(request);
  const admin = supabaseAdmin();
  const v = await validateAuthorize(admin, p, origin);
  if (!v.ok) {
    if (!v.redirectable) return NextResponse.json(v.err, { status: 400, headers: H });
    return NextResponse.json({ redirect: withParams(p.redirect_uri, { error: v.err.error, error_description: v.err.error_description, state: p.state, iss: origin }) }, { headers: H });
  }
  const deny = (desc: string) => NextResponse.json({ redirect: withParams(p.redirect_uri, { error: "access_denied", error_description: desc, state: p.state, iss: origin }) }, { headers: H });
  if (body.decision !== "allow") return deny("ผู้ใช้ไม่อนุญาต");
  const state = await myAiConnectState(me.id);
  if (state.mode === "off") return deny("บัญชีนี้ยังไม่ได้เปิดให้ใช้ AI (Claude/ChatGPT/Codex)");
  // ระดับ "อ่าน" อยู่แล้ว = read · ติ๊ก "ให้ดูอย่างเดียว" = read (ข้อเสนอ 2)
  const scope = scopeOf(body.read_only === true || state.mode === "read");
  try {
    const code = await issueCode(admin, { client: v.client, userId: me.id, p, scope });
    return NextResponse.json({ redirect: withParams(p.redirect_uri, { code, state: p.state, iss: origin }) }, { headers: H });
  } catch (e) {
    return NextResponse.json({ error: "server_error", error_description: (e as Error).message }, { status: 500, headers: H });
  }
}
