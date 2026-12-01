"use client";

/**
 * 🗓 ไทม์ไลน์ช่วงเวลา (ของกลาง) — แถว × วัน · ของที่กินเวลาหลายวันวางเป็นแถบยาว (เช่น โปรโมชัน · ชุดปกโปร · ช่วงลา · ช่วงผลิต)
 * --------------------------------------------------------------------------
 * สร้าง 2026-12-01 สำหรับศูนย์โปรโมชันทุกร้าน (/master/promotions) · ค้นทะเบียนแล้ว: ปฏิทินเอกสาร (DocCalendar) / ปฏิทินลากวาง (ScheduleBoard)
 *   วางของได้ทีละ "วันเดียว" → ช่วงหลายวันต้องใช้ตัวนี้
 * - แถบที่เวลาซ้อนกันในแถวเดียว แตกเป็นชั้นอัตโนมัติ (ไม่ทับกัน) · แถบเกินขอบหน้าต่างโชว์ปลายตัด (‹ ›)
 * - เส้นวันนี้ · หัววันหยุดเสาร์-อาทิตย์จาง · จอแคบเลื่อนซ้าย-ขวาได้ (ช่องวันกว้างอย่างน้อย minDayPx)
 * - กดแถบ = onBarClick · ชี้ = title (ข้อความเต็ม)
 * ห้ามใช้: งานที่เป็นวันเดียว (ใช้ DocCalendar) · ต้องลากวางตั้งวัน (ใช้ ScheduleBoard)
 */
import { useEffect, useMemo, useRef } from "react";

export type TimelineTone = "violet" | "orange" | "sky" | "emerald" | "pink" | "slate" | "amber" | "rose";
export type TimelineBar = {
  id: string; label: string; title?: string;
  /** ISO หรือ ms · null = ไม่มีจุดเริ่ม/จบ (ยาวเลยขอบ) */
  start: string | number | null; end: string | number | null;
  tone?: TimelineTone; dashed?: boolean; muted?: boolean;
  /** ป้ายเตือนเล็กท้ายชื่อ เช่น "ทับ" "ต่ำกว่าทุน" */
  flag?: { text: string; tone: "warn" | "danger" } | null;
};
export type TimelineRow = { key: string; label: React.ReactNode; bars: TimelineBar[] };

const TONE: Record<TimelineTone, string> = {
  violet: "bg-violet-100 text-violet-800 border-violet-300", orange: "bg-orange-100 text-orange-800 border-orange-300",
  sky: "bg-sky-100 text-sky-800 border-sky-300", emerald: "bg-emerald-100 text-emerald-800 border-emerald-300",
  pink: "bg-pink-100 text-pink-800 border-pink-300", slate: "bg-slate-100 text-slate-700 border-slate-300",
  amber: "bg-amber-100 text-amber-800 border-amber-300", rose: "bg-rose-100 text-rose-800 border-rose-300",
};
const DAY = 86400_000;
const toMs = (v: string | number | null) => (v == null ? null : typeof v === "number" ? v : Date.parse(v));
const TH_DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/** แบ่งแถบเป็นชั้น (lane) ไม่ให้ทับกัน — pure (เทสต์ได้) */
export function laneBars<T extends { s: number; e: number }>(bars: T[]): (T & { lane: number })[] {
  const ends: number[] = [];
  return [...bars].sort((a, b) => a.s - b.s || b.e - a.e).map((b) => {
    let lane = ends.findIndex((e) => e <= b.s);
    if (lane < 0) { lane = ends.length; ends.push(b.e); } else ends[lane] = b.e;
    return { ...b, lane };
  });
}

