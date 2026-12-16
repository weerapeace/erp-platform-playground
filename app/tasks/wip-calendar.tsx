"use client";

/**
 * 📅 ปฏิทินกำหนดส่งของกระดาน WIP (เจ้าของเลือก 2026-12-06 · สเปก 4 ข้อ 2: จอคอม = แบบ B ปฏิทินเดือน · มือถือ = แบบ A แถบ 14 วัน)
 *  • ใช้ปฏิทินกลาง DocCalendar โหมดย่อ ตัวเดียวกับ Design Dashboard (ไม่สร้างปฏิทินตัวที่ 2)
 *  • ช่องซ้าย "เลยกำหนดก่อนหน้า" = งานที่เลยกำหนดก่อนช่วงที่เห็น (กดดูรายการ) · วันนี้มีกรอบ · เลยกำหนด = แดง
 *  • กดวัน = รายการงานวันนั้นใต้ปฏิทิน · กดงาน = เปิดการ์ดงาน · ลากชิปงานไปวันอื่น / ลากการ์ดจากบอร์ดมาวาง = เลื่อนกำหนดส่ง (หน้าแม่มีปุ่มย้อนกลับ)
 *  • ปักหมุดค้างจอตอนเลื่อนลง (ย่อเหลือ 2 สัปดาห์) · พับเก็บได้ — จำต่อคนในธีมภาพรวม (kanban.wipCalPinned / wipCalCollapsed)
 *  • WipDayStrip = แถบ 14 วันสำหรับมือถือ (ช่องแรก = เลยกำหนด)
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { DocCalendar, useCalSettings, calExtra, type CalDoc, type CalExtra } from "@/components/doc-calendar";
import { r2ImageUrl } from "@/lib/r2-image";
import { todayBangkok } from "@/lib/date";
import type { CreativeTask } from "./data";
import { STATUS_META } from "@/lib/creative-tasks";
import dynamic from "next/dynamic";

// แท็บ "ปฏิทินคอนเทนต์" + การ์ดเทรนด์ (สเปก 2 · 2026-12-06) — โหลดเมื่อใช้ (ไม่หน่วงกระดาน WIP)
const DashboardContentCalendar = dynamic(() => import("./content-calendar/dashboard-content-calendar").then((m) => m.DashboardContentCalendar), { ssr: false });
const TrendStrip = dynamic(() => import("./trends/trend-strip").then((m) => m.TrendStrip), { ssr: false });
type CalTab = "tasks" | "content";
/** ปุ่มสลับ งาน | ปฏิทินคอนเทนต์ (เริ่มที่ "งาน" ทุกครั้ง) */
function CalTabs({ tab, onTab }: { tab: CalTab; onTab: (v: CalTab) => void }) {
  const t = useT();
  const b = (on: boolean) => `h-7 rounded-lg px-3 text-xs font-medium ${on ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`;
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-0.5" role="tablist">
      <button type="button" role="tab" aria-selected={tab === "tasks"} onClick={() => onTab("tasks")} className={b(tab === "tasks")}>{t("งาน", "Tasks")}</button>
      <button type="button" role="tab" aria-selected={tab === "content"} onClick={() => onTab("content")} className={b(tab === "content")}>{t("ปฏิทินคอนเทนต์", "Content calendar")}</button>
    </div>
  );
}
function ContentTab({ tabs }: { tabs: ReactNode }) {
  return <div className="space-y-2">{tabs}<DashboardContentCalendar /><TrendStrip /></div>;
}

export const TASK_DRAG_MIME = "application/x-erp-task-id";
const OVERDUE = "#e11d48";
const imageKeyOf = (t: CreativeTask): string | null =>
  (t.parent_sku_image_key as string) || (t.cover_image_r2_key as string) || (t.sku_image_key as string) || null;
