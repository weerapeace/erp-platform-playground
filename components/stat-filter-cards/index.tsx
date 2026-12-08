"use client";

/**
 * การ์ดตัวเลขที่กดแล้วกรอง (StatFilterCards) — ของกลาง
 *
 * ใช้เมื่อ: หัวหน้ารายการอยากให้ "ตัวเลขสรุป = ปุ่มกรอง" ในชิ้นเดียว (ไม่ต้องมีแถบกรองซ้ำอีกแถว)
 *   เช่น สินค้าบนแพลตฟอร์ม: ทั้งหมด / จับคู่แล้ว / ระบบเดาให้ / ยังไม่มีคู่
 * ห้ามใช้: ตัวเลขที่ไม่ได้กรองอะไร (แดชบอร์ด/สรุปเฉย ๆ) — คนจะกดแล้วงงว่าทำไมไม่เกิดอะไร
 * กติกา: การ์ดใบแรกควรเป็น "ทั้งหมด" · กดใบที่เลือกอยู่ซ้ำ = กลับไปใบแรก · value = null/undefined → ขึ้น "…"
 * กติกากลาง (เจ้าของ 2026-11-10): การ์ดที่เป็น 0 ซ่อนอัตโนมัติ — ยกเว้น ใบแรก · ใบที่เลือกอยู่ · กำลังโหลด (null) · keep: true
 *   หน้าที่อยากโชว์ 0 ทุกใบ (เช่น ตัวเลข 0 มีความหมาย) ส่ง showZero
 */

import type { ReactNode } from "react";

export type StatTone = "neutral" | "success" | "info" | "warning" | "danger";
export type StatFilterCard = {
  key: string;
  label: string;
  value: number | null | undefined;
  tone?: StatTone;
  icon?: ReactNode;
  /** บรรทัดเล็กใต้ตัวเลข เช่น "40% ของทั้งหมด" */
  hint?: ReactNode;
  /** โชว์แม้เป็น 0 (ปกติการ์ดที่เป็น 0 ซ่อน) */
  keep?: boolean;
  /** เรื่องที่ต้องรีบแก้ — แบบ dropdown (StatFilterDropdown) โชว์จุดแดงบนปุ่มเมื่อตัวเลข > 0 */
  alert?: boolean;
};
export { StatFilterDropdown } from "./dropdown";

const TONE: Record<StatTone, { label: string; on: string }> = {
  neutral: { label: "text-slate-500", on: "border-slate-400 ring-slate-300 bg-slate-50" },
  success: { label: "text-emerald-600", on: "border-emerald-400 ring-emerald-200 bg-emerald-50/60" },
  info: { label: "text-sky-600", on: "border-sky-400 ring-sky-200 bg-sky-50/60" },
  warning: { label: "text-amber-600", on: "border-amber-400 ring-amber-200 bg-amber-50/60" },
  danger: { label: "text-rose-600", on: "border-rose-400 ring-rose-200 bg-rose-50/60" },
};
// Tailwind ต้องเห็นชื่อคลาสเต็ม — จำนวนการ์ด → คอลัมน์บนจอกว้าง
const COLS: Record<number, string> = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-5", 6: "sm:grid-cols-6" };

export function StatFilterCards({ cards, value, onChange, className = "", showZero = false, compact = false, iconTiles = false }: {
  cards: StatFilterCard[];
  /** key ของการ์ดที่เลือกอยู่ */
  value: string;
  onChange: (key: string) => void;
  className?: string;
  /** โชว์การ์ดที่เป็น 0 ด้วย (ค่าเริ่ม = ซ่อน) */
  showZero?: boolean;
  /** แถวเดียวแบบเตี้ย: ป้าย + ตัวเลขบรรทัดเดียว · คำอธิบายขึ้นตอนชี้ · ล้นแถว = เลื่อนข้าง (2026-11-19 สินค้าบนแพลตฟอร์ม) */
  compact?: boolean;
  /** การ์ดไอคอนใหญ่: ไอคอนตัวใหญ่ + ตัวเลข + ป้ายตรงกลาง (ใช้กรอง "ชนิดงาน" ที่จำด้วยภาพง่ายกว่าตัวหนังสือ · 2026-12-08 หน้าคำสั่งพิเศษ)
   *  มือถือ 3 ใบต่อแถว · จอกว้างเรียงตามจำนวนการ์ด · การ์ดควรมี icon ทุกใบ */
  iconTiles?: boolean;
}) {
  const first = cards[0]?.key ?? "";
  const shown = showZero ? cards : cards.filter((c) => c.key === first || c.key === value || c.value == null || c.value !== 0 || c.keep);
  if (iconTiles) {
    return (
      <div className={`grid grid-cols-3 ${COLS[shown.length] ?? "sm:grid-cols-5"} gap-2 ${className}`}>
        {shown.map((c) => {
          const tone = TONE[c.tone ?? "neutral"];
          const on = c.key === value;
          return (
            <button key={c.key} type="button" aria-pressed={on} title={typeof c.hint === "string" ? c.hint : undefined}
              onClick={() => onChange(on && c.key !== first ? first : c.key)}
              className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1.5 py-2.5 transition ${on ? `ring-2 ${tone.on}` : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className={`text-[28px] leading-none sm:text-[32px] ${tone.label}`} aria-hidden>{c.icon}</span>
              <span className="text-lg font-semibold leading-tight tabular-nums text-slate-900">
                {c.value == null ? <span className="inline-block h-5 w-8 animate-pulse rounded bg-slate-100 align-middle" /> : c.value.toLocaleString()}
              </span>
              <span className="w-full truncate text-center text-[11px] text-slate-500 sm:text-xs">{c.label}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (compact) {
    return (
      <div className={`scrollbar-hide flex gap-2 overflow-x-auto ${className}`}>
        {shown.map((c) => {
          const tone = TONE[c.tone ?? "neutral"];
          const on = c.key === value;
          return (
            <button key={c.key} type="button" aria-pressed={on} title={typeof c.hint === "string" ? c.hint : undefined}
              onClick={() => onChange(on && c.key !== first ? first : c.key)}
              className={`flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${on ? `ring-1 ${tone.on}` : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className={`flex items-center gap-1 whitespace-nowrap text-xs ${tone.label}`}>{c.icon}{c.label}</span>
              <span className="text-sm font-semibold tabular-nums text-slate-900">
                {c.value == null ? <span className="inline-block h-4 w-8 animate-pulse rounded bg-slate-100 align-middle" /> : c.value.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div className={`grid grid-cols-2 ${COLS[shown.length] ?? "sm:grid-cols-4"} gap-2 ${className}`}>
      {shown.map((c) => {
        const tone = TONE[c.tone ?? "neutral"];
        const on = c.key === value;
        return (
          <button
            key={c.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on && c.key !== first ? first : c.key)}
            className={`text-left rounded-xl border px-3 py-2.5 transition ${on ? `ring-1 ${tone.on}` : "border-slate-200 bg-white hover:border-slate-300"}`}
          >
            <div className={`flex items-center gap-1.5 text-xs ${tone.label}`}>{c.icon}<span className="truncate">{c.label}</span></div>
            <div className="text-xl font-semibold text-slate-900 tabular-nums leading-tight mt-0.5">
              {c.value == null ? <span className="inline-block h-5 w-10 rounded bg-slate-100 animate-pulse align-middle" /> : c.value.toLocaleString()}
            </div>
            {c.hint && <div className="text-[11px] text-slate-400 truncate">{c.hint}</div>}
          </button>
        );
      })}
    </div>
  );
}
