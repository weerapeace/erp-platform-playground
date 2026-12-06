"use client";

/**
 * StatFilterDropdown — การ์ดตัวเลขกดกรอง แบบยุบเป็นปุ่ม dropdown ตัวเดียว (ของกลาง · ส่วนหนึ่งของ StatFilterCards)
 *
 * ใช้เมื่อ: หัวรายการมีชิปตัวกรองเรียงยาวหลายแถวจนรก (สเปก 6 ธ.ค. ส่วน 2 ข้อ 3 · หน้าสินค้าบนร้าน)
 *   → แต่ละกลุ่มตัวกรองเหลือปุ่มเดียว "การจับคู่: ต้องหาคู่เอง (25) ▾" กางแล้วเห็นทุกตัวเลือก + ตัวเลข
 * ห้ามใช้: ตัวกรองที่มี 2 ตัวเลือก (ใช้ปุ่มสลับ) · ตัวเลขที่ไม่ได้กรองอะไร
 * ข้อมูลชุดเดียวกับ StatFilterCards (StatFilterCard[]) → สลับแบบการ์ด ↔ dropdown ได้โดยไม่แก้ข้อมูล
 * กติกา: ตัวเลือกแรก = "ทั้งหมด" (ค่าว่าง) · ตัวเลือกที่เป็น 0 ซ่อน (ยกเว้นตัวแรก/ตัวที่เลือก/keep)
 *   alert: true + ตัวเลข > 0 = จุดแดงบนปุ่ม (เรื่องที่ต้องรีบแก้ ไม่ให้พลาดแม้ยุบอยู่)
 *   ใช้แป้นพิมพ์ได้: ↑ ↓ เลือก · Enter ยืนยัน · Esc ปิด · พิมพ์ค้นในรายการได้ (เกิน 6 ตัวเลือก)
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { FloatingDropdown } from "@/components/floating-dropdown";
import type { StatFilterCard, StatTone } from "./index";

const DOT: Record<StatTone, string> = {
  neutral: "bg-slate-300", success: "bg-emerald-500", info: "bg-sky-500", warning: "bg-amber-500", danger: "bg-rose-500",
};

export function StatFilterDropdown({ label, cards, value, onChange, showZero = false, className = "", searchAt = 7 }: {
  /** ชื่อกลุ่มบนปุ่ม เช่น "การจับคู่" */
  label: string;
  cards: StatFilterCard[];
  /** key ที่เลือกอยู่ (key ตัวแรก = ทั้งหมด) */
  value: string;
  onChange: (key: string) => void;
  showZero?: boolean;
  className?: string;
  /** มีตัวเลือกตั้งแต่เท่านี้ขึ้นไป = โชว์ช่องค้นในรายการ */
  searchAt?: number;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const first = cards[0]?.key ?? "";
  const shown = useMemo(() => (showZero ? cards : cards.filter((c) => c.key === first || c.key === value || c.value == null || c.value !== 0 || c.keep)), [cards, showZero, first, value]);
  const needle = q.trim().toLowerCase();
  const list = needle ? shown.filter((c) => c.label.toLowerCase().includes(needle)) : shown;
  const cur = cards.find((c) => c.key === value) ?? cards[0];
  const active = !!cur && cur.key !== first;
  const alert = cards.some((c) => c.alert && (c.value ?? 0) > 0);
  useEffect(() => { if (open) { setQ(""); setHi(Math.max(0, shown.findIndex((c) => c.key === value))); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (hi >= list.length) setHi(Math.max(0, list.length - 1)); }, [list.length, hi]);
  const pick = (k: string) => { onChange(k); setOpen(false); btnRef.current?.focus(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else setHi((h) => Math.min(list.length - 1, h + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
    else if (e.key === "Enter" && open) { e.preventDefault(); const c = list[hi]; if (c) pick(c.key); }
    else if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); }
  };
  const num = (v: number | null | undefined) => (v == null ? "…" : v.toLocaleString());
  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setOpen((o) => !o)} onKeyDown={onKey} aria-haspopup="listbox" aria-expanded={open}
        title={alert ? "มีเรื่องที่ต้องรีบแก้ในตัวกรองนี้" : undefined}
        className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-sm ${active ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"} ${className}`}>
        <span className={active ? "text-violet-600" : "text-slate-500"}>{label}:</span>
        <span className="max-w-[12rem] truncate">{cur?.label ?? "ทั้งหมด"}</span>
        {cur && <span className="text-xs tabular-nums opacity-70">({num(cur.value)})</span>}
        <span className="text-[10px] text-slate-400">▾</span>
        {alert && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />}
      </button>
      <FloatingDropdown anchorRef={btnRef} open={open} onClose={() => setOpen(false)} minWidth={220} maxWidth={320}>
        <div className="rounded-xl border border-slate-200 bg-white p-1 shadow-lg" onKeyDown={onKey}>
          {shown.length >= searchAt && (
            <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder="ค้นในรายการ"
              className="mb-1 h-8 w-full rounded-md border border-slate-200 px-2 text-sm outline-none focus:border-violet-300" />
          )}
          <div role="listbox" className="overflow-y-auto" style={{ maxHeight: "var(--fd-max-h, 320px)" }}>
            {list.length === 0 ? <div className="px-2 py-2 text-xs text-slate-400">ไม่พบ</div> : list.map((c, i) => {
              const on = c.key === value;
              return (
                <button key={c.key} type="button" role="option" aria-selected={on} onMouseEnter={() => setHi(i)} onClick={() => pick(c.key)}
                  title={typeof c.hint === "string" ? c.hint : undefined}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${i === hi ? "bg-slate-50" : ""} ${on ? "font-medium text-violet-800" : "text-slate-700"}`}>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${c.alert && (c.value ?? 0) > 0 ? "bg-rose-500" : DOT[c.tone ?? "neutral"]}`} />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  <span className="text-xs tabular-nums text-slate-400">{num(c.value)}</span>
                  <span className={`w-3 text-xs text-violet-600 ${on ? "" : "invisible"}`}>✓</span>
                </button>
              );
            })}
          </div>
        </div>
      </FloatingDropdown>
    </>
  );
}
