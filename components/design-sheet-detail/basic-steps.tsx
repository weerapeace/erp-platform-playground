"use client";
/**
 * 🧩 แถบขั้นตอน + ความคืบหน้า ของใบงานออกแบบในโหมดง่าย (เจ้าของเลือก 2026-12-11 ข้อ 1)
 *   ขั้น 1-7: ข้อมูลงาน · รายละเอียดงาน · แพทเทิร์น · Comment ลูกค้า · ตีราคา · เสนอราคา · แจ้งลูกค้า
 *   ขั้นที่ทำแล้ว = ติ๊กถูกเขียว · บนสุดมีแถบ "กรอกครบ n/7" · กดขั้นไหนไปขั้นนั้น (ไม่บังคับทำตามลำดับ)
 *   ถือแค่ "สถานะหน้าจอ" — ข้อมูลอยู่ที่แท็บเดิมของใบงาน (index.tsx)
 */
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

export type BasicStepKey = "info" | "spec" | "pattern" | "comments" | "cost" | "quotes" | "notice";
export type BasicStep = { key: BasicStepKey; label: string; done: boolean; count?: number };

const ORDER: BasicStepKey[] = ["info", "spec", "pattern", "comments", "cost", "quotes", "notice"];
const LABEL: Record<BasicStepKey, () => string> = {
  info: () => tr("ข้อมูลงาน", "Job info"),
  spec: () => tr("รายละเอียดงาน", "Job details"),
  pattern: () => tr("แพทเทิร์น", "Pattern"),
  comments: () => tr("Comment ลูกค้า", "Customer comments"),
  cost: () => tr("ตีราคา", "Costing"),
  quotes: () => tr("เสนอราคา", "Quote"),
  notice: () => tr("แจ้งลูกค้า", "Notify customer"),
};

/** รวมสถานะ "ทำแล้ว" + ตัวเลข เป็นรายการขั้น (เรียงตามลำดับมาตรฐาน) — แยกไว้เพื่อเทสต์ */
export function basicSteps(done: Record<BasicStepKey, boolean>, counts: Partial<Record<BasicStepKey, number>> = {}): BasicStep[] {
  return ORDER.map((key) => ({ key, label: LABEL[key](), done: !!done[key], count: counts[key] || undefined }));
}

export function BasicStepBar({ steps, active, onPick, toggle, loading }: {
  steps: BasicStep[]; active: string; onPick: (k: BasicStepKey) => void; toggle?: ReactNode; loading?: boolean;
}) {
  const t = useT();
  const n = steps.filter((s) => s.done).length;
  const idx = Math.max(0, steps.findIndex((s) => s.key === active));
  return (
    <div className="space-y-2 border-b border-slate-200 pb-2">
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={n}
          aria-label={t("ความคืบหน้าของใบงาน", "Job sheet progress")}>
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${(n / steps.length) * 100}%` }} />
        </div>
        <span className="shrink-0 text-[11px] text-slate-500">{t(`กรอกครบ ${n}/${steps.length} ขั้น`, `${n}/${steps.length} steps done`)}{loading ? " …" : ""}</span>
        {toggle}
      </div>
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5" role="tablist">
        {steps.map((s, i) => (
          <button key={s.key} type="button" role="tab" aria-selected={s.key === active} onClick={() => onPick(s.key)}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[13px] ${s.key === active ? "border-blue-300 bg-blue-50 font-semibold text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            {s.done ? <Icon name="check" className="text-emerald-600" /> : <span className="text-[11px] tabular-nums text-slate-400">{i + 1}</span>}
            {s.label}{s.count ? <span className="text-[11px] tabular-nums opacity-70">({s.count})</span> : null}
          </button>
        ))}
      </div>
      <div className="flex justify-between sm:hidden">
        <button type="button" disabled={idx === 0} onClick={() => onPick(steps[idx - 1].key)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 disabled:opacity-40">‹ {t("ก่อนหน้า", "Back")}</button>
        <button type="button" disabled={idx >= steps.length - 1} onClick={() => onPick(steps[idx + 1].key)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 disabled:opacity-40">{t("ถัดไป", "Next")} ›</button>
      </div>
    </div>
  );
}
