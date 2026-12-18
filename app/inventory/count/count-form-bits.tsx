"use client";

/**
 * ชิ้นเล็กที่ฟอร์มสินค้าในหน้านับใช้ร่วมกัน (ฟอร์มสินค้าใหม่ + แถบข้อมูลสินค้า SKU เดิม) — เจ้าของเลือกแบบ B 2026-12-18
 *   SizeCell     = ช่องตัวเลขแบบกะทัดรัด ชื่อช่องอยู่ในกล่อง (กว้าง 2.5) · ใช้เป็นตาราง 3 คอลัมน์ (มือถือ 2)
 *   SuggestChips = ชิป "แนะนำ" จากชื่อสินค้า (เทียบคำกับรายการตัวเลือกที่มี · ไม่ใช้ AI · ไม่เสียเงิน) กดชิป = เลือก
 */
import { useMemo } from "react";
import { useT } from "@/components/i18n";

/** กลุ่มแท็ก "สถานะการใช้" (ขายออนไลน์ · ใช้บ่อย · ไม่ค่อยได้ใช้ · ใช้ในงานลูกค้าบ่อย) — สร้างในแท็กกลาง 2026-12-18 */
export const USAGE_GROUP = "สถานะการใช้";

export const SIZE_GRID = "grid grid-cols-2 gap-1.5 sm:grid-cols-3";

export function SizeCell({ label, value, onChange, disabled, bad, className = "" }: {
  label: string; value: string; onChange: (v: string) => void; disabled?: boolean; bad?: boolean; className?: string;
}) {
  return (
    <label className={`flex h-9 items-center gap-1.5 rounded-lg border px-2 text-sm focus-within:border-blue-400 ${bad ? "border-red-400" : "border-slate-200"} ${disabled ? "bg-slate-50 text-slate-500" : "bg-white"} ${className}`}>
      <span className="shrink-0 text-[11px] text-slate-400">{label}</span>
      <input inputMode="decimal" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-center tabular-nums outline-none" />
    </label>
  );
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** ตัวเลือกที่ชื่อโผล่ในชื่อสินค้า — ชื่อยาวกว่ามาก่อน (ตรงกว่า) · ตัดตัวที่เลือกอยู่แล้ว · สูงสุด 3 */
export function suggestFromName<T extends { id: string; name: string }>(name: string, items: T[], currentId?: string | null, max = 3): T[] {
  const n = norm(name);
  if (n.length < 2) return [];
  return items
    .filter((it) => it.id !== currentId && norm(it.name).length >= 2 && n.includes(norm(it.name)))
    .sort((a, b) => norm(b.name).length - norm(a.name).length)
    .slice(0, max);
}

export function SuggestChips<T extends { id: string; name: string }>({ name, items, currentId, onPick, disabled }: {
  name: string; items: T[]; currentId?: string | null; onPick: (it: T) => void; disabled?: boolean;
}) {
  const t = useT();
  const hits = useMemo(() => suggestFromName(name, items, currentId), [name, items, currentId]);
  if (disabled || !hits.length) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className="text-[10px] text-slate-400">{t("แนะนำจากชื่อ", "From the name")}</span>
      {hits.map((it) => (
        <button key={it.id} type="button" onClick={() => onPick(it)}
          className="rounded-full border border-dashed border-blue-300 px-2 py-0.5 text-[11px] text-blue-700 hover:bg-blue-50">{it.name}</button>
      ))}
    </div>
  );
}
