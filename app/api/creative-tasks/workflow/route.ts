/**
 * 🧭 ตัวเลขของป๊อป "ตั้งค่า Workflow" (หน้า /tasks)
 *   GET                       → สถานะ + เส้นทาง + งานต่อสถานะ (เปิดอยู่ · เกินกำหนด) + ย้ายขั้นใน 60 วัน
 *   GET ?status=<key>         → รายการงานในสถานะนั้น (เกินกำหนดก่อน · สูงสุด 100)
 *   สิทธิ์ tasks.view · อ่านอย่างเดียว · กติกา lib/task-workflow
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { TASK_WORKFLOW_MOVE_DAYS, countMoves, countTasks, overdueDays, shownStatuses, twToday, type TwData, type TwStatus, type TwTask, type TwTransition } from "@/lib/task-workflow";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function statusesOf(admin: ReturnType<typeof supabaseAdmin>) {
  const [{ data: st, error: e1 }, { data: tr, error: e2 }] = await Promise.all([
    admin.from("erp_creative_statuses").select("key,label,label_en,color,sort_order,is_terminal,is_approval_gate,is_active").order("sort_order", { ascending: true }),
    admin.from("erp_creative_status_transitions").select("from_key,to_key,label,kind").order("sort_order", { ascending: true }),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return { all: (st ?? []) as TwStatus[], transitions: (tr ?? []) as TwTransition[] };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const today = twToday();
  try {
    const status = request.nextUrl.searchParams.get("status");
    if (status) {
      if (!/^[a-z_]{2,30}$/.test(status)) return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
      const [{ all }, { data, error }] = await Promise.all([
        statusesOf(admin),
        admin.from("erp_creative_tasks").select("id, task_no, title, due_date, assignee_id").eq("status", status).not("is_active", "is", false).limit(500),
      ]);
      if (error) throw new Error(error.message);
      const term = !!all.find((s) => s.key === status)?.is_terminal;
      const rows = (data ?? []) as { id: string; task_no: string | null; title: string | null; due_date: string | null; assignee_id: string | null }[];
      const names = await userLabelMap(admin, rows.map((r) => r.assignee_id));
      const tasks: TwTask[] = rows.map((r) => ({ id: r.id, task_no: r.task_no, title: r.title ?? "—", due_date: r.due_date, overdue_days: overdueDays(r.due_date, today, term), assignee: r.assignee_id ? names.get(r.assignee_id) ?? null : null }))
        .sort((a, b) => b.overdue_days - a.overdue_days || String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))
        .slice(0, 100);
      return NextResponse.json({ data: { tasks, total: rows.length }, error: null });
    }

    const since = new Date(Date.now() - TASK_WORKFLOW_MOVE_DAYS * 86400_000).toISOString();
    const logQ = () => admin.from("audit_logs").select("action, metadata").eq("entity_type", "creative_task").gte("created_at", since);
    const [{ all, transitions }, { data: rows, error: e1 }, { data: logs, error: e2 }, { data: logs2, error: e3 }] = await Promise.all([
      statusesOf(admin),
      admin.from("erp_creative_tasks").select("status, due_date").not("is_active", "is", false).limit(20000),
      logQ().like("action", "status:%").limit(20000),
      logQ().in("action", ["task_approve", "task_reject", "task_revise"]).limit(20000),
    ]);
    if (e1 || e2 || e3) throw new Error((e1 ?? e2 ?? e3)!.message);
    const counts = countTasks((rows ?? []) as { status: string | null; due_date: string | null }[], all, today);
    const statuses = shownStatuses(all, counts);
    const keys = new Set(statuses.map((s) => s.key));
    const out: TwData = {
      statuses, transitions: transitions.filter((t) => keys.has(t.from_key) && keys.has(t.to_key)), counts,
      moves: countMoves([...(logs ?? []), ...(logs2 ?? [])] as { action: string; metadata: unknown }[]), days: TASK_WORKFLOW_MOVE_DAYS, today,
    };
    return NextResponse.json({ data: out, error: null });
  } catch (e) {
    console.error("[creative-tasks/workflow]", e);
    return NextResponse.json({ error: "โหลดข้อมูลเส้นทางงานไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
