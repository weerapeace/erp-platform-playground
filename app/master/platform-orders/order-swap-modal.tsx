"use client";

// 🔁 ป๊อปเลือกสินค้าที่ส่งจริง (การ์ด "สินค้าที่ส่งจริง" ในออเดอร์) — โหลดเมื่อกดเท่านั้น
// ของกลาง: ERPModal · SwapBox (สีอื่นของรุ่น + SkuPicker) · SaveButton · API /api/order-ops/swap

import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { SwapBox } from "@/app/order-ops/command-boxes";
import { opsJson } from "@/app/order-ops/shared";
import type { OrderSwap, SwapPhase, SwapSource } from "@/lib/order-swap";

export type SwapModalItem = { id: string; sku_code: string | null; name: string | null; qty: number; image_key: string | null };

export function OrderSwapModal({ orderId, phase, packed, items, swap, startTo, onClose, onSaved }: {
  orderId: string; phase: SwapPhase; packed: boolean; items: SwapModalItem[]; swap: OrderSwap | null; startTo?: { id: string; code: string; item_id: string | null } | null;
  onClose: () => void; onSaved: (undo: { created?: { source: SwapSource; id: string } }) => void;
}) {
  const t = useT();
  const toast = useToast();
  const main = swap?.records[0];
  const init = { item: swap?.item_id ?? startTo?.item_id ?? (items.length === 1 ? items[0].id : ""), to: swap?.to_id ?? startTo?.id ?? "", code: swap?.to_code ?? startTo?.code ?? "", qty: swap?.qty ?? 1, reason: main?.reason ?? "" };
  const [f, setF] = useState(init);
  const item = items.find((i) => i.id === f.item);
  const max = Math.max(1, item?.qty ?? 1);
  const dirty = JSON.stringify(f) !== JSON.stringify(init);
  const reasons = [t("ลูกค้าขอเปลี่ยนสี", "Customer asked for another colour"), t("ลูกค้าขอเปลี่ยนรุ่น", "Customer asked for another model"), t("ตัวเดิมหมดสต๊อก", "Original out of stock"), t("สินค้ามีตำหนิ", "Item defective")];

  const save = async () => {
    try {
      const j = swap
        ? await opsJson<{ record?: { source: SwapSource; id: string } }>("/api/order-ops/swap", { method: "PATCH", body: JSON.stringify({ order_id: orderId, sets: swap.records.map((r, i) => ({ source: r.source, id: r.id, to_sku_id: f.to, ...(i === 0 ? { qty: f.qty, reason: f.reason, item_id: f.item || undefined } : {}) })) }) })
        : await opsJson<{ record?: { source: SwapSource; id: string } }>("/api/order-ops/swap", { method: "POST", body: JSON.stringify({ order_id: orderId, item_id: f.item, to_sku_id: f.to, qty: f.qty, reason: f.reason }) });
      onSaved({ created: j.record });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <ERPModal open onClose={onClose} hasUnsavedChanges={dirty} size="lg" defaultExpanded={false} title={swap ? t("แก้สินค้าที่ส่งจริง", "Edit shipped item") : t("เปลี่ยนสินค้าในออเดอร์", "Change item in this order")}
      description={phase === "before"
        ? t("ยังไม่ส่ง — หน้าแพ็กจะให้หยิบตัวใหม่แทนตัวเดิม", "Not shipped yet — packing will ask for the new item instead")
        : t("ส่งไปแล้ว — บันทึกเป็นงานซ่อม/เปลี่ยน เพื่อส่งตัวใหม่ให้ลูกค้า", "Already shipped — saved as a repair/exchange job to send the new item")}
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} disabled={!f.item || !f.to || (!!swap && !dirty && !swap.problem)} /></div>}>
      <div className="space-y-4">
        {packed && phase === "before" && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon value="i:alert-triangle" className="mr-1" />{t("ใบนี้แพ็กเสร็จแล้ว — ต้องเปิดกล่องเปลี่ยนของด้วย", "This order is already packed — open the box and swap the item too")}</p>}
        {(items.length > 1 || !f.item) && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-600">{t("เปลี่ยนชิ้นไหน", "Which item?")}</div>
            {items.map((i) => (
              <button key={i.id} type="button" disabled={!!swap?.item_id} onClick={() => setF((p) => ({ ...p, item: i.id, qty: 1 }))} aria-pressed={f.item === i.id}
                className={`flex w-full items-center gap-2 rounded-lg border p-2 text-left text-xs disabled:opacity-60 ${f.item === i.id ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"}`}>
                <HoverImage url={r2ImageUrl(i.image_key, 480)} size={40} previewSize={280} rounded="rounded-md" />
                <span className="min-w-0 flex-1"><span className="block font-mono">{i.sku_code ?? "-"}</span><span className="block truncate text-slate-500">{i.name}</span></span><span>×{i.qty}</span>
              </button>
            ))}
          </div>
        )}
        {item && <SwapBox fromSku={item.sku_code ?? ""} detail={{ sku_id: f.to || undefined, sku_code: f.code || undefined }} onChange={(p) => setF((x) => ({ ...x, to: p.sku_id ?? "", code: p.sku_code ?? "" }))} />}
        {max > 1 && (
          <label className="flex items-center gap-2 text-sm">{t("กี่ชิ้น", "How many")}
            <input type="number" min={1} max={max} value={f.qty} onChange={(e) => setF((p) => ({ ...p, qty: Math.min(max, Math.max(1, Math.round(Number(e.target.value)) || 1)) }))} className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-right" />
            <span className="text-xs text-slate-500">{t(`จาก ${max} ชิ้น`, `of ${max}`)}</span></label>
        )}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-600">{t("เหตุผล", "Reason")}</div>
          <div className="flex flex-wrap gap-1">{reasons.map((r) => <button key={r} type="button" onClick={() => setF((p) => ({ ...p, reason: r }))} className={`rounded-full border px-2.5 py-1 text-xs ${f.reason === r ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"}`}>{r}</button>)}</div>
          <textarea value={f.reason} onChange={(e) => setF((p) => ({ ...p, reason: e.target.value }))} rows={2} maxLength={300} aria-label={t("เหตุผล", "Reason")} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
      </div>
    </ERPModal>
  );
}
