"use client";

/** คำค้น Pinterest ของหมวด — กดคำ = เปิดหน้าค้นหา Pinterest แท็บใหม่ · ปุ่มข้างคำ = คัดลอกไปค้นที่อื่น */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { pinterestSearchUrl } from "@/lib/trend-themes";

export function SearchTerms({ terms }: { terms: string[] }) {
  const t = useT();
  const toast = useToast();
  const copy = async (s: string) => {
    try { await navigator.clipboard.writeText(s); toast.success(t(`คัดลอก "${s}" แล้ว`, `Copied "${s}"`)); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };
  return (
    <ul className="space-y-1.5">
      {terms.map((s) => (
        <li key={s} className="flex gap-1.5">
          <a href={pinterestSearchUrl(s)} target="_blank" rel="noopener noreferrer" title={t(`ค้น "${s}" ใน Pinterest`, `Search Pinterest for "${s}"`)}
            className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg bg-rose-50 px-3 py-1.5 text-sm text-rose-700 hover:bg-rose-100">
            <span className="min-w-0 break-words">{s}</span><Icon name="external-link" className="shrink-0" />
          </a>
          <button type="button" onClick={() => void copy(s)} aria-label={t(`คัดลอก ${s}`, `Copy ${s}`)} title={t("คัดลอกคำ", "Copy")}
            className="flex w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"><Icon name="copy" /></button>
        </li>
      ))}
    </ul>
  );
}

/** ปุ่มบนการ์ดหน้าแรก: ค้นด้วยคำแรก */
export function SearchTermButton({ terms }: { terms: string[] }) {
  const t = useT();
  if (!terms.length) return null;
  return (
    <a href={pinterestSearchUrl(terms[0])} target="_blank" rel="noopener noreferrer" title={t(`ค้น "${terms[0]}" ใน Pinterest`, `Search Pinterest for "${terms[0]}"`)}
      className="mx-3 mb-3 flex min-h-8 items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1 text-xs text-rose-700 hover:bg-rose-100">
      <Icon name="search" className="shrink-0" /><span className="min-w-0 flex-1 truncate">{terms[0]}</span>
      {terms.length > 1 && <span className="shrink-0 text-rose-400">+{terms.length - 1}</span>}
    </a>
  );
}
