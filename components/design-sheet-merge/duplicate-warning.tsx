"use client";
/**
 * ⚠️ เตือนใบซ้ำตอนสร้างใบงานใหม่ (ข้อเสนอ 3 ที่เจ้าของเลือก 2026-12-11)
 * พิมพ์ชื่อ/เลือกแบรนด์/ใส่ Parent SKU → ถ้ามีใบที่ชื่อเหมือน/คล้าย (แบรนด์เดียวกัน) หรือรหัส Parent SKU ซ้ำ → ขึ้นกล่องเตือน + เปิดดูในแท็บใหม่
 * ไม่บล็อกการบันทึก (บางทีตั้งใจเปิดใบใหม่จริง) · กด "ไม่ใช่ใบซ้ำ" = ซ่อน · กติกาเทียบ: findDuplicateSheets (lib/design-sheet-merge)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { DupHit } from "@/lib/design-sheet-merge";

export function DuplicateSheetWarning({ name, brandId, codes, excludeId }: { name: string; brandId?: string | null; codes?: string[]; excludeId?: string | null }) {
  const t = useT();
  const [hits, setHits] = useState<DupHit[]>([]);
  const [hidden, setHidden] = useState(false);
  const codeKey = (codes ?? []).join(",");

  useEffect(() => {
    const n = name.trim();
    if (n.length < 3 && !codeKey) { setHits([]); return; }
    let alive = true;
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ dup: "1", name: n, brand_id: brandId ?? "", codes: codeKey, exclude: excludeId ?? "" });
      apiFetch(`/api/design-sheets/merge?${qs.toString()}`).then((r) => r.json())
        .then((j) => { if (alive) { setHits(Array.isArray(j.data) ? j.data : []); setHidden(false); } }).catch(() => {});
    }, 600);
    return () => { alive = false; clearTimeout(timer); };
  }, [name, brandId, codeKey, excludeId]);

  if (hidden || hits.length === 0) return null;
  const reason = (h: DupHit) => h.reasons.includes("same_code") ? t("Parent SKU ซ้ำ", "Same Parent SKU")
    : h.reasons.includes("same_name") ? t("ชื่อเหมือนกัน", "Same name") : t("ชื่อคล้ายกัน", "Similar name");

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <div className="flex items-center gap-2">
        <Icon value="i:alert-triangle" />
        <span className="flex-1 font-medium">{t("มีใบงานที่คล้ายกันอยู่แล้ว — อาจเปิดซ้ำ", "Similar sheets already exist — possible duplicate")}</span>
        <button type="button" onClick={() => setHidden(true)} className="text-xs text-amber-700 underline">{t("ไม่ใช่ใบซ้ำ", "Not a duplicate")}</button>
      </div>
      <ul className="mt-1 space-y-0.5">
        {hits.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-x-2 text-xs">
            <code>{h.code}</code>
            <span className="min-w-0 truncate">{h.name}</span>
            <span className="rounded bg-amber-100 px-1 text-[11px]">{reason(h)}</span>
            <a href={`/master/design-dashboard?open=${encodeURIComponent(h.id)}`} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
              {t("เปิดดู", "Open")}
            </a>
          </li>
        ))}
      </ul>
      <div className="mt-1 text-[11px] text-amber-700">{t("ถ้าเป็นงานเดียวกัน ใช้ใบเดิมได้เลย หรือสร้างแล้วกด \"รวมกับใบอื่น…\" ที่การ์ดทีหลัง", "If it's the same job, use the existing sheet — or create it and use \"Merge with another…\" on the card later")}</div>
    </div>
  );
}
