"use client";

// ============================================================
// Creative Task Manager — ต่อข้อมูลจริง (Phase B)
// ของกลาง: StandaloneShell, DataTable, ERPModal, ConfirmDialog, ERPForm*,
//          UserPicker, ProductPicker, ActivityFeed
// ข้อมูลจาก /api/creative-tasks (ดู app/tasks/data.ts)
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { StandaloneShell } from "@/components/standalone-shell";
import { HoverImage } from "@/components/hover-image";
import { useAuth } from "@/components/auth";
import type { UserPickerValue } from "@/components/pickers";
import { useT } from "@/components/i18n";
import { useSWRLite } from "@/lib/swr-lite";
import type { ColumnDef } from "@tanstack/react-table";
import { OverviewKanban } from "./overview-kanban";
import { KanbanSettings } from "./kanban-settings";
import { CalendarBoard } from "./calendar-board";
import type { MarketingSkuLabel } from "@/lib/marketing/sku-list";
import { StatusBadge, PriorityBadge } from "./task-badges";
import { TASKS_SETTINGS_PERM } from "@/lib/creative-perms";

// ⚡ ของหนักที่ไม่ต้องใช้ตอนเปิดหน้า (ป๊อป/drawer/กระดานที่เลือกดูทีหลัง) → โหลดเมื่อเปิดใช้จริง
//    (เดิม import ตรง → หน้า /tasks โหลดโค้ด ~664KB เกือบ 3 เท่าหน้าทั่วไป · drawer ลากตัวพิมพ์ข้อความ ~150KB มาด้วย)
const CanvasBoard = dynamic(() => import("./canvas-board").then((m) => m.CanvasBoard), { ssr: false });
const WorkloadBoard = dynamic(() => import("./workload-board").then((m) => m.WorkloadBoard), { ssr: false });
const ReportBoard = dynamic(() => import("./report-board").then((m) => m.ReportBoard), { ssr: false });
const CreateTaskModal = dynamic(() => import("./create-task-modal").then((m) => m.CreateTaskModal), { ssr: false });
const QuickTaskModal = dynamic(() => import("./quick-task-modal").then((m) => m.QuickTaskModal), { ssr: false });
const WorkJobModal = dynamic(() => import("../marketing/skus/work-job-modal").then((m) => m.WorkJobModal), { ssr: false });   // 🛠 งานชุดรุ่น (ป๊อปเดียวกับหน้า SKU การตลาด)
const TaskWorkflowPopup = dynamic(() => import("@/components/task-workflow").then((m) => m.TaskWorkflowPopup), { ssr: false });   // 🧭 ตั้งค่า Workflow (ผังสถานะ + กฎ)
const KnowledgeDrawer = dynamic(() => import("./knowledge-drawer").then((m) => m.KnowledgeDrawer), { ssr: false });
const TaskDetailDrawer = dynamic(() => import("./task-detail-drawer").then((m) => m.TaskDetailDrawer), { ssr: false });
import { AssigneeStack } from "./assignee-avatar";
import { apiFetch } from "@/lib/api";
import { useNewParam } from "@/lib/open-param";
import { applyTaskTransition } from "./task-actions";
import { OverviewDashboard } from "./overview-dashboard";
import { ConnectionError } from "@/components/connection-error";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { arrangeMySubtasks, loadMySubView, DEFAULT_MYSUB_VIEW, type MySubView } from "./my-subtasks-view";
import { DEFAULT_THEME, mergeTheme, type OverviewTheme } from "./overview-theme";
import { type MetricDef } from "./metrics";
import { taskTypeLabel } from "./use-options";
import { TaskTypeChip } from "./task-type-chip";
import { useCreativeStatuses, transitionsFrom, isTerminal, canTransitionTo, statusLabel } from "./use-statuses";
import { useMediaQuery } from "@/lib/use-media-query";
import { usePageOwnsBottomBar } from "@/lib/app-shell-bar";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import type { MobileTab } from "./mobile-task-board";
// 📱 บอร์ดงานแบบแอปมือถือ — โหลดเฉพาะจอมือถือ (PC ไม่ต้องโหลดโค้ดนี้)
const MobileTaskBoard = dynamic(() => import("./mobile-task-board").then((m) => m.MobileTaskBoard), { ssr: false });
import { usePushToast, useToast } from "@/components/toast";
import { subStatusDot, subStatusLabel } from "./subtask-status";
import { EmptyState } from "@/components/state-views";
import { BrandFilterChip, useBrandParam } from "@/components/brand-hub/brand-filter";
import {
  PRIORITY_RANK, PRIORITY_META, priorityLabel, isOverdue,
  listTasks, deleteTask, updateTask,
  listCampaigns, listBrands, listMySubtasks,
  type CreativeTask, type CreativeStatus, type CreativePriority,
  type Campaign, type BrandOption, type MySubtask,
} from "./data";
import { Icon } from "@/components/icon";
import { SUBTASKS_RETIRED } from "@/lib/creative-tasks";
import { parentsFromParam } from "@/components/pickers/parent-param";
import type { ParentSkuPickerValue } from "@/components/pickers";
// 📂 ประวัติไฟล์ — โหลดเมื่อเปิดมุมมองนี้เท่านั้น (ไม่ถ่วงหน้างานหลัก)
const FileHistoryView = dynamic(() => import("./file-history-view").then((m) => m.FileHistoryView), { ssr: false });

