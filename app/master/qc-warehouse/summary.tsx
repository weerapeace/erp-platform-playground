"use client";

/**
 * แท็บ "สรุปรายเดือน" หน้าโกดัง QC (เจ้าของเลือก 2026-12-19: หัวข้อ 1–10 ครบ)
 *   1 ตัวเลขรวม + เทียบเดือนก่อน · 2 รายช่าง · 3 ใบรายช่าง (พิมพ์) · 4 สาเหตุ · 5 สินค้าที่เสียบ่อย
 *   6 ซ่อม · 7 ความเร็ว QC · 8 ส่งออก/ทันนัด · 9 กราฟรายวัน · 10 แนวโน้ม 6 เดือนรายช่าง
 *   ข้อมูล = GET /api/qc-warehouse/summary (ตัวคำนวณ lib/qc-monthly-summary) · พิมพ์ = /print/qc-monthly
 *   ใช้ของกลาง: MiniTable · StackedBarChart · LineCompareChart · SearchableSelect · state-views · Icon · useUserPref
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MonthNav } from "@/components/month-nav";
import { MiniTable } from "@/components/mini-table";
import { LineCompareChart, StackedBarChart } from "@/components/charts";
import { SearchableSelect } from "@/components/searchable-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { shiftMonth, type QcMonthSummary } from "@/lib/qc-monthly-summary";

const TREND_COLORS = ["#0ea5e9", "#f97316", "#8b5cf6", "#10b981", "#ef4444", "#eab308", "#64748b", "#ec4899"];
const fmt = (v: number) => v.toLocaleString("th-TH");
const thisMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

function shortMonth(month: string, lang: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "short", timeZone: "UTC" });
}
export function monthLabel(month: string, lang: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
}

function Kpi({ label, value, sub, tone = "slate" }: { label: string; value: string; sub?: string; tone?: "slate" | "green" | "red" | "amber" }) {
  const c = { slate: "border-slate-200 bg-white", green: "border-emerald-200 bg-emerald-50/60", red: "border-rose-200 bg-rose-50/60", amber: "border-amber-200 bg-amber-50/60" }[tone];
  return (
    <div className={`rounded-xl border p-3 ${c}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-2xl font-semibold text-slate-800 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
function Card({ title, icon, hint, children, className = "" }: { title: string; icon: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-3 sm:p-4 ${className}`}>
      <h3 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-slate-700"><span><Icon value={`i:${icon}`} className="mr-1.5" />{title}</span>{hint && <span className="text-xs font-normal text-slate-400">{hint}</span>}</h3>
      {children}
    </section>
  );
}
const PctBar = ({ v }: { v: number }) => <div className="h-1.5 w-full rounded bg-slate-100"><div className="h-1.5 rounded bg-rose-400" style={{ width: `${Math.min(100, v * 5)}%` }} /></div>;

export default function QcMonthlySummary() {
  const t = useT();
  const { lang } = useLang();
  const [month, setMonth] = useState(thisMonth);
  const [worker, setWorker] = useState("");
  const [data, setData] = useState<{ summary: QcMonthSummary; workers: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // จำเดือนที่เปิดแล้ว (สลับกลับไปเดือนเดิม = ขึ้นทันที แล้วค่อยเช็กของใหม่เงียบ ๆ) · กันผลเก่ามาทับเมื่อกดเปลี่ยนเดือนรัว ๆ
  const cache = useRef(new Map<string, { summary: QcMonthSummary; workers: string[] }>());
  const seq = useRef(0);
  const load = useCallback(async (force = false) => {
    const key = `${month}|${worker}`;
    const hit = cache.current.get(key);
    if (hit) setData(hit);
    if (hit && !force) { setErr(null); setLoading(false); }
    const my = ++seq.current;
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch(`/api/qc-warehouse/summary?month=${month}${worker ? `&worker=${encodeURIComponent(worker)}` : ""}`);
      const j = await r.json();
      if (!r.ok || !j.summary) throw new Error(j.error || t("โหลดสรุปไม่สำเร็จ", "Could not load summary"));
      const v = { summary: j.summary as QcMonthSummary, workers: (j.workers ?? []) as string[] };
      cache.current.set(key, v);
      if (my === seq.current) setData(v);
    } catch (e) { if (my === seq.current && !hit) setErr(e instanceof Error ? e.message : String(e)); }
    finally { if (my === seq.current) setLoading(false); }
  }, [month, worker, t]);
  useEffect(() => { void load(); }, [load]);

  const s = data?.summary;
  const daily = useMemo(() => s ? {
    categories: s.daily.map((d) => ({ key: d.day, label: String(Number(d.day.slice(8))) })),
    series: [
      { key: "good", label: t("ผ่าน", "Passed"), color: "#10b981", values: s.daily.map((d) => d.good) },
      { key: "bad", label: t("เสีย", "Defect"), color: "#f43f5e", values: s.daily.map((d) => d.bad) },
    ],
  } : null, [s, t]);
  const trend = useMemo(() => s ? s.trend.workers.filter((w) => w.pcts.some((p) => p !== null)).slice(0, 8).map((w, i) => ({
    label: w.name, color: TREND_COLORS[i % TREND_COLORS.length],
    points: s.trend.months.map((m, k) => ({ x: shortMonth(m, lang), y: w.pcts[k] ?? 0, hint: w.pcts[k] === null ? t("ไม่มีงาน", "no work") : `${w.pcts[k]}%` })),
  })) : [], [s, t, lang]);

  const printUrl = (perWorker: boolean) => `/print/qc-monthly?month=${month}${worker ? `&worker=${encodeURIComponent(worker)}` : ""}${perWorker ? "&mode=workers" : ""}`;
  const isNow = month >= thisMonth();

  return (
    <div className="space-y-3">
      {/* แถบเลือกเดือน / ช่าง / พิมพ์ */}
      <div className="flex flex-wrap items-center gap-2">
        {/* ตัวเลือกเดือนกลาง (เดิมทำปุ่มเอง ไอคอนเบี้ยว · เจ้าของบอก 2026-12-20) · ไม่ให้เลือกเดือนอนาคต */}
        <MonthNav value={month} onChange={(m) => setMonth(m > thisMonth() ? thisMonth() : m)} />
        {loading && s && <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Icon value="i:loader-2" className="animate-spin" />{t("กำลังอัปเดต…", "Updating…")}</span>}
        <div className="w-48">
          <SearchableSelect value={worker} onChange={setWorker} placeholder={t("ทุกช่าง", "All workers")}
            options={[{ value: "", label: t("ทุกช่าง", "All workers") }, ...(data?.workers ?? []).map((w) => ({ value: w, label: w }))]} />
        </div>
        <div className="flex-1" />
        <a href={printUrl(true)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:id-badge-2" />{t("พิมพ์ใบรายช่าง", "Print per-worker sheets")}</a>
        <a href={printUrl(false)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:printer" />{t("พิมพ์สรุป", "Print summary")}</a>
      </div>

      {loading && !s ? <LoadingState label={t("กำลังสรุปข้อมูลเดือนนี้…", "Summarising this month…")} />
        : err ? <ErrorState title={t("โหลดสรุปไม่สำเร็จ", "Could not load summary")} hint={err} onRetry={() => void load()} />
        : !s ? null
        : s.empty ? <EmptyState icon={<Icon value="i:calendar-stats" className="text-slate-300" />} title={t("เดือนนี้ยังไม่มีงาน QC", "No QC work this month")} hint={t("ลองเลือกเดือนก่อนหน้า — ตัวเลขมาจากประวัติรับเข้า/ส่งออก/ของเสียจริง", "Try an earlier month — figures come from real receive/ship/defect history")} />
        : (
        <div className={`space-y-3 ${loading ? "opacity-60" : ""}`}>
          {/* 1 · ตัวเลขรวม */}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Kpi label={t("ตรวจทั้งหมด", "Inspected")} value={fmt(s.totals.inspected)} sub={s.totals.prevInspected ? `${t("เดือนก่อน", "Last month")} ${fmt(s.totals.prevInspected)}` : t("ชิ้น", "pcs")} />
            <Kpi tone="green" label={t("ผ่าน", "Passed")} value={fmt(s.totals.good)} sub={s.totals.inspected ? `${(100 - s.totals.pct).toFixed(1)}%` : undefined} />
            <Kpi tone="red" label={t("เสีย", "Defects")} value={fmt(s.totals.bad)}
              sub={`${s.totals.pct}%${s.totals.changePct === null ? "" : ` · ${s.totals.changePct > 0 ? t("เพิ่มขึ้น", "up") : s.totals.changePct < 0 ? t("ลดลง", "down") : t("เท่าเดิม", "same")} ${Math.abs(s.totals.changePct)}%`}`} />
            <Kpi tone="amber" label={t("ซ่อมได้", "Repaired")} value={fmt(s.repair.fixed)} sub={`${t("ส่งซ่อม", "Sent")} ${fmt(s.repair.sent)} · ${t("ทิ้ง", "Scrapped")} ${fmt(s.repair.scrapped)}`} />
          </div>

          {/* 9 · รายวัน */}
          {daily && <Card title={t("รายวันทั้งเดือน", "Daily this month")} icon="chart-bar" hint={t("ผ่าน / เสีย ต่อวัน — ดูวันที่เสียผิดปกติ", "Passed / defect per day — spot unusual days")}>
            <StackedBarChart categories={daily.categories} series={daily.series} height={180} format={fmt} emptyText={t("ยังไม่มีข้อมูล", "No data yet")} ariaLabel={t("กราฟ QC รายวัน", "Daily QC chart")} />
          </Card>}

          <div className="grid gap-3 lg:grid-cols-2">
            {/* 2 · รายช่าง */}
            <Card title={t("รายช่าง", "By worker")} icon="users" hint={t("เรียงคนเสียมากสุดก่อน", "Highest defect rate first")}>
              <MiniTable rows={s.workers} rowKey={(r) => r.name} hideToolbar dense
                emptyText={t("ยังไม่มีงานตรวจ", "No inspections")}
                columns={[
                  { key: "name", header: t("ช่าง", "Worker"), cell: (r) => <button type="button" className="text-left text-indigo-700 hover:underline" onClick={() => setWorker(r.name)}>{r.name}</button>, sortValue: (r) => r.name },
                  { key: "i", header: t("ส่งตรวจ", "Inspected"), align: "right", cell: (r) => fmt(r.inspected), sortValue: (r) => r.inspected },
                  { key: "g", header: t("ผ่าน", "Passed"), align: "right", cell: (r) => fmt(r.good), sortValue: (r) => r.good },
                  { key: "b", header: t("เสีย", "Defect"), align: "right", cell: (r) => fmt(r.bad), sortValue: (r) => r.bad },
                  { key: "p", header: "%", align: "right", width: "7rem", cell: (r) => <div className="space-y-0.5"><div className="tabular-nums">{r.pct}%</div><PctBar v={r.pct} /></div>, sortValue: (r) => r.pct },
                ]} />
            </Card>

            {/* 4 · สาเหตุ */}
            <Card title={t("สาเหตุของเสียยอดนิยม", "Top defect reasons")} icon="alert-triangle">
              <MiniTable rows={s.reasons} rowKey={(r) => r.reason} hideToolbar dense emptyText={t("ไม่มีของเสียเดือนนี้", "No defects this month")}
                columns={[
                  { key: "r", header: t("สาเหตุ", "Reason"), cell: (r) => r.reason, sortValue: (r) => r.reason },
                  { key: "q", header: t("ชิ้น", "Pcs"), align: "right", cell: (r) => fmt(r.qty), sortValue: (r) => r.qty },
                  { key: "w", header: t("เจอบ่อย", "Most often"), cell: (r) => <span className="text-slate-500">{r.topWorker ?? "—"}</span>, sortValue: (r) => r.topWorker ?? "" },
                ]} />
            </Card>

            {/* 5 · สินค้า */}
            <Card title={t("สินค้าที่เสียบ่อย", "Products with most defects")} icon="package" hint={t("SKU ที่ % เสียสูง — ดูว่าแบบ/วัตถุดิบมีปัญหาไหม", "High defect % — check design or material")}>
              <MiniTable rows={s.skus} rowKey={(r) => r.sku} hideToolbar dense emptyText={t("ไม่มีสินค้าที่เสีย", "No defective products")}
                columns={[
                  { key: "s", header: "SKU", cell: (r) => <div><div className="font-mono text-xs">{r.sku}</div><div className="truncate text-xs text-slate-500">{r.name}</div></div>, sortValue: (r) => r.sku },
                  { key: "i", header: t("ตรวจ", "Inspected"), align: "right", cell: (r) => fmt(r.inspected), sortValue: (r) => r.inspected },
                  { key: "b", header: t("เสีย", "Defect"), align: "right", cell: (r) => fmt(r.bad), sortValue: (r) => r.bad },
                  { key: "p", header: "%", align: "right", cell: (r) => `${r.pct}%`, sortValue: (r) => r.pct },
                ]} />
            </Card>

            {/* 6 · ซ่อม */}
            <Card title={t("งานซ่อม", "Repairs")} icon="tool">
              <div className="mb-2 grid grid-cols-4 gap-2 text-center text-xs">
                {[[t("ส่งซ่อม", "Sent"), s.repair.sent], [t("ซ่อมได้", "Fixed"), s.repair.fixed], [t("ทิ้ง", "Scrapped"), s.repair.scrapped], [t("ยกเลิก", "Cancelled"), s.repair.cancelled]].map(([l, v]) => (
                  <div key={String(l)} className="rounded-lg bg-slate-50 py-2"><div className="text-lg font-semibold text-slate-700 tabular-nums">{fmt(Number(v))}</div><div className="text-slate-500">{l}</div></div>
                ))}
              </div>
              {s.repair.byRepairer.length > 0 && <div className="text-xs text-slate-500">{t("ใครซ่อม", "Repaired by")}: {s.repair.byRepairer.map((r) => `${r.name} (${fmt(r.sent)})`).join(" · ")}</div>}
              {worker && <div className="text-xs text-slate-400">{t("ตัวเลขซ่อมเป็นของทั้งแผนก (ไม่แยกช่าง)", "Repair figures are for the whole team")}</div>}
            </Card>

            {/* 7 · ความเร็ว */}
            <Card title={t("ความเร็ว QC", "QC speed")} icon="clock">
              <div className="mb-2 grid grid-cols-2 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-50 py-2"><div className="text-lg font-semibold text-slate-700">{s.speed.avgWaitDays === null ? "—" : `${s.speed.avgWaitDays} ${t("วัน", "days")}`}</div><div className="text-slate-500">{t("ของอยู่ใน QC เฉลี่ย (รับเข้า→ส่งออก)", "Avg time in QC (receive→ship)")}</div></div>
                <div className={`rounded-lg py-2 ${s.speed.staleNow ? "bg-amber-50" : "bg-slate-50"}`}><div className="text-lg font-semibold text-slate-700">{fmt(s.speed.staleNow)}</div><div className="text-slate-500">{t("ค้างเกิน 7 วัน (ตอนนี้)", "Over 7 days (now)")}</div></div>
              </div>
              <MiniTable rows={s.speed.inspectors} rowKey={(r) => r.name} hideToolbar dense emptyText={t("ยังไม่มีคนตรวจ", "No inspectors")}
                columns={[
                  { key: "n", header: t("คนตรวจ", "Inspector"), cell: (r) => r.name, sortValue: (r) => r.name },
                  { key: "p", header: t("ชิ้น", "Pcs"), align: "right", cell: (r) => fmt(r.pieces), sortValue: (r) => r.pieces },
                  { key: "d", header: t("วันทำงาน", "Days"), align: "right", cell: (r) => fmt(r.days), sortValue: (r) => r.days },
                  { key: "pd", header: t("ต่อวัน", "Per day"), align: "right", cell: (r) => fmt(r.perDay), sortValue: (r) => r.perDay },
                ]} />
            </Card>

            {/* 8 · ส่งออก */}
            <Card title={t("ส่งออกจาก QC", "Shipped from QC")} icon="truck-delivery">
              <div className="mb-2 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-50 py-2"><div className="text-lg font-semibold text-slate-700">{fmt(s.ship.toSalesWh)}</div><div className="text-slate-500">{t("เข้าคลังขาย", "To sales WH")}</div></div>
                <div className="rounded-lg bg-slate-50 py-2"><div className="text-lg font-semibold text-slate-700">{fmt(s.ship.toSell)}</div><div className="text-slate-500">{t("ส่งลูกค้า", "To customer")}</div></div>
                <div className={`rounded-lg py-2 ${s.ship.late ? "bg-rose-50" : "bg-emerald-50"}`}><div className="text-lg font-semibold text-slate-700">{s.ship.onTimePct === null ? "—" : `${s.ship.onTimePct}%`}</div><div className="text-slate-500">{t("ทันนัดส่ง", "On time")}{s.ship.withDue ? ` (${s.ship.onTime}/${s.ship.withDue})` : ""}</div></div>
              </div>
              {s.ship.lateList.length > 0 && (
                <MiniTable rows={s.ship.lateList} rowKey={(r) => `${r.mo_no}-${r.shipped}`} hideToolbar dense
                  columns={[
                    { key: "m", header: t("ใบสั่งผลิต", "MO"), cell: (r) => <span className="font-mono text-xs">{r.mo_no}</span>, sortValue: (r) => r.mo_no },
                    { key: "d", header: t("นัดส่ง", "Due"), cell: (r) => r.due, sortValue: (r) => r.due },
                    { key: "s", header: t("ส่งจริง", "Shipped"), cell: (r) => r.shipped, sortValue: (r) => r.shipped },
                    { key: "l", header: t("ช้า", "Late"), align: "right", cell: (r) => <span className="text-rose-600">{r.daysLate} {t("วัน", "d")}</span>, sortValue: (r) => r.daysLate },
                  ]} />
              )}
            </Card>
          </div>

          {/* 10 · แนวโน้ม 6 เดือน */}
          <Card title={t("แนวโน้ม % เสีย 6 เดือน รายช่าง", "6-month defect % trend by worker")} icon="trending-up" hint={t("เส้นลง = ดีขึ้น", "Line going down = improving")}>
            <LineCompareChart series={trend} height={200} format={(v) => `${v}%`} emptyText={t("ยังไม่มีข้อมูลย้อนหลัง", "No history yet")} ariaLabel={t("แนวโน้มของเสียรายช่าง", "Defect trend by worker")} />
          </Card>
        </div>
      )}
    </div>
  );
}
