"use client";

/**
 * การ์ดกราฟแบบสไลด์ ของหน้ากระแสเงินสด (/cashflow) — การ์ดใบเดียว เลื่อนดูได้ 8 สไลด์
 *
 * สเปก Patty ข้อ 1.1 (สไลด์ 1-5 ข้อมูลจริงเท่านั้น) + เจ้าของเลือกเพิ่ม 2026-12-08 (สไลด์ 6 ปฏิทิน · 7 สะพานเงิน)
 *  1 เข้า-ออกรายสัปดาห์ + เส้นคงเหลือ (CashflowPeriodChart เดิม)   2 ค้างจ่ายตามอายุ   3 ต้องจ่ายแยกประเภท (ต้องจ่ายแน่/เลื่อนได้)
 *  4 เจ้าหนี้ใหญ่ 5 ราย   5 เงินคงเหลือเทียบวงเงิน OD   6 ปฏิทิน (DocCalendar ของกลาง)   7 สะพานเงิน   8 แผน vs จริง (components/cashflow/plan-vs-actual-slide)
 * เลื่อน: กดชื่อสไลด์ / ลูกศร / จุด / ปัดบนมือถือ (useSwipeNav) / ปุ่มลูกศรซ้ายขวาบนคีย์บอร์ด · จำสไลด์ล่าสุดต่อเครื่อง
 * ตัวคิดทั้งหมดอยู่ lib/cashflow-insights (ใช้ events ชุดเดียวกับตาราง → ยอดตรงกัน)
 * ไม่ทำ (ตามสเปก): แยกตามบริษัทในการ์ด (ใช้ตัวกรองบริษัทบนหัวหน้าแทน) · ค้างรับตามอายุ
 */
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { DocCalendar, type CalDoc } from "@/components/doc-calendar";
import { CashflowPeriodChart } from "@/components/cashflow/period-chart";
import { PlanVsActualSlide } from "@/components/cashflow/plan-vs-actual-slide";
import { useSwipeNav } from "@/lib/use-swipe-nav";
import { THB, THBShort, sourceColor, sourceLabel, type CashflowBucket, type CashflowEvent, type CashflowSeries } from "@/lib/cashflow";
import { bridgeSteps, payableAging, topParties, totalsBySource, type AgingBucket } from "@/lib/cashflow-insights";
import { formatDate } from "@/lib/date";

export type CashflowSlideKey = "flow" | "aging" | "bytype" | "top" | "od" | "calendar" | "bridge" | "plan";

const SLIDES: { key: CashflowSlideKey; label: string; icon: string }[] = [
  { key: "flow", label: "เข้า-ออก + คงเหลือ", icon: "i:chart-bar" },
  { key: "aging", label: "ค้างจ่ายตามอายุ", icon: "i:hourglass" },
  { key: "bytype", label: "ต้องจ่ายแยกประเภท", icon: "i:list-details" },
  { key: "top", label: "เจ้าหนี้ใหญ่ 5 ราย", icon: "i:users" },
  { key: "od", label: "เงินคงเหลือ vs OD", icon: "i:building-bank" },
  { key: "calendar", label: "ปฏิทิน", icon: "i:calendar-event" },
  { key: "bridge", label: "สะพานเงิน", icon: "i:arrows-exchange" },
  { key: "plan", label: "แผน vs จริง", icon: "i:target" },
];
const SLIDE_KEY = "erp-cashflow-slide";

const AGING_COLOR: Record<AgingBucket["tone"], string> = {
  ok: "#3b82f6", warn: "#f59e0b", late: "#f97316", bad: "#ef4444", worst: "#991b1b",
};
const MUST = "#e11d48", MOVABLE = "#f59e0b", IN = "#10b981", BASE = "#2563eb";