const dueOf = (t: CreativeTask) => (t.due_date ? String(t.due_date).slice(0, 10) : null);
const ymdLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// สีป้ายปฏิทินตามแบบที่ผู้ใช้เลือกในตั้งค่าปฏิทิน (สถานะ / ความด่วน / คนทำ)
const STATUS_HEX: Record<string, string> = { backlog: "#94a3b8", ready: "#0ea5e9", in_progress: "#6366f1", details_done: "#06b6d4", listing_done: "#14b8a6", need_review: "#f59e0b", revision: "#f97316", approved: "#10b981" };
const URGENCY_HEX: Record<string, string> = { urgent: "#dc2626", high: "#f97316", normal: "#64748b", low: "#cbd5e1" };
const PERSON_HEX = ["#6366f1", "#0f766e", "#db2777", "#ca8a04", "#7c3aed", "#0284c7", "#16a34a", "#ea580c"];
const personHex = (id: string | null) => { if (!id) return "#94a3b8"; let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PERSON_HEX[h % PERSON_HEX.length]; };
/** สวิตช์เฉพาะกระดาน WIP ในแผงตั้งค่าปฏิทิน */
export const WIP_CAL_KEY = "tasks-wip";
const EX_OVERDUE: CalExtra = { key: "overdueBox", label: "โชว์ช่องเลยกำหนดก่อนหน้า", def: true };
const thDay = (k: string) => new Date(`${k}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });

/** รายการงานของวันที่เลือก / กลุ่มเลยกำหนด (ใช้ทั้งจอคอมและมือถือ) */
function TaskList({ title, tasks, today, onOpen, onClose }: { title: string; tasks: CreativeTask[]; today: string; onOpen: (id: string) => void; onClose?: () => void }) {
  const t = useT();
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2">
      <div className="mb-1 flex items-center gap-2">
        <span className="text-xs font-semibold text-slate-700">{title}</span>
        <span className="text-[11px] text-slate-400">{tasks.length} {t("งาน", "tasks")}</span>
        {onClose && <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="ml-auto h-6 w-6 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon value="i:x" /></button>}
      </div>
      {tasks.length === 0 ? <p className="py-2 text-center text-xs text-slate-400">{t("ไม่มีงานครบกำหนดวันนี้", "Nothing due")}</p> : (
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((x) => {
            const due = dueOf(x); const late = !!due && due < today; const img = imageKeyOf(x);
            return (
              <button key={x.id} type="button" onClick={() => onOpen(x.id)}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-100 px-2 py-1.5 text-left hover:border-indigo-200 hover:bg-indigo-50/40">
                {img ? <img src={r2ImageUrl(img, 80) ?? undefined} alt="" className="h-8 w-8 shrink-0 rounded object-cover" loading="lazy" /> : <span className="h-8 w-8 shrink-0 rounded bg-slate-100" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-slate-800">{x.title}</span>
                  <span className="block truncate text-[10px] text-slate-400">{x.task_no}{x.assignee_label ? ` · ${x.assignee_label}` : ""}</span>
                </span>
                {due && <span className={`shrink-0 text-[10px] tabular-nums ${late ? "font-semibold text-rose-600" : "text-slate-400"}`}>{thDay(due)}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function WipCalendar({ tasks, onOpen, onSetDue, pinned, collapsed, onPinned, onCollapsed, stickyTop = 0 }: {
  tasks: CreativeTask[];
  onOpen: (id: string) => void;
  /** เลื่อนกำหนดส่ง (ไม่ส่ง = ไม่มีสิทธิ์แก้ → ลากไม่ได้) */
  onSetDue?: (task: CreativeTask, ymd: string) => void;
  pinned?: boolean; collapsed?: boolean;
  onPinned?: (v: boolean) => void; onCollapsed?: (v: boolean) => void;
  stickyTop?: number;
}) {
  const t = useT();
  const today = todayBangkok();
  const [cursor, setCursor] = useState(() => { const d = new Date(`${today}T00:00:00`); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [picked, setPicked] = useState<string | null>(null);   // วัน (YYYY-MM-DD) | "__before"
  const [full, setFull] = useState(false);
  const [calTab, setCalTab] = useState<CalTab>("tasks");
  const [stuck, setStuck] = useState(false);
  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!pinned || !el || typeof IntersectionObserver === "undefined") { setStuck(false); return; }
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < stickyTop + 1), { rootMargin: `-${Math.max(0, Math.round(stickyTop))}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [pinned, stickyTop]);

  const [calSet] = useCalSettings(WIP_CAL_KEY);
  const showOverdueBox = calExtra(calSet, EX_OVERDUE);
  const withDue = useMemo(() => tasks.filter((x) => !!dueOf(x)), [tasks]);
  const byId = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const monthStart = ymdLocal(cursor);
  // "เลยกำหนดก่อนหน้า" = เลยกำหนดแล้ว และอยู่ก่อนเดือนที่เห็น (เดือนปัจจุบัน = ก่อนวันที่ 1) — งานในเดือนที่เห็นอยู่บนปฏิทินแล้ว
  const before = useMemo(() => withDue.filter((x) => { const d = dueOf(x)!; return d < today && d < monthStart; }).sort((a, b) => dueOf(a)!.localeCompare(dueOf(b)!)), [withDue, today, monthStart]);
  const overdueAll = useMemo(() => withDue.filter((x) => dueOf(x)! < today).length, [withDue, today]);
  const oldest = before[0] ? dueOf(before[0]) : null;
  const oldestMonths = oldest ? Math.max(0, Math.round((new Date(`${today}T00:00:00`).getTime() - new Date(`${oldest}T00:00:00`).getTime()) / (30 * 86400000))) : 0;

  const docs: CalDoc[] = useMemo(() => withDue.map((x) => {
    const due = dueOf(x)!; const img = imageKeyOf(x);
    return { id: x.id, no: x.task_no ?? null, label: x.title || x.task_no || "—", title: `${x.task_no ?? ""} ${x.title}`.trim(), date: due,
      color: due < today ? OVERDUE : (x.brand_color as string) || "#6366f1", image: img ? r2ImageUrl(img, 60) : null,
      longLabel: x.title || null,
      meta: { person: x.assignee_label || null, personColor: personHex(x.assignee_id), brand: x.brand_label || null, status: (STATUS_META as Record<string, { label: string } | undefined>)[x.status]?.label ?? x.status },
      colors: { status: STATUS_HEX[x.status] ?? "#94a3b8", brand: (x.brand_color as string) || "#94a3b8", person: personHex(x.assignee_id), urgency: URGENCY_HEX[x.priority] ?? "#64748b" } };
  }), [withDue, today]);

  const dayTasks = picked === "__before" ? before : picked ? withDue.filter((x) => dueOf(x) === picked) : [];
  const drop = onSetDue ? (day: string, e: DragEvent<HTMLDivElement>) => {
    const id = e.dataTransfer.getData(TASK_DRAG_MIME); const task = id ? byId.get(id) : undefined;
    if (task && dueOf(task) !== day) onSetDue(task, day);
  } : undefined;
  const wrapItem = onSetDue ? (doc: CalDoc, node: ReactNode) => (
    <div draggable onDragStart={(e) => { e.dataTransfer.setData(TASK_DRAG_MIME, doc.id); e.dataTransfer.effectAllowed = "move"; }} title={t("ลากไปวันอื่นเพื่อเลื่อนกำหนดส่ง", "Drag to another day to change the due date")}>{node}</div>
  ) : undefined;

  const btn = "inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-xs";
  if (collapsed) return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <Icon value="i:calendar" className="text-slate-400" />
      <span className="text-xs font-semibold text-slate-700">{t("ปฏิทินกำหนดส่ง", "Due dates")}</span>
      {overdueAll > 0 && <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-600">{t(`เลยกำหนด ${overdueAll}`, `${overdueAll} overdue`)}</span>}
      <button type="button" onClick={() => onCollapsed?.(false)} className={`ml-auto ${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:chevron-down" />{t("กางปฏิทิน", "Show calendar")}</button>
    </div>
  );

  const tabs = <CalTabs tab={calTab} onTab={setCalTab} />;
  if (calTab === "content") return <ContentTab tabs={tabs} />;
  return (
    <div className="space-y-2">
      {tabs}
      {pinned && <div ref={sentinel} aria-hidden className="-mb-2 h-px" />}
      <div className={pinned ? `sticky z-[12] rounded-xl ${stuck ? "shadow-lg ring-2 ring-indigo-200" : ""}` : ""} style={pinned ? { top: stickyTop + 4 } : undefined}>
        <div className={`grid gap-2 ${showOverdueBox ? "md:grid-cols-[120px_minmax(0,1fr)]" : ""}`}>
          {/* ช่อง "เลยกำหนดก่อนหน้า" (ปิดได้ในตั้งค่าปฏิทิน) */}
          {showOverdueBox && <button type="button" onClick={() => setPicked((p) => (p === "__before" ? null : "__before"))}
            className={`flex flex-row items-center gap-3 rounded-xl border bg-white p-2 text-left md:flex-col md:items-start md:gap-0.5 ${picked === "__before" ? "border-rose-400 ring-2 ring-rose-200" : "border-rose-200 hover:bg-rose-50/50"}`}>
            <span className="text-[11px] font-medium text-rose-600">{t("เลยกำหนดก่อนหน้า", "Overdue earlier")}</span>
            <span className="text-2xl font-semibold leading-tight text-rose-600 tabular-nums">{before.length}</span>
            {oldest && <span className="text-[10px] text-slate-400">{oldestMonths >= 1 ? t(`เก่าสุด ~${oldestMonths} เดือน`, `oldest ~${oldestMonths} mo`) : t(`เก่าสุด ${thDay(oldest)}`, `oldest ${thDay(oldest)}`)}</span>}
          </button>}
          <DocCalendar compact settingsKey={WIP_CAL_KEY} settingsExtras={[EX_OVERDUE]} docs={docs} cursor={cursor} onCursor={setCursor} unit={t("งาน", "tasks")} title={t("ปฏิทินกำหนดส่ง", "Due dates")}
            listRows={3} onPick={onOpen} selectedDay={picked && picked !== "__before" ? picked : null}
            onPickDay={(d) => setPicked((p) => (p === d ? null : d))} onDropDay={drop} wrapItem={wrapItem}
            focusWeeks={pinned && stuck && !full ? 2 : undefined}
            actions={<>
              {pinned && stuck && <button type="button" onClick={() => setFull((v) => !v)} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}>{full ? t("2 สัปดาห์", "2 weeks") : t("ทั้งเดือน", "Month")}</button>}
              {onPinned && <button type="button" onClick={() => onPinned(!pinned)} aria-pressed={!!pinned} title={pinned ? t("เลิกปักหมุด", "Unpin") : t("ปักหมุด: ปฏิทินค้างบนจอตอนเลื่อนลง ลากการ์ดมาวางได้ง่าย", "Pin: keep the calendar on screen while scrolling")}
                className={`${btn} ${pinned ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Icon name="pin" size={13} />{pinned ? t("ปักหมุดอยู่", "Pinned") : t("ปักหมุด", "Pin")}</button>}
              {onCollapsed && <button type="button" onClick={() => onCollapsed(true)} title={t("พับปฏิทินเก็บ (เห็นบอร์ดก่อน)", "Collapse the calendar")} className={`${btn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:chevron-up" />{t("พับ", "Hide")}</button>}
            </>} />
        </div>
      </div>
      {picked && <TaskList title={picked === "__before" ? t("เลยกำหนดก่อนหน้า", "Overdue earlier") : thDay(picked)} tasks={dayTasks} today={today} onOpen={onOpen} onClose={() => setPicked(null)} />}
      <TrendStrip />
    </div>
  );
}

/** 📱 แถบ 14 วัน (แบบ A) — ช่องแรก = เลยกำหนดทั้งหมด · กดช่อง = รายการงานใต้แถบ */
export function WipDayStrip({ tasks, onOpen }: { tasks: CreativeTask[]; onOpen: (id: string) => void }) {
  const t = useT();
  const today = todayBangkok();
  const [picked, setPicked] = useState<string | null>(null);
  const withDue = useMemo(() => tasks.filter((x) => !!dueOf(x)), [tasks]);
  const overdue = useMemo(() => withDue.filter((x) => dueOf(x)! < today).sort((a, b) => dueOf(a)!.localeCompare(dueOf(b)!)), [withDue, today]);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + i); return ymdLocal(d); }), [today]);
  const count = useMemo(() => { const m = new Map<string, number>(); for (const x of withDue) { const k = dueOf(x)!; m.set(k, (m.get(k) ?? 0) + 1); } return m; }, [withDue]);
  const [calTab, setCalTab] = useState<CalTab>("tasks");
  const list = picked === "__late" ? overdue : picked ? withDue.filter((x) => dueOf(x) === picked) : [];
  const tabs = <CalTabs tab={calTab} onTab={setCalTab} />;
  if (calTab === "content") return <ContentTab tabs={tabs} />;
  return (
    <div className="space-y-2">
      {tabs}
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        <button type="button" onClick={() => setPicked((p) => (p === "__late" ? null : "__late"))}
          className={`flex min-w-[64px] shrink-0 flex-col items-start rounded-xl border px-2 py-1 ${picked === "__late" ? "border-rose-400 bg-rose-50" : "border-rose-200 bg-white"}`}>
          <span className="text-[10px] text-rose-600">{t("เลยกำหนด", "Overdue")}</span>
          <span className="text-lg font-semibold leading-tight text-rose-600 tabular-nums">{overdue.length}</span>
        </button>
        {days.map((k) => {
          const d = new Date(`${k}T00:00:00`); const n = count.get(k) ?? 0; const on = picked === k;
          return (
            <button key={k} type="button" onClick={() => setPicked((p) => (p === k ? null : k))}
              className={`flex min-w-[44px] shrink-0 flex-col items-center rounded-xl border px-1 py-1 ${on ? "border-indigo-500 bg-indigo-50" : k === today ? "border-indigo-300 bg-white" : "border-slate-200 bg-white"}`}>
              <span className="text-[9px] text-slate-400">{d.toLocaleDateString("th-TH", { weekday: "short" })}</span>
              <span className={`text-sm font-semibold ${k === today ? "text-indigo-700" : "text-slate-700"}`}>{d.getDate()}</span>
              <span className={`mt-0.5 min-w-[18px] rounded-full px-1 text-[10px] font-semibold ${n ? "bg-slate-800 text-white" : "text-transparent"}`}>{n || 0}</span>
            </button>
          );
        })}
      </div>
      {picked && <TaskList title={picked === "__late" ? t("เลยกำหนด", "Overdue") : thDay(picked)} tasks={list} today={today} onOpen={onOpen} onClose={() => setPicked(null)} />}
    </div>
  );
}
