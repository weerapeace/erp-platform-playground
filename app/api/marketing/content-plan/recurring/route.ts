/**
 * งานประจำเดือน (หน้าวางแผน) — รายการกฎ + รอบที่กำลังมา
 * GET  ?from=YYYY-MM-DD&to=YYYY-MM-DD   → { rules, occurrences } (รอบที่วันแคมเปญหรือวันต้องส่งอยู่ในช่วง)
 *      &manage=1 → รวมกฎที่พักไว้ (หน้าจัดการ) · ไม่ใส่ช่วง = วันนี้ → +45 วัน
 *      รอบที่ตั้ง "สร้างงานอัตโนมัติ" และถึงเวลา → สร้างงานให้ตอนนี้ (เฉพาะคนที่มีสิทธิ์สร้างงาน)
 * POST { name, rule_kind, day_of_month, lead_days, brand_id, assignee_id, task_template_id, auto_create, auto_days, note } → สร้างกฎ
 * สิทธิ์: tasks.view / tasks.edit · audit ทุกการเขียน · คู่มือ docs/content-plan-recurring.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { addDaysKey, cleanPlanRule } from "@/lib/content-plan-recurring-rules";
import { PLAN_RULE_COLS, bkkToday, loadPlanOccurrences, loadPlanRules } from "@/lib/content-plan-recurring-server";

export const dynamic = "force-dynamic";
const D = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const from = D.test(sp.get("from") ?? "") ? sp.get("from")! : bkkToday();
  let to = D.test(sp.get("to") ?? "") ? sp.get("to")! : addDaysKey(from, 45);
  if (to < from) to = from;
  if (addDaysKey(from, 400) < to) to = addDaysKey(from, 400);   // กันช่วงยาวเกิน
  const admin = supabaseAdmin();
  try {
    const autoCreate = await apiCan(request, "tasks.create");
    const res = await loadPlanOccurrences(admin, from, to, { autoCreate });
    const rules = sp.get("manage") === "1" ? await loadPlanRules(admin, { includeInactive: true }) : res.rules;
    return NextResponse.json({ data: { from, to, rules, occurrences: res.occurrences, auto_created: res.autoCreated }, error: null });
  } catch {
    return NextResponse.json({ data: null, error: "โหลดงานประจำไม่สำเร็จ ลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const c = cleanPlanRule(body);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("content_plan_recurring").insert({ ...c.row, created_by: user?.id ?? null }).select(PLAN_RULE_COLS).single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่" }, { status: 400 });
  await writeAudit(admin, { action: "create", entityType: "content_plan_recurring", entityId: String(data.id), actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: c.row.name, after: c.row } });
  return NextResponse.json({ data, error: null });
}
