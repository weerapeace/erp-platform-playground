"use client";

// ============================================================
// Overview Dashboard — หน้าแรกของแอป "จัดการงาน" (รวมตารางงานในตัว + แต่งเองได้ต่อคน)
// Hero ทักทาย (ธีมแต่งได้) + การ์ดสรุป (= ตัวกรอง, ไอคอน/สีแต่งได้) + ตารางกลางกรองตามการ์ด (ซ้าย 2/3) + แคมเปญ (ขวา 1/3) + ทางลัด
// ของกลาง: reuse ข้อมูลที่หน้า /tasks โหลดอยู่แล้ว + DataTable กลาง · ธีมต่อคนจาก user_ui_prefs
// ============================================================

import { Icon } from "@/components/icon";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useCtrlWheel } from "@/components/gallery-columns";
import Link from "next/link";
import { useT } from "@/components/i18n";
import { DataTable } from "@/components/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { OverviewKanban, WipBoard, isWipStatus } from "./overview-kanban";
import { TaskCard, taskCardCfg } from "./task-card";
import { ReviewQueueView } from "./review-queue-view";
import { KanbanSettings, CardStyleBar } from "./kanban-settings";
import { CalendarBoard } from "./calendar-board";
import { arrangeMySubtasks, DEFAULT_MYSUB_VIEW, type MySubView } from "./my-subtasks-view";
import { isTerminal, statusMeta, type Status } from "./use-statuses";
import { taskTypeLabel, useCreativeOptions } from "./use-options";
import { isOverdue, updateTask, bulkUpdateTasks, PRIORITY_META, priorityLabel, type CreativeTask, type Campaign, type MySubtask, type BrandOption, type CreativePriority } from "./data";
import { matchMetric, type MetricDef } from "./metrics";
import { MetricCardsManager } from "./metric-cards-manager";
import { CAMPAIGN_STATUS } from "./campaigns/campaign-status";
import { CARD_COLORS, hiddenCardsOf, hiddenShortcutsOf, SHORTCUT_LABELS, SHORTCUT_DEFAULT_ICONS, animIconOf, type ShortcutKey, type ShortcutAnim, heroStyle, pageStyle, fontStack, fontGoogleHref, OV_ZOOM, OV_DENSITY, type OverviewTheme, type CardKey, type CardTheme, type CardAlign, type KanbanView } from "./overview-theme";
import { DashboardPet, type PetAlertKind } from "./dashboard-pet";
import { GifPokeLayer } from "./gif-poke-layer";
import type { UserPickerValue } from "@/components/pickers";
import { subStatusDot, subStatusLabel } from "./subtask-status";
import { SUBTASKS_RETIRED } from "@/lib/creative-tasks";
import { otherTypesOf } from "@/lib/wip-board";
import { WipCalendar } from "./wip-calendar";
import { MyPatternTicketsBox, useMyPatternTickets } from "./my-pattern-tickets";
import { todayBangkok } from "@/lib/date";
import dynamic from "next/dynamic";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { Choice } from "@/components/choice";
import { listStorefronts } from "@/components/storefront-designer/api";
// แท็บแต่งหน้าร้าน — โหลดเมื่อเปิดแท็บเท่านั้น (ไม่ถ่วงหน้าแรก)
const StorefrontVersionList = dynamic(() => import("@/components/storefront-designer/version-list").then((m) => m.StorefrontVersionList), { ssr: false });
// ป๊อปเพิ่มงานอื่นๆ (บอร์ด WIP) — โหลดเมื่อกด ＋
// ⚡ ป๊อปส่ง GIF โหลดตอนกดเปิดครั้งแรก (ตรวจความเร็ว 2026-12-07)
// ⚡ ป๊อปแต่งหน้าภาพรวม (~60KB) โหลดตอนกดแต่งหน้าครั้งแรก — ค่าธีมอยู่ ./overview-theme (ตรวจความเร็ว 2026-12-07)
const OverviewCustomizer = dynamic(() => import("./overview-customizer").then((m) => m.OverviewCustomizer), { ssr: false });
const GifPokeModal = dynamic(() => import("./gif-poke-modal").then((m) => m.GifPokeModal), { ssr: false });
const OtherTaskCreateModal = dynamic(() => import("./other-task-create-modal").then((m) => m.OtherTaskCreateModal), { ssr: false });

const CSTATUS = Object.fromEntries(CAMPAIGN_STATUS.map((s) => [s.value, s]));
// จำนวนคอลัมน์การ์ดสรุปบนจอใหญ่ = จำนวนใบที่โชว์ (ซ่อนบางใบแล้วที่เหลือขยายเต็มแถว)
const CARD_GRID_LG: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };


export type OvFilter = "all" | "mine" | "review" | "overdue";
type WipTile = "overdue" | "today" | "week" | "review";
const assigneeIdsOf = (tk: CreativeTask): string[] => (tk.assignees?.length ? tk.assignees.map((a) => a.id) : tk.assignee_id ? [tk.assignee_id] : []);
/** งานนี้นับในช่องตัวเลขไหนบ้าง (กระดาน WIP) — วันที่เทียบแบบเวลาไทย (todayBangkok) */
function wipTileOf(tk: CreativeTask, today: string): WipTile[] {
  const out: WipTile[] = [];
  if (tk.status === "need_review") out.push("review");
  const due = tk.due_date ? String(tk.due_date).slice(0, 10) : null;
  if (due && tk.status !== "need_review") {
    if (due < today) out.push("overdue");
    else if (due === today) out.push("today", "week");
    else { const [y, m, d] = today.split("-").map(Number); const lim = new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10); if (due <= lim) out.push("week"); }
  }
  return out;
}
type Counts = { total: number; mine: number; overdue: number; review: number };

