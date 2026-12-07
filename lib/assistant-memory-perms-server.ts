/**
 * 🧠 สิทธิ์ความจำผู้ช่วยของคนที่ล็อกอินผ่านเบราว์เซอร์ (API /api/assistant/*)
 *   manage = ai_connect.manage (ความจำทีมทุกหมวด) · content = assets.manage หรือ tasks.approve (ความจำทีมหมวด แบรนด์ + กฎการโพสต์)
 *   ประตู MCP ใช้ memoryPerms(ctx.can) · LINE ใช้ NO_TEAM_PERMS — กติกาอยู่ lib/assistant-memory
 */
import type { NextRequest } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { CONTENT_MEMORY_PERMS, TEAM_MEMORY_PERM, type MemoryPerms } from "@/lib/assistant-memory";

export async function memoryPermsFor(request: NextRequest): Promise<MemoryPerms> {
  const [manage, ...content] = await Promise.all([apiCan(request, TEAM_MEMORY_PERM), ...CONTENT_MEMORY_PERMS.map((p) => apiCan(request, p))]);
  return { manage, content: content.some(Boolean) };
}
