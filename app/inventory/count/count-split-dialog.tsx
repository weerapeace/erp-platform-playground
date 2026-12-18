"use client";
/**
 * จัดผลนับ "ทั้งชั้น / ทั้งตู้" ลงช่องจริง (เจ้าของเลือก 2026-12-18 · นับทั้งชั้น ข้อเสนอ 2)
 *   เลือกช่องจากคลัง 3D ทีละช่อง + ใส่จำนวน · ที่เหลือค้างไว้ที่ "ทั้งชั้น" (ยังไม่ระบุช่อง) · บันทึกแล้วกดย้อนกลับได้
 *   API: POST /api/inventory/count/edit {action:"split_line"} · ย้อน = {action:"revert", audit_id}
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { WarehouseBinPickerModal, type BinPickerLine } from "@/components/warehouse-bin-picker";
import { binCodeLabel, isGroupCode } from "@/lib/warehouse-layout";
import type { CountLine } from "@/app/api/inventory/count/route";
import { postEdit } from "./count-edit-api";

const fmt = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 3 });

export function CountSplitDialog({ line, warehouseId, lines, onClose, onDone }: {
  line: CountLine; warehouseId?: string | null; lines: BinPickerLine[]; onClose: () => void; onDone: () => Promise<void> | void;
}) {
  const t = useT();
  const toast = useToast();
  const have = Number(line.counted_qty ?? 0);
  const [parts, setParts] = useState<{ code: string; qty: string }[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const sum = parts.reduce((a, p) => a + (Number(p.qty) || 0), 0);
  const left = Math.round((have - sum) * 1000) / 1000;
  const bad = left < -1e-9 || parts.some((p) => !(Number(p.qty) > 0));
  const dirty = parts.length > 0;

  const addBin = (code: string) => {
    if (isGroupCode(code)) { toast.warning(t("เลือกช่องจริง (แตะช่อง ไม่ใช่ป้ายชั้น)", "Pick a real bin (tap a bin, not the level label)")); return; }
    setParts((a) => (a.some((p) => p.code === code) ? a : [...a, { code, qty: String(Math.max(0, left)) }]));
  };
  const save = async () => {
    if (bad || !parts.length || busy) return;
    setBusy(true);
    try {
      const j = await postEdit({ action: "split_line", line_id: line.id, parts: parts.map((p) => ({ location_code: p.code, qty: Number(p.qty) })) });
      await onDone();
      const aid = j.audit_id as string | null;
      const msg = t(`จัดลงช่องแล้ว ${parts.length} ช่อง${j.left ? ` · เหลือ ${fmt(Number(j.left))} ยังไม่ระบุช่อง` : ""}`, `Assigned to ${parts.length} bin(s)${j.left ? ` · ${fmt(Number(j.left))} still unassigned` : ""}`);
      if (aid) toast.undo(msg, async () => { await postEdit({ action: "revert", audit_id: aid }); await onDone(); toast.success(t("ย้อนกลับแล้ว", "Undone")); }, { ms: 8000 });
      else toast.success(msg);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Could not save")); }
    finally { setBusy(false); }
  };

  return (
    <>
      <ERPModal open onClose={onClose} title={t("จัดลงช่อง", "Assign to bins")} size="md" zIndex={440} hasUnsavedChanges={dirty}
        description={t(`${line.product_sku ?? ""} · นับไว้ ${fmt(have)} ที่ ${binCodeLabel(line.location_code)}`, `${line.product_sku ?? ""} · counted ${fmt(have)} at ${binCodeLabel(line.location_code)}`)}
        footer={<div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={bad || !parts.length || busy} onClick={() => void save()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm text-white disabled:opacity-50"><Icon name="check" /> {t("บันทึก", "Save")}</button>
        </div>}>
        <div className="space-y-2">
          {parts.map((p, i) => (
            <div key={p.code} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-sm">{p.code}</span>
              <input inputMode="decimal" value={p.qty} onChange={(e) => setParts((a) => a.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                aria-label={t("จำนวน", "Qty")} className="h-9 w-24 rounded-lg border border-slate-200 px-2 text-right tabular-nums outline-none focus:border-blue-400" />
              <button type="button" onClick={() => setParts((a) => a.filter((_, j) => j !== i))} aria-label={t("เอาออก", "Remove")} className="p-1.5 text-slate-400 hover:text-red-600"><Icon name="x" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setPicking(true)} className="h-9 w-full rounded-lg border border-dashed border-blue-300 text-sm text-blue-700 hover:bg-blue-50">
            <Icon name="map-pin" /> {t("เลือกช่องจากคลัง 3D", "Pick a bin from the 3D map")}
          </button>
          <div className={`rounded-lg px-3 py-2 text-sm ${left < -1e-9 ? "bg-red-50 text-red-700" : left > 0 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
            {left < -1e-9 ? t(`จัดเกิน ${fmt(-left)}`, `Over by ${fmt(-left)}`)
              : left > 0 ? t(`เหลือ ${fmt(left)} — ค้างไว้ที่ "ยังไม่ระบุช่อง"`, `${fmt(left)} left — stays unassigned`)
              : t("จัดครบแล้ว", "All assigned")}
          </div>
        </div>
      </ERPModal>
      {picking && (
        <WarehouseBinPickerModal open onClose={() => setPicking(false)} onPick={addBin} warehouseId={warehouseId} countLines={lines} currentCode={line.location_code}
          title={t("เลือกช่องที่จะวาง", "Pick the bin")} />
      )}
    </>
  );
}
