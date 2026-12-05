"use client";

/**
 * 📊 กราฟกลาง (ของกลาง · SVG ล้วน ไม่ต้องลง library) — เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 2.5)
 *   LineCompareChart  เส้น 2 ชุด เทียบช่วงนี้ vs ช่วงก่อน (เช่น เดือนนี้ vs เดือนก่อน วันต่อวัน)
 *   StackedBarChart   แท่งซ้อนหลายชุด (เช่น ยอดรายวันแยกช่องทาง) · กดแท่ง/ชุด = onPick
 *   HBarChart         แท่งแนวนอนเรียงอันดับ (เช่น สินค้าขายดี 10 อันดับ) · กดแท่ง = onPick
 *   DonutChart        โดนัทสัดส่วน (เช่น สัดส่วนช่องทาง · จับคู่แล้ว vs ยังไม่จับคู่) · กดชิ้น = onPick
 * ทุกตัว: ชี้/แตะ = กล่องบอกค่า · ไม่มีข้อมูล = ข้อความว่าง · playKey เปลี่ยน = เล่นแอนิเมชันเข้า (ใช้คู่ CountUp)
 * ใช้ที่: /master/platform-sales · /master/platform-dashboard (session แดชบอร์ด)
 * กราฟแท่งชุดเดียวแบบง่าย → components/bar-chart (SimpleBarChart) · แท่ง+เส้นเฉลี่ยรายชั่วโมง → components/charts/bar-line-chart
 */
import { useState } from "react";

export type ChartSeries = { key: string; label: string; color: string };
const fmtDefault = (v: number) => Math.round(v).toLocaleString("th-TH");

/** ปัดค่าบนสุดของแกนให้สวย (1, 2, 5 × 10^n) */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
const shortNum = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M` : v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k` : String(Math.round(v)));
const Empty = ({ text }: { text: string }) => <p className="py-8 text-center text-sm text-slate-400">{text}</p>;

function Legend({ items, active, onPick }: { items: { key: string; label: string; color: string; dashed?: boolean }[]; active?: string | null; onPick?: (key: string) => void }) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
      {items.map((s) => (
        <button key={s.key} type="button" disabled={!onPick} onClick={() => onPick?.(s.key)}
          className={`inline-flex items-center gap-1 rounded px-1 ${onPick ? "hover:bg-slate-100" : "cursor-default"} ${active && active !== s.key ? "opacity-40" : ""}`}>
          <span className="inline-block h-2 w-3 rounded-sm" style={s.dashed ? { borderTop: `2px dashed ${s.color}`, height: 0 } : { background: s.color }} />
          {s.label}
        </button>
      ))}
    </div>
  );
}

