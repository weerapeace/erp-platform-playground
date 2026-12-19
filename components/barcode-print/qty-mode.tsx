"use client";

/**
 * ตัวเลือก "จำนวนดวง" ตอนสั่งพิมพ์ฉลากจากรายการ — ของกลาง (หน้านับสต๊อก · สินค้าใหม่ · หน้าพิมพ์บาร์โค้ด)
 *   const qm = useLabelQtyMode();
 *   <LabelQtyModePicker state={qm} />
 *   openLabelPrint(rows.map((r) => ({ skuId: r.id, qty: qm.qtyFor(r.counted) })));
 * - ตามจำนวนนับ (ค่าเริ่มต้น) · 1 ดวง · ใส่เอง (ทุกรายการเท่ากัน แก้รายตัวต่อได้บนหน้าพิมพ์)
 * - จำค่าที่เลือกต่อเครื่อง (localStorage) — เปิดหน้าใหม่ไม่ต้องเลือกซ้ำ
 */
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { clampQty, labelQty, type LabelQtyMode } from "./labels";

const KEY = "barcode_qty_mode";
type Saved = { mode: LabelQtyMode; custom: number };

export type LabelQtyModeState = {
  mode: LabelQtyMode; setMode: (m: LabelQtyMode) => void;
  custom: number; setCustom: (n: number) => void;
  /** จำนวนดวงของรายการหนึ่งตามโหมดที่เลือก */
  qtyFor: (counted: number | null | undefined) => number;
};

export function useLabelQtyMode(): LabelQtyModeState {
  const [s, setS] = useState<Saved>({ mode: "count", custom: 1 });
  useEffect(() => {
    try { const raw = localStorage.getItem(KEY); if (raw) { const v = JSON.parse(raw) as Partial<Saved>; setS({ mode: v.mode === "one" || v.mode === "custom" ? v.mode : "count", custom: clampQty(v.custom ?? 1) }); } } catch { /* ignore */ }
  }, []);
  const save = useCallback((next: Saved) => { setS(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ } }, []);
  return {
    mode: s.mode, custom: s.custom,
    setMode: (mode) => save({ ...s, mode }),
    setCustom: (n) => save({ ...s, custom: clampQty(n) }),
    qtyFor: (counted) => labelQty(s.mode, counted, s.custom),
  };
}

export function LabelQtyModePicker({ state, className = "", countLabel }: { state: LabelQtyModeState; className?: string; countLabel?: string }) {
  const t = useT();
  const opts: { key: LabelQtyMode; label: string; title: string }[] = [
    { key: "count", label: countLabel ?? t("ตามจำนวนนับ", "As counted"), title: t("จำนวนดวง = จำนวนที่นับได้ของแต่ละรายการ", "Labels = counted quantity of each item") },
    { key: "one", label: t("1 ดวง", "1 each"), title: t("รายการละ 1 ดวง", "One label per item") },
    { key: "custom", label: t("ใส่เอง", "Custom"), title: t("ทุกรายการเท่ากันตามที่ใส่ · แก้รายตัวได้บนหน้าพิมพ์", "Same number for every item · adjust each on the print page") },
  ];
  return (
    <div className={`inline-flex flex-wrap items-center gap-1 text-xs ${className}`}>
      <span className="text-slate-500">{t("จำนวนดวง", "Labels")}:</span>
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-200" role="radiogroup" aria-label={t("จำนวนดวง", "Labels")}>
        {opts.map((o) => (
          <button key={o.key} type="button" role="radio" aria-checked={state.mode === o.key} title={o.title} onClick={() => state.setMode(o.key)}
            className={`h-8 px-2.5 ${state.mode === o.key ? "bg-blue-50 font-medium text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"} border-l border-slate-200 first:border-l-0`}>{o.label}</button>
        ))}
      </div>
      {state.mode === "custom" && (
        <input type="number" min={1} max={999} value={state.custom} onChange={(e) => state.setCustom(Number(e.target.value))}
          aria-label={t("จำนวนดวงต่อรายการ", "Labels per item")} className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-center tabular-nums" />
      )}
    </div>
  );
}
