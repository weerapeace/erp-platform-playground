"use client";

// ============================================================
// 📌 แผงแผนโปรโมท (บนสุดของแท็บวางแผน /tasks/content-calendar?cal=plan) — เจ้าของเลือกแบบ A 2026-12-07
//   แถวบน  = เลือกเดือน · ตัวกรอง (แบรนด์ / สถานะ / เลยกำหนด / ถังขยะ) · ปุ่มสร้างแผน
//   ซ้าย   = ไทม์ไลน์รายแบรนด์ (แผน = แถบสีตามเป้าหมาย · แคมเปญใหญ่ = เส้นประ) + การ์ดแผน (ความคืบหน้าโพสต์/งาน)
//   ขวา    = รุ่นที่กำลังจะมา (จากแผน) · รุ่นที่ยังไม่มีแผน (ยอดขาย 30 วัน + สต็อก · กด "＋ แผน" ได้เลย)
//   ?plan=<id> ใน URL = เปิดลิ้นชักแผนนั้นตอนเข้า (ลิงก์จากโพสต์ / เครื่องมือ AI)
// ของกลาง: PeriodTimeline · Drawer (ผ่าน PlanItemDrawer) · useSWRLite · Loading/Error/EmptyState · Icon
// ข้อมูล: /api/content-plan-items* (lib/content-plan-items-server — ทางเดียวกับเครื่องมือ AI)
// ============================================================
import { useEffect, useMemo, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { PeriodTimeline, type TimelineRow } from "@/components/period-timeline";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { useAuth } from "@/components/auth";
import { useSWRLite } from "@/lib/swr-lite";
import { daysBetween, goalMeta, monthRange, pct, postGoal, statusMeta, PLAN_STATUS, type PlanStatus } from "@/lib/content-plan-items";
import type { BrandOption } from "../../data";
import { listPlanItems, listPlanModels, PLAN_ITEMS_SWR, type ModelSalesStock, type PlanItem } from "./api";
import { PlanItemDrawer, type PlanDrawerOpen } from "./plan-item-drawer";

const DAY = 86400_000;
const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const ymdMs = (ymd: string) => Date.parse(`${ymd}T00:00:00+07:00`);
const shiftMonth = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthTitle = (ym: string, en: boolean) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(en ? "en-GB" : "th-TH", { month: "long", year: "numeric", timeZone: "UTC" }); };
const thShort = (k: string | null) => { if (!k) return "?"; const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }); };

