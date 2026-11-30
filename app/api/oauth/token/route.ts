/**
 * 🔑 POST /api/oauth/token — แลกรหัสอนุญาตเป็นกุญแจ / ต่ออายุกุญแจ (application/x-www-form-urlencoded)
 *   grant_type=authorization_code: code · redirect_uri · client_id · code_verifier (PKCE S256 บังคับ)
 *   grant_type=refresh_token     : refresh_token · client_id → กุญแจคู่ใหม่ (ตัวเก่าใช้ไม่ได้ทันที)
 *   ตอบ { access_token (erp_oat_ อายุ 1 ชม.), refresh_token (erp_ort_), expires_in, token_type, scope } · ผิด = { error: "invalid_grant" }
 * ตัวทำงาน lib/ai-connect-oauth-server · docs/ai-connect.md
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { hitRateLimit } from "@/lib/rate-limit";
import { exchangeCode, refreshTokens } from "@/lib/ai-connect-oauth-server";
import { CORS_HEADERS, preflight } from "../cors";

export const dynamic = "force-dynamic";

const H = { ...CORS_HEADERS, "Cache-Control": "no-store", Pragma: "no-cache" };
const clientIp = (r: Request) => (r.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || r.headers.get("x-real-ip") || "unknown";
const bad = (error: string, error_description: string, status = 400) => NextResponse.json({ error, error_description }, { status, headers: H });

async function readForm(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  const out: Record<string, string> = {};
  if (type.includes("application/json")) {
    const j = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [k, v] of Object.entries(j ?? {})) if (typeof v === "string") out[k] = v;
  } else {
    for (const [k, v] of new URLSearchParams(await request.text())) out[k] = v;
  }
  // client_secret_basic: เอาแค่ client_id (เราไม่ออก secret — ไม่ตรวจ)
  const auth = request.headers.get("authorization") ?? "";
  if (!out.client_id && /^Basic\s+/i.test(auth)) {
    try { out.client_id = decodeURIComponent(atob(auth.replace(/^Basic\s+/i, "")).split(":")[0] ?? ""); } catch { /* ไม่สนใจ */ }
  }
  return out;
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await hitRateLimit("oauth_token", clientIp(request), 60, 60))) return bad("slow_down", "เรียกถี่เกินไป รอสักครู่", 429);
  const f = await readForm(request);
  const admin = supabaseAdmin();
  if (f.grant_type === "authorization_code") {
    const r = await exchangeCode(admin, { code: f.code ?? "", client_id: f.client_id ?? "", redirect_uri: f.redirect_uri ?? "", code_verifier: f.code_verifier ?? "" });
    return r.ok ? NextResponse.json(r.data, { headers: H }) : bad(r.err.error, r.err.error_description, r.err.error === "server_error" ? 500 : 400);
  }
  if (f.grant_type === "refresh_token") {
    const r = await refreshTokens(admin, { refresh_token: f.refresh_token ?? "", client_id: f.client_id ?? "" });
    return r.ok ? NextResponse.json(r.data, { headers: H }) : bad(r.err.error, r.err.error_description);
  }
  return bad("unsupported_grant_type", "รองรับเฉพาะ authorization_code และ refresh_token");
}
export const OPTIONS = preflight;
