"use client";

// ============================================================
// การ์ดเทรนด์ของกลาง: รูปอ้างอิง 4 รูปแรก + จำนวนรูป (การ์ดเล็ก/รูปน้อยกว่า 4 = รูปปกรูปเดียว) · ชื่อ · แถบสี · เห็นเมื่อ
// ใช้ที่: หน้ารายการ /tasks/trends + TrendStrip บนแดชบอร์ดงาน
// ============================================================

import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import type { TrendItem } from "@/lib/creative-trends-server";

/** เรียงใหม่ก่อน: เห็นเมื่อ (start_date) → แก้ล่าสุด */
export function sortTrendsNewest(a: TrendItem, b: TrendItem): number {
  const ka = a.start_date ?? a.updated_at.slice(0, 10), kb = b.start_date ?? b.updated_at.slice(0, 10);
  return ka === kb ? b.updated_at.localeCompare(a.updated_at) : kb.localeCompare(ka);
}

/** "2026-12-02" → "2 ธ.ค." (ไม่ผ่าน UTC กันวันร่น) */
export const fmtThaiDate = (d: string | null) => {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};

export function TrendCard({ trend, onOpen, onRestore, compact = false }: { trend: TrendItem; onOpen: () => void; onRestore?: () => void; compact?: boolean }) {
  const t = useT();
  const mosaic = !compact && trend.ref_images.length >= 4 ? trend.ref_images.slice(0, 4) : null;
  return (
    <div onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }}
      className="cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-colors hover:border-violet-300 hover:shadow">
      <div className={`relative flex ${compact ? "h-24" : "aspect-[4/3]"} items-center justify-center border-b border-slate-100 bg-slate-100`}>
        {mosaic
          ? <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {mosaic.map((k) => <img key={k} src={r2ImageUrl(k, 400) ?? ""} alt="" className="h-full min-h-0 w-full object-cover" loading="lazy" />)}
            </div>
          : trend.cover_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={trend.cover_url} alt={trend.title} className="h-full w-full object-cover" loading="lazy" />
          : <span className="text-xs text-slate-300">{t("ยังไม่มีรูปอ้างอิง", "No reference image")}</span>}
        {!compact && trend.ref_images.length > 1 && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-white/90 px-1.5 py-0.5 text-[11px] text-slate-600">{t(`${trend.ref_images.length} รูป`, `${trend.ref_images.length} images`)}</span>
        )}
      </div>
      <div className={compact ? "p-2" : "p-3"}>
        <p className="line-clamp-2 text-sm font-semibold leading-snug text-slate-800">{trend.title}</p>
        {!compact && trend.summary && <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{trend.summary}</p>}
        {trend.colors.length > 0 && (
          <div className="mt-1.5 flex gap-1">
            {trend.colors.map((c) => <span key={c} title={c} className="h-3.5 w-5 rounded border border-slate-200" style={{ background: c }} />)}
          </div>
        )}
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
          {trend.start_date && <span>{t("เห็นเมื่อ", "Seen")} {fmtThaiDate(trend.start_date)}</span>}
          {!trend.is_active && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">{t("ในกรุ", "Archived")}</span>}
          {trend.is_active && !trend.is_valid && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700">{t("เลยวันใช้แล้ว", "Expired")}</span>}
          {!compact && trend.brand_name && <span className="ml-auto truncate">{trend.brand_name}</span>}
        </div>
        {!trend.is_active && onRestore && (
          <button onClick={(e) => { e.stopPropagation(); onRestore(); }} className="mt-2 h-7 w-full rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
        )}
      </div>
    </div>
  );
}
