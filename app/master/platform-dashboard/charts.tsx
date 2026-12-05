"use client";

/**
 * แดชบอร์ดช่องทางขาย — ส่วนกราฟ 5 ตัว (v2: การ์ดเดียวแท็บสลับเอง) + การ์ดสต๊อกใกล้หมด + บรรทัดเทียบ ณ เวลาเดียวกัน
 *   สเปกช่องทางขาย ข้อ 1.1 + 1.3 · เจ้าของเลือก "แบบ A + ข้อเสนอ 1, 2, 3, 4, 6" (2026-12-05)
 *   1 ยอดรายวันเดือนนี้ซ้อนเดือนก่อน (เต็มกว้าง) · 2 รายวัน/สัปดาห์แยกช่องทาง (฿/ออเดอร์) · 3 รายชั่วโมงเทียบเฉลี่ย 7/30 วัน (+ สะสม)
 *   4 ขายดี 10 อันดับ (฿/ชิ้น · ช่วงที่เลือก/วันนี้/7 วัน/เดือนนี้) · 5 โดนัทสถานะออเดอร์ (กด = ศูนย์ออเดอร์กรองสถานะนั้น)
 *   ข้อมูลทั้งหมดจาก /api/platform-dashboard (charts · nowCompare) · สต๊อกใกล้หมดจาก /api/reorder/low (ตัวเดียวกับหน้าแนะนำสั่ง)
 * ของกลาง: components/charts · AutoRotateTabs · PoCreateModal · BomEditorModal · ProduceNowButton · SimpleBarChart · HoverImage · Icon
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { SimpleBarChart } from "@/components/bar-chart";
import { BarLineChart, DonutChart, HBarChart, LineCompareChart, StackedBarChart, ChartLegend } from "@/components/charts";
import { AutoRotateTabs } from "@/components/auto-rotate-tabs";
import { ProduceNowButton, moHref } from "@/components/produce-now";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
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
type ByDay = { unit: "day" | "month"; from: string; to: string; points: { date: string; sales: number | null; orders: number }[] };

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

/** การ์ดยอดวันนี้: เทียบเมื่อวาน + เฉลี่ย 7 วัน "ณ เวลาเดียวกัน" (แทน -67% ที่เทียบเมื่อวานทั้งวัน) · money=false = เทียบจำนวนออเดอร์ */
export function NowCompareLine({ nc, money = true }: { nc: NowCompare; money?: boolean }) {
  const f = money ? baht : (n: number) => `${n >= 10 ? num(n) : n.toFixed(1).replace(/\.0$/, "")} ออเดอร์`;
  return (
    <div className="mt-0.5 space-y-0.5 text-[11px] text-slate-500" title={`${money ? "ยอด" : "ออเดอร์"}วันนี้ตั้งแต่ 00:00 ถึง ${nc.at} เทียบกับช่วงเวลาเดียวกันของวันก่อน ๆ (ไม่ใช่ทั้งวัน)`}>
      <div className="flex flex-wrap gap-x-1.5">เมื่อวานถึง {nc.at} {f(nc.yday)} <PctBadge p={pct(nc.cur, nc.yday)} /></div>
      <div className="flex flex-wrap gap-x-1.5">เฉลี่ย 7 วันถึง {nc.at} {f(nc.avg7)} <PctBadge p={pct(nc.cur, nc.avg7)} /></div>
    </div>
  );
}

/** บรรทัดบอกช่วงเวลา + ปุ่มของแท็บ (ทุกแท็บบอกช่วงของตัวเอง) */
function PeriodHead({ period, children }: { period: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-500">
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 text-slate-600"><Icon value="i:calendar" />{period}</span>
      <span className="ml-auto" />{children}
    </div>
  );
}

