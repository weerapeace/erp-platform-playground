"use client";

/**
 * LineCompareChart (ของกลาง) — เส้นเทียบหลายชุดบนแกน x เดียวกัน เช่น "ยอดรายวันเดือนนี้ซ้อนเดือนก่อน" (SVG ล้วน)
 *   ใช้: แดชบอร์ดช่องทางขาย (ข้อ 1.3 กราฟ 1) · หน้าสินค้าที่ขายได้ (ข้อ 2.5)
 *
 *   <LineCompareChart format={(v) => `฿${v}`} series={[
 *     { label: "ธ.ค.", color: "#7c3aed", points: [{ x: "1", y: 9800, hint: "12 ออเดอร์" }, …] },
 *     { label: "พ.ย.", color: "#94a3b8", dashed: true, points: [...] },
 *   ]} />
 *
 * - แกน x = ป้ายของชุดที่ยาวที่สุด (เดือนก่อนยาวกว่าเดือนนี้ได้) · ชี้/แตะ = เส้นตั้ง + กล่องบอกค่าทุกเส้นที่จุดนั้น (ยอด + hint)
 * - เส้นค่อย ๆ วาดตอนแสดงครั้งแรก (เคารพ prefers-reduced-motion)
 * ห้ามใช้เมื่อ: ชุดคนละหน่วย (แกนเดียว) · แท่ง+เส้น → BarLineChart
 */
import { useState } from "react";
import { AXIS, ChartTip, niceMax, useChartBox } from "./shared";

export type LinePoint = { x: string; y: number; hint?: string };
export type LineSeries = { label: string; color: string; points: LinePoint[]; dashed?: boolean };

export function LineCompareChart({ series, format = (v) => String(Math.round(v)), height = 210, emptyText = "ยังไม่มีข้อมูล", ariaLabel = "กราฟเส้น", xLabel = (x) => x }: {
  series: LineSeries[];
  format?: (v: number) => string;
  height?: number;
  emptyText?: string;
  ariaLabel?: string;
  /** ป้ายในกล่องบอกค่า (เช่น "วันที่ 5") */
  xLabel?: (x: string) => string;
}) {
  const { ref, w, grown } = useChartBox();
  const [hover, setHover] = useState<number | null>(null);
  const longest = series.reduce<LinePoint[]>((a, s) => (s.points.length > a.length ? s.points : a), []);
  const all = series.flatMap((s) => s.points.map((p) => p.y));
  if (!longest.length || !all.some((v) => v > 0)) return <div ref={ref}><p className="py-8 text-center text-sm text-slate-400">{emptyText}</p></div>;

  const H = height, L = 52, R = 10, T = 10, B = 24;
  const n = longest.length;
  const top = niceMax(Math.max(...all, 0));
  const step = n > 1 ? (w - L - R) / (n - 1) : 0;
  const x = (i: number) => (n > 1 ? L + step * i : (L + w - R) / 2);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const every = Math.max(1, Math.ceil(n / Math.max(4, Math.floor((w - L) / 40))));
  const onMove = (clientX: number, rect: DOMRect) => {
    const i = Math.round((clientX - rect.left - L) / (step || 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={ariaLabel} className="block max-w-full touch-pan-y"
        onMouseMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
        onTouchStart={(e) => onMove(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}>
        {[top, top / 2, 0].map((v) => (
          <g key={v}>
            <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? AXIS.base : AXIS.grid} strokeWidth={v === 0 ? 1 : 0.75} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill={AXIS.text}>{format(v)}</text>
          </g>
        ))}
        {longest.map((p, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 7} textAnchor="middle" fontSize={11} fill={AXIS.text}>{p.x}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#cbd5e1" strokeDasharray="3 3" />}
        {[...series].reverse().map((s) => {
          const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join("");
          return (
            <g key={s.label}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" pathLength={1}
                strokeDasharray={s.dashed ? undefined : 1} strokeDashoffset={s.dashed || grown ? 0 : 1}
                style={s.dashed ? { strokeDasharray: "0.012 0.01" } : undefined}
                className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none" />
              {hover != null && s.points[hover] && <circle cx={x(hover)} cy={y(s.points[hover].y)} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />}
              {!s.dashed && s.points.length > 0 && hover == null && (
                <circle cx={x(s.points.length - 1)} cy={y(s.points[s.points.length - 1].y)} r={3.5} fill={s.color} stroke="#fff" strokeWidth={2} />
              )}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <ChartTip title={xLabel(longest[hover].x)} rows={series.filter((s) => s.points[hover]).map((s) => ({
          color: s.color, line: true, label: s.label, value: `${format(s.points[hover].y)}${s.points[hover].hint ? ` · ${s.points[hover].hint}` : ""}`,
        }))} />
      )}
    </div>
  );
}