// ============================================================
// Table columns + views
// ============================================================
type Tfn = (th: string, en: string) => string;
/** มุมมองของหน้างาน · files = ประวัติไฟล์ (ตัวแยกไฟล์ ERP ลงรูป/ย้ายอะไรไปไหน) */
type TaskView = "overview" | "queue" | "calendar" | "workload" | "report" | "kanban" | "canvas" | "files";
function makeColumns(t: Tfn): ColumnDef<CreativeTask>[] { return [
  { accessorKey: "task_no", header: t("เลขที่งาน", "Task no."), size: 140, cell: ({ getValue }) => <span className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 font-medium">{(getValue() as string) || "—"}</span> },
  {
    accessorKey: "title", header: t("ชื่องาน", "Title"),
    cell: ({ row }) => {
      const cover = row.original.cover_image_r2_key ? `/api/r2-image?key=${encodeURIComponent(row.original.cover_image_r2_key)}` : null;
      return (
        <div className="flex items-center gap-2 min-w-0">
          <HoverImage url={cover} size={34} previewSize={320} rounded="rounded-md" fallback={<Icon value="i:palette" />} />
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-800 line-clamp-1">{row.original.title}</div>
            <div className="text-xs text-slate-400 line-clamp-1">
              {row.original.task_type && <span>{taskTypeLabel(row.original.task_type)}</span>}
              {row.original.sku_code && <span> · <Icon value="i:package" className="mr-1" />{row.original.sku_code}</span>}
            </div>
          </div>
        </div>
      );
    },
  },
  { accessorKey: "brand_label", header: t("แบรนด์", "Brand"), size: 120, meta: { filterable: true }, cell: ({ row }) => row.original.brand_label ? <span className="inline-flex items-center gap-1.5 text-sm text-slate-700"><span className="h-2.5 w-2.5 rounded-full" style={{ background: row.original.brand_color || "#cbd5e1" }} />{row.original.brand_label}</span> : <span className="text-slate-300">—</span> },
  { accessorKey: "assignee_label", header: t("ผู้รับผิดชอบ", "Assignee"), size: 150, meta: { filterable: true }, cell: ({ row }) => { const a = row.original.assignees; return a && a.length ? <AssigneeStack list={a} /> : ((row.original.assignee_label as string) || <span className="text-slate-300">—</span>); } },
  { accessorKey: "priority", header: t("ความสำคัญ", "Priority"), size: 100, cell: ({ getValue }) => <PriorityBadge priority={getValue() as CreativePriority} /> },
  { accessorKey: "status", header: t("สถานะ", "Status"), size: 120, cell: ({ getValue }) => <StatusBadge status={getValue() as CreativeStatus} /> },
  { accessorKey: "progress_percent", header: t("คืบหน้า", "Progress"), size: 90, cell: ({ getValue }) => { const v = (getValue() as number) ?? 0; return <div className="flex items-center gap-1.5"><div className="h-1.5 w-12 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-violet-400" style={{ width: `${v}%` }} /></div><span className="text-[11px] text-slate-400">{v}%</span></div>; } },
  { accessorKey: "due_date", header: t("กำหนดส่ง", "Due date"), size: 110, cell: ({ row }) => { const row0 = row.original; if (!row0.due_date) return <span className="text-xs text-slate-400">—</span>; const od = isOverdue(row0); return <span className={`text-xs ${od ? "text-red-600 font-semibold" : "text-slate-500"}`}>{od && <Icon value="i:alert-triangle" className="mr-0.5" />}{row0.due_date}</span>; } },
]; }

/** true ตั้งแต่ครั้งแรกที่ open เป็น true แล้วค้างไว้ — ใช้หน่วงโหลดโค้ดป๊อปจนกว่าจะเปิดใช้จริง */
function useSeenOnce(open: boolean): boolean {
  const seen = useRef(false);
  if (open) seen.current = true;
  return seen.current;
}

// ============================================================
// Main page
// ============================================================
export default function TasksPage() {
  const { user, can } = useAuth();
  const canSettings = can(TASKS_SETTINGS_PERM as Parameters<typeof can>[0]);   // ตั้งค่าแอป/คลังความรู้ = ตามสิทธิ์ (เดิมเช็กตำแหน่งตรง ๆ)
  const t = useT();
  const COLUMNS = useMemo(() => makeColumns(t), [t]);
  const { statuses } = useCreativeStatuses();
  const [view, setView] = useState<TaskView>("overview");
  const [ovFilter, setOvFilter] = useState<"all" | "mine" | "review" | "overdue">("all"); // ตัวกรองตารางในภาพรวม (จากการ์ด)
  const [ovStatusFilter, setOvStatusFilter] = useState<string | null>(null);  // กรองสถานะเดียว — มาจากปุ่ม "ดูทั้งหมด" ในคอลัมน์ที่จบแล้ว
  const showAllStatus = useCallback((k: string) => { setOvStatusFilter(k); setOvFilter("all"); setView("overview"); }, []);
  const [ovTheme, setOvTheme] = useState<OverviewTheme>(DEFAULT_THEME); // ธีมหน้าภาพรวม "ของฉัน" (per-user)
  const [ovMetrics, setOvMetrics] = useState<MetricDef[]>([]); // การ์ดเมตริกของฉัน (per-user)
  const [mySubView, setMySubView] = useState<MySubView>(DEFAULT_MYSUB_VIEW); // จัดกลุ่ม/เรียงงานย่อยของฉัน (admin ตั้งกลาง)
  useEffect(() => { loadMySubView().then(setMySubView).catch(() => {}); }, []);

  // create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createParents, setCreateParents] = useState<ParentSkuPickerValue[] | null>(null);   // ?new=1&parent=CODE → ป๊อปสร้างงานเติมสินค้าให้
  const [createCampaign, setCreateCampaign] = useState<Campaign | null>(null);   // ปุ่ม "＋ เพิ่มงาน" บนการ์ดแคมเปญ → เลือกแคมเปญนั้นไว้ให้ใน Wizard
  const [quickOpen, setQuickOpen] = useState(false);   // งานด่วน (Quick Task)
  // 🛠 งานชุดรุ่น (Clearance/ลงเว็บ) — สร้างที่นี่ได้ → ได้การ์ดงานใน Task Manager ผูกไว้ (ติ๊กรุ่นที่หน้า SKU การตลาด)
  const [jobOpen, setJobOpen] = useState(false);
  const [jobLabels, setJobLabels] = useState<MarketingSkuLabel[]>([]);
  const createSeen = useSeenOnce(createOpen), quickSeen = useSeenOnce(quickOpen), jobSeen = useSeenOnce(jobOpen);
  const canJob = can("marketing.sku.manage" as Parameters<typeof can>[0]) && can("tasks.create" as Parameters<typeof can>[0]);
  const openJobCreate = async () => {
    setJobOpen(true);
    // ป้ายหลักไว้เลือก "ติดป้ายอัตโนมัติ" (Clearance = Clearance Products) — โหลดไม่ได้ก็สร้างงานได้ปกติ
    try {
      const j = await (await apiFetch("/api/marketing/sku-labels?kind=status")).json();
      if (Array.isArray(j?.data)) setJobLabels(j.data as MarketingSkuLabel[]);
    } catch { /* ignore */ }
  };
  // คลังความรู้
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);

  // detail drawer
  const [detailId, setDetailId] = useState<string | null>(null);


  const pushToast = usePushToast();   // แจ้งเตือนผ่าน toast กลาง (components/toast)

  // โหลดข้อมูลแบบ stale-while-revalidate (ของกลาง) — กลับเข้าหน้านี้ใหม่ = โชว์ทันที แล้วอัปเดตเงียบ
  // poll ทุก 45 วิ (เฉพาะตอนเปิดแท็บ · กลับมาที่แท็บ = โหลดใหม่ทันที · มีคนแก้ในหน้านี้ = broadcast ให้ทุกจอทันที)
  // (เดิม 20 วิ — แต่ละรอบต่อฐานข้อมูลหลายทอด ยิงซ้ำทั้งวันทุกเครื่อง เกินจำเป็น)
  const tasksSWR = useSWRLite("creative:tasks:all", () => listTasks({ sort_by: "updated_at", sort_dir: "desc" }), { refreshMs: 45000, timeoutMs: 15000 });
  const subsSWR = useSWRLite("creative:my-subtasks", () => listMySubtasks(), { refreshMs: 45000, timeoutMs: 15000 });
  const brandsSWR = useSWRLite("creative:brands", () => listBrands());
  const campaignsSWR = useSWRLite("creative:campaigns", () => listCampaigns());
  // ลิงก์จากหน้าแบรนด์ (/brand-hub): ?brand=<id> → ทุกมุมมองเห็นเฉพาะงานของแบรนด์นั้น (ชิปด้านบนกด "ดูทุกแบรนด์" ได้)
  const [brandOnly, clearBrandOnly] = useBrandParam();
  const allTasks = useMemo(() => tasksSWR.data ?? [], [tasksSWR.data]);
  const tasks = useMemo(() => (brandOnly ? allTasks.filter((tk) => tk.brand_id === brandOnly) : allTasks), [allTasks, brandOnly]);
  const mySubs = useMemo(() => subsSWR.data ?? [], [subsSWR.data]);
  // "งานของฉัน" คำนวณจากข้อมูลที่โหลดมาแล้ว (งานที่ฉันเป็นผู้รับผิดชอบ ∪ งานที่มีงานย่อยของฉัน)
  // — ตัด query mine ที่ยิงซ้ำทุก 20 วิ ออก (นิยามเดียวกับ server taskIdsForUser)
  const myTasks = useMemo(() => {
    const uid = user?.id;
    if (!uid) return [];
    const subTaskIds = new Set(mySubs.map((s) => s.task_id));
    return tasks.filter((tk) => subTaskIds.has(tk.id) || tk.assignee_id === uid || (tk.assignees ?? []).some((a) => a.id === uid));
  }, [tasks, mySubs, user?.id]);
  const brands = useMemo(() => brandsSWR.data ?? [], [brandsSWR.data]);
  const campaigns = useMemo(() => campaignsSWR.data ?? [], [campaignsSWR.data]);
  const loading = tasksSWR.loading; // โชว์ skeleton เฉพาะตอนยังไม่เคยมีข้อมูลจริง
  const loadFailed = !!tasksSWR.error && allTasks.length === 0; // โหลดพลาด + ยังไม่เคยมีข้อมูล → โชว์หน้า "เชื่อมต่อไม่ได้"

  // เปิด drawer งานอัตโนมัติจากลิงก์ /tasks?task=<id> (เช่นกดมาจากการ์ดบน Canvas)
  // และรองรับ /tasks?view=table|queue|kanban|canvas|overview (เช่นลิงก์ "งานทั้งหมด" จากหน้าแคมเปญ)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const tid = sp.get("task"); if (tid) setDetailId(tid);
    // /tasks?workflow=<แท็บ> → เปิดป๊อปตั้งค่า Workflow ที่แท็บนั้น (เช่น ลิงก์ "กล่องจากไลน์" ที่บอทไลน์ Ref ตอบในกลุ่ม)
    const wf = sp.get("workflow"); if (wf) { try { localStorage.setItem("task-workflow-tab", wf); } catch { /* โหมดส่วนตัว */ } setWorkflowOpen(true); }
    const v = sp.get("view");
    if (v === "queue" || v === "calendar" || v === "workload" || v === "report" || v === "kanban" || v === "canvas" || v === "overview" || v === "files") setView(v);
    else if (v === "table") setView("overview");   // แท็บตารางถูกรวมเข้าภาพรวมแล้ว → ลิงก์เดิมมาที่ภาพรวม
    // /tasks?new=1&parent=CODE1,CODE2 → เปิดป๊อปสร้างงานพร้อมสินค้า (ทางลัด "สร้างงาน" จากหน้าสินค้าที่ขายได้)
    if (sp.get("new") === "1" && sp.get("parent")) void parentsFromParam(sp.get("parent")).then((p) => { setCreateCampaign(null); setCreateParents(p); setCreateOpen(true); });
  }, []);

  // เรียลไทม์ (ของกลาง Supabase broadcast — ไม่แตะ RLS ตารางงาน): มีคนแก้ → ทุกจอ revalidate เอง ไม่ต้อง refresh
  const chRef = useRef<ReturnType<typeof supabaseBrowser.channel> | null>(null);
  const revalidateAll = useCallback(() => { void tasksSWR.revalidate(true); void subsSWR.revalidate(true); }, [tasksSWR, subsSWR]);
  useEffect(() => {
    const ch = supabaseBrowser.channel("creative-board", { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "changed" }, () => revalidateAll()).subscribe();
    chRef.current = ch;
    return () => { try { supabaseBrowser.removeChannel(ch); } catch { /* noop */ } chRef.current = null; };
  }, [revalidateAll]);

  // หลังบันทึก/ลบ → โหลดงานใหม่ + กระจาย broadcast ให้จออื่นอัปเดตทันที
  const reload = useCallback(async () => {
    await Promise.all([tasksSWR.revalidate(true), subsSWR.revalidate(true)]);
    try { chRef.current?.send({ type: "broadcast", event: "changed", payload: {} }); } catch { /* noop */ }
  }, [tasksSWR, subsSWR]);

  // ธีมหน้าภาพรวม "ของฉัน" — มีธีมส่วนตัวใช้เลย · ไม่มี → ใช้ธีมเริ่มต้นของทีม (ถ้าแอดมินตั้งไว้)
  useEffect(() => {
    (async () => {
      try {
        const j = await apiFetch("/api/user-prefs?key=tasks_overview_theme").then((r) => r.json());
        if (j && !j.error && j.value && Object.keys(j.value).length > 0) { setOvTheme(mergeTheme(j.value)); return; }
        const tj = await apiFetch("/api/ui-config?key=tasks_overview_theme_default").then((r) => r.json());
        if (tj && !tj.error && tj.value && Object.keys(tj.value).length > 0) setOvTheme(mergeTheme(tj.value));
      } catch { /* ใช้ค่าเริ่มต้น */ }
    })();
  }, []);
  // sweep แจ้งเตือน "ใกล้/เกินกำหนด" ให้ผู้รับผิดชอบ (lazy ตอนเปิดหน้า, กันซ้ำวันละครั้ง) — fire-and-forget
  // เครื่องนี้ส่งไปแล้ววันนี้ (เวลาไทย) → ไม่ต้องยิงซ้ำทุกครั้งที่เปิดหน้า (server กันซ้ำอยู่แล้ว แต่เสียรอบเปล่า)
  useEffect(() => {
    const day = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    try { if (localStorage.getItem("tasks:reminders-swept") === day) return; } catch { /* ไม่มี storage = ยิงตามเดิม */ }
    void apiFetch("/api/creative-tasks/reminders").then((r) => { if (r.ok) { try { localStorage.setItem("tasks:reminders-swept", day); } catch { /* noop */ } } }).catch(() => {});
  }, []);
  const saveTheme = useCallback((th: OverviewTheme) => {
    setOvTheme(th);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "tasks_overview_theme", value: th }) });
  }, []);
  // การ์ดเมตริกของฉัน — โหลดครั้งเดียว + บันทึกเมื่อแก้
  useEffect(() => { apiFetch("/api/user-prefs?key=tasks_metric_cards").then((r) => r.json()).then((j) => { if (j && !j.error && Array.isArray(j.value)) setOvMetrics(j.value); }).catch(() => {}); }, []);
  const saveMetrics = useCallback((list: MetricDef[]) => {
    setOvMetrics(list);
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "tasks_metric_cards", value: list }) });
  }, []);

  // "รอตรวจ" = จำนวนงานย่อยที่ส่งมาในคิว (ไม่ใช่งานสถานะ need_review) — ให้ตรงกับตารางคิว
  // ยิงเฉพาะเมื่อข้อมูลงานเปลี่ยนจริง (ลายเซ็น จำนวน+updated_at ล่าสุด) — ไม่ยิงซ้ำทุก poll ที่ข้อมูลเท่าเดิม
  const tasksStamp = useMemo(() => `${tasks.length}:${tasks[0]?.updated_at ?? ""}`, [tasks]);
  const [reviewPending, setReviewPending] = useState<number | null>(null);
  useEffect(() => { void apiFetch("/api/creative-tasks/review-queue?count=1").then((r) => r.json()).then((j) => { if (typeof j.pending === "number") setReviewPending(j.pending); }).catch(() => {}); }, [tasksStamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => ({
    total: tasks.length,
    mine: myTasks.length,
    overdue: tasks.filter(isOverdue).length,
    review: reviewPending ?? tasks.filter((tk) => tk.status === "need_review").length,
  }), [tasks, myTasks, reviewPending]);

  // ---- create ----
  const openCreate = () => { setCreateCampaign(null); setCreateParents(null); setCreateOpen(true); };
  const openCreateInCampaign = (c: Campaign) => { setCreateCampaign(c); setCreateParents(null); setCreateOpen(true); };
  useNewParam(can("tasks.create" as Parameters<typeof can>[0]), openCreate);   // ลิงก์ `?new=1` (คำสั่งลัดจาก Global Search) → เปิดฟอร์มสร้างใหม่ให้เลย

  // ---- workflow (เส้นทาง + ชนิด อ่านจาก DB) — ใช้ของกลาง applyTaskTransition ----
  const applyMove = useCallback(async (task: CreativeTask, toKey: string, force?: boolean) => {
    const ok = await applyTaskTransition(task, toKey, { pushToast, force });
    if (ok) await reload();
  }, [pushToast, reload]);

  // ปฏิทิน: เปลี่ยนวันส่ง (ทีละงาน / ทั้งชุด) — จอเปลี่ยนทันที · บันทึกผ่าน updateTask (API เดิม มี audit) · แจ้งผลมีปุ่มย้อนกลับ
  const toastApi = useToast();
  const setDueBatch = useCallback(async (moves: { task: CreativeTask; to: string | null }[]) => {
    const list = moves.filter((m) => (m.task.due_date ? String(m.task.due_date).slice(0, 10) : null) !== m.to);
    if (!list.length) return;
    const before = allTasks;
    const apply = (pairs: { id: string; to: string | null }[]) => tasksSWR.mutate((tasksSWR.data ?? []).map((x) => { const p = pairs.find((q) => q.id === x.id); return p ? { ...x, due_date: p.to } : x; }));
    apply(list.map((m) => ({ id: m.task.id, to: m.to })));
    const res = await Promise.allSettled(list.map((m) => updateTask(m.task.id, { due_date: m.to })));
    const failed = res.filter((r) => r.status === "rejected").length;
    await reload();
    if (failed) { pushToast("error", t(`เปลี่ยนวันไม่สำเร็จ ${failed} งาน`, `${failed} failed`)); if (failed === list.length) { tasksSWR.mutate(before); return; } }
    const label = list.length === 1 ? `"${list[0].task.title}"` : t(`${list.length} งาน`, `${list.length} tasks`);
    toastApi.undo(t(`เปลี่ยนวันส่ง ${label} แล้ว`, `Moved ${label}`), async () => {
      apply(list.map((m) => ({ id: m.task.id, to: m.task.due_date ? String(m.task.due_date).slice(0, 10) : null })));
      await Promise.allSettled(list.map((m) => updateTask(m.task.id, { due_date: m.task.due_date ? String(m.task.due_date).slice(0, 10) : null })));
      await reload();
    }, { ms: 8000 });
  }, [allTasks, tasksSWR, reload, pushToast, toastApi, t]);
  const shiftYmd = (s: string, n: number) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

  // 📱 มือถือ: ภาพรวม / บอร์ด / คิวของฉัน → บอร์ดแบบแอป (ชิปสถานะ + รายการ + แถบล่าง) · มุมมองอื่นใช้หน้าเดิม · PC ไม่เปลี่ยน
  const isPhone = useMediaQuery("(max-width: 767px)");
  const phoneBoard = isPhone && (view === "overview" || view === "kanban" || view === "queue");
  usePageOwnsBottomBar(phoneBoard);
  const [mobileTab, setMobileTab] = useState<MobileTab>("all");
  const [viewsSheet, setViewsSheet] = useState(false);
  // ปัดการ์ดย้ายสถานะ → แจ้งผลมีปุ่มย้อนกลับ (ย้อนตามเส้นทาง ถ้าไม่มีทางกลับ = ส่งแบบ force ให้ server เช็กสิทธิ์)
  const mobileMove = useCallback(async (task: CreativeTask, to: string, force?: boolean) => {
    const prev = task.status;
    const ok = await applyTaskTransition(task, to, { pushToast, force });
    if (!ok) return false;
    await reload();
    toastApi.undo(t(`${task.task_no ?? ""} → ${statusLabel(to)}`, `${task.task_no ?? ""} → ${statusLabel(to)}`), async () => {
      if (await applyTaskTransition({ ...task, status: to as CreativeTask["status"] }, prev, { pushToast, force: !canTransitionTo(to, prev), comment: t("ย้อนกลับจากการปัดการ์ด", "Undo from swipe") })) await reload();
    });
    return true;
  }, [pushToast, reload, toastApi, t]);

  // บอร์ด WIP: สร้างงานอื่นๆ เสร็จ → แจ้งผล + ย้อนกลับ (ลบงานที่เพิ่งสร้าง · ลบแบบเก็บไว้ก่อนของ API เดิม)
  const onOtherCreated = useCallback(async (r: { id: string; task_no: string; title: string }) => {
    await reload();
    toastApi.undo(t(`สร้าง ${r.task_no} ${r.title} แล้ว`, `Created ${r.task_no} ${r.title}`), async () => {
      try { await deleteTask(r.id); await reload(); } catch (e) { pushToast("error", (e as Error).message); }
    });
  }, [reload, toastApi, pushToast, t]);
  // ค้นงานที่ปิดแล้วย้อนหลัง (งานเก่าที่ไม่ได้โหลดมา) — ช่องปิดแล้วบนบอร์ด WIP
  const searchClosedRemote = useCallback((q: string) => listTasks({ search: q, sort_by: "updated_at", sort_dir: "desc" }), []);

  const onDelete = async (id: string) => { try { await deleteTask(id); pushToast("info", t("ลบงานแล้ว", "Task deleted")); setDetailId(null); await reload(); } catch (e) { pushToast("error", (e as Error).message); } };

  return (
    <StandaloneShell title={t("งาน Creative (Task Manager)", "Creative Tasks")} icon="i:palette" accent="violet">
      {/* Header */}
      {/* แถบหัว — ซ่อนทั้งแถบบนหน้าภาพรวม (ปุ่มทั้งหมดมีใน Hero + ทางลัด ของภาพรวมแล้ว) */}
      {view !== "overview" && !phoneBoard && (
      <div className="bg-white border-b border-slate-200 px-8 py-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{t("งาน Creative", "Creative Tasks")}</h1>
            <p className="text-slate-500 mt-1">{t("ถ่ายรูป · แต่งรูป · Banner · Video · ลงสินค้า · Social — ตารางกลาง · Workflow · อนุมัติ", "Photo · Retouch · Banner · Video · Listing · Social — central table · workflow · approval")}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/tasks/campaigns" className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:ad" className="mr-1" />{t("แคมเปญ", "Campaigns")}</Link>
            <a href="/tasks/content-calendar" className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:calendar" className="mr-1" />{t("ปฏิทินคอนเทนต์", "Content calendar")}</a>
            <a href="/tasks/settings?tab=templates" className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:repeat" className="mr-1" />{t("เทมเพลต", "Templates")}</a>
            <button onClick={() => setKnowledgeOpen(true)} className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:books" className="mr-1" />{t("ความรู้", "Knowledge")}</button>
            <button onClick={() => setWorkflowOpen(true)} className="h-10 px-4 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"><Icon value="i:route" className="mr-1" />{t("ตั้งค่า Workflow", "Workflow settings")}</button>
            {canSettings && <a href="/tasks/settings" className="h-10 px-3 inline-flex items-center text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50" title={t("ตั้งค่าสิทธิ์", "Settings")}><Icon value="i:settings" /></a>}
            <button onClick={() => setQuickOpen(true)} className="h-10 px-4 text-amber-700 bg-amber-50 border border-amber-200 text-sm font-medium rounded-lg hover:bg-amber-100 transition-colors"><Icon value="i:bolt" className="mr-1" />{t("งานด่วน", "Quick task")}</button>
            {canJob && <button onClick={() => void openJobCreate()} title={t("งานเป็นชุดหลายรุ่น + เช็กลิสต์ต่อรุ่น (Clearance / ลงเว็บ) — ติ๊กที่หน้า SKU การตลาด", "Batch job over many models with a per-model checklist")} className="h-10 px-4 text-violet-700 bg-violet-50 border border-violet-200 text-sm font-medium rounded-lg hover:bg-violet-100 transition-colors"><Icon value="i:tool" className="mr-1" />{t("งานชุดรุ่น", "Model batch")}</button>}
            <button onClick={openCreate} className="h-10 px-4 bg-violet-600 text-white text-sm font-medium rounded-lg hover:bg-violet-700 transition-colors">＋ {t("สร้างงาน", "New task")}</button>
          </div>
        </div>
        <div className="flex gap-3 mt-4">
          <StatChip label={t("งานทั้งหมด", "All tasks")} value={counts.total} onClick={() => { setOvFilter("all"); setView("overview"); }} />
          <StatChip label={t("งานของฉัน", "My tasks")} value={counts.mine} tone="violet" onClick={() => setView("queue")} active={view === "queue"} />
          <StatChip label={t("รอตรวจ", "In review")} value={counts.review} tone="amber" onClick={() => { setOvFilter("review"); setView("overview"); }} />
          <StatChip label={t("เกินกำหนด", "Overdue")} value={counts.overdue} tone="red" onClick={() => { setOvFilter("overdue"); setView("overview"); }} />
        </div>
      </div>
      )}

      <div className="px-8 py-6 space-y-5">
        {/* เมนูมุมมอง — บนภาพรวมย้ายเข้า Hero แล้ว (ส่งเป็น viewSwitcher) · มุมมองอื่นโชว์ตรงนี้ */}
        {view !== "overview" && !phoneBoard && <ViewSwitcher view={view} setView={setView} t={t} />}
        <BrandFilterChip brandId={brandOnly} brands={brands} onClear={clearBrandOnly} count={tasks.length} />

        {loadFailed ? (
          <ConnectionError onRetry={() => void reload()} retrying={loading} />
        ) : loading ? (
          <div className="py-20 text-center text-slate-400">{t("กำลังโหลดข้อมูล...", "Loading data...")}</div>
        ) : phoneBoard ? (
          <MobileTaskBoard tasks={tasks} myTasks={myTasks} statuses={statuses} reviewCount={counts.review}
            tab={view === "queue" ? "mine" : mobileTab} onTab={(tb) => { setMobileTab(tb); if (view === "queue") setView("overview"); }}
            onOpen={(id) => setDetailId(id)} onMove={mobileMove} onCreate={openCreate}
            onCalendar={() => setView("calendar")} onReview={() => { window.location.href = "/tasks/review"; }} onOtherViews={() => setViewsSheet(true)} otherTypes={ovTheme.kanban.wipOtherTypes} cardCfg={ovTheme.kanban} />
        ) : (
          <>
            {view === "overview" && (
              <OverviewDashboard
                userName={user?.name}
                userId={user?.id ?? null}
                counts={counts}
                myTasks={myTasks}
                mySubs={mySubs}
                campaigns={campaigns}
                tasks={tasks}
                brands={brands}
                columns={COLUMNS}
                filter={ovFilter}
                onFilter={(f) => { setOvFilter(f); setOvStatusFilter(null); }}
                statusFilter={ovStatusFilter}
                onClearStatusFilter={() => setOvStatusFilter(null)}
                onStatusFilter={(k) => setOvStatusFilter(k)}
                theme={ovTheme}
                canUpload={can("files.upload")}
                onThemeChange={saveTheme}
                statuses={statuses}
                viewSwitcher={<ViewSwitcher view={view} setView={setView} t={t} onHero />}
                onSetDue={can("tasks.edit" as never) ? (task, d) => void setDueBatch([{ task, to: d }]) : undefined}
                onMoveStatus={(taskId, to) => { const found = tasks.find((x) => x.id === taskId); if (found) applyMove(found, to); }}
                onSetField={async (taskId, field, value) => { try { await updateTask(taskId, { [field]: value }); await reload(); } catch (e) { pushToast("error", (e as Error).message); } }}
                isAdmin={user?.role === "admin"}
                canSettings={canSettings}
                onOpenTask={(id) => setDetailId(id)}
                onCreate={openCreate}
                onCreateInCampaign={can("tasks.create" as Parameters<typeof can>[0]) ? openCreateInCampaign : undefined}
                canCreate={can("tasks.create" as Parameters<typeof can>[0])}
                onReopenTask={(task, to) => void mobileMove(task, to)}
                onOtherCreated={(r) => void onOtherCreated(r)}
                searchClosedRemote={searchClosedRemote}
                onQuickCreate={() => setQuickOpen(true)}
                onOpenKnowledge={() => setKnowledgeOpen(true)}
                onOpenWorkflow={() => setWorkflowOpen(true)}
                onChanged={reload}
                metrics={ovMetrics}
                onMetricsChange={saveMetrics}
                mySubView={mySubView}
              />
            )}

            {view === "queue" && <QueueView tasks={myTasks} subtasks={mySubs} mySubView={mySubView} onOpen={(id) => setDetailId(id)} onMove={applyMove} onCreate={openCreate} />}

            {view === "calendar" && (
              <CalendarBoard tasks={tasks} onCardClick={(id) => setDetailId(id)}
                onSetDue={can("tasks.edit" as never) ? (task, d) => void setDueBatch([{ task, to: d }]) : undefined}
                onSetDueMany={can("tasks.edit" as never) ? (list, delta) => void setDueBatch(list.map((task) => ({ task, to: delta === null || !task.due_date ? null : shiftYmd(String(task.due_date), delta) }))) : undefined}
                onStatus={(task, to) => void applyMove(task, to)} />
            )}

            {view === "workload" && <WorkloadBoard tasks={tasks} onCardClick={(id) => setDetailId(id)} />}

            {view === "report" && <ReportBoard tasks={tasks} />}

            {view === "kanban" && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-xs text-slate-400"><Icon value="i:bulb" className="mr-1" />{t("ลากการ์ดข้ามคอลัมน์เพื่อเปลี่ยนสถานะ · คลิกการ์ดเพื่อดูรายละเอียด · ปรับการ์ด/จัดกลุ่มที่ปุ่มตั้งค่า", "Drag cards across columns · click to view · adjust via Settings")}</p>
                  <KanbanSettings cfg={ovTheme.kanban} onChange={(k) => saveTheme({ ...ovTheme, kanban: k })} accent={ovTheme.accent} />
                </div>
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                  <OverviewKanban tasks={tasks} statuses={statuses} brands={brands} cfg={ovTheme.kanban} accent={ovTheme.accent}
                    onMoveStatus={(taskId, to) => { const found = tasks.find((x) => x.id === taskId); if (found) applyMove(found, to); }}
                    onSetField={async (taskId, field, value) => { try { await updateTask(taskId, { [field]: value }); await reload(); } catch (e) { pushToast("error", (e as Error).message); } }}
                    onCardClick={(id) => setDetailId(id)} onShowAllStatus={showAllStatus} />
                </div>
              </div>
            )}

            {view === "canvas" && (
              <div>
                <p className="text-xs text-slate-400 mb-2"><Icon value="i:bulb" className="mr-1" />{t("ลากการ์ดอิสระ · ปล่อยในโซนสถานะเพื่อเปลี่ยนสถานะ · วาดกล่อง/โน้ต/ลูกศร/วางรูปได้ · ดับเบิลคลิกการ์ด = ดูรายละเอียด", "Drag cards freely · drop into a status zone to change status · draw boxes/notes/arrows/images · double-click a card to view details")}</p>
                <CanvasBoard tasks={tasks} statuses={statuses} startMaximized onAddTask={openCreate} onCardClick={(id) => setDetailId(id)} onMove={(taskId, to, force) => { const found = tasks.find((x) => x.id === taskId); if (found) applyMove(found, to, force); }} />
              </div>
            )}

            {view === "files" && <FileHistoryView />}
          </>
        )}
      </div>

      {/* 📱 มุมมองอื่น (จากปุ่ม ⋯ บนบอร์ดมือถือ) */}
      <BottomSheet open={viewsSheet} onClose={() => setViewsSheet(false)} title={t("มุมมองอื่น", "Other views")}>
        <div className="space-y-1.5 pb-2">
          {viewList(t).map((v) => (
            <button key={v.k} type="button" onClick={() => { setViewsSheet(false); setView(v.k); }}
              className={`flex h-12 w-full items-center gap-2 rounded-xl border px-3 text-left text-sm ${view === v.k ? "border-violet-300 bg-violet-50 font-medium text-violet-700" : "border-slate-200 bg-white text-slate-700"}`}>
              {v.icon}{v.label}
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Create modal (ของกลาง — ใช้ร่วมกับ Campaign Canvas) */}
      {/* เปิดครั้งแรกค่อยโหลดโค้ดป๊อป (หลังจากนั้นค้างไว้ — ปิดแล้วเปิดใหม่ไม่ต้องโหลดซ้ำ) */}
      {createSeen && <CreateTaskModal open={createOpen} onClose={() => setCreateOpen(false)} pushToast={pushToast} presetCampaign={createCampaign} presetProducts={createParents ? { parents: createParents } : null}
        onCreated={async (newTask) => { pushToast("success", `${t("สร้างงาน", "Task created")} ${newTask.task_no}`); await reload(); }} />}

      {/* 🛠 งานชุดรุ่น → สร้างงานแล้วส่งเข้า Task Manager ทันที (การ์ดผูกกัน · % ซิงก์เอง) → เปิดการ์ดให้ดู */}
      {canJob && jobSeen && (
        <WorkJobModal open={jobOpen} onClose={() => setJobOpen(false)} job={null} labels={jobLabels}
          onSaved={async (job) => {
            setJobOpen(false);
            try {
              const r = await apiFetch(`/api/marketing/work-jobs/${job.id}/task`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
              const j = await r.json().catch(() => ({}));
              if (!r.ok || j.error) throw new Error(j.error || t("ส่งเข้า Task Manager ไม่สำเร็จ", "Could not add to Task Manager"));
              pushToast("success", t(`สร้างงานชุดรุ่น “${job.name}” แล้ว (${j.data?.task_no ?? ""}) — กด “ใส่รุ่น” ในการ์ดเพื่อเลือกรุ่น`, `Batch job “${job.name}” created`));
              await reload();
              if (j.data?.task_id) setDetailId(String(j.data.task_id));
            } catch (e) {
              pushToast("error", `${t("สร้างงานชุดรุ่นแล้ว แต่", "Job created but")} ${e instanceof Error ? e.message : ""} — ${t("กด “📋 ส่งเข้า Task Manager” ที่หน้า SKU การตลาดได้", "use “Send to Task Manager” on the Marketing SKUs page")}`);
            }
          }} />
      )}

      {quickSeen && <QuickTaskModal open={quickOpen} onClose={() => setQuickOpen(false)} pushToast={pushToast}
        me={user ? ({ id: user.id, name: user.name } as UserPickerValue) : null}
        onCreated={async () => { await reload(); }} />}

      {/* Detail drawer */}
      {detailId && (
        <TaskDetailDrawer
          taskId={detailId} brands={brands} campaigns={campaigns}
          onClose={() => setDetailId(null)} onChanged={reload}
          onMove={applyMove} onDelete={onDelete} pushToast={pushToast}
        />
      )}

      {/* คลังความรู้ — แก้ไขได้ (ของกลางในโมดูล) */}
      {workflowOpen && <TaskWorkflowPopup onClose={() => setWorkflowOpen(false)} onOpenTask={(id) => { setWorkflowOpen(false); setDetailId(id); }} />}
      {knowledgeOpen && <KnowledgeDrawer onClose={() => setKnowledgeOpen(false)} canEdit={canSettings} pushToast={pushToast} />}

      <BgJobsDock />
    </StandaloneShell>
  );
}

function ViewToggleBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: string; label: string }) {
  return <button onClick={onClick} className={`h-8 px-3 rounded-md text-sm font-medium transition-colors ${active ? "bg-white text-violet-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{icon} {label}</button>;
}
function StatChip({ label, value, tone = "slate", onClick, active }: { label: string; value: number; tone?: "slate" | "violet" | "red" | "amber"; onClick?: () => void; active?: boolean }) {
  const cls = { slate: "bg-slate-50 text-slate-700 border-slate-200", violet: "bg-violet-50 text-violet-700 border-violet-200", red: "bg-red-50 text-red-700 border-red-200", amber: "bg-amber-50 text-amber-700 border-amber-200" }[tone];
  return <button onClick={onClick} className={`px-3 py-1.5 rounded-lg border text-sm transition-all ${cls} ${active ? "ring-2 ring-violet-400" : "hover:brightness-95"}`}><span className="font-bold">{value}</span> <span className="opacity-70">{label}</span></button>;
}

// รายการมุมมอง — ใช้ร่วมกันระหว่างเมนู ☰ (PC) กับแผ่นล่าง "มุมมองอื่น" (มือถือ)
function viewList(t: Tfn): { k: TaskView; icon: ReactNode; label: string }[] {
  return [
    { k: "overview", icon: <Icon value="i:home" size={15} />, label: t("ภาพรวม", "Overview") },
    { k: "queue", icon: <Icon value="i:user" size={15} />, label: t("คิวงานของฉัน", "My queue") },
    { k: "calendar", icon: <Icon value="i:calendar" size={15} />, label: t("ปฏิทิน", "Calendar") },
    { k: "workload", icon: <Icon value="i:users" size={15} />, label: t("ภาระงาน", "Workload") },
    { k: "report", icon: <Icon value="i:chart-bar" size={15} />, label: t("รายงาน", "Report") },
    { k: "kanban", icon: <Icon value="i:layout-kanban" size={15} />, label: "Kanban" },
    { k: "canvas", icon: <Icon value="i:layout-dashboard" size={15} />, label: "Canvas" },
    { k: "files", icon: <Icon name="folder" size={15} />, label: t("ประวัติไฟล์", "File history") },
  ];
}

// เมนูเลือกมุมมอง (☰ ดรอปดาวน์) — โชว์ในแถบบน (มุมมองอื่น) หรือฝังใน Hero (onHero) ของหน้าภาพรวม
function ViewSwitcher({ view, setView, t, onHero }: {
  view: string;
  setView: (v: TaskView) => void;
  t: Tfn;
  onHero?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const VIEWS = viewList(t);
  const cur = VIEWS.find((v) => v.k === view) ?? VIEWS[0];
  const btnCls = onHero
    ? "inline-flex items-center gap-2 h-9 px-3.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-sm font-semibold backdrop-blur-sm"
    : "inline-flex items-center gap-2 h-9 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold";
  return (
    <div className="relative w-fit">
      <button onClick={() => setOpen((o) => !o)} className={btnCls}>
        <span>≡</span><span>{cur.icon} {cur.label}</span><span className={onHero ? "text-white/70" : "text-slate-400"}>▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-30 mt-1 w-52 bg-white border border-slate-200 rounded-lg shadow-lg py-1">
            {VIEWS.map((v) => (
              <button key={v.k} onClick={() => { setView(v.k); setOpen(false); }}
                className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 ${view === v.k ? "bg-violet-50 text-violet-700 font-medium" : "text-slate-700 hover:bg-slate-50"}`}>
                <span>{v.icon}</span>{v.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// Queue View — หน้าพนักงาน ปุ่มใหญ่ งานตัวเองเด่น
// ============================================================

function QueueView({ tasks, subtasks, mySubView, onOpen, onMove, onCreate }: {
  tasks: CreativeTask[]; subtasks: MySubtask[]; mySubView: MySubView; onOpen: (id: string) => void; onMove: (t: CreativeTask, toKey: string) => void; onCreate: () => void;
}) {
  const t = useT();
  const ordered = useMemo(() => [...tasks].filter((t) => !isTerminal(t.status)).sort((a, b) => {
    const pr = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    if (pr !== 0) return pr;
    return (a.due_date || "9999").localeCompare(b.due_date || "9999");
  }), [tasks]);

  if (ordered.length === 0 && subtasks.length === 0) {
    return (
      <EmptyState icon={<Icon value="i:confetti" />} title={t("ไม่มีงานค้างในคิวของคุณ", "Your queue is clear")} hint={t("งาน/งานย่อยที่มอบหมายให้คุณจะแสดงที่นี่ เรียงตามความสำคัญและกำหนดส่ง", "Tasks and subtasks assigned to you will appear here, sorted by priority and due date")} action={{ label: <>＋ {t("สร้างงาน", "New task")}</>, onClick: onCreate }} />
    );
  }

  return (
    <div className="space-y-3">
      {/* งานย่อยของฉัน */}
      {!SUBTASKS_RETIRED && subtasks.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-sm font-semibold text-slate-700 mb-2"><Icon value="i:puzzle" className="mr-1" />{t("งานย่อยของฉัน", "My subtasks")} ({subtasks.length})</p>
          <div className="space-y-3">
            {arrangeMySubtasks(subtasks, mySubView).map((g) => (
              <div key={g.key}>
                {g.label && <p className="text-[11px] font-semibold text-slate-500 mb-1">{g.label} ({g.items.length})</p>}
                <div className="space-y-1.5">
                  {g.items.map((s) => (
                    <div key={s.id} className="flex items-center gap-2 border border-slate-100 rounded-lg px-3 py-2 hover:border-violet-200 cursor-pointer" onClick={() => onOpen(s.task_id)} title={t("กดเพื่อเปิดงาน → เริ่ม/ส่งงาน", "Click to open task → start / submit")}>
                      <span className={`h-2 w-2 rounded-full shrink-0 ${subStatusDot(s.status)}`} title={subStatusLabel(s.status)} />
                      <div className="flex-1 min-w-0">
                        <span className="text-sm text-slate-700">{s.title}</span>
                        <span className="ml-2 text-[10px] text-slate-400">{subStatusLabel(s.status)}</span>
                        {s.priority && s.priority !== "normal" && <span className="ml-2 text-[10px] text-slate-400">· {priorityLabel(s.priority as CreativePriority)}</span>}
                        {s.required_before_next && <span className="ml-2 text-[10px] bg-amber-50 text-amber-700 border border-amber-200 rounded px-1">{t("ต้องเสร็จก่อน", "Must complete first")}</span>}
                        <div className="text-xs text-slate-400 truncate">↳ {s.task_no ? <span className="font-mono">{s.task_no}</span> : null} {s.task_title}</div>
                      </div>
                      {s.due_date && <span className="text-xs text-slate-400 shrink-0">{s.due_date}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {ordered.length > 0 && <p className="text-sm text-slate-500">{t("งานที่ต้องทำตอนนี้ · เรียงตามความสำคัญ + กำหนดส่ง", "Tasks to do now · sorted by priority + due date")} ({ordered.length})</p>}
      {ordered.map((task, i) => {
        const od = isOverdue(task);
        const actions = transitionsFrom(task.status);
        return (
          <div key={task.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm hover:border-violet-300 transition-colors">
            <div className="flex items-start gap-4">
              <div className="h-9 w-9 rounded-full bg-violet-50 text-violet-700 font-bold flex items-center justify-center shrink-0">{i + 1}</div>
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onOpen(task.id)}>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <PriorityBadge priority={task.priority} />
                  <StatusBadge status={task.status} />
                  {task.task_type && <TaskTypeChip code={task.task_type} />}
                </div>
                <p className="text-base font-semibold text-slate-800 leading-snug">{task.title}</p>
                <div className="flex items-center gap-3 text-xs text-slate-400 mt-1 flex-wrap">
                  <span className="font-mono">{task.task_no}</span>
                  {task.brand_label && <span>· {task.brand_label}</span>}
                  {task.sku_code && <span>· <Icon value="i:package" className="mr-1" />{task.sku_code}</span>}
                  {task.due_date && <span className={od ? "text-red-600 font-semibold" : ""}>· {od ? <><Icon value="i:alert-triangle" className="mr-1" />{t("เกินกำหนด", "Overdue")} </> : `${t("ส่ง", "Due")} `}{task.due_date}</span>}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 mt-3 flex-wrap pl-13">
              {actions.map((a) => (
                <button key={a.to_key} onClick={() => onMove(task, a.to_key)} className="h-9 px-4 text-sm font-medium rounded-lg bg-violet-600 text-white hover:bg-violet-700">{a.label}</button>
              ))}
              <button onClick={() => onOpen(task.id)} className="h-9 px-4 text-sm font-medium rounded-lg text-slate-600 border border-slate-200 hover:bg-slate-50"><Icon value="i:folder-open" className="mr-1" />{t("เปิดงาน", "Open task")}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