export function OverviewDashboard({
  userName, userId, counts, myTasks, mySubs, campaigns, tasks, brands, columns, filter, statusFilter = null, onClearStatusFilter, onStatusFilter, isAdmin, canSettings,
  theme, canUpload, onThemeChange, statuses, onMoveStatus, onSetField, viewSwitcher,
  onFilter, onOpenTask, onCreate, onCreateInCampaign, onQuickCreate, onOpenKnowledge, onOpenWorkflow, onChanged, metrics, onMetricsChange, mySubView = DEFAULT_MYSUB_VIEW,
  canCreate = true, onReopenTask, onOtherCreated, searchClosedRemote, onSetDue,
}: {
  /** เลื่อนกำหนดส่ง (ปฏิทินบนกระดาน WIP · หน้าแม่บันทึก + แจ้งผลมีปุ่มย้อนกลับ) · ไม่ส่ง = ไม่มีสิทธิ์แก้ */
  onSetDue?: (task: CreativeTask, ymd: string) => void;
  /** บอร์ด WIP: มีสิทธิ์สร้างงาน (ปุ่ม ＋ หัวช่อง) · เปิดงานที่ปิดอีกครั้ง · สร้างงานอื่นๆ เสร็จ · ค้นงานปิดย้อนหลัง */
  canCreate?: boolean;
  onReopenTask?: (task: CreativeTask, to: string) => void;
  onOtherCreated?: (r: { id: string; task_no: string; title: string }) => void;
  searchClosedRemote?: (q: string) => Promise<CreativeTask[]>;
  userName?: string;
  userId?: string | null;
  counts: Counts;
  myTasks: CreativeTask[];
  mySubs: MySubtask[];
  campaigns: Campaign[];
  tasks: CreativeTask[];
  brands: BrandOption[];
  columns: ColumnDef<CreativeTask>[];
  filter: OvFilter;
  statusFilter?: string | null;              // กรองตามสถานะเดียว (จากปุ่ม "ดูทั้งหมด" ในคอลัมน์ Kanban)
  onClearStatusFilter?: () => void;
  onStatusFilter?: (statusKey: string) => void;
  isAdmin: boolean;
  canSettings?: boolean;   // ปุ่มลัด ⚙️ ตั้งค่า — ตามสิทธิ์ตั้งค่าแอป (ไม่ส่ง = ใช้ isAdmin แบบเดิม)
  theme: OverviewTheme;
  canUpload: boolean;
  onThemeChange: (t: OverviewTheme) => void;
  statuses: Status[];
  onMoveStatus: (taskId: string, toKey: string) => void;
  onSetField: (taskId: string, field: string, value: string | null) => void;
  viewSwitcher?: ReactNode;   // เมนูเลือกมุมมอง (☰) — ฝังใน Hero
  onFilter: (f: OvFilter) => void;
  onOpenTask: (id: string) => void;
  onCreate: () => void;
  /** ปุ่ม "＋ เพิ่มงาน" บนการ์ดแคมเปญ (ไม่ส่ง = ไม่มีสิทธิ์สร้างงาน → ซ่อนปุ่ม) */
  onCreateInCampaign?: (c: Campaign) => void;
  onQuickCreate?: () => void;
  onOpenKnowledge: () => void;
  /** ปุ่มลัด "ตั้งค่า Workflow" (ป๊อปผังสถานะ + กฎแจ้งเตือน/อัตโนมัติ · components/task-workflow) */
  onOpenWorkflow?: () => void;
  onChanged?: () => void | Promise<void>;
  metrics: MetricDef[];
  onMetricsChange: (list: MetricDef[]) => void;
  mySubView?: MySubView;
}) {
  const t = useT();
  const [customizing, setCustomizing] = useState(false);
  const customizerSeen = useRef(false); if (customizing) customizerSeen.current = true;   // ⚡ โหลดป๊อปตอนเปิดครั้งแรก แล้วค้างไว้
  const [gifOpen, setGifOpen] = useState(false);
  const gifSeen = useRef(false); if (gifOpen) gifSeen.current = true;   // ⚡ โหลดป๊อปตอนเปิดครั้งแรก แล้วค้างไว้
  const [otherOpen, setOtherOpen] = useState(false);   // ป๊อปเพิ่มงานอื่นๆ (บอร์ด WIP)   // หน้าต่างส่ง GIF จิ้มเพื่อน
  const [gifReplyTo, setGifReplyTo] = useState<UserPickerValue | null>(null);   // ตอบกลับ → เติมผู้รับ
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [activeMetric, setActiveMetric] = useState<string | null>(null);   // การ์ดเมตริกที่กดอยู่ (กรองตาราง)
  const [typeFilter, setTypeFilter] = useState("");    // ประเภทงาน (Tab) — "" = ทั้งหมด
  const [brandFilter, setBrandFilter] = useState("");  // แบรนด์ (ชิป) — "" = ทั้งหมด
  const [kanbanSearch, setKanbanSearch] = useState(""); // ค้นหาในบอร์ด Kanban
  const [personFilter, setPersonFilter] = useState("");  // คน (ผู้รับผิดชอบ) — "" = ทุกคน (ตัวกรองบนกระดาน WIP)
  const [wipTile, setWipTile] = useState<WipTile | null>(null);   // ช่องตัวเลขบนกระดาน WIP ที่กดอยู่ (กรองบอร์ด)
  const isWip = theme.kanban.view === "wip";
  // 🧵 ตั๋วช่าง Pattern ของฉัน (กล่องใต้กระดาน WIP) — โหลดเฉพาะตอนอยู่ WIP
  // TODO(ต้องดูวันนี้): patternTickets.overdue = ตั๋วของฉันที่เลยกำหนด → บวกเข้าชิป "เลยกำหนด" ของแถบ "ต้องดูวันนี้"
  //   (แถบนั้นอยู่ในงานของ wt-tasklate ยังไม่ขึ้นสาขา feat/host-portable — ต่อสายเมื่องานนั้นลง)
  const patternTickets = useMyPatternTickets(isWip);
  const setKanbanView = (v: KanbanView) => onThemeChange({ ...theme, kanban: { ...theme.kanban, view: v } });
  // 🔍 Ctrl + ลูกกลิ้ง บนบอร์ด (เจ้าของขอ 2026-11-20 · ของกลาง useCtrlWheel)
  //   WIP = จำนวนการ์ดต่อแถวในช่องใหญ่ (1–6 · ค่าเดียวกับ ⚙️ คอลัมน์) · การ์ด = ขนาดการ์ด เล็ก/กลาง/ใหญ่ · จำต่อคนในธีมเดิม
  //   หมุนลง = ย่อ (เห็นมากขึ้น) · หมุนขึ้น = ขยาย · ป้ายบอกค่าแล้วหายเอง
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const [zoomMsg, setZoomMsg] = useState<string | null>(null);
  const zoomTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (zoomTimer.current) clearTimeout(zoomTimer.current); }, []);
  const flashZoom = (msg: string) => {
    setZoomMsg(msg);
    if (zoomTimer.current) clearTimeout(zoomTimer.current);
    zoomTimer.current = setTimeout(() => setZoomMsg(null), 900);
  };
  const boardWheelRef = useCtrlWheel((dir) => {
    const th = themeRef.current, k = th.kanban;
    if (k.view === "wip") {
      const cur = k.wipCols ?? 2;
      const next = Math.max(1, Math.min(6, cur + dir)) as NonNullable<typeof k.wipCols>;
      flashZoom(t(`${next} ต่อแถว`, `${next} per row`));
      if (next !== cur) onThemeChange({ ...th, kanban: { ...k, wipCols: next } });
    } else if (k.view === "kanban") {
      const order = ["sm", "md", "lg"] as const;
      const i = Math.max(0, order.indexOf((k.cardScale ?? "md") as (typeof order)[number]));
      const next = order[Math.max(0, Math.min(2, i - dir))];
      flashZoom(t(`การ์ด${({ sm: "เล็ก", md: "กลาง", lg: "ใหญ่" } as const)[next]}`, `${({ sm: "Small", md: "Medium", lg: "Large" } as const)[next]} cards`));
      if (next !== (k.cardScale ?? "md")) onThemeChange({ ...th, kanban: { ...k, cardScale: next } });
    }
  });
  const zoomBadge = zoomMsg && (
    <div className="pointer-events-none absolute right-3 top-3 z-20 rounded-full bg-slate-900/85 px-2.5 py-1 text-xs font-medium text-white shadow" aria-live="polite">{zoomMsg}</div>
  );

  // งานของฉัน = งานหลักของฉัน ∪ งานที่มีงานย่อย (subtask) ของฉัน
  const myTaskIds = useMemo(() => {
    const s = new Set(myTasks.map((tk) => tk.id));
    for (const sub of mySubs) if (sub.task_id) s.add(sub.task_id);
    return s;
  }, [myTasks, mySubs]);
  const mineCount = myTaskIds.size;

  // โหลดตัวเลือกประเภทงานจาก DB → ใช้ label สด (ผูกเป็น dependency ให้ชิปอัปเดตเมื่อโหลดเสร็จ)
  const { taskTypes } = useCreativeOptions();
  const typeLabelMap = useMemo(() => Object.fromEntries(taskTypes.map((o) => [o.value, o.label])), [taskTypes]);
  // ประเภทงานที่ "มีจริง" ในข้อมูล (no hardcode) → ทำ Tabs · เรียงตามชื่อ
  const typeOptions = useMemo(() => {
    const present = new Set<string>();
    for (const tk of tasks) if (tk.task_type) present.add(tk.task_type);
    return [...present].map((v) => ({ value: v, label: typeLabelMap[v] || taskTypeLabel(v) || v })).sort((a, b) => a.label.localeCompare(b.label, "th"));
  }, [tasks, typeLabelMap]);

  // การ์ดเมตริกเอง — บริบทนับ/กรอง + จำนวนต่อการ์ด + ตัวเลือกสำหรับตัวจัดการ
  const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const metricCtx = useMemo(() => ({ myTaskIds, today }), [myTaskIds, today]);
  const metricCounts = useMemo(() => Object.fromEntries((metrics ?? []).map((m) => [m.id, tasks.filter((tk) => matchMetric(tk, m.cond, metricCtx)).length])), [metrics, tasks, metricCtx]);
  const activeMetricDef = (metrics ?? []).find((m) => m.id === activeMetric) ?? null;
  const statusOptions = useMemo(() => { const s = new Set<string>(); for (const tk of tasks) if (tk.status) s.add(tk.status); return [...s].map((v) => ({ value: v, label: statusMeta(v).label })); }, [tasks]);
  const priorityOptions = useMemo(() => (Object.keys(PRIORITY_META) as CreativePriority[]).map((k) => ({ value: k, label: priorityLabel(k) })), [t]);

  // ตาราง: การ์ดเมตริก (ถ้ากด) → กรองด้วยเงื่อนไข · ไม่งั้นใช้การ์ดมาตรฐาน × ประเภท × แบรนด์
  const filteredTasks = useMemo(() => {
    let arr = activeMetricDef ? tasks.filter((tk) => matchMetric(tk, activeMetricDef.cond, metricCtx))
      : filter === "mine" ? tasks.filter((tk) => myTaskIds.has(tk.id))
      : filter === "review" ? tasks.filter((tk) => tk.status === "need_review")
      : filter === "overdue" ? tasks.filter(isOverdue)
      : tasks;
    if (statusFilter) arr = arr.filter((tk) => tk.status === statusFilter);   // มาจากปุ่ม "ดูทั้งหมด" ในคอลัมน์ Kanban (เสร็จ/ยกเลิก)
    if (typeFilter) arr = arr.filter((tk) => tk.task_type === typeFilter);
    if (brandFilter) arr = arr.filter((tk) => tk.brand_id === brandFilter);
    if (personFilter) arr = arr.filter((tk) => assigneeIdsOf(tk).includes(personFilter));
    return arr;
  }, [activeMetricDef, filter, statusFilter, typeFilter, brandFilter, personFilter, tasks, myTaskIds, metricCtx]);
  const filterLabel = statusFilter ? statusMeta(statusFilter).label : activeMetricDef ? activeMetricDef.label : filter === "mine" ? t("งานของฉัน", "My tasks") : filter === "review" ? t("รอตรวจ/อนุมัติ", "In review") : filter === "overdue" ? t("เกินกำหนด", "Overdue") : t("งานทั้งหมด", "All tasks");

  // มุมมอง "งานของฉัน" = 2 กลุ่ม: 🙋 ฉันทำ (เป็นผู้รับผิดชอบ/มีงานย่อย) · 📤 ฉันมอบหมายให้คนอื่น (ฉันสั่ง/สร้าง แต่ไม่ได้ทำเอง)
  const mineGroups = useMemo(() => {
    if (filter !== "mine" || activeMetric) return null;
    const applyTB = (arr: CreativeTask[]) => {
      let a = arr;
      if (typeFilter) a = a.filter((tk) => tk.task_type === typeFilter);
      if (brandFilter) a = a.filter((tk) => tk.brand_id === brandFilter);
      return a;
    };
    const assigneeIds = (tk: CreativeTask) => (tk.assignees?.length ? tk.assignees.map((a) => a.id) : tk.assignee_id ? [tk.assignee_id] : []);
    const isSoloMine = (tk: CreativeTask) => { const ids = assigneeIds(tk); return ids.length === 1 && ids[0] === userId; };
    const byDue = (a: CreativeTask, b: CreativeTask) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999");
    // ฉันทำ: งานเดี่ยว (มีแค่ฉัน) ขึ้นก่อน → แล้วเรียงตามกำหนดส่ง
    const doing = applyTB(tasks.filter((tk) => myTaskIds.has(tk.id)))
      .sort((a, b) => (Number(isSoloMine(b)) - Number(isSoloMine(a))) || byDue(a, b));
    // ฉันมอบหมาย: ฉันเป็นผู้มอบหมาย (หรือผู้สร้าง) แต่ไม่ได้อยู่ในผู้รับผิดชอบ
    const delegated = userId
      ? applyTB(tasks.filter((tk) => !myTaskIds.has(tk.id) && (tk.assigned_by_id === userId || tk.created_by === userId))).sort(byDue)
      : [];
    return { doing, delegated, isSoloMine };
  }, [filter, activeMetric, tasks, myTaskIds, userId, typeFilter, brandFilter]);

  // Kanban: กรองข้อความเพิ่ม (เลขที่/ชื่อ/ผู้รับผิดชอบ/แบรนด์/SKU)
  const searchedTasks = useMemo(() => {
    const q = kanbanSearch.trim().toLowerCase();
    if (!q) return filteredTasks;
    return filteredTasks.filter((tk) => `${tk.task_no ?? ""} ${tk.title} ${tk.assignee_label ?? ""} ${tk.brand_label ?? ""} ${tk.sku_code ?? ""}`.toLowerCase().includes(q));
  }, [filteredTasks, kanbanSearch]);
  // 📅 กระดาน WIP: งานที่ยังเดินอยู่ (ปฏิทิน + ช่องตัวเลข) · กดช่องตัวเลข = กรองบอร์ด (กดซ้ำ = ล้าง)
  const wipToday = todayBangkok();
  const wipOpen = useMemo(() => searchedTasks.filter((tk) => isWipStatus(tk.status)), [searchedTasks]);
  const wipCounts = useMemo(() => {
    const c: Record<WipTile, number> = { overdue: 0, today: 0, week: 0, review: 0 };
    for (const tk of wipOpen) { const k = wipTileOf(tk, wipToday); for (const x of k) c[x]++; }
    return c;
  }, [wipOpen, wipToday]);
  const kanbanTasks = useMemo(() => (isWip && wipTile ? searchedTasks.filter((tk) => wipTileOf(tk, wipToday).includes(wipTile)) : searchedTasks), [searchedTasks, isWip, wipTile, wipToday]);
  const personOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const tk of tasks) { if (!isWipStatus(tk.status)) continue; for (const a of tk.assignees ?? []) m.set(a.id, a.label); if (!tk.assignees?.length && tk.assignee_id) m.set(tk.assignee_id, tk.assignee_label ?? tk.assignee_id); }
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "th"));
  }, [tasks]);
  // ลากการ์ดจากบอร์ด (dnd-kit) ไปปล่อยบนวันในปฏิทิน → หา data-cal-day ใต้จุดที่ปล่อย → เลื่อนกำหนดส่ง
  const dropOnCalendar = onSetDue ? (taskId: string, x: number, y: number) => {
    const el = document.elementsFromPoint(x, y).map((n) => (n as HTMLElement).closest?.("[data-cal-day]")).find(Boolean) as HTMLElement | undefined;
    const day = el?.dataset.calDay; const task = tasks.find((tk) => tk.id === taskId);
    if (day && task && String(task.due_date ?? "").slice(0, 10) !== day) onSetDue(task, day);
  } : undefined;

  // แก้หลายงานพร้อมกัน (bulk) — เฉพาะฟิลด์ที่แก้ตรงได้ปลอดภัย (ไม่รวมสถานะ เพราะต้องผ่าน workflow)
  const bulkEditFields = useMemo(() => [
    { key: "priority", label: t("ความสำคัญ", "Priority"), type: "select" as const, options: (Object.keys(PRIORITY_META) as CreativePriority[]).map((k) => ({ value: k, label: priorityLabel(k) })) },
    { key: "task_type", label: t("ประเภทงาน", "Task type"), type: "select" as const, options: taskTypes },
    { key: "brand_id", label: t("แบรนด์", "Brand"), type: "select" as const, options: brands.map((b) => ({ value: b.id, label: b.name })) },
    { key: "due_date", label: t("กำหนดส่ง (YYYY-MM-DD)", "Due date (YYYY-MM-DD)"), type: "text" as const },
  ], [t, taskTypes, brands]);
  const onBulkEdit = async (edits: { row: CreativeTask; changes: Record<string, unknown> }[]) => {
    // แก้ทีเดียวหลายงานผ่าน bulk endpoint (คำขอเดียว) — ไม่วนยิงทีละงาน
    try {
      const r = await bulkUpdateTasks(edits.map((e) => ({ id: e.row.id, changes: e.changes })));
      if (onChanged) await onChanged();
      return { success: r.success, failed: r.failed };
    } catch {
      // endpoint ใช้ไม่ได้ (เช่นยังไม่ deploy) → fallback ยิงรายตัวแบบเดิม
      let success = 0, failed = 0;
      for (const e of edits) { try { await updateTask(e.row.id, e.changes); success++; } catch { failed++; } }
      if (onChanged) await onChanged();
      return { success, failed };
    }
  };

  // นับงานที่ยังไม่ปิดต่อแคมเปญ + แคมเปญที่กำลังทำ
  const openByCampaign = useMemo(() => {
    const m: Record<string, number> = {};
    for (const tk of tasks) if (tk.campaign_id && !isTerminal(tk.status)) m[tk.campaign_id] = (m[tk.campaign_id] ?? 0) + 1;
    return m;
  }, [tasks]);
  const activeCampaigns = useMemo(() => campaigns
    .filter((c) => c.status === "active" || c.status === "planning")
    .sort((a, b) => (openByCampaign[b.id] ?? 0) - (openByCampaign[a.id] ?? 0))
    .slice(0, 6), [campaigns, openByCampaign]);
  const campFolded = theme.kanban.campaignsFolded === true;   // กล่องแคมเปญพับอยู่ (จำต่อคน)
  const setCampFolded = (v: boolean) => onThemeChange({ ...theme, kanban: { ...theme.kanban, campaignsFolded: v } });
  // แท็บในกล่อง: แคมเปญที่กำลังทำ | แต่งหน้าร้าน (จำแท็บล่าสุดต่อคน · 2026-12-15) + ลากขยายความกว้างกล่อง (ของกลาง SplitHandle · จำต่อคน)
  const campTab = theme.kanban.campaignsTab === "storefront" ? "storefront" : "campaigns";
  const setCampTab = (v: "campaigns" | "storefront") => onThemeChange({ ...theme, kanban: { ...theme.kanban, campaignsTab: v } });
  const campSplit = useSplitWidth("tasks-campaign-box", { min: 288, max: 760, reserve: 560, cssVar: "--camp-w" });
  const campWide = (campSplit.width ?? 0) >= 400;
  // ตัวเลขบนแท็บ (2026-12-15): แคมเปญ = ที่กำลังทำทั้งหมด · หน้าร้าน = จำนวนเวอร์ชัน (ไม่นับถังขยะ · โหลดทีหลังไม่ถ่วงหน้าแรก · แท็บหน้าร้านรายงานค่าใหม่เองหลังสร้าง/ลบ)
  const activeCampaignCount = useMemo(() => campaigns.filter((c) => c.status === "active" || c.status === "planning").length, [campaigns]);
  const [sfCount, setSfCount] = useState<number | null>(null);
  const showCampBox = theme.show.campaigns;
  useEffect(() => {
    if (!showCampBox) return;
    let off = false;
    const h = setTimeout(() => { listStorefronts(false).then((r) => { if (!off) setSfCount((c) => c ?? r.length); }).catch(() => {}); }, 1500);
    return () => { off = true; clearTimeout(h); };
  }, [showCampBox]);

  const heroLine = mineCount > 0
    ? `${t("คุณมีงานในมือ", "You have")} ${mineCount} ${t("งาน", "tasks on your plate")}${counts.overdue ? ` · ${t("เกินกำหนด", "overdue")} ${counts.overdue}` : ""}`
    : t("ไม่มีงานค้างในมือคุณตอนนี้", "Nothing on your plate right now");
  // ทักทายตามเวลา (ใช้เมื่อไม่ได้ตั้งข้อความเอง)
  const hr = new Date().getHours();
  const greetWord = hr < 12 ? t("สวัสดีตอนเช้า", "Good morning") : hr < 17 ? t("สวัสดีตอนบ่าย", "Good afternoon") : t("สวัสดีตอนเย็น", "Good evening");
  const defaultTitle = `${greetWord}${userName ? " " + userName : ""}`;

  const cardMeta: { key: CardKey; value: number; label: string }[] = [
    { key: "all", value: counts.total, label: t("งานทั้งหมด", "All tasks") },
    { key: "mine", value: mineCount, label: t("งานของฉัน", "My tasks") },
    { key: "review", value: counts.review, label: t("รอตรวจ/อนุมัติ", "In review") },
    { key: "overdue", value: counts.overdue, label: t("เกินกำหนด", "Overdue") },
  ];
  // ซ่อน/โชว์การ์ดสรุปรายใบ (จำในธีมของคนนี้) · ยังไม่เคยปรับ = ซ่อนครบ 4 ใบ · ซ่อนใบที่กำลังกรองอยู่ = กลับไปดูงานทั้งหมด
  const hiddenCards = hiddenCardsOf(theme.show);
  const visibleCards = cardMeta.filter((m) => !hiddenCards.includes(m.key));
  const hiddenCardMeta = cardMeta.filter((m) => hiddenCards.includes(m.key));
  const setHiddenCards = (list: CardKey[]) => onThemeChange({ ...theme, show: { ...theme.show, hiddenCards: list } });
  const setCardHidden = (k: CardKey, hide: boolean) => {
    if (hide && filter === k && k !== "all") onFilter("all");
    setHiddenCards(hide ? [...hiddenCards.filter((x) => x !== k), k] : hiddenCards.filter((x) => x !== k));
  };
  // แผงตัวกรอง: ไม่ตั้ง = พับ (บอร์ดกว้างเต็ม) · กางค้างไว้ = จำต่อคน
  const filtersOpen = theme.show.filtersOpen === true;
  const setFiltersOpen = (v: boolean) => onThemeChange({ ...theme, show: { ...theme.show, filtersOpen: v } });

  // ทางลัด (ปุ่มสีใน Hero / เมนู "ทางลัด ▾" บนกระดาน WIP) — ซ่อนทีละปุ่มได้ที่ "แต่งหน้า → การ์ด & มุมมอง" · คอนเทนต์ชี้ปฏิทินคอนเทนต์
  const shortcutDefs = (() => {
    const hidden = hiddenShortcutsOf(theme.show);
    const defs: { k: ShortcutKey; icon: string; href?: string; onClick?: () => void; show?: boolean }[] = [
      { k: "campaigns", icon: "", href: "/tasks/campaigns" },
      { k: "content", icon: "", href: "/tasks/content-calendar" },
      { k: "templates", icon: "", href: "/tasks/settings?tab=templates" },
      { k: "review", icon: "", href: "/tasks/review" },
      { k: "knowledge", icon: "", onClick: onOpenKnowledge },
      { k: "trends", icon: "", href: "/tasks/trends" },
      { k: "samples", icon: "", href: "/tasks/samples" },
      { k: "workflow", icon: "", onClick: onOpenWorkflow, show: !!onOpenWorkflow },
      { k: "settings", icon: "", href: "/tasks/settings", show: canSettings ?? isAdmin },
    ];
    // ไอคอน: ที่ผู้ใช้เลือกเองรายปุ่ม (แต่งหน้า) ไม่งั้นค่าเริ่มต้น
    return defs.filter((x) => x.show !== false && !hidden.includes(x.k)).map((x) => ({ ...x, icon: theme.show.shortcutIcons?.[x.k] || SHORTCUT_DEFAULT_ICONS[x.k] }));
  })();
  const scAnim: ShortcutAnim = theme.show.shortcutAnim ?? "hover";
  const tilesShown = theme.kanban.wipTilesShown === true;   // กระดาน WIP: ช่องตัวเลข + แถวการ์ดสรุป ซ่อนไว้ก่อน (จำต่อคน)
  const setTilesShown = (v: boolean) => onThemeChange({ ...theme, kanban: { ...theme.kanban, wipTilesShown: v } });
  const heroImage = theme.hero.mode === "image" && !!theme.hero.imageUrl;
  const heroTitleCls = ({ sm: "text-base sm:text-lg", md: "text-lg sm:text-xl", lg: "text-xl sm:text-2xl", xl: "text-2xl sm:text-3xl" } as const)[theme.hero.titleSize ?? "lg"];
  const heroAlign = (theme.hero.align ?? "left") === "center" ? "text-center" : "";
  const cardIconSize = theme.cardIconSize ?? 18;
  const cardLabelSize = theme.cardLabelSize ?? 14;
  const cardValueSize = theme.cardValueSize ?? 24;
  const cardAlign = theme.cardAlign ?? "left";
  const density = OV_DENSITY[theme.density ?? "normal"];
  const fontFam = fontStack(theme.fontFamily) || undefined;
  const zoom = OV_ZOOM[theme.fontScale ?? "md"];

  // โหลด Google Font เมื่อเลือกฟอนต์ที่ต้องโหลด — ใส่ <link> ครั้งเดียวต่อฟอนต์
  useEffect(() => {
    const href = fontGoogleHref(theme.fontFamily);
    if (!href || document.querySelector(`link[data-ovfont="${href}"]`)) return;
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; l.setAttribute("data-ovfont", href);
    document.head.appendChild(l);
  }, [theme.fontFamily]);

  // ข้อมูลให้ PET: เกินกำหนด/รอตรวจ/ครบกำหนดวันนี้ + วันที่สร้างงานของฉัน (นับ "งานใหม่")
  const petData = useMemo(() => ({
    overdue: counts.overdue,
    review: counts.review,
    dueToday: myTasks.filter((tk) => tk.due_date === today && !isTerminal(tk.status)).length,
    myTaskDates: myTasks.map((tk) => tk.created_at).filter(Boolean),
  }), [counts.overdue, counts.review, myTasks, today]);
  const onPetAlert = (kind: PetAlertKind) => onFilter(kind === "review" ? "review" : kind === "overdue" ? "overdue" : "mine");

  const hasPageBg = theme.page.mode !== "none";
  return (
    <div className={`relative ${hasPageBg ? "rounded-2xl p-3 sm:p-4" : ""}`} style={{ ...pageStyle(theme.page), fontFamily: fontFam, zoom } as CSSProperties}>
      {theme.page.mode === "image" && <div className="absolute inset-0 rounded-2xl bg-white/45 pointer-events-none" />}
      <div className={`relative ${density.space}`}>
      {/* 🧱 กระดาน WIP = หัวสีตามธีม "แถบทักทาย" (แต่งหน้าได้) แถวเดียว + ทางลัดบนหัว ไอคอนขยับ (เจ้าของเลือกแบบ A 2026-12-06) */}
      {isWip && (
        <div className={`relative overflow-hidden rounded-2xl shadow-sm ${theme.anim?.heroGradient && theme.hero.mode === "gradient" ? "ov-anim-gradient" : ""}`} style={heroStyle(theme.hero)}>
          {heroImage && <div className="absolute inset-0 bg-black/35" />}
          <div className="relative px-4 py-3" style={{ color: theme.hero.textColor }}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="min-w-0">{viewSwitcher}</div>
              <h1 className="shrink-0 text-lg font-semibold leading-tight drop-shadow-sm">{theme.hero.title || t("งานทีมโปรดักชัน", "Production team tasks")}</h1>
              <span className="shrink-0 text-xs opacity-85">{wipOpen.length} {t("งานเดินอยู่", "active")}{wipCounts.overdue > 0 ? <> · <b className="font-semibold">{wipCounts.overdue} {t("เลยกำหนด", "overdue")}</b></> : null}</span>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {onQuickCreate && <HeaderShortcut icon="i:bolt" label={t("งานด่วน", "Quick task")} onClick={onQuickCreate} anim={scAnim} />}
                <HeaderShortcut icon="i:gift" label={t("ส่ง GIF", "Send GIF")} onClick={() => setGifOpen(true)} anim={scAnim} />
                <HeaderShortcut icon="i:palette" label={t("แต่งหน้า", "Customize")} onClick={() => setCustomizing(true)} anim={scAnim} />
                {canCreate && <button type="button" onClick={onCreate} style={{ color: theme.accent }} className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3.5 text-sm font-semibold shadow hover:bg-slate-50">＋ {t("เพิ่มงาน", "Add task")}</button>}
              </div>
            </div>
            {theme.show.shortcuts && shortcutDefs.length > 0 && (
              <div className="-mx-1 mt-2.5 flex gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
                {shortcutDefs.map((d, i) => (
                  <HeaderShortcut key={d.k} icon={d.icon} label={t(SHORTCUT_LABELS[d.k][0], SHORTCUT_LABELS[d.k][1])} href={d.href} onClick={d.onClick} color={theme.show.shortcutColors?.[d.k]} anim={scAnim} delay={i} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {isWip && (<>
        {/* ช่องตัวเลข = ตัวกรองบอร์ด (กดซ้ำ = ล้าง) · ซ่อนไว้ก่อน กดปุ่มตาในแถวกรองเพื่อโชว์ */}
        {tilesShown && <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {([["overdue", t("เลยกำหนด", "Overdue"), "text-rose-600"], ["today", t("ครบวันนี้", "Due today"), "text-slate-900"], ["week", t("ภายใน 7 วัน", "Next 7 days"), "text-slate-900"], ["review", t("รอตรวจ", "In review"), "text-amber-600"]] as const).map(([k, label, cls]) => (
            <button key={k} type="button" onClick={() => setWipTile((v) => (v === k ? null : k))} aria-pressed={wipTile === k}
              className={`rounded-xl border bg-white px-3 py-2 text-left shadow-sm transition-colors ${wipTile === k ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200 hover:border-slate-300"}`}>
              <div className="text-[11px] text-slate-500">{label}{wipTile === k ? <span className="ml-1 text-indigo-600">● {t("กรองอยู่", "filtering")}</span> : null}</div>
              <div className={`text-xl font-semibold tabular-nums ${cls}`}>{wipCounts[k]}</div>
            </button>
          ))}
        </div>}
        {/* ตัวกรอง แบรนด์ + คน (ใช้ทั้งปฏิทินและบอร์ด) */}
        <div className="flex flex-wrap items-center gap-2">
          <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} aria-label={t("แบรนด์", "Brand")} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700">
            <option value="">{t("ทุกแบรนด์", "All brands")}</option>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)} aria-label={t("คน", "Person")} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700">
            <option value="">{t("ทุกคน", "Everyone")}</option>
            {personOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button type="button" onClick={() => { if (tilesShown && wipTile) setWipTile(null); setTilesShown(!tilesShown); }} aria-pressed={tilesShown}
            title={t("โชว์/ซ่อน ช่องตัวเลขและการ์ดสรุป (จำต่อคน)", "Show/hide number tiles and summary cards")}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs ${tilesShown ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
            <Icon value="i:eye" />{tilesShown ? t("ซ่อนช่องตัวเลข", "Hide tiles") : t("โชว์ช่องตัวเลข", "Show tiles")}
          </button>
          {(brandFilter || personFilter || wipTile) && <button type="button" onClick={() => { setBrandFilter(""); setPersonFilter(""); setWipTile(null); }} className="h-8 rounded-lg px-2 text-xs text-violet-600 hover:bg-violet-50">✕ {t("ล้างตัวกรอง", "Clear filters")}</button>}
        </div>
        <WipCalendar tasks={wipOpen} onOpen={onOpenTask} onSetDue={onSetDue}
          pinned={theme.kanban.wipCalPinned === true} collapsed={theme.kanban.wipCalCollapsed === true}
          onPinned={(v) => onThemeChange({ ...theme, kanban: { ...theme.kanban, wipCalPinned: v } })}
          onCollapsed={(v) => onThemeChange({ ...theme, kanban: { ...theme.kanban, wipCalCollapsed: v } })} />
      </>)}
      {/* Hero (ธีมแต่งได้) — บนสุด: เมนูมุมมอง ☰ + ทักทาย + ปุ่ม + ทางลัด รวมในตัว · กระดาน WIP ใช้หัวขาวด้านบนแทน */}
      {!isWip && <div className={`relative rounded-2xl overflow-hidden shadow-sm text-white ${theme.anim?.heroGradient && theme.hero.mode === "gradient" ? "ov-anim-gradient" : ""}`} style={heroStyle(theme.hero)}>
        {heroImage && <div className="absolute inset-0 bg-black/35" />}
        {/* PET — แจ้งเตือนงาน (คลิกได้) หรือรูปลอยเฉย ๆ ถ้าปิดโหมดเตือน */}
        <DashboardPet petUrl={theme.hero.petUrl ?? null} lottieUrl={theme.hero.petLottieUrl ?? null} lottieData={theme.hero.petLottieData ?? null} frames={theme.hero.petFrames ?? null} cfg={theme.pet ?? { notify: false, overdue: true, review: true, dueToday: true, newTasks: true }} data={petData} onAlert={onPetAlert}
          onMove={(pos) => onThemeChange({ ...theme, pet: { ...(theme.pet ?? { notify: false, overdue: true, review: true, dueToday: true, newTasks: true }), posX: pos.x, posY: pos.y } })} />
        <div className="relative p-5 sm:p-6">
          {/* แถวบน: เมนูเลือกมุมมอง (ซ้าย) + ปุ่ม (ขวา) — มือถือ: ห่อบรรทัด */}
          <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
            <div className="min-w-0">{viewSwitcher}</div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button onClick={() => setGifOpen(true)} title={t("ส่ง GIF จิ้มเพื่อน", "Send a GIF to a colleague")}
                className="h-9 px-3 bg-white/20 hover:bg-white/30 text-white text-sm font-medium rounded-lg backdrop-blur-sm"><Icon value="i:gift" className="mr-1" />{t("ส่ง GIF", "Send GIF")}</button>
              <button onClick={() => setCustomizing(true)} title={t("แต่งหน้านี้ของฉัน", "Customize my overview")}
                className="h-9 px-3 bg-white/20 hover:bg-white/30 text-white text-sm font-medium rounded-lg backdrop-blur-sm"><Icon value="i:palette" className="mr-1" />{t("แต่งหน้า", "Customize")}</button>
              {onQuickCreate && <button onClick={onQuickCreate} title={t("เพิ่มงานเร็ว ๆ", "Quick add a task")}
                className="h-9 px-3 bg-white/20 hover:bg-white/30 text-white text-sm font-medium rounded-lg backdrop-blur-sm"><Icon value="i:bolt" className="mr-1" />{t("งานด่วน", "Quick")}</button>}
              {/* บอร์ด WIP มีปุ่ม ＋ ที่หัวช่องกำลังดำเนินการแทน (เจ้าของขอ 2026-12-04) */}
              {!(theme.kanban.view === "wip" && canCreate) && <button onClick={onCreate} style={{ color: theme.accent }} className="h-10 px-4 bg-white font-semibold rounded-xl shadow hover:bg-slate-50">＋ {t("สร้างงานใหม่", "New task")}</button>}
            </div>
          </div>
          {/* ทักทาย (ขนาด/ตำแหน่งปรับได้) */}
          <div className={heroAlign}>
            <h2 className={`${heroTitleCls} font-bold drop-shadow-sm`} style={{ color: theme.hero.textColor }}>{theme.hero.title || defaultTitle}</h2>
            <p className="text-sm mt-1 drop-shadow-sm opacity-90" style={{ color: theme.hero.textColor }}>{theme.hero.subtitle || heroLine}</p>
          </div>
          {/* ทางลัด — ในตัว Hero */}
          {theme.show.shortcuts && (
            <div className={`flex items-center gap-2 flex-wrap mt-4 ${theme.hero.align === "center" ? "justify-center" : ""}`}>
              <span className="text-xs font-semibold text-white/70 mr-0.5">{t("ทางลัด", "Shortcuts")}</span>
              {(() => {
                return shortcutDefs.map((d) => (
                  <ShortcutPill key={d.k} icon={d.icon} label={t(SHORTCUT_LABELS[d.k][0], SHORTCUT_LABELS[d.k][1])} href={d.href} onClick={d.onClick} />
                ));
              })()}
            </div>
          )}
        </div>
      </div>}

      {/* การ์ดสรุป = ตัวกรองตาราง (ไอคอน/สีแต่งได้) · ซ่อนรายใบได้ด้วยรูปตา (จำต่อคนในธีม show.hiddenCards — เจ้าของขอ 2026-10-26) */}
      {(!isWip || tilesShown) && visibleCards.length > 0 && (
        <div className={`grid grid-cols-2 ${CARD_GRID_LG[visibleCards.length] ?? "lg:grid-cols-4"} ${density.gap}`}>
          {visibleCards.map((m) => (
            <div key={m.key} className="relative group grid">
              <SummaryCard card={theme.cards[m.key]} value={m.value} label={theme.cards[m.key].label || m.label} iconSize={cardIconSize} labelSize={cardLabelSize} valueSize={cardValueSize} align={cardAlign} pad={density.cardPad} valueColor={theme.cardValueColor ?? null} labelColor={theme.cardLabelColor ?? null} animCls={`${theme.anim?.hover ? "ov-hover" : ""} ${theme.anim?.entrance ? "ov-enter" : ""}`}
                active={filter === m.key && !activeMetric} hint={filter === m.key && !activeMetric ? t("● กรองอยู่", "● filtering") : m.key === "review" ? t("กดดูคิวรอตรวจ", "tap to review") : t("กดเพื่อกรอง", "tap to filter")}
                onClick={() => { setActiveMetric(null); onFilter(m.key); }} />
              <button type="button" onClick={() => setCardHidden(m.key, true)} title={t("ซ่อนการ์ดนี้ (กดคืนได้ที่แถวด้านล่าง)", "Hide this card (restore from the row below)")} aria-label={t("ซ่อนการ์ด", "Hide card")}
                className="absolute top-1.5 right-1.5 h-6 w-6 rounded-md bg-white/80 text-slate-400 hover:text-slate-700 text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"><Icon value="i:eye" /></button>
            </div>
          ))}
        </div>
      )}

      {/* การ์ดเมตริกของฉัน (สร้างเอง) + ปุ่มจัดการ · กระดาน WIP: ซ่อนไว้ก่อน (ปุ่มตา "โชว์ช่องตัวเลข") */}
      {(!isWip || tilesShown) && <div className="flex items-center gap-2 flex-wrap">
        {/* การ์ดสรุปที่ซ่อนไว้ — กดเพื่อเอากลับมาโชว์ · ซ่อนครบ 4 ใบ (ค่าเริ่มต้น) = ปุ่มเดียวโชว์ทั้งหมด ไม่รกหน้า */}
        {hiddenCardMeta.length === cardMeta.length ? (
          <button type="button" onClick={() => setHiddenCards([])} title={t("โชว์การ์ดสรุป 4 ใบ (งานทั้งหมด / ของฉัน / รอตรวจ / เกินกำหนด) — ซ่อนรายใบได้ด้วยรูปตา", "Show the 4 summary cards — hide any one with the eye icon")}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-dashed border-slate-300 text-sm text-slate-400 hover:border-violet-300 hover:text-violet-600">
            ＋ {t("การ์ดสรุป", "Summary cards")} <span className="text-[11px]">({t(`ซ่อนอยู่ ${cardMeta.length} ใบ`, `${cardMeta.length} hidden`)})</span>
          </button>
        ) : hiddenCardMeta.map((m) => (
          <button key={m.key} type="button" onClick={() => setCardHidden(m.key, false)} title={t("กดเพื่อโชว์การ์ดนี้อีกครั้ง", "Show this card again")}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-dashed border-slate-300 text-sm text-slate-400 hover:border-violet-300 hover:text-violet-600">
            ＋ {theme.cards[m.key].label || m.label} <span className="text-[11px]">({t("ซ่อนอยู่", "hidden")})</span>
          </button>
        ))}
        {(metrics ?? []).map((m) => {
          const c = CARD_COLORS[m.color] ?? CARD_COLORS.slate;
          const on = activeMetric === m.id;
          return (
            <button key={m.id} onClick={() => setActiveMetric(on ? null : m.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 transition-all hover:shadow-sm ${c.box} ${on ? `ring-2 ${c.ring}` : ""}`}>
              <span className="text-base inline-flex"><Icon value={m.icon} /></span>
              <span className="text-sm font-medium">{m.label}</span>
              <span className="text-lg font-bold tabular-nums">{metricCounts[m.id] ?? 0}</span>
            </button>
          );
        })}
        <button onClick={() => setMetricsOpen(true)} className="inline-flex items-center gap-1 h-9 px-3 rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 hover:border-violet-300 hover:text-violet-600">
          ＋ {t("การ์ดเมตริกเอง", "Custom card")}
        </button>
      </div>}

      {/* งานย่อยของฉัน — แบนเนอร์ / รายการเต็ม (เมื่อกดการ์ด "งานของฉัน") */}
      {!SUBTASKS_RETIRED && mySubs.length > 0 && (
        filter === "mine" ? (
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
            <p className="text-sm font-semibold text-slate-700 mb-2"><Icon value="i:puzzle" className="mr-1" />{t("งานย่อยของฉัน", "My subtasks")} ({mySubs.length})</p>
            <div className="space-y-3">
              {arrangeMySubtasks(mySubs, mySubView).map((g) => (
                <div key={g.key}>
                  {g.label && <p className="text-[11px] font-semibold text-slate-500 mb-1">{g.label} ({g.items.length})</p>}
                  <div className="space-y-1.5">
                    {g.items.map((s) => {
                      const statusText = subStatusLabel(s.status);
                      const remain = s.due_date ? Math.ceil((new Date(`${s.due_date}T23:59:59`).getTime() - Date.now()) / 86400000) : null;
                      const remainText = remain == null ? "" : remain < 0 ? t(`เกินกำหนด ${-remain} วัน`, `${-remain}d overdue`) : remain === 0 ? t("ครบกำหนดวันนี้", "Due today") : t(`เหลือ ${remain} วัน`, `${remain}d left`);
                      return (
                      <button key={s.id} onClick={() => onOpenTask(s.task_id)} title={t("กดเพื่อเปิดงาน → เริ่ม/ส่งงาน", "Click to open task → start / submit")}
                        className="w-full flex items-center gap-2 border border-slate-100 rounded-lg px-3 py-2 hover:border-violet-200 text-left"
                        style={s.type_color ? { borderLeftColor: s.type_color, borderLeftWidth: 3 } : undefined}>
                        {s.cover_image_r2_key
                          ? <img src={`/api/r2-image?key=${encodeURIComponent(s.cover_image_r2_key)}&w=80`} alt="" className="h-9 w-9 rounded object-cover border border-slate-100 shrink-0" />
                          : <span className="h-9 w-9 rounded bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-300 text-xs shrink-0"><Icon value="i:photo" /></span>}
                        <span className={`h-2 w-2 rounded-full shrink-0 ${subStatusDot(s.status)}`} title={statusText} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-slate-800">{s.task_title || t("(ไม่มีชื่องาน)", "(untitled)")}</span>
                            <span className="text-sm" style={s.type_color ? { color: s.type_color } : undefined}>- {t(s.title, s.title_en || s.title)}</span>
                            <span className="text-[10px] text-slate-400">· {statusText}</span>
                            {s.required_before_next && <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 rounded px-1">{t("ต้องเสร็จก่อน", "Must finish first")}</span>}
                          </div>
                          {s.task_no && <div className="text-xs text-slate-400 truncate font-mono">↳ {s.task_no}</div>}
                        </div>
                        {s.due_date && (
                          <div className="text-right shrink-0 leading-tight">
                            <div className="text-xs text-slate-500"><Icon value="i:calendar" className="mr-1" />{s.due_date}</div>
                            <div className={`text-[11px] font-medium ${remain != null && remain < 0 ? "text-red-600" : remain != null && remain <= 2 ? "text-amber-600" : "text-slate-400"}`}>{remainText}</div>
                          </div>
                        )}
                      </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-100 text-xs text-amber-800">
            <Icon value="i:puzzle" />{t("งานย่อยของฉัน", "My subtasks")} {mySubs.length} {t("รายการ", "items")} · {t('กดการ์ด "งานของฉัน" เพื่อดูงานย่อย', 'tap the "My tasks" card to see subtasks')}
          </div>
        )
      )}

      {/* ── 3 คอลัมน์เรียงข้างกัน: ตัวกรอง (แคบ) | Kanban/ตาราง (กว้าง) | แคมเปญ (แคบ) ── */}
      <div ref={campSplit.containerRef} className="flex flex-col lg:flex-row gap-4 items-stretch">
        {/* คอลัมน์ 1 — ตัวกรอง: ประเภทงาน + แบรนด์ (แนวตั้ง) · พับได้ (ค่าเริ่มต้น = พับ → ปุ่มเล็กบนหัวบอร์ดแทน) */}
        {theme.show.filters && filtersOpen && (
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 lg:w-52 lg:shrink-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-500"><Icon value="i:search" className="mr-1" />{t("ตัวกรอง", "Filters")}</div>
              <button type="button" onClick={() => setFiltersOpen(false)} title={t("พับแผงตัวกรอง (บอร์ดกว้างขึ้น)", "Collapse filters (wider board)")} className="h-6 px-1.5 text-[11px] text-slate-400 border border-slate-200 rounded-md hover:text-slate-700 hover:bg-slate-50">◂ {t("พับ", "Hide")}</button>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 mb-1">{t("ประเภทงาน", "Type")}</div>
              <div className="flex flex-wrap lg:flex-col gap-1 items-start">
                <FilterTab active={!typeFilter} onClick={() => setTypeFilter("")} label={t("ทุกประเภท", "All types")} accent={theme.accent} />
                {typeOptions.map((o) => (
                  <FilterTab key={o.value} active={typeFilter === o.value} onClick={() => setTypeFilter(o.value)} label={o.label} accent={theme.accent} />
                ))}
              </div>
            </div>
            {brands.length > 0 && (
              <div>
                <div className="text-[11px] text-slate-400 mb-1">{t("แบรนด์", "Brand")}</div>
                <div className="flex flex-wrap lg:flex-col gap-1.5 items-start">
                  <BrandChip active={!brandFilter} onClick={() => setBrandFilter("")} label={t("ทั้งหมด", "All")} accent={theme.accent} />
                  {brands.map((b) => (
                    <BrandChip key={b.id} active={brandFilter === b.id} color={b.color} onClick={() => setBrandFilter(b.id)} label={b.name} accent={theme.accent} />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* คอลัมน์ 2 — งาน: การ์ด Kanban (ค่าเริ่มต้น) / ตาราง (กว้างสุด) · review = ตารางคิวรอตรวจในตัว */}
        <section className="flex-1 min-w-0 space-y-2">
          {/* ตัวกรองแบบพับ — ปุ่มกาง + ป้ายตัวกรองที่ใช้อยู่ (กด ✕ ล้างได้เลย) */}
          {theme.show.filters && !filtersOpen && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button type="button" onClick={() => setFiltersOpen(true)} title={t("กางแผงตัวกรอง (ประเภทงาน / แบรนด์)", "Show filters (type / brand)")}
                className="h-7 px-2.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-full hover:bg-slate-50 inline-flex items-center gap-1"><Icon value="i:search" />{t("ตัวกรอง", "Filters")} ▸</button>
              {typeFilter && (
                <button type="button" onClick={() => setTypeFilter("")} title={t("ล้างตัวกรองประเภทงาน", "Clear type filter")} className="h-7 px-2.5 text-xs text-violet-700 bg-violet-50 border border-violet-200 rounded-full hover:bg-violet-100">
                  {typeOptions.find((o) => o.value === typeFilter)?.label ?? typeFilter} ✕
                </button>
              )}
              {brandFilter && (
                <button type="button" onClick={() => setBrandFilter("")} title={t("ล้างตัวกรองแบรนด์", "Clear brand filter")} className="h-7 px-2.5 text-xs text-violet-700 bg-violet-50 border border-violet-200 rounded-full hover:bg-violet-100">
                  {brands.find((b) => b.id === brandFilter)?.name ?? t("แบรนด์", "Brand")} ✕
                </button>
              )}
            </div>
          )}
          {filter === "review" ? (
            <>
              <p className="text-sm font-semibold text-slate-700"><Icon value="i:hourglass" className="mr-1" />{t("รอตรวจ/อนุมัติ — งานย่อยที่ส่งมา", "Review queue — submitted subtasks")}</p>
              <ReviewQueueView onChanged={onChanged} />
            </>
          ) : mineGroups ? (
            <MyTasksView doing={mineGroups.doing} delegated={mineGroups.delegated} isSoloMine={mineGroups.isSoloMine} onOpenTask={onOpenTask} accent={theme.accent} columns={columns} />
          ) : (<>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {theme.kanban.view !== "table"
              ? <p className="flex flex-wrap items-center gap-2 whitespace-nowrap text-sm font-semibold text-slate-700">{theme.kanban.view === "wip" ? <><Icon value="i:hammer" /> WIP · {filterLabel}</> : filterLabel} ({theme.kanban.view === "wip" ? kanbanTasks.filter((tk) => isWipStatus(tk.status)).length : kanbanTasks.length})
                  {statusFilter && onClearStatusFilter && <button type="button" onClick={onClearStatusFilter} className="text-[11px] font-normal text-violet-600 border border-violet-200 rounded-full px-2 py-0.5 hover:bg-violet-50">✕ {t("ล้างตัวกรองสถานะ", "Clear status filter")}</button>}
                </p>
              : statusFilter && onClearStatusFilter
                ? <button type="button" onClick={onClearStatusFilter} className="text-[11px] text-violet-600 border border-violet-200 rounded-full px-2 py-0.5 hover:bg-violet-50">✕ {filterLabel} — {t("ล้างตัวกรอง", "Clear filter")}</button>
                : <span />}
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {(theme.kanban.view === "kanban" || theme.kanban.view === "wip") && (
                <input value={kanbanSearch} onChange={(e) => setKanbanSearch(e.target.value)}
                  placeholder={t("ค้นหาในบอร์ด...", "Search board...")}
                  className="h-8 w-40 max-w-[40vw] rounded-lg border border-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-200" />
              )}
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
                {([["kanban", "i:layout-kanban", t("การ์ด", "Cards")], ["wip", "i:hammer", "WIP"], ["calendar", "i:calendar", t("ปฏิทิน", "Calendar")], ["table", "i:table", t("ตาราง", "Table")]] as const).map(([v, icon, label]) => {
                  const on = theme.kanban.view === v;
                  return <button key={v} onClick={() => setKanbanView(v)} style={on ? { background: theme.accent } : undefined}
                    className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors ${on ? "text-white" : "text-slate-500 hover:text-slate-700"}`}><Icon value={icon} className="mr-1" />{label}</button>;
                })}
              </div>
              {/* หน้าตา + ขนาดการ์ด (กดครั้งเดียว) — จำนวนคอลัมน์ปรับละเอียดได้ใน ⚙️ */}
              {(theme.kanban.view === "kanban" || theme.kanban.view === "wip") && <CardStyleBar cfg={theme.kanban} onChange={(k) => onThemeChange({ ...theme, kanban: k })} accent={theme.accent} wip={theme.kanban.view === "wip"} />}
              {(theme.kanban.view === "kanban" || theme.kanban.view === "wip") && <KanbanSettings cfg={theme.kanban} onChange={(k) => onThemeChange({ ...theme, kanban: k })} accent={theme.accent} wip={theme.kanban.view === "wip"} />}
            </div>
          </div>
          {theme.kanban.view === "wip" ? (
            <div ref={boardWheelRef} title={t("Ctrl + ลูกกลิ้ง = ย่อ/ขยายการ์ด", "Ctrl + wheel = zoom cards")} className="relative bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              {zoomBadge}
              <WipBoard tasks={kanbanTasks} cfg={theme.kanban} accent={theme.accent} statusColors={theme.statusColors} anim={theme.anim}
                onMoveStatus={onMoveStatus} onCardClick={onOpenTask} onCfgChange={(k) => onThemeChange({ ...theme, kanban: k })}
                onCreate={canCreate ? onCreate : undefined} onCreateOther={canCreate ? () => setOtherOpen(true) : undefined}
                onReopen={onReopenTask} searchClosedRemote={searchClosedRemote} onDropOutside={dropOnCalendar} />
              {otherOpen && <OtherTaskCreateModal open={otherOpen} onClose={() => setOtherOpen(false)} brands={brands}
                otherTypes={otherTypesOf(theme.kanban.wipOtherTypes)} onCreated={(r) => onOtherCreated?.(r)} />}
            </div>
          ) : theme.kanban.view === "kanban" ? (
            <div ref={boardWheelRef} className="relative bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              {zoomBadge}
              <OverviewKanban tasks={kanbanTasks} statuses={statuses} brands={brands} cfg={theme.kanban} accent={theme.accent} statusColors={theme.statusColors} anim={theme.anim}
                onMoveStatus={onMoveStatus} onSetField={onSetField} onCardClick={onOpenTask}
                onShowAllStatus={(k) => { onStatusFilter?.(k); onThemeChange({ ...theme, kanban: { ...theme.kanban, view: "table" } }); }} />
            </div>
          ) : theme.kanban.view === "calendar" ? (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm p-3">
              <CalendarBoard tasks={kanbanTasks} onCardClick={onOpenTask} />
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <DataTable<CreativeTask>
                data={filteredTasks} columns={columns}
                title={`${filterLabel} (${filteredTasks.length})`}
                emptyMessage={t("ไม่มีงานในตัวกรองนี้", "No tasks in this filter")}
                searchPlaceholder={t("ค้นหา เลขที่ / ชื่องาน / ผู้รับผิดชอบ...", "Search no. / title / assignee...")}
                searchableKeys={["task_no", "title", "assignee_label", "brand_label", "sku_code"]}
                tableId="creative-tasks" exportFilename={t("งาน-creative", "creative-tasks")}
                selectable bulkEditFields={bulkEditFields} onBulkEdit={onBulkEdit}
                enableCards
                cardConfig={{ primary: "title", subtitle: "task_no", badges: ["status", "priority"], lines: ["assignee_label", "due_date", "brand_label"] }}
                onRowClick={(row) => onOpenTask(row.id)}
              />
            </div>
          )}
          {/* 🧵 งานช่าง Pattern ของฉัน (แบบ A · 2026-12-10) — ใต้กระดาน WIP · ว่าง = ซ่อน · กด = ลิ้นชักตั๋วทับหน้า */}
          {isWip && <MyPatternTicketsBox data={patternTickets} accent={theme.accent} />}
          </>)}
        </section>

        {/* คอลัมน์ 3 — แคมเปญที่กำลังทำ (แคบขวา, รายการแนวตั้ง) */}
        {/* พับได้ (ข้อ 1 · 2026-12-10 · จำต่อคนในธีม kanban.campaignsFolded): PC = แถบแนวตั้งแคบ "แคมเปญ · N" กดกาง · มือถือ/จอแคบ = แตะหัวเปิด-ปิด */}
        {theme.show.campaigns && campFolded && (
          <button type="button" onClick={() => setCampFolded(false)} aria-expanded={false}
            title={t("กางแคมเปญที่กำลังทำ", "Expand active campaigns")}
            className="flex items-center gap-2 bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-3 text-left hover:border-violet-300 hover:bg-violet-50/40 transition-colors lg:w-10 lg:shrink-0 lg:flex-col lg:justify-start lg:px-0 lg:py-3">
            <Icon value="i:ad" className="text-slate-500" />
            <span className="flex-1 text-sm font-semibold text-slate-700 lg:flex-none lg:[writing-mode:vertical-rl]">{t("แคมเปญ", "Campaigns")} · {activeCampaigns.length}</span>
            <Icon value="i:chevron-down" className="text-slate-400 lg:hidden" />
            <Icon value="i:chevron-left" className="hidden text-slate-400 lg:inline-block" />
          </button>
        )}
        {theme.show.campaigns && !campFolded && (<>
          {/* เส้นลากขยายความกว้างกล่อง (PC เท่านั้น · ดับเบิลคลิก = ค่าเริ่ม) */}
          <SplitHandle split={campSplit} className="hidden lg:flex -mx-3" label={t("ปรับความกว้างกล่อง", "resize the box")}
            title={t("ลากเพื่อปรับความกว้างกล่อง · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize the box · double-click = default")} />
          <section style={campSplit.style("18rem")} className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col lg:w-[var(--camp-w)] lg:shrink-0">
            <div className="flex items-center gap-1.5 px-2 py-2 border-b border-slate-100">
              {/* แท็บ: แคมเปญ | หน้าร้าน — ปุ่มสลับแคปซูลเต็มกว้าง (ของกลาง Choice one + fill · ไม่มีแถบเลื่อน ไม่ล้น · จำแท็บล่าสุด · แบบ A 2026-12-15) */}
              <Choice use="one" fill className="flex-1" value={campTab} onChange={setCampTab}
                options={[
                  { key: "campaigns", label: "แคมเปญ", label_en: "Campaigns", count: activeCampaignCount, title: t("แคมเปญที่กำลังทำ", "Active campaigns") },
                  { key: "storefront", label: "หน้าร้าน", label_en: "Storefront", icon: "i:building-store", count: sfCount, title: t("แต่งหน้าร้าน", "Storefront designer") },
                ]} />
              <button type="button" onClick={() => setCampFolded(true)} aria-label={t("พับเก็บ", "Collapse")} title={t("พับเก็บ", "Collapse")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <Icon value="i:chevron-up" className="lg:hidden" /><Icon value="i:chevron-right" className="hidden lg:inline-block" />
              </button>
            </div>
            {campTab === "storefront" ? <StorefrontVersionList wide={campWide} onCount={setSfCount} /> : (
            <div className="p-2">
              {activeCampaigns.length === 0 ? (
                <div className="py-8 text-center">
                  <div className="text-3xl mb-1"><Icon value="i:ad" /></div>
                  <p className="text-slate-500 text-sm">{t("ยังไม่มีแคมเปญที่กำลังทำ", "No active campaigns")}</p>
                  <Link href="/tasks/campaigns" className="mt-3 inline-flex items-center h-9 px-4 bg-violet-50 text-violet-700 text-sm font-medium rounded-lg hover:bg-violet-100">＋ {t("สร้างแคมเปญ", "New campaign")}</Link>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activeCampaigns.map((c) => {
                    const st = CSTATUS[c.status];
                    const open = openByCampaign[c.id] ?? 0;
                    return (
                      <div key={c.id} className="rounded-lg border border-slate-100 hover:border-violet-300 hover:bg-violet-50/40 transition-colors">
                        <a href={`/tasks/campaigns/${c.id}`} className="block w-full text-left px-3 pt-3 pb-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${st?.cls ?? "bg-slate-50 text-slate-500 border-slate-200"}`}>{st?.label() ?? c.status}</span>
                            {open > 0 && <span className="text-[11px] text-slate-500">{open} {t("งานค้าง", "open")}</span>}
                          </div>
                          <p className="text-sm font-semibold text-slate-800 mt-1.5 line-clamp-2">{c.name}</p>
                        </a>
                        {/* แถวล่าง: แบรนด์/ช่วงวัน (กดแล้วเปิดแคมเปญเหมือนเดิม) + ปุ่มเพิ่มงานในแคมเปญนี้ (แยกจากลิงก์ ห้ามซ้อน <button> ใน <a>) */}
                        <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
                          <a href={`/tasks/campaigns/${c.id}`} className="flex min-w-0 items-center gap-2 text-[11px] text-slate-400 flex-wrap">
                            {c.brand_label && <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: c.brand_color || "#cbd5e1" }} />{c.brand_label}</span>}
                            {(c.start_date || c.end_date) && <span><Icon value="i:calendar" className="mr-1" />{c.start_date ?? "?"} → {c.end_date ?? "?"}</span>}
                          </a>
                          {onCreateInCampaign && (
                            <button type="button" onClick={() => onCreateInCampaign(c)} title={t("สร้างงานใหม่ในแคมเปญนี้", "New task in this campaign")}
                              className="shrink-0 inline-flex items-center h-7 px-2.5 rounded-md border border-violet-200 bg-white text-[11px] font-medium text-violet-700 hover:bg-violet-50">
                              ＋ {t("เพิ่มงาน", "Add task")}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {/* ลิงก์ดูทั้งหมด — ย้ายจากหัวกล่องมาท้ายรายการ (หัวกล่องเหลือแท็บ + ปุ่มพับ) */}
                  <Link href="/tasks/campaigns" style={{ color: theme.accent }} className="block pt-1 text-center text-xs font-medium hover:underline">
                    {t("ดูแคมเปญทั้งหมด", "See all campaigns")} →
                  </Link>
                </div>
              )}
            </div>
            )}
          </section>
        </>)}
      </div>

      {customizerSeen.current && <OverviewCustomizer open={customizing} theme={theme} canUpload={canUpload} isAdmin={isAdmin} onChange={onThemeChange} onClose={() => setCustomizing(false)} />}
      <MetricCardsManager open={metricsOpen} metrics={metrics ?? []} onChange={onMetricsChange} onClose={() => setMetricsOpen(false)}
        typeOptions={typeOptions} brands={brands} statusOptions={statusOptions} priorityOptions={priorityOptions} />
      {/* ส่ง GIF จิ้มเพื่อน — หน้าต่างส่ง + ตัว GIF ที่คนอื่นส่งมาวิ่งบนจอ (คลิกตอบกลับ = เติมผู้รับ) */}
      {gifSeen.current && <GifPokeModal open={gifOpen} onClose={() => { setGifOpen(false); setGifReplyTo(null); }} isAdmin={isAdmin} prefillRecipient={gifReplyTo} />}
      <GifPokeLayer userId={userId ?? null} onReply={(p) => { setGifReplyTo({ id: p.from_user_id, code: null, name: p.from_name ?? "" }); setGifOpen(true); }} />
      </div>
    </div>
  );
}

function SummaryCard({ card, value, label, active, hint, onClick, iconSize = 18, labelSize = 14, valueSize = 24, align = "left", animCls = "", pad = "p-4", valueColor = null, labelColor = null }: { card: CardTheme; value: number; label: string; active?: boolean; hint: string; onClick: () => void; iconSize?: number; labelSize?: number; valueSize?: number; align?: CardAlign; animCls?: string; pad?: string; valueColor?: string | null; labelColor?: string | null }) {
  const c = CARD_COLORS[card.color] ?? CARD_COLORS.slate;
  // ตำแหน่งตัวอักษร: ซ้าย=ไอคอนซ้าย-เลขขวา (คลาสสิก) · กลาง/ขวา=ไอคอน+เลขชิดด้วยกัน + ข้อความตามแนว
  const textAlign = align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left";
  const rowJustify = align === "center" ? "justify-center gap-2" : align === "right" ? "justify-end gap-2" : "justify-between";
  const icon = (extra: string) => card.iconUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={`/api/r2-image?key=${encodeURIComponent(card.iconUrl)}`} alt="" className={`object-contain ${extra}`} style={{ width: iconSize, height: iconSize }} />
    : <span className={`leading-none ${extra}`} style={{ fontSize: iconSize }}><Icon value={card.icon} /></span>;
  // โหมดรูปเต็ม — รูปพื้นหลังการ์ด + ฉากดำจาง + ตัวอักษรขาว
  if (card.bgUrl) {
    return (
      <button onClick={onClick} className={`relative ${textAlign} rounded-xl border overflow-hidden ${pad} min-h-[92px] transition-all hover:shadow-sm ${animCls} ${active ? `ring-2 ${c.ring} border-transparent` : "border-slate-200"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/r2-image?key=${encodeURIComponent(card.bgUrl)}&w=400`} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-black/40" />
        <div className="relative text-white">
          <div className={`flex items-center ${rowJustify}`}>
            {icon("drop-shadow")}
            <span className="font-bold tabular-nums drop-shadow leading-none" style={{ fontSize: valueSize, color: valueColor || undefined }}>{value}</span>
          </div>
          <p className="font-medium mt-1 drop-shadow leading-snug" style={{ fontSize: labelSize, color: labelColor || undefined }}>{label}</p>
          <p className="text-[11px] opacity-85 mt-0.5">{hint}</p>
        </div>
      </button>
    );
  }
  return (
    <button onClick={onClick} className={`${textAlign} rounded-xl border ${pad} transition-all hover:shadow-sm hover:brightness-[0.98] ${animCls} ${c.box} ${active ? `ring-2 ${c.ring}` : ""}`}>
      <div className={`flex items-center ${rowJustify}`}>
        {icon("")}
        <span className="font-bold tabular-nums leading-none" style={{ fontSize: valueSize, color: valueColor || undefined }}>{value}</span>
      </div>
      <p className="font-medium mt-1 leading-snug" style={{ fontSize: labelSize, color: labelColor || undefined }}>{label}</p>
      <p className="text-[11px] opacity-70 mt-0.5">{hint}</p>
    </button>
  );
}

function FilterTab({ active, onClick, label, accent }: { active: boolean; onClick: () => void; label: string; accent?: string }) {
  return <button onClick={onClick} style={active && accent ? { background: accent, color: "#fff" } : undefined}
    className={`shrink-0 h-7 px-3 rounded-full text-xs font-medium transition-colors ${active ? "text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{label}</button>;
}

function BrandChip({ active, color, onClick, label, accent }: { active: boolean; color?: string | null; onClick: () => void; label: string; accent?: string }) {
  return (
    <button onClick={onClick} style={active && accent ? { borderColor: accent, color: accent, background: accent + "14" } : undefined}
      className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium border transition-colors ${active ? "" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color || "#cbd5e1" }} />}{label}
    </button>
  );
}

// ปุ่มทางลัดบนหัวสี (กระดาน WIP): พื้นโปร่งบนสีหัว หรือสีที่ตั้งรายปุ่ม · เด้งขึ้นทีละปุ่มตอนเปิด + ไอคอนขยับกลาง (a:key) ตามแบบที่เลือก
function HeaderShortcut({ icon, label, href, onClick, color, anim, delay = 0 }: { icon: string; label: string; href?: string; onClick?: () => void; color?: string; anim: ShortcutAnim; delay?: number }) {
  const cls = "ov-enter inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white backdrop-blur-sm transition-[transform,filter] duration-150 hover:-translate-y-0.5 hover:brightness-110";
  const style = { backgroundColor: color || "rgba(255,255,255,0.2)", animationDelay: `${delay * 40}ms`, animationFillMode: "backwards" as const };
  const inner = <><span className="inline-flex text-base"><Icon value={anim === "off" ? icon : animIconOf(icon)} animate={anim === "off" ? undefined : anim} /></span><span>{label}</span></>;
  return href
    ? <a href={href} className={cls} style={style}>{inner}</a>
    : <button type="button" onClick={onClick} className={cls} style={style}>{inner}</button>;
}

// ทางลัดแบบปุ่ม pill เล็ก (แนวนอน ใต้ Hero)
function ShortcutPill({ icon, label, href, onClick }: { icon: string; label: string; href?: string; onClick?: () => void }) {
  const cls = "inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white border border-slate-200 text-sm font-medium text-slate-600 shadow-sm hover:border-violet-300 hover:bg-violet-50/40 transition-colors";
  const inner = <><span className="text-base inline-flex"><Icon value={icon} /></span><span>{label}</span></>;
  return href
    ? <a href={href} className={cls}>{inner}</a>
    : <button onClick={onClick} className={cls}>{inner}</button>;
}

// มุมมอง "งานของฉัน" = 2 กลุ่ม (ฉันทำ / ฉันมอบหมายให้คนอื่น) — งานเดี่ยว (มีแค่ฉัน) อยู่บนสุดของกลุ่มแรก
function MyTasksView({ doing, delegated, isSoloMine, onOpenTask, accent, columns }: {
  doing: CreativeTask[]; delegated: CreativeTask[]; isSoloMine: (tk: CreativeTask) => boolean;
  onOpenTask: (id: string) => void; accent?: string; columns: ColumnDef<CreativeTask>[];
}) {
  const t = useT();
  const emptyBox = <div className="border border-dashed border-slate-200 rounded-lg p-4 text-center text-xs text-slate-400">{t("ไม่มีงานในกลุ่มนี้", "No tasks here")}</div>;
  return (
    <div className="space-y-4">
      {/* งานที่ฉันทำ = การ์ด (งานเดี่ยวขึ้นบน) */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-semibold text-slate-700"><Icon value="i:user" className="mr-1" />{t("งานที่ฉันทำ", "Tasks I do")}</span>
          <span className="text-xs text-slate-400">({doing.length})</span>
          <span className="text-[11px] text-slate-400">· {t("งานที่มีแค่ฉันอยู่บนสุด", "solo tasks first")}</span>
        </div>
        {doing.length === 0 ? emptyBox : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <DataTable<CreativeTask>
              data={doing} columns={columns}
              emptyMessage={t("ไม่มีงาน", "No tasks")}
              searchPlaceholder={t("ค้นหา เลขที่ / ชื่องาน / ผู้รับผิดชอบ...", "Search no. / title / assignee...")}
              searchableKeys={["task_no", "title", "assignee_label", "brand_label", "sku_code"]}
              tableId="my-doing" exportFilename={t("งานที่ฉันทำ", "my-tasks")}
              enableCards
              cardConfig={{ primary: "title", subtitle: "task_no", badges: ["status", "priority"], lines: ["assignee_label", "due_date", "brand_label"] }}
              onRowClick={(row) => onOpenTask(row.id)}
            />
          </div>
        )}
      </div>
      {/* งานที่ฉันมอบหมายให้คนอื่น = ตาราง */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-semibold text-slate-700"><Icon value="i:send" className="mr-1" />{t("งานที่ฉันมอบหมายให้คนอื่น", "Tasks I delegated")}</span>
          <span className="text-xs text-slate-400">({delegated.length})</span>
        </div>
        {delegated.length === 0 ? emptyBox : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <DataTable<CreativeTask>
              data={delegated} columns={columns}
              emptyMessage={t("ไม่มีงาน", "No tasks")}
              searchPlaceholder={t("ค้นหา เลขที่ / ชื่องาน / ผู้รับผิดชอบ...", "Search no. / title / assignee...")}
              searchableKeys={["task_no", "title", "assignee_label", "brand_label", "sku_code"]}
              tableId="my-delegated" exportFilename={t("งานที่มอบหมาย", "delegated-tasks")}
              enableCards
              cardConfig={{ primary: "title", subtitle: "task_no", badges: ["status", "priority"], lines: ["assignee_label", "due_date", "brand_label"] }}
              onRowClick={(row) => onOpenTask(row.id)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// การ์ด "งานของฉัน" — การ์ดงานกลาง (./task-card) · ⭐ + แถบสีซ้าย = งานที่มีแค่ฉันรับผิดชอบ
const MY_CARD_CFG = taskCardCfg({ cover: true, brand: true, assignee: true, due: true, priority: true, taskNo: true, taskType: true, hoverCard: false });
function MyTaskCard({ task, solo, onClick, accent }: { task: CreativeTask; solo?: boolean; onClick: () => void; accent?: string }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} className="text-left">
      <TaskCard task={task} cfg={MY_CARD_CFG} extra={{ statusPill: true, accentLeft: solo ? accent || "#7c3aed" : undefined,
        badge: solo ? <span className="text-[10px]" title={t("มีแค่ฉัน", "Only me")}><Icon value="i:star" /></span> : undefined }} />
    </button>
  );
}
