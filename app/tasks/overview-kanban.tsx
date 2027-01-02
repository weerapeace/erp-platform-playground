"use client";

// ============================================================
// Overview Kanban — บอร์ดการ์ดในหน้าภาพรวม (แทนตาราง)
// จัดกลุ่มคอลัมน์ได้: สถานะ / แบรนด์ / ความสำคัญ / ประเภทงาน (จากธีม kanban)
// ลากการ์ดข้ามคอลัมน์ = เปลี่ยนค่านั้น — สถานะผ่าน workflow (onMoveStatus), อื่น ๆ แก้ตรง (onSetField)
// การ์ดเลือกโชว์ข้อมูลได้ (รูปปก/แบรนด์/ผู้รับผิดชอบ/กำหนดส่ง/ความสำคัญ/ความคืบหน้า)
// ============================================================

import { Icon } from "@/components/icon";
import { DETAILS_DONE, LISTING_DONE } from "@/lib/task-review-flow";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import {
  DndContext, DragOverlay, PointerSensor, useSensor, useSensors,
  useDraggable, useDroppable, type DragStartEvent, type DragEndEvent,
  pointerWithin, rectIntersection, type CollisionDetection,
} from "@dnd-kit/core";
import { taskTypeLabel } from "./use-options";
import { statusMeta, isTerminal, canTransitionTo, transitionsFrom, type Status } from "./use-statuses";
import dynamic from "next/dynamic";
import { closedRecent, isLate, isOtherTask, otherTypesOf, searchClosed, otherCardOf, previewCut, OTHER_MIN_W, LANE_PREVIEW, STAGE_PREVIEW_ROWS } from "@/lib/wip-board";
import { MoreBtn, smallCardCfg } from "./lane-more";
import { Popover } from "@/components/popover";
import { OtherCardControls } from "./kanban-settings";
import { todayBangkok } from "@/lib/date";
import { TaskTypeIcon } from "./task-type-icon";
import { PRIORITY_META, PRIORITY_RANK, priorityLabel, type CreativeTask, type CreativePriority, type BrandOption } from "./data";
import { TaskCard as CardBody, cardGapPx, coverKey, type CardExtra } from "./task-card";
// การ์ดงานย้ายไปของกลาง ./task-card — re-export กันโค้ดเดิมที่อ้างจากไฟล์นี้
export { coverKey, cardGapPx };
import type { KanbanTheme, KanbanGroupBy, StatusColorMap, AnimTheme, WipGroup } from "./overview-customizer";
import { dueDiffDays } from "./task-card";
import { ovStatusBg } from "./overview-theme";

const NONE = "__none__";
const LaneAllModal = dynamic(() => import("./lane-all-modal").then((m) => m.LaneAllModal), { ssr: false });

type Col = { key: string; label: string; dotClass?: string; dotColor?: string; barColor?: string };

// ค่ากลุ่มของงานตามมิติที่เลือก
function groupValue(task: CreativeTask, by: KanbanGroupBy): string {
  if (by === "status") return task.status;
  if (by === "brand") return task.brand_id ?? NONE;
  if (by === "priority") return task.priority;
  return task.task_type ?? NONE;
}

// จัดคอลัมน์ตามแบรนด์/ประเภท/ความสำคัญ → โชว์สถานะบนการ์ด (เจ้าของขอ 2026-11-22)
const STATUS_PILL: CardExtra = { statusPill: true };
function DraggableCard({ task, cfg, animCls, onClick, extra }: { task: CreativeTask; cfg: KanbanTheme; animCls?: string; onClick: () => void; extra?: CardExtra }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} onClick={onClick}
      className={`cursor-grab active:cursor-grabbing touch-none ${animCls ?? ""} ${isDragging ? "opacity-40" : ""}`}>
      <CardBody task={task} cfg={cfg} extra={extra} />
    </div>
  );
}

const CLOSED_PREVIEW = 7;   // คอลัมน์ที่จบแล้ว (เสร็จ/ยกเลิก) โชว์แค่ N ใบล่าสุด — ที่เหลือกด "ดูทั้งหมด"

function Column({ col, tasks, cfg, accent, animCls, onCardClick, limit, onShowAll }: { col: Col; tasks: CreativeTask[]; cfg: KanbanTheme; accent: string; animCls?: string; onCardClick: (id: string) => void; limit?: number; onShowAll?: () => void }) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: col.key });
  const shown = limit && tasks.length > limit ? tasks.slice(0, limit) : tasks;
  const hidden = tasks.length - shown.length;
  return (
    <div className="flex flex-col w-64 shrink-0">
      <div className="flex items-center justify-between px-3 py-2 bg-white rounded-t-lg border border-b-0 border-slate-200 border-t-4" style={{ borderTopColor: col.barColor || accent }}>
        <div className="flex items-center gap-2 min-w-0">
          {col.dotColor ? <span className="h-2 w-2 rounded-full shrink-0" style={{ background: col.dotColor }} /> : col.dotClass ? <span className={`h-2 w-2 rounded-full shrink-0 ${col.dotClass}`} /> : null}
          <span className="text-sm font-semibold text-slate-700 truncate" title={col.label}>{col.label}</span>
        </div>
        <span className="text-xs font-medium text-slate-400 bg-slate-100 rounded-full px-2 py-0.5 shrink-0">{tasks.length}</span>
      </div>
      <div ref={setNodeRef} style={{ gap: cardGapPx(cfg) }} className={`flex-1 min-h-[120px] flex flex-col p-2 rounded-b-lg border border-t-0 border-slate-200 transition-colors ${isOver ? "bg-violet-50" : "bg-slate-50/60"}`}>
        {shown.map((tk) => <DraggableCard key={tk.id} task={tk} cfg={cfg} animCls={animCls} onClick={() => onCardClick(tk.id)} extra={cfg.groupBy !== "status" ? STATUS_PILL : undefined} />)}
        {hidden > 0 && (
          <button type="button" onClick={onShowAll}
            className="w-full rounded-lg border border-dashed border-slate-300 bg-white/70 py-2 text-xs font-medium text-violet-600 hover:border-violet-300 hover:bg-violet-50">
            {t(`ดูทั้งหมด (${tasks.length}) — อีก ${hidden} งาน →`, `View all (${tasks.length}) — ${hidden} more →`)}
          </button>
        )}
        {tasks.length === 0 && <div className="h-16 flex items-center justify-center text-xs text-slate-300 border-2 border-dashed border-slate-200 rounded-lg">{t("ลากการ์ดมาวางที่นี่", "Drag cards here")}</div>}
      </div>
    </div>
  );
}

