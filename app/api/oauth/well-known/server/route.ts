/**
 * 🔑 /.well-known/oauth-authorization-server (RFC 8414) — ที่อยู่หน้าอนุญาต · แลกกุญแจ · ลงทะเบียน + PKCE S256
 *   เข้าทาง rewrite ใน next.config.ts · กติกา lib/ai-connect-oauth · docs/ai-connect.md
 */
import { NextResponse } from "next/server";
import { authServerMetadata, requestOrigin } from "@/lib/ai-connect-oauth";
import { CORS_HEADERS, preflight } from "../../cors";

export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  return NextResponse.json(authServerMetadata(requestOrigin(request)), {
    headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
  });
}
export const OPTIONS = preflight;
