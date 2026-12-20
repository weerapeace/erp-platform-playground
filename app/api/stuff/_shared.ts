/** 📦 ของของฉัน — ของใช้ร่วมของ API /api/stuff/* (ตัวตนผู้ใช้ · ตอบผิดพลาด · ลง audit) */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditId } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUFF_PERM, STUFF_TABLE } from "@/lib/stuff";
import type { StuffOpErr, StuffOpOk } from "@/lib/stuff-server";

export const bad = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ data: null, error, ...extra }, { status });

/** ตรวจสิทธิ์ stuff.use + หาว่าใครเรียก (ของส่วนตัว = ต้องรู้ตัวตนเสมอ) */
export async function me(request: Request): Promise<{ id: string; name: string | null } | NextResponse> {
  const denied = await guardApi(request, STUFF_PERM); if (denied) return denied;
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (user?.id) return { id: user.id, name: user.email ?? null };
  } catch { /* ตกลงไปตอบไม่ได้เข้าสู่ระบบ */ }
  return bad("กรุณาเข้าสู่ระบบใหม่", 401);
}

/** คำตอบตอนคำสั่งไม่ผ่าน (ข้อความภาษาคน · ไม่โชว์ error ดิบ) */
export function opError(r: StuffOpErr): NextResponse {
  const status = r.code === "not_found" ? 404 : r.code === "in_use" ? 409 : 400;
  return bad(friendlyDbError(r.error), status, r.in_use ? { in_use: r.in_use } : {});
}

/** ลง audit การเขียนจากหน้าเว็บ (เก็บขั้นย้อนกลับไว้ใน metadata.undo) → คืน audit_id ให้ปุ่มย้อนกลับ */
export async function auditWeb(admin: SupabaseClient, actor: { id: string; name: string | null }, kind: keyof typeof STUFF_TABLE, r: StuffOpOk): Promise<string | null> {
  return writeAuditId(admin, {
    action: r.action, entityType: STUFF_TABLE[kind], entityId: String(r.row.id), actorId: actor.id, actorName: actor.name,
    metadata: { ...r.meta, via: "web", undo: r.undo },
  });
}