export function OverviewKanban({ tasks, statuses, brands, cfg, accent, statusColors, anim, onMoveStatus, onSetField, onCardClick, onShowAllStatus }: {
  tasks: CreativeTask[];
  statuses: Status[];
  brands: BrandOption[];
  cfg: KanbanTheme;
  accent: string;
  statusColors?: StatusColorMap;
  anim?: AnimTheme;
  onMoveStatus: (taskId: string, toKey: string) => void;
  onSetField: (taskId: string, field: string, value: string | null) => void;
  onCardClick: (id: string) => void;
  onShowAllStatus?: (statusKey: string) => void;   // กด "ดูทั้งหมด" ในคอลัมน์ที่จบแล้ว → ไปหน้ารายการทั้งหมด (กรองสถานะนั้น)
}) {
  const t = useT();
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [allCol, setAllCol] = useState<Col | null>(null);   // คอลัมน์ที่เปิดป๊อปดูทั้งหมด
  const activeTask = tasks.find((x) => x.id === activeId) ?? null;
  const animCls = `${anim?.hover ? "ov-hover" : ""} ${anim?.entrance ? "ov-enter" : ""}`.trim();
  // สีสถานะที่ผู้ใช้ตั้งเอง (ไล่สีได้) → ใช้กับจุด/แถบหัวคอลัมน์
  const stColor = (key: string): { dotColor?: string; barColor?: string } => {
    const bg = statusColors ? ovStatusBg({ statusColors } as Parameters<typeof ovStatusBg>[0], key) : null;
    return bg ? { dotColor: bg, barColor: statusColors?.[key]?.c1 } : {};
  };

  // คอลัมน์ตามมิติที่จัดกลุ่ม (เฉพาะที่มีงาน + คอลัมน์ระบบที่กำหนดไว้)
  const columns = useMemo<Col[]>(() => {
    if (cfg.groupBy === "status") {
      const known = new Set(statuses.map((s) => s.key));
      const base: Col[] = statuses.map((s) => ({ key: s.key, label: statusMeta(s.key).label, dotClass: statusMeta(s.key).dot, ...stColor(s.key) }));
      const extra = [...new Set(tasks.map((x) => x.status).filter((s) => !known.has(s)))]
        .map((s) => ({ key: s, label: statusMeta(s).label, dotClass: statusMeta(s).dot, ...stColor(s) }));
      return [...base, ...extra];
    }
    if (cfg.groupBy === "priority") {
      return (Object.keys(PRIORITY_META) as CreativePriority[]).map((k) => ({ key: k, label: priorityLabel(k) }));
    }
    if (cfg.groupBy === "brand") {
      const present = new Set(tasks.map((x) => x.brand_id ?? NONE));
      const cols: Col[] = brands.filter((b) => present.has(b.id)).map((b) => ({ key: b.id, label: b.name, dotColor: b.color || "#cbd5e1" }));
      if (present.has(NONE)) cols.push({ key: NONE, label: t("ไม่ระบุแบรนด์", "No brand") });
      return cols;
    }
    // task_type
    const types = [...new Set(tasks.map((x) => x.task_type ?? NONE))];
    return types.map((v) => v === NONE ? { key: NONE, label: t("ไม่ระบุประเภท", "No type") } : { key: v, label: taskTypeLabel(v) || v });
  }, [cfg.groupBy, statuses, tasks, brands, t, statusColors]);

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const overId = e.over?.id ? String(e.over.id) : undefined;
    if (!overId) return;
    const task = tasks.find((x) => x.id === String(e.active.id));
    if (!task) return;
    if (groupValue(task, cfg.groupBy) === overId) return;   // ไม่เปลี่ยน
    if (cfg.groupBy === "status") onMoveStatus(task.id, overId);
    else if (cfg.groupBy === "brand") onSetField(task.id, "brand_id", overId === NONE ? null : overId);
    else if (cfg.groupBy === "priority") onSetField(task.id, "priority", overId);
    else onSetField(task.id, "task_type", overId === NONE ? null : overId);
  };

  if (columns.length === 0) {
    return <div className="py-12 text-center text-sm text-slate-400">{t("ไม่มีงานในตัวกรองนี้", "No tasks in this filter")}</div>;
  }

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
      <div className="flex gap-3 overflow-x-auto p-3">
        {columns.map((col) => (
          <Column key={col.key} col={col} cfg={cfg} accent={accent} animCls={animCls} onCardClick={onCardClick}
            limit={cfg.groupBy === "status" && isTerminal(col.key) ? CLOSED_PREVIEW : LANE_PREVIEW}
            onShowAll={() => (cfg.groupBy === "status" && isTerminal(col.key) ? onShowAllStatus?.(col.key) : setAllCol(col))}
            tasks={tasks.filter((x) => groupValue(x, cfg.groupBy) === col.key)} />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>{activeTask ? <div className="w-64"><CardBody task={activeTask} cfg={cfg} dragging /></div> : null}</DragOverlay>
      {allCol && <LaneAllModal label={allCol.label} tasks={tasks.filter((x) => groupValue(x, cfg.groupBy) === allCol.key)} cfg={smallCardCfg(cfg)} onOpen={onCardClick} onClose={() => setAllCol(null)} />}
    </DndContext>
  );
}

// ============================================================
// มุมมอง WIP (งานค้าง) — เจ้าของปรับ 2026-12-04 (lib/wip-board):
// · ช่องใหญ่ "กำลังดำเนินการ" = รอคิว + พร้อมทำ + กำลังทำ + ต้องแก้ (ต้องแก้ = ป้ายแดงมุมการ์ด + ชิปกรอง · ไม่มีช่องแยกแล้ว) · ปุ่ม ＋ เพิ่มงานที่หัวช่อง
// · ช่องเล็ก รอตรวจ · งานอื่นๆ (การ์ดแนวยาว + ไอคอนประเภทขยับได้ + ปุ่ม ＋) · ปิดแล้ว (ติ๊กใน ⚙️ · 14 วัน + ค้นงานปิดทั้งหมด + เปิดอีกครั้ง)
// · ปุ่มขยายช่องข้าง ⤢ = ช่องนั้นกว้าง ช่องใหญ่แคบลงเหลือ 1 คอลัมน์ · กดซ้ำสลับกลับ · จำต่อคน (wipExpand)
// · การ์ดในช่องใหญ่เลือกได้ 1–6 คอลัมน์ (cfg.wipCols) · เรียงกำหนดส่งเก่าสุดก่อน / ลำดับของฉัน
// · ลากการ์ด = เปลี่ยนสถานะผ่าน workflow เดิม (onMoveStatus) · ระหว่างลาก ช่องที่ลงไม่ได้จะจางลง
// ============================================================
export const WIP_ACTIVE_STATUSES = ["backlog", "ready", "in_progress", DETAILS_DONE, LISTING_DONE];   // ชิปกรองในช่องใหญ่ · รายละเอียดครบ/ลงร้านครบ = ระบบขยับให้เอง (เจ้าของเลือก 2026-12-16)
const WIP_REVIEW = "need_review";
const WIP_FIX = "revision";
const WIP_LANE = "__wip__";
const WIP_OTHER = "__other__";
const WIP_CLOSED = "__closed__";
const WIP_LANE_TARGET = "in_progress";   // ลากเข้าช่องใหญ่ = กลับไป "กำลังทำ" (เช่น ต้องแก้ → แก้ต่อ)
const LATE = "__late__";
/** ช่องใหญ่ จัดกลุ่ม: สถานะ = แบ่ง 3 คอลัมน์ย่อย กำลังทำ → รายละเอียดครบ → ลงร้านครบ (เจ้าของเลือก 2026-12-16 ข้อ 4 · แทนชิป "รอลงสินค้า" เดิม) */
const STAGE_COLS = ["in_progress", DETAILS_DONE, LISTING_DONE] as const;
const stageOf = (s: string) => (s === DETAILS_DONE || s === LISTING_DONE ? s : "in_progress");
export const isWipStatus = (s?: string | null) => !!s && (WIP_ACTIVE_STATUSES.includes(s) || s === WIP_REVIEW || s === WIP_FIX);
const inBigLane = (s: string) => WIP_ACTIVE_STATUSES.includes(s) || s === WIP_FIX;

const laneTarget = (lane: string) => (lane === WIP_LANE ? WIP_LANE_TARGET : lane);
const WIP_COVER_CLS: Record<number, string> = { 1: "h-40", 2: "h-28", 3: "h-20", 4: "h-20", 5: "h-16", 6: "h-16" };
const WIP_LANE_IDS = new Set([WIP_LANE, WIP_REVIEW, WIP_OTHER, WIP_CLOSED]);
// ลากแล้วชี้อยู่บนการ์ดใบไหน = จะสลับไปที่ตำแหน่งนั้น · ไม่ได้ชี้การ์ด = วางลงช่อง (เปลี่ยนสถานะ)
const wipCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args).filter((c) => c.id !== args.active.id);
  const cards = within.filter((c) => !WIP_LANE_IDS.has(String(c.id)));
  if (cards.length) return cards;
  if (within.length) return within;
  return rectIntersection(args).filter((c) => c.id !== args.active.id);
};

