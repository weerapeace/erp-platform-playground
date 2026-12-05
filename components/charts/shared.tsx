"use client";

/** ชิ้นส่วนร่วมของกราฟกลาง (components/charts) — วัดความกว้างกล่อง · ปัดค่าสูงสุด · แอนิเมชันครั้งแรก · กล่องบอกค่า */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** กว้างตามกล่องจริง (ตัวหนังสือไม่เล็กลงบนมือถือเหมือน viewBox ตายตัว) + เริ่มแอนิเมชันหลังวาดครั้งแรก */
export function useChartBox(min = 240) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    setW(Math.max(min, Math.round(el.getBoundingClientRect().width)));
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e.contentRect.width))));
    ro.observe(el);
    const t = requestAnimationFrame(() => setGrown(true));
    return () => { ro.disconnect(); cancelAnimationFrame(t); };
  }, [min]);
  return { ref, w, grown };
}

/** ปัดค่าสูงสุดขึ้นเป็นตัวเลขกลม ๆ (1, 2, 5 × 10ⁿ) ให้เส้นแกนอ่านง่าย */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** กล่องบอกค่ามุมขวาบน */
export function ChartTip({ title, rows }: { title: ReactNode; rows: { color?: string; line?: boolean; label: ReactNode; value: ReactNode }[] }) {
  return (
    <div className="pointer-events-none absolute right-2 top-1 z-10 max-w-[80%] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-xs shadow-sm">
      <div className="font-medium text-slate-800">{title}</div>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5 tabular-nums text-slate-700">
          {r.color && <span className={r.line ? "inline-block h-0.5 w-3" : "inline-block h-2 w-2 rounded-sm"} style={{ background: r.color }} />}
          <span className="text-slate-500">{r.label}</span><span className="ml-auto pl-2">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** คำอธิบายสีใต้/บนกราฟ */
export function ChartLegend({ items }: { items: { label: ReactNode; color: string; line?: boolean; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {it.line
            ? <span className="inline-block w-4 border-t-2" style={{ borderColor: it.color, borderStyle: it.dashed ? "dashed" : "solid" }} />
            : <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} />}
          {it.label}
        </span>
      ))}
    </div>
  );
}

export const AXIS = { grid: "#e2e8f0", base: "#94a3b8", text: "#64748b" };
