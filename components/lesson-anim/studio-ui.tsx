"use client";

/**
 * 🧩 ชิ้นเล็กที่ใช้ร่วมกันของสตูดิโอจำลอง — โหมดจัดไฟ (studio-lab) + โหมดวางแผนถ่ายหนัง (film-lab)
 *   useHistoryState = ย้อนกลับ/ทำซ้ำ (รวมการลากต่อเนื่องเป็นก้าวเดียว) · Section = กล่องพับได้ · Slider = แถบเลื่อนมีป้าย · Chips = ปุ่มเลือก 1 อย่าง
 *   ย้ายออกมาจาก studio-lab 2026-12-16 (หน้าตา/การทำงานเหมือนเดิม) — เป็นของเฉพาะสตูดิโอ ไม่ใช่ของกลางทั้งระบบ
 */
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";

export function useHistoryState<S>(init: () => S) {
  const [s, setS] = useState<S>(init);
  // ค่าปัจจุบันเก็บใน ref (ไม่ทำงานข้างเคียงใน setState — โหมด dev ของ React เรียกซ้ำ 2 รอบ)
  const cur = useRef<S>(s);
  const past = useRef<S[]>([]);
  const future = useRef<S[]>([]);
  const lastKey = useRef<{ k: string; t: number } | null>(null);
  const commit = (n: S) => { cur.current = n; setS(n); };
  /** key = รวมการเปลี่ยนต่อเนื่อง (ลากแถบ/ลากไฟ) เป็นก้าวเดียว */
  const change = useCallback((fn: (o: S) => S, key?: string) => {
    const o = cur.current, now = Date.now();
    const merge = key && lastKey.current?.k === key && now - lastKey.current.t < 900;
    if (!merge) { past.current.push(o); if (past.current.length > 80) past.current.shift(); future.current = []; }
    lastKey.current = key ? { k: key, t: now } : null;
    commit(fn(o));
  }, []);
  const undo = useCallback(() => { const p = past.current.pop(); if (!p) return; future.current.push(cur.current); lastKey.current = null; commit(p); }, []);
  const redo = useCallback(() => { const f = future.current.pop(); if (!f) return; past.current.push(cur.current); lastKey.current = null; commit(f); }, []);
  return { s, change, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}

// ───────── ชิ้นเล็ก ๆ ─────────
export function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[13px] font-medium text-slate-700">
        {title}<span className="text-slate-400 transition group-open:rotate-180"><Icon name="chevron-down" /></span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-3 py-2.5">{children}</div>
    </details>
  );
}
export function Slider({ label, value, min, max, step, fmt, onChange, k }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number, key: string) => void; k: string }) {
  return (
    <label className="flex items-center gap-2 text-[12px] text-slate-600">
      <span className="w-[68px] shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value), k)} className="min-w-0 flex-1 accent-indigo-600" aria-label={label} />
      <span className="w-14 shrink-0 text-right font-medium text-slate-700">{fmt(value)}</span>
    </label>
  );
}
export function Chips<T extends string>({ value, options, onPick }: { value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onPick(k)}
          className={`rounded-full border px-2.5 py-1 text-[12px] ${value === k ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
      ))}
    </div>
  );
}