/**
 * กราฟ 5 ตัวรวมการ์ดเดียวแบบแท็บสลับเอง (แดชบอร์ด v2 · สเปก ข้อ 1.3 · เจ้าของเลือกข้อเสนอ 4 ขยายจอทีวี + 5 ความเร็ว 5/10/15 วิ)
 *   แท็บ: รายวันเทียบเดือนก่อน | แยกช่องทาง | รายชั่วโมง (เลือกหลายวัน = ยอดตามวัน) | ขายดี 10 อันดับ | สถานะออเดอร์
 *   ทุกแท็บบอกช่วงเวลาของตัวเองชัด ๆ (บางแท็บไม่ตามตัวกรองช่วงวันที่ เช่น เดือนนี้เทียบเดือนก่อน)
 *   money=false (คนไม่มีสิทธิ์ดูยอดเงินแดชบอร์ด · ข้อเสนอ 3) → API ส่งเป็นจำนวนออเดอร์/ชิ้นมาแทน · หน้านี้ซ่อนปุ่ม ฿ และใช้หน่วยออเดอร์
 */
export function DashboardCharts({ charts, byDay, byStatus, platforms, rangeLabel, ordersQuery, money = true }: {
  charts: ChartsData;
  byDay: ByDay;
  byStatus: { status: string; count: number }[];
  platforms: PlatformLite[];
  rangeLabel: string;
  /** ต่อท้ายลิงก์ศูนย์ออเดอร์ (เช่น brand=…) */
  ordersQuery: string;
  /** ดูยอดเงินได้ไหม (false = ตัวเลขทุกกราฟเป็นจำนวนออเดอร์/ชิ้น) */
  money?: boolean;
}) {
  const [pfUnit, setPfUnit] = useState<"day" | "week">("day");
  const [pfMetricSel, setPfMetric] = useState<"sales" | "orders">("sales");
  const [hourMode, setHourMode] = useState<"hour" | "cum">("hour");
  const [topSet, setTopSet] = useState<"range" | "today" | "d7" | "month">("range");
  const [topBySel, setTopBy] = useState<"sales" | "qty">("sales");
  const pfMetric = money ? pfMetricSel : "orders";
  const topBy = money ? topBySel : "qty";
  const fmtMain = money ? bahtShort : num;
  const fmtFull = money ? baht : (n: number) => `${num(n)} ออเดอร์`;

  // 1 เดือนนี้ซ้อนเดือนก่อน (money=false → API ส่ง sales = จำนวนออเดอร์)
  const m = charts.month;
  const monthSeries = [
    { label: shortMonth(m.ym), color: "#7c3aed", points: m.cur.map((x) => ({ x: String(x.day), y: x.sales, hint: money ? `${num(x.orders)} ออเดอร์` : undefined })) },
    { label: shortMonth(m.prevYm), color: "#94a3b8", dashed: true, points: m.prev.map((x) => ({ x: String(x.day), y: x.sales, hint: money ? `${num(x.orders)} ออเดอร์` : undefined })) },
  ];
  const monthCur = m.cur.reduce((s, x) => s + x.sales, 0);

  // 2 แยกช่องทาง
  const pfName = useMemo(() => new Map(platforms.map((p) => [p.code, p.name_th])), [platforms]);
  const pfDays = useMemo(() => (pfUnit === "week" ? toWeekly(charts.platforms.days) : charts.platforms.days), [charts.platforms.days, pfUnit]);
  const pfCodes = useMemo(() => {
    const tot = new Map<string, number>();
    for (const d of charts.platforms.days) for (const [c, v] of Object.entries(d.by)) tot.set(c, (tot.get(c) ?? 0) + v.sales + v.orders);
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
    .map((t) => ({ key: t.key, label: t.name, sub: t.sku, value: topBy === "sales" ? t.sales : t.qty, hint: topBy === "sales" ? `${num(t.qty)} ชิ้น` : money ? baht(t.sales) : undefined, image: t.image ?? null })), [charts.top, topSet, topBy, money]);
  const topLabel = { range: rangeLabel, today: "วันนี้", d7: "7 วันล่าสุด", month: "เดือนนี้" }[topSet];

  // 5 สถานะ
  const slices = ST_SLICE.map((s) => ({ key: s.key, label: s.label, color: s.color, value: byStatus.find((b) => b.status === s.key)?.count ?? 0,
    href: `/master/platform-orders?card=${s.card}${ordersQuery ? `&${ordersQuery}` : ""}` }));
  const otherCount = byStatus.filter((b) => !ST_SLICE.some((s) => s.key === b.status)).reduce((s, b) => s + b.count, 0);
  if (otherCount > 0) slices.push({ key: "other", label: "อื่น ๆ", color: "#cbd5e1", value: otherCount, href: `/master/platform-orders?card=all${ordersQuery ? `&${ordersQuery}` : ""}` });

  const tabs = [
    { key: "month", label: "รายวันเทียบเดือนก่อน", icon: "i:chart-line" },
    { key: "platform", label: "แยกช่องทาง", icon: "i:chart-bar" },
    { key: "hour", label: h ? "รายชั่วโมง" : "ยอดตามวัน", icon: "i:clock" },
    { key: "top", label: "ขายดี 10 อันดับ", icon: "i:flame" },
    { key: "status", label: "สถานะออเดอร์", icon: "i:list-check" },
  ];
  return (
    <AutoRotateTabs items={tabs} storageKey="platform-dashboard-charts" title="กราฟยอดขาย" icon="i:chart-line">
      {(key, { expanded }) => {
        const H = expanded ? 440 : 230;
        if (key === "month") return (
          <>
            <PeriodHead period={<>ทั้งเดือน {shortMonth(m.ym)} เทียบ {shortMonth(m.prevYm)} (เดือนของวันสุดท้ายที่เลือก)</>}>
              <span>ถึงตอนนี้ {fmtFull(monthCur)}</span>
              {m.growth != null && <span className="inline-flex items-center gap-1">ช่วงวันที่ 1–{m.spanDays} <PctBadge p={m.growth} title={`เทียบวันที่ 1–${m.spanDays} ของเดือนก่อน`} /></span>}
            </PeriodHead>
            <ChartLegend items={monthSeries.map((s) => ({ label: s.label, color: s.color, line: true, dashed: s.dashed }))} />
            <div className="mt-1"><LineCompareChart series={monthSeries} height={H} format={fmtMain} xLabel={(x) => `วันที่ ${x}`} ariaLabel={money ? "กราฟยอดขายรายวันเดือนนี้เทียบเดือนก่อน" : "กราฟจำนวนออเดอร์รายวันเดือนนี้เทียบเดือนก่อน"} emptyText="ยังไม่มียอดขายในเดือนนี้" /></div>
          </>
        );
        if (key === "platform") return (
          <>
            <PeriodHead period={<>{shortDate(charts.platforms.from)} – {shortDate(charts.platforms.to)}</>}>
              <Seg value={pfUnit} onChange={setPfUnit} items={[["day", "รายวัน"], ["week", "รายสัปดาห์"]]} />
              {money && <Seg value={pfMetricSel} onChange={setPfMetric} items={[["sales", "฿"], ["orders", "ออเดอร์"]]} />}
            </PeriodHead>
            <StackedBarChart categories={pfCats} series={pfSeries} height={H} format={pfMetric === "sales" ? bahtShort : num} ariaLabel="กราฟยอดขายแยกช่องทาง" emptyText="ยังไม่มียอดขายในช่วงนี้" />
          </>
        );
        if (key === "hour") return h ? (
          <>
            <PeriodHead period={<>วันที่ {shortDate(h.day)} · เทียบเฉลี่ย 7 / 30 วันก่อนหน้า</>}>
              <Seg value={hourMode} onChange={setHourMode} items={[["hour", "รายชั่วโมง"], ["cum", "สะสม"]]} />
            </PeriodHead>
            {hourMode === "hour" ? (
              <>
                <ChartLegend items={[{ label: shortDate(h.day), color: "#8b5cf6" }, { label: "เฉลี่ย 7 วัน", color: "#f59e0b", line: true }, { label: "เฉลี่ย 30 วัน", color: "#64748b", line: true, dashed: true }]} />
                <BarLineChart labels={hourLabels} height={H} bars={{ label: shortDate(h.day), color: "#8b5cf6", values: h.cur }}
                  lines={[{ label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: h.avg7 }, { label: "เฉลี่ย 30 วัน", color: "#64748b", values: h.avg30, dashed: true }]}
                  format={fmtMain} ariaLabel="กราฟรายชั่วโมงเทียบค่าเฉลี่ย" emptyText="ยังไม่มียอดขายวันนี้" />
              </>
            ) : (
              <>
                <ChartLegend items={[{ label: `สะสม ${shortDate(h.day)}`, color: "#7c3aed", line: true }, { label: "สะสมวันปกติ (เฉลี่ย 7 วัน)", color: "#f59e0b", line: true, dashed: true }]} />
                <BarLineChart labels={hourLabels} height={H} lines={[{ label: `สะสม ${shortDate(h.day)}`, color: "#7c3aed", values: h.cumCur }, { label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: h.cumAvg7, dashed: true }]}
                  format={fmtMain} ariaLabel="กราฟยอดสะสมทั้งวันเทียบวันปกติ" emptyText="ยังไม่มียอดขาย" />
              </>
            )}
          </>
        ) : (
          <>
            <PeriodHead period={<>{shortDate(byDay.from)} – {shortDate(byDay.to)} · {byDay.unit === "month" ? "รายเดือน" : "รายวัน"}</>}><span className="text-slate-400">เลือกวันเดียว = ดูรายชั่วโมง</span></PeriodHead>
            <SimpleBarChart data={byDay.points.map((p) => ({ key: p.date, label: byDay.unit === "month" ? shortMonth(p.date) : shortDate(p.date), value: Math.round(money ? p.sales ?? 0 : p.orders), hint: money ? `${num(p.orders)} ออเดอร์` : undefined }))}
              format={fmtMain} height={expanded ? 420 : 210} barColor="#8b5cf6" barHoverColor="#6d28d9" emptyText="ยังไม่มียอดขายในช่วงนี้" ariaLabel="กราฟยอดขายตามวัน" />
          </>
        );
        if (key === "top") return (
          <>
            <PeriodHead period={topLabel}>
              <Seg value={topSet} onChange={setTopSet} items={[["range", rangeLabel], ["today", "วันนี้"], ["d7", "7 วัน"], ["month", "เดือนนี้"]]} />
              {money && <Seg value={topBySel} onChange={setTopBy} items={[["sales", "฿"], ["qty", "ชิ้น"]]} />}
            </PeriodHead>
            <HBarChart rows={topRows} format={topBy === "sales" ? baht : (v) => `${num(v)} ชิ้น`} emptyText="ยังไม่มีข้อมูลการขายในช่วงนี้" />
          </>
        );
        return (
          <>
            <PeriodHead period={<>{rangeLabel} (ตามช่วงวันที่ที่เลือก)</>}><span className="text-slate-400">กด = เปิดศูนย์ออเดอร์</span></PeriodHead>
            <DonutChart slices={slices} size={expanded ? 300 : 170} centerLabel="ออเดอร์" format={num} emptyText="ยังไม่มีออเดอร์ในช่วงนี้" />
          </>
        );
      }}
    </AutoRotateTabs>
  );
}

type OpenDocLite = { id: string; no: string; status: string | null; qty: number };
type LowRow = {
  sku_id: string; code: string; name: string; name_color?: string; image: string | null; available: number; sold30: number; per_day: number; cover_days: number | null; status: string;
  mode: "make" | "buy" | null; mode_from: "rule" | "bom" | "supplier" | "brand" | null; can_make: boolean; has_bom?: boolean; parent_id?: string | null;
  suggest: number | null; open_mos: { id: string; mo_no: string; status: string; qty: number }[]; open_pos?: OpenDocLite[]; open_prs?: OpenDocLite[]; shops_text?: string | null;
  main_supplier?: { id: string; name: string; price: number | null; currency: string | null; uom: string | null } | null;
};
const LOW_ST: Record<string, { label: string; cls: string }> = {
  out: { label: "หมดแล้ว", cls: "text-rose-600" },
  before_arrival: { label: "หมดก่อนของมา", cls: "text-rose-600" },
  order_now: { label: "ควรสั่งวันนี้", cls: "text-amber-600" },
};
const CHIP = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]";
const BTN = "inline-flex h-6 items-center gap-1 rounded-lg border bg-white px-2 text-[11px]";
const PoCreateModal = dynamic(() => import("@/app/purchasing/po-list/create-modal").then((m) => m.PoCreateModal), { ssr: false });
const BomEditorModal = dynamic(() => import("@/components/bom-editor-modal").then((m) => m.BomEditorModal), { ssr: false });