// ── เส้นเทียบ 2 ช่วง ─────────────────────────────────────────────
export type LinePoint = { key: string; label: string; cur: number | null; prev: number | null };
export function LineCompareChart({ data, curLabel = "ช่วงนี้", prevLabel = "ช่วงก่อน", format = fmtDefault, height = 200, color = "#2563eb", prevColor = "#94a3b8", playKey, emptyText = "ยังไม่มีข้อมูล" }: {
  data: LinePoint[]; curLabel?: string; prevLabel?: string; format?: (v: number) => string; height?: number; color?: string; prevColor?: string; playKey?: string; emptyText?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <Empty text={emptyText} />;
  const W = 900, H = height, L = 48, R = 12, T = 12, B = 26;
  const top = niceMax(Math.max(0, ...data.map((d) => Math.max(d.cur ?? 0, d.prev ?? 0))));
  const x = (i: number) => L + (data.length === 1 ? (W - L - R) / 2 : (i / (data.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const path = (k: "cur" | "prev") => {
    let d = ""; let pen = false;
    data.forEach((p, i) => { const v = p[k]; if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `; pen = true; });
    return d;
  };
  const every = Math.max(1, Math.ceil(data.length / 12));
  const h = hover != null ? data[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }} role="img" aria-label={`${curLabel} เทียบ ${prevLabel}`} onMouseLeave={() => setHover(null)}>
        {[top, top / 2, 0].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{shortNum(v)}</text></g>)}
        <path d={path("prev")} fill="none" stroke={prevColor} strokeWidth="2" strokeDasharray="5 4" />
        <path key={playKey} d={path("cur")} fill="none" stroke={color} strokeWidth="2.5" pathLength={1} strokeDasharray="1" className="motion-safe:animate-[chartDraw_.9s_ease-out_both]" />
        {data.map((p, i) => (
          <g key={p.key}>
            {i % every === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#94a3b8">{p.label}</text>}
            <rect x={x(i) - (W - L - R) / data.length / 2} y={T} width={(W - L - R) / data.length} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
            {hover === i && <><line x1={x(i)} x2={x(i)} y1={T} y2={H - B} stroke="#cbd5e1" />{p.cur != null && <circle cx={x(i)} cy={y(p.cur)} r="4" fill={color} />}{p.prev != null && <circle cx={x(i)} cy={y(p.prev)} r="3.5" fill={prevColor} />}</>}
          </g>
        ))}
      </svg>
      <style>{"@keyframes chartDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}"}</style>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs shadow" style={{ left: `${Math.min(80, (x(hover!) / W) * 100)}%` }}>
          <div className="font-medium text-slate-700">{h.label}</div>
          <div style={{ color }}>{curLabel}: {h.cur == null ? "—" : format(h.cur)}</div>
          <div className="text-slate-500">{prevLabel}: {h.prev == null ? "—" : format(h.prev)}</div>
        </div>
      )}
      <Legend items={[{ key: "cur", label: curLabel, color }, { key: "prev", label: prevLabel, color: prevColor, dashed: true }]} />
    </div>
  );
}

// ── แท่งซ้อน ─────────────────────────────────────────────────────
export type StackDatum = { key: string; label: string; values: Record<string, number> };
export function StackedBarChart({ data, series, format = fmtDefault, height = 200, onPick, onPickSeries, activeSeries, playKey, emptyText = "ยังไม่มีข้อมูล" }: {
  data: StackDatum[]; series: ChartSeries[]; format?: (v: number) => string; height?: number;
  /** กดแท่ง (เช่น เปิดวันนั้น) */ onPick?: (key: string) => void;
  /** กดชุดในคำอธิบาย (เช่น กรองช่องทาง) */ onPickSeries?: (key: string) => void; activeSeries?: string | null;
  playKey?: string; emptyText?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length || !series.length) return <Empty text={emptyText} />;
  const W = 900, H = height, L = 48, R = 12, T = 12, B = 26;
  const total = (d: StackDatum) => series.reduce((s, x) => s + (d.values[x.key] ?? 0), 0);
  const top = niceMax(Math.max(0, ...data.map(total)));
  const slot = (W - L - R) / data.length;
  const bw = Math.max(3, Math.min(30, slot * 0.7));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const every = Math.max(1, Math.ceil(data.length / 12));
  const h = hover != null ? data[hover] : null;
  return (
    <div className="relative">
      <svg key={playKey} viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: H }} role="img" aria-label="กราฟแท่งซ้อน" onMouseLeave={() => setHover(null)}>
        {[top, top / 2, 0].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e2e8f0" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#94a3b8">{shortNum(v)}</text></g>)}
        {data.map((d, i) => {
          let acc = 0; const cx = L + slot * i + slot / 2;
          return (
            <g key={d.key} className={onPick ? "cursor-pointer" : ""} onClick={() => onPick?.(d.key)} onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)}
              style={{ transformOrigin: `${cx}px ${H - B}px`, animation: playKey ? `chartGrow .5s ease-out ${Math.min(i * 15, 400)}ms both` : undefined }}>
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill={hover === i ? "#f1f5f9" : "transparent"} />
              {series.map((s) => {
                const v = d.values[s.key] ?? 0; if (v <= 0) return null;
                const y0 = y(acc), y1 = y(acc + v); acc += v;
                return <rect key={s.key} x={cx - bw / 2} y={y1} width={bw} height={Math.max(0.5, y0 - y1)} fill={s.color} opacity={activeSeries && activeSeries !== s.key ? 0.25 : 1} />;
              })}
              {i % every === 0 && <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="#94a3b8">{d.label}</text>}
            </g>
          );
        })}
      </svg>
      <style>{"@keyframes chartGrow{from{transform:scaleY(0)}to{transform:scaleY(1)}}"}</style>
      {h && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs shadow" style={{ left: `${Math.min(78, ((hover! + 0.5) / data.length) * 100)}%` }}>
          <div className="font-medium text-slate-700">{h.label} · {format(total(h))}</div>
          {series.filter((s) => (h.values[s.key] ?? 0) > 0).map((s) => <div key={s.key} style={{ color: s.color }}>{s.label}: {format(h.values[s.key])}</div>)}
        </div>
      )}
      <Legend items={series} active={activeSeries} onPick={onPickSeries} />
    </div>
  );
}

// ── แท่งแนวนอน (อันดับ) ──────────────────────────────────────────
export type HBarDatum = { key: string; label: string; value: number; hint?: string; color?: string };
export function HBarChart({ data, format = fmtDefault, onPick, activeKey, color = "#3b82f6", playKey, emptyText = "ยังไม่มีข้อมูล" }: {
  data: HBarDatum[]; format?: (v: number) => string; onPick?: (key: string) => void; activeKey?: string | null; color?: string; playKey?: string; emptyText?: string;
}) {
  if (!data.length) return <Empty text={emptyText} />;
  const max = Math.max(...data.map((d) => d.value), 0) || 1;
  return (
    <div key={playKey} className="space-y-1">
      {data.map((d, i) => (
        <button key={d.key} type="button" disabled={!onPick} onClick={() => onPick?.(d.key)} title={d.hint ?? d.label}
          className={`group flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs ${onPick ? "hover:bg-slate-50" : "cursor-default"} ${activeKey && activeKey !== d.key ? "opacity-40" : ""}`}>
          <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{i + 1}</span>
          <span className="w-32 shrink-0 truncate text-slate-700 sm:w-44">{d.label}</span>
          <span className="relative h-4 flex-1 overflow-hidden rounded bg-slate-100">
            <span className="absolute inset-y-0 left-0 rounded motion-safe:animate-[chartGrowX_.6s_ease-out_both]" style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? color, animationDelay: `${i * 40}ms` }} />
          </span>
          <span className="w-20 shrink-0 text-right tabular-nums text-slate-700">{format(d.value)}</span>
        </button>
      ))}
      <style>{"@keyframes chartGrowX{from{transform:scaleX(0);transform-origin:left}to{transform:scaleX(1);transform-origin:left}}"}</style>
    </div>
  );
}

// ── โดนัท ────────────────────────────────────────────────────────
export type DonutDatum = { key: string; label: string; value: number; color: string };
export function DonutChart({ data, format = fmtDefault, size = 150, center, onPick, activeKey, playKey, emptyText = "ยังไม่มีข้อมูล" }: {
  data: DonutDatum[]; format?: (v: number) => string; size?: number; center?: React.ReactNode; onPick?: (key: string) => void; activeKey?: string | null; playKey?: string; emptyText?: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0);
  if (!total) return <Empty text={emptyText} />;
  const r = 42, c = 2 * Math.PI * r;
  let acc = 0;
  const h = data.find((d) => d.key === hover);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg key={playKey} viewBox="0 0 100 100" className="h-full w-full -rotate-90 motion-safe:animate-[chartSpin_.7s_ease-out_both]" role="img" aria-label="กราฟสัดส่วน" onMouseLeave={() => setHover(null)}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="#f1f5f9" strokeWidth="14" />
          {data.filter((d) => d.value > 0).map((d) => {
            const len = (d.value / total) * c; const off = acc; acc += len;
            return <circle key={d.key} cx="50" cy="50" r={r} fill="none" stroke={d.color} strokeWidth={hover === d.key ? 17 : 14} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-off}
              opacity={activeKey && activeKey !== d.key ? 0.3 : 1} className={onPick ? "cursor-pointer" : ""} onClick={() => onPick?.(d.key)} onMouseEnter={() => setHover(d.key)} onTouchStart={() => setHover(d.key)} />;
          })}
        </svg>
        <style>{"@keyframes chartSpin{from{opacity:0;transform:rotate(-180deg) scale(.8)}to{opacity:1;transform:rotate(-90deg)}}"}</style>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-xs leading-tight">
          {h ? <><span className="font-semibold text-slate-800">{((h.value / total) * 100).toFixed(1)}%</span><span className="max-w-[70%] truncate text-slate-500">{h.label}</span></> : center}
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 text-xs">
        {data.map((d) => (
          <button key={d.key} type="button" disabled={!onPick} onClick={() => onPick?.(d.key)} onMouseEnter={() => setHover(d.key)} onMouseLeave={() => setHover(null)}
            className={`flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left ${onPick ? "hover:bg-slate-50" : "cursor-default"} ${activeKey && activeKey !== d.key ? "opacity-40" : ""}`}>
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="min-w-0 flex-1 truncate text-slate-700">{d.label}</span>
            <span className="tabular-nums text-slate-500">{format(d.value)} · {((d.value / total) * 100).toFixed(0)}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}
