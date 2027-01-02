"use client";

// ============================================================
// คอลัมน์ข้อมูลของเทรนด์ (ดูอย่างเดียว) — คู่กับผนังรูปในหน้า /tasks/trends/[id]
//   รายละเอียด · เราจะใช้ยังไง · โทนสี (กดคัดลอกรหัส) · เห็นที่ไหน/เมื่อไหร่ · แบรนด์ · กด "แก้ไข" = สลับเป็น TrendFields
// ============================================================

import type { ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { TREND_PLATFORMS, isHttpUrl } from "@/lib/creative-trends-meta";
import type { TrendDraft } from "./trend-form";

/** โทนสี — กดคัดลอกรหัส */
export function ColorSwatches({ colors }: { colors: string[] }) {
  const t = useT();
  const toast = useToast();
  const copy = async (c: string) => {
    try { await navigator.clipboard.writeText(c); toast.success(t(`คัดลอก ${c} แล้ว`, `Copied ${c}`)); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button key={c} type="button" onClick={() => void copy(c)} title={t("กดเพื่อคัดลอกรหัสสี", "Click to copy")} className="text-center">
          <span className="block h-10 w-12 rounded-lg border border-slate-200" style={{ background: c }} />
          <span className="mt-0.5 block text-[11px] uppercase text-slate-500">{c.slice(1)}</span>
        </button>
      ))}
    </div>
  );
}

export function TrendInfo({ value: v, brandName, isValid, onEdit }: {
  value: TrendDraft; brandName: string | null; isValid: boolean; onEdit?: () => void;
}) {
  const t = useT();
  const blank = (th: string, en: string) => onEdit
    ? <button type="button" onClick={onEdit} className="text-sm text-violet-600 hover:underline">＋ {t(th, en)}</button>
    : <span className="text-sm text-slate-400">—</span>;
  // แยกปี/เดือน/วันเอง — ไม่ผ่าน UTC กันวันร่น
  const date = (d: string) => {
    if (!d) return "";
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short", year: "numeric" });
  };
  const platforms = TREND_PLATFORMS.filter((p) => v.platforms.includes(p.value));

  return (
    <div className="space-y-4">
      <InfoRow label={t("รายละเอียด", "Details")}>
        {v.summary ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-800">{v.summary}</p> : blank("เพิ่มรายละเอียด", "Add details")}
      </InfoRow>
      <InfoRow label={t("เราจะใช้ยังไง", "How we use it")}>
        {v.how_to_use ? <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-800">{v.how_to_use}</p> : blank("เพิ่มวิธีใช้", "Add how we use it")}
      </InfoRow>
      <InfoRow label={t("โทนสี", "Colour tone")}>
        {v.colors.length ? <ColorSwatches colors={v.colors} /> : blank("เพิ่มโทนสี", "Add colours")}
      </InfoRow>
      <InfoRow label={t("เห็นที่ไหน", "Where it was seen")}>
        {platforms.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-700">
            {platforms.map((p) => <span key={p.value} className="inline-flex items-center gap-1"><Icon value={p.icon} />{p.value === "website" ? t("เว็บไซต์", "Website") : p.value === "print" ? t("สื่อสิ่งพิมพ์", "Print") : p.label}</span>)}
          </div>
        )}
        {isHttpUrl(v.source_url) && <a href={v.source_url} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-sm text-violet-600 hover:underline">{v.source_url}</a>}
        {!platforms.length && !isHttpUrl(v.source_url) && blank("เพิ่มที่มา", "Add source")}
      </InfoRow>
      <div className="grid grid-cols-2 gap-3">
        <InfoRow label={t("เห็นเมื่อ", "Seen on")}><p className="text-sm text-slate-700">{date(v.start_date) || "—"}</p></InfoRow>
        <InfoRow label={t("ใช้ได้ถึง", "Valid until")}>
          <p className="text-sm text-slate-700">{date(v.end_date) || t("ไม่กำหนด", "No limit")}
            {!isValid && v.end_date && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">{t("หมดช่วง", "Expired")}</span>}</p>
        </InfoRow>
      </div>
      <InfoRow label={t("แบรนด์", "Brand")}><p className="text-sm text-slate-700">{brandName ?? t("ใช้ได้ทุกแบรนด์", "All brands")}</p></InfoRow>
    </div>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return <div><p className="mb-1 text-xs text-slate-500">{label}</p>{children}</div>;
}
