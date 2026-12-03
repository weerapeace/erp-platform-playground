"use client";

/** ป้ายเตือนสต็อก (หมด / ไม่ตรงกัน / ใกล้หมด …) — ใช้ในตารางและลิ้นชักของหน้าสต็อกขายออนไลน์ · ความหมายป้ายอยู่ lib/online-stock FLAG_META */
import { FLAG_META, type StockFlag } from "@/lib/online-stock";
import { toneClass } from "@/lib/tone";

// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย)
const TONE_CLS: Record<"danger" | "warning" | "muted", string> = {
  danger: toneClass("danger"), warning: toneClass("warning"), muted: toneClass("neutral"),
};

export function FlagBadges({ flags, max = 3 }: { flags: StockFlag[]; max?: number }) {
  return (
    <span className="flex flex-wrap gap-1">
      {flags.slice(0, max).map((f) => <span key={f} className={`rounded px-1.5 py-px text-[11px] ${TONE_CLS[FLAG_META[f].tone]}`}>{FLAG_META[f].label}</span>)}
      {flags.length > max && <span className="text-[11px] text-slate-400">+{flags.length - max}</span>}
    </span>
  );
}
