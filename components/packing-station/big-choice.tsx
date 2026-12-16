"use client";

/**
 * 🔲 ปุ่มไอคอนใหญ่ให้เลือก 1 อย่าง (2026-12-16 · เจ้าของเลือกแบบ A + ข้อเสนอ 1-4)
 *   ใช้ในสถานีแพ็ค: ป๊อปเหตุผลติ๊กมือ (manual-tick.tsx) + แผง "มีปัญหาอะไร?" (index.tsx)
 *   - จอคอม 3 ช่อง/แถว (4 ตัวเลือก = 4 ช่อง) · มือถือ 2 ช่อง/แถว (ตัวสุดท้ายที่เหลือเดี่ยวกินเต็มแถว)
 *   - กดเลข 1-9 บนคีย์บอร์ด = เลือกข้อนั้น (เลขเล็กมุมปุ่ม) · กันเครื่องยิงบาร์โค้ด: รอ 120 มิลลิวินาที
 *     ถ้ามีปุ่มอื่นตามมาติด ๆ (เครื่องยิงพิมพ์รัว) = ไม่นับ · พิมพ์ในช่องกรอก = ไม่นับ
 *   - กดปุ่ม = เลือกทันที (ไม่มีขั้นยืนยัน)
 *   ไอคอนจากคลังไอคอนกลาง <Icon name> · ข้อความ 2 ภาษาให้ผู้เรียกส่งมา
 */
import { useEffect, useRef } from "react";
import { Icon } from "@/components/icon";
import { choiceIndexFromKey } from "@/lib/packing";

export type BigChoice = { key: string; label: string; icon: string; badge?: string; highlight?: boolean };

export function BigChoiceGrid({ options, onPick, tone = "neutral", keys = true }: {
  options: BigChoice[]; onPick: (key: string) => void; tone?: "neutral" | "danger"; keys?: boolean;
}) {
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const optsRef = useRef(options);
  optsRef.current = options;

  useEffect(() => {
    if (!keys) return;
    let timer = 0;
    let lastAt = 0;
    const h = (e: KeyboardEvent) => {
      const now = performance.now();
      const gap = now - lastAt;
      lastAt = now;
      if (timer) { window.clearTimeout(timer); timer = 0; }   // มีปุ่มตามมาติด ๆ = เครื่องยิง → ยกเลิก
      if (gap < 150) return;                                  // อยู่กลางการยิงรัว → ไม่นับ
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const i = choiceIndexFromKey(e, optsRef.current.length);
      if (i === null) return;
      e.preventDefault();
      timer = window.setTimeout(() => { timer = 0; const o = optsRef.current[i]; if (o) pickRef.current(o.key); }, 120);
    };
    window.addEventListener("keydown", h, true);
    return () => { window.removeEventListener("keydown", h, true); if (timer) window.clearTimeout(timer); };
  }, [keys]);

  const n = options.length;
  const cols = n === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3";
  const idle = tone === "danger" ? "border-red-300 bg-white text-red-800 hover:border-red-500 hover:bg-red-50" : "border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50";
  const hi = "border-2 border-sky-500 bg-sky-50 text-sky-900";
  return (
    <div className={`grid grid-cols-2 gap-2 ${cols}`}>
      {options.map((o, i) => (
        <button key={o.key} type="button" onClick={() => onPick(o.key)} autoFocus={i === 0}
          className={`relative flex min-h-[96px] flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-colors ${o.highlight ? hi : idle} ${n % 2 === 1 && i === n - 1 ? "col-span-2 sm:col-span-1" : ""}`}>
          {keys && i < 9 && <span className="absolute left-2 top-1.5 rounded border border-current px-1 text-[11px] leading-4 opacity-60">{i + 1}</span>}
          {o.badge && <span className="absolute right-2 top-1.5 text-[11px] font-medium">{o.badge}</span>}
          <Icon name={o.icon} className="text-3xl" />
          <span className="text-sm font-medium leading-tight">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
