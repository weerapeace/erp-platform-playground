/**
 * 🔑 /.well-known/oauth-protected-resource (RFC 9728) — บอกแอป Claude ว่าประตู MCP นี้ใช้ประตูล็อกอินที่ไหน
 *   เข้าทาง rewrite ใน next.config.ts (โฟลเดอร์ขึ้นต้นด้วยจุดใน app/ ไม่ชัวร์) · กติกา lib/ai-connect-oauth · docs/ai-connect.md
 */
import { NextResponse } from "next/server";
import { protectedResourceMetadata, requestOrigin } from "@/lib/ai-connect-oauth";
import { CORS_HEADERS, preflight } from "../../cors";

export const dynamic = "force-dynamic";

export function GET(request: Request): NextResponse {
  return NextResponse.json(protectedResourceMetadata(requestOrigin(request)), {
    headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300" },
  });
}
export const OPTIONS = preflight;
