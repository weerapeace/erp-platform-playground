"use client";
/**
 * บรรทัดชื่อแบบไม่บังคับ (เจ้าของเลือก 2027-01-02) — ว่าง = ใช้ชื่อที่ระบบตั้งจากประเภทงาน + สินค้า · กดดินสอแก้เองได้
 * ใช้ร่วม: ป๊อปเพิ่มแผน · ป๊อปสร้างคอนเทนต์ · กติกาตั้งชื่อ = lib/content-plan-presets (autoPlanTitle / fallbackPlanTitle)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

export function AutoTitle({ label, value, auto, autoValue, onChange, onAuto }: {
  label: string; value: string; auto: boolean; autoValue: string;
  onChange: (v: string) => void;
  /** กลับไปใช้ชื่อที่ระบบตั้ง */
  onAuto: () => void;
}) {
  const t = useT();
  const [edit, setEdit] = useState(false);
  const done = () => { setEdit(false); if (!value.trim()) onAuto(); };
  if (edit) return (
    <label className="block">
      <span className="text-xs font-medium text-slate-600">{label} <span className="font-normal text-slate-400">({t("เว้นว่าง = ให้ระบบตั้งให้", "leave empty for an automatic name")})</span></span>
      <input autoFocus value={value} maxLength={300} placeholder={autoValue} onChange={(e) => onChange(e.target.value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(); } }}
        className="mt-1 h-10 w-full rounded-lg border border-violet-300 px-3 text-sm" />
    </label>
  );
  return (
    <div className="flex min-h-9 items-center gap-1.5 text-sm">
      <span className="shrink-0 text-xs text-slate-500">{label}{auto ? ` (${t("ตั้งให้เอง", "automatic")})` : ""}:</span>
      <button type="button" onClick={() => setEdit(true)} title={value || autoValue} className="min-w-0 truncate py-1 text-left font-medium text-slate-900 hover:text-violet-700">{value || autoValue}</button>
      <button type="button" onClick={() => setEdit(true)} title={t("แก้ชื่อเอง", "Edit name")} aria-label={t("แก้ชื่อเอง", "Edit name")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-violet-700"><Icon value="i:pencil" /></button>
      {!auto && autoValue !== value && (
        <button type="button" onClick={onAuto} className="ml-auto shrink-0 text-[11px] text-violet-700 hover:underline"><Icon value="i:refresh" size={11} className="mr-0.5" />{t("ใช้ชื่ออัตโนมัติ", "Use automatic name")}</button>
      )}
    </div>
  );
}