export function PeriodTimeline({
  startMs, days, rows, nowMs = Date.now(), tzOffsetMin = 420, onBarClick, labelWidth = 104, minDayPx = 30, emptyText = "ไม่มีรายการในช่วงนี้",
}: {
  /** เที่ยงคืนของวันแรก (ms ตามเวลาท้องถิ่นที่ใช้ — ค่าเริ่มไทย) */
  startMs: number; days: number; rows: TimelineRow[]; nowMs?: number; tzOffsetMin?: number;
  onBarClick?: (bar: TimelineBar, row: TimelineRow) => void; labelWidth?: number; minDayPx?: number; emptyText?: string;
}) {
  const endMs = startMs + days * DAY;
  const dayList = useMemo(() => Array.from({ length: days }, (_, i) => new Date(startMs + i * DAY + tzOffsetMin * 60_000)), [startMs, days, tzOffsetMin]);
  const pct = (ms: number) => ((Math.min(Math.max(ms, startMs), endMs) - startMs) / (endMs - startMs)) * 100;
  const nowPct = nowMs >= startMs && nowMs <= endMs ? pct(nowMs) : null;
  const laid = useMemo(() => rows.map((r) => {
    const bars = r.bars.map((b) => ({ b, s: toMs(b.start) ?? -Infinity, e: toMs(b.end) ?? Infinity }))
      .filter((x) => x.e > startMs && x.s < endMs);
    const lanes = laneBars(bars);
    return { row: r, bars: lanes, laneCount: Math.max(1, ...lanes.map((l) => l.lane + 1)) };
  }).filter((r) => r.bars.length), [rows, startMs, endMs]);
  // จอแคบ (เลื่อนซ้าย-ขวา): เปิดมาเลื่อนให้เห็น "วันนี้" เลย (เหลือ 1 วันก่อนหน้า)
  const boxRef = useRef<HTMLDivElement>(null);
  const todayIdx = nowMs >= startMs && nowMs <= endMs ? Math.floor((nowMs - startMs) / DAY) : -1;
  useEffect(() => {
    const el = boxRef.current; if (!el || todayIdx < 0) return;
    let done = false;
    const go = () => {
      if (done || el.scrollWidth <= el.clientWidth + 2) return;
      done = true; el.scrollLeft = Math.max(0, (todayIdx - 1) * ((el.scrollWidth - labelWidth) / days));
    };
    go();
    // จอหมุน/ขนาดเปลี่ยนหลังเปิด (ยังไม่เคยเลื่อน) → เลื่อนตอนที่เริ่มล้นจอครั้งแรก
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(go) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [startMs, days, labelWidth, todayIdx]);

  return (
    <div ref={boxRef} className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <div style={{ minWidth: labelWidth + days * minDayPx }}>
        <div className="flex border-b border-slate-100 text-[11px] text-slate-500">
          <div style={{ width: labelWidth }} className="sticky left-0 z-10 shrink-0 bg-white" />
          <div className="relative grid flex-1" style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}>
            {dayList.map((d, i) => {
              const dow = d.getUTCDay(); const isToday = nowMs >= startMs + i * DAY && nowMs < startMs + (i + 1) * DAY;
              return (
                <div key={i} className={`py-1 text-center ${dow === 0 || dow === 6 ? "bg-slate-50" : ""} ${isToday ? "font-semibold text-blue-700" : ""}`}>
                  <div>{d.getUTCDate()}</div><div className="text-[10px] opacity-70">{TH_DOW[dow]}</div>
                </div>
              );
            })}
          </div>
        </div>
        {!laid.length && <div className="px-3 py-6 text-center text-sm text-slate-400">{emptyText}</div>}
        {laid.map(({ row, bars, laneCount }) => (
          <div key={row.key} className="flex border-b border-slate-100 last:border-0">
            <div style={{ width: labelWidth }} className="sticky left-0 z-10 flex shrink-0 items-start border-r border-slate-100 bg-white px-2 py-1.5 text-xs">{row.label}</div>
            <div className="relative flex-1" style={{ height: laneCount * 26 + 8 }}>
              {nowPct != null && <div className="absolute inset-y-0 w-px bg-blue-400/70" style={{ left: `${nowPct}%` }} aria-hidden />}
              {bars.map(({ b, s, e, lane }) => {
                const left = pct(s), width = Math.min(Math.max(pct(e) - left, 100 / days), 100 - left);   // ของสั้นกว่า 1 วัน (เช่น Flash Sale 2 ชม.) กว้าง 1 วัน ให้อ่านชื่อได้
                const cutL = s < startMs, cutR = e > endMs;
                return (
                  <button key={b.id} type="button" title={b.title ?? b.label} onClick={onBarClick ? () => onBarClick(b, row) : undefined}
                    className={`absolute flex h-[22px] items-center gap-1 overflow-hidden whitespace-nowrap rounded-md border px-1.5 text-left text-[11px] leading-none ${TONE[b.tone ?? "slate"]} ${b.dashed ? "border-dashed bg-transparent" : ""} ${b.muted ? "opacity-50" : ""} ${onBarClick ? "cursor-pointer hover:brightness-95" : "cursor-default"}`}
                    style={{ left: `${left}%`, width: `${width}%`, top: 4 + lane * 26 }}>
                    {cutL && <span aria-hidden>‹</span>}
                    <span className="truncate">{b.label}</span>
                    {b.flag && <span className={`shrink-0 rounded px-1 text-[10px] ${b.flag.tone === "danger" ? "bg-rose-600 text-white" : "bg-amber-500 text-white"}`}>{b.flag.text}</span>}
                    {cutR && <span aria-hidden className="ml-auto">›</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
