/**
 * ✂️ ตั้งค่าหน้าใส่รหัสของลูกค้า: แบบหน้า + ผ้าที่ซ่อน (ใช้ทุกลิงก์) — พนักงาน
 * GET → { data: { look: mix|row|curtain, hidden_ids } }  สิทธิ์ fabric_lay.view
 * PUT { look, hidden_ids } → บันทึก · สิทธิ์ fabric_lay.edit · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { actorOf, loadGate } from "@/lib/fabric-lay-customer-server";
import { GATE_KEY, GATE_LOOKS, cleanGate } from "@/lib/fabric-lay-customer";
import { EDIT_PERM, VIEW_PERM, bad } from "../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const T = "fabric_lay_settings";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW_PERM); if (denied) return denied;
  return NextResponse.json({ data: await loadGate(supabaseAdmin()), error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  if (!Array.isArray(body?.hidden_ids) || !["mix", ...GATE_LOOKS].includes(String(body.look))) return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง");
  const value = cleanGate(body);
  const admin = supabaseAdmin();
  const before = await loadGate(admin);
  const actor = await actorOf(request);
  const { error } = await admin.from(T).upsert({ key: GATE_KEY, value, updated_at: new Date().toISOString(), updated_by: actor.id });
  if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "update", entityType: T, entityId: GATE_KEY, actorId: actor.id, actorName: actor.name, metadata: { changes: auditDiff(before as Record<string, unknown>, value as Record<string, unknown>) } });
  return NextResponse.json({ data: value, error: null });
}
