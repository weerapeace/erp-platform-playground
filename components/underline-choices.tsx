"use client";

/**
 * UnderlineChoices (ของกลาง) — แถวตัวเลือกแบบตัวหนังสือล้วน ไม่มีกรอบ ไม่มีสีพื้น · ตัวที่เลือกขีดเส้นใต้ + ตัวหนา
 *   มีไอคอนเส้นนำหน้าได้ (ชื่อไอคอนกลาง หรือค่า "i:key") · ยาวเกินจอ = เลื่อนข้าง (ไม่ตัดบรรทัด)
 * ใช้เมื่อ: ตัวกรองค่าเดียวที่อยากให้เบา ๆ ไม่แย่งสายตา เช่น เลือกคลัง (หน้าคลังสินค้า) · ช่วงวันที่ลัด (PeriodPicker look="underline")
 * ห้ามใช้: สลับหน้า/แท็บหลักของหน้า (ใช้ ScrollTabs) · ตัวกรองที่ต้องโชว์ตัวเลขนับ (ใช้ StatFilterCards)
 * เจ้าของเลือก 2026-12-08 (หน้าคลัง /inventory ออกแบบใหม่) · ลงทะเบียน lib/shared-parts-registry (key: underline-choices)
 */
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";

export type UnderlineChoice<K extends string = string> = {
  key: K;
  label: ReactNode;
  /** ไอคอนเส้นนำหน้า: ชื่อความหมาย (เช่น "save") หรือ "i:<key>" */
  icon?: string | null;
  title?: string;
};

export function UnderlineChoices<K extends string>({ options, value, onChange, label, ariaLabel, className = "", size = "md" }: {
  options: UnderlineChoice<K>[];
  /** key ที่เลือก (null = ไม่มีตัวไหนเลือก) */
  value: K | null;
  onChange: (key: K) => void;
  /** ป้ายนำหน้าแถว เช่น "คลัง" */
  label?: ReactNode;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const text = size === "sm" ? "text-xs" : "text-[13px]";
  return (
    <div className={`flex min-w-0 items-center gap-1 ${className}`}>
      {label != null && <span className="mr-1 shrink-0 text-xs text-slate-500">{label}</span>}
      <div role="radiogroup" aria-label={ariaLabel ?? (typeof label === "string" ? label : undefined)}
        className="scrollbar-hide flex min-w-0 items-center overflow-x-auto">
        {options.map((o) => {
          const on = o.key === value;
          return (
            <button key={o.key} type="button" role="radio" aria-checked={on} title={o.title} onClick={() => onChange(o.key)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 ${text} transition-colors ${on ? "border-slate-900 font-semibold text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
              {o.icon && <span className="inline-flex text-[16px] leading-none" aria-hidden><Icon {...(o.icon.includes(":") ? { value: o.icon } : { name: o.icon })} /></span>}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
