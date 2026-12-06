"use client";
/**
 * "ใช้ในงานออกแบบ: …" ในป๊อปอัลบั้ม Contents (สเปก 3-content-captions §11 · แบบ A ผูกผ่านสินค้า)
 * ใบงาน Design Dashboard ที่มีสินค้า (Parent SKU) เดียวกับอัลบั้ม — กดเปิดใบงานแท็บใหม่ · ข้อมูล GET /api/design-sheet-links?codes=
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";

type Sheet = { id: string; code: string; name: string };

export function AlbumDesignSheets({ codes }: { codes: readonly string[] }) {
  const t = useT();
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const key = codes.join(",");
  useEffect(() => {
    if (!key) { setSheets([]); return; }
    let alive = true;
    apiFetch(`/api/design-sheet-links?codes=${encodeURIComponent(key)}`)
      .then(async (r) => { const j = (await r.json().catch(() => ({}))) as { data?: { sheets: Sheet[] } }; if (alive) setSheets(r.ok ? j.data?.sheets ?? [] : []); })
      .catch(() => { if (alive) setSheets([]); });
    return () => { alive = false; };
  }, [key]);
  if (!key || sheets === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="text-slate-500">{t("ใช้ในงานออกแบบ:", "Used in design sheets:")}</span>
      {sheets.length ? sheets.map((s) => (
        <a key={s.id} href={`/master/design-dashboard?open=${encodeURIComponent(s.id)}`} target="_blank" rel="noopener noreferrer"
          className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-sky-50 px-2 py-0.5 text-sky-800 hover:bg-sky-100" title={s.name}>
          <Icon value="i:file-text" /><span className="font-mono">{s.code}</span><span className="truncate text-sky-700/80">{s.name}</span>
        </a>
      )) : <span className="text-slate-400">{t("ยังไม่ได้ใช้ในงานออกแบบ", "Not in any design sheet yet")}</span>}
    </div>
  );
}
