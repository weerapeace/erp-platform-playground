/**
 * 🔑 POST /api/oauth/register — แอปลงทะเบียนตัวเองอัตโนมัติ (Dynamic Client Registration · RFC 7591)
 *   รับเฉพาะลิงก์ส่งกลับของ Claude (claude.ai/api/mcp/auth_callback) · ChatGPT (chatgpt.com — lib/ai-connect-oauth CHATGPT_CALLBACKS) หรือ localhost (Claude Code/Codex)
 *   ไม่ออก client_secret (แอปเป็น public client · ป้องกันด้วย PKCE) · จำกัด 30 ครั้ง/ชม./IP
 * ตัวทำงาน lib/ai-connect-oauth-server · docs/ai-connect.md
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { hitRateLimit } from "@/lib/rate-limit";
import { registerClient } from "@/lib/ai-connect-oauth-server";
import { CORS_HEADERS, preflight } from "../cors";

export const dynamic = "force-dynamic";

const clientIp = (r: Request) => (r.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || r.headers.get("x-real-ip") || "unknown";

export async function POST(request: Request): Promise<NextResponse> {
  const h = { ...CORS_HEADERS, "Cache-Control": "no-store" };
  if (!(await hitRateLimit("oauth_register", clientIp(request), 30, 3600)))
    return NextResponse.json({ error: "slow_down", error_description: "ลงทะเบียนถี่เกินไป ลองใหม่ภายหลัง" }, { status: 429, headers: h });
  let body: Record<string, unknown>;
  try { body = (await request.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "invalid_client_metadata", error_description: "ต้องส่ง JSON" }, { status: 400, headers: h }); }
  const r = await registerClient(supabaseAdmin(), body && typeof body === "object" ? body : {});
  if (!r.ok) return NextResponse.json(r.err, { status: r.err.error === "server_error" ? 500 : 400, headers: h });
  return NextResponse.json(r.data, { status: 201, headers: h });
}
export const OPTIONS = preflight;