/** พร้อมลง = รายละเอียดครบ (สถานะ details_done) หรือชุด ① ครบแล้วแต่ระบบยังไม่ทันขยับสถานะ */
const readyToList = (task: CreativeTask) => task.status === DETAILS_DONE || (task.status === "in_progress" && task.readiness_core_ok === true);
// ป้ายมุมการ์ด: ต้องแก้ (แดง) · พร้อมลง (เขียว · แทนเกินกำหนด) · เกินกำหนด (ส้มแดง)
//   พร้อมลง = ชุด ① รายละเอียดครบแล้ว รอลงร้าน (เจ้าของขอ 2026-12-16) — การ์ดยังมี "⚠ เกิน x วัน" บอกวันเกินอยู่
function CornerBadges({ fix, late, ready }: { fix?: boolean; late?: boolean; ready?: boolean }) {
  const t = useT();
  if (!fix && !late && !ready) return null;
  return (
    <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 flex flex-col items-end gap-0.5">
      {fix && <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-white shadow-sm">{t("ต้องแก้", "Fix")}</span>}
      {ready && <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-white shadow-sm">{t("พร้อมลง", "Ready to list")}</span>}
      {late && !ready && <span className="rounded-md bg-orange-500 px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-white shadow-sm">{t("เกินกำหนด", "Overdue")}</span>}
    </span>
  );
}

// การ์ดใน WIP = ลากได้ + เป็นจุดวางได้ (วางทับการ์ดอื่น = สลับตำแหน่ง)
function WipCard({ task, cfg, extra, animCls, onClick, dropHint, today, host }: { task: CreativeTask; cfg: KanbanTheme; extra: CardExtra; animCls?: string; onClick: () => void; dropHint?: boolean; today: string; host?: boolean }) {
  const drag = useDraggable({ id: task.id });
  const drop = useDroppable({ id: task.id });
  const setRef = (el: HTMLElement | null) => { drag.setNodeRef(el); drop.setNodeRef(el); };
  const fix = task.status === WIP_FIX, late = !host && !isTerminal(task.status) && isLate(task, today), ready = readyToList(task);
  return (
    <div ref={setRef} {...drag.listeners} {...drag.attributes} onClick={onClick}
      className={`relative h-full rounded-lg cursor-grab active:cursor-grabbing touch-none ${host ? "tt-host" : ""} ${animCls ?? ""} ${drag.isDragging ? "opacity-40" : ""} ${dropHint && drop.isOver ? "ring-2 ring-violet-400 ring-offset-2" : ""}`}>
      {/* การ์ดแนวยาว (งานอื่นๆ) วันส่งเกินขึ้นตัวแดงในแถวอยู่แล้ว → ป้ายมุมเฉพาะ "ต้องแก้" ไม่ให้ทับวันส่ง */}
      <CornerBadges fix={fix} late={late} ready={ready} />
      <CardBody task={task} cfg={cfg} extra={fix || late || ready ? { ...extra, corner: true } : extra} />
    </div>
  );
}

function WipLane({ id, label, count, barColor, dotClass, wide, width, minWidth, muted, blocked, actions, children, chips }: {
  id: string; label: string; count: number; barColor?: string; dotClass?: string; wide?: boolean; width?: string; minWidth?: number; muted?: boolean;
  blocked?: boolean; actions?: ReactNode; children: ReactNode; chips?: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div className={`flex flex-col ${wide ? "flex-1 min-w-0" : `${width ?? "w-60"} shrink-0`} transition-[width,opacity] duration-200 ${blocked ? "opacity-40" : ""}`} style={minWidth ? { minWidth } : undefined}>
      <div className="px-3 py-2 bg-white rounded-t-lg border border-b-0 border-t-4 border-slate-200" style={barColor ? { borderTopColor: barColor } : undefined}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {dotClass && <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />}
            <span className={`text-sm font-semibold truncate ${muted ? "text-slate-500" : "text-slate-700"}`}>{label}</span>
            <span className="text-xs font-medium rounded-full px-2 py-0.5 shrink-0 text-slate-400 bg-slate-100">{count}</span>
          </div>
          {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
        </div>
        {chips}
      </div>
      <div ref={setNodeRef} className={`flex-1 min-h-[120px] p-2 rounded-b-lg border border-t-0 border-slate-200 transition-colors ${isOver && !blocked ? "bg-violet-50" : "bg-slate-50/60"}`}>
        {children}
      </div>
    </div>
  );
}

// ปุ่มเล็กบนหัวช่อง (＋ / ขยาย)
function LaneBtn({ onClick, title, children, on }: { onClick: () => void; title: string; children: ReactNode; on?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} aria-pressed={on}
      className={`h-7 min-w-[28px] px-1.5 inline-flex items-center justify-center rounded-md border text-sm ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}>{children}</button>
  );
}

// แถวงานที่ปิดแล้ว — กดเปิดงาน · "เปิดอีกครั้ง" ตามเส้นทางใน DB (มีปุ่มย้อนกลับในแจ้งผล — จัดการที่หน้า)
function ClosedRow({ task, q, onOpen, onReopen }: { task: CreativeTask; q: string; onOpen: () => void; onReopen?: (to: string) => void }) {
  const t = useT();
  const back = transitionsFrom(task.status).find((x) => !isTerminal(x.to_key));
  const at = task.completed_at || task.updated_at;
  const hl = (s: string) => {
    const k = q.trim();
    const i = k ? s.toLowerCase().indexOf(k.toLowerCase()) : -1;
    return i < 0 ? s : <>{s.slice(0, i)}<mark className="rounded bg-amber-100 px-0.5 text-inherit">{s.slice(i, i + k.length)}</mark>{s.slice(i + k.length)}</>;
  };
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:border-violet-300">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <p className="truncate text-xs font-medium text-slate-700" title={task.title}>{hl(task.title)}</p>
        <p className="truncate text-[11px] text-slate-400">{task.task_no ? <>{hl(task.task_no)} · </> : null}{statusMeta(task.status).label}{at ? ` · ${String(at).slice(0, 10)}` : ""}</p>
      </button>
      {back && onReopen && (
        <button type="button" onClick={() => onReopen(back.to_key)} className="mt-0.5 text-[11px] font-medium text-violet-600 hover:underline">
          <Icon value="i:arrow-back-up" className="mr-0.5" />{t("เปิดอีกครั้ง", "Reopen")}
        </button>
      )}
    </div>
  );
}

export function WipBoard({ tasks, cfg, accent, statusColors, anim, onMoveStatus, onCardClick, onCfgChange, onCreate, onCreateOther, onReopen, searchClosedRemote, onDropOutside }: {
  /** ลากการ์ดไปปล่อยนอกบอร์ด (เช่น บนวันในปฏิทินกำหนดส่ง) — ส่งตำแหน่งจอที่ปล่อยให้หน้าแม่หาเอง */
  onDropOutside?: (taskId: string, x: number, y: number) => void;
  tasks: CreativeTask[];
  cfg: KanbanTheme;
  accent: string;
  statusColors?: StatusColorMap;
  anim?: AnimTheme;
  onMoveStatus: (taskId: string, toKey: string) => void;
  onCardClick: (id: string) => void;
  onCfgChange?: (c: KanbanTheme) => void;   // บันทึกลำดับ/การขยายช่อง (ต่อคน)
  /** ＋ หัวช่องกำลังดำเนินการ (ไม่ส่ง = ไม่มีสิทธิ์สร้าง → ซ่อนปุ่ม) */
  onCreate?: () => void;
  /** ＋ หัวช่องงานอื่นๆ */
  onCreateOther?: () => void;
  /** เปิดงานที่ปิดแล้วอีกครั้ง (หน้าเป็นคนทำ + แจ้งผลมีปุ่มย้อนกลับ) */
  onReopen?: (task: CreativeTask, to: string) => void;
  /** ค้นงานที่ปิดแล้วย้อนหลังจากเซิร์ฟเวอร์ (งานเก่าที่ไม่ได้โหลดมา) */
  searchClosedRemote?: (q: string) => Promise<CreativeTask[]>;
}) {
  const t = useT();
  const today = todayBangkok();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [subFilter, setSubFilter] = useState<string>("");   // ชิปกรองในช่องใหญ่ ("" = ทั้งหมด · revision · __late__)
  const [allKey, setAllKey] = useState<string | null>(null);   // ช่องที่เปิดป๊อปดูทั้งหมด ("review" · "stage:x" · "group:x" · "flat")
  const [closedQ, setClosedQ] = useState("");
  const [remote, setRemote] = useState<{ q: string; list: CreativeTask[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const animCls = `${anim?.hover ? "ov-hover" : ""} ${anim?.entrance ? "ov-enter" : ""}`.trim();
  const otherTypes = otherTypesOf(cfg.wipOtherTypes);
  const showClosed = !!cfg.wipShowClosed;
  const expand = cfg.wipExpand === "closed" && !showClosed ? null : (cfg.wipExpand ?? null);
  const cols = expand ? 1 : (cfg.wipCols ?? 2);
  const manual = cfg.wipSort === "manual";
  const bigCfg: KanbanTheme = { ...cfg, sku: false };   // WIP ไม่โชว์บรรทัดสินค้า (เจ้าของเลือก)
  // ช่องเล็ก (รอตรวจ) = การ์ดย่อแบบเดิมเสมอ · รูปเล็กด้านซ้าย เห็นทั้งรูป (เจ้าของเลือกแบบ B 2026-11-20) · งานไม่มีรูป = การ์ดข้อความ
  const smallCfg = smallCardCfg(cfg);
  // งานอื่นๆ = การ์ดตามที่ตั้ง (แถว / การ์ดยาว / กล่อง · ข้อมูลที่ติ๊ก · ขนาด) + ไอคอนประเภทงานขยับได้ (เจ้าของเลือก 2026-12-04)
  const oc = otherCardOf(cfg.wipOtherCard);
  const ocOn = (k: (typeof oc.fields)[number]) => oc.fields.includes(k);
  const otherCfg: KanbanTheme = {
    ...cfg, cardLook: oc.look === "row" ? "list" : "std", cardScale: oc.size, sku: false, taskType: false, brandBorder: false, compact: true,
    cover: ocOn("cover"), coverPos: oc.look === "wide" ? "side" : "top", coverSize: oc.look === "wide" ? "sm" : "md", coverFit: "contain",
    brand: ocOn("brand"), taskNo: ocOn("taskNo"), assignee: ocOn("assignee"), due: ocOn("due"), priority: ocOn("priority"), progress: ocOn("progress"),
  };
  const bigExtra: CardExtra = { statusPill: true, relDue: true, coverCls: WIP_COVER_CLS[cols], imgW: cols === 1 ? 640 : 400, placeholder: false, fill: true };
  const group: WipGroup = cfg.wipGroup ?? "status";
  const smallExtra: CardExtra = { relDue: true, fill: true, imgW: 160, placeholder: false };
  const otherExtra = (tk: CreativeTask): CardExtra => {
    const icon = ocOn("icon");
    const big = icon && oc.look === "wide";
    return {
      relDue: true, statusPill: ocOn("status"), placeholder: false, fill: true,
      badge: icon && !big ? <TaskTypeIcon type={tk.task_type} className="mr-1.5 text-slate-500" /> : undefined,
      lead: big ? <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-xl text-sky-600"><TaskTypeIcon type={tk.task_type} /></span> : undefined,
      rowFields: { brand: ocOn("brand"), status: ocOn("status"), assignee: ocOn("assignee"), due: ocOn("due") },
    };
  };
  const gap = cardGapPx(cfg);
  const barOf = (key: string) => statusColors?.[key]?.c1 || undefined;

  // เรียง 2 แบบ: ⏰ กำหนดส่ง (เก่าสุดก่อน → ความสำคัญสูงก่อน) หรือ ✋ ลำดับของฉัน (ลากจัดเอง · งานใหม่ที่ยังไม่ได้จัดขึ้นบนสุด)
  const sorted = useMemo(() => {
    const byDue = (a: CreativeTask, b: CreativeTask) =>
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || (PRIORITY_RANK[a.priority as CreativePriority] ?? 9) - (PRIORITY_RANK[b.priority as CreativePriority] ?? 9);
    const list = tasks.filter((x) => isWipStatus(x.status));
    if (!manual) return list.sort(byDue);
    const idx = new Map((cfg.wipOrder ?? []).map((id, i) => [id, i]));
    return list.sort((a, b) => {
      const ia = idx.get(a.id), ib = idx.get(b.id);
      if (ia == null && ib == null) return byDue(a, b);
      if (ia == null) return -1;
      if (ib == null) return 1;
      return ia - ib;
    });
  }, [tasks, manual, cfg.wipOrder]);
  const lanes = useMemo(() => {
    const other = sorted.filter((x) => isOtherTask(x, otherTypes));
    const rest = sorted.filter((x) => !isOtherTask(x, otherTypes));
    return { active: rest.filter((x) => inBigLane(x.status)), review: rest.filter((x) => x.status === WIP_REVIEW), other };
  }, [sorted, otherTypes]);
  const laneOf = (task: CreativeTask) => (isOtherTask(task, otherTypes) ? WIP_OTHER : inBigLane(task.status) ? WIP_LANE : task.status);
  const activeShown = subFilter === LATE ? lanes.active.filter((x) => isLate(x, today)) : subFilter ? lanes.active.filter((x) => x.status === subFilter) : lanes.active;
  const activeTask = tasks.find((x) => x.id === activeId) ?? null;
  // ระหว่างลาก: ช่องที่เปลี่ยนสถานะไปไม่ได้ (ตามเส้นทางใน DB) → จาง · ช่องงานอื่นๆ/ปิดแล้ว ลากลงไม่ได้ (ไม่ใช่สถานะ)
  const blockedFor = (lane: string) => {
    if (!activeTask) return false;
    if (laneOf(activeTask) === lane) return false;
    if (lane === WIP_OTHER || lane === WIP_CLOSED) return true;
    return !canTransitionTo(activeTask.status, laneTarget(lane));
  };

  // ปิดแล้ว: 14 วันล่าสุด · พิมพ์ค้น = ค้นงานปิดทั้งหมด (ที่โหลดมา + ถามเซิร์ฟเวอร์งานเก่า)
  const closedList = useMemo(() => {
    if (!showClosed) return [];
    const q = closedQ.trim();
    if (!q) return closedRecent(tasks);
    return searchClosed(tasks, q, remote && remote.q === q ? remote.list : []);
  }, [showClosed, tasks, closedQ, remote]);
  const searchSeq = useRef(0);
  const remoteRef = useRef(searchClosedRemote);   // ฟังก์ชันจากหน้าเปลี่ยนตัวได้ทุก render — อ่านผ่าน ref ไม่ให้ค้นซ้ำวน
  remoteRef.current = searchClosedRemote;
  useEffect(() => {
    const q = closedQ.trim();
    const run = remoteRef.current;
    if (!showClosed || !run || q.length < 2) { setSearching(false); return; }
    const seq = ++searchSeq.current;
    setSearching(true);
    const h = setTimeout(() => {
      run(q).then((list) => { if (seq === searchSeq.current) setRemote({ q, list }); })
        .catch(() => { /* ค้นเซิร์ฟเวอร์ไม่ได้ = ใช้ผลในเครื่อง */ })
        .finally(() => { if (seq === searchSeq.current) setSearching(false); });
    }, 350);
    return () => clearTimeout(h);
  }, [closedQ, showClosed]);

  // จัดกลุ่มในช่องใหญ่ (status = แบบเดิมไม่แบ่งหัวข้อ) — ลำดับในกลุ่มตามการเรียงที่เลือก (กำหนดส่ง/ลำดับของฉัน)
  const groups = useMemo<{ key: string; label: string; color?: string; tone?: string; list: CreativeTask[] }[] | null>(() => {
    if (group === "status") return null;
    if (group === "due") {
      const b: Record<string, CreativeTask[]> = { late: [], today: [], week: [], later: [], none: [] };
      for (const tk of activeShown) {
        if (!tk.due_date) { b.none.push(tk); continue; }
        const d = dueDiffDays(tk.due_date);
        (d < 0 ? b.late : d === 0 ? b.today : d <= 7 ? b.week : b.later).push(tk);
      }
      return [
        { key: "late", label: t("เกินกำหนด", "Overdue"), color: "#ef4444", tone: "text-red-700", list: b.late },
        { key: "today", label: t("ส่งวันนี้", "Due today"), color: "#f59e0b", tone: "text-amber-700", list: b.today },
        { key: "week", label: t("ภายใน 7 วัน", "Within 7 days"), color: "#8b5cf6", list: b.week },
        { key: "later", label: t("หลังจากนั้น", "Later"), color: "#94a3b8", list: b.later },
        { key: "none", label: t("ยังไม่กำหนดวันส่ง", "No due date"), color: "#cbd5e1", list: b.none },
      ].filter((g) => g.list.length > 0);
    }
    // คนรับผิดชอบหลัก / แบรนด์ — กลุ่มที่งานเยอะขึ้นก่อน · ไม่ระบุ ไว้ท้าย
    const m = new Map<string, { key: string; label: string; color?: string; list: CreativeTask[] }>();
    for (const tk of activeShown) {
      const k = group === "assignee" ? (tk.assignee_id ?? tk.assignees?.[0]?.id ?? NONE) : (tk.brand_id ?? NONE);
      const label = group === "assignee"
        ? (tk.assignee_label ?? tk.assignees?.[0]?.label ?? t("ยังไม่มีผู้รับผิดชอบ", "Unassigned"))
        : (tk.brand_label ?? t("ไม่ระบุแบรนด์", "No brand"));
      if (!m.has(k)) m.set(k, { key: k, label: k === NONE ? (group === "assignee" ? t("ยังไม่มีผู้รับผิดชอบ", "Unassigned") : t("ไม่ระบุแบรนด์", "No brand")) : label, color: group === "brand" ? (tk.brand_color || "#cbd5e1") : undefined, list: [] });
      m.get(k)!.list.push(tk);
    }
    return [...m.values()].sort((a, b) => (a.key === NONE ? 1 : b.key === NONE ? -1 : b.list.length - a.list.length));
  }, [group, activeShown, t]);

  // บันทึกลำดับใหม่: ลำดับที่เห็นตอนนี้ (ย้ายใบที่ลาก) + ของเดิมที่ซ่อนจากตัวกรองต่อท้าย (ไม่หาย)
  const saveOrder = (dragId: string, overId: string) => {
    const ids = sorted.map((x) => x.id);
    const from = ids.indexOf(dragId), to = ids.indexOf(overId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    const seen = new Set(ids);
    const rest = (cfg.wipOrder ?? []).filter((id) => !seen.has(id) && tasks.some((x) => x.id === id));
    onCfgChange?.({ ...cfg, wipSort: "manual", wipOrder: [...ids, ...rest] });
  };

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const overId = e.over?.id ? String(e.over.id) : undefined;
    const task = tasks.find((x) => x.id === String(e.active.id));
    if (!overId && task && onDropOutside) {
      const a = e.activatorEvent as (PointerEvent | MouseEvent | TouchEvent | null);
      const p = a && "touches" in a ? (a.touches[0] ?? a.changedTouches[0]) : (a as PointerEvent | null);
      if (p) onDropOutside(task.id, p.clientX + e.delta.x, p.clientY + e.delta.y);
      return;
    }
    if (!overId || !task) return;
    const overTask = WIP_LANE_IDS.has(overId) ? null : tasks.find((x) => x.id === overId);
    const toLane = overTask ? laneOf(overTask) : overId;
    if (toLane === WIP_CLOSED || (toLane === WIP_OTHER && laneOf(task) !== WIP_OTHER)) return;   // ไม่ใช่สถานะ — ลากลงไม่ได้
    const crossLane = laneOf(task) !== toLane;
    // ข้ามช่อง = เปลี่ยนสถานะ (ถ้าเส้นทางไม่อนุญาต ระบบเดิมแจ้งเตือนเอง และไม่ย้ายลำดับ)
    if (crossLane) {
      const target = laneTarget(toLane);
      onMoveStatus(task.id, target);
      if (!canTransitionTo(task.status, target)) return;
    }
    // วางทับการ์ด = สลับตำแหน่ง (จำต่อคน) · ลากจัดในช่องเดียวกัน = เปลี่ยนเป็น "ลำดับของฉัน" อัตโนมัติ
    if (overTask && onCfgChange && (manual || !crossLane)) saveOrder(task.id, overTask.id);
  };

  const empty = (msg: string) => <div className="h-16 flex items-center justify-center text-center px-2 text-xs text-slate-300 border-2 border-dashed border-slate-200 rounded-lg">{msg}</div>;
  // แถวสูงตามการ์ดในแถวนั้น (ใบในแถวเดียวกันสูงเท่ากัน) — แถวที่ไม่มีรูปจะเตี้ยลง ไม่เว้นที่ว่าง
  const grid = (n: number) => ({ display: "grid", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridAutoRows: "auto", gap });
  // ช่องข้างที่ขยาย = การ์ดเรียงหลายคอลัมน์ตามความกว้าง
  const sideGrid = (on: boolean) => (on ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap } : grid(1));
  // งานอื่นๆ ตอนขยาย: การ์ดยืดเต็มความกว้าง แบ่งคอลัมน์อัตโนมัติตามแบบการ์ด (auto-fit = ไม่เหลือที่ว่างข้างการ์ด)
  const otherGrid = (on: boolean) => (on ? { display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${OTHER_MIN_W[oc.look]}px), 1fr))`, gap } : grid(1));
  const toggleExpand = (k: "need_review" | "other" | "closed") => onCfgChange?.({ ...cfg, wipExpand: expand === k ? null : k });
  const expandBtn = (k: "need_review" | "other" | "closed") => onCfgChange && (
    <LaneBtn on={expand === k} onClick={() => toggleExpand(k)} title={expand === k ? t("ย่อช่องนี้ (ช่องกำลังดำเนินการกลับกว้าง)", "Shrink this lane") : t("ขยายช่องนี้ (ดันช่องกำลังดำเนินการให้แคบลง)", "Widen this lane")}>
      <span aria-hidden className="text-base leading-none">{expand === k ? "⤡" : "⤢"}</span>
    </LaneBtn>
  );
  const sideWidth = (k: string) => (expand === k ? undefined : k === WIP_CLOSED ? "w-64" : "w-60");

  // ชิปกรอง: ทั้งหมด → กำลังทำ → พร้อมทำ → รอคิว · ต้องแก้ (แดง) · เกินกำหนด (ส้ม)
  const lateN = lanes.active.filter((x) => isLate(x, today)).length;
  const fixN = lanes.active.filter((x) => x.status === WIP_FIX).length;
  const subChips: [string, string, number, string?][] = [
    ["", t("ทั้งหมด", "All"), lanes.active.length],
    // ลำดับตามขั้นงาน: กำลังทำ → รายละเอียดครบ → ลงร้านครบ → พร้อมทำ → รอคิว (เจ้าของขอ 2026-12-16 รอบ 2)
    ...["in_progress", DETAILS_DONE, LISTING_DONE, "ready", "backlog"].map((s): [string, string, number] => [s, statusMeta(s).label, lanes.active.filter((x) => x.status === s).length]),
    ...(fixN || subFilter === WIP_FIX ? [[WIP_FIX, statusMeta(WIP_FIX).label, fixN, "red"] as [string, string, number, string]] : []),
    ...(lateN || subFilter === LATE ? [[LATE, t("เกินกำหนด", "Overdue"), lateN, "orange"] as [string, string, number, string]] : []),
  ];
  const sortBtn = (v: "due" | "manual", label: ReactNode, title: string) => {
    const on = (v === "manual") === manual;
    return <button type="button" title={title} onClick={() => onCfgChange?.({ ...cfg, wipSort: v })}
      className={`h-6 px-2 text-[11px] font-medium rounded-md ${on ? "bg-slate-800 text-white" : "text-slate-500 hover:text-slate-700"}`}>{label}</button>;
  };
  // จัดกลุ่ม "สถานะ" + ไม่ได้กรองสถานะเดียว → แบ่ง 3 คอลัมน์ย่อย (เจ้าของเลือก 2026-12-16 ข้อ 4) · การ์ดต่อคอลัมน์ย่อย = คอลัมน์ที่ตั้งไว้ ÷ 3
  const showStages = group === "status" && !WIP_ACTIVE_STATUSES.includes(subFilter);
  const stageCols = Math.max(1, Math.round(cols / 3));
  const card = (tk: CreativeTask) => <WipCard key={tk.id} task={tk} cfg={bigCfg} extra={bigExtra} animCls={animCls} dropHint={!!activeId} today={today} onClick={() => onCardClick(tk.id)} />;
  /** การ์ดที่ย่อไว้ n คอลัมน์ × 4 แถว + ปุ่ม +N เปิดป๊อป */
  const cutGrid = (list: CreativeTask[], n: number, key: string) => {
    const { shown, hidden } = previewCut(list, n * STAGE_PREVIEW_ROWS);
    return <><div style={grid(n)}>{shown.map(card)}</div><MoreBtn hidden={hidden} onClick={() => setAllKey(key)} /></>;
  };
  const allLane = ((): { label: string; list: CreativeTask[] } | null => {
    if (!allKey) return null;
    if (allKey === "review") return { label: statusMeta(WIP_REVIEW).label, list: lanes.review };
    if (allKey.startsWith("stage:")) { const k = allKey.slice(6); return { label: statusMeta(k).label, list: activeShown.filter((x) => stageOf(x.status) === k) }; }
    if (allKey.startsWith("group:")) { const g = groups?.find((x) => x.key === allKey.slice(6)); return g ? { label: g.label, list: g.list } : null; }
    return { label: t("กำลังดำเนินการ", "In progress"), list: activeShown };
  })();
  const reviewCut = previewCut(lanes.review, expand === WIP_REVIEW ? Infinity : LANE_PREVIEW);   // กดขยายช่อง = เห็นครบ
  const activeLane = (
    <WipLane key={WIP_LANE} id={WIP_LANE} wide={!expand} width={expand ? "w-72" : undefined} minWidth={expand ? undefined : (showStages ? Math.max(cols, 3) : cols) * (cols > 3 ? 180 : 220)}
      label={t("กำลังดำเนินการ", "In progress")} count={lanes.active.length} barColor={accent} blocked={blockedFor(WIP_LANE)}
      actions={onCreate && <LaneBtn onClick={onCreate} title={t("สร้างงานใหม่", "New task")}><Icon value="i:plus" /></LaneBtn>}
      chips={
        <div className="flex flex-wrap items-center justify-between gap-1.5 mt-1.5">
          <div className="flex flex-wrap gap-1">
            {subChips.map(([k, label, n, tone]) => {
              const on = subFilter === k;
              const toneCls = tone === "amber" ? "border-amber-200 text-amber-700 hover:bg-amber-50" : tone === "red" ? "border-red-200 text-red-600 hover:bg-red-50" : tone === "orange" ? "border-orange-200 text-orange-600 hover:bg-orange-50" : "border-slate-200 text-slate-500 hover:bg-slate-50";
              const onBg = tone === "amber" ? "#d97706" : tone === "red" ? "#dc2626" : tone === "orange" ? "#f97316" : accent;
              return <button key={k || "all"} type="button" onClick={() => setSubFilter(on && k ? "" : k)} style={on ? { background: onBg, borderColor: onBg } : undefined}
                className={`h-6 px-2 rounded-full border text-[11px] font-medium ${on ? "text-white" : toneCls}`}>{label} {n}</button>;
            })}
          </div>
          {onCfgChange && !expand && (
            <div className="flex items-center gap-1">
              {/* จัดกลุ่มในช่องนี้ — สถานะ (แบบเดิม) / กำหนดส่ง / คนรับผิดชอบ / แบรนด์ · จำต่อคน */}
              <select value={group} onChange={(e) => onCfgChange({ ...cfg, wipGroup: e.target.value as WipGroup })} aria-label={t("จัดกลุ่มตาม", "Group by")}
                title={t("จัดกลุ่มการ์ดในช่องนี้", "Group cards in this lane")}
                className="h-7 pl-2 pr-6 text-[11px] font-medium text-slate-600 border border-slate-200 rounded-lg bg-white">
                <option value="status">{t("จัดกลุ่ม: สถานะ", "Group: status")}</option>
                <option value="due">{t("จัดกลุ่ม: กำหนดส่ง", "Group: due date")}</option>
                <option value="assignee">{t("จัดกลุ่ม: คนรับผิดชอบ", "Group: assignee")}</option>
                <option value="brand">{t("จัดกลุ่ม: แบรนด์", "Group: brand")}</option>
              </select>
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {sortBtn("due", <><Icon value="i:alarm" className="mr-1" />{t("กำหนดส่ง", "Due date")}</>, t("เรียงตามกำหนดส่ง เก่าสุดก่อน", "Sort by due date, oldest first"))}
                {sortBtn("manual", <><Icon value="i:hand-stop" className="mr-1" />{t("ลำดับของฉัน", "My order")}</>, t("ลากการ์ดไปวางทับใบอื่นเพื่อสลับตำแหน่ง — จำแยกแต่ละคน", "Drag a card onto another to reorder — saved per person"))}
              </div>
              {manual && (cfg.wipOrder?.length ?? 0) > 0 && (
                <button type="button" onClick={() => onCfgChange({ ...cfg, wipOrder: [] })} title={t("ล้างลำดับที่จัดไว้ กลับไปเรียงตามกำหนดส่ง", "Clear my order")}
                  className="h-6 px-1.5 text-[11px] text-slate-400 hover:text-slate-600">↺ {t("รีเซ็ต", "Reset")}</button>
              )}
            </div>
          )}
        </div>
      }>
      {activeShown.length === 0 ? empty(t("ไม่มีงานค้างในกลุ่มนี้", "Nothing in progress here")) : groups ? (
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.key}>
              <div className={`flex items-center gap-1.5 px-0.5 mb-1.5 text-xs font-semibold ${g.tone ?? "text-slate-600"}`}>
                {g.color && <span className="h-2 w-2 rounded-full shrink-0" style={{ background: g.color }} />}
                <span className="truncate">{g.label}</span>
                <span className="text-[11px] font-medium text-slate-400 bg-white border border-slate-200 rounded-full px-1.5">{g.list.length}</span>
              </div>
              {cutGrid(g.list, cols, `group:${g.key}`)}
            </div>
          ))}
        </div>
      ) : showStages ? (
        // 3 คอลัมน์ย่อย กำลังทำ → รายละเอียดครบ → ลงร้านครบ · ช่องถูกบีบ (ขยายช่องข้าง) = เรียงซ้อนลงมาแทน
        <div className={expand ? "space-y-3" : "grid grid-cols-3 gap-2 items-start"}>
          {STAGE_COLS.map((k) => {
            const list = activeShown.filter((x) => stageOf(x.status) === k);
            const m = statusMeta(k);
            return (
              <div key={k} className={expand ? "" : "min-w-0 rounded-lg border border-slate-200/70 bg-white/60 p-1.5"}>
                <div className="flex items-center gap-1.5 px-0.5 mb-1.5 text-xs font-semibold text-slate-600">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${m.dot}`} />
                  <span className="truncate">{m.label}</span>
                  <span className="text-[11px] font-medium text-slate-400 bg-white border border-slate-200 rounded-full px-1.5">{list.length}</span>
                </div>
                {list.length === 0 ? empty(t("ยังไม่มีงาน", "No tasks yet")) : cutGrid(list, expand ? 1 : stageCols, `stage:${k}`)}
              </div>
            );
          })}
        </div>
      ) : (
        cutGrid(activeShown, cols, "flat")
      )}
    </WipLane>
  );
  const reviewLane = (
    <WipLane key={WIP_REVIEW} id={WIP_REVIEW} wide={expand === WIP_REVIEW} width={sideWidth(WIP_REVIEW)} label={statusMeta(WIP_REVIEW).label} count={lanes.review.length}
      dotClass={statusMeta(WIP_REVIEW).dot} barColor={barOf(WIP_REVIEW)} blocked={blockedFor(WIP_REVIEW)} actions={expandBtn("need_review")}>
      {lanes.review.length === 0 ? empty(t("ลากจาก \"กำลังทำ\" มาส่งตรวจ", "Drag from in progress to submit")) : (<>
        <div style={sideGrid(expand === WIP_REVIEW)}>{reviewCut.shown.map((tk) => <WipCard key={tk.id} task={tk} cfg={smallCfg} extra={smallExtra} animCls={animCls} dropHint={!!activeId} today={today} onClick={() => onCardClick(tk.id)} />)}</div>
        <MoreBtn hidden={reviewCut.hidden} onClick={() => setAllKey("review")} />
      </>)}
    </WipLane>
  );
  const otherLane = (
    <WipLane key={WIP_OTHER} id={WIP_OTHER} wide={expand === "other"} width={sideWidth("other")} label={t("งานอื่นๆ", "Other tasks")} count={lanes.other.length}
      dotClass="bg-sky-400" blocked={blockedFor(WIP_OTHER)}
      actions={<>
        <Popover align="right" panelClassName="w-80 p-3"
          trigger={(toggle, open) => <LaneBtn onClick={toggle} on={open} title={t("ปรับการ์ดในช่องนี้", "Card style for this lane")}><Icon value="i:settings" /></LaneBtn>}>
          {() => <><p className="mb-2 text-sm font-semibold text-slate-700">{t("การ์ดงานอื่นๆ", "Other-task cards")}</p><OtherCardControls cfg={cfg} set={(p) => onCfgChange?.({ ...cfg, ...p })} /><p className="mt-2 text-[11px] text-slate-400">{t("บันทึกอัตโนมัติ (ของฉัน)", "Saves automatically (yours)")}</p></>}
        </Popover>
        {onCreateOther && <LaneBtn onClick={onCreateOther} title={t("เพิ่มงานอื่นๆ", "Add other task")}><Icon value="i:plus" /></LaneBtn>}{expandBtn("other")}</>}>
      {lanes.other.length === 0 ? empty(t("งาน Banner / เรียงพิมพ์ / วิดีโอ ฯลฯ จะอยู่ที่นี่", "Banner / print / video tasks show here")) : (
        <div style={otherGrid(expand === "other")}>{lanes.other.map((tk) => <WipCard key={tk.id} task={tk} cfg={otherCfg} extra={otherExtra(tk)} animCls={animCls} dropHint={!!activeId} today={today} host onClick={() => onCardClick(tk.id)} />)}</div>
      )}
    </WipLane>
  );
  const closedLane = showClosed && (
    <WipLane key={WIP_CLOSED} id={WIP_CLOSED} wide={expand === "closed"} width={sideWidth(WIP_CLOSED)} muted blocked={blockedFor(WIP_CLOSED)}
      label={closedQ.trim() ? t("ปิดแล้ว · ผลค้น", "Closed · results") : t("ปิดแล้ว 14 วัน", "Closed · 14 days")} count={closedList.length} dotClass="bg-slate-300"
      actions={expandBtn("closed")}
      chips={
        <div className="relative mt-1.5">
          <Icon value="i:search" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input value={closedQ} onChange={(e) => setClosedQ(e.target.value)} placeholder={t("ค้นงานที่ปิดแล้ว ชื่อ / เลขงาน / SKU", "Search closed: title / no. / SKU")}
            className="h-7 w-full rounded-lg border border-slate-200 pl-7 pr-6 text-xs focus:outline-none focus:ring-2 focus:ring-violet-200" />
          {closedQ && <button type="button" onClick={() => setClosedQ("")} aria-label={t("ล้างคำค้น", "Clear")} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600">✕</button>}
        </div>
      }>
      {searching && <p className="mb-1.5 text-[11px] text-slate-400">{t("กำลังค้นงานเก่า…", "Searching older tasks…")}</p>}
      {closedList.length === 0 ? empty(closedQ.trim() ? t("ไม่พบงานที่ปิดแล้ว ลองคำอื่น", "No closed tasks match — try another word") : t("ยังไม่มีงานที่ปิดใน 14 วัน", "Nothing closed in the last 14 days")) : (
        <div style={sideGrid(expand === "closed")}>
          {closedList.slice(0, 60).map((tk) => <ClosedRow key={tk.id} task={tk} q={closedQ} onOpen={() => onCardClick(tk.id)} onReopen={onReopen ? (to) => onReopen(tk, to) : undefined} />)}
        </div>
      )}
      {closedList.length > 60 && <p className="mt-1.5 text-center text-[11px] text-slate-400">{t(`แสดง 60 จาก ${closedList.length} — พิมพ์ค้นให้แคบลง`, `Showing 60 of ${closedList.length} — narrow your search`)}</p>}
    </WipLane>
  );

  return (
    <DndContext sensors={sensors} collisionDetection={wipCollision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="flex gap-3 overflow-x-auto p-3 items-stretch">{activeLane}{reviewLane}{otherLane}{closedLane}</div>
      <DragOverlay dropAnimation={null}>{activeTask ? <div className="w-60"><CardBody task={activeTask} cfg={smallCfg} extra={smallExtra} dragging /></div> : null}</DragOverlay>
      {allLane && <LaneAllModal label={allLane.label} tasks={allLane.list} cfg={smallCfg} onOpen={onCardClick} onClose={() => setAllKey(null)} />}
    </DndContext>
  );
}
