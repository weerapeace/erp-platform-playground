"use client";
/** ปุ่มลูกศรบนภาพ (มือถือเท่านั้น · 2026-12-28): ขยับชิ้นที่เลือกทีละ 1 ช่องตาราง · อยู่มุมซ้ายบนเพราะครึ่งล่างถูกแผงแก้ชิ้นบัง — คอมใช้ลูกศรบนแป้นพิมพ์ */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

export function NudgePad({ step, onMove }: { step: number; onMove: (key: "arrowup" | "arrowdown" | "arrowleft" | "arrowright") => void }) {
  const t = useT();
  const b = "flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-slate-700 shadow-sm active:bg-blue-50 active:text-blue-700";
  return (
    <div role="group" aria-label={t("ขยับชิ้นที่เลือก", "Nudge selection")} className="absolute left-2 top-10 z-[6] grid touch-manipulation select-none grid-cols-3 gap-1 md:hidden">
      <button type="button" className={`${b} col-start-2`} onClick={() => onMove("arrowup")} aria-label={t("ขยับขึ้น", "Move up")}><Icon name="chevron-up" /></button>
      <button type="button" className={`${b} col-start-1 row-start-2`} onClick={() => onMove("arrowleft")} aria-label={t("ขยับซ้าย", "Move left")}><Icon name="chevron-left" /></button>
      <span className="col-start-2 row-start-2 flex items-center justify-center rounded-lg bg-white/80 text-[11px] tabular-nums text-slate-600">{step} {t("ม.", "m")}</span>
      <button type="button" className={`${b} col-start-3 row-start-2`} onClick={() => onMove("arrowright")} aria-label={t("ขยับขวา", "Move right")}><Icon name="chevron-right" /></button>
      <button type="button" className={`${b} col-start-2 row-start-3`} onClick={() => onMove("arrowdown")} aria-label={t("ขยับลง", "Move down")}><Icon name="chevron-down" /></button>
    </div>
  );
}
