/**
 * 📋 แผนงานทีม (Todo ตามความด่วน) — /api/team-plan
 *
 * GET  → { data: PlanItem[] } งานที่ยังไม่เสร็จทั้งหมด + งานที่เสร็จใน 7 วันล่าสุด (ทั้งทีม · หน้าเว็บกรอง "ของฉัน" เอง) · checklist = สรุปเช็กลิสต์ในงาน
 *      ?mine=1 = เฉพาะงานของฉัน (แท็บแผนงานในศูนย์แจ้งเตือน)
 *      ?linked=<ชนิด>:<id> = งานในแผนที่ผูกกับเรื่องนั้น (เส้นบนกระดานแผนงาน) หรือ "ใส่แผนงาน" มาจากเรื่องนั้น (ทุกสถานะ · ล่าสุดก่อน)
 *        เช่น ?linked=design_sheet:<id> — ป้าย "อยู่ในแผนงาน" ในป๊อปใบงาน (components/team-plan/linked-badge)
 * POST body { title, note?, priority?, due_at?, assigned_to?, important?, remind?, repeat?, waiting_note?, source?, links? } → สร้าง 1 งาน
 *      มอบให้คนอื่น → กระดิ่งเด้งบอกคนนั้น (+ มือถือ ถ้าเปิดรับ)
 *
 * เก็บที่ erp_record_tasks module_key "team_plan" record_id "" (ตารางเช็กลิสต์กลาง) · ข้อมูลเสริมใน metadata.plan (lib/team-plan)
 * สิทธิ์: ดู tasks.view · เพิ่ม tasks.create · ประวัติ audit_logs (entity record_task)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadChecklistSummaries, userNames } from "@/lib/record-tasks-server";
import { linkedHref, normalizePlanMeta, PLAN_LINK_KINDS, TEAM_PLAN_CHECK, TEAM_PLAN_MODULE } from "@/lib/team-plan";
import { createTeamPlanItem, PLAN_COLS, toPlanItem, type PlanRow, type TeamPlanCreateInput } from "@/lib/team-plan-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const linkedQ = new URL(request.url).searchParams.get("linked");
  if (linkedQ !== null) return linkedTo(linkedQ);
  // ?mine=1 = เฉพาะงานของฉัน (ผู้รับผิดชอบคือฉัน หรือไม่มีผู้รับผิดชอบแต่ฉันสร้าง) — แท็บแผนงานในศูนย์แจ้งเตือนใช้
  const mine = new URL(request.url).searchParams.get("mine") === "1";
  const me = mine ? (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null : null;
  if (mine && !me) return NextResponse.json({ data: [], error: null });
  const admin = supabaseAdmin();
  const since = new Date(Date.now() - 7 * 86400e3).toISOString();
  const { data, error } = await admin.from("erp_record_tasks").select(PLAN_COLS)
    .eq("module_key", TEAM_PLAN_MODULE).eq("record_id", "")
    .or(`status.neq.resolved,resolved_at.gte.${since}`)
    .order("created_at", { ascending: true }).limit(2000);
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  const all = (data ?? []) as PlanRow[];
  const rows = me ? all.filter((r) => (r.assigned_to ?? normalizePlanMeta(r.metadata?.plan).created_by_id) === me) : all;
  const names = await userNames(admin, rows.map((r) => r.assigned_to));
  // ✅ สรุปเช็กลิสต์ในงาน (ครั้งเดียวทุกงาน) — พลาด = การ์ดไม่โชว์ป้าย แต่รายการยังมา
  const checks = await loadChecklistSummaries(admin, TEAM_PLAN_CHECK.moduleKey, rows.map((r) => r.id)).catch(() => new Map());
  return NextResponse.json({ data: rows.map((r) => ({ ...toPlanItem(r, names), checklist: checks.get(r.id) ?? null })), error: null });
}

/** 🔗 งานในแผนที่ผูกกับเรื่องหนึ่ง — ผูกจากเส้นบนกระดาน (metadata.plan.linked) + สร้างด้วยปุ่ม "ใส่แผนงาน" ของเรื่องนั้น (metadata.plan.source.href) */
async function linkedTo(q: string): Promise<NextResponse> {
  const cut = q.indexOf(":");
  const kind = cut > 0 ? q.slice(0, cut) : "", id = cut > 0 ? q.slice(cut + 1).trim() : "";
  if (!Object.prototype.hasOwnProperty.call(PLAN_LINK_KINDS, kind) || !id || id.length > 300) return NextResponse.json({ data: [], error: "ระบุเรื่องที่จะค้นไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const base = () => admin.from("erp_record_tasks").select(PLAN_COLS).eq("module_key", TEAM_PLAN_MODULE).eq("record_id", "");
  const href = linkedHref({ kind, id });
  const [a, b] = await Promise.all([
    base().contains("metadata", { plan: { linked: [{ kind, id }] } }).order("created_at", { ascending: false }).limit(200),
    href ? base().eq("metadata->plan->source->>href", href).order("created_at", { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
  ]);
  if (a.error || b.error) return NextResponse.json({ data: [], error: (a.error ?? b.error)?.message ?? "โหลดไม่สำเร็จ" }, { status: 500 });
  const seen = new Set<string>();
  const rows = [...((a.data ?? []) as PlanRow[]), ...((b.data ?? []) as PlanRow[])].filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
    .sort((x, y) => Number(x.status === "resolved") - Number(y.status === "resolved") || Date.parse(y.created_at) - Date.parse(x.created_at));
  const names = await userNames(admin, rows.map((r) => r.assigned_to));
  return NextResponse.json({ data: rows.map((r) => toPlanItem(r, names)), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const admin = supabaseAdmin();
  const actorName = (await userNames(admin, [user.id])).get(user.id) ?? user.email ?? "ผู้ใช้";
  // ตรวจค่า + บันทึก + audit + กระดิ่ง = ของกลาง createTeamPlanItem (ผังวางแผนระบบ/ผู้ช่วยใช้ตัวเดียวกัน)
  const r = await createTeamPlanItem(admin, body as TeamPlanCreateInput, { id: user.id, name: actorName });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const row = r.row;
  const names = await userNames(admin, [row.assigned_to]);
  return NextResponse.json({ data: toPlanItem(row, names), error: null });
}