function Bar({ value, tone }: { value: number; tone: string }) {
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${value}%` }} /></div>;
}

export function PlanItemsPanel({ brands, canCreate }: { brands: BrandOption[]; canCreate: boolean }) {
  const t = useT();
  const en = useLang().lang === "en";
  const { can } = useAuth();
  const [ym, setYm] = useState(() => bkkToday().slice(0, 7));
  const { from, to } = useMemo(() => monthRange(ym), [ym]);
  const [brandF, setBrandF] = useState<string>("");
  const [statusF, setStatusF] = useState<PlanStatus | "">("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [trash, setTrash] = useState(false);
  const [modelSort, setModelSort] = useState<"best" | "slow">("best");
  const [drawer, setDrawer] = useState<PlanDrawerOpen>(null);

  // ลิงก์ ?plan=<id> → เปิดลิ้นชักแผนนั้น
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("plan");
    if (id && /^[0-9a-f-]{36}$/i.test(id)) setDrawer({ id });
  }, []);

  const swr = useSWRLite(`${PLAN_ITEMS_SWR}:list:${from}:${trash ? 1 : 0}`, () => listPlanItems({ from, to, campaigns: true, trash }));
  const all = useMemo(() => swr.data?.items ?? [], [swr.data]);
  const today = swr.data?.today ?? bkkToday();
  const plansAll = useMemo(() => all.filter((p) => p.kind === "plan" && (trash ? !p.is_active : p.is_active)), [all, trash]);
  const plans = useMemo(() => plansAll.filter((p) => (!brandF || p.brand_id === brandF) && (!statusF || p.status === statusF) && (!overdueOnly || p.overdue_days > 0)), [plansAll, brandF, statusF, overdueOnly]);
  const camps = useMemo(() => all.filter((p) => p.kind === "campaign" && p.is_active && (!brandF || p.brand_id === brandF)), [all, brandF]);
  const overdueN = plansAll.filter((p) => p.overdue_days > 0).length;
  const noPostN = plansAll.filter((p) => p.needs_posts).length;
  const brandIds = useMemo(() => [...new Set(plansAll.map((p) => p.brand_id).filter((x): x is string => !!x))], [plansAll]);

  const models = useSWRLite(trash ? null : `${PLAN_ITEMS_SWR}:models:${from}:${modelSort}:${brandF}`, () => listPlanModels({ from, to, sort: modelSort, withoutPlan: true, brandId: brandF || null, limit: 10 }));
  const upcoming = useMemo(() => plansAll.flatMap((p) => p.upcoming.map((u) => ({ ...u, plan: p }))).sort((a, b) => String(a.expected_date ?? "9").localeCompare(String(b.expected_date ?? "9"))), [plansAll]);

  // ไทม์ไลน์: 1 แถว/แบรนด์ · แคมเปญใหญ่ = เส้นประ
  const rows: TimelineRow[] = useMemo(() => {
    const by = new Map<string, TimelineRow>();
    const rowOf = (p: PlanItem) => {
      const k = p.brand_id ?? "_";
      if (!by.has(k)) by.set(k, { key: k, label: <span className="inline-flex items-center gap-1.5 truncate"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.brand_color || "#cbd5e1" }} />{p.brand_name ?? t("ไม่ระบุแบรนด์", "No brand")}</span>, bars: [] });
      return by.get(k)!;
    };
    for (const c of camps) rowOf(c).bars.push({ id: c.id, label: c.name, title: `${t("แคมเปญใหญ่", "Campaign")}: ${c.name}`, start: c.start_date ? ymdMs(c.start_date) : null, end: c.end_date ? ymdMs(c.end_date) + DAY : null, tone: "slate", dashed: true });
    for (const p of plans) rowOf(p).bars.push({
      id: p.id, label: p.name, title: `${p.name} · ${t(statusMeta(p.status).th, statusMeta(p.status).en)}`,
      start: p.start_date ? ymdMs(p.start_date) : null, end: p.end_date ? ymdMs(p.end_date) + DAY : null,
      tone: goalMeta(p.goal)?.tone ?? "sky", muted: p.status === "done" || p.status === "cancelled",
      flag: p.overdue_days > 0 ? { text: t("เลยกำหนด", "Overdue"), tone: "danger" } : p.needs_posts ? { text: t("ยังไม่มีโพสต์", "No posts"), tone: "warn" } : null,
    });
    return [...by.values()];
  }, [camps, plans, t]);

  const openNew = (preset?: Record<string, unknown>) => setDrawer({ new: true, preset: { start_date: from, end_date: to, ...(preset ?? {}) } });
  const planFromModel = (m: ModelSalesStock) => openNew({
    name: `${m.hint === "slow_high_stock" ? t("เคลียร์สต็อก", "Clear stock") : t("ดันยอด", "Push")} ${m.code}`,
    brand_id: m.brand_id ?? "", goal: m.hint === "slow_high_stock" ? "clear_stock" : "push_sales",
    parents: [{ id: m.parent_id, code: m.code, name: m.name ?? "" }],
  });
  const fchip = (on: boolean) => `h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const isCurrent = ym === today.slice(0, 7);

  return (
    <section className="border-b border-slate-200 bg-white px-4 py-5 sm:px-8">
      {/* หัว + เลือกเดือน */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold text-slate-900"><Icon value="i:target" className="mr-1" />{t("แผนโปรโมท", "Promotion plans")}</h2>
          <div className="inline-flex items-center rounded-lg border border-slate-200">
            <button type="button" onClick={() => setYm(shiftMonth(ym, -1))} className="h-9 w-9 text-slate-500 hover:bg-slate-50" aria-label={t("เดือนก่อน", "Previous month")}><Icon value="i:chevron-left" /></button>
            <span className="min-w-[8.5rem] px-2 text-center text-sm font-semibold text-slate-700">{monthTitle(ym, en)}</span>
            <button type="button" onClick={() => setYm(shiftMonth(ym, 1))} className="h-9 w-9 text-slate-500 hover:bg-slate-50" aria-label={t("เดือนถัดไป", "Next month")}><Icon value="i:chevron-right" /></button>
          </div>
          {!isCurrent && <button type="button" onClick={() => setYm(today.slice(0, 7))} className="text-xs font-medium text-violet-700 hover:underline">{t("เดือนนี้", "This month")}</button>}
        </div>
        {canCreate && !trash && <button type="button" onClick={() => openNew()} className="h-10 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700">＋ {t("สร้างแผน", "New plan")}</button>}
      </div>

      {/* ตัวกรอง (จอเล็กเลื่อนซ้าย-ขวา) */}
      <div className="-mx-1 mt-3 flex items-center gap-1.5 overflow-x-auto px-1 pb-1">
        <button type="button" onClick={() => setBrandF("")} className={fchip(!brandF)}>{t("ทุกแบรนด์", "All brands")}</button>
        {brandIds.map((id) => { const b = brands.find((x) => x.id === id); return <button key={id} type="button" onClick={() => setBrandF(brandF === id ? "" : id)} className={fchip(brandF === id)}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: b?.color || "#cbd5e1" }} />{b?.name ?? "?"}</button>; })}
        <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" />
        {PLAN_STATUS.map((s) => <button key={s.value} type="button" onClick={() => setStatusF(statusF === s.value ? "" : s.value)} className={fchip(statusF === s.value)}>{t(s.th, s.en)}</button>)}
        <button type="button" onClick={() => setOverdueOnly(!overdueOnly)} className={fchip(overdueOnly)}><Icon value="i:alert-triangle" className="mr-1" />{t("เลยกำหนด", "Overdue")}{overdueN ? ` ${overdueN}` : ""}</button>
        {can("tasks.delete" as never) && <button type="button" onClick={() => setTrash(!trash)} className={fchip(trash)}><Icon value="i:trash" className="mr-1" />{t("ถังขยะ", "Trash")}</button>}
      </div>

      {swr.loading && !swr.data ? <div className="py-8"><LoadingState /></div>
        : swr.error && !swr.data ? <ErrorState title={t("โหลดแผนไม่สำเร็จ", "Couldn't load plans")} onRetry={() => void swr.revalidate(true)} />
        : (
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-4">
              {!trash && (
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{t(`${plansAll.length} แผน`, `${plansAll.length} plans`)}</span>
                  {overdueN > 0 && <span className="rounded-full bg-rose-50 px-2.5 py-1 font-medium text-rose-700">{t(`เลยกำหนด ${overdueN}`, `${overdueN} overdue`)}</span>}
                  {noPostN > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-700">{t(`ยังไม่มีโพสต์ ${noPostN}`, `${noPostN} without posts`)}</span>}
                </div>
              )}
              {!trash && rows.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <PeriodTimeline startMs={ymdMs(from)} days={daysBetween(from, to) + 1} rows={rows} labelWidth={96} minDayPx={26}
                    onBarClick={(bar) => { const p = all.find((x) => x.id === bar.id); if (!p) return; if (p.kind === "campaign") window.open(`/tasks/campaigns/${p.id}`, "_blank"); else setDrawer({ id: p.id }); }} />
                </div>
              )}

              {/* แคมเปญใหญ่ + แผนย่อย (ความคืบหน้ารวม) */}
              {!trash && camps.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {camps.map((c) => (
                    <div key={c.id} className="w-60 shrink-0 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <a href={`/tasks/campaigns/${c.id}`} target="_blank" rel="noreferrer" className="min-w-0 truncate text-sm font-semibold text-slate-800 hover:underline">{c.name}</a>
                        <span className="shrink-0 text-[11px] text-slate-500">{t(`แผนย่อย ${c.child_count}`, `${c.child_count} sub-plans`)}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{thShort(c.start_date)} – {thShort(c.end_date)}</div>
                      <div className="mt-2 space-y-1">
                        <div className="flex justify-between text-[11px] text-slate-500"><span>{t("โพสต์", "Posts")}</span><span>{c.rollup.posts_ready + c.rollup.posts_published}/{c.rollup.posts}</span></div>
                        <Bar value={pct(c.rollup.posts_ready + c.rollup.posts_published, c.rollup.posts)} tone="bg-violet-500" />
                        <div className="flex justify-between text-[11px] text-slate-500"><span>{t("งาน", "Tasks")}</span><span>{c.rollup.tasks_done}/{c.rollup.tasks}</span></div>
                        <Bar value={pct(c.rollup.tasks_done, c.rollup.tasks)} tone="bg-emerald-500" />
                      </div>
                      {canCreate && <button type="button" onClick={() => openNew({ parent_id: c.id, brand_id: c.brand_id ?? "", start_date: c.start_date ?? from, end_date: c.end_date ?? to })} className="mt-2 text-xs font-medium text-violet-700 hover:underline">＋ {t("แผนย่อย", "Sub-plan")}</button>}
                    </div>
                  ))}
                </div>
              )}

              {plans.length === 0 ? (
                <EmptyState icon={<Icon value="i:target" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีแผนในเดือนนี้", "No plans this month")}
                  hint={trash ? undefined : t('กด "สร้างแผน" หรือสั่งผู้ช่วย AI เช่น "เดือนหน้าดันกระเป๋ารุ่น X ลง FB IG TikTok สัปดาห์ละ 2 โพสต์"', 'Click "New plan" or ask the AI assistant')}
                  action={canCreate && !trash ? { label: <>＋ {t("สร้างแผน", "New plan")}</>, onClick: () => openNew() } : undefined} />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {plans.map((p) => {
                    const g = goalMeta(p.goal); const s = statusMeta(p.status);
                    const goalN = postGoal(p.counts, p.post_target);
                    return (
                      <button key={p.id} type="button" onClick={() => setDrawer({ id: p.id })}
                        className={`rounded-xl border bg-white p-3 text-left transition hover:border-violet-300 hover:shadow-sm ${p.overdue_days > 0 ? "border-rose-200" : "border-slate-200"} ${p.status === "cancelled" ? "opacity-60" : ""}`}>
                        <div className="flex flex-wrap items-center gap-1">
                          {g && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{t(g.th, g.en)}</span>}
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] ${s.cls}`}>{t(s.th, s.en)}</span>
                          {p.overdue_days > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">{t(`เลย ${p.overdue_days} วัน`, `${p.overdue_days}d late`)}</span>}
                          {p.needs_posts && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{t("ยังไม่มีโพสต์", "No posts")}</span>}
                        </div>
                        <div className="mt-1.5 line-clamp-2 text-sm font-semibold text-slate-800">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: p.brand_color || "#cbd5e1" }} />{p.brand_name ?? t("ไม่ระบุแบรนด์", "No brand")}</span>
                          <span>{thShort(p.start_date)} – {thShort(p.end_date)}</span>
                          {p.parent_name && <span className="truncate">{t("ใต้", "in")} {p.parent_name}</span>}
                        </div>
                        {(p.products.length > 0 || p.upcoming.length > 0) && (
                          <div className="mt-1 truncate text-[11px] text-slate-600">
                            {p.products.slice(0, 3).map((x) => x.code).join(", ")}{p.products.length > 3 ? ` +${p.products.length - 3}` : ""}
                            {p.upcoming.length > 0 && <span className="text-emerald-700">{p.products.length ? " · " : ""}{t(`รุ่นใหม่ ${p.upcoming.length}`, `${p.upcoming.length} upcoming`)}</span>}
                          </div>
                        )}
                        {p.platforms.length > 0 && <div className="mt-0.5 truncate text-[11px] text-slate-400">{p.platforms.join(" · ")}</div>}
                        <div className="mt-2 space-y-1">
                          <div className="flex justify-between text-[11px] text-slate-500"><span>{t("โพสต์", "Posts")}</span><span>{p.counts.posts_ready + p.counts.posts_published}/{goalN}</span></div>
                          <Bar value={pct(p.counts.posts_ready + p.counts.posts_published, goalN)} tone="bg-violet-500" />
                          <div className="flex justify-between text-[11px] text-slate-500"><span>{t("งาน", "Tasks")}</span><span>{p.counts.tasks_done}/{p.counts.tasks}</span></div>
                          <Bar value={pct(p.counts.tasks_done, p.counts.tasks)} tone="bg-emerald-500" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* กล่องข้าง */}
            {!trash && (
              <aside className="space-y-4">
                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="mb-2 text-sm font-semibold text-slate-800"><Icon value="i:package" className="mr-1" />{t("รุ่นที่กำลังจะมา", "Upcoming models")}</div>
                  {upcoming.length === 0 ? <p className="text-xs text-slate-400">{t("ยังไม่มี — ใส่ในแผน (ช่อง \"รุ่นที่กำลังจะมา\")", "None — add them inside a plan")}</p> : (
                    <ul className="space-y-1.5">
                      {upcoming.slice(0, 8).map((u, i) => (
                        <li key={`${u.plan.id}-${i}`}>
                          <button type="button" onClick={() => setDrawer({ id: u.plan.id })} className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-slate-50">
                            <span className="w-14 shrink-0 text-xs font-medium text-emerald-700">{u.expected_date ? thShort(u.expected_date) : "—"}</span>
                            <span className="min-w-0 flex-1"><span className="block truncate text-slate-700">{u.name}</span><span className="block truncate text-[11px] text-slate-400">{u.design_sheet_code ? `${u.design_sheet_code} · ` : ""}{u.plan.name}</span></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-800"><Icon value="i:trending-up" className="mr-1" />{t("รุ่นที่ยังไม่มีแผน", "Models without a plan")}</span>
                    <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px]">
                      <button type="button" onClick={() => setModelSort("best")} className={`rounded-md px-2 py-0.5 ${modelSort === "best" ? "bg-violet-600 text-white" : "text-slate-500"}`}>{t("ขายดี", "Best")}</button>
                      <button type="button" onClick={() => setModelSort("slow")} className={`rounded-md px-2 py-0.5 ${modelSort === "slow" ? "bg-violet-600 text-white" : "text-slate-500"}`}>{t("ของค้าง", "Slow")}</button>
                    </div>
                  </div>
                  {models.loading && !models.data ? <p className="text-xs text-slate-400">{t("กำลังโหลดยอดขาย/สต็อก…", "Loading sales/stock…")}</p>
                    : models.error && !models.data ? <p className="text-xs text-rose-600">{t("โหลดไม่สำเร็จ", "Couldn't load")} <button type="button" onClick={() => void models.revalidate(true)} className="underline">{t("ลองใหม่", "Retry")}</button></p>
                    : (models.data?.rows ?? []).length === 0 ? <p className="text-xs text-slate-400">{t("ทุกรุ่นที่ขายอยู่มีแผนแล้ว", "Every selling model has a plan")}</p>
                    : (
                      <ul className="divide-y divide-slate-100">
                        {(models.data?.rows ?? []).map((m) => (
                          <li key={m.parent_id} className="flex items-center gap-2 py-1.5">
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm text-slate-700"><span className="font-mono text-xs text-slate-500">{m.code}</span> {m.name}</div>
                              <div className="text-[11px] text-slate-500">
                                {t(`ขาย ${m.sold_30d} ชิ้น/30 วัน`, `${m.sold_30d} sold/30d`)} · {t("สต็อก", "stock")} {m.stock_shop ?? "—"}
                                {m.days_cover != null && <span className={m.days_cover <= 14 ? " font-medium text-rose-600" : ""}> · {t(`พอ ${m.days_cover} วัน`, `${m.days_cover}d left`)}</span>}
                              </div>
                            </div>
                            {canCreate && <button type="button" onClick={() => planFromModel(m)} className="h-7 shrink-0 rounded-lg border border-violet-200 bg-violet-50 px-2 text-[11px] font-medium text-violet-700 hover:bg-violet-100">＋ {t("แผน", "Plan")}</button>}
                          </li>
                        ))}
                      </ul>
                    )}
                  <p className="mt-2 text-[10px] text-slate-400">{t("ยอดขาย 30 วันจากร้านออนไลน์ · ไม่มีต้นทุน", "30-day shop sales · no cost data")}</p>
                </div>
              </aside>
            )}
          </div>
        )}

      <PlanItemDrawer open={drawer} onClose={() => setDrawer(null)} brands={brands} />
    </section>
  );
}

