"use client";

/**
 * แดชบอร์ดช่องทางขาย — ส่วนกราฟ 5 ตัว (แบบ A) + การ์ดสต๊อกใกล้หมด + บรรทัดเทียบ ณ เวลาเดียวกัน
 *   สเปกช่องทางขาย ข้อ 1.1 + 1.3 · เจ้าของเลือก "แบบ A + ข้อเสนอ 1, 2, 3, 4, 6" (2026-12-05)
 *   1 ยอดรายวันเดือนนี้ซ้อนเดือนก่อน (เต็มกว้าง) · 2 รายวัน/สัปดาห์แยกช่องทาง (฿/ออเดอร์) · 3 รายชั่วโมงเทียบเฉลี่ย 7/30 วัน (+ สะสม)
 *   4 ขายดี 10 อันดับ (฿/ชิ้น · ช่วงที่เลือก/วันนี้/7 วัน/เดือนนี้) · 5 โดนัทสถานะออเดอร์ (กด = ศูนย์ออเดอร์กรองสถานะนั้น)
 *   ข้อมูลทั้งหมดจาก /api/platform-dashboard (charts · nowCompare) · สต๊อกใกล้หมดจาก /api/reorder/low (ตัวเดียวกับหน้าแนะนำสั่ง)
 * ของกลาง: components/charts · ProduceNowButton · SimpleBarChart · HoverImage · Icon
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { SimpleBarChart } from "@/components/bar-chart";
import { BarLineChart, DonutChart, HBarChart, LineCompareChart, StackedBarChart, ChartLegend } from "@/components/charts";
import { ProduceNowButton } from "@/components/produce-now";
import { toWeekly } from "@/lib/platform-dashboard-charts";
import { TH_MONTHS } from "@/lib/date-range";

type DayBy = { date: string; by: Record<string, { sales: number; orders: number }> };
type TopRow = { key: string; name: string; sku: string | null; qty: number; sales: number; image?: string | null };
export type ChartsData = {
  month: { ym: string; prevYm: string; cur: { day: number; sales: number; orders: number }[]; prev: { day: number; sales: number; orders: number }[]; spanDays: number; growth: number | null };
  platforms: { from: string; to: string; codes: string[]; days: DayBy[] };
  hourly: { day: string; cur: number[]; avg7: number[]; avg30: number[]; cumCur: (number | null)[]; cumAvg7: number[] } | null;
  top: { range: TopRow[]; today: TopRow[]; d7: TopRow[]; month: TopRow[] };
};
export type NowCompare = { at: string; cur: number; curOrders: number; yday: number; ydayOrders: number; avg7: number; avg7Orders: number };
type PlatformLite = { code: string; name_th: string };
type ByDay = { unit: "day" | "month"; from: string; to: string; points: { date: string; sales: number; orders: number }[] };

const PF_COLOR: Record<string, string> = { shopee: "#ee4d2d", tiktok: "#111827", lazada: "#1a3cc8", line_shopping: "#06c755", website: "#7c3aed", other: "#94a3b8" };
const ST_SLICE: { key: string; label: string; color: string; card: string }[] = [
  { key: "new", label: "ใหม่", color: "#38bdf8", card: "todo" },
  { key: "confirmed", label: "ยืนยันแล้ว", color: "#0284c7", card: "todo" },
  { key: "packed", label: "แพ็คแล้ว", color: "#f59e0b", card: "todo" },
  { key: "shipped", label: "ส่งแล้ว", color: "#10b981", card: "shipped" },
  { key: "cancelled", label: "ยกเลิก", color: "#f43f5e", card: "cancelled" },
];
const baht = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
const num = (n: number) => Math.round(n).toLocaleString("th-TH");
const bahtShort = (n: number) => n >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `฿${Math.round(n / 1_000)}k` : `฿${Math.round(n)}`;
const shortDate = (ymd: string) => `${+ymd.slice(8, 10)} ${TH_MONTHS[+ymd.slice(5, 7) - 1]}`;
const shortMonth = (ym: string) => `${TH_MONTHS[+ym.slice(5, 7) - 1]} ${String(+ym.slice(0, 4) + 543).slice(2)}`;
const pct = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

export function Card({ title, icon, right, children, className = "" }: { title: React.ReactNode; icon: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 ${className}`}>
      <h2 className="mb-3 flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800"><Icon value={icon} />{title}<span className="ml-auto" />{right}</h2>
      {children}
    </section>
  );
}

/** ปุ่มสลับเล็ก (กลุ่มเดียวกันในหัวการ์ด) */
function Seg<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <span className="inline-flex overflow-hidden rounded-md border border-slate-200 text-[11px] font-normal">
      {items.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k}
          className={`px-2 py-0.5 ${value === k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{label}</button>
      ))}
    </span>
  );
}

function PctBadge({ p, title }: { p: number | null; title?: string }) {
  if (p == null) return null;
  const up = p >= 0;
  return <span title={title} className={`inline-flex items-center gap-0.5 font-medium ${up ? "text-emerald-600" : "text-rose-600"}`}><Icon value={up ? "i:trending-up" : "i:trending-down"} />{up ? "+" : ""}{p.toFixed(1)}%</span>;
}

/** การ์ดยอดวันนี้: เทียบเมื่อวาน + เฉลี่ย 7 วัน "ณ เวลาเดียวกัน" (แทน -67% ที่เทียบเมื่อวานทั้งวัน) */
export function NowCompareLine({ nc }: { nc: NowCompare }) {
  return (
    <div className="mt-0.5 space-y-0.5 text-[11px] text-slate-500" title={`ยอดวันนี้ตั้งแต่ 00:00 ถึง ${nc.at} เทียบกับช่วงเวลาเดียวกันของวันก่อน ๆ (ไม่ใช่ทั้งวัน)`}>
      <div className="flex flex-wrap gap-x-1.5">เมื่อวานถึง {nc.at} {baht(nc.yday)} <PctBadge p={pct(nc.cur, nc.yday)} /></div>
      <div className="flex flex-wrap gap-x-1.5">เฉลี่ย 7 วันถึง {nc.at} {baht(nc.avg7)} <PctBadge p={pct(nc.cur, nc.avg7)} /></div>
    </div>
  );
}

/** กราฟ 5 ตัว แบบ A: 1 เต็มกว้าง → 2+3 → 4+5 */
export function DashboardCharts({ charts, byDay, byStatus, platforms, rangeLabel, ordersQuery }: {
  charts: ChartsData;
  byDay: ByDay;
  byStatus: { status: string; count: number }[];
  platforms: PlatformLite[];
  rangeLabel: string;
  /** ต่อท้ายลิงก์ศูนย์ออเดอร์ (เช่น brand=…) */
  ordersQuery: string;
}) {
  const [pfUnit, setPfUnit] = useState<"day" | "week">("day");
  const [pfMetric, setPfMetric] = useState<"sales" | "orders">("sales");
  const [hourMode, setHourMode] = useState<"hour" | "cum">("hour");
  const [topSet, setTopSet] = useState<"range" | "today" | "d7" | "month">("range");
  const [topBy, setTopBy] = useState<"sales" | "qty">("sales");

  // 1 เดือนนี้ซ้อนเดือนก่อน
  const m = charts.month;
  const monthSeries = [
    { label: shortMonth(m.ym), color: "#7c3aed", points: m.cur.map((x) => ({ x: String(x.day), y: x.sales, hint: `${num(x.orders)} ออเดอร์` })) },
    { label: shortMonth(m.prevYm), color: "#94a3b8", dashed: true, points: m.prev.map((x) => ({ x: String(x.day), y: x.sales, hint: `${num(x.orders)} ออเดอร์` })) },
  ];
  const monthCur = m.cur.reduce((s, x) => s + x.sales, 0);

  // 2 แยกช่องทาง
  const pfName = useMemo(() => new Map(platforms.map((p) => [p.code, p.name_th])), [platforms]);
  const pfDays = useMemo(() => (pfUnit === "week" ? toWeekly(charts.platforms.days) : charts.platforms.days), [charts.platforms.days, pfUnit]);
  const pfCodes = useMemo(() => {
    const tot = new Map<string, number>();
    for (const d of charts.platforms.days) for (const [c, v] of Object.entries(d.by)) tot.set(c, (tot.get(c) ?? 0) + v.sales);
    return [...tot.keys()].sort((a, b) => (tot.get(b) ?? 0) - (tot.get(a) ?? 0));
  }, [charts.platforms.days]);
  const pfSeries = pfCodes.map((c) => ({ key: c, label: pfName.get(c) ?? (c === "other" ? "อื่น ๆ" : c), color: PF_COLOR[c] ?? "#64748b", values: pfDays.map((d) => d.by[c]?.[pfMetric] ?? 0) }));
  const pfCats = pfDays.map((d) => ({ key: d.date, label: pfUnit === "week" ? `สัปดาห์ ${shortDate(d.date)}` : shortDate(d.date) }));

  // 3 รายชั่วโมง
  const h = charts.hourly;
  const hourLabels = Array.from({ length: 24 }, (_, i) => String(i));

  // 4 ขายดี
  const topRows = useMemo(() => [...(charts.top[topSet] ?? [])]
    .sort((a, b) => (topBy === "sales" ? b.sales - a.sales || b.qty - a.qty : b.qty - a.qty || b.sales - a.sales)).slice(0, 10)
    .map((t) => ({ key: t.key, label: t.name, sub: t.sku, value: topBy === "sales" ? t.sales : t.qty, hint: topBy === "sales" ? `${num(t.qty)} ชิ้น` : baht(t.sales), image: t.image ?? null })), [charts.top, topSet, topBy]);

  // 5 สถานะ
  const slices = ST_SLICE.map((s) => ({ key: s.key, label: s.label, color: s.color, value: byStatus.find((b) => b.status === s.key)?.count ?? 0,
    href: `/master/platform-orders?card=${s.card}${ordersQuery ? `&${ordersQuery}` : ""}` }));
  const otherCount = byStatus.filter((b) => !ST_SLICE.some((s) => s.key === b.status)).reduce((s, b) => s + b.count, 0);
  if (otherCount > 0) slices.push({ key: "other", label: "อื่น ๆ", color: "#cbd5e1", value: otherCount, href: `/master/platform-orders?card=all${ordersQuery ? `&${ordersQuery}` : ""}` });

  return (
    <div className="space-y-4">
      <Card icon="i:chart-line" title={<>ยอดรายวัน {shortMonth(m.ym)} เทียบ {shortMonth(m.prevYm)}</>}
        right={<span className="flex flex-wrap items-center gap-2 text-[11px] font-normal text-slate-500">
          <span>ถึงตอนนี้ {baht(monthCur)}</span>
          {m.growth != null && <span className="inline-flex items-center gap-1">ช่วงวันที่ 1–{m.spanDays} <PctBadge p={m.growth} title={`เทียบวันที่ 1–${m.spanDays} ของเดือนก่อน`} /></span>}
        </span>}>
        <ChartLegend items={monthSeries.map((s) => ({ label: s.label, color: s.color, line: true, dashed: s.dashed }))} />
        <div className="mt-1"><LineCompareChart series={monthSeries} format={bahtShort} xLabel={(x) => `วันที่ ${x}`} ariaLabel="กราฟยอดขายรายวันเดือนนี้เทียบเดือนก่อน" emptyText="ยังไม่มียอดขายในเดือนนี้" /></div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon="i:chart-bar" title={<>แยกช่องทาง · {shortDate(charts.platforms.from)} – {shortDate(charts.platforms.to)}</>}
          right={<span className="flex gap-1.5"><Seg value={pfUnit} onChange={setPfUnit} items={[["day", "รายวัน"], ["week", "รายสัปดาห์"]]} /><Seg value={pfMetric} onChange={setPfMetric} items={[["sales", "฿"], ["orders", "ออเดอร์"]]} /></span>}>
          <StackedBarChart categories={pfCats} series={pfSeries} format={pfMetric === "sales" ? bahtShort : num} ariaLabel="กราฟยอดขายแยกช่องทาง" emptyText="ยังไม่มียอดขายในช่วงนี้" />
        </Card>

        {h ? (
          <Card icon="i:clock" title={<>รายชั่วโมง · {shortDate(h.day)}</>}
            right={<Seg value={hourMode} onChange={setHourMode} items={[["hour", "รายชั่วโมง"], ["cum", "สะสม"]]} />}>
            {hourMode === "hour" ? (
              <>
                <ChartLegend items={[{ label: shortDate(h.day), color: "#8b5cf6" }, { label: "เฉลี่ย 7 วัน", color: "#f59e0b", line: true }, { label: "เฉลี่ย 30 วัน", color: "#64748b", line: true, dashed: true }]} />
                <BarLineChart labels={hourLabels} bars={{ label: shortDate(h.day), color: "#8b5cf6", values: h.cur }}
                  lines={[{ label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: h.avg7 }, { label: "เฉลี่ย 30 วัน", color: "#64748b", values: h.avg30, dashed: true }]}
                  format={bahtShort} ariaLabel="กราฟยอดขายรายชั่วโมงเทียบค่าเฉลี่ย" emptyText="ยังไม่มียอดขายวันนี้" />
              </>
            ) : (
              <>
                <ChartLegend items={[{ label: `สะสม ${shortDate(h.day)}`, color: "#7c3aed", line: true }, { label: "สะสมวันปกติ (เฉลี่ย 7 วัน)", color: "#f59e0b", line: true, dashed: true }]} />
                <BarLineChart labels={hourLabels} lines={[{ label: `สะสม ${shortDate(h.day)}`, color: "#7c3aed", values: h.cumCur }, { label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: h.cumAvg7, dashed: true }]}
                  format={bahtShort} ariaLabel="กราฟยอดสะสมทั้งวันเทียบวันปกติ" emptyText="ยังไม่มียอดขาย" />
              </>
            )}
          </Card>
        ) : (
          <Card icon="i:chart-bar" title={<>ยอดขาย{byDay.unit === "month" ? "รายเดือน" : "รายวัน"} · {shortDate(byDay.from)} – {shortDate(byDay.to)}</>}
            right={<span className="text-[11px] font-normal text-slate-400">เลือกวันเดียว = ดูรายชั่วโมง</span>}>
            <SimpleBarChart data={byDay.points.map((p) => ({ key: p.date, label: byDay.unit === "month" ? shortMonth(p.date) : shortDate(p.date), value: Math.round(p.sales), hint: `${num(p.orders)} ออเดอร์` }))}
              format={bahtShort} height={190} barColor="#8b5cf6" barHoverColor="#6d28d9" emptyText="ยังไม่มียอดขายในช่วงนี้" ariaLabel="กราฟยอดขายตามวัน" />
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card icon="i:flame" title="ขายดี 10 อันดับ"
          right={<span className="flex flex-wrap gap-1.5">
            <Seg value={topSet} onChange={setTopSet} items={[["range", rangeLabel], ["today", "วันนี้"], ["d7", "7 วัน"], ["month", "เดือนนี้"]]} />
            <Seg value={topBy} onChange={setTopBy} items={[["sales", "฿"], ["qty", "ชิ้น"]]} />
          </span>}>
          <HBarChart rows={topRows} format={topBy === "sales" ? baht : (v) => `${num(v)} ชิ้น`} emptyText="ยังไม่มีข้อมูลการขายในช่วงนี้" />
        </Card>
        <Card icon="i:list-check" title="สถานะออเดอร์" right={<span className="text-[11px] font-normal text-slate-400">{rangeLabel} · กด = เปิดศูนย์ออเดอร์</span>}>
          <DonutChart slices={slices} centerLabel="ออเดอร์" format={num} emptyText="ยังไม่มีออเดอร์ในช่วงนี้" />
        </Card>
      </div>
    </div>
  );
}

type LowRow = { sku_id: string; code: string; name: string; image: string | null; available: number; sold30: number; per_day: number; cover_days: number | null; status: string; can_make: boolean; suggest: number | null; open_mos: { id: string; mo_no: string; status: string; qty: number }[]; shops_text?: string | null };
const LOW_ST: Record<string, { label: string; cls: string }> = {
  out: { label: "หมดแล้ว", cls: "text-rose-600" },
  before_arrival: { label: "หมดก่อนของมา", cls: "text-rose-600" },
  order_now: { label: "ควรสั่งวันนี้", cls: "text-amber-600" },
};

/** สต๊อกใกล้หมด = ตัวเดียวกับหน้าแนะนำสั่ง (ยอดบนร้าน) + ปุ่มสั่งผลิต (แอดมิน · ตัวที่ผลิตเอง) */
export function LowStockCard({ brandId }: { brandId: string }) {
  const [data, setData] = useState<{ rows: LowRow[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ limit: "12" }); if (brandId) q.set("brand_id", brandId);
      const res = await apiFetch(`/api/reorder/low?${q}`);
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      setData({ rows: j.rows ?? [], total: j.total ?? 0 }); setFailed(false);
    } catch { setFailed(true); }
  }, [brandId]);
  useEffect(() => { setData(null); void load(); }, [load]);

  return (
    <Card title="สต๊อกใกล้หมด" icon="i:package" right={<Link href="/master/reorder" className="text-[11px] font-normal text-violet-700 hover:underline">{data?.total ? `ดูทั้งหมด ${num(data.total)} →` : "หน้าแนะนำสั่ง →"}</Link>}>
      {failed && !data ? <p className="py-2 text-sm text-rose-600">โหลดไม่สำเร็จ <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>
        : !data ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100" />)}</div>
        : data.rows.length === 0 ? <p className="py-2 text-sm text-slate-400">สินค้าที่ขายได้ยังมีสต๊อกพอ</p> : (
          <div className="divide-y divide-slate-100">
            {data.rows.map((s) => {
              const st = LOW_ST[s.status] ?? { label: s.status, cls: "text-slate-500" };
              return (
                <div key={s.sku_id} className="flex items-center gap-2.5 py-1.5 text-sm">
                  {s.image ? <HoverImage url={s.image} size={30} previewSize={240} alt={s.code} rounded="rounded" fallback="" /> : <span className="h-[30px] w-[30px] shrink-0 rounded bg-slate-50" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs text-slate-700" title={s.shops_text ?? undefined}>{s.code}</div>
                    <div className="truncate text-[11px] text-slate-400" title={s.name}>
                      ขาย {num(s.sold30)} ชิ้น/30 วัน{s.cover_days != null && s.available > 0 ? ` · พอ ~${Math.max(1, Math.round(s.cover_days))} วัน` : ""}{s.suggest ? ` · แนะนำผลิต ${num(s.suggest)}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                    <span className={`font-medium tabular-nums ${st.cls}`}>{s.available <= 0 ? st.label : `เหลือ ${num(s.available)} · ${st.label}`}</span>
                    <ProduceNowButton skuId={s.sku_id} code={s.code} canMake={s.can_make} openMos={s.open_mos} onChanged={() => void load()} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      <p className="mt-2 text-[11px] text-slate-400">ยอดคงเหลือ = ยอดบนร้าน (Shopee → TikTok → LINE → Lazada) หักที่รอส่ง · ตัวเดียวกับหน้าแนะนำสั่ง</p>
    </Card>
  );
}
