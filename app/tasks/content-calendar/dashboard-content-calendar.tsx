"use client";

// ============================================================
// 📅 ปฏิทินคอนเทนต์บนแดชบอร์ดงาน (แท็บ "ปฏิทินคอนเทนต์" ใน wip-calendar) — สเปก 2026-12-06
//   3 ชั้น: คอนเทนต์ (วันลงโพสต์) · งาน (วันส่ง) · วางแผน (รอบงานประจำเดือน)
//   ชั้นวางแผน "ซ่อนทุกครั้งที่เปิด" (เจ้าของเลือก — ไม่จำค่า) · ปุ่ม "หน้าวางแผน →" ไปหน้าเต็ม
//   PC = ตารางเดือน · มือถือ = รายการวัน · ใต้ปฏิทิน = รายการคอนเทนต์ของเดือน (กดเปิดในปฏิทินเต็ม)
// ไม่รับ props (โหลดแบบ dynamic จาก wip-calendar) · ข้อมูลผ่าน app/tasks/data (cache ร่วมกับหน้าปฏิทินเต็ม)
// ============================================================

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { usePushToast } from "@/components/toast";
import { BrandSelect } from "@/components/brand-select";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useSWRLite, invalidateSWR } from "@/lib/swr-lite";
import { CONTENT_STATUS_META, contentStatusLabel, type ContentStatus } from "@/lib/creative-tasks";
import { OCC_STATUS_META, type PlanOccurrence } from "@/lib/content-plan-recurring-rules";
import { listContent, listTasks, listBrands, listCampaigns, listPlanRecurring, PLAN_RECURRING_SWR, type ContentItem, type CreativeTask } from "../data";
import { isTerminal, useCreativeStatuses } from "../use-statuses";
import { platformLabel } from "../use-options";

const ContentCreateModal = dynamic(() => import("../content/content-create-modal").then((m) => m.ContentCreateModal), { ssr: false });

const pad = (n: number) => String(n).padStart(2, "0");
const localKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** วันที่ตามเวลาไทยของ timestamp (scheduled_at เก็บเป็น timestamptz) */
const bkkKey = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
const WEEK_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const WEEK_EN = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

type Ev =
  | { kind: "content"; id: string; date: string; label: string; dot: string; href: string }
  | { kind: "task"; id: string; date: string; label: string; dot: string; href: string }
  | { kind: "plan"; id: string; date: string; label: string; dot: string; href: string; sub: "campaign" | "due" };

