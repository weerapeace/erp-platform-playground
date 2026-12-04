"use client";

/**
 * สรุปต้นทุนต่อชิ้นของสูตร BOM (หน้าแก้สูตร · 2026-12-04 · ข้อเสนอ 6)
 *   วัตถุดิบ = ปริมาณในสูตร (รวม % เผื่อเสียแล้ว) × ราคามาตรฐานของ SKU (standard_price)
 *   งานเหมา = อัตรา × จำนวนต่อชิ้น · ค่าแรง = รวมอัตราช่าง
 * สิทธิ์: products.cost.view เท่านั้น (หน้าแม่เช็กก่อนแสดง) · อ่านอย่างเดียว ไม่บันทึกอะไร
 * ข้อมูลราคา: /api/bom/components?ids= (ของกลางเดียวกับตัวเลือกวัตถุดิบ)
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import type { BomComponent } from "@/app/api/bom/components/route";
import type { EditorLine } from "./line-editor";
import type { PieceLine } from "./piecework-lines";
import type { LaborLine } from "./labor-rates";

const money = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function bomCostTotals(lines: EditorLine[], piecework: PieceLine[], labor: LaborLine[], priceById: Record<string, number | null>) {
  let mat = 0; let missing = 0;
  for (const l of lines) {
    if (!l.component_id && !l.component_sku) continue;
    const p = l.component_id ? priceById[l.component_id] : null;
    if (p == null) { missing++; continue; }
    mat += (Number(l.qty) || 0) * p;
  }
  const piece = piecework.reduce((s, p) => s + (Number(p.rate) || 0) * (Number(p.qty_per) || 0), 0);
  const lab = labor.reduce((s, l) => s + (Number(l.rate) || 0), 0);
  return { mat, piece, lab, total: mat + piece + lab, missing };
}

export function BomCostSummary({ lines, piecework, labor }: { lines: EditorLine[]; piecework: PieceLine[]; labor: LaborLine[] }) {
  const t = useT();
  const ids = useMemo(() => [...new Set(lines.map((l) => l.component_id).filter(Boolean) as string[])].sort().join(","), [lines]);
  const [prices, setPrices] = useState<Record<string, number | null> | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!ids) { setPrices({}); return; }
    let alive = true; setErr(false);
    apiFetch(`/api/bom/components?ids=${ids}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const m: Record<string, number | null> = {};
      for (const c of (j.data ?? []) as BomComponent[]) m[c.id] = c.standard_price == null ? null : Number(c.standard_price);
      setPrices(m);
    }).catch(() => { if (alive) setErr(true); });
    return () => { alive = false; };
  }, [ids]);

  const s = bomCostTotals(lines, piecework, labor, prices ?? {});
  const rows: [string, number, string][] = [
    [t("วัตถุดิบ", "Materials"), s.mat, "bg-indigo-500"],
    [t("งานเหมา", "Piecework"), s.piece, "bg-amber-500"],
    [t("ค่าแรง", "Labor"), s.lab, "bg-emerald-500"],
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      {err && <p className="mb-2 text-xs text-rose-600">{t("โหลดราคาวัตถุดิบไม่สำเร็จ ลองเปิดใหม่", "Could not load material prices — reopen to retry")}</p>}
      <div className="grid gap-2 sm:grid-cols-4">
        {rows.map(([label, v, dot]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><span className={`h-2 w-2 rounded-full ${dot}`} />{label}</div>
            <div className="text-base font-semibold tabular-nums text-slate-800">{prices === null && label === rows[0][0] ? "…" : `฿${money(v)}`}</div>
          </div>
        ))}
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2">
          <div className="text-[11px] text-blue-700">{t("รวมต่อชิ้น", "Total per unit")}</div>
          <div className="text-lg font-bold tabular-nums text-blue-800">฿{money(s.total)}</div>
        </div>
      </div>
      {s.total > 0 && (
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-200">
          {rows.map(([label, v, dot]) => v > 0 && <div key={label} className={dot} style={{ width: `${(v / s.total) * 100}%` }} title={`${label} ${money(v)}`} />)}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">
        {t("วัตถุดิบ = ปริมาณในสูตร (รวมเผื่อเสีย) × ราคามาตรฐานของ SKU · สูตรหลายไซส์คิดจากค่าหลัก", "Materials = qty in BOM (incl. waste) × SKU standard price · multi-size BOMs use the base values")}
        {s.missing > 0 && <span className="ml-1 text-amber-600">· {t(`${s.missing} บรรทัดยังไม่มีราคามาตรฐาน (ไม่นับ)`, `${s.missing} lines have no standard price (not counted)`)}</span>}
      </p>
    </div>
  );
}
