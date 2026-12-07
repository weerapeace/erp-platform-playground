"use client";
/**
 * ป๊อปแก้ข้อมูลไฟล์ Vector — ชื่อ · แท็ก · แบรนด์ · ใบสั่งขาย · ลูกค้า · Design sheet · SKU · โน้ต
 * ของกลางที่ใช้: ERPModal (ถามก่อนปิดถ้ายังไม่บันทึก) · SoOrderPicker · CustomerPicker · SkuPicker · DesignSheetPickerModal · BrandSelect
 * บันทึกผ่าน PATCH /api/vector-files/[id] (ลง audit พร้อมค่าก่อน/หลัง) · หลังบันทึกมีปุ่ม "ย้อนกลับ" คืนค่าเดิม
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { BrandSelect } from "@/components/brand-select";
import { CustomerPicker, SoOrderPicker, type CustomerPickerValue, type SoOrderPickerValue } from "@/components/pickers/master";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { DesignSheetPickerModal } from "@/components/design-sheet-picker";
import { cleanTags, extOf, type VectorFileRow } from "@/lib/vector-editor/shared";
import { loadVectorBrands, updateVectorFile } from "@/lib/vector-editor/client";

type Form = {
  name: string; tags: string; note: string; brand_id: string;
  so: SoOrderPickerValue | null; customer: CustomerPickerValue | null;
  sheet: { id: string; code: string; name: string } | null; sku: SkuPickerValue | null;
};

const toForm = (r: VectorFileRow): Form => ({
  name: r.name.replace(/\.[^.]+$/, ""),
  tags: (r.tags ?? []).join(", "),
  note: r.note ?? "",
  brand_id: r.brand_id ?? "",
  so: r.so_order_id ? { id: r.so_order_id, code: r.order_no, name: r.customer_name ?? "" } : null,
  customer: r.customer_id ? { id: r.customer_id, code: null, name: r.customer_name ?? "" } : null,
  sheet: r.design_sheet_id ? { id: r.design_sheet_id, code: r.design_sheet_code ?? "", name: r.design_sheet_name ?? "" } : null,
  sku: r.sku_id ? { id: r.sku_id, code: r.sku_code ?? "", name: r.sku_code ?? "" } : null,
});

/** ค่าที่ส่งไป PATCH จากฟอร์ม */
const toPatch = (f: Form, ext: string) => ({
  name: `${f.name.trim()}${ext ? `.${ext}` : ""}`,
  tags: cleanTags(f.tags.split(",")),
  note: f.note.trim() || null,
  brand_id: f.brand_id || null,
  so_order_id: f.so?.id ?? null,
  customer_id: f.customer?.id ?? null,
  design_sheet_id: f.sheet?.id ?? null,
  sku_id: f.sku?.id ?? null,
});

export function VectorEditModal({ row, open, onClose, onSaved }: {
  row: VectorFileRow | null;
  open: boolean;
  onClose: () => void;
  onSaved: (row: VectorFileRow) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => { void loadVectorBrands().then(setBrands); }, []);
  useEffect(() => { if (open && row) setForm(toForm(row)); }, [open, row]);

  const ext = row ? extOf(row.name) : "";
  const initial = useMemo(() => (row ? JSON.stringify(toPatch(toForm(row), extOf(row.name))) : ""), [row]);
  const dirty = !!form && !!row && JSON.stringify(toPatch(form, ext)) !== initial;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  const save = async () => {
    if (!row || !form || saving) return;
    if (!form.name.trim()) { toast.error(t("ใส่ชื่อไฟล์ก่อน", "Enter a file name")); return; }
    setSaving(true);
    try {
      const before = toPatch(toForm(row), ext);
      const saved = await updateVectorFile(row.id, toPatch(form, ext));
      onSaved(saved);
      onClose();
      toast.undo(t("บันทึกข้อมูลไฟล์แล้ว", "File details saved"), async () => {
        try { onSaved(await updateVectorFile(row.id, before)); toast.success(t("คืนค่าเดิมแล้ว", "Reverted")); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const label = "block text-xs font-medium text-slate-600 mb-1";
  const input = "w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200";
  return (
    <>
      <ERPModal
        open={open && !!form}
        onClose={onClose}
        title={t("แก้ข้อมูลไฟล์", "Edit file details")}
        size="md"
        hasUnsavedChanges={dirty}
        loading={saving}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void save()} disabled={!dirty || saving}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
              {saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}
            </button>
          </div>
        }
      >
        {form && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={label}>{t("ชื่อไฟล์", "File name")}</label>
              <div className="flex items-center gap-1">
                <input className={input} value={form.name} onChange={(e) => set("name", e.target.value)} />
                {ext && <span className="text-sm text-slate-500">.{ext}</span>}
              </div>
            </div>
            <div>
              <label className={label}>{t("ใบสั่งขาย", "Sales order")}</label>
              <SoOrderPicker value={form.so} onChange={(v) => {
                set("so", v);
                // เลือกใบสั่งขาย → เติมลูกค้าให้ถ้ายังว่าง
                if (v?.customer_id && !form.customer) set("customer", { id: String(v.customer_id), code: null, name: v.name });
              }} disableCreate />
            </div>
            <div>
              <label className={label}>{t("ลูกค้า", "Customer")}</label>
              <CustomerPicker value={form.customer} onChange={(v) => set("customer", v)} disableCreate />
            </div>
            <div>
              <label className={label}>{t("แบรนด์", "Brand")}</label>
              <BrandSelect brands={brands} value={form.brand_id} onChange={(v) => set("brand_id", v)} emptyLabel={t("— ไม่ระบุ —", "— none —")} className={input} />
            </div>
            <div>
              <label className={label}>SKU</label>
              <SkuPicker value={form.sku} onChange={(v) => set("sku", v)} />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>Design sheet</label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setSheetOpen(true)} className={`${input} text-left truncate`}>
                  {form.sheet ? `${form.sheet.code} · ${form.sheet.name}` : <span className="text-slate-400">{t("เลือก Design sheet…", "Pick a design sheet…")}</span>}
                </button>
                {form.sheet && (
                  <button type="button" onClick={() => set("sheet", null)} className="shrink-0 text-xs text-slate-500 hover:text-red-600">{t("เอาออก", "Clear")}</button>
                )}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={label}>{t("แท็ก (คั่นด้วยจุลภาค)", "Tags (comma separated)")}</label>
              <input className={input} value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder={t("เช่น โลโก้, ปัก, ด่วน", "e.g. logo, embroidery, urgent")} />
            </div>
            <div className="sm:col-span-2">
              <label className={label}>{t("โน้ต", "Note")}</label>
              <textarea className={input} rows={3} value={form.note} onChange={(e) => set("note", e.target.value)} />
            </div>
          </div>
        )}
      </ERPModal>
      <DesignSheetPickerModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onConfirm={(s) => { set("sheet", { id: s.id, code: s.code, name: s.name }); setSheetOpen(false); }}
        title={t("เลือก Design sheet ที่ผูกกับไฟล์นี้", "Pick the design sheet for this file")}
      />
    </>
  );
}
