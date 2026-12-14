/**
 * 🧭 ตัวเลขของป๊อป "ตั้งค่า Workflow" (หน้า /tasks) — แท็บ งาน · คอนเทนต์ (โพสต์ + อัลบั้ม) · ช่าง Pattern
 *   GET ?flow=task|post|album|pt               → สถานะ + เส้นทาง + จำนวนต่อสถานะ (เปิดอยู่ · เกินกำหนด) + ย้ายขั้นใน 60 วัน
 *   GET ?flow=…&status=<key>                   → รายการในสถานะนั้น (เกินกำหนดก่อน · สูงสุด 100)
 *   สิทธิ์ตามหน้าของมันเอง: งาน/โพสต์ tasks.view · อัลบั้ม assets.view · Pattern pattern.view · อ่านอย่างเดียว · กติกา lib/task-workflow
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { loadContentAlbums } from "@/lib/content-albums-server";
import {
  ALBUM_FLOW, POST_FLOW, PT_FLOW, TASK_WORKFLOW_MOVE_DAYS, countMoves, countMovesWith, countTasks, isTwFlow, overdueDays, parsePostMove, parsePtMove, shownStatuses, twToday,
  type TwData, type TwFlow, type TwMove, type TwStatus, type TwTask, type TwTransition,
} from "@/lib/task-workflow";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Item = { id: string; no: string | null; title: string | null; status: string | null; due: string | null; who: string | null; whoId?: string | null };
const PERM: Record<TwFlow, string> = { task: "tasks.view", post: "tasks.view", album: "assets.view", pt: "pattern.view" };

async function taskStatuses(admin: Admin) {
  const [{ data: st, error: e1 }, { data: tr, error: e2 }] = await Promise.all([
    admin.from("erp_creative_statuses").select("key,label,label_en,color,sort_order,is_terminal,is_approval_gate,is_active").order("sort_order", { ascending: true }),
    admin.from("erp_creative_status_transitions").select("from_key,to_key,label,kind").order("sort_order", { ascending: true }),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return { all: (st ?? []) as TwStatus[], transitions: (tr ?? []) as TwTransition[] };
}
const flowDef = async (admin: Admin, flow: TwFlow) =>
  flow === "task" ? taskStatuses(admin) : { all: (flow === "post" ? POST_FLOW : flow === "album" ? ALBUM_FLOW : PT_FLOW).statuses, transitions: (flow === "post" ? POST_FLOW : flow === "album" ? ALBUM_FLOW : PT_FLOW).transitions };

/** รายการทั้งหมดที่ยังไม่ถูกลบ (สถานะ + วันครบกำหนด) */
async function itemsOf(admin: Admin, flow: TwFlow, status?: string): Promise<Item[]> {
  if (flow === "album") {
    const rows = await loadContentAlbums(admin);
    return rows.filter((a) => a.phase !== "wish").map((a) => ({ id: a.id, no: null, title: a.name, status: a.status.stage, due: a.due_date, who: a.assignees.map((x) => x.name).join(", ") || null }))
      .filter((a) => !status || a.status === status);
  }
  if (flow === "pt") {
    let q = admin.from("pattern_tickets").select("id, ticket_no, title, status, due_date, assignee_name").limit(5000);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return ((data ?? []) as { id: string; ticket_no: string | null; title: string | null; status: string; due_date: string | null; assignee_name: string | null }[])
      .map((r) => ({ id: r.id, no: r.ticket_no, title: r.title, status: r.status, due: r.due_date, who: r.assignee_name }));
  }
  const table = flow === "task" ? "erp_creative_tasks" : "erp_creative_content";
  const cols = flow === "task" ? "id, task_no, title, status, due_date, assignee_id" : "id, content_no, title, status, scheduled_at, assignee_id";
  let q = admin.from(table).select(cols).not("is_active", "is", false).limit(20000);
  if (flow === "post") q = q.not("is_template", "is", true);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Record<string, string | null>[]).map((r) => ({
    id: r.id as string, no: (flow === "task" ? r.task_no : r.content_no) ?? null, title: r.title, status: r.status,
    due: (flow === "task" ? r.due_date : r.scheduled_at)?.slice(0, 10) ?? null, who: null, whoId: r.assignee_id,
  }));
}

/** ย้ายขั้นใน 60 วัน (จาก audit_logs ของแต่ละชนิด) · อัลบั้ม = ไม่มีประวัติสถานะ (คิดสด) */
async function movesOf(admin: Admin, flow: TwFlow): Promise<TwMove[]> {
  if (flow === "album") return [];
  const since = new Date(Date.now() - TASK_WORKFLOW_MOVE_DAYS * 86400_000).toISOString();
  const logQ = (et: string) => admin.from("audit_logs").select("action, metadata").eq("entity_type", et).gte("created_at", since);
  if (flow === "task") {
    const [a, b] = await Promise.all([logQ("creative_task").like("action", "status:%").limit(20000), logQ("creative_task").in("action", ["task_approve", "task_reject", "task_revise"]).limit(20000)]);
    if (a.error || b.error) throw new Error((a.error ?? b.error)!.message);
    return countMoves([...(a.data ?? []), ...(b.data ?? [])] as { action: string; metadata: unknown }[]);
  }
  const r = flow === "pt" ? await logQ("pattern_tickets").like("action", "pattern.%").limit(20000) : await logQ("creative_content").like("metadata->>changes", "%\"status\"%").limit(20000);
  if (r.error) throw new Error(r.error.message);
  return countMovesWith((r.data ?? []) as { action: string; metadata: unknown }[], flow === "pt" ? parsePtMove : parsePostMove);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = request.nextUrl.searchParams;
  const flow: TwFlow = isTwFlow(sp.get("flow")) ? (sp.get("flow") as TwFlow) : "task";
  const denied = await guardApi(request, PERM[flow]); if (denied) return denied;
  const admin = supabaseAdmin();
  const today = twToday();
  try {
    const status = sp.get("status");
    if (status) {
      if (!/^[a-z_]{2,30}$/.test(status)) return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
      const [{ all }, rows] = await Promise.all([flowDef(admin, flow), itemsOf(admin, flow, status)]);
      const term = !!all.find((s) => s.key === status)?.is_terminal;
      const names = await userLabelMap(admin, rows.map((r) => r.whoId ?? null));
      const tasks: TwTask[] = rows.map((r) => ({ id: r.id, task_no: r.no, title: r.title ?? "—", due_date: r.due, overdue_days: overdueDays(r.due, today, term), assignee: r.who ?? (r.whoId ? names.get(r.whoId) ?? null : null) }))
        .sort((a, b) => b.overdue_days - a.overdue_days || String(a.due_date ?? "9999").localeCompare(String(b.due_date ?? "9999")))
        .slice(0, 100);
      return NextResponse.json({ data: { tasks, total: rows.length }, error: null });
    }
    const [{ all, transitions }, rows, moves] = await Promise.all([flowDef(admin, flow), itemsOf(admin, flow), movesOf(admin, flow)]);
    const counts = countTasks(rows.map((r) => ({ status: r.status, due_date: r.due })), all, today);
    const statuses = shownStatuses(all, counts);
    const keys = new Set(statuses.map((s) => s.key));
    const out: TwData = { statuses, transitions: transitions.filter((t) => keys.has(t.from_key) && keys.has(t.to_key)), counts, moves, days: TASK_WORKFLOW_MOVE_DAYS, today };
    return NextResponse.json({ data: out, error: null });
  } catch (e) {
    console.error("[creative-tasks/workflow]", flow, e);
    return NextResponse.json({ error: "โหลดข้อมูลเส้นทางไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
