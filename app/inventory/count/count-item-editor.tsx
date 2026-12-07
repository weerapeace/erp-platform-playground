"use client";

/**
 * ป๊อปแก้รายการที่บันทึกแล้วในรอบนับ (สเปกข้อ 4 · แบบ A เจ้าของเลือก 2026-12-07)
 *   ผลนับ (ทุกช่องของสินค้านี้): จำนวน · ช่องเก็บ · โน้ต/แท็ก (ชำรุด/ตัวอย่าง/รอตรวจ QC) → บันทึกเข้าผลนับทันที
 *   ข้อมูลสินค้า (SKU เดิม): รูป เพิ่ม/ลบ/รูปหลัก + ทุกช่อง → เก็บเป็น "ร่างในรอบ" ยังไม่ทับ SKU หลัก
 *   ติ๊ก "อัปเดตกลับไปที่ SKU หลักด้วย" (สิทธิ์แก้สินค้า) → หน้ายืนยัน เก่า → ใหม่ (count-master-sync)
 *   ประวัติการแก้ (ใคร/เมื่อไร/เปลี่ยนอะไร) + ปุ่มย้อนต่อรายการ · หลังบันทึกมีปุ่มย้อนกลับในแจ้งเตือน
 *   สินค้าใหม่ (ยังไม่มี SKU): ข้อมูลสินค้าแก้ในฟอร์มนับเดิม (ไม่ทำฟอร์มชุดที่ 2) · จำ Parent ได้
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { UomPicker } from "@/components/uom-picker";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { PhotoCapture } from "@/components/photo-capture";
import { prepareResizedImage, uploadPreparedImage } from "@/components/image-attach";
import { apiFetch } from "@/lib/api";
import type { CountLine, CountNewItem } from "@/app/api/inventory/count/route";
import {
  CURRENCIES, EDIT_FIELDS, NOTE_TAGS, compactDraft, draftChanges, formatNote, isEmptyDraft, masterValues, parseNote, showValue,
  type CountDraft, type DraftData, type EditFieldKey, type SkuMaster,
} from "@/lib/count-item-edit";
import { binLabel, normBin } from "./count-helpers";
import { fmtQty, getHistory, postCount, postEdit, r2img, type HistoryRow } from "./count-edit-api";
import { CountMasterSyncDialog } from "./count-master-sync";

export type EditorTarget =
  | { kind: "sku"; productId: string; code: string; focus?: string }
  | { kind: "new"; newItemId: string; code: string; focus?: string };

type LineForm = { id: string; qty: string; loc: string; offMap: boolean; tags: string[]; text: string };
type Att = { id: string; key: string; primary: boolean };
const val = (v: unknown) => (v == null ? "" : String(v));
const lineForm = (l: CountLine): LineForm => { const n = parseNote(l.note); return { id: l.id, qty: val(l.counted_qty), loc: l.location_code ?? "", offMap: !l.location_code, tags: n.tags, text: n.text }; };
const FIELD_LABEL: Record<string, string> = { counted_qty: "จำนวน", location_code: "ช่องเก็บ", note: "โน้ต", parent_sku_id: "Parent", images_add: "รูปที่เพิ่ม", images_remove: "รูปที่ลบ", primary: "รูปหลัก" };
for (const f of EDIT_FIELDS) FIELD_LABEL[f.key] = f.label;
const ACTION_LABEL: Record<string, string> = {
  count_line_set: "บันทึกผลนับ", count_line_update: "แก้ผลนับ", count_line_edit: "แก้ผลนับ", count_line_delete: "ลบผลนับ",
  count_draft_save: "แก้ข้อมูลในรอบ", count_master_sync: "อัปเดต SKU หลัก", count_new_item_parent: "ตั้ง Parent", update: "แก้ข้อมูลสินค้าใหม่", create: "สร้างสินค้าใหม่",
};

export function CountItemEditor({ target, countId, locked, lines, newItems, master, draft, newParent, names, onClose, reloadAll, onOpenInStation }: {
  target: EditorTarget; countId: string; locked: boolean;
  lines: CountLine[]; newItems: CountNewItem[];
  master?: SkuMaster; draft?: CountDraft; newParent?: { id: string; code: string; name: string | null } | null;
  names: { uoms: Map<string, string>; partners: Map<string, string> };
  onClose: () => void; reloadAll: () => Promise<void>;
  onOpenInStation: (line: CountLine) => void;
}) {
  const toast = useToast();
  const canEditProduct = usePermission("products.edit");
  const canUpload = usePermission("files.upload");
  const [suppliers] = usePartnerSuppliers(target.kind === "sku");

  const myLines = useMemo(() => lines.filter((l) => (target.kind === "sku" ? l.product_id === target.productId : l.new_item_id === target.newItemId && !l.product_id) && l.counted_qty != null), [lines, target]);
  const newItem = target.kind === "new" ? newItems.find((n) => n.id === target.newItemId) : undefined;

  // ── ผลนับ ──
  const [lf, setLf] = useState<LineForm[]>(() => myLines.map(lineForm));
  const lfOrig = useMemo(() => myLines.map(lineForm), [myLines]);
  useEffect(() => { setLf(myLines.map(lineForm)); }, [myLines]);

  // ── ข้อมูลสินค้า (ร่าง) ──
  const base = useMemo(() => (master ? { ...masterValues(master), ...(draft?.data ?? {}) } : null), [master, draft]);
  const [form, setForm] = useState<Record<EditFieldKey, string>>(() => toForm(base));
  useEffect(() => { setForm(toForm(base)); }, [base]);
  const [atts, setAtts] = useState<Att[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set(draft?.data.images_remove ?? []));
  const [added, setAdded] = useState<{ key: string }[]>(draft?.data.images_add ?? []);
  const [primary, setPrimary] = useState<string | null>(draft?.data.primary ?? null);
  const [uploading, setUploading] = useState(0);
  useEffect(() => {
    setRemoved(new Set(draft?.data.images_remove ?? [])); setAdded(draft?.data.images_add ?? []); setPrimary(draft?.data.primary ?? null);
  }, [draft]);
  useEffect(() => {
    if (target.kind !== "sku") return;
    let alive = true;
    apiFetch(`/api/attachments?entity_type=skus_v2&entity_id=${target.productId}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const list = ((j?.data ?? []) as { id: string; file_path: string; is_primary: boolean; content_type: string | null }[])
        .filter((a) => !a.content_type || a.content_type.startsWith("image/")).map((a) => ({ id: a.id, key: a.file_path, primary: a.is_primary }));
      setAtts(list);
    }).catch(() => null);
    return () => { alive = false; };
  }, [target]);

  const [syncMaster, setSyncMaster] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncOpen, setSyncOpen] = useState<{ master: SkuMaster; draft: CountDraft } | null>(null);
  const [delLine, setDelLine] = useState<CountLine | null>(null);
  const [parentPick, setParentPick] = useState<ParentSkuPickerValue | null>(newParent ? { id: newParent.id, code: newParent.code, name: newParent.name ?? "", image_key: null } : null);

  // ── ประวัติ ──
  const [hist, setHist] = useState<HistoryRow[] | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const loadHist = useCallback(async () => {
    try { setHist(await getHistory(countId, target.kind === "sku" ? { product_id: target.productId } : { new_item_id: target.newItemId })); }
    catch { setHist([]); }
  }, [countId, target]);
  useEffect(() => { if (histOpen) void loadHist(); }, [histOpen, loadHist]);

  const nextDraft = (): DraftData | null => {
    if (!master) return null;
    const raw: DraftData = {};
    for (const f of EDIT_FIELDS) raw[f.key] = form[f.key];
    raw.images_add = added; raw.images_remove = [...removed]; raw.primary = primary;
    return compactDraft(master, raw);
  };
  const draftNow = master ? nextDraft() : null;
  const draftDirty = !!master && JSON.stringify(draftNow ?? {}) !== JSON.stringify(compactDraft(master, draft?.data ?? {}));
  const lineDirty = lf.some((x, i) => JSON.stringify(x) !== JSON.stringify(lfOrig[i]));
  const parentDirty = target.kind === "new" && (parentPick?.id ?? null) !== (newParent?.id ?? null);
  const dirty = draftDirty || lineDirty || parentDirty;
  const preview = master && draftNow ? draftChanges(master, draftNow) : [];
  const pendingImgs = (draftNow?.images_add?.length ?? 0) + (draftNow?.images_remove?.length ?? 0) + (draftNow?.primary ? 1 : 0);

  const setF = (k: EditFieldKey) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const fieldChanged = (k: EditFieldKey) => !!master && !!draftNow && k in draftNow;

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      setUploading((n) => n + 1);
      try {
        let p = f; try { p = await prepareResizedImage(f, 1600); } catch { /* ส่งตัวเดิม */ }
        const up = await uploadPreparedImage(p, { folder: "stock-count" });
        setAdded((a) => [...a, { key: up.r2_key }]);
        setPrimary((cur) => cur ?? (atts.length === 0 ? `k:${up.r2_key}` : cur));
      } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งรูปไม่สำเร็จ"); }
      finally { setUploading((n) => n - 1); }
    }
  };

  const save = async () => {
    if (locked || saving) return;
    for (const x of lf) {
      const q = Number(x.qty.replace(/,/g, ""));
      if (x.qty.trim() === "" || !isFinite(q) || q < 0) { toast.warning("จำนวนที่นับต้องเป็นตัวเลข 0 ขึ้นไป"); return; }
    }
    for (const f of EDIT_FIELDS) {
      if (f.kind !== "number" || !form[f.key].trim()) continue;
      const n = Number(form[f.key].replace(/,/g, ""));
      if (!isFinite(n) || n < 0) { toast.warning(`${f.label} ต้องเป็นตัวเลข 0 ขึ้นไป`); return; }
    }
    if (uploading) { toast.warning("รอรูปส่งเสร็จก่อน"); return; }
    setSaving(true);
    const undoIds: string[] = [];
    const errs: string[] = [];
    try {
      // 1) ผลนับ
      for (let i = 0; i < lf.length; i++) {
        const x = lf[i], o = lfOrig[i];
        if (!o || JSON.stringify(x) === JSON.stringify(o)) continue;
        const body: Record<string, unknown> = { action: "update_line", line_id: x.id };
        if (x.qty !== o.qty) body.qty = Number(x.qty.replace(/,/g, ""));
        const loc = x.offMap ? null : normBin(x.loc);
        if (loc !== (o.offMap ? null : normBin(o.loc))) body.location_code = loc;
        const note = formatNote(x.tags, x.text);
        if (note !== formatNote(o.tags, o.text)) body.note = note;
        try { const j = await postEdit(body); if (j.audit_id) undoIds.push(j.audit_id); }
        catch (e) { errs.push(`${binLabel(o.offMap ? null : o.loc)}: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`); }
      }
      // 2) ร่างข้อมูลสินค้า
      let savedDraft: CountDraft | null = draft ?? null;
      if (master && draftDirty) {
        try {
          const j = await postEdit({ action: "save_draft", count_id: countId, product_id: master.id, data: draftNow ?? {} });
          if (j.audit_id) undoIds.push(j.audit_id);
          savedDraft = j.draft as CountDraft | null;
        } catch (e) { errs.push(e instanceof Error ? e.message : "บันทึกข้อมูลสินค้าไม่สำเร็จ"); }
      }
      // 3) Parent ของสินค้าใหม่
      if (target.kind === "new" && parentDirty) {
        try { await postEdit({ action: "set_new_item_parent", new_item_id: target.newItemId, parent_sku_id: parentPick?.id ?? null }); }
        catch (e) { errs.push(e instanceof Error ? e.message : "ตั้ง Parent ไม่สำเร็จ"); }
      }
      await reloadAll();
      if (errs.length) { toast.error(errs.join(" · ")); return; }
      if (undoIds.length) {
        toast.undo(`บันทึกในรอบนับแล้ว · ${target.code}`, async () => {
          for (const id of [...undoIds].reverse()) await postEdit({ action: "revert", audit_id: id }).catch((e) => toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"));
          await reloadAll(); toast.success("ย้อนกลับแล้ว");
        });
      } else if (parentDirty) toast.success("จำ Parent ไว้แล้ว — ผูกให้อัตโนมัติตอนได้ SKU จริง");
      // 4) อัปเดต SKU หลัก (ยืนยัน เก่า → ใหม่)
      if (syncMaster && master && savedDraft && !isEmptyDraft(savedDraft.data)) { setSyncOpen({ master, draft: savedDraft }); return; }
      onClose();
    } finally { setSaving(false); }
  };

  const discardDraft = async () => {
    if (!master || !draft) return;
    try {
      const j = await postEdit({ action: "save_draft", count_id: countId, product_id: master.id, data: {} });
      await reloadAll();
      toast.undo("ล้างที่แก้ในรอบแล้ว (SKU หลักไม่เปลี่ยน)", async () => { if (j.audit_id) await postEdit({ action: "revert", audit_id: j.audit_id }); await reloadAll(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ล้างไม่สำเร็จ"); }
  };

  const deleteLine = async (l: CountLine) => {
    try {
      await postCount({ action: "delete_line", line_id: l.id });
      setDelLine(null); await reloadAll();
      toast.undo(`ลบผลนับ ${target.code} ที่ ${binLabel(l.location_code)} แล้ว`, async () => {
        await postCount({ action: "put_line", count_id: countId, product_id: l.product_id ?? undefined, new_item_id: l.product_id ? undefined : l.new_item_id ?? undefined, location_code: l.location_code ?? null, qty: l.counted_qty, mode: "set", note: l.note ?? undefined, client_key: crypto.randomUUID?.() ?? `k-${Date.now()}` });
        await reloadAll(); toast.success("คืนผลนับแล้ว");
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); setDelLine(null); }
  };

  const revertOne = async (h: HistoryRow) => {
    try { await postEdit({ action: "revert", audit_id: h.id }); await reloadAll(); await loadHist(); toast.success("ย้อนรายการนี้แล้ว"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
  };

  const inputCls = "h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-500";
  const hiCls = (k: EditFieldKey) => (fieldChanged(k) ? " border-blue-300 bg-blue-50/40" : "");
  const shownAtts = atts.map((a) => ({ ...a, gone: removed.has(a.id) }));
  const curPrimary = primary ?? (atts.find((a) => a.primary) ? `a:${atts.find((a) => a.primary)!.id}` : null);
  const title = `แก้รายการ · ${target.code}`;

  return (
    <>
      <ERPModal open onClose={onClose} title={title} size="xl" hasUnsavedChanges={dirty} storageKey="count-item-editor"
        description={master?.name_th ?? newItem?.name ?? undefined}
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            {master && draft && !draft.synced_at && !isEmptyDraft(draft.data) && !locked && (
              <button type="button" onClick={() => void discardDraft()} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="eraser" /> ล้างที่แก้ในรอบ</button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ปิด</button>
            {!locked && <SaveButton onSave={save} saving={saving} disabled={!dirty && !syncMaster} label={syncMaster ? "บันทึก แล้วตรวจก่อนอัปเดต SKU หลัก" : "บันทึกในรอบนับ"} />}
          </div>
        }>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            {/* ผลนับทุกช่อง */}
            <section>
              <div className="mb-1.5 text-sm font-medium text-slate-700">ผลนับในรอบนี้ <span className="text-[11px] font-normal text-slate-400">บันทึกเข้าผลนับทันที ไม่แตะ SKU หลัก</span></div>
              {lf.length === 0 && <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">ยังไม่มีผลนับ</div>}
              <div className="space-y-2">
                {lf.map((x, i) => {
                  const l = myLines[i];
                  return (
                    <div key={x.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
                        <label className="block"><span className="text-[11px] text-slate-500">จำนวน</span>
                          <input inputMode="decimal" value={x.qty} disabled={locked} autoFocus={target.focus === "qty" && i === 0}
                            onChange={(e) => setLf((a) => a.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} className={`${inputCls} text-right tabular-nums`} /></label>
                        <label className="block"><span className="text-[11px] text-slate-500">ช่องเก็บ</span>
                          <input value={x.offMap ? "" : x.loc} disabled={locked || x.offMap} placeholder={x.offMap ? "ยังไม่มีบนผัง" : "เช่น A-2F-A-03-2-1"}
                            onChange={(e) => setLf((a) => a.map((y, j) => (j === i ? { ...y, loc: e.target.value } : y)))}
                            onBlur={() => setLf((a) => a.map((y, j) => (j === i ? { ...y, loc: normBin(y.loc) ?? "" } : y)))} className={`${inputCls} font-mono`} /></label>
                        <div className="col-span-2 flex items-end gap-1 sm:col-span-1">
                          <button type="button" disabled={locked} onClick={() => setLf((a) => a.map((y, j) => (j === i ? { ...y, offMap: !y.offMap } : y)))}
                            className={`h-9 rounded-lg border px-2 text-xs ${x.offMap ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>ยังไม่มีบนผัง</button>
                          {!locked && l && <button type="button" onClick={() => setDelLine(l)} title="ลบผลนับช่องนี้ (ย้อนกลับได้)" className="h-9 rounded-lg border border-slate-200 px-2 text-slate-400 hover:text-red-600"><Icon name="trash" /></button>}
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {NOTE_TAGS.map((t) => {
                          const on = x.tags.includes(t);
                          return (
                            <button key={t} type="button" disabled={locked} onClick={() => setLf((a) => a.map((y, j) => (j === i ? { ...y, tags: on ? y.tags.filter((z) => z !== t) : [...y.tags, t] } : y)))}
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                              {on && <Icon name="check" />} {t}
                            </button>
                          );
                        })}
                        {x.tags.filter((t) => !(NOTE_TAGS as readonly string[]).includes(t)).map((t) => (
                          <span key={t} className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">{t}</span>
                        ))}
                        <input value={x.text} disabled={locked} placeholder="โน้ตเพิ่มเติม…" onChange={(e) => setLf((a) => a.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))}
                          className="h-7 min-w-[8rem] flex-1 rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ข้อมูลสินค้า */}
            {target.kind === "sku" && master ? (
              <section>
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">
                  ข้อมูลสินค้า <span className="text-[11px] font-normal text-slate-400">แก้ในรอบก่อน · ช่องสีฟ้า = แก้แล้วยังไม่ได้อัปเดต SKU หลัก</span>
                </div>
                {/* รูป */}
                <div className="mb-3 flex flex-wrap gap-2">
                  {shownAtts.map((a) => (
                    <div key={a.id} className={`relative h-20 w-20 overflow-hidden rounded-lg border-2 ${a.gone ? "border-red-300 opacity-40" : curPrimary === `a:${a.id}` ? "border-blue-500" : "border-transparent"}`}>
                      <img src={r2img(a.key, 160)} alt="" className="h-full w-full object-cover" />
                      {!a.gone && <button type="button" disabled={locked} onClick={() => setPrimary(`a:${a.id}`)} title="ตั้งเป็นรูปหลัก" className="absolute left-1 top-1 rounded bg-white/90 px-1 text-xs"><Icon name="star" className={curPrimary === `a:${a.id}` ? "text-amber-500" : "text-slate-400"} /></button>}
                      <button type="button" disabled={locked} onClick={() => setRemoved((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
                        title={a.gone ? "เอากลับ" : "ลบรูปนี้ (ลบจริงตอนอัปเดต SKU หลัก · กู้ได้)"} className="absolute right-1 top-1 rounded bg-white/90 px-1 text-xs text-slate-600">
                        <Icon name={a.gone ? "arrow-back-up" : "x"} />
                      </button>
                      {a.gone && <div className="absolute inset-x-0 bottom-0 bg-red-600/85 py-0.5 text-center text-[10px] text-white">จะลบ</div>}
                    </div>
                  ))}
                  {added.map((a) => (
                    <div key={a.key} className={`relative h-20 w-20 overflow-hidden rounded-lg border-2 ${curPrimary === `k:${a.key}` ? "border-blue-500" : "border-blue-200"}`}>
                      <img src={r2img(a.key, 160)} alt="" className="h-full w-full object-cover" />
                      <button type="button" disabled={locked} onClick={() => setPrimary(`k:${a.key}`)} title="ตั้งเป็นรูปหลัก" className="absolute left-1 top-1 rounded bg-white/90 px-1 text-xs"><Icon name="star" className={curPrimary === `k:${a.key}` ? "text-amber-500" : "text-slate-400"} /></button>
                      <button type="button" disabled={locked} onClick={() => { setAdded((x) => x.filter((y) => y.key !== a.key)); if (primary === `k:${a.key}`) setPrimary(null); }} title="เอาออก" className="absolute right-1 top-1 rounded bg-white/90 px-1 text-xs text-slate-600"><Icon name="x" /></button>
                      <div className="absolute inset-x-0 bottom-0 bg-blue-600/80 py-0.5 text-center text-[10px] text-white">รูปใหม่ในรอบ</div>
                    </div>
                  ))}
                  {!locked && canUpload && (
                    <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-slate-50">
                      <Icon name="photo-plus" size="1.4em" /> {uploading ? "กำลังส่ง…" : "เพิ่มรูป"}
                      <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void addFiles(fs); }} />
                    </label>
                  )}
                </div>
                {!locked && canUpload && <PhotoCapture onFiles={(fs) => addFiles(fs)} maxSide={1600} size="sm" className="mb-3" />}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {EDIT_FIELDS.filter((f) => f.kind !== "textarea").map((f) => (
                    <label key={f.key} className={`block ${f.key === "name_th" ? "col-span-2 sm:col-span-3" : f.kind === "partner" ? "col-span-2" : ""}`}>
                      <span className="text-[11px] text-slate-500">{f.label}{f.target === "parent" && <span className="ml-1 text-amber-700">· ทุกสี</span>}</span>
                      <div className="mt-0.5">
                        {f.kind === "uom" ? (
                          <div className={fieldChanged(f.key) ? "rounded-lg ring-1 ring-blue-300" : ""}><UomPicker value={form.uom_id || null} onChange={(v) => setF("uom_id")(v ?? "")} disabled={locked} /></div>
                        ) : f.kind === "partner" ? (
                          <div className={fieldChanged(f.key) ? "rounded-lg ring-1 ring-blue-300" : ""}><SupplierPicker value={form.buy_partner_id} suppliers={suppliers} disabled={locked} placeholder="— เลือกร้าน —"
                            onChange={(id) => { setF("buy_partner_id")(id); }} /></div>
                        ) : f.kind === "currency" ? (
                          <select value={form.buy_currency || "THB"} disabled={locked} onChange={(e) => setF("buy_currency")(e.target.value)} className={`${inputCls}${hiCls(f.key)}`}>
                            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        ) : (
                          <input inputMode={f.kind === "number" ? "decimal" : undefined} value={form[f.key]} disabled={locked} autoFocus={target.focus === f.key}
                            onChange={(e) => setF(f.key)(e.target.value)} className={`${inputCls}${hiCls(f.key)}${f.kind === "number" ? " text-right tabular-nums" : ""}`} />
                        )}
                      </div>
                    </label>
                  ))}
                </div>
                <label className="mt-2 block"><span className="text-[11px] text-slate-500">รายละเอียด</span>
                  <textarea value={form.description} disabled={locked} onChange={(e) => setF("description")(e.target.value)} rows={3}
                    className={`mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-blue-400${hiCls("description")}`} /></label>
              </section>
            ) : target.kind === "new" ? (
              <section className="space-y-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                  <div className="font-medium text-slate-700">{newItem?.name || "สินค้าใหม่ (ยังไม่มีชื่อ)"} <span className="font-mono text-xs text-slate-500">{newItem?.temp_code}</span></div>
                  <div className="mt-1 text-xs">สินค้าใหม่ยังไม่มี SKU หลัก — ข้อมูลสินค้า/รูปแก้ในฟอร์มนับ (ฟอร์มเดียวกับตอนเพิ่ม)</div>
                  {!locked && myLines[0] && (
                    <button type="button" onClick={() => { onOpenInStation(myLines[0]); onClose(); }} className="mt-2 h-8 rounded-lg border border-blue-200 bg-white px-3 text-xs text-blue-700 hover:bg-blue-50">
                      <Icon name="pencil" /> แก้ข้อมูลสินค้าใหม่ในฟอร์มนับ
                    </button>
                  )}
                </div>
                <label className="block"><span className="text-xs text-slate-500">Parent SKU ที่จะเป็นลูก (จำไว้ก่อน · ผูกให้อัตโนมัติตอนได้ SKU จริง)</span>
                  <div className="mt-1"><ParentSkuPicker value={parentPick} onChange={setParentPick} disabled={locked || !canEditProduct} disableCreate /></div>
                  {!canEditProduct && <span className="text-[11px] text-slate-400">ต้องมีสิทธิ์แก้สินค้าถึงตั้ง Parent ได้</span>}
                </label>
              </section>
            ) : (
              <div className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500">กำลังโหลดข้อมูลสินค้า…</div>
            )}
          </div>

          <div className="space-y-3">
            {/* อัปเดต SKU หลัก */}
            {target.kind === "sku" && master && !locked && (
              <div className={`rounded-lg border p-3 ${syncMaster ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
                <label className={`flex items-center gap-2 text-sm ${canEditProduct ? "cursor-pointer text-blue-800" : "text-slate-400"}`}>
                  <input type="checkbox" checked={syncMaster} disabled={!canEditProduct} onChange={(e) => setSyncMaster(e.target.checked)} />
                  อัปเดตกลับไปที่ SKU หลักด้วย
                </label>
                {!canEditProduct && <div className="mt-1 text-[11px] text-slate-500">ต้องมีสิทธิ์แก้สินค้า — ที่แก้จะอยู่ในรอบนับ ให้หัวหน้ากดอัปเดตทีหลัง</div>}
                {(preview.length > 0 || pendingImgs > 0) ? (
                  <div className="mt-2 space-y-0.5 text-[12px]">
                    <div className="text-slate-500">จะเปลี่ยนที่ SKU <b className="font-mono font-medium">{master.code}</b>:</div>
                    {preview.map((c) => (
                      <div key={c.key} className="flex flex-wrap gap-1"><span className="text-slate-500">{c.label}:</span>
                        <span className="text-slate-400 line-through">{showValue(c.from, { key: c.key, ...names })}</span><Icon name="arrow-right" className="text-slate-400" />
                        <span className="font-medium text-blue-700">{showValue(c.to, { key: c.key, ...names })}</span></div>
                    ))}
                    {pendingImgs > 0 && <div className="text-blue-700">รูป: {[(draftNow?.images_add?.length ?? 0) ? `+${draftNow?.images_add?.length}` : "", (draftNow?.images_remove?.length ?? 0) ? `−${draftNow?.images_remove?.length}` : "", draftNow?.primary ? "เปลี่ยนรูปหลัก" : ""].filter(Boolean).join(" · ")}</div>}
                  </div>
                ) : <div className="mt-1 text-[11px] text-slate-500">{draft?.synced_at ? "ที่แก้ไว้อัปเดต SKU หลักไปแล้ว" : "ยังไม่มีอะไรต่างจาก SKU หลัก"}</div>}
              </div>
            )}

            {/* Parent ปัจจุบัน */}
            {master && (
              <div className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="text-[11px] text-slate-500">Parent SKU</div>
                {master.parent_code ? <div><span className="font-mono text-xs">{master.parent_code}</span> {master.parent_name}</div> : <div className="text-slate-400">ยังไม่มี — ติ๊กเลือกในรายการแล้วกด &ldquo;สร้าง Parent SKU&rdquo;</div>}
              </div>
            )}

            {/* ประวัติ */}
            <div className="rounded-lg border border-slate-200">
              <button type="button" onClick={() => setHistOpen((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700">
                <Icon name="history" /> ประวัติการแก้ในรอบนี้ <span className="flex-1" /><Icon name={histOpen ? "chevron-up" : "chevron-down"} className="text-slate-400" />
              </button>
              {histOpen && (
                <div className="max-h-80 overflow-y-auto border-t border-slate-100">
                  {hist == null ? <div className="px-3 py-3 text-xs text-slate-400">กำลังโหลด…</div>
                    : hist.length === 0 ? <div className="px-3 py-3 text-xs text-slate-400">ยังไม่มีประวัติ</div>
                    : (
                      <ul className="divide-y divide-slate-50">
                        {hist.map((h) => (
                          <li key={h.id} className="flex items-start gap-2 px-3 py-2 text-[12px]">
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-slate-700">{ACTION_LABEL[h.action] ?? h.action}{h.location_code ? <span className="ml-1 font-mono font-normal text-slate-400">{h.location_code}</span> : null}{h.reverted && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] font-normal text-slate-500">ย้อนแล้ว</span>}</div>
                              {h.changes.slice(0, 6).map((c, i) => (
                                <div key={i} className="text-slate-600">{FIELD_LABEL[c.field] ?? c.field}: <span className="text-slate-400">{showHist(c.old, c.field, names)}</span> → {showHist(c.new, c.field, names)}</div>
                              ))}
                              <div className="text-[11px] text-slate-400">{h.actor ?? "—"} · {new Date(h.created_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</div>
                            </div>
                            {h.can_revert && !locked && <button type="button" onClick={() => void revertOne(h)} className="shrink-0 rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50">ย้อน</button>}
                          </li>
                        ))}
                      </ul>
                    )}
                </div>
              )}
            </div>
            {myLines.length > 0 && <div className="text-[11px] text-slate-400">นับรวม {fmtQty(myLines.reduce((s, l) => s + Number(l.counted_qty ?? 0), 0))} · {myLines.length} ช่อง</div>}
          </div>
        </div>
      </ERPModal>

      <ConfirmDialog open={!!delLine} onClose={() => setDelLine(null)} onConfirm={() => { if (delLine) void deleteLine(delLine); }}
        title="ลบผลนับช่องนี้?" message={`ผลนับ ${target.code} ที่ ${binLabel(delLine?.location_code)} จะถูกเอาออกจากรอบนี้ — กดย้อนกลับได้ทันทีหลังลบ`} confirmText="ลบ" variant="danger" />

      {syncOpen && (
        <CountMasterSyncDialog open items={[syncOpen]} countId={countId} names={names}
          onClose={() => { setSyncOpen(null); onClose(); }} onDone={reloadAll} />
      )}
    </>
  );
}

function toForm(v: Record<string, unknown> | null): Record<EditFieldKey, string> {
  const o = {} as Record<EditFieldKey, string>;
  for (const f of EDIT_FIELDS) o[f.key] = val(v?.[f.key]);
  return o;
}

function showHist(v: unknown, field: string, names: { uoms: Map<string, string>; partners: Map<string, string> }): string {
  if (field === "note") return v == null || v === "" ? "—" : String(v);
  const known = EDIT_FIELDS.find((f) => f.key === field);
  if (known) return showValue(v, { key: known.key, ...names });
  if (field === "location_code") return v == null || v === "" ? "ยังไม่มีบนผัง" : String(v);
  return v == null || v === "" ? "—" : String(v);
}
