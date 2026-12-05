"use client";

/**
 * BarLineChart (ของกลาง) — แท่ง 1 ชุด + เส้นได้หลายเส้น บนแกนเดียวกัน (SVG ล้วน · ไม่ต้องลง library)
 *   ใช้ครั้งแรก: แดชบอร์ดช่องทางขาย "ยอดรายชั่วโมงเทียบค่าเฉลี่ย" (แท่ง = วันนี้ · เส้น = เฉลี่ย 7/30 วัน) — สเปกช่องทางขาย ข้อ 1.3
 *
 *   <BarLineChart labels={["0","1",…]} bars={{ label: "วันนี้", color: "#8b5cf6", values }}
 *     lines={[{ label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: avg7 }, { label: "เฉลี่ย 30 วัน", color: "#94a3b8", values: avg30, dashed: true }]}
 *     format={(v) => `฿${v}`} />
 *
 * - กว้างตามกล่องจริง · ป้ายแกนล่างเว้นระยะอัตโนมัติ · ชี้/แตะช่อง = กล่องบอกค่าทุกชุด · ค่า null ในเส้น = เว้นช่วงนั้น
 * ห้ามใช้เมื่อ: 2 ชุดคนละหน่วย (บาท vs ชิ้น) — แกนเดียว ให้แยกกราฟ · แท่งชุดเดียวเฉย ๆ → SimpleBarChart · เส้นเทียบ 2 ช่วง → LineCompareChart
 */
import { useState } from "react";
import { AXIS, ChartTip, niceMax, useChartBox } from "./shared";

export type BarLineSeries = { label: string; color: string; values: (number | null)[]; dashed?: boolean };

export function BarLineChart({ labels, bars, lines = [], format = (v) => String(Math.round(v)), height = 200, emptyText = "ยังไม่มีข้อมูล", ariaLabel = "กราฟ", labelEvery, onPick }: {
  labels: string[];
  bars?: BarLineSeries | null;
  lines?: BarLineSeries[];
  format?: (v: number) => string;
  height?: number;
  emptyText?: string;
  ariaLabel?: string;
  /** โชว์ป้ายแกนล่างทุก ๆ กี่ช่อง (ไม่ส่ง = อัตโนมัติ) */
  labelEvery?: number;
  /** แตะช่อง → ส่ง index กลับ */
  onPick?: (index: number) => void;
}) {
  const { ref, w, grown } = useChartBox();
  const [hover, setHover] = useState<number | null>(null);
  const all = [...(bars?.values ?? []), ...lines.flatMap((l) => l.values)].filter((v): v is number => v != null);
  if (!labels.length || !all.some((v) => v > 0)) return <div ref={ref}><p className="py-8 text-center text-sm text-slate-400">{emptyText}</p></div>;

  const H = height, L = 52, R = 8, T = 10, B = 24;
  const top = niceMax(Math.max(...all, 0));
  const slot = (w - L - R) / labels.length;
  const bw = Math.max(2, Math.min(24, slot * 0.62));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const every = labelEvery ?? Math.max(1, Math.ceil(labels.length / Math.max(4, Math.floor((w - L) / 46))));
  const cx = (i: number) => L + slot * i + slot / 2;
  const path = (vals: (number | null)[]) => {
    let d = "", pen = false;
    vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${cx(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={ariaLabel} className="block max-w-full">
        {[top, top / 2, 0].map((v) => (
          <g key={v}>
            <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? AXIS.base : AXIS.grid} strokeWidth={v === 0 ? 1 : 0.75} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill={AXIS.text}>{format(v)}</text>
          </g>
        ))}
        {labels.map((lb, i) => {
          const v = bars?.values[i] ?? 0;
          const hgt = Math.max(v > 0 ? 2 : 0, H - B - y(v));
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onClick={() => { setHover(i); onPick?.(i); }} style={{ cursor: "pointer" }}>
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill={hover === i ? "#f1f5f9" : "transparent"} />
              {bars && v > 0 && (
                <rect x={cx(i) - bw / 2} y={grown ? H - B - hgt : H - B} width={bw} height={grown ? hgt : 0} rx={2} fill={bars.color}
                  className="transition-all duration-700 ease-out motion-reduce:transition-none" />
              )}
              {i % every === 0 && <text x={cx(i)} y={H - 7} textAnchor="middle" fontSize={11} fill={AXIS.text}>{lb}</text>}
            </g>
          );
        })}
        {lines.map((l) => (
          <path key={l.label} d={path(l.values)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            strokeDasharray={l.dashed ? "5 4" : undefined} pointerEvents="none" />
        ))}
      </svg>
      {hover != null && (
        <ChartTip title={labels[hover]} rows={[
          ...(bars ? [{ color: bars.color, label: bars.label, value: format(bars.values[hover] ?? 0) }] : []),
          ...lines.filter((l) => l.values[hover] != null).map((l) => ({ color: l.color, line: true, label: l.label, value: format(l.values[hover] as number) })),
        ]} />
      )}
    </div>
  );
}