export function DashboardContentCalendar() {
  const t = useT();
  const { can } = useAuth();
  const pushToast = usePushToast();
  useCreativeStatuses();
  const [cursor, setCursor] = useState(() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); });
  const [showContent, setShowContent] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showPlan, setShowPlan] = useState(false);   // ซ่อนทุกครั้งที่เปิด (ไม่จำค่า — เจ้าของเลือก)
  const [platform, setPlatform] = useState("all");
  const [brand, setBrand] = useState("");
  const [cstatus, setCstatus] = useState<"all" | ContentStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);

  const from = localKey(cursor);
  const to = localKey(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0));
  const today = localKey(new Date());

  const contentSWR = useSWRLite("creative:content", () => listContent());
  const tasksSWR = useSWRLite("creative:tasks:all", () => listTasks({ sort_by: "updated_at", sort_dir: "desc" }), { timeoutMs: 15000 });
  const planSWR = useSWRLite(`${PLAN_RECURRING_SWR}:dash:${from}`, () => listPlanRecurring({ from, to }));
  const brandsSWR = useSWRLite("creative:brands", () => listBrands());
  const campaignsSWR = useSWRLite(createOpen ? "creative:campaigns" : null, () => listCampaigns());

  const content = useMemo(() => (contentSWR.data ?? []).filter((c: ContentItem) => {
    if (c.is_template || !c.scheduled_at) return false;
    const d = bkkKey(c.scheduled_at);
    if (d < from || d > to) return false;
    if (platform !== "all" && !(c.platforms ?? []).includes(platform)) return false;
    if (brand && c.brand_id !== brand) return false;
    if (cstatus !== "all" && c.status !== cstatus) return false;
    return true;
  }).sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at))), [contentSWR.data, from, to, platform, brand, cstatus]);

  const tasks = useMemo(() => (tasksSWR.data ?? []).filter((x: CreativeTask) =>
    !!x.due_date && x.due_date >= from && x.due_date <= to && x.status !== "cancelled" && (!brand || x.brand_id === brand),
  ), [tasksSWR.data, from, to, brand]);

  const plan = useMemo(() => (planSWR.data?.occurrences ?? []).filter((o: PlanOccurrence) => o.status !== "skipped" && (!brand || !o.brand_id || o.brand_id === brand)), [planSWR.data, brand]);

  const platforms = useMemo(() => {
    const s = new Set<string>();
    for (const c of contentSWR.data ?? []) for (const p of c.platforms ?? []) s.add(p);
    return [...s].sort();
  }, [contentSWR.data]);

  const byDay = useMemo(() => {
    const m = new Map<string, Ev[]>();
    const add = (e: Ev) => { if (e.date < from || e.date > to) return; (m.get(e.date) ?? m.set(e.date, []).get(e.date)!).push(e); };
    if (showContent) for (const c of content) add({ kind: "content", id: c.id, date: bkkKey(c.scheduled_at!), label: c.title || c.content_no || "—", dot: (CONTENT_STATUS_META[c.status] ?? CONTENT_STATUS_META.draft).dot, href: `/tasks/content-calendar?content=${c.id}` });
    if (showTasks) for (const x of tasks) add({ kind: "task", id: x.id, date: x.due_date!, label: x.title, dot: isTerminal(x.status) ? "bg-emerald-500" : x.due_date! < today ? "bg-rose-500" : "bg-slate-500", href: `/tasks?task=${x.id}` });
    if (showPlan) for (const o of plan) {
      const dot = OCC_STATUS_META[o.status].dot;
      add({ kind: "plan", sub: "campaign", id: `${o.key}:c`, date: o.campaign_date, label: o.name, dot, href: "/tasks/content-calendar?cal=plan" });
      add({ kind: "plan", sub: "due", id: `${o.key}:d`, date: o.due_date, label: `${t("ส่ง", "Due")}: ${o.name}`, dot, href: "/tasks/content-calendar?cal=plan" });
    }
    return m;
  }, [content, tasks, plan, showContent, showTasks, showPlan, from, to, today, t]);

  const cells = useMemo(() => {
    const first = new Date(cursor); const start = new Date(first); start.setDate(1 - first.getDay());
    const out: { key: string; inMonth: boolean; day: number }[] = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); out.push({ key: localKey(d), inMonth: d.getMonth() === cursor.getMonth(), day: d.getDate() }); }
    return out[35].inMonth ? out : out.slice(0, 35);
  }, [cursor]);

  const loading = contentSWR.loading && !contentSWR.data;
  const error = contentSWR.error && !contentSWR.data;
  const monthName = cursor.toLocaleDateString(t("th-TH", "en-US"), { month: "long", year: "numeric" });
  const week = t("th", "en") === "th" ? WEEK_TH : WEEK_EN;
  const chip = (e: Ev) => (
    <a key={e.id} href={e.href} title={e.label}
      className={`flex items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] leading-tight hover:bg-slate-100 ${e.kind === "plan" ? "border border-dashed border-amber-300 bg-amber-50/60 text-amber-900" : e.kind === "task" ? "text-slate-600" : "text-slate-800"}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.dot}`} />
      {e.kind === "task" && <Icon name="done" className="shrink-0 text-slate-400" size={10} />}
      {e.kind === "plan" && <Icon name="repeat" className="shrink-0" size={10} />}
      <span className="truncate">{e.label}</span>
    </a>
  );
  const btn = (on: boolean) => `h-8 rounded-full border px-3 text-xs ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-500"}`;
  const daysWithItems = cells.filter((c) => c.inMonth && (byDay.get(c.key)?.length ?? 0) > 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      {/* หัว: เดือน · ชั้น · ตัวกรอง · ปุ่ม */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <div className="flex items-center gap-1">
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50" aria-label={t("เดือนก่อน", "Previous month")}>‹</button>
          <span className="min-w-[8.5rem] text-center text-sm font-semibold text-slate-800">{monthName}</span>
          <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="h-8 w-8 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50" aria-label={t("เดือนหน้า", "Next month")}>›</button>
          <button onClick={() => { const n = new Date(); setCursor(new Date(n.getFullYear(), n.getMonth(), 1)); }} className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">{t("วันนี้", "Today")}</button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => setShowContent((v) => !v)} className={btn(showContent)}>{t("คอนเทนต์", "Content")} ({content.length})</button>
          <button onClick={() => setShowTasks((v) => !v)} className={btn(showTasks)}>{t("งาน", "Tasks")} ({tasks.length})</button>
          <button onClick={() => setShowPlan((v) => !v)} className={btn(showPlan)}>
            <Icon name="repeat" className="mr-0.5" />{showPlan ? t(`วางแผน (${plan.length})`, `Plan (${plan.length})`) : t(`วางแผน (${plan.length} ซ่อน)`, `Plan (${plan.length} hidden)`)}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs" aria-label={t("แพลตฟอร์ม", "Platform")}>
            <option value="all">{t("ทุกแพลตฟอร์ม", "All platforms")}</option>
            {platforms.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}
          </select>
          <BrandSelect plain brands={brandsSWR.data ?? []} value={brand} onChange={setBrand} emptyLabel={t("ทุกแบรนด์", "All brands")} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs" />
          <select value={cstatus} onChange={(e) => setCstatus(e.target.value as "all" | ContentStatus)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs" aria-label={t("สถานะ", "Status")}>
            <option value="all">{t("ทุกสถานะ", "All statuses")}</option>
            {(Object.keys(CONTENT_STATUS_META) as ContentStatus[]).map((k) => <option key={k} value={k}>{contentStatusLabel(k)}</option>)}
          </select>
        </div>
        <div className="ml-auto flex items-center gap-1">
          {can("tasks.create" as never) && <button onClick={() => setCreateOpen(true)} className="h-8 rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700">＋ {t("เพิ่มคอนเทนต์", "Add content")}</button>}
          <a href="/tasks/content-calendar?cal=plan" className="h-8 rounded-lg border border-slate-200 px-3 text-xs leading-8 text-slate-700 hover:bg-slate-50">{t("หน้าวางแผน →", "Planning page →")}</a>
        </div>
      </div>

      {loading ? <div className="p-4"><LoadingState rows={4} /></div> : error ? (
        <div className="p-4"><ErrorState title={t("โหลดปฏิทินคอนเทนต์ไม่สำเร็จ", "Couldn't load the content calendar")} onRetry={() => { invalidateSWR("creative:content"); void contentSWR.revalidate(true); }} /></div>
      ) : (
        <>
          {/* PC: ตารางเดือน */}
          <div className="hidden p-3 sm:block">
            <div className="grid grid-cols-7 text-center text-[11px] text-slate-400">{week.map((w) => <div key={w} className="pb-1">{w}</div>)}</div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-100 bg-slate-100">
              {cells.map((c) => {
                const evs = byDay.get(c.key) ?? [];
                const open = openDay === c.key;
                const shown = open ? evs : evs.slice(0, 3);
                return (
                  <div key={c.key} className={`min-h-[5.5rem] bg-white p-1 ${c.inMonth ? "" : "opacity-40"}`}>
                    <div className={`mb-0.5 text-right text-[11px] ${c.key === today ? "font-bold text-violet-600" : "text-slate-400"}`}>{c.day}</div>
                    <div className="space-y-0.5">{shown.map(chip)}</div>
                    {evs.length > 3 && (
                      <button onClick={() => setOpenDay(open ? null : c.key)} className="mt-0.5 text-[10px] text-violet-600 hover:underline">{open ? t("ย่อ", "Less") : `+${evs.length - 3}`}</button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          {/* มือถือ: รายการวัน */}
          <div className="divide-y divide-slate-100 sm:hidden">
            {daysWithItems.length === 0 ? <p className="p-4 text-center text-sm text-slate-400">{t("เดือนนี้ยังไม่มีรายการ", "Nothing this month")}</p> :
              daysWithItems.map((c) => (
                <div key={c.key} className="flex gap-3 px-3 py-2">
                  <div className={`w-10 shrink-0 text-center ${c.key === today ? "text-violet-600" : "text-slate-500"}`}>
                    <div className="text-lg font-semibold leading-none">{c.day}</div>
                    <div className="text-[10px]">{week[new Date(c.key + "T00:00:00").getDay()]}</div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">{(byDay.get(c.key) ?? []).map(chip)}</div>
                </div>
              ))}
          </div>

          {/* รายการคอนเทนต์ของเดือน */}
          <div className="border-t border-slate-100 p-3">
            <p className="mb-1 text-xs font-medium text-slate-500">{t(`คอนเทนต์เดือนนี้ ${content.length} ชิ้น`, `${content.length} posts this month`)}</p>
            {content.length === 0 ? <p className="py-2 text-sm text-slate-400">{t("ยังไม่มีคอนเทนต์ที่ตั้งวันลงในเดือนนี้", "No scheduled content this month")}</p> : (
              <ul className="divide-y divide-slate-50">
                {content.slice(0, 30).map((c) => {
                  const m = CONTENT_STATUS_META[c.status] ?? CONTENT_STATUS_META.draft;
                  const owner = c.assignees?.map((a) => a.name).join(", ") || c.assignee_label || "";
                  return (
                    <li key={c.id}>
                      <a href={`/tasks/content-calendar?content=${c.id}`} className="flex flex-wrap items-center gap-2 py-1.5 text-sm hover:bg-slate-50">
                        <span className="w-14 shrink-0 text-xs text-slate-400">{new Date(bkkKey(c.scheduled_at!) + "T00:00:00").toLocaleDateString(t("th-TH", "en-US"), { day: "numeric", month: "short" })}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-800">{c.title || c.content_no}</span>
                        <span className="text-xs text-slate-400">{(c.platforms ?? []).map(platformLabel).join(" · ")}</span>
                        {owner && <span className="hidden text-xs text-slate-400 sm:inline">{owner}</span>}
                        <span className={`rounded-full border px-2 py-0.5 text-[11px] ${m.cls}`}>{contentStatusLabel(c.status)}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
            {content.length > 30 && <a href="/tasks/content-calendar" className="mt-1 inline-block text-xs text-violet-600 hover:underline">{t(`ดูทั้งหมด ${content.length} ชิ้น →`, `See all ${content.length} →`)}</a>}
          </div>
        </>
      )}

      {createOpen && (
        <ContentCreateModal open={createOpen} onClose={() => setCreateOpen(false)}
          onCreated={() => { setCreateOpen(false); invalidateSWR("creative:content"); void contentSWR.revalidate(true); }}
          brands={brandsSWR.data ?? []} campaigns={campaignsSWR.data ?? []} defaultBrandId={brand || null} pushToast={pushToast} />
      )}
    </div>
  );
}

