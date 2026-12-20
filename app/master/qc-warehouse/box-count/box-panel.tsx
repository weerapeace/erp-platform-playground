"use client";

/**
 * แผงกล่อง QC 1 ใบ (โหมดจัดการสถานะปัจจุบัน · เจ้าของเลือก 2026-12-20)
 *   แถวละ 1 สินค้า: รูป/รหัส/ชื่อ · จำนวนที่นับ · ชิปสถานะ 5 อย่าง · ย้ายไปกล่องอื่น · เอาออก
 *   เพิ่มของ = SkuPicker (ของกลาง) · แก้ชื่อกล่อง (ไทย + อังกฤษ)
 *   ทุกการแก้ = บันทึกร่างทันที (ยังไม่แตะของในกล่องจริง) · "ยืนยันกล่องนี้" ถึงเขียนลงกล่องจริง
 *   ปุ่มท้าย: ยืนยัน/ยกเลิกยืนยัน · พิมพ์ QR · รวมกับกล่องอื่น · ลบกล่อง (ถังขยะ ย้อนได้)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { SearchableSelect } from "@/components/searchable-select";
import { QC_BOX_STATUSES, qcBoxStatusMeta, qcBoxDot, QC_DOT_COLOR, qtyByStatus, type QcBoxLine, type QcBoxStatus } from "@/lib/qc-box-count";
import type { QcBoxView } from "./types";

const STATUS_ICON: Record<QcBoxStatus, string> = { passed: "i:circle-check", waiting: "i:clock", defect: "i:alert-triangle", repair: "i:tool", sold: "i:shopping-cart" };
const STATUS_COLOR: Record<QcBoxStatus, string> = { passed: "#1D9E75", waiting: "#EF9F27", defect: "#E24B4A", repair: "#7F77DD", sold: "#378ADD" };

export function BoxPanel({ box, others, canEdit, busy, onSaveLines, onRename, onMoveLine, onConfirm, onUnconfirm, onPrint, onMerge, onDelete, onClose }: {
  box: QcBoxView;
  /** กล่องอื่นในโซน (ย้ายของ/รวมกล่อง) */
  others: QcBoxView[];
  canEdit: boolean;
  busy: boolean;
  onSaveLines: (lines: QcBoxLine[], msg: string) => void;
  onRename: (label: string, label_en: string) => void;
  onMoveLine: (index: number, toBoxId: string) => void;
  onConfirm: () => void;
  onUnconfirm: () => void;
  onPrint: () => void;
  onMerge: (toBoxId: string) => void;
  onDelete: () => void;
  onClose?: () => void;
}) {
  const t = useT();
  const lines = box.lines;
  const c = box.count;
  const dot = qcBoxDot(c);
  const sum = qtyByStatus(lines);
  const [label, setLabel] = useState(c?.label ?? "");
  const [labelEn, setLabelEn] = useState(c?.label_en ?? "");
  const [editName, setEditName] = useState(false);
  const [pick, setPick] = useState<SkuPickerValue | null>(null);
  const [mergeTo, setMergeTo] = useState<string>("");
  useEffect(() => { setLabel(c?.label ?? ""); setLabelEn(c?.label_en ?? ""); setEditName(false); setMergeTo(""); }, [box.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setLine = (i: number, patch: Partial<QcBoxLine>, msg: string) => onSaveLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)), msg);
  const addSku = (v: SkuPickerValue | null) => {
    setPick(null);
    if (!v) return;
    const i = lines.findIndex((l) => l.sku_id === v.id && l.status === "waiting");
    if (i >= 0) { setLine(i, { qty: lines[i].qty + 1 }, t(`เพิ่ม ${v.code} อีก 1`, `Added 1 more ${v.code}`)); return; }
    onSaveLines([...lines, { sku_id: v.id, code: v.code, name: v.name, parent_code: v.parent_code ?? null, image_url: v.image_url ?? null, unit: v.uom_name ?? null, qty: 1, status: "waiting" }], t(`เพิ่ม ${v.code} เข้ากล่อง`, `Added ${v.code} to the box`));
  };
  const statusOpts = QC_BOX_STATUSES.map((s) => { const m = qcBoxStatusMeta(s); return { key: s, label: m.short, icon: STATUS_ICON[s], color: STATUS_COLOR[s], title: m.label + " · " + m.hint }; });
  const otherOpts = others.map((o) => ({ value: o.id, label: `${o.code}${o.name !== o.code ? ` · ${o.name}` : ""}` }));
  const confirmed = c?.state === "confirmed";

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* หัว: ชื่อกล่อง + สถานะ */}
      <div className="flex items-start gap-2 border-b border-slate-100 pb-2">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: QC_DOT_COLOR[dot] }} aria-hidden />
        <div className="min-w-0 flex-1">
          {editName ? (
            <div className="space-y-1.5">
              <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("ชื่อกล่อง (ไทย)", "Box name (Thai)")} className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" maxLength={60} />
              <input value={labelEn} onChange={(e) => setLabelEn(e.target.value)} placeholder={t("ชื่ออังกฤษ (ไม่ใส่ = ใช้ไทย)", "English name (blank = Thai)")} className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" maxLength={60} />
              <div className="flex gap-1.5">
                <button type="button" disabled={busy} onClick={() => { onRename(label, labelEn); setEditName(false); }} className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("บันทึกชื่อ", "Save name")}</button>
                <button type="button" onClick={() => { setLabel(c?.label ?? ""); setLabelEn(c?.label_en ?? ""); setEditName(false); }} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-base font-semibold text-slate-800">{box.name}</h2>
              {canEdit && <button type="button" onClick={() => setEditName(true)} title={t("แก้ชื่อกล่อง", "Rename box")} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><Icon value="i:pencil" size={14} /></button>}
            </div>
          )}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
            <span className="font-mono">{box.code}</span>
            <span>· {box.stackLabel}</span>
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${!c ? "bg-slate-100 text-slate-600" : confirmed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {!c ? t("ยังไม่นับ", "Not counted") : confirmed ? t("ยืนยันแล้ว", "Confirmed") : t("ร่าง · ยังไม่ยืนยัน", "Draft · not confirmed")}
            </span>
          </div>
        </div>
        {onClose && <button type="button" onClick={onClose} title={t("ปิด", "Close")} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Icon value="i:x" size={18} /></button>}
      </div>

      {/* สรุปตามสถานะ */}
      <div className="flex flex-wrap gap-1.5 py-2 text-[11px]">
        {QC_BOX_STATUSES.filter((s) => sum[s] > 0).map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[s] }} />{qcBoxStatusMeta(s).label} {sum[s].toLocaleString()}</span>
        ))}
        {!lines.length && <span className="text-slate-400">{t("กล่องว่าง — เพิ่มของด้านล่าง", "Empty box — add items below")}</span>}
        {!c && lines.length > 0 && <span className="text-slate-400">{t("ของตั้งต้นมาจากของในกล่องจริง · ทุกชิ้นเริ่มที่ \"รอตรวจ\"", "Starting items come from the real box · all start as \"Waiting\"")}</span>}
      </div>

      {/* รายการของ */}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
        {lines.map((l, i) => (
          <div key={`${l.sku_id ?? l.code}-${i}`} className="rounded-xl border border-slate-200 p-2" style={{ borderLeft: `4px solid ${STATUS_COLOR[l.status]}` }}>
            <div className="flex items-start gap-2">
              <ImageThumbnail url={l.image_url ?? null} size={36} alt={l.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-800" title={l.name}>{l.name || l.code}</div>
                <div className="truncate font-mono text-[11px] text-slate-500">{l.code}{l.parent_code ? ` · ${l.parent_code}` : ""}</div>
              </div>
              <QtyBox value={l.qty} unit={l.unit} disabled={!canEdit || busy} onCommit={(q) => setLine(i, { qty: q }, t(`แก้จำนวน ${l.code} เป็น ${q}`, `Set ${l.code} qty to ${q}`))} />
            </div>
            <div className="mt-2">
              <Choice use="one" fill collapseAt={false} collapseAtMobile={false} disabled={!canEdit || busy} options={statusOpts} value={l.status}
                onChange={(s) => setLine(i, { status: s }, t(`${l.code} → ${qcBoxStatusMeta(s).label}`, `${l.code} → ${qcBoxStatusMeta(s).label}`))} />
            </div>
            {canEdit && (
              <div className="mt-1.5 flex items-center gap-1.5">
                {otherOpts.length > 0 && (
                  <div className="min-w-0 flex-1">
                    <SearchableSelect value="" options={otherOpts} placeholder={t("ย้ายไปกล่อง…", "Move to box…")} onChange={(v) => { if (v) onMoveLine(i, String(v)); }} disabled={busy} />
                  </div>
                )}
                <button type="button" disabled={busy} onClick={() => onSaveLines(lines.filter((_, k) => k !== i), t(`เอา ${l.code} ออกจากกล่อง`, `Removed ${l.code} from the box`))} title={t("เอาออกจากกล่อง", "Remove from box")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Icon value="i:trash" size={14} />{t("เอาออก", "Remove")}</button>
              </div>
            )}
          </div>
        ))}
        {canEdit && (
          <div className="rounded-xl border border-dashed border-slate-300 p-2">
            <div className="mb-1 text-xs font-medium text-slate-600">{t("เพิ่มของในกล่อง", "Add an item")}</div>
            <SkuPicker value={pick} onChange={addSku} placeholder={t("ค้น/ยิงบาร์โค้ด SKU…", "Search / scan SKU…")} disabled={busy} />
          </div>
        )}
      </div>

      {/* ปุ่มท้าย */}
      {canEdit && (
        <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
          {confirmed ? (
            <button type="button" disabled={busy} onClick={onUnconfirm} className="h-10 w-full rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("ยกเลิกยืนยัน (คืนของในกล่องเป็นแบบก่อนยืนยัน)", "Undo confirm (restore the box as before)")}</button>
          ) : (
            <button type="button" disabled={busy || !c} onClick={onConfirm} title={!c ? t("ยังไม่ได้นับ — แก้อะไรสักอย่างก่อน", "Not counted yet — make a change first") : ""} className="h-10 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              <Icon value="i:check" size={16} /> {t("ยืนยันกล่องนี้", "Confirm this box")}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onPrint} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:qrcode" size={14} />{t("พิมพ์ QR", "Print QR")}</button>
            {otherOpts.length > 0 && (
              <div className="flex min-w-[180px] flex-1 items-center gap-1">
                <div className="min-w-0 flex-1"><SearchableSelect value={mergeTo} options={otherOpts} placeholder={t("รวมเข้ากล่อง…", "Merge into box…")} onChange={(v) => setMergeTo(String(v ?? ""))} disabled={busy} /></div>
                <button type="button" disabled={busy || !mergeTo} onClick={() => onMerge(mergeTo)} className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{t("รวม", "Merge")}</button>
              </div>
            )}
            <button type="button" disabled={busy} onClick={onDelete} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Icon value="i:trash" size={14} />{t("ลบกล่อง", "Delete box")}</button>
          </div>
          {c?.state === "draft" && c.confirmed_at == null && lines.length > 0 && <p className="text-[11px] text-slate-500">{t("ยังเป็นร่าง — ของในกล่องจริง/คลัง 3D ยังไม่เปลี่ยนจนกว่าจะกดยืนยัน", "Still a draft — the real box / 3D warehouse won't change until you confirm")}</p>}
        </div>
      )}
    </div>
  );
}

/** ช่องจำนวน: พิมพ์แล้วกด Enter / ออกจากช่อง = บันทึก · ปุ่ม − + */
function QtyBox({ value, unit, disabled, onCommit }: { value: number; unit?: string | null; disabled?: boolean; onCommit: (q: number) => void }) {
  const t = useT();
  const [v, setV] = useState(String(value));
  useEffect(() => { setV(String(value)); }, [value]);
  const commit = (raw: string) => { const q = Math.max(0, Math.round(Number(raw) * 1000) / 1000); if (!Number.isFinite(q) || q === value) { setV(String(value)); return; } if (q > 0) onCommit(q); else setV(String(value)); };
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <button type="button" disabled={disabled || value <= 1} onClick={() => onCommit(value - 1)} className="h-8 w-7 rounded-l-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label={t("ลด", "Less")}>−</button>
      <input inputMode="decimal" value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="h-8 w-14 border-y border-slate-200 text-center text-sm tabular-nums" aria-label={t("จำนวนที่นับ", "Counted qty")} />
      <button type="button" disabled={disabled} onClick={() => onCommit(value + 1)} className="h-8 w-7 rounded-r-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40" aria-label={t("เพิ่ม", "More")}>+</button>
      {unit && <span className="ml-1 text-[11px] text-slate-400">{unit}</span>}
    </div>
  );
}
