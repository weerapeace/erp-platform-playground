"use client";
/**
 * คลังไฟล์: หาไฟล์ใหญ่ + ตัวเลขพื้นที่ที่ประหยัดได้ (ข้อเสนอ 1 · เจ้าของเลือก 2026-12-06)
 *   ปุ่ม "ใหญ่สุดก่อน" + ตัวเลือก "ใหญ่กว่า X MB" → ส่งไป GET /api/assets (sort=size_desc · min_mb)
 *   ป้าย "ประหยัดไปแล้ว" = GET /api/assets/resize (รวมจากประวัติย่อไซส์แบบแทนที่ ไม่นับรอบที่กู้คืน)
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useRefresh } from "@/lib/refresh-bus";
import { fmtBytes } from "@/lib/image-library-resize";

export type SizeFilter = { sizeDesc: boolean; minMb: number };
export const NO_SIZE_FILTER: SizeFilter = { sizeDesc: false, minMb: 0 };

/** ใส่ค่าตัวกรองลง query ของ /api/assets */
export function applySizeFilter(p: URLSearchParams, f: SizeFilter) {
  if (f.sizeDesc) p.set("sort", "size_desc");
  if (f.minMb > 0) p.set("min_mb", String(f.minMb));
}

const MB_CHOICES = [0, 1, 2, 5];

export function BigFileFilter({ value, onChange }: { value: SizeFilter; onChange: (v: SizeFilter) => void }) {
  const t = useT();
  const [stats, setStats] = useState<{ files: number; saved_bytes: number; big_files: number } | null>(null);
  const load = () => { apiFetch("/api/assets/resize").then((r) => r.json()).then((j) => { if (j?.data) setStats(j.data); }).catch(() => {}); };
  useEffect(load, []);
  useRefresh(load);
  const on = value.sizeDesc || value.minMb > 0;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => onChange({ ...value, sizeDesc: !value.sizeDesc })} title={t("เรียงไฟล์ใหญ่สุดขึ้นก่อน", "Largest files first")}
        className={`h-8 px-3 text-[13px] rounded-lg border inline-flex items-center gap-1 ${value.sizeDesc ? "bg-indigo-50 border-indigo-300 text-indigo-700 font-medium" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
        <Icon value="i:arrows-sort" /> {t("ใหญ่สุดก่อน", "Largest first")}
      </button>
      <select value={value.minMb} onChange={(e) => onChange({ ...value, minMb: Number(e.target.value) })} aria-label={t("ขนาดไฟล์", "File size")}
        className={`h-8 px-2 text-[13px] rounded-lg border ${value.minMb > 0 ? "bg-indigo-50 border-indigo-300 text-indigo-700" : "bg-white border-slate-200 text-slate-600"}`}>
        {MB_CHOICES.map((mb) => <option key={mb} value={mb}>{mb === 0 ? t("ทุกขนาด", "Any size") : t(`ใหญ่กว่า ${mb} MB`, `Over ${mb} MB`)}{mb === 1 && stats ? ` (${stats.big_files})` : ""}</option>)}
      </select>
      {on && <button type="button" onClick={() => onChange({ sizeDesc: false, minMb: 0 })} className="h-8 px-2 text-[12px] text-slate-500 hover:text-slate-700" title={t("ล้างตัวกรองขนาด", "Clear size filter")}>×</button>}
      {stats && stats.saved_bytes > 0 && (
        <span className="h-8 px-2.5 inline-flex items-center rounded-lg bg-emerald-50 text-emerald-700 text-[12px]" title={t(`ย่อแบบแทนที่ไปแล้ว ${stats.files} รูป`, `${stats.files} images resized in place`)}>
          {t("ย่อไปแล้วประหยัด", "Saved by resizing")} {fmtBytes(stats.saved_bytes)}
        </span>
      )}
    </span>
  );
}
