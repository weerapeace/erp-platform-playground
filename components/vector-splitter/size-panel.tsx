"use client";
/**
 * ✂️ ตัวแยกชิ้น — ช่องตั้งขนาด PNG: หน่วย px / ซม. (ที่ DPI) / % ของขนาดจริง · คงสัดส่วน (กำหนดด้านยาว)
 *   แบบตั้งต้นขนาดพิมพ์ + "บันทึกแบบนี้" เก็บแบบของฉันไว้ใช้ครั้งหน้า (จำในเครื่อง · ลบได้)
 *   ตรรกะ = lib/split-size (มีเทสต์)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import {
  DPI_OPTIONS, SIZE_PRESETS, convertSpec, isValidSpec, sizeLabel, targetLongPx,
  type SizePreset, type SizeUnit, type SplitSizeSpec,
} from "@/lib/split-size";

const MY_KEY = "erp.split.size-presets";

function loadMine(): SizePreset[] {
  try { const a = JSON.parse(localStorage.getItem(MY_KEY) || "[]"); return Array.isArray(a) ? a.filter((p) => p && isValidSpec(p.spec)) : []; } catch { return []; }
}

export function SplitSizePanel({ spec, onChange, sampleLong, unitsPerInch, sampleBox }: {
  spec: SplitSizeSpec; onChange: (s: SplitSizeSpec) => void;
  /** ด้านยาวของชิ้นแรก (หน่วยไฟล์) — ไว้โชว์ว่าได้กี่ px / สลับหน่วยให้ขนาดเท่าเดิม */
  sampleLong: number; unitsPerInch: number;
  sampleBox?: { w: number; h: number };
}) {
  const t = useT();
  const [mine, setMine] = useState<SizePreset[]>([]);
  useEffect(() => { setMine(loadMine()); }, []);
  const saveMine = (list: SizePreset[]) => { setMine(list); try { localStorage.setItem(MY_KEY, JSON.stringify(list)); } catch { /* เต็ม = ไม่จำ */ } };
  const px = targetLongPx(spec, sampleLong, unitsPerInch);
  const ratio = sampleBox && sampleBox.w && sampleBox.h ? sampleBox.h / sampleBox.w : 1;
  const other = Math.round(ratio >= 1 ? px / ratio : px * ratio);
  const same = (a: SplitSizeSpec, b: SplitSizeSpec) => a.unit === b.unit && a.value === b.value && (a.unit === "px" || a.dpi === b.dpi);
  const UNITS: { v: SizeUnit; label: string }[] = [{ v: "px", label: "px" }, { v: "cm", label: t("ซม.", "cm") }, { v: "pct", label: "%" }];

  return (
    <div>
      <p className="text-[12px] text-slate-500 mb-1">{t("ขนาด PNG (ด้านยาว · คงสัดส่วน)", "PNG size (long side · keeps ratio)")}</p>
      <div className="flex gap-1 mb-1.5">
        {UNITS.map((u) => (
          <button key={u.v} type="button" onClick={() => onChange(convertSpec(spec, u.v, sampleLong, unitsPerInch))}
            className={`flex-1 h-7 text-[12px] rounded-lg border ${spec.unit === u.v ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 hover:bg-slate-50"}`}>{u.label}</button>
        ))}
      </div>
      <div className="flex items-center gap-1.5 text-[12px]">
        <input type="number" min={spec.unit === "px" ? 16 : 0.1} step={spec.unit === "cm" ? 0.1 : 1} value={spec.value}
          onChange={(e) => onChange({ ...spec, value: Number(e.target.value) })}
          className="w-20 h-8 px-2 border border-slate-200 rounded-lg" aria-label={t("ขนาด", "Size")} />
        <span className="text-slate-500">{spec.unit === "px" ? "px" : spec.unit === "cm" ? t("ซม.", "cm") : "%"}</span>
        {spec.unit !== "px" && (
          <select value={spec.dpi} onChange={(e) => onChange({ ...spec, dpi: Number(e.target.value) })} className="h-8 text-[12px] border border-slate-200 rounded-lg" aria-label="DPI">
            {DPI_OPTIONS.map((d) => <option key={d} value={d}>{d} DPI</option>)}
          </select>
        )}
      </div>
      <p className="text-[11px] text-slate-400 mt-0.5">
        {t("ชิ้นแรกได้", "First piece")} ≈ {ratio >= 1 ? `${other} × ${px}` : `${px} × ${other}`} px
        {px > 3200 && <span className="block text-amber-600">{t("ใหญ่มาก — PNG อาจเกิน 4MB ที่ระบบรับได้ ลองลดขนาดหรือ DPI", "Very large — PNG may exceed the 4MB limit")}</span>}
      </p>
      <div className="flex flex-wrap gap-1 mt-1.5">
        {SIZE_PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => onChange(p.spec)} title={sizeLabel(p.spec)}
            className={`h-6 px-2 text-[11px] rounded-full border ${same(p.spec, spec) ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{p.label}</button>
        ))}
        {mine.map((p) => (
          <span key={p.id} className={`inline-flex items-center h-6 rounded-full border text-[11px] ${same(p.spec, spec) ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
            <button type="button" onClick={() => onChange(p.spec)} className="pl-2 pr-1" title={sizeLabel(p.spec)}>{p.label}</button>
            <button type="button" onClick={() => saveMine(mine.filter((x) => x.id !== p.id))} className="pr-1.5 text-slate-400 hover:text-rose-600" aria-label={t("ลบแบบนี้", "Remove preset")}>×</button>
          </span>
        ))}
        {![...SIZE_PRESETS, ...mine].some((p) => same(p.spec, spec)) && isValidSpec(spec) && (
          <button type="button" onClick={() => saveMine([...mine, { id: `my${Date.now()}`, label: sizeLabel(spec).replace(/ ≈.*$/, ""), spec, custom: true }].slice(-8))}
            className="h-6 px-2 text-[11px] rounded-full border border-dashed border-slate-300 text-slate-500 hover:text-indigo-600">+ {t("บันทึกแบบนี้", "Save preset")}</button>
        )}
      </div>
    </div>
  );
}