export function CashflowSlideCard(p: {
  series: CashflowSeries;
  buckets: CashflowBucket[];
  /** รายการต้องจ่ายทั้งหมดถึงปลายช่วง (รวมค้างจากก่อนวันนี้) — ชุดเดียวกับแท็บ "ต้องจ่าย" */
  outEvents: CashflowEvent[];
  today: string;
  unitLabel: string;
  buffer: number;
  /** เงินในบัญชีตอนนี้ (null = ยังไม่กรอก) */
  cashNow: number | null;
  /** วงเงิน OD (null = ไม่มี / ไม่มีสิทธิ์ดู) */
  od: { limit: number; used: number; headroom: number } | null;
  picked: string | null;
  onPickBucket: (b: CashflowBucket | null) => void;
  onPickDay: (day: string) => void;
  onOpenPay: () => void;
  /** ตัวกรองบริษัทบนหัวหน้า (all / none / id) — ใช้กับสไลด์แผน vs จริง */
  company: string;
}) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    try {
      const k = localStorage.getItem(SLIDE_KEY);
      const i = SLIDES.findIndex((s) => s.key === k);
      if (i >= 0) setIdx(i);
    } catch { /* โหมดส่วนตัว */ }
  }, []);
  const go = (i: number) => {
    const n = (i + SLIDES.length) % SLIDES.length;
    setIdx(n);
    try { localStorage.setItem(SLIDE_KEY, SLIDES[n].key); } catch { /* ไม่เป็นไร */ }
  };
  const sw = useSwipeNav({ onNext: () => go(idx + 1), onPrev: () => go(idx - 1) });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("input,textarea,select")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); go(idx - 1); }
  };
  const slide = SLIDES[idx];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm" tabIndex={-1} onKeyDown={onKey}>
      <div className="px-3 pt-2">
        <ScrollTabs items={SLIDES.map((s, i) => ({ key: s.key, label: `${i + 1}. ${s.label}`, icon: s.icon }))}
                    activeKey={slide.key} onChange={(k) => go(SLIDES.findIndex((s) => s.key === k))} />
      </div>
      <div ref={sw.ref} {...sw.bind} style={sw.style} className="p-4 min-h-[260px]">
        {slide.key === "flow" && <FlowSlide {...p} />}
        {slide.key === "aging" && <AgingSlide events={p.outEvents} today={p.today} onOpenPay={p.onOpenPay} />}
        {slide.key === "bytype" && <ByTypeSlide events={p.outEvents} onOpenPay={p.onOpenPay} />}
        {slide.key === "top" && <TopSlide events={p.outEvents} today={p.today} onOpenPay={p.onOpenPay} />}
        {slide.key === "od" && <OdSlide cashNow={p.cashNow} od={p.od} />}
        {slide.key === "calendar" && <CalendarSlide series={p.series} buffer={p.buffer} onPickDay={p.onPickDay} />}
        {slide.key === "bridge" && <BridgeSlide series={p.series} />}
        {slide.key === "plan" && <PlanVsActualSlide company={p.company} />}
      </div>
      <div className="flex items-center justify-center gap-3 pb-3">
        <button type="button" onClick={() => go(idx - 1)} aria-label="สไลด์ก่อนหน้า"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
          <span className="rotate-180 inline-flex"><Icon value="i:chevron-right" size={16} /></span>
        </button>
        <div className="flex items-center gap-1.5">
          {SLIDES.map((s, i) => (
            <button key={s.key} type="button" onClick={() => go(i)} aria-label={s.label} title={s.label}
                    className={`h-2 rounded-full transition-all ${i === idx ? "w-5 bg-blue-600" : "w-2 bg-slate-300 hover:bg-slate-400"}`} />
          ))}
        </div>
        <button type="button" onClick={() => go(idx + 1)} aria-label="สไลด์ถัดไป"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
          <Icon value="i:chevron-right" size={16} />
        </button>
      </div>
    </div>
  );
}

