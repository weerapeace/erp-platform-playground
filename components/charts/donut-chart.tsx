"use client";

/**
 * DonutChart (ของกลาง) — โดนัทสัดส่วน + ป้ายจำนวน/% ข้างกราฟ เช่น "สัดส่วนออเดอร์ตามสถานะ" (SVG ล้วน)
 *   ใช้: แดชบอร์ดช่องทางขาย (ข้อ 1.3 กราฟ 5) · หน้าสินค้าที่ขายได้ (ข้อ 2.5)
 *
 *   <DonutChart slices={[{ key: "new", label: "ใหม่", value: 9, color: "#38bdf8", href: "/master/platform-orders?card=todo" }]}
 *     centerLabel="ออเดอร์" format={(v) => `${v}`} />
 *
 * - กดชิ้น/ป้าย: href = ลิงก์ · onSliceClick(key) = เรียกกลับ · ชี้ = ชิ้นเด่นขึ้น
 * - วาดชิ้นค่อย ๆ เต็มวงตอนแสดงครั้งแรก (เคารพ prefers-reduced-motion)
 * ห้ามใช้เมื่อ: เกิน ~7 ชิ้น (รวมเป็น "อื่น ๆ") · เทียบตามเวลา (ใช้ StackedBarChart)
 */
import { useState } from "react";
import Link from "next/link";
import { useChartBox } from "./shared";

export type DonutSlice = { key: string; label: string; value: number; color: string; href?: string | null };

export function DonutChart({ slices, format = (v) => Math.round(v).toLocaleString("th-TH"), centerLabel, centerValue, size = 150, emptyText = "ยังไม่มีข้อมูล", onSliceClick }: {
  slices: DonutSlice[];
  format?: (v: number) => string;
  centerLabel?: string;
  /** ตัวเลขกลางวง (ไม่ส่ง = ผลรวม) */
  centerValue?: string;
  size?: number;
  emptyText?: string;
  onSliceClick?: (key: string) => void;
}) {
  const { ref, grown } = useChartBox(120);
  const [hover, setHover] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  if (total <= 0) return <div ref={ref}><p className="py-6 text-center text-sm text-slate-400">{emptyText}</p></div>;
  const r = 42, c = 2 * Math.PI * r;
  let acc = 0;
  const shown = slices.filter((s) => s.value > 0);
  const label = (s: DonutSlice) => (
    <>
      <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
      <span className="min-w-0 flex-1 truncate text-slate-600">{s.label}</span>
      <span className="tabular-nums font-medium text-slate-900">{format(s.value)}</span>
      <span className="w-10 text-right tabular-nums text-slate-400">{((s.value / total) * 100).toFixed(0)}%</span>
    </>
  );
  return (
    <div ref={ref} className="flex flex-wrap items-center gap-4">
      <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${centerLabel ?? "สัดส่วน"}: ${shown.map((s) => `${s.label} ${format(s.value)}`).join(", ")}`} className="shrink-0 -rotate-90">
        <circle cx={50} cy={50} r={r} fill="none" stroke="#f1f5f9" strokeWidth={14} />
        {shown.map((s) => {
          const len = (s.value / total) * c;
          const off = acc; acc += len;
          return (
            <circle key={s.key} cx={50} cy={50} r={r} fill="none" stroke={s.color} strokeWidth={hover === s.key ? 17 : 14}
              strokeDasharray={`${Math.max(0, (grown ? len : 0) - 0.8)} ${c}`} strokeDashoffset={-off}
              className="cursor-pointer transition-all duration-700 ease-out motion-reduce:transition-none"
              onMouseEnter={() => setHover(s.key)} onMouseLeave={() => setHover(null)} onClick={() => onSliceClick?.(s.key)} />
          );
        })}
        <g className="rotate-90" style={{ transformOrigin: "50px 50px" }}>
          <text x={50} y={hover ? 47 : 49} textAnchor="middle" fontSize={hover ? 13 : 16} fontWeight={600} fill="#0f172a">{hover ? format(shown.find((s) => s.key === hover)?.value ?? 0) : centerValue ?? format(total)}</text>
          <text x={50} y={62} textAnchor="middle" fontSize={8} fill="#64748b">{hover ? shown.find((s) => s.key === hover)?.label : centerLabel ?? "รวม"}</text>
        </g>
      </svg>
      <div className="min-w-[10rem] flex-1 space-y-0.5 text-xs">
        {shown.map((s) => {
          const cls = `flex w-full items-center gap-2 rounded px-1.5 py-1 text-left ${hover === s.key ? "bg-slate-50" : "hover:bg-slate-50"}`;
          const ev = { onMouseEnter: () => setHover(s.key), onMouseLeave: () => setHover(null) };
          return s.href ? <Link key={s.key} href={s.href} className={cls} {...ev}>{label(s)}</Link>
            : <button key={s.key} type="button" className={cls} onClick={() => onSliceClick?.(s.key)} {...ev}>{label(s)}</button>;
        })}
      </div>
    </div>
  );
}
