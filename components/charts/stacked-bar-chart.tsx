"use client";

/**
 * StackedBarChart (ของกลาง) — แท่งตั้งซ้อนหลายชุด เช่น "ยอดรายวันแยกช่องทาง" (SVG ล้วน)
 *   ใช้: แดชบอร์ดช่องทางขาย (ข้อ 1.3 กราฟ 2) · หน้าสินค้าที่ขายได้ (ข้อ 2.5)
 *
 *   <StackedBarChart categories={[{ key: "2026-12-01", label: "1 ธ.ค." }, …]}
 *     series={[{ key: "shopee", label: "Shopee", color: "#ee4d2d", values: [6000, …] }, …]} format={(v) => `฿${v}`} />
 *
 * - ชี้/แตะแท่ง = กล่องบอกค่าทุกชุด + รวม · onBarClick(categoryKey) ถ้าอยากเปิดรายละเอียด
 * - ตัวสลับ วัน/สัปดาห์ · ฿/ออเดอร์ ทำนอกกราฟ (ส่งข้อมูลชุดใหม่เข้ามา)
 * ห้ามใช้เมื่อ: ชุดเยอะเกิน 8 สี (รวมเป็น "อื่น ๆ" ก่อน) · สัดส่วนของทั้งก้อนช่วงเดียว → DonutChart
 */
import { useState } from "react";
import { AXIS, ChartLegend, ChartTip, niceMax, useChartBox } from "./shared";

export type StackCategory = { key: string; label: string };
export type StackSeries = { key: string; label: string; color: string; values: number[] };

export function StackedBarChart({ categories, series, format = (v) => String(Math.round(v)), height = 210, emptyText = "ยังไม่มีข้อมูล", ariaLabel = "กราฟแท่งซ้อน", onBarClick, legend = true }: {
  categories: StackCategory[];
  series: StackSeries[];
  format?: (v: number) => string;
  height?: number;
  emptyText?: string;
  ariaLabel?: string;
  onBarClick?: (categoryKey: string) => void;
  legend?: boolean;
}) {
  const { ref, w, grown } = useChartBox();
  const [hover, setHover] = useState<number | null>(null);
  const totals = categories.map((_, i) => series.reduce((s, x) => s + (x.values[i] || 0), 0));
  if (!categories.length || !totals.some((v) => v > 0)) return <div ref={ref}><p className="py-8 text-center text-sm text-slate-400">{emptyText}</p></div>;

  const H = height, L = 52, R = 8, T = 10, B = 24;
  const top = niceMax(Math.max(...totals));
  const slot = (w - L - R) / categories.length;
  const bw = Math.max(3, Math.min(24, slot * 0.66));
  const sy = (v: number) => (v / top) * (H - T - B);
  const every = Math.max(1, Math.ceil(categories.length / Math.max(4, Math.floor((w - L) / 50))));
  const used = series.filter((s) => s.values.some((v) => v > 0));

  return (
    <div className="space-y-1.5">
      <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={ariaLabel} className="block max-w-full">
          {[top, top / 2, 0].map((v) => (
            <g key={v}>
              <line x1={L} x2={w - R} y1={T + (H - T - B) - sy(v)} y2={T + (H - T - B) - sy(v)} stroke={v === 0 ? AXIS.base : AXIS.grid} strokeWidth={v === 0 ? 1 : 0.75} />
              <text x={L - 6} y={T + (H - T - B) - sy(v) + 4} textAnchor="end" fontSize={11} fill={AXIS.text}>{format(v)}</text>
            </g>
          ))}
          {categories.map((c, i) => {
            const cx = L + slot * i + slot / 2;
            let acc = 0;
            return (
              <g key={c.key} onMouseEnter={() => setHover(i)} onClick={() => { setHover(i); onBarClick?.(c.key); }} style={{ cursor: "pointer" }}>
                <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill={hover === i ? "#f1f5f9" : "transparent"} />
                {used.map((s) => {
                  const v = s.values[i] || 0; if (v <= 0) return null;
                  const h = Math.max(1, sy(v) - 1);   // เว้น 1px ระหว่างชั้น
                  const yTop = H - B - acc - sy(v);
                  acc += sy(v);
                  return <rect key={s.key} x={cx - bw / 2} y={grown ? yTop : H - B} width={bw} height={grown ? h : 0} fill={s.color} rx={1.5}
                    className="transition-all duration-700 ease-out motion-reduce:transition-none" />;
                })}
                {i % every === 0 && <text x={cx} y={H - 7} textAnchor="middle" fontSize={11} fill={AXIS.text}>{c.label}</text>}
              </g>
            );
          })}
        </svg>
        {hover != null && (
          <ChartTip title={categories[hover].label} rows={[
            ...used.filter((s) => (s.values[hover] || 0) > 0).map((s) => ({ color: s.color, label: s.label, value: format(s.values[hover]) })),
            { label: "รวม", value: format(totals[hover]) },
          ]} />
        )}
      </div>
      {legend && <ChartLegend items={used.map((s) => ({ label: s.label, color: s.color }))} />}
    </div>
  );
}
