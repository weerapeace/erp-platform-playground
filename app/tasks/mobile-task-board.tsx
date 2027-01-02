"use client";

/**
 * 📱 บอร์ดงานแบบแอปมือถือ (เจ้าของเลือก 2026-11-30 · 1A 1B 1C 1D) — ใช้แทนภาพรวม/บอร์ดคอลัมน์ เฉพาะจอมือถือ (PC เหมือนเดิม)
 *  • หัว: ชื่อ + ค้นหา · ชิปสถานะเลื่อนข้าง (นับจำนวน) · รายการการ์ดแนวตั้ง จัดกลุ่มตามกำหนดส่ง (สลับเป็นตามสถานะได้)
 *  • ปัดการ์ดไปทางซ้าย → ปุ่ม "ไปขั้นถัดไป" + "สถานะ…" · ย้ายแล้วแจ้งผลมีปุ่มย้อนกลับ (ใช้ของกลาง applyTaskTransition)
 *  • ปุ่ม ＋ ลอย = สร้างงาน · แถบล่าง: งานทั้งหมด / ของฉัน / รอตรวจ / ปฏิทิน · ⋯ = มุมมองอื่น
 * ดีไซน์อ้างอิงแอปงานบนมือถือ (Trello / Asana / ClickUp): ไม่โชว์คอลัมน์ข้างกันบนจอแคบ
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { r2ImageUrl } from "@/lib/r2-image";
import { todayBangkok } from "@/lib/date";
import { AssigneeStack } from "./assignee-avatar";
import { statusMeta, isTerminal, transitionsFrom, type Status } from "./use-statuses";
import { taskProgress } from "./task-progress";
import { DUE_GROUPS, groupByDue, matchesSearch, primaryNext } from "./mobile-board-logic";
import type { CreativeTask } from "./data";
import { isOtherTask, otherTypesOf, previewCut, LANE_PREVIEW } from "@/lib/wip-board";
import { MoreBtn, smallCardCfg } from "./lane-more";
import type { KanbanTheme } from "./overview-customizer";
import { TaskTypeIcon } from "./task-type-icon";
import { WipDayStrip } from "./wip-calendar";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PATTERN_TICKETS_HREF, PatternTicketDrawerHost, PatternTicketList, useMyPatternTickets } from "./my-pattern-tickets";

const LaneAllModal = dynamic(() => import("./lane-all-modal").then((m) => m.LaneAllModal), { ssr: false });
export type MobileTab = "all" | "mine";
type Group = "due" | "status";

const imageKeyOf = (t: CreativeTask): string | null =>
  (t.parent_sku_image_key as string) || (t.cover_image_r2_key as string) || (t.sku_image_key as string) || null;

export function MobileTaskBoard({ tasks, myTasks, statuses, reviewCount, tab, onTab, onOpen, onMove, onCreate, onCalendar, onReview, onOtherViews, otherTypes, cardCfg }: {
  /** หน้าตาการ์ดของคนนี้ (ใช้ในป๊อปดูทั้งหมด) */
  cardCfg: KanbanTheme;
  /** ประเภทที่นับเป็นงานอื่นๆ (⚙️ ตั้งค่า WIP ของคนนี้) → ชิป "งานอื่นๆ" */
  otherTypes?: string[];
  tasks: CreativeTask[]; myTasks: CreativeTask[]; statuses: Status[]; reviewCount: number;
  tab: MobileTab; onTab: (t: MobileTab) => void;
  onOpen: (id: string) => void;
  /** ย้ายสถานะ (คืน true = สำเร็จ) — force = ย้อนกลับแบบข้ามเส้นทาง (server เช็กสิทธิ์) */
  onMove: (task: CreativeTask, to: string, force?: boolean) => Promise<boolean>;
  onCreate: () => void; onCalendar: () => void; onReview: () => void; onOtherViews: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("__open");
  const [group, setGroup] = useState<Group>("due");
  const [sheetFor, setSheetFor] = useState<CreativeTask | null>(null);
  const [allKey, setAllKey] = useState<string | null>(null);   // กลุ่มที่เปิดป๊อปดูทั้งหมด
  // ปุ่มไมค์ผู้ช่วยเสียง (ที่เดิม) ขยับขึ้นเหนือปุ่ม ＋ ของหน้านี้ ไม่ทับกัน
  useEffect(() => {
    const el = document.documentElement;
    el.style.setProperty("--voice-fab-base", "8.75rem");
    return () => { el.style.removeProperty("--voice-fab-base"); };
  }, []);
  const [openId, setOpenId] = useState<string | null>(null);   // การ์ดที่ปัดเปิดปุ่มค้างอยู่ (เปิดได้ทีละใบ)
  // 🧵 ตั๋วช่าง Pattern ของฉัน → ชิป "Pattern · N" (กด = รายการตั๋ว · แตะตั๋ว = ลิ้นชักตั๋วทับหน้า · อ่านอย่างเดียว)
  const pt = useMyPatternTickets(true);
  const [patternOpen, setPatternOpen] = useState<string | null>(null);
  const patternShown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? pt.rows.filter((r) => [r.ticket_no, r.title, r.title_en, r.sku_code].some((v) => (v ?? "").toLowerCase().includes(s))) : pt.rows;
  }, [pt.rows, q]);
  const today = todayBangkok();
  // สถานะปิดงาน อ่านจากรายการสถานะที่ส่งมา (ไม่พึ่งค่าที่โหลดไว้ที่อื่น)
  const terminal = useMemo(() => new Set(statuses.filter((s) => s.is_terminal).map((s) => s.key)), [statuses]);
  const isDone = (k: string) => terminal.has(k) || isTerminal(k);

  const base = tab === "mine" ? myTasks : tasks;
  const searched = useMemo(() => base.filter((x) => matchesSearch(x, q)), [base, q]);
  const counts = useMemo(() => {
    const m = new Map<string, number>(); let open = 0;
    for (const x of searched) { m.set(x.status, (m.get(x.status) ?? 0) + 1); if (!isDone(x.status)) open++; }
    return { m, open };
  }, [searched, terminal]); // eslint-disable-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => [...statuses].sort((a, b) => Number(a.is_terminal) - Number(b.is_terminal) || a.sort_order - b.sort_order), [statuses]);
  const others = otherTypesOf(otherTypes);
  const otherN = useMemo(() => searched.filter((x) => !isDone(x.status) && isOtherTask(x, others)).length, [searched, others, terminal]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => searched.filter((x) => (status === "__open" ? !isDone(x.status) : status === "__other" ? !isDone(x.status) && isOtherTask(x, others) : x.status === status)), [searched, status, terminal, others]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => {
    if (group === "due") return groupByDue(shown, today).map((g) => ({ key: g.key, label: DUE_GROUPS.find((d) => d.key === g.key)!, items: g.items }));
    return ordered.filter((s) => shown.some((x) => x.status === s.key)).map((s) => ({ key: s.key, label: { th: s.label, en: s.label_en || s.label, tone: "text-slate-600" }, items: shown.filter((x) => x.status === s.key) }));
  }, [group, shown, today, ordered]);

  const move = async (task: CreativeTask, to: string) => { setOpenId(null); setSheetFor(null); await onMove(task, to); };

  return (
    <div className="-mx-8 -my-6 flex min-h-[calc(100dvh-56px)] flex-col bg-slate-50 pb-[calc(64px+env(safe-area-inset-bottom))]">
      {/* หัว + ค้นหา */}
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-4 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-slate-900">{tab === "mine" ? t("งานของฉัน", "My tasks") : t("งาน Creative", "Creative tasks")}</h1>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setGroup((g) => (g === "due" ? "status" : "due"))} className="h-8 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">
              <Icon value="i:arrows-exchange" className="mr-0.5" />{group === "due" ? t("ตามกำหนดส่ง", "By due") : t("ตามสถานะ", "By status")}
            </button>
            <button type="button" onClick={onOtherViews} aria-label={t("มุมมองอื่น", "Other views")} className="h-8 w-8 rounded-lg text-slate-600 hover:bg-slate-100">⋯</button>
          </div>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหางาน / เลขงาน / รหัสสินค้า", "Search task / no. / product code")}
          className="mt-2 h-9 w-full rounded-xl border-0 bg-slate-100 px-3 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-300" />
      </div>
      {/* ชิปสถานะเลื่อนข้าง */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 [scrollbar-width:none]">
        <Chip on={status === "__open"} onClick={() => setStatus("__open")} label={t("ยังไม่เสร็จ", "Open")} n={counts.open} />
        {(otherN > 0 || status === "__other") && <Chip on={status === "__other"} onClick={() => setStatus("__other")} label={t("งานอื่นๆ", "Other")} n={otherN} />}
        {/* 🧵 ตั๋วช่าง Pattern ของฉัน (ช่างที่ถูกมอบหมาย + รอฉันตรวจ) · ไม่มี = ไม่โชว์ชิป */}
        {(pt.rows.length > 0 || status === "__pattern") && <Chip on={status === "__pattern"} onClick={() => setStatus("__pattern")} label="Pattern" n={pt.rows.length} />}
        {ordered.filter((s) => counts.m.get(s.key) || status === s.key).map((s) => (
          <Chip key={s.key} on={status === s.key} onClick={() => setStatus(s.key)} label={t(s.label, s.label_en || s.label)} n={counts.m.get(s.key) ?? 0} color={s.color} />
        ))}
      </div>
      {/* 📅 แถบ 14 วัน (แบบ A · เจ้าของเลือก 2026-12-06) — ช่องแรก = เลยกำหนด · กดวัน = รายการงาน · กดงาน = เปิดการ์ด */}
      <div className="border-b border-slate-200 bg-white px-3 py-2">
        <WipDayStrip tasks={searched.filter((x) => !isDone(x.status))} onOpen={onOpen} />
      </div>
      {/* รายการ */}
      <div className="flex-1 px-3 py-2">
        {status === "__pattern" ? (
          <section>
            <div className="mb-1.5 flex items-center justify-between px-1">
              <p className="text-[11.5px] font-semibold text-slate-600">{t("งานช่าง Pattern ของฉัน", "My pattern tickets")} <span className="font-normal text-slate-400">{patternShown.length}</span></p>
              <a href={PATTERN_TICKETS_HREF} className="text-[11.5px] font-medium text-violet-600">{t("ดูทั้งหมด", "See all")} →</a>
            </div>
            {pt.loading ? <LoadingState rows={3} />
              : pt.error ? <ErrorState title={pt.error} onRetry={() => void pt.reload()} />
              : patternShown.length === 0 ? <div className="py-16 text-center text-sm text-slate-400">{q ? t("ไม่พบตั๋วที่ค้นหา ลองเปลี่ยนคำค้น", "No tickets match your search") : t("ไม่มีงานช่าง Pattern ค้างอยู่", "No open pattern tickets")}</div>
              : <PatternTicketList data={{ ...pt, rows: patternShown }} onOpen={setPatternOpen} dense />}
          </section>
        ) : <>
        {groups.length === 0 && (
          <div className="py-16 text-center text-sm text-slate-400">
            {q ? t("ไม่พบงานที่ค้นหา ลองเปลี่ยนคำค้น", "No tasks match your search") : t("ไม่มีงานในหมวดนี้", "No tasks here")}
          </div>
        )}
        {groups.map((g) => (
          <section key={g.key} className="mb-3">
            <p className={`mb-1.5 px-1 text-[11.5px] font-semibold ${g.label.tone}`}>{t(g.label.th, g.label.en)} <span className="font-normal text-slate-400">{g.items.length}</span></p>
            <div className="space-y-2">
              {previewCut(g.items, LANE_PREVIEW).shown.map((task) => (
                <SwipeCard key={task.id} task={task} open={openId === task.id} onOpenChange={(o) => setOpenId(o ? task.id : null)}
                  onTap={() => onOpen(task.id)} onNext={(to) => void move(task, to)} onMore={() => { setOpenId(null); setSheetFor(task); }} />
              ))}
            </div>
            <MoreBtn hidden={previewCut(g.items, LANE_PREVIEW).hidden} onClick={() => setAllKey(g.key)} />
          </section>
        ))}
        </>}
      </div>
      {(() => { const g = allKey ? groups.find((x) => x.key === allKey) : null; return g ? (
        <LaneAllModal label={t(g.label.th, g.label.en)} tasks={g.items} cfg={smallCardCfg(cardCfg)} onOpen={onOpen} onClose={() => setAllKey(null)} />
      ) : null; })()}
      <PatternTicketDrawerHost id={patternOpen} data={pt} onClose={() => setPatternOpen(null)} />

      {/* ปุ่ม ＋ ลอย */}
      <button type="button" onClick={onCreate} aria-label={t("สร้างงาน", "New task")}
        className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-violet-600 text-3xl text-white shadow-lg shadow-violet-600/30 active:scale-95">＋</button>

      {/* แถบเมนูล่าง */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <NavBtn on={tab === "all"} icon="i:clipboard-list" label={t("งานทั้งหมด", "All tasks")} onClick={() => onTab("all")} />
        <NavBtn on={tab === "mine"} icon="i:user" label={t("ของฉัน", "Mine")} onClick={() => onTab("mine")} badge={myTasks.filter((x) => !isDone(x.status)).length} />
        <NavBtn on={false} icon="i:check" label={t("รอตรวจ", "Review")} onClick={onReview} badge={reviewCount} />
        <NavBtn on={false} icon="i:calendar" label={t("ปฏิทิน", "Calendar")} onClick={onCalendar} />
      </nav>

      {/* เลือกสถานะ (แผ่นล่าง) */}
      <BottomSheet open={!!sheetFor} onClose={() => setSheetFor(null)} title={t("เปลี่ยนสถานะ", "Change status")} subtitle={sheetFor ? `${sheetFor.task_no ?? ""} ${sheetFor.title}` : undefined}>
        {sheetFor && (
          <div className="space-y-1.5 pb-2">
            {transitionsFrom(sheetFor.status).length === 0 && <p className="py-4 text-center text-sm text-slate-400">{t("สถานะนี้ไปต่อไม่ได้แล้ว", "No next step from this status")}</p>}
            {[...transitionsFrom(sheetFor.status)].sort((a, b) => a.sort_order - b.sort_order).map((tr) => {
              const m = statusMeta(tr.to_key);
              return (
                <button key={tr.to_key} type="button" onClick={() => void move(sheetFor, tr.to_key)}
                  className="flex h-12 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-sm active:bg-slate-50">
                  <span className={`h-2.5 w-2.5 rounded-full ${m.dot}`} />
                  <span className="flex-1 font-medium text-slate-800">{tr.label || m.label}</span>
                  <span className="text-xs text-slate-400">→ {m.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

function Chip({ on, onClick, label, n, color }: { on: boolean; onClick: () => void; label: string; n: number; color?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs ${on ? "bg-violet-100 font-semibold text-violet-700" : "bg-slate-100 text-slate-600"}`}>
      {color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
      {label} <span className={on ? "text-violet-500" : "text-slate-400"}>{n}</span>
    </button>
  );
}

function NavBtn({ on, icon, label, onClick, badge }: { on: boolean; icon: string; label: string; onClick: () => void; badge?: number }) {
  return (
    <button type="button" onClick={onClick} className={`relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] ${on ? "font-semibold text-violet-700" : "text-slate-500"}`}>
      <Icon value={icon} className="text-lg" />
      {label}
      {!!badge && <span className="absolute right-[calc(50%-20px)] top-1.5 min-w-[16px] rounded-full bg-rose-500 px-1 text-[9.5px] font-semibold leading-4 text-white">{badge > 99 ? "99+" : badge}</span>}
    </button>
  );
}

const REVEAL = 148;   // ความกว้างปุ่มที่โผล่ตอนปัด
/** การ์ดงาน 1 ใบ — แตะ = เปิดงาน · ปัดไปทางซ้าย = ปุ่ม "ขั้นถัดไป" + "สถานะ…" */
function SwipeCard({ task, open, onOpenChange, onTap, onNext, onMore }: {
  task: CreativeTask; open: boolean; onOpenChange: (o: boolean) => void; onTap: () => void; onNext: (to: string) => void; onMore: () => void;
}) {
  const t = useT();
  const st = statusMeta(task.status);
  const p = taskProgress(task);
  const next = primaryNext(task.status, transitionsFrom(task.status));
  const img = imageKeyOf(task);
  const drag = useRef<{ x: number; y: number; dx: number; axis: "x" | "y" | null } | null>(null);
  const [dx, setDx] = useState(0);
  const moved = useRef(false);
  const offset = drag.current?.axis === "x" ? dx : open ? -REVEAL : 0;

  const down = (e: RPointerEvent) => { drag.current = { x: e.clientX, y: e.clientY, dx: open ? -REVEAL : 0, axis: null }; moved.current = false; setDx(open ? -REVEAL : 0); };
  const moveP = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.axis) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; d.axis = Math.abs(mx) > Math.abs(my) * 1.2 ? "x" : "y"; if (d.axis === "x") (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }
    if (d.axis !== "x") return;
    moved.current = true;
    setDx(Math.max(-REVEAL - 30, Math.min(0, (open ? -REVEAL : 0) + mx)));
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d?.axis === "x") onOpenChange(dx < -REVEAL / 2);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* ปุ่มที่อยู่ใต้การ์ด */}
      <div className="absolute inset-y-0 right-0 flex" style={{ width: REVEAL }}>
        <button type="button" disabled={!next} onClick={() => next && onNext(next.to_key)}
          className="flex flex-1 flex-col items-center justify-center bg-violet-600 px-1 text-[11px] font-medium leading-tight text-white disabled:bg-slate-300">
          <span className="text-base">→</span>{next ? (next.label || statusMeta(next.to_key).label) : t("ไปต่อไม่ได้", "No next")}
        </button>
        <button type="button" onClick={onMore} className="flex flex-1 flex-col items-center justify-center bg-slate-600 text-[11px] font-medium text-white">
          <span className="text-base">⋯</span>{t("สถานะ", "Status")}
        </button>
      </div>
      {/* ตัวการ์ด */}
      <div role="button" tabIndex={0}
        onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}
        onClick={() => { if (moved.current) return; if (open) { onOpenChange(false); return; } onTap(); }}
        className="relative flex gap-2.5 border border-slate-200 bg-white p-2.5 [touch-action:pan-y]"
        style={{ transform: `translateX(${offset}px)`, transition: drag.current?.axis === "x" ? "none" : "transform .18s ease-out", borderRadius: 16 }}>
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
          {img ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={r2ImageUrl(img, 160) ?? ""} alt="" className="h-full w-full object-cover" draggable={false} />
            : <span className="flex h-full w-full items-center justify-center text-2xl text-slate-400"><TaskTypeIcon type={task.task_type} /></span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-slate-900">
            {task.status === "revision" && <span className="mr-1 rounded-md bg-red-600 px-1.5 py-0.5 align-[1px] text-[10px] font-semibold text-white">{t("ต้องแก้", "Fix")}</span>}
            {task.title}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            {task.brand_label && <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: (task.brand_color as string) || "#cbd5e1" }} />{task.brand_label as string}</span>}
            <span className={`rounded border px-1.5 py-px text-[10px] font-medium ${st.cls}`}>{st.label}</span>
            {task.due_date && <span>· {String(task.due_date).slice(5, 10).split("-").reverse().join("/")}</span>}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${p.pct >= 100 ? "bg-emerald-500" : "bg-violet-400"}`} style={{ width: `${p.pct}%` }} /></div>
            <span className="text-[10px] text-slate-400">{p.source === "readiness" ? `${p.done}/${p.total}` : `${p.pct}%`}</span>
            {(task.assignees?.length ?? 0) > 0 && <AssigneeStack list={task.assignees} size={18} max={3} />}
          </div>
        </div>
      </div>
    </div>
  );
}
