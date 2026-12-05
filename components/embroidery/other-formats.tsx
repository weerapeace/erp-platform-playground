"use client";
/**
 * 🧵 ปุ่ม "ยี่ห้ออื่น" — ดาวน์โหลด .JEF (Janome) / .EXP (Melco·Bernina) จากแผนเดียวกับ .DST (ชุด B · B4)
 *   ใช้ทั้งหน้าแก้ลายและใบสั่งปัก · ยังไม่ได้ทดสอบกับเครื่องจริง → บอกในเมนู
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { dstFileName, type EmbPlan } from "@/lib/embroidery";
import { buildExp, buildJef, otherFileName } from "@/lib/embroidery-formats";
import { saveBytes } from "./shared";

export const OTHER_FORMATS = [
  { ext: "jef" as const, label: ".JEF", brand: "Janome", build: buildJef },
  { ext: "exp" as const, label: ".EXP", brand: "Melco / Bernina", build: buildExp },
];

export function OtherFormatsMenu({ plan, code, name, className }: { plan: EmbPlan; code: string; name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className={className ?? "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"} title="ไฟล์สำหรับเครื่องปักยี่ห้ออื่น">
        <Icon name="download" /> ยี่ห้ออื่น <Icon name="chevron-down" />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {OTHER_FORMATS.map((f) => (
            <button key={f.ext} type="button" className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50"
              onClick={() => { setOpen(false); saveBytes(f.build(plan), otherFileName(dstFileName(code, name), f.ext)); }}>
              <b className="text-slate-800">{f.label}</b><span className="text-xs text-slate-500">{f.brand}</span>
            </button>
          ))}
          <p className="border-t border-slate-100 px-2 pt-1.5 pb-1 text-[11px] leading-snug text-slate-400">ยังไม่ได้ทดสอบกับเครื่องจริง — ปักทดสอบ 1 ชิ้นก่อน · ไฟล์ไม่เก็บสีจริง ดูลำดับสีจากใบสั่งปัก · .VP3 (Husqvarna) ยังไม่รองรับ</p>
        </div>
      )}
    </div>
  );
}
