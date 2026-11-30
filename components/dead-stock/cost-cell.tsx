"use client";

/**
 * ช่อง "ต้นทุน/ชิ้น" ในรายงานสินค้าจมทุน — ข้อเสนอ 3 กรอกต้นทุนเร็ว (เจ้าของเลือก 2026-11-30)
 *   บันทึกเป็น "ราคาซื้อ" ของ SKU (skus_v2.standard_price) ผ่าน PATCH /api/master-v2/skus/<id> ตัวกลาง
 *   (ตัวนั้นเช็กสิทธิ์ products.edit + สิทธิ์ระดับช่อง + จดประวัติ auditDiff ให้แล้ว) · บันทึกแล้วมีปุ่ม "ย้อนกลับ"
 *   เห็นช่องนี้เฉพาะคนมีสิทธิ์ดูต้นทุน (API ไม่ส่งตัวเลขให้คนอื่น) · แก้ได้เฉพาะคนมี products.edit ด้วย
 */
import { useState } from "react";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { ToastApi } from "@/components/toast";
import type { DeadStockRow } from "@/lib/dead-stock";

const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

async function saveStandardPrice(skuId: string, value: number | null): Promise<void> {
  const r = await apiFetch(`/api/master-v2/skus/${skuId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ standard_price: value }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "บันทึกต้นทุนไม่สำเร็จ");
}

export function CostCell({ row, canEdit, onSaved, toast }: {
  row: DeadStockRow; canEdit: boolean; onSaved: (skuId: string, cost: number | null) => void; toast: ToastApi;
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  const cost = row.unit_cost ?? null;

  const start = () => { setVal(cost != null && row.cost_from === "sku" ? String(cost) : ""); setEditing(true); };
  const save = async () => {
    const n = Number(val);
    if (!val.trim() || !Number.isFinite(n) || n <= 0) { toast.warning("ใส่ต้นทุนมากกว่า 0"); return; }
    const prev = row.cost_from === "sku" ? cost : null;   // ราคาซื้อเดิมของ SKU (ต้นทุนจากรุ่น = ไม่ได้เก็บที่ SKU)
    setSaving(true);
    try {
      await saveStandardPrice(row.sku_id, n);
      onSaved(row.sku_id, n);
      setEditing(false);
      toast.undo(`บันทึกต้นทุน ${row.code} = ${baht(n)}`, async () => {
        try { await saveStandardPrice(row.sku_id, prev); onSaved(row.sku_id, prev ?? (row.cost_from === "parent" ? cost : null)); toast.info("ย้อนกลับแล้ว"); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกต้นทุนไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  if (editing) {
    return (
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <MoneyInput value={val} onChange={setVal} autoFocus placeholder="บาท/ชิ้น" className="h-7 w-20 rounded border border-slate-300 px-1.5 text-right text-xs"
          onKeyDown={(e) => { if (e.key === "Enter") void save(); if (e.key === "Escape") setEditing(false); }} />
        <button type="button" onClick={() => void save()} disabled={saving} title="บันทึก" className="rounded p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"><Icon value="i:check" /></button>
        <button type="button" onClick={() => setEditing(false)} title="ยกเลิก" className="rounded p-1 text-slate-400 hover:bg-slate-100"><Icon value="i:x" /></button>
      </div>
    );
  }
  if (cost == null) {
    return canEdit
      ? <button type="button" onClick={(e) => { e.stopPropagation(); start(); }} className="rounded border border-dashed border-amber-300 px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-50">+ กรอก</button>
      : <span className="text-slate-300">–</span>;
  }
  return (
    <span className="group inline-flex items-center gap-1">
      <span className="tabular-nums" title={row.cost_from === "parent" ? "ต้นทุนของรุ่น (SKU นี้ยังไม่มีราคาซื้อของตัวเอง)" : "ราคาซื้อของ SKU"}>{baht(cost)}</span>
      {row.cost_from === "parent" && <span className="text-[10px] text-slate-400">รุ่น</span>}
      {canEdit && <button type="button" onClick={(e) => { e.stopPropagation(); start(); }} title="แก้ต้นทุน" className="rounded p-0.5 text-slate-300 hover:text-slate-600 sm:opacity-0 sm:group-hover:opacity-100"><Icon value="i:pencil" /></button>}
    </span>
  );
}