/**
 * สต๊อกใกล้หมด = ตัวเดียวกับหน้าแนะนำสั่ง (ยอดบนร้าน) + ปุ่มตามประเภทสินค้า (แดชบอร์ด v2 · เจ้าของเลือก "ปุ่มซื้อมาแบบ B + ข้อเสนอ 1, 2")
 *   ผลิตเอง + มีสูตร = สั่งผลิต (แอดมิน · ProduceNowButton) · ผลิตเอง ไม่มีสูตร = สร้าง BOM (ป๊อปสูตรกลาง เลือกสินค้าไว้ให้)
 *   ซื้อมา = สั่งซื้อ (ป๊อปเปิด PO กลาง กรอกสินค้า/ร้านหลัก/ราคา/จำนวนแนะนำไว้ให้ ตรวจแก้ก่อนบันทึก)
 *   มีใบสั่งผลิต/ใบสั่งซื้อ/ใบขอซื้อเปิดอยู่ = ป้ายสถานะแทนปุ่ม · ยังไม่รู้ = ปุ่มเล็ก ผลิตเอง/ซื้อมา (จำรายรุ่น · ย้อนกลับได้)
 *   สิทธิ์: ปุ่มเห็นตามสิทธิ์ (can) · เซิร์ฟเวอร์เช็กซ้ำทุกตัว (สั่งผลิต = แอดมิน · สูตร/ใบสั่งซื้อ = products.edit · ผลิต/ซื้อ = products.platforms.edit)
 */
