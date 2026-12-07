"use client";

/**
 * รายการ "ต้องเติม" (สเปกภาคผนวก D) — สินค้าในรอบนับที่ข้อมูลไม่ครบ: รูป · ราคาซื้อ · ร้าน · ขนาด/วงใน
 *   บอกว่าขาดอะไร · กด "เติม" = เปิดป๊อปแก้ไปที่ช่องนั้น · กรองตามช่องที่ขาด · เรียงตามความสำคัญ/จำนวนที่นับ/รหัส
 *   ตัวคำนวณ = lib/count-item-edit (skuMissingData / newItemMissingData) · กรอกในรอบแล้ว (ยังไม่อัปเดต SKU หลัก) = นับว่าเติมแล้ว
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { MISSING_LABEL, sortFillRows, type MissingKey } from "@/lib/count-item-edit";
import { fmtQty, r2img } from "./count-edit-api";

export type FillItem = {
  key: string; kind: "sku" | "new"; code: string; name: string; imageKey: string | null;
  missing: MissingKey[]; counted: number; pendingMaster: boolean;
};

const FOCUS: Record<MissingKey, string> = { photo: "photo", buy_price: "buy_price", supplier: "buy_partner_id", size: "size_length_cm" };

export function CountFillList({ items, total, onFix }: { items: FillItem[]; total: number; onFix: (item: FillItem, focus: string) => void }) {
  const [only, setOnly] = useState<MissingKey | null>(null);
  const [by, setBy] = useState<"weight" | "qty" | "code">("weight");
  const counts = useMemo(() => {
    const c: Record<MissingKey, number> = { photo: 0, buy_price: 0, supplier: 0, size: 0 };
    for (const i of items) for (const m of i.missing) c[m]++;
    return c;
  }, [items]);
  const shown = useMemo(() => sortFillRows(only ? items.filter((i) => i.missing.includes(only)) : items, by), [items, only, by]);

  if (!items.length) {
    return <div className="px-3 py-8 text-center text-sm text-emerald-700"><Icon name="circle-check" /> ข้อมูลครบทุกรายการในรอบนี้ ({total})</div>;
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2">
        <button type="button" onClick={() => setOnly(null)} className={`rounded-full border px-2.5 py-0.5 text-xs ${only == null ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>ทั้งหมด {items.length}</button>
        {(Object.keys(MISSING_LABEL) as MissingKey[]).filter((k) => counts[k] > 0).map((k) => (
          <button key={k} type="button" onClick={() => setOnly(only === k ? null : k)}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${only === k ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>ไม่มี{MISSING_LABEL[k]} {counts[k]}</button>
        ))}
        <span className="flex-1" />
        <select value={by} onChange={(e) => setBy(e.target.value as typeof by)} className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600" aria-label="เรียงตาม">
          <option value="weight">เรียง: ขาดสำคัญสุดก่อน</option>
          <option value="qty">เรียง: นับได้มากสุดก่อน</option>
          <option value="code">เรียง: รหัส</option>
        </select>
      </div>
      <ul className="divide-y divide-slate-50 border-t border-slate-100">
        {shown.map((i) => (
          <li key={i.key} className="flex items-center gap-2 px-3 py-2 text-sm">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-slate-100">{i.imageKey && <img src={r2img(i.imageKey, 96)} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate"><span className="font-mono text-xs text-slate-500">{i.code}</span> <span className="text-slate-700">{i.name}</span></div>
              <div className="flex flex-wrap items-center gap-1">
                {i.missing.map((m) => (
                  <button key={m} type="button" onClick={() => onFix(i, FOCUS[m])} className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700 hover:bg-amber-100">ขาด{MISSING_LABEL[m]}</button>
                ))}
                {i.kind === "new" && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">สินค้าใหม่</span>}
                {i.pendingMaster && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700">แก้ในรอบ · รออัปเดต SKU หลัก</span>}
                <span className="text-[11px] text-slate-400">นับ {fmtQty(i.counted)}</span>
              </div>
            </div>
            <button type="button" onClick={() => onFix(i, FOCUS[i.missing[0]])} className="h-8 shrink-0 rounded-lg border border-blue-200 px-3 text-xs text-blue-700 hover:bg-blue-50">เติม</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