function Legend({ items }: { items: { color: string; label: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1">
          {i.dashed
            ? <i className="w-4 border-t border-dashed inline-block" style={{ borderColor: i.color }} />
            : <i className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** แถบแนวนอน 1 แถว (ใช้สไลด์ 2-4) */
function HBar({ label, amount, max, color, sub, tag }: { label: string; amount: number; max: number; color: string; sub?: string; tag?: { text: string; color: string } }) {
  const w = max > 0 ? Math.max(1.5, (amount / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-center gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-sm text-slate-700 truncate" title={label}>{label}</p>
        {sub && <p className="text-[11px] text-slate-400 truncate">{sub}</p>}
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <div className="h-3.5 rounded" style={{ width: `${w * 0.7}%`, background: color }} />
        <span className="text-sm font-semibold tabular-nums text-slate-800 whitespace-nowrap">{THB(amount)}</span>
        {tag && <span className="text-[10.5px] px-1.5 py-0.5 rounded-full whitespace-nowrap" style={{ color: tag.color, background: `${tag.color}1a` }}>{tag.text}</span>}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-sm text-slate-400 text-center py-16">{text}</p>;
}

// ---------- 1 ----------
function FlowSlide(p: Parameters<typeof CashflowSlideCard>[0]) {
  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">เงินเข้า-ออก{p.unitLabel} · เงินคงเหลือ</h2>
        <Legend items={[
          { color: "#10b981", label: "เงินเข้า" }, { color: "#f43f5e", label: "เงินออก" }, { color: BASE, label: "เงินคงเหลือ" },
          ...(p.od && p.od.limit > 0 ? [{ color: "#7c3aed", label: "วงเงิน OD", dashed: true }] : []),
          ...(p.buffer > 0 ? [{ color: "#d97706", label: "เงินกันขั้นต่ำ", dashed: true }] : []),
        ]} />
      </div>
      <CashflowPeriodChart buckets={p.buckets} startBalance={p.series.startBalance}
        odHeadroom={p.od && p.od.limit > 0 ? p.od.headroom : null} buffer={p.buffer}
        picked={p.picked} onPick={p.onPickBucket} />
      <p className="text-[11px] text-slate-400 mt-1">
        กดแท่งเพื่อดูรายการของช่วงนั้น · จุดแดง = ช่วงที่เงินติดลบ · เส้นเริ่มที่ {THB(p.series.startBalance)} (ยอดในบัญชี + ค้างรับ − ค้างจ่ายจากก่อนวันนี้)
      </p>
    </>
  );
}

// ---------- 2 ----------
function AgingSlide({ events, today, onOpenPay }: { events: CashflowEvent[]; today: string; onOpenPay: () => void }) {
  const rows = useMemo(() => payableAging(events, today), [events, today]);
  const max = Math.max(0, ...rows.map((r) => r.amount));
  const late = rows.slice(1).reduce((s, r) => s + r.amount, 0);
  if (!max) return <Empty text="ไม่มียอดค้างจ่าย" />;
  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">ค้างจ่ายตามอายุ</h2>
        <span className="text-xs text-slate-500">เลยกำหนดแล้วรวม <b className="text-rose-600">{THB(late)}</b></span>
      </div>
      {rows.map((r) => <HBar key={r.key} label={r.label} sub={`${r.count} รายการ`} amount={r.amount} max={max} color={AGING_COLOR[r.tone]} />)}
      <button type="button" onClick={onOpenPay} className="mt-2 text-xs text-blue-700 hover:underline">ดูรายเจ้าหนี้ในแท็บต้องจ่าย →</button>
    </>
  );
}

// ---------- 3 ----------
function ByTypeSlide({ events, onOpenPay }: { events: CashflowEvent[]; onOpenPay: () => void }) {
  const rows = useMemo(() => totalsBySource(events, "out"), [events]);
  const max = Math.max(0, ...rows.map((r) => r.amount));
  const must = rows.filter((r) => !r.movable).reduce((s, r) => s + r.amount, 0);
  const movable = rows.filter((r) => r.movable).reduce((s, r) => s + r.amount, 0);
  if (!max) return <Empty text="ไม่มียอดต้องจ่าย" />;
  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">ต้องจ่ายแยกประเภท</h2>
        <span className="text-xs text-slate-500">
          <b style={{ color: MUST }}>ต้องจ่ายแน่ {THB(must)}</b> · <b style={{ color: "#b45309" }}>เลื่อนได้ {THB(movable)}</b>
        </span>
      </div>
      {rows.map((r) => (
        <HBar key={r.source} label={sourceLabel(r.source)} sub={`${r.count} รายการ`} amount={r.amount} max={max}
              color={r.movable ? MOVABLE : MUST}
              tag={r.movable ? { text: "เลื่อนได้", color: "#b45309" } : { text: "ต้องจ่ายแน่", color: MUST }} />
      ))}
      <p className="text-[11px] text-slate-400 mt-2">
        "เลื่อนได้" = เอกสารที่ต่อรองวันจ่ายได้ (ลากเลื่อนในกระดานเงินสด) · "ต้องจ่ายแน่" = งวดเงินกู้ เงินเดือน ดอกเบี้ย บัตร ที่รอไม่ได้
      </p>
      <button type="button" onClick={onOpenPay} className="mt-1 text-xs text-blue-700 hover:underline">ไปแท็บต้องจ่าย →</button>
    </>
  );
}

// ---------- 4 ----------
function TopSlide({ events, today, onOpenPay }: { events: CashflowEvent[]; today: string; onOpenPay: () => void }) {
  const rows = useMemo(() => topParties(events, 5, "out"), [events]);
  const max = Math.max(0, ...rows.map((r) => r.amount));
  if (!max) return <Empty text="ไม่มีเจ้าหนี้ค้าง" />;
  return (
    <>
      <h2 className="text-sm font-semibold text-slate-700 mb-2">เจ้าหนี้ใหญ่ 5 ราย</h2>
      {rows.map((r) => (
        <HBar key={r.party} label={r.party} amount={r.amount} max={max} color={sourceColor(r.source)}
              sub={`${sourceLabel(r.source)} · ${r.count} รายการ${r.oldest < today ? ` · ค้างตั้งแต่ ${formatDate(r.oldest)}` : ""}`} />
      ))}
      <button type="button" onClick={onOpenPay} className="mt-2 text-xs text-blue-700 hover:underline">ดูรายละเอียดเจ้าหนี้ในแท็บต้องจ่าย →</button>
    </>
  );
}

// ---------- 5 ----------
function OdSlide({ cashNow, od }: { cashNow: number | null; od: { limit: number; used: number; headroom: number } | null }) {
  if (!od || od.limit <= 0) {
    return <Empty text={od ? "ยังไม่มีวงเงิน OD ในระบบ" : "ดูวงเงิน OD ต้องมีสิทธิ์ดูหนี้ธนาคาร"} />;
  }
  const usedPct = Math.min(100, Math.max(0, (od.used / od.limit) * 100));
  return (
    <>
      <h2 className="text-sm font-semibold text-slate-700 mb-3">เงินคงเหลือเทียบวงเงิน OD</h2>
      <p className="text-xs text-slate-500 mb-1">วงเงิน OD รวม {THB(od.limit)}</p>
      <div className="flex h-7 rounded-lg overflow-hidden text-[11px] text-white font-medium">
        <div className="flex items-center px-2 whitespace-nowrap" style={{ width: `${usedPct}%`, background: MUST }}>ใช้ไป {THBShort(od.used)}</div>
        <div className="flex-1 flex items-center px-2 whitespace-nowrap" style={{ background: IN }}>เบิกได้ {THBShort(od.headroom)}</div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <p className="text-[11px] text-slate-500">เงินในบัญชีตอนนี้</p>
          <p className={`text-lg font-semibold tabular-nums ${cashNow === null ? "text-amber-600" : "text-slate-900"}`}>{cashNow === null ? "ยังไม่กรอก" : THB(cashNow)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <p className="text-[11px] text-slate-500">OD ยังเบิกได้</p>
          <p className="text-lg font-semibold tabular-nums text-emerald-700">{THB(od.headroom)}</p>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2.5">
          <p className="text-[11px] text-slate-500">เงินที่หยิบใช้ได้รวม</p>
          <p className="text-lg font-semibold tabular-nums text-slate-900">{cashNow === null ? `${THB(od.headroom)} + เงินในบัญชี` : THB(cashNow + od.headroom)}</p>
        </div>
      </div>
    </>
  );
}

// ---------- 6 ----------
function CalendarSlide({ series, buffer, onPickDay }: { series: CashflowSeries; buffer: number; onPickDay: (day: string) => void }) {
  const first = series.days[0]?.date;
  const [cursor, setCursor] = useState<Date>(() => (first ? new Date(`${first}T00:00:00`) : new Date()));
  const docs = useMemo(() => {
    const out: CalDoc[] = [];
    for (const d of series.days) {
      if (d.in > 0) out.push({ id: `${d.date}:in`, no: `+${THBShort(d.in)}`, date: d.date, color: IN, amount: d.in, title: `เงินเข้า ${THB(d.in)} — กดดูรายการ` });
      if (d.out > 0) out.push({ id: `${d.date}:out`, no: `−${THBShort(d.out)}`, date: d.date, color: MUST, amount: d.out, title: `เงินออก ${THB(d.out)} — กดดูรายการ` });
      if ((d.in > 0 || d.out > 0) && d.balance < Math.max(0, buffer)) {
        out.push({ id: `${d.date}:low`, no: `เหลือ ${THBShort(d.balance)}`, date: d.date, color: d.balance < 0 ? "#991b1b" : "#d97706",
                   title: d.balance < 0 ? "เงินติดลบ" : "ต่ำกว่าเงินกันขั้นต่ำ" });
      }
    }
    return out;
  }, [series, buffer]);
  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">ปฏิทินเงินเข้า-ออก</h2>
        <Legend items={[{ color: IN, label: "เงินเข้า" }, { color: MUST, label: "เงินออก" }, { color: "#d97706", label: "เหลือต่ำกว่าเงินกัน / ติดลบ" }]} />
      </div>
      <DocCalendar docs={docs} cursor={cursor} onCursor={setCursor} unit="รายการ"
                   onPick={(id) => onPickDay(id.slice(0, 10))}
                   hint="กดยอดในวัน = ดูรายการของวันนั้น · อยากลากเลื่อนวันจ่าย ไปที่กระดานเงินสด" />
    </>
  );
}

// ---------- 7 ----------
function BridgeSlide({ series }: { series: CashflowSeries }) {
  const steps = useMemo(() => bridgeSteps(series), [series]);
  const label = (s: (typeof steps)[number]) => (s.source ? sourceLabel(s.source) : s.label);
  const color = (s: (typeof steps)[number]) =>
    s.kind === "in" ? IN : s.kind === "out" ? (s.movable ? MOVABLE : MUST) : s.amount < 0 ? "#991b1b" : BASE;

  // คำนวณจุดบน-ล่างของแต่ละแท่ง (แท่งลอยแบบน้ำตก)
  let acc = 0;
  const bars = steps.map((s) => {
    let a: number, b: number;
    if (s.kind === "start" || s.kind === "end") { a = 0; b = s.amount; acc = s.amount; }
    else { a = acc; b = acc + s.amount; acc = b; }
    return { s, top: Math.max(a, b), bottom: Math.min(a, b) };
  });
  const hi = Math.max(0, ...bars.map((b) => b.top)), lo = Math.min(0, ...bars.map((b) => b.bottom));
  const W = 900, H = 230, T = 22, B = 34, slot = W / bars.length;
  const y = (v: number) => T + ((hi - v) / (hi - lo || 1)) * (H - T - B);

  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">สะพานเงิน: จากเงินต้นช่วงถึงปลายช่วง</h2>
        <Legend items={[{ color: BASE, label: "ยอดคงเหลือ" }, { color: IN, label: "รับเข้า" }, { color: MUST, label: "ต้องจ่ายแน่" }, { color: MOVABLE, label: "เลื่อนได้" }]} />
      </div>
      {/* จอกว้าง: กราฟน้ำตก */}
      <div className="hidden sm:block">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }} role="img" aria-label="สะพานเงินจากเงินต้นช่วงถึงปลายช่วง">
          <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeWidth={1} />
          {bars.map(({ s, top, bottom }, i) => (
            <g key={s.key}>
              <title>{`${label(s)}: ${THB(s.amount)}`}</title>
              <rect x={slot * i + slot * 0.18} y={y(top)} width={slot * 0.64} height={Math.max(2, y(bottom) - y(top))} rx={3} fill={color(s)} />
              <text x={slot * i + slot / 2} y={y(top) - 6} textAnchor="middle" fontSize={11} fill="#334155" fontWeight={600}>{THBShort(s.amount)}</text>
              <text x={slot * i + slot / 2} y={H - 12} textAnchor="middle" fontSize={11} fill="#64748b">{label(s)}</text>
            </g>
          ))}
        </svg>
      </div>
      {/* มือถือ: รายการเรียงลงมา */}
      <div className="sm:hidden divide-y divide-slate-100">
        {steps.map((s) => (
          <div key={s.key} className="flex items-center justify-between py-2 text-sm">
            <span className="flex items-center gap-2 min-w-0"><i className="w-2.5 h-2.5 rounded-sm inline-block shrink-0" style={{ background: color(s) }} /><span className="truncate">{label(s)}</span></span>
            <span className={`tabular-nums font-semibold ${s.kind === "end" || s.kind === "start" ? "text-slate-900" : s.amount < 0 ? "text-rose-600" : "text-emerald-600"}`}>
              {s.kind === "in" ? "+" : ""}{THB(s.amount)}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 mt-1">เงินต้นช่วง = ยอดในบัญชี + ค้างรับ − ค้างจ่ายจากก่อนวันนี้ (เหมือนจุดเริ่มของกราฟสไลด์ 1)</p>
    </>
  );
}
