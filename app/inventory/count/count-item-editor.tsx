"use client";

/**
 * ป๊อปแก้รายการที่บันทึกแล้วในรอบนับ — ใช้ "ป๊อปอัปข้อมูลสินค้า" ตัวเดียวกับตอนเพิ่มสินค้าใหม่ (new-product-form · สเปก C 2026-12-09)
 *   ข้อมูลสินค้า (SKU เดิม): ทุกช่อง + รูป → เก็บเป็น "ร่างในรอบ" ยังไม่ทับ SKU หลัก (แบบ A เจ้าของเลือก 2026-12-07)
 *     ติ๊ก "อัปเดตกลับไปที่ SKU หลักด้วย" (สิทธิ์แก้สินค้า) → หน้ายืนยัน เก่า → ใหม่ (count-master-sync)
 *     ประเภท/แท็ก = ติดที่ SKU ทันทีตอนบันทึก (ย้อนได้จากแจ้งผล) — เหมือนปุ่มแท็กหลายรายการ
 *   ข้อมูลสินค้า (สินค้าใหม่ยังไม่มี SKU): บันทึกลง data ของสินค้าใหม่ + Parent ที่จำไว้ + อนุมัติสร้าง SKU ได้ในป๊อปเดียว
 *   ใต้ฟอร์ม: ผลนับทุกช่อง (จำนวน · ช่องเก็บ · โน้ต/แท็กนับ) · ประวัติการแก้ + ปุ่มย้อนต่อรายการ
 *   หลังบันทึกมีปุ่มย้อนกลับในแจ้งเตือน (รวมทุกส่วนที่บันทึกในครั้งนั้น)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { tr } from "@/lib/lang";
import { isGroupCode } from "@/lib/warehouse-layout";
import { CountSplitDialog } from "./count-split-dialog";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { useOptions, bulkTag, undoOption } from "@/components/option-manager";
import { prepareResizedImage, uploadPreparedImage } from "@/components/image-attach";
import { apiFetch } from "@/lib/api";
import type { CountLine, CountNewItem } from "@/app/api/inventory/count/route";
import {
  EDIT_FIELDS, NOTE_TAGS, compactDraft, formatNote, isEmptyDraft, masterValues, parseNote, showValue,
  type CountDraft, type DraftData, type SkuMaster,
} from "@/lib/count-item-edit";
import { EMPTY_DRAFT, dataToDraft, draftToData, type NpDraft } from "@/lib/count-new-product";
import { binLabel, normBin } from "./count-helpers";
import { fmtQty, getHistory, postCount, postEdit, r2img, type HistoryRow } from "./count-edit-api";
import { CountMasterSyncDialog } from "./count-master-sync";
import ProductFormModal, { type CopySource, type FormImagesApi, type FormValues } from "./new-product-form";

export type EditorTarget =
  | { kind: "sku"; productId: string; code: string; focus?: string }
  | { kind: "new"; newItemId: string; code: string; focus?: string };

type LineForm = { id: string; qty: string; loc: string; offMap: boolean; tags: string[]; text: string };
type Att = { id: string; key: string; primary: boolean };
const val = (v: unknown) => (v == null ? "" : String(v));
const lineForm = (l: CountLine): LineForm => { const n = parseNote(l.note); return { id: l.id, qty: val(l.counted_qty), loc: l.location_code ?? "", offMap: !l.location_code, tags: n.tags, text: n.text }; };
const FIELD_LABEL: Record<string, string> = { counted_qty: "จำนวน", location_code: "ช่องเก็บ", parent_sku_id: "Parent", images_add: "รูปที่เพิ่ม", images_remove: "รูปที่ลบ", primary: "รูปหลัก", hardware: "สีอะไหล่", description: "รายละเอียด" };
for (const f of EDIT_FIELDS) FIELD_LABEL[f.key] = f.label;
const ACTION_LABEL: Record<string, string> = {
  count_line_set: "บันทึกผลนับ", count_line_update: "แก้ผลนับ", count_line_edit: "แก้ผลนับ", count_line_delete: "ลบผลนับ",
  count_line_split: "จัดลงช่อง", count_draft_save: "แก้ข้อมูลในรอบ", count_master_sync: "อัปเดต SKU หลัก", count_new_item_parent: "ตั้ง Parent", update: "แก้ข้อมูลสินค้าใหม่", create: "สร้างสินค้าใหม่",
};

export function CountItemEditor({ target, countId, locked, lines, newItems, master, draft, newParent, names, onClose, reloadAll, onOpenInStation, warehouseId }: {
  target: EditorTarget; countId: string; locked: boolean; warehouseId?: string | null;
  lines: CountLine[]; newItems: CountNewItem[];
  master?: SkuMaster; draft?: CountDraft; newParent?: { id: string; code: string; name: string | null } | null;
  names: { uoms: Map<string, string>; partners: Map<string, string> };
  onClose: () => void; reloadAll: () => Promise<void>;
  onOpenInStation: (line: CountLine) => void;
}) {
  const toast = useToast();
  const canEditProduct = usePermission("products.edit");
  const canUpload = usePermission("files.upload");
  const types = useOptions("type");
  const tags = useOptions("tag");

  const myLines = useMemo(() => lines.filter((l) => (target.kind === "sku" ? l.product_id === target.productId : l.new_item_id === target.newItemId && !l.product_id) && l.counted_qty != null), [lines, target]);
  const newItem = target.kind === "new" ? newItems.find((n) => n.id === target.newItemId) : undefined;

  // ── ผลนับ ──
  const [lf, setLf] = useState<LineForm[]>(() => myLines.map(lineForm));
  const lfOrig = useMemo(() => myLines.map(lineForm), [myLines]);
  useEffect(() => { setLf(myLines.map(lineForm)); }, [myLines]);
  const [linesOpen, setLinesOpen] = useState(target.focus === "qty" || myLines.some((l) => isGroupCode(l.location_code)));
  const [splitLine, setSplitLine] = useState<CountLine | null>(null);

  // ── รูป (SKU เดิม · ร่างในรอบ) ──
  const [atts, setAtts] = useState<Att[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set(draft?.data.images_remove ?? []));
  const [added, setAdded] = useState<{ key: string }[]>(draft?.data.images_add ?? []);
  const [primary, setPrimary] = useState<string | null>(draft?.data.primary ?? null);
  const [uploading, setUploading] = useState(0);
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

  const [syncWant, setSyncMaster] = useState(true);   // ติ๊กไว้เป็นค่าเริ่ม (เจ้าของสั่ง 2026-12-18) · มีผลเฉพาะคนที่มีสิทธิ์แก้สินค้า
  const syncMaster = syncWant && canEditProduct;
  const [syncOpen, setSyncOpen] = useState<{ master: SkuMaster; draft: CountDraft } | null>(null);
  const [delLine, setDelLine] = useState<CountLine | null>(null);

  // ── ประวัติ ──
  const [hist, setHist] = useState<HistoryRow[] | null>(null);
  const [histOpen, setHistOpen] = useState(false);
  const loadHist = useCallback(async () => {
    try { setHist(await getHistory(countId, target.kind === "sku" ? { product_id: target.productId } : { new_item_id: target.newItemId })); }
    catch { setHist([]); }
  }, [countId, target]);
  useEffect(() => { if (histOpen) void loadHist(); }, [histOpen, loadHist]);

  // ── ค่าเริ่มต้นของฟอร์ม (คำนวณครั้งเดียวตอนข้อมูลพร้อม) ──
  const typeIds = useMemo(() => new Set(types.items.map((t) => t.id)), [types.items]);
  const tagIds = useMemo(() => new Set(tags.items.map((t) => t.id)), [tags.items]);
  const ready = target.kind === "new" ? true : !!master && types.loaded && tags.loaded;
  const skuFams = useMemo(() => {
    const ids = master?.family_ids ?? [];
    return { type: ids.find((f) => typeIds.has(f)) ?? "", tags: ids.filter((f) => tagIds.has(f)) };
  }, [master, typeIds, tagIds]);
  const initial = useMemo<FormValues | null>(() => {
    if (!ready) return null;
    if (target.kind === "new") {
      return { draft: dataToDraft(newItem?.data), name: newItem?.name ?? "", parent: newParent ? { id: newParent.id, code: newParent.code, name: newParent.name ?? "", image_key: null } : null };
    }
    const m = master!;
    const x = { ...masterValues(m), ...(draft?.data ?? {}) } as Record<string, unknown>;
    const t = types.items.find((it) => it.id === skuFams.type);
    const d: NpDraft = {
      ...EMPTY_DRAFT, sku_code: m.code, type_id: skuFams.type, type_name: t?.name ?? "", kind: "", tag_ids: skuFams.tags,
      color: val(x.color), uom_id: val(x.uom_id), price: val(x.list_price),
      size_l: val(x.size_length_cm), size_h: val(x.size_height_cm), size_t: val(x.size_thickness_cm), size_unit: "cm",
      inner_w: val(x.inner_w), inner_h: val(x.inner_h), weight_g: val(x.weight_g),
      item_condition: (val(x.item_condition) as NpDraft["item_condition"]) || "", note: val(x.note),
      supplier_id: val(x.buy_partner_id), supplier_name: names.partners.get(val(x.buy_partner_id)) ?? m.seller_name ?? "",
      buy_price: val(x.buy_price), buy_currency: x.buy_currency === "CNY" ? "CNY" : "THB", name_auto: false,
    };
    return { draft: d, name: val(x.name_th), parent: m.parent_sku_id ? { id: m.parent_sku_id, code: m.parent_code ?? "", name: m.parent_name ?? "", image_key: null } : null };
  }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps

  const lineDirty = lf.some((x, i) => JSON.stringify(x) !== JSON.stringify(lfOrig[i]));
  const imgDirty = target.kind === "sku" && (JSON.stringify(added) !== JSON.stringify(draft?.data.images_add ?? []) || JSON.stringify([...removed].sort()) !== JSON.stringify([...(draft?.data.images_remove ?? [])].sort()) || (primary ?? null) !== (draft?.data.primary ?? null));

  const addFiles = async (files: File[]) => {
    if (!canUpload) { toast.warning("คุณไม่มีสิทธิ์อัปโหลดรูป"); return; }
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
  const curPrimary = primary ?? (atts.find((a) => a.primary) ? `a:${atts.find((a) => a.primary)!.id}` : null);
  const imagesApi: FormImagesApi = target.kind === "sku" ? {
    list: [
      ...atts.map((a) => ({ id: `a:${a.id}`, url: r2img(a.key, 160), primary: curPrimary === `a:${a.id}`, tone: removed.has(a.id) ? "gone" as const : undefined, badge: removed.has(a.id) ? "จะลบ" : undefined })),
      ...added.map((a) => ({ id: `k:${a.key}`, url: r2img(a.key, 160), primary: curPrimary === `k:${a.key}`, tone: "new" as const, badge: "รูปใหม่ในรอบ" })),
    ],
    onAdd: locked || !canUpload ? undefined : (fs) => void addFiles(fs),
    onRemove: (id) => {
      if (id.startsWith("a:")) { const aid = id.slice(2); setRemoved((s) => { const n = new Set(s); if (n.has(aid)) n.delete(aid); else n.add(aid); return n; }); }
      else { const key = id.slice(2); setAdded((x) => x.filter((y) => y.key !== key)); if (primary === id) setPrimary(null); }
    },
    onPrimary: (id) => setPrimary(id),
    busy: uploading > 0,
    note: "รูปที่เพิ่ม/ลบ เก็บในรอบก่อน — เข้า SKU หลักตอนกดอัปเดต SKU หลัก",
  } : {
    list: (newItem?.images ?? []).map((im) => ({ id: im.key, url: r2img(im.key, 160), primary: !!im.primary })),
    note: "เพิ่ม/ลบรูปของสินค้าใหม่ที่หน้านับ (ปุ่ม \"เปิดในหน้านับ\" ในส่วนผลนับด้านล่าง)",
  };

  // สินค้าอื่นในชั้นเดียวกันกับรายการนี้ (แหล่ง Copy)
  const shelf = useMemo<CopySource[]>(() => {
    const bins = new Set(myLines.map((l) => l.location_code).filter(Boolean));
    const seen = new Set<string>();
    const out: CopySource[] = [];
    for (const l of lines) {
      if (!l.location_code || !bins.has(l.location_code) || l.counted_qty == null) continue;
      if (l.product_id) {
        if (target.kind === "sku" && l.product_id === target.productId) continue;
        if (seen.has(l.product_id)) continue; seen.add(l.product_id);
        out.push({ kind: "sku", id: l.product_id, code: l.product_sku ?? "", name: l.product_name });
      } else if (l.new_item_id) {
        if (target.kind === "new" && l.new_item_id === target.newItemId) continue;
        if (seen.has(l.new_item_id)) continue; seen.add(l.new_item_id);
        const n = newItems.find((x) => x.id === l.new_item_id);
        out.push({ kind: "new", id: l.new_item_id, code: n?.temp_code ?? l.product_sku ?? "", name: n?.name ?? l.product_name, data: n?.data ?? null });
      }
    }
    return out;
  }, [lines, myLines, newItems, target]);

  const save = async (v: FormValues): Promise<boolean> => {
    if (locked) return false;
    for (const x of lf) {
      const q = Number(x.qty.replace(/,/g, ""));
      if (x.qty.trim() === "" || !isFinite(q) || q < 0) { toast.warning("จำนวนที่นับต้องเป็นตัวเลข 0 ขึ้นไป"); setLinesOpen(true); return false; }
    }
    if (uploading) { toast.warning("รอรูปส่งเสร็จก่อน"); return false; }
    const undo: (() => Promise<unknown>)[] = [];
    const errs: string[] = [];
    let savedDraft: CountDraft | null = draft ?? null;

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
      try { const j = await postEdit(body); if (j.audit_id) undo.push(() => postEdit({ action: "revert", audit_id: j.audit_id })); }
      catch (e) { errs.push(`${binLabel(o.offMap ? null : o.loc)}: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`); }
    }

    if (target.kind === "sku" && master) {
      // 2) ร่างข้อมูลสินค้า (ยังไม่ทับ SKU หลัก)
      const d = v.draft;
      const raw: DraftData = {
        name_th: v.name, color: d.color, uom_id: d.uom_id, list_price: d.price,
        size_length_cm: d.size_l, size_height_cm: d.size_h, size_thickness_cm: d.size_t,
        inner_w: d.inner_w, inner_h: d.inner_h, weight_g: d.weight_g, item_condition: d.item_condition || null, note: d.note,
        buy_partner_id: d.supplier_id, buy_price: d.buy_price, buy_currency: d.buy_currency,
        images_add: added, images_remove: [...removed], primary,
      };
      const next = compactDraft(master, raw);
      if (JSON.stringify(next) !== JSON.stringify(compactDraft(master, draft?.data ?? {}))) {
        try {
          const j = await postEdit({ action: "save_draft", count_id: countId, product_id: master.id, data: next });
          if (j.audit_id) undo.push(() => postEdit({ action: "revert", audit_id: j.audit_id }));
          savedDraft = j.draft as CountDraft | null;
        } catch (e) { errs.push(e instanceof Error ? e.message : "บันทึกข้อมูลสินค้าไม่สำเร็จ"); }
      }
      // 3) ประเภท/แท็ก → ติดที่ SKU ทันที (ย้อนได้)
      const before = new Set([skuFams.type, ...skuFams.tags].filter(Boolean));
      const after = new Set([d.type_id, ...d.tag_ids].filter(Boolean));
      const add = [...after].filter((x) => !before.has(x)), remove = [...before].filter((x) => !after.has(x));
      if (add.length || remove.length) {
        try { const j = await bulkTag({ sku_ids: [master.id], add, remove }); if (j.audit_id) undo.push(() => undoOption(String(j.audit_id))); }
        catch (e) { errs.push(`ประเภท/แท็ก: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`); }
      }
    } else if (target.kind === "new" && newItem && initial) {
      // 2) สินค้าใหม่: data + ชื่อ
      if (JSON.stringify({ d: v.draft, n: v.name }) !== JSON.stringify({ d: initial.draft, n: initial.name })) {
        const old = { name: newItem.name, data: newItem.data };
        try {
          await postCount({ action: "save_new_item", item: { id: newItem.id, name: v.name.trim(), data: { ...(newItem.data ?? {}), ...draftToData(v.draft) } } });
          undo.push(() => postCount({ action: "save_new_item", item: { id: newItem.id, name: old.name ?? "", data: old.data ?? {} } }));
        } catch (e) { errs.push(e instanceof Error ? e.message : "บันทึกข้อมูลสินค้าใหม่ไม่สำเร็จ"); }
      }
      // 3) Parent ที่จำไว้ (ผูกให้อัตโนมัติตอนได้ SKU จริง)
      if ((v.parent?.id ?? null) !== (initial.parent?.id ?? null)) {
        try {
          await postEdit({ action: "set_new_item_parent", new_item_id: newItem.id, parent_sku_id: v.parent?.id ?? null });
          const oldPid = initial.parent?.id ?? null;
          undo.push(() => postEdit({ action: "set_new_item_parent", new_item_id: newItem.id, parent_sku_id: oldPid }));
        } catch (e) { errs.push(e instanceof Error ? e.message : "ตั้ง Parent ไม่สำเร็จ"); }
      }
    }

    await reloadAll();
    if (errs.length) { toast.error(errs.join(" · ")); return false; }
    if (undo.length) {
      toast.undo(`บันทึกแล้ว · ${target.code}`, async () => {
        for (const fn of [...undo].reverse()) await fn().catch((e) => toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"));
        await reloadAll(); toast.success("ย้อนกลับแล้ว");
      });
    }
    if (syncMaster && master && savedDraft && !savedDraft.synced_at && !isEmptyDraft(savedDraft.data)) { setSyncOpen({ master, draft: savedDraft }); return true; }
    onClose();
    return true;
  };

  const discardDraft = async () => {
    if (!master || !draft) return;
    try {
      const j = await postEdit({ action: "save_draft", count_id: countId, product_id: master.id, data: {} });
      await reloadAll();
      toast.undo("ล้างที่แก้ในรอบแล้ว (SKU หลักไม่เปลี่ยน)", async () => { if (j.audit_id) await postEdit({ action: "revert", audit_id: j.audit_id }); await reloadAll(); });
      onClose();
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
  const draftPendingNow = !!master && !!draft && !draft.synced_at && !isEmptyDraft(draft.data);
  const total = myLines.reduce((s, l) => s + Number(l.counted_qty ?? 0), 0);

  if (!initial) {
    return (
      <ERPModal open onClose={onClose} title={`แก้ไข ${target.code}`} size="sm">
        <div className="py-8 text-center text-sm text-slate-400">กำลังโหลดข้อมูลสินค้า…</div>
      </ERPModal>
    );
  }

  return (
    <>
      {!syncOpen && (
        <ProductFormModal mode={target.kind === "sku" ? "sku" : "new-saved"} title={`แก้ไข ${target.code}`} description={target.kind === "sku" ? "แก้ในรอบนับก่อน · ติ๊กอัปเดต SKU หลักเมื่อพร้อม" : "สินค้าใหม่ · รอตรวจสอบ"}
          initial={initial} images={imagesApi} shelf={shelf} selfSkuId={target.kind === "sku" ? target.productId : null}
          itemId={newItem?.id ?? null} tempCode={newItem?.temp_code ?? null} qty={total || null}
          lockCode={target.kind === "sku"} lockParent={target.kind === "sku" || !canEditProduct} lockUnit={target.kind === "sku"}
          parentHint={target.kind === "sku" ? (initial.parent ? undefined : "ยังไม่มี — ติ๊กเลือกในรายการแล้วกด \"สร้าง Parent SKU\"") : canEditProduct ? "จำไว้ก่อน · ผูกให้อัตโนมัติตอนได้ SKU จริง" : "ต้องมีสิทธิ์แก้สินค้าถึงตั้ง Parent ได้"}
          disabled={locked} extraDirty={lineDirty || imgDirty}
          saveLabel={syncMaster ? "บันทึก แล้วตรวจก่อนอัปเดต SKU หลัก" : "บันทึก"}
          onSave={save} onClose={onClose}
          onApproved={() => { void reloadAll(); onClose(); }}
          footerLeft={draftPendingNow && !locked ? (
            <button type="button" onClick={() => void discardDraft()} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="eraser" /> ล้างที่แก้ในรอบ</button>
          ) : undefined}>
          {/* อัปเดต SKU หลัก */}
          {target.kind === "sku" && master && !locked && (
            <div className={`rounded-lg border p-3 ${syncMaster ? "border-blue-300 bg-blue-50" : "border-slate-200"}`}>
              <label className={`flex items-center gap-2 text-sm ${canEditProduct ? "cursor-pointer text-blue-800" : "text-slate-400"}`}>
                <input type="checkbox" checked={syncMaster} disabled={!canEditProduct} onChange={(e) => setSyncMaster(e.target.checked)} />
                อัปเดตกลับไปที่ SKU หลักด้วย <span className="text-[11px] font-normal text-slate-500">(มีหน้ายืนยัน เก่า → ใหม่ ก่อน)</span>
              </label>
              {!canEditProduct && <div className="mt-1 text-[11px] text-slate-500">ต้องมีสิทธิ์แก้สินค้า — ที่แก้จะอยู่ในรอบนับ ให้หัวหน้ากดอัปเดตทีหลัง</div>}
              {draftPendingNow && canEditProduct && (
                <button type="button" onClick={() => setSyncOpen({ master, draft: draft! })} className="mt-2 h-8 rounded-lg border border-blue-200 bg-white px-3 text-xs text-blue-700 hover:bg-blue-50">
                  อัปเดต SKU หลักจากที่แก้ไว้ในรอบ (ไม่ต้องแก้เพิ่ม)
                </button>
              )}
            </div>
          )}

          {/* ผลนับทุกช่อง */}
          <div className="rounded-lg border border-slate-200">
            <button type="button" onClick={() => setLinesOpen((x) => !x)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700">
              <Icon name="list-numbers" /> ผลนับในรอบนี้ <span className="text-[12px] font-normal text-slate-500">{fmtQty(total)} · {myLines.length} ช่อง</span>
              {lineDirty && <span className="rounded bg-blue-50 px-1.5 text-[11px] font-normal text-blue-700">แก้แล้ว</span>}
              <span className="flex-1" /><Icon name={linesOpen ? "chevron-up" : "chevron-down"} className="text-slate-400" />
            </button>
            {linesOpen && (
              <div className="space-y-2 border-t border-slate-100 p-2.5">
                {lf.length === 0 && <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">ยังไม่มีผลนับ</div>}
                {lf.map((x, i) => {
                  const l = myLines[i];
                  const setX = (p: Partial<LineForm>) => setLf((a) => a.map((y, j) => (j === i ? { ...y, ...p } : y)));
                  return (
                    <div key={x.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
                        <label className="block"><span className="text-[11px] text-slate-500">จำนวน</span>
                          <input inputMode="decimal" value={x.qty} disabled={locked} autoFocus={target.focus === "qty" && i === 0} onChange={(e) => setX({ qty: e.target.value })} className={`${inputCls} text-right tabular-nums`} /></label>
                        <label className="block"><span className="text-[11px] text-slate-500">ช่องเก็บ</span>
                          <input value={x.offMap ? "" : x.loc} disabled={locked || x.offMap} placeholder={x.offMap ? "ยังไม่มีบนผัง" : "เช่น A-2F-A-03-2-1"}
                            onChange={(e) => setX({ loc: e.target.value })} onBlur={() => setX({ loc: normBin(x.loc) ?? "" })} className={`${inputCls} font-mono`} /></label>
                        <div className="col-span-2 flex items-end gap-1 sm:col-span-1">
                          <button type="button" disabled={locked} onClick={() => setX({ offMap: !x.offMap })}
                            className={`h-9 rounded-lg border px-2 text-xs ${x.offMap ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>ยังไม่มีบนผัง</button>
                          {!locked && l && <button type="button" onClick={() => setDelLine(l)} title="ลบผลนับช่องนี้ (ย้อนกลับได้)" className="h-9 rounded-lg border border-slate-200 px-2 text-slate-400 hover:text-red-600"><Icon name="trash" /></button>}
                        </div>
                      </div>
                      {l && isGroupCode(l.location_code) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
                          <Icon name="alert-triangle" /> {tr(`ยังไม่ระบุช่อง (${binLabel(l.location_code)})`, `No bin yet (${binLabel(l.location_code)})`)}
                          {!locked && <button type="button" onClick={() => setSplitLine(l)} className="ml-auto h-7 rounded-md border border-amber-300 bg-white px-2 text-amber-900 hover:bg-amber-100"><Icon name="map-pin" /> {tr("จัดลงช่อง", "Assign to bins")}</button>}
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {NOTE_TAGS.map((t) => {
                          const on = x.tags.includes(t);
                          return (
                            <button key={t} type="button" disabled={locked} onClick={() => setX({ tags: on ? x.tags.filter((z) => z !== t) : [...x.tags, t] })}
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                              {on && <Icon name="check" />} {t}
                            </button>
                          );
                        })}
                        {x.tags.filter((t) => !(NOTE_TAGS as readonly string[]).includes(t)).map((t) => (
                          <span key={t} className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">{t}</span>
                        ))}
                        <input value={x.text} disabled={locked} placeholder="โน้ตเพิ่มเติม…" onChange={(e) => setX({ text: e.target.value })}
                          className="h-7 min-w-[8rem] flex-1 rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-blue-400" />
                      </div>
                    </div>
                  );
                })}
                {target.kind === "new" && !locked && myLines[0] && (
                  <button type="button" onClick={() => { onOpenInStation(myLines[0]); onClose(); }} className="h-8 rounded-lg border border-blue-200 bg-white px-3 text-xs text-blue-700 hover:bg-blue-50">
                    <Icon name="photo" /> เปิดในหน้านับ (เพิ่ม/ลบรูปสินค้าใหม่)
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ประวัติ */}
          <div className="rounded-lg border border-slate-200">
            <button type="button" onClick={() => setHistOpen((x) => !x)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700">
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
        </ProductFormModal>
      )}

      {splitLine && <CountSplitDialog line={splitLine} warehouseId={warehouseId} lines={lines} onClose={() => setSplitLine(null)} onDone={reloadAll} />}
      <ConfirmDialog open={!!delLine} onClose={() => setDelLine(null)} onConfirm={() => { if (delLine) void deleteLine(delLine); }}
        title="ลบผลนับช่องนี้?" message={`ผลนับ ${target.code} ที่ ${binLabel(delLine?.location_code)} จะถูกเอาออกจากรอบนี้ — กดย้อนกลับได้ทันทีหลังลบ`} confirmText="ลบ" variant="danger" />

      {syncOpen && (
        <CountMasterSyncDialog open items={[syncOpen]} countId={countId} names={names}
          onClose={() => { setSyncOpen(null); onClose(); }} onDone={reloadAll} />
      )}
    </>
  );
}

function showHist(v: unknown, field: string, names: { uoms: Map<string, string>; partners: Map<string, string> }): string {
  const known = EDIT_FIELDS.find((f) => f.key === field);
  if (known) return showValue(v, { key: known.key, ...names });
  if (field === "location_code") return v == null || v === "" ? "ยังไม่มีบนผัง" : String(v);
  return v == null || v === "" ? "—" : String(v);
}
