"use client";
/**
 * ChoiceTile — ปุ่มไอคอนใหญ่ "เลือกชนิด" แบบมีอนิเมชัน (ของกลาง · สเปก 6 ธ.ค. 1.5-1.6 · 2026-12-06)
 *
 * ใช้ทำอะไร: แผงปุ่มเลือกชนิดงานที่กดแล้ว "เพิ่มกล่อง/การ์ด" ของชนิดนั้น (เช่น ปุ่มคำสั่งพิเศษ สลักชื่อ/การ์ด/ห่อ)
 *   - ยังไม่เลือก: ชี้แล้วยกตัว + ไอคอนขยับ · กดแล้วมีคลื่นน้ำจากจุดที่กด
 *   - เลือกแล้ว: กรอบสี + ป้ายติ๊กเด้งเข้า + ปุ่ม x มุมขวาบน (เอาออก) — กดตัวปุ่มซ้ำ = onSelect อีกครั้ง (หน้าใช้งานตัดสินว่าทำอะไร เช่น เลื่อนไปการ์ด)
 *   - คีย์บอร์ด: Tab ถึงทั้งปุ่มหลักและปุ่ม x · aria-pressed บอกสถานะให้โปรแกรมอ่านจอ
 *   - เครื่องตั้ง "ลดการเคลื่อนไหว" = ไม่มีอนิเมชัน (motion-safe / ไม่สร้างคลื่น)
 * ใช้เมื่อไหร่: ตัวเลือกชนิด 3-12 ตัว ที่อยากให้กดง่ายบนมือถือ และเลือกได้หลายตัว
 * ห้ามใช้เมื่อ: ตัวกรองตาราง (ใช้ StatFilterCards / ชิป) · เลือกได้ตัวเดียวแบบฟอร์ม (ใช้ปุ่มกลุ่ม/Select) · ปุ่มคำสั่งทั่วไป (ใช้ปุ่มปกติ)
 * คลื่นน้ำใช้คลาส .tm-ripple-dot (app/globals.css) ตัวเดียวกับเอฟเฟกต์ธีม
 */
import { useRef, type MouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";

export function ChoiceTile({ icon, label, selected, onSelect, onRemove, removeLabel, disabled = false, title, className = "" }: {
  /** ชื่อไอคอนแบบ name (Icon name=) เช่น "signature" หรือ value "i:gift" · "a:gift" = ไอคอนขยับ (โผล่เล่น 1 รอบ + ชี้แล้วขยับ) */
  icon: string;
  label: ReactNode;
  selected: boolean;
  onSelect: () => void;
  /** ไม่ส่ง = ไม่มีปุ่ม x */
  onRemove?: () => void;
  removeLabel?: string;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const ripple = (e: MouseEvent<HTMLButtonElement>) => {
    const el = btn.current;
    if (!el || typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) / 2;
    const dot = document.createElement("span");
    dot.className = "tm-ripple-dot";
    dot.style.cssText = `width:${size}px;height:${size}px;left:${(e.clientX || r.left + r.width / 2) - r.left - size / 2}px;top:${(e.clientY || r.top + r.height / 2) - r.top - size / 2}px;background:rgba(14,165,233,.35)`;
    el.appendChild(dot);
    window.setTimeout(() => dot.remove(), 650);
  };
  // "a:<key>" = ไอคอนขยับกลาง: โผล่ = เล่น 1 รอบ · ชี้/แตะปุ่ม = เล่นซ้ำ (เจ้าของเลือก 2026-12-14 หน้าคำสั่งพิเศษ)
  const iconEl = icon.startsWith("a:") ? <Icon value={icon} intro className="h-6 w-6" />
    : icon.startsWith("i:") ? <Icon value={icon} className="h-6 w-6" /> : <Icon name={icon} className="h-6 w-6" />;
  return (
    <div className={`relative ${className}`}>
      <button ref={btn} type="button" disabled={disabled} aria-pressed={selected} title={title}
        onClick={(e) => { ripple(e); onSelect(); }}
        className={`group relative flex w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border px-1 py-2.5 text-center text-[12px] leading-tight outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-50
          motion-safe:transition-[transform,box-shadow,background-color,border-color] motion-safe:duration-200
          ${selected ? "border-sky-400 bg-sky-50 font-medium text-sky-800 shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 motion-safe:hover:-translate-y-0.5 motion-safe:hover:shadow-md"}
          motion-safe:active:scale-95`}>
        <span className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:scale-110 motion-safe:group-active:scale-90">{iconEl}</span>
        <span className="line-clamp-2">{label}</span>
        {selected && (
          <span aria-hidden className="absolute left-1 top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-white motion-safe:animate-[rbPop_.35s_ease-out]">
            <Icon value="i:check" className="h-3 w-3" />
          </span>
        )}
      </button>
      {selected && onRemove && !disabled && (
        <button type="button" onClick={onRemove} aria-label={removeLabel ?? "เอาออก"} title={removeLabel ?? "เอาออก"}
          className="absolute -right-1.5 -top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-300 motion-safe:animate-[rbPop_.35s_ease-out]">
          <Icon name="x" className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
