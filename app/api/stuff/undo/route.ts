/**
 * 📦 ของของฉัน — ปุ่ม "ย้อนกลับ" ในแจ้งเตือนมุมจอ
 * POST /api/stuff/undo { audit_id } → ย้อนการเขียนครั้งนั้น (คืนค่าเดิมทุกแถวที่โดน · ภายใน 3 ชม. · เฉพาะของที่ตัวเองทำ · ย้อนซ้ำไม่ได้)
 * สิทธิ์ stuff.use · audit stuff.undo (undo_of = audit เดิม)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { STUFF_WEB_UNDO_ACTION, undoStuffAudit } from "@/lib/stuff-server";
import { bad, me, opError } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const auditId = String(body.audit_id ?? "");
  const admin = supabaseAdmin();
  const r = await undoStuffAudit(admin, u.id, auditId);
  if (!r.ok) return opError(r);
  await writeAudit(admin, { action: STUFF_WEB_UNDO_ACTION, entityType: r.entityType, entityId: r.entityId, actorId: u.id, actorName: u.name, metadata: { undo_of: auditId, name: r.name, via: "web" } });
  return NextResponse.json({ ok: true, error: null });
}
