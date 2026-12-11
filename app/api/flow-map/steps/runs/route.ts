/**
 * 🕘 ประวัติการทำงานของกฎ (เส้นทางงาน แดชบอร์ดผลิต) + ย้อนกลับ
 * GET  ?rule=<id> → { data: FlowRuleRun[] }  ล่าสุด 20 ครั้ง · สิทธิ์ products.view
 * POST { audit_id } → ย้อนกลับครั้งนั้น: งานที่กฎสร้างถูกปิด (กู้คืนได้ในหน้างาน) · การแจ้งที่ส่งไปแล้วดึงกลับไม่ได้ · สิทธิ์ admin.users · audit flow_rule.undo
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { ruleRunList, undoRuleRun } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const ID = /^[A-Za-z0-9_-]{4,40}$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const rule = request.nextUrl.searchParams.get("rule") ?? "";
  if (!ID.test(rule)) return NextResponse.json({ error: "ไม่พบกฎ" }, { status: 400 });
  try { return NextResponse.json({ data: await ruleRunList(supabaseAdmin(), rule), error: null }); }
  catch { return NextResponse.json({ error: "โหลดประวัติไม่สำเร็จ" }, { status: 500 }); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { audit_id?: unknown } | null;
  const id = typeof body?.audit_id === "string" ? body.audit_id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const r = await undoRuleRun(admin, id);
  if (!r.ok) return NextResponse.json({ error: r.error ?? "ย้อนกลับไม่สำเร็จ" }, { status: 400 });
  await writeAuditFor(request, admin, { action: "flow_rule.undo", entityType: "flow_step_rule", entityId: null, metadata: { audit_id: id, closed_tasks: r.closed } });
  return NextResponse.json({ ok: true, closed: r.closed, error: null });
}
