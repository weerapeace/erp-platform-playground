"use client";

/**
 * แท็กในรายการนับ (session 2 · spec 3.5) — ให้แผงรายการที่บันทึกแล้ว (count-saved-panel ของ session 3) เสียบใช้
 *   useCountLineTags(lines, newItems) → แท็กของแต่ละบรรทัด (SKU จริงอ่านจากทะเบียน · สินค้าใหม่อ่านจาก data.tag_ids)
 *   <CountTagFilter value onChange />  → ช่องกรองตามแท็ก (ติ๊กหลายอัน = ต้องมีครบทุกอัน)
 *   <BulkTagButtons skuIds newItemIds onDone /> → ติด/ถอดแท็กหลายรายการพร้อมกัน (ย้อนกลับได้จากแจ้งผล)
 * ใช้ของกลาง components/option-manager ทั้งหมด (ไม่มีตารางใหม่)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { OptionPicker, bulkTag, undoOption } from "@/components/option-manager";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { CountLine, CountNewItem } from "@/app/api/inventory/count/route";

/** แท็กของแต่ละบรรทัดนับ (key = line.id) + reload หลังติด/ถอดแท็ก */
export function useCountLineTags(lines: CountLine[], newItems: CountNewItem[]) {
  const [skuTags, setSkuTags] = useState<Record<string, string[]>>({});
  const skuIds = useMemo(() => [...new Set(lines.map((l) => l.product_id).filter((x): x is string => !!x))].sort(), [lines]);
  const sig = skuIds.join(",");
  const load = useCallback(async () => {
    if (!skuIds.length) { setSkuTags({}); return; }
    try {
      const r = await apiFetch("/api/options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "tags_of", sku_ids: skuIds }) });
      const j = await r.json();
      if (r.ok) setSkuTags((j.sku ?? {}) as Record<string, string[]>);
    } catch { /* กรองไม่ได้ก็ยังดูรายการได้ */ }
  }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const byLine = useMemo(() => {
    const ni = new Map(newItems.map((n) => [n.id, Array.isArray(n.data?.tag_ids) ? (n.data.tag_ids as unknown[]).map(String) : []]));
    const m: Record<string, string[]> = {};
    for (const l of lines) m[l.id] = l.product_id ? skuTags[l.product_id] ?? [] : l.new_item_id ? ni.get(l.new_item_id) ?? [] : [];
    return m;
  }, [lines, newItems, skuTags]);
  return { byLine, reload: load };
}

/** บรรทัดนี้ผ่านตัวกรองแท็กไหม (ต้องมีครบทุกแท็กที่เลือก) */
export const matchTags = (lineTags: string[] | undefined, filter: string[]) => !filter.length || filter.every((t) => (lineTags ?? []).includes(t));

export function CountTagFilter({ value, onChange, className }: { value: string[]; onChange: (ids: string[]) => void; className?: string }) {
  return (
    <div className={className}>
      <OptionPicker kind="tag" multi value={value} onChange={(ids) => onChange(ids)} placeholder="กรองตามแท็ก" noManage />
    </div>
  );
}

export function BulkTagButtons({ skuIds, newItemIds, onDone, disabled }: { skuIds: string[]; newItemIds: string[]; onDone: () => void | Promise<void>; disabled?: boolean }) {
  const toast = useToast();
  const canEdit = usePermission("products.edit");
  const [mode, setMode] = useState<"add" | "remove" | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const n = skuIds.length + newItemIds.length;
  if (!canEdit) return null;
  const run = async () => {
    if (!mode || !tags.length) return;
    setBusy(true);
    try {
      const r = await bulkTag({ sku_ids: skuIds, new_item_ids: newItemIds, ...(mode === "add" ? { add: tags } : { remove: tags }) });
      setMode(null); setTags([]);
      await onDone();
      const msg = mode === "add" ? `ติดแท็กให้ ${n} รายการแล้ว` : `ถอดแท็กจาก ${n} รายการแล้ว`;
      if (r.audit_id) toast.undo(msg, async () => { await undoOption(r.audit_id as string); await onDone(); toast.success("ย้อนแล้ว"); }, { ms: 8000 });
      else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" disabled={disabled || !n} onClick={() => setMode("add")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="tag" /> ติดแท็ก</button>
      <button type="button" disabled={disabled || !n} onClick={() => setMode("remove")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Icon name="x" /> ถอดแท็ก</button>
      <ERPModal open={!!mode} onClose={() => { setMode(null); setTags([]); }} title={mode === "add" ? `ติดแท็กให้ ${n} รายการ` : `ถอดแท็กจาก ${n} รายการ`} size="sm" hasUnsavedChanges={tags.length > 0}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setMode(null); setTags([]); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm">ยกเลิก</button>
          <button type="button" disabled={busy || !tags.length} onClick={() => void run()} className="h-9 rounded-lg bg-blue-600 px-3 text-sm text-white disabled:opacity-50">{mode === "add" ? "ติดแท็ก" : "ถอดแท็ก"}</button>
        </div>}>
        <div className="space-y-2 text-sm">
          <OptionPicker kind="tag" multi value={tags} onChange={(ids) => setTags(ids)} placeholder={mode === "add" ? "เลือกแท็กที่จะติด (พิมพ์ชื่อใหม่ = สร้าง)" : "เลือกแท็กที่จะถอด"} />
          <p className="text-[12px] text-slate-500">SKU จริง {skuIds.length} · สินค้าใหม่ {newItemIds.length} · กดย้อนกลับได้จากแจ้งผลหลังทำ</p>
        </div>
      </ERPModal>
    </>
  );
}
