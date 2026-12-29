"use client";
/** ปุ่ม − จำนวน + (ช่องสินค้าใหม่) — ใช้ในแท็บสินค้าน่าโปรโมทและป๊อป Mass */
import { useT } from "@/components/i18n";

export function NumberStepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  const t = useT();
  const btn = "flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <span role="group" aria-label={label} className="inline-flex items-center gap-1">
      <button type="button" className={btn} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))} aria-label={t("ลด", "Less")}>−</button>
      <b className="w-6 text-center text-sm tabular-nums" aria-live="polite">{value}</b>
      <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label={t("เพิ่ม", "More")}>+</button>
    </span>
  );
}