export function LowStockCard({ brandId }: { brandId: string }) {
  const { can } = useAuth();
  const toast = useToast();
  const canEditProducts = can("products.edit");
  const canSetMode = can("products.platforms.edit");
  const [data, setData] = useState<{ rows: LowRow[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [bomFor, setBomFor] = useState<LowRow | null>(null);
  const [poFor, setPoFor] = useState<LowRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async (fresh = false) => {
    try {
      const q = new URLSearchParams({ limit: "12" }); if (brandId) q.set("brand_id", brandId); if (fresh) q.set("fresh", "1");
      const res = await apiFetch(`/api/reorder/low?${q}`);
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json();
      setData({ rows: j.rows ?? [], total: j.total ?? 0 }); setFailed(false);
    } catch { setFailed(true); }
  }, [brandId]);
  useEffect(() => { setData(null); void load(); }, [load]);

  /** ตั้งผลิตเอง/ซื้อมา รายรุ่น (คงค่าอื่นของรุ่นไว้) · แจ้งผลมีปุ่มย้อนกลับ */
  const setMode = async (s: LowRow, mode: "make" | "buy") => {
    if (!s.parent_id) { toast.warning("สินค้านี้ยังไม่มีรุ่น ตั้งที่หน้าแนะนำสั่งไม่ได้"); return; }
    const patch = async (body: Record<string, unknown>) => {
      const r = await apiFetch("/api/reorder/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      return j as { previous: Record<string, unknown> };
    };
    setBusy(s.sku_id);
    try {
      const j = await patch({ parent_id: s.parent_id, mode });
      await load();
      toast.undo(`ตั้งรุ่นของ ${s.code} เป็น "${mode === "make" ? "ผลิตเอง" : "ซื้อมา"}" แล้ว`, async () => {
        try { await patch(j.previous); await load(); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(null); }
  };

  const action = (s: LowRow) => {
    if (s.open_mos.length) {
      const m = s.open_mos[0];
      return <Link href={moHref(m.id)} title={s.open_mos.map((x) => `${x.mo_no} · ${num(x.qty)} ชิ้น`).join("\n")} className={`${CHIP} bg-emerald-50 text-emerald-700 hover:bg-emerald-100`}><Icon value="i:hammer" />ผลิตอยู่ {m.mo_no}{s.open_mos.length > 1 ? ` +${s.open_mos.length - 1}` : ""}</Link>;
    }
    const pos = s.open_pos ?? []; const prs = s.open_prs ?? [];
    if (pos.length) {
      const p = pos[0];
      return <Link href={`/purchasing/po-list?open=${encodeURIComponent(p.id)}`} title={pos.map((x) => `${x.no} · รอรับ ${num(x.qty)}`).join("\n")} className={`${CHIP} bg-sky-50 text-sky-700 hover:bg-sky-100`}><Icon value="i:truck" />สั่งซื้ออยู่ {p.no}{pos.length > 1 ? ` +${pos.length - 1}` : ""}</Link>;
    }
    if (prs.length) return <span title={prs.map((x) => `${x.no} · ${num(x.qty)}`).join("\n")} className={`${CHIP} bg-sky-50 text-sky-700`}><Icon value="i:file-text" />ขอซื้ออยู่ {prs[0].no}{prs.length > 1 ? ` +${prs.length - 1}` : ""}</span>;
    if (s.mode === "make" && s.has_bom) return <ProduceNowButton skuId={s.sku_id} code={s.code} canMake openMos={s.open_mos} onChanged={() => void load(true)} />;
    if (s.mode === "make") return canEditProducts
      ? <button type="button" onClick={() => setBomFor(s)} className={`${BTN} border-amber-200 text-amber-700 hover:bg-amber-50`} title="ยังไม่มีสูตรผลิต — สร้างสูตรก่อน แล้วกลับมากดสั่งผลิต"><Icon value="i:list-details" />สร้าง BOM</button>
      : <span className="text-[11px] text-slate-400">ยังไม่มีสูตรผลิต</span>;
    if (s.mode === "buy") return canEditProducts
      ? <button type="button" onClick={() => setPoFor(s)} className={`${BTN} border-sky-200 text-sky-700 hover:bg-sky-50`} title={s.main_supplier ? `ร้านหลัก: ${s.main_supplier.name}` : "ยังไม่มีร้านหลัก — เลือกร้านในป๊อป"}><Icon value="i:shopping-cart" />สั่งซื้อ</button>
      : null;
    if (!canSetMode || !s.parent_id) return <span className="text-[11px] text-slate-400">ยังไม่รู้ว่าผลิตเอง/ซื้อ</span>;
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500" title="ยังไม่รู้ว่าผลิตเองหรือซื้อมา — กดเลือก ระบบจำทั้งรุ่น">
        <button type="button" disabled={busy === s.sku_id} onClick={() => void setMode(s, "make")} className={`${BTN} border-slate-200 hover:bg-slate-50 disabled:opacity-50`}>ผลิตเอง</button>
        <button type="button" disabled={busy === s.sku_id} onClick={() => void setMode(s, "buy")} className={`${BTN} border-slate-200 hover:bg-slate-50 disabled:opacity-50`}>ซื้อมา</button>
      </span>
    );
  };

  return (
    <Card title="สต๊อกใกล้หมด" icon="i:package" right={<Link href="/master/reorder" className="text-[11px] font-normal text-violet-700 hover:underline">{data?.total ? `ดูทั้งหมด ${num(data.total)} →` : "หน้าแนะนำสั่ง →"}</Link>}>
      {failed && !data ? <p className="py-2 text-sm text-rose-600">โหลดไม่สำเร็จ <button type="button" onClick={() => void load()} className="underline">ลองใหม่</button></p>
        : !data ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100" />)}</div>
        : data.rows.length === 0 ? <p className="py-2 text-sm text-slate-400">สินค้าที่ขายได้ยังมีสต๊อกพอ</p> : (
          <div className="divide-y divide-slate-100">
            {data.rows.map((s) => {
              const st = LOW_ST[s.status] ?? { label: s.status, cls: "text-slate-500" };
              const verb = s.mode === "buy" ? "แนะนำซื้อ" : s.mode === "make" ? "แนะนำผลิต" : "แนะนำ";
              const canSwap = canSetMode && s.mode_from === "brand" && !!s.parent_id && !s.open_mos.length && !(s.open_pos ?? []).length;
              return (
                <div key={s.sku_id} className="flex items-center gap-2.5 py-1.5 text-sm">
                  {s.image ? <HoverImage url={s.image} size={30} previewSize={240} alt={s.code} rounded="rounded" fallback="" /> : <span className="h-[30px] w-[30px] shrink-0 rounded bg-slate-50" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs text-slate-700" title={s.shops_text ?? undefined}>{s.code}</div>
                    <div className="truncate text-[11px] text-slate-400" title={s.name_color || s.name}>
                      ขาย {num(s.sold30)} ชิ้น/30 วัน{s.cover_days != null && s.available > 0 ? ` · พอ ~${Math.max(1, Math.round(s.cover_days))} วัน` : ""}{s.suggest ? ` · ${verb} ${num(s.suggest)}` : ""}
                      {s.mode_from === "brand" && (canSwap
                        ? <button type="button" disabled={busy === s.sku_id} onClick={() => void setMode(s, s.mode === "make" ? "buy" : "make")} className="ml-1 text-slate-400 underline decoration-dotted hover:text-violet-700" title="เดาจากแบรนด์ — กดเพื่อสลับ (จำรายรุ่น)">· เดาจากแบรนด์ (สลับ)</button>
                        : <span className="ml-1">· เดาจากแบรนด์</span>)}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                    <span className={`font-medium tabular-nums ${st.cls}`}>{s.available <= 0 ? st.label : `เหลือ ${num(s.available)} · ${st.label}`}</span>
                    {action(s)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      <p className="mt-2 text-[11px] text-slate-400">ยอดคงเหลือ = ยอดบนร้าน (Shopee → TikTok → LINE → Lazada) หักที่รอส่ง · ตัวเดียวกับหน้าแนะนำสั่ง</p>
      {bomFor && <BomEditorModal sku={bomFor.code} productName={bomFor.name || null} onClose={(changed) => { setBomFor(null); if (changed) void load(true); }} />}
      {poFor && (
        <PoCreateModal
          initialSeller={poFor.main_supplier ? { id: poFor.main_supplier.id, name: poFor.main_supplier.name } : undefined}
          initialCurrency={poFor.main_supplier?.currency ?? null}
          initialLines={[{ item_sku_id: poFor.sku_id, item_name: `${poFor.code}${poFor.name_color || poFor.name ? ` · ${poFor.name_color || poFor.name}` : ""}`, qty: poFor.suggest || 1, uom: poFor.main_supplier?.uom ?? null, price: poFor.main_supplier?.price ?? null }]}
          initialNote="จากการ์ดสต๊อกใกล้หมด (แดชบอร์ดช่องทางขาย)"
          onClose={() => setPoFor(null)}
          onCreated={() => { setPoFor(null); void load(true); }} />
      )}
    </Card>
  );
}
