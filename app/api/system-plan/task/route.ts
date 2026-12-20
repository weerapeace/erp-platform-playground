/**
 * 🧭 ผังวางแผนระบบ — กล่องที่ยังไม่มี → งานในแผนงานทีม
 *   GET  ?dept=qc → { data: งานที่ทำจากผังนี้ [{id,title,status,node,assigned_to,due_at}] }  (tasks.view)
 *   POST { dept, node, assigned_to?, due_at?, priority?, note? } → สร้างงาน + กล่องขึ้น "กำลังทำ" (tasks.create)
 *        กล่องที่มีงานเปิดอยู่แล้ว = ไม่สร้างซ้ำ (already) · ลบงานได้ในหน้าแผนงาน (ประวัติ record_task)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { userNames } from "@/lib/record-tasks-server";
import { isSystemPlanDept } from "@/lib/system-plan";
import { makeTaskFromNode, tasksFromBoard } from "@/lib/system-plan-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const dept = request.nextUrl.searchParams.get("dept");
  if (!isSystemPlanDept(dept)) return NextResponse.json({ data: [], error: "ไม่รู้จักแผนกนี้" }, { status: 400 });
  const admin = supabaseAdmin();
  const rows = await tasksFromBoard(admin, dept);
  const names = await userNames(admin, rows.map((r) => r.assigned_to));
  return NextResponse.json({ data: rows.map((r) => ({ ...r, assigned_name: r.assigned_to ? names.get(r.assigned_to) ?? null : null })), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const dept = body.dept;
  const node = typeof body.node === "string" ? body.node : "";
  if (!isSystemPlanDept(dept) || !node) return NextResponse.json({ error: "ระบุแผนก/กล่องไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const actorName = (await userNames(admin, [user.id])).get(user.id) ?? user.email ?? "ผู้ใช้";
  const r = await makeTaskFromNode(admin, dept, node, {
    assigned_to: typeof body.assigned_to === "string" ? body.assigned_to : null,
    due_at: typeof body.due_at === "string" ? body.due_at : null,
    priority: typeof body.priority === "string" ? body.priority : "normal",
    note: typeof body.note === "string" ? body.note : null,
  }, { id: user.id, name: actorName });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ data: { plan_id: r.planId, title: r.title, rev: r.rev, already: !!r.already }, error: null });
}
