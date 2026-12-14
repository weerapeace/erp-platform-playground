/**
 * งานประจำเดือน — ทำกับ "รอบ" 1 รอบ
 * POST { recurring_id, campaign_date, action: "create_task" | "skip" | "reset" | "make_real" }
 *   make_real = เปลี่ยนรอบเป็นโพสต์จริงในปฏิทินคอนเทนต์ (tasks.create) · ย้อนกลับด้วย reset
 *   create_task = สร้างงาน WIP จากเทมเพลต (tasks.create) · skip = ข้ามเดือนนี้ (tasks.edit)
 *   reset = ย้อนกลับเป็น "วางแผน" (ยกเลิกข้าม / ลบงานที่เพิ่งสร้าง — ของตัวเองภายใน 24 ชม. หรือมีสิทธิ์ tasks.delete)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { PLAN_RULE_COLS, createTaskForOccurrence, makeOccurrenceReal, resetOccurrence, skipOccurrence } from "@/lib/content-plan-recurring-server";
import { runContentCreate } from "@/app/api/creative-content/run-create";
import type { PlanRule } from "@/lib/content-plan-recurring-rules";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const denied = await guardApi(request, action === "create_task" || action === "make_real" ? "tasks.create" : "tasks.edit"); if (denied) return denied;
  const rid = String(body.recurring_id ?? ""), date = String(body.campaign_date ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(rid) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "ข้อมูลรอบไม่ครบ" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  const { data: rule } = await admin.from("content_plan_recurring").select(PLAN_RULE_COLS).eq("id", rid).is("deleted_at", null).maybeSingle();
  if (!rule) return NextResponse.json({ error: "ไม่พบงานประจำนี้" }, { status: 404 });
  const r = rule as PlanRule;
  if (action === "create_task") {
    const res = await createTaskForOccurrence(admin, r, date, actor.id, { via: "web" });
    return res.ok ? NextResponse.json({ data: res, error: null }) : NextResponse.json({ error: res.error }, { status: 400 });
  }
  if (action === "make_real") {
    const res = await makeOccurrenceReal(admin, r, date, actor, async (b) => {
      const c = await runContentCreate(admin, b, actor, { from_plan_recurring: r.id, campaign_date: date });
      return c.ok ? { ok: true, id: c.id } : { ok: false, error: c.error };
    });
    return res.ok ? NextResponse.json({ data: res, error: null }) : NextResponse.json({ error: res.error }, { status: 400 });
  }
  if (action === "skip") {
    const res = await skipOccurrence(admin, r, date, actor);
    return res.ok ? NextResponse.json({ data: res, error: null }) : NextResponse.json({ error: res.error }, { status: 400 });
  }
  if (action === "reset") {
    const res = await resetOccurrence(admin, r, date, actor, await apiCan(request, "tasks.delete"));
    return res.ok ? NextResponse.json({ data: res, error: null }) : NextResponse.json({ error: res.error }, { status: 400 });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
