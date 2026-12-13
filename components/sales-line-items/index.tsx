"use client";

import { useState, type ReactNode } from "react";
import { SkuPicker } from "@/components/pickers";
import type { SkuPickerValue } from "@/components/pickers";
// หน่วยนับ = ทะเบียนหน่วยจริง (uoms — ตัวเดียวกับหน่วยของสินค้า) · เดิม UnitPicker อ่านตารางทดลอง 12 หน่วย เลือก หลา/Units/pcs. ไม่ได้ · ค่ายังเก็บเป็นชื่อหน่วยเหมือนเดิม
import { UomPicker } from "@/components/uom-picker";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";   // รูปย่อแบบเบา (ไม่ดึงตัวจัดการรูปทั้งก้อน)
import type { PickerDesignSheet } from "@/components/asset-picker/design-sheet-images-panel";
import { AssetPicker } from "@/components/asset-picker";
import { calculateDocument, type DocumentResult } from "@/lib/tax";
import { format as formatMoney, money } from "@/lib/money";
import { LineImportModal, type ImportedLine } from "@/components/line-import";

export type EditorLine = {
  tempId: string;
  product_id?: string | null;
  sku: string | null;
  product_name: string;
  image_url?: string | null;
  image_key?: string | null;
  qty: number;
  unit: string;
  unit_price: number;
  discount_type: "percent" | "amount";
  discount_value: number;
  tax_code?: string | null;
  /** สี/ตัวเลือก — พิมพ์ใต้ชื่อสินค้าบนเอกสาร (ใบเสนอราคาโชว์เป็น "สี/ตัวเลือก:") */
  note?: string;
  /** ผูกช่องรอบเสนอราคาของใบงานออกแบบ — ส่งต่อไว้ไม่ให้หลุดตอนบันทึก (ไม่แสดงบนจอ) */
  ds_quote_id?: string | null;
};

export type LineDraft = EditorLine;

/** แถวที่นำเข้าจากตาราง/Excel → รูปแบบบรรทัดของตัวแก้ไข */
export const toEditorLine = (r: ImportedLine): EditorLine => ({
  tempId: String(Math.random()).slice(2),
  product_id: r.product_id,
  sku: r.sku || null,
  product_name: r.product_name,
  image_url: null,
  image_key: null,
  qty: r.qty,
  unit: r.unit || "ชิ้น",
  unit_price: r.unit_price,
  discount_type: "percent",
  discount_value: r.discount_value,
  tax_code: null,
  note: r.note || undefined,
});

export const emptyLine = (): EditorLine => ({
  tempId: String(Math.random()).slice(2),
  product_id: null,
  sku: null,
  product_name: "",
  image_url: null,
  image_key: null,
  qty: 1,
  unit: "ชิ้น",
  unit_price: 0,
  discount_type: "percent",
  discount_value: 0,
  tax_code: null,
});

/**
 * รูปประกอบของบรรทัด — คลิกเพื่อแนบ/เปลี่ยนรูปจากคลังไฟล์กลาง (ติดไปกับใบพิมพ์คอลัมน์ "ภาพ")
 * ไม่แนบเอง = ใช้รูปของ SKU ที่ผูกไว้ตามเดิม
 */
function LineImagePick({ url, size, readonly, onPick, onClear, alt, designSheets }: {
  url: string | null; size: number; readonly?: boolean; alt?: string; designSheets?: PickerDesignSheet[];
  onPick: (r2Key: string, url: string | null) => void; onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block">
      <button type="button" disabled={readonly} onClick={() => setOpen(true)}
        title={readonly ? undefined : url ? "เปลี่ยนรูปประกอบ" : "แนบรูปประกอบ (จะติดไปกับใบพิมพ์)"}
        className={`block overflow-hidden rounded-lg border ${url ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50 text-slate-400"} ${readonly ? "" : "hover:border-violet-400"}`}
        style={{ width: size, height: size }}>
        {url ? <ImageThumbnail url={url} size={size} alt={alt} />
          : <span className="flex h-full w-full items-center justify-center text-[10px] leading-tight">＋<br />รูป</span>}
      </button>
      {url && !readonly && (
        <button type="button" onClick={onClear} title="เอารูปที่แนบออก"
          className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full border border-slate-200 bg-white text-[10px] leading-none text-slate-400 shadow hover:text-rose-500">x</button>
      )}
      {open && (
        <AssetPicker open onClose={() => setOpen(false)} typeFilter="image" title="เลือกรูปประกอบรายการ" designSheets={designSheets}
          onSelect={(assets) => { const a = assets[0]; if (a) onPick(a.r2_key, a.url ?? null); setOpen(false); }} />
      )}
    </div>
  );
}

const lineImageUrl = (line: Pick<EditorLine, "image_url" | "image_key">) => {
  if (line.image_url) return line.image_url;
  return line.image_key ? `/api/r2-image?key=${encodeURIComponent(line.image_key)}` : null;
};

export function calculateEditorTotals(
  lines: EditorLine[],
  opts: {
    vatRate: number;
    vatIncluded: boolean;
    whtRate: number;
    headerDiscountType: "percent" | "amount";
    headerDiscountValue: number;
    shippingFee: number;
  },
) {
  return calculateDocument({
    lines: lines
      .filter((l) => l.product_name.trim())
      .map((l) => ({
        qty: l.qty,
        unit_price: l.unit_price,
        discount: l.discount_value > 0
          ? { type: l.discount_type, value: l.discount_value }
          : undefined,
      })),
    header_discount: opts.headerDiscountValue > 0
      ? { type: opts.headerDiscountType, value: opts.headerDiscountValue }
      : undefined,
    shipping_fee: opts.shippingFee,
    tax: {
      vat_rate: opts.vatRate,
      vat_included: opts.vatIncluded,
      wht_rate: opts.whtRate,
    },
  });
}

/** คอลัมน์เสริมของ SOLineEditor โหมดตาราง (หน้าที่เรียกเก็บค่าเอง เช่น map tempId → ชุด) */
export type LineExtraColumn = {
  key: string;
  header: ReactNode;
  /** class ของ th/td เช่น "w-44" */
  className?: string;
  position?: "start" | "end";
  cell: (line: EditorLine, index: number) => ReactNode;
};

export function SOLineEditor({
  lines,
  onChange,
  readonly,
  layout = "card",
  onSaveMasterName,
  hidePrice = false,
  extraColumns = [],
  rowBelow,
  rowTone,
  imageDesignSheets,
}: {
  lines: EditorLine[];
  onChange: (lines: EditorLine[]) => void;
  readonly?: boolean;
  /** "card" (default) = การ์ดต่อรายการ · "table" = ตารางแก้ไขในแถว ·
   *  "compact" = ตารางแน่น 1 แถว/รายการ (ชื่อ/สี/หน่วย/ส่วนลดเป็นตัวหนังสือ · กดแถวเพื่อแก้สินค้า) — ใบสั่งขายใช้ */
  layout?: "card" | "card2" | "table" | "compact";
  /** ส่งมา = ป๊อปเลือกรูปของรายการมีแท็บ "ใบงานออกแบบ" (ใบที่ส่งมาขึ้นก่อน) — ใบเสนอราคาส่งใบงานที่ผูกไว้ */
  imageDesignSheets?: PickerDesignSheet[];
  /** ถ้าส่งมา = เปิดตัวเลือก "บันทึกเป็นชื่อสินค้าตัวจริงด้วย" (อัปเดต name_th ใน master) */
  onSaveMasterName?: (productId: string, name: string) => Promise<void>;
  /** ซ่อนคอลัมน์ราคา/ส่วนลด/รวม (โหมดตาราง) — เช่น ใบส่งสินค้าที่สนใจแค่จำนวน */
  hidePrice?: boolean;
  /** คอลัมน์เสริม (โหมดตาราง) — เช่น ติ๊กเลือก / "ชุด" ของใบสั่งขาย · start = หน้าสุด · end = ก่อนปุ่มลบ */
  extraColumns?: LineExtraColumn[];
  /** ของเสริมใต้ช่องสินค้าของแต่ละรายการ — เช่น ใบสั่งขาย "ผูก SKU" (lib/so-sku-link · 2026-11-19) */
  rowBelow?: (l: EditorLine, i: number) => ReactNode;
  /** สีพื้นแถว — "danger" = ต้องแก้ก่อนบันทึก (เช่น ยังไม่ผูก SKU) */
  rowTone?: (l: EditorLine) => "danger" | null;
}) {
  const [importOpen, setImportOpen] = useState(false);   // ป๊อป "ลงจากตาราง / Excel"
  // โหมด compact: แถวที่กำลังแก้สินค้า/สี (แถวอื่นเป็นตัวหนังสือ 1 บรรทัด)
  const [activeId, setActiveId] = useState<string | null>(null);

  const update = (i: number, patch: Partial<EditorLine>) => {
    onChange(lines.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  };
  const add = () => { const l = emptyLine(); onChange([...lines, l]); setActiveId(l.tempId); };
  const remove = (i: number) => onChange(lines.filter((_, idx) => idx !== i));

  // ---- แก้ชื่อสินค้าในแถว (เฉพาะใบนี้ + ตัวเลือกบันทึกเป็นชื่อตัวจริง) ----
  const [nameEdit, setNameEdit] = useState<{ id: string; text: string; saveMaster: boolean; saving: boolean } | null>(null);

  const startNameEdit = (l: EditorLine) =>
    setNameEdit({ id: l.tempId, text: l.product_name, saveMaster: false, saving: false });

  const commitNameEdit = async (i: number, l: EditorLine) => {
    if (!nameEdit) return;
    const newName = nameEdit.text.trim();
    if (!newName) return;
    if (nameEdit.saveMaster && onSaveMasterName && l.product_id) {
      setNameEdit({ ...nameEdit, saving: true });
      try { await onSaveMasterName(l.product_id, newName); }
      catch { setNameEdit({ ...nameEdit, saving: false }); return; }
    }
    update(i, { product_name: newName });
    setNameEdit(null);
  };

  const renderNameEditor = (l: EditorLine, i: number) => {
    if (nameEdit?.id !== l.tempId) return null;
    return (
      <div className="mt-1.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2">
        <input value={nameEdit.text} autoFocus disabled={nameEdit.saving}
          onChange={(e) => setNameEdit({ ...nameEdit, text: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void commitNameEdit(i, l); } if (e.key === "Escape") setNameEdit(null); }}
          placeholder="พิมพ์ชื่อสินค้า..."
          className="h-8 w-full rounded-md border border-slate-200 px-2 text-sm outline-none focus:border-blue-400" />
        {onSaveMasterName && l.product_id && (
          <label className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={nameEdit.saveMaster} disabled={nameEdit.saving}
              onChange={(e) => setNameEdit({ ...nameEdit, saveMaster: e.target.checked })}
              className="rounded border-slate-300" />
            บันทึกเป็นชื่อสินค้าตัวจริงด้วย <span className="text-slate-400">(มีผลทุกที่ที่ใช้สินค้านี้)</span>
          </label>
        )}
        <div className="mt-1.5 flex justify-end gap-1.5">
          <button type="button" onClick={() => setNameEdit(null)} disabled={nameEdit.saving}
            className="h-7 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
          <button type="button" onClick={() => void commitNameEdit(i, l)} disabled={nameEdit.saving || !nameEdit.text.trim()}
            className="h-7 rounded-md bg-blue-600 px-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {nameEdit.saving ? "กำลังบันทึก..." : "ใช้ชื่อนี้"}
          </button>
        </div>
      </div>
    );
  };

  /**
   * ช่อง "สี/ตัวเลือก" (เก็บในฟิลด์ note ของบรรทัด)
   * ข้อความนี้พิมพ์ใต้ชื่อสินค้าบนเอกสาร — ใบเสนอราคาขึ้นเป็น "สี/ตัวเลือก: …"
   * เลือก SKU แล้วระบบเติมค่าจากทะเบียนสินค้าให้ก่อน แก้ทับได้ (เช่น M → L)
   */
  const renderVariantField = (l: EditorLine, i: number, compact = false) => (
    <input
      value={l.note ?? ""}
      onChange={(e) => update(i, { note: e.target.value })}
      disabled={readonly}
      placeholder={compact ? "สี/ตัวเลือก (เช่น เขียว L)" : "เช่น เขียว L (10 cm.)"}
      title="สี/ตัวเลือก — จะพิมพ์ใต้ชื่อสินค้าบนเอกสาร"
      className={compact
        ? "mt-1 h-8 w-full rounded-md border border-slate-200 px-2 text-xs text-slate-700 outline-none focus:border-blue-400 disabled:bg-slate-50"
        : "h-9 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700 outline-none focus:border-blue-400 disabled:bg-slate-50"}
    />
  );

  const lineTotal = (l: EditorLine) => {
    const sub = l.qty * l.unit_price;
    const disc = l.discount_type === "percent"
      ? sub * (l.discount_value / 100)
      : l.discount_value;
    return Math.max(0, sub - disc);
  };

  /** เลือก SKU → เติมชื่อ/รูป/หน่วย/ราคา + สี/ตัวเลือกจากทะเบียนสินค้า (ไม่ทับค่าที่พิมพ์เอง) */
  const applyPick = (i: number, p: SkuPickerValue | null, current: EditorLine) => {
    if (!p) {
      update(i, { product_id: null, sku: null, product_name: "", image_url: null, image_key: null, note: "" });
      return;
    }
    update(i, {
      product_id: p.id, sku: p.code, product_name: p.name,
      image_url: p.image_url ?? null, image_key: p.image_key ?? null,
      unit_price: p.list_price ?? current.unit_price ?? 0,
      unit: p.uom_name ?? current.unit,
      note: current.note?.trim() ? current.note : (p.color ?? ""),
    });
  };

  const pickerValueOf = (l: EditorLine): SkuPickerValue | null =>
    l.product_name
      ? ({ id: l.product_id ?? "", code: l.sku ?? "", name: l.product_name,
           list_price: l.unit_price, uom_name: l.unit,
           image_url: lineImageUrl(l), image_key: l.image_key ?? null } satisfies SkuPickerValue)
      : null;

  // ===== โหมดตาราง (แก้ไขในแถว) =====
  const startCols = extraColumns.filter((c) => c.position === "start");
  const endCols = extraColumns.filter((c) => c.position !== "start");
  if (layout === "table" || layout === "compact") {
    const compact = layout === "compact";
    // compact: แถวที่ยังไม่มีสินค้า หรือกำลังแก้ = เต็มรูปแบบ · ที่เหลือ = ตัวหนังสือ (กดเพื่อแก้)
    const isFull = (l: EditorLine) => !compact || !readonly && (activeId === l.tempId || !l.product_name);
    const inputH = compact ? "h-8" : "h-9";
    const discText = (l: EditorLine) => !l.discount_value ? "—"
      : l.discount_type === "percent" ? `${l.discount_value}%` : `฿${formatMoney(money(l.discount_value))}`;
    return (
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-3 py-1.5">
          <h3 className="text-sm font-semibold text-slate-800">
            รายการสินค้า <span className="text-xs font-normal text-slate-400">({lines.length})</span>
          </h3>
          {!readonly && (
            <button type="button" onClick={add}
              className="h-8 shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
              + เพิ่มรายการ
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full ${hidePrice ? "min-w-[520px]" : "min-w-[860px]"} border-collapse text-sm`}>
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr className="border-b border-slate-200">
                {startCols.map((c) => <th key={c.key} className={`px-2 py-2 text-left font-semibold ${c.className ?? ""}`}>{c.header}</th>)}
                <th className="w-8 px-2 py-2 text-center font-semibold">#</th>
                <th className="min-w-[240px] px-2 py-2 text-left font-semibold">สินค้า</th>
                <th className={`${hidePrice ? "w-32" : "w-20"} px-2 py-2 text-right font-semibold`}>จำนวน</th>
                <th className="w-28 px-2 py-2 text-left font-semibold">หน่วย</th>
                {!hidePrice && <>
                  <th className="w-28 px-2 py-2 text-right font-semibold">ราคา/หน่วย</th>
                  <th className="w-36 px-2 py-2 text-left font-semibold">ส่วนลด</th>
                  <th className="w-28 px-2 py-2 text-right font-semibold">รวมก่อนภาษี</th>
                </>}
                {endCols.map((c) => <th key={c.key} className={`px-2 py-2 text-left font-semibold ${c.className ?? ""}`}>{c.header}</th>)}
                {!readonly && <th className="w-9 px-1 py-2"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((l, i) => (
                <tr key={l.tempId} className={`align-top ${rowTone?.(l) === "danger" ? "bg-rose-50/60" : compact && activeId === l.tempId ? "bg-blue-50/40" : ""}`}>
                  {startCols.map((c) => <td key={c.key} className={`px-2 ${compact ? "py-1.5" : "py-2"} ${c.className ?? ""}`}>{c.cell(l, i)}</td>)}
                  <td className={`px-2 ${compact ? "py-1.5" : "py-2"} text-center font-mono text-xs text-slate-400`}>{i + 1}</td>
                  <td className={`px-2 ${compact ? "py-1.5" : "py-2"}`}>
                    {!isFull(l) ? (
                      /* compact: 1 บรรทัด — กดเพื่อเปลี่ยนสินค้า/แก้สี-ตัวเลือก */
                      <button type="button" onClick={() => !readonly && setActiveId(l.tempId)} disabled={readonly}
                        title={readonly ? undefined : "กดเพื่อเปลี่ยนสินค้า / แก้สี-ตัวเลือก"}
                        className={`flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-left ${readonly ? "" : "hover:bg-slate-50"}`}>
                        {lineImageUrl(l)
                          ? <img src={lineImageUrl(l) ?? ""} alt="" className="h-7 w-7 shrink-0 rounded border border-slate-200 object-cover" />
                          : <span className="h-7 w-7 shrink-0 rounded border border-dashed border-slate-200 bg-slate-50" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm text-slate-800">{l.product_name}</span>
                          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-400">
                            {l.sku && <code className="shrink-0 font-mono text-orange-700">{l.sku}</code>}
                            {l.note && <span className="truncate">· {l.note}</span>}
                          </span>
                        </span>
                      </button>
                    ) : (
                    <div className="flex items-start gap-2">
                      <div className="pt-0.5"><LineImagePick url={lineImageUrl(l)} size={36} readonly={readonly} designSheets={imageDesignSheets} alt={l.product_name || "สินค้า"}
                        onPick={(k, u) => update(i, { image_key: k, image_url: u })} onClear={() => update(i, { image_key: null, image_url: null })} /></div>
                      <div className="min-w-0 flex-1">
                        <SkuPicker value={pickerValueOf(l)} onChange={(p) => applyPick(i, p, l)} disabled={readonly} placeholder="เลือก SKU / ชื่อสินค้า..." />
                        {(l.sku || l.product_name) && (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                            {l.sku && <code className="shrink-0 rounded bg-orange-50 px-1.5 py-0.5 font-mono text-orange-700">{l.sku}</code>}
                            <span className="truncate flex-1">{l.product_name}</span>
                            {!readonly && (
                              <button type="button" onClick={() => startNameEdit(l)} title="แก้ชื่อสินค้า"
                                className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600">✏️</button>
                            )}
                          </div>
                        )}
                        {renderNameEditor(l, i)}
                        {renderVariantField(l, i, true)}
                        {compact && l.product_name && (
                          <button type="button" onClick={() => setActiveId(null)}
                            className="mt-1 text-[11px] text-blue-600 hover:underline">เสร็จ — ย่อแถวนี้</button>
                        )}
                      </div>
                    </div>
                    )}
                    {rowBelow?.(l, i)}
                  </td>
                  <td className={`px-2 ${compact ? "py-1.5" : "py-2"}`}>
                    <input type="number" value={l.qty} disabled={readonly}
                      onChange={(e) => update(i, { qty: parseFloat(e.target.value) || 0 })}
                      className={`${inputH} w-full rounded-lg border border-slate-200 px-2 text-right text-sm tabular-nums disabled:bg-slate-50`} />
                  </td>
                  <td className={`px-2 ${compact ? "py-1.5" : "py-2"}`}>
                    {isFull(l) ? (
                      <UomPicker value={l.unit || null} onChange={(u) => update(i, { unit: u ?? "ชิ้น" })} disabled={readonly} />
                    ) : <span className="inline-block pt-1.5 text-sm text-slate-600">{l.unit || "—"}</span>}
                  </td>
                  {!hidePrice && <>
                    <td className={`px-2 ${compact ? "py-1.5" : "py-2"}`}>
                      <input type="number" value={l.unit_price} disabled={readonly}
                        onChange={(e) => update(i, { unit_price: parseFloat(e.target.value) || 0 })}
                        className={`${inputH} w-full rounded-lg border border-slate-200 px-2 text-right text-sm tabular-nums disabled:bg-slate-50`} />
                    </td>
                    <td className={`px-2 ${compact ? "py-1.5" : "py-2"}`}>
                      {!isFull(l) ? (
                        <button type="button" onClick={() => !readonly && setActiveId(l.tempId)} disabled={readonly}
                          title={readonly ? undefined : "กดเพื่อแก้ส่วนลด"}
                          className="pt-1.5 text-sm tabular-nums text-slate-600 hover:text-blue-600">{discText(l)}</button>
                      ) : (
                      <div className="flex gap-1">
                        <input type="number" value={l.discount_value} disabled={readonly}
                          onChange={(e) => update(i, { discount_value: parseFloat(e.target.value) || 0 })}
                          className="h-9 w-16 rounded-lg border border-slate-200 px-2 text-right text-sm tabular-nums disabled:bg-slate-50" />
                        <select value={l.discount_type} disabled={readonly}
                          onChange={(e) => update(i, { discount_type: e.target.value as "percent" | "amount" })}
                          className="h-9 w-14 rounded-lg border border-slate-200 bg-white px-1 text-sm disabled:bg-slate-50">
                          <option value="percent">%</option>
                          <option value="amount">฿</option>
                        </select>
                      </div>
                      )}
                    </td>
                    <td className={`px-2 ${compact ? "pt-2.5 pb-1.5" : "py-2"} text-right font-mono text-sm font-semibold tabular-nums text-slate-900`}>
                      {formatMoney(money(lineTotal(l)))}
                    </td>
                  </>}
                  {endCols.map((c) => <td key={c.key} className={`px-2 ${compact ? "py-1.5" : "py-2"} ${c.className ?? ""}`}>{c.cell(l, i)}</td>)}
                  {!readonly && (
                    <td className={`px-1 ${compact ? "py-1.5" : "py-2"} text-center`}>
                      <button type="button" onClick={() => remove(i)} aria-label="ลบรายการ"
                        className="h-8 w-8 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500">x</button>
                    </td>
                  )}
                </tr>
              ))}
              {lines.length === 0 && (
                <tr><td colSpan={(hidePrice ? 4 : 7) + (readonly ? 0 : 1) + extraColumns.length} className="px-4 py-8 text-center text-sm text-slate-400">
                  {readonly ? "ไม่มีรายการสินค้า" : 'กด "+ เพิ่มรายการ" เพื่อเริ่มเลือกสินค้า'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">
            รายการสินค้า <span className="text-xs font-normal text-slate-400">({lines.length})</span>
          </h3>
          <p className={`mt-0.5 text-[11px] leading-4 text-slate-400 ${layout === "card2" ? "hidden sm:block" : ""}`}>
            เลือก SKU แล้วระบบจะดึงรูป หน่วย และราคาขายมาให้ แก้จำนวน/ราคาได้ในแถวนี้
          </p>
        </div>
        {!readonly && (
          <div className="flex shrink-0 gap-2">
            {/* ลงรายการทีละหลายตัวจากตาราง/Excel (ของกลาง) */}
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              title="โหลดแม่แบบ Excel ไปกรอก แล้วโยนกลับเข้ามา หรือคัดลอกจากชีตมาวาง"
              className="h-9 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100"
            >
              📋 ลงจากตาราง / Excel
            </button>
            <button
              type="button"
              onClick={add}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              + เพิ่มรายการ
            </button>
          </div>
        )}
      </div>

      {importOpen && (
        <LineImportModal
          open onClose={() => setImportOpen(false)}
          onConfirm={(imported) => {
            // ต่อท้ายรายการเดิม — ทิ้งแถวว่างที่ยังไม่ได้เลือกสินค้าออก
            const kept = lines.filter((l) => l.product_name.trim() || l.sku);
            onChange([...kept, ...imported.map(toEditorLine)]);
            setImportOpen(false);
          }}
        />
      )}

      <div className={`${layout === "card2" ? "space-y-1.5 p-2" : "space-y-3 p-3"} bg-slate-50/40`}>
        {lines.map((l, i) => {
          const hasDiscount = l.discount_value > 0;
          const pickerValue = l.product_name
            ? ({
                id: l.product_id ?? "",
                code: l.sku ?? "",
                name: l.product_name,
                list_price: l.unit_price,
                uom_name: l.unit,
                image_url: lineImageUrl(l),
                image_key: l.image_key ?? null,
              } satisfies SkuPickerValue)
            : null;

          if (layout === "card2") {
            const inp = "h-8 w-full rounded-md border border-slate-200 px-2 text-right text-sm tabular-nums disabled:bg-slate-50";
            return (
              <article key={l.tempId} className={`rounded-lg border bg-white px-2.5 py-2 ${rowTone?.(l) === "danger" ? "border-rose-300 bg-rose-50/40" : "border-slate-200"}`}>
                <div className="flex items-start gap-2">
                  <div className="w-5 shrink-0 pt-2 text-center font-mono text-[11px] text-slate-400">{i + 1}</div>
                  <LineImagePick url={lineImageUrl(l)} size={40} readonly={readonly} designSheets={imageDesignSheets} alt={l.product_name || "สินค้า"}
                    onPick={(k, u) => update(i, { image_key: k, image_url: u })} onClear={() => update(i, { image_key: null, image_url: null })} />
                  <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_200px]">
                    <div className="min-w-0">
                      <SkuPicker value={pickerValue} onChange={(p: SkuPickerValue | null) => applyPick(i, p, l)} disabled={readonly} placeholder="เลือก SKU / ชื่อสินค้า..." />
                      {renderNameEditor(l, i)}
                      {rowBelow?.(l, i)}
                    </div>
                    <div className="flex min-w-0 items-center gap-1">
                      <div className="min-w-0 flex-1">{renderVariantField(l, i, true)}</div>
                      {!readonly && l.product_name && <button type="button" onClick={() => startNameEdit(l)} title="แก้ชื่อสินค้า (ที่พิมพ์บนเอกสาร)" className="shrink-0 rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600">✏️</button>}
                    </div>
                  </div>
                  {!readonly && (
                    <button type="button" onClick={() => remove(i)} aria-label="ลบรายการ"
                      className="h-8 w-8 shrink-0 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500">x</button>
                  )}
                </div>
                <div className="mt-1.5 grid grid-cols-3 items-center gap-1.5 sm:grid-cols-[76px_130px_110px_minmax(130px,1fr)_auto] sm:pl-[76px]">
                  <label className="min-w-0"><span className="sr-only">จำนวน</span>
                    <input type="number" value={l.qty} title="จำนวน" disabled={readonly} onChange={(e) => update(i, { qty: parseFloat(e.target.value) || 0 })} className={inp} /></label>
                  <div className="min-w-0"><UomPicker value={l.unit || null} onChange={(u) => update(i, { unit: u ?? "ชิ้น" })} disabled={readonly} /></div>
                  <label className="min-w-0"><span className="sr-only">ราคา/หน่วย</span>
                    <input type="number" value={l.unit_price} title="ราคา/หน่วย" disabled={readonly} onChange={(e) => update(i, { unit_price: parseFloat(e.target.value) || 0 })} className={inp} /></label>
                  <div className="col-span-2 flex min-w-0 items-center gap-1 sm:col-span-1">
                    <span className="shrink-0 text-[11px] text-slate-400">ลด</span>
                    <input type="number" value={l.discount_value || ""} placeholder="0" title="ส่วนลด" disabled={readonly}
                      onChange={(e) => update(i, { discount_value: parseFloat(e.target.value) || 0 })} className={`${inp} min-w-0`} />
                    <select value={l.discount_type} disabled={readonly} onChange={(e) => update(i, { discount_type: e.target.value as "percent" | "amount" })}
                      className="h-8 shrink-0 rounded-md border border-slate-200 bg-white px-1 text-xs disabled:bg-slate-50">
                      <option value="percent">%</option><option value="amount">บาท</option>
                    </select>
                  </div>
                  <div className="text-right font-mono text-sm font-semibold tabular-nums text-slate-900" title="รวมก่อนภาษี">{formatMoney(money(lineTotal(l)))}</div>
                </div>
              </article>
            );
          }
          return (
            <article key={l.tempId} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="grid grid-cols-[28px_64px_minmax(0,1fr)_auto] items-start gap-3">
                <div className="pt-3 text-center font-mono text-xs text-slate-400">{i + 1}</div>
                <div className="pt-1">
                  <LineImagePick url={lineImageUrl(l)} size={56} readonly={readonly} designSheets={imageDesignSheets} alt={l.product_name || "สินค้า"}
                    onPick={(k, u) => update(i, { image_key: k, image_url: u })} onClear={() => update(i, { image_key: null, image_url: null })} />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-medium text-slate-500">สินค้า</label>
                  <SkuPicker
                    value={pickerValue}
                    onChange={(p: SkuPickerValue | null) => applyPick(i, p, l)}
                    disabled={readonly}
                    placeholder="เลือก SKU / ชื่อสินค้า..."
                  />
                  {(l.sku || l.product_name) && (
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                      {l.sku && <code className="shrink-0 rounded bg-orange-50 px-1.5 py-0.5 font-mono text-orange-700">{l.sku}</code>}
                      <span className="truncate flex-1">{l.product_name}</span>
                      {!readonly && (
                        <button type="button" onClick={() => startNameEdit(l)} title="แก้ชื่อสินค้า"
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600">✏️</button>
                      )}
                    </div>
                  )}
                  {renderNameEditor(l, i)}
                  {rowBelow?.(l, i)}

                  {/* สี/ตัวเลือก — พิมพ์ใต้ชื่อสินค้าบนเอกสาร (เลือก SKU แล้วเติมให้ก่อน แก้ทับได้) */}
                  <div className="mt-2">
                    <label className="mb-1 block text-xs font-medium text-slate-500">
                      สี/ตัวเลือก <span className="font-normal text-slate-400">(พิมพ์ใต้ชื่อสินค้าบนเอกสาร)</span>
                    </label>
                    {renderVariantField(l, i)}
                  </div>
                </div>
                {!readonly && (
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="mt-7 h-8 w-8 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500"
                    aria-label="ลบรายการ"
                  >
                    x
                  </button>
                )}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 md:grid-cols-[96px_150px_130px_minmax(160px,1fr)_150px]">
                <Field label="จำนวน">
                  <input
                    type="number"
                    value={l.qty}
                    onChange={(e) => update(i, { qty: parseFloat(e.target.value) || 0 })}
                    disabled={readonly}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-right text-sm tabular-nums disabled:bg-slate-50"
                  />
                </Field>

                <Field label="หน่วย">
                  <UomPicker value={l.unit || null} onChange={(u) => update(i, { unit: u ?? "ชิ้น" })} disabled={readonly} />
                </Field>

                <Field label="ราคา/หน่วย">
                  <input
                    type="number"
                    value={l.unit_price}
                    onChange={(e) => update(i, { unit_price: parseFloat(e.target.value) || 0 })}
                    disabled={readonly}
                    className="h-10 w-full rounded-lg border border-slate-200 px-3 text-right text-sm tabular-nums disabled:bg-slate-50"
                  />
                </Field>

                <Field label="ส่วนลด">
                  <div className="flex min-h-10 flex-wrap items-center gap-2">
                    <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={hasDiscount}
                        onChange={(e) => update(i, e.target.checked ? { discount_value: l.discount_value || 1 } : { discount_value: 0 })}
                        disabled={readonly}
                        className="rounded border-slate-300"
                      />
                      มีส่วนลด
                    </label>
                    {hasDiscount && (
                      <div className="grid grid-cols-[minmax(76px,1fr)_58px] gap-1">
                        <input
                          type="number"
                          value={l.discount_value}
                          onChange={(e) => update(i, { discount_value: parseFloat(e.target.value) || 0 })}
                          disabled={readonly}
                          className="h-9 rounded-lg border border-slate-200 px-2 text-right text-sm tabular-nums disabled:bg-slate-50"
                        />
                        <select
                          value={l.discount_type}
                          onChange={(e) => update(i, { discount_type: e.target.value as "percent" | "amount" })}
                          disabled={readonly}
                          className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm disabled:bg-slate-50"
                        >
                          <option value="percent">%</option>
                          <option value="amount">บาท</option>
                        </select>
                      </div>
                    )}
                  </div>
                </Field>

                <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2 text-right md:col-span-1">
                  <div className="text-[11px] font-medium text-slate-400">รวมก่อนภาษี</div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900">
                    {formatMoney(money(lineTotal(l)))}
                  </div>
                </div>
              </div>
            </article>
          );
        })}

        {lines.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-400">
            {readonly ? "ไม่มีรายการสินค้า" : 'กด "+ เพิ่มรายการ" เพื่อเริ่มเลือกสินค้า'}
          </div>
        )}
      </div>
    </section>
  );
}

const compactLineTotal = (line: EditorLine) => {
  const subtotal = Number(line.qty ?? 0) * Number(line.unit_price ?? 0);
  const discount = Number(line.discount_value ?? 0) <= 0
    ? 0
    : line.discount_type === "percent"
      ? subtotal * (Number(line.discount_value ?? 0) / 100)
      : Number(line.discount_value ?? 0);
  return Math.max(0, subtotal - discount);
};

const compactDiscountLabel = (line: EditorLine) => {
  const value = Number(line.discount_value ?? 0);
  if (value <= 0) return "-";
  return line.discount_type === "percent"
    ? `${value.toLocaleString("th-TH")}%`
    : formatMoney(money(value));
};

export function SalesLineCompactTable({
  lines,
  maxHeight = 360,
}: {
  lines: EditorLine[];
  maxHeight?: number;
}) {
  const total = lines.reduce((sum, line) => sum + compactLineTotal(line), 0);

  if (lines.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-400">
        ไม่มีรายการสินค้า
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="overflow-auto" style={{ maxHeight }}>
        <table className="min-w-[960px] w-full text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr className="border-b border-slate-200">
              <th className="w-12 px-3 py-2 text-center font-semibold">#</th>
              <th className="w-16 px-2 py-2 text-left font-semibold">รูป</th>
              <th className="min-w-[320px] px-3 py-2 text-left font-semibold">สินค้า</th>
              <th className="w-24 px-3 py-2 text-right font-semibold">จำนวน</th>
              <th className="w-24 px-3 py-2 text-left font-semibold">หน่วย</th>
              <th className="w-32 px-3 py-2 text-right font-semibold">ราคา/หน่วย</th>
              <th className="w-28 px-3 py-2 text-right font-semibold">ส่วนลด</th>
              <th className="w-36 px-3 py-2 text-right font-semibold">รวม</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((line, index) => (
              <tr key={line.tempId} className="bg-white hover:bg-slate-50/80">
                <td className="px-3 py-2 text-center font-mono text-xs text-slate-400">{index + 1}</td>
                <td className="px-2 py-2">
                  <ImageThumbnail url={lineImageUrl(line)} size={44} alt={line.product_name || "สินค้า"} />
                </td>
                <td className="px-3 py-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="truncate font-medium text-slate-800">{line.product_name || "-"}</div>
                    <div className="flex min-w-0 items-center gap-2 text-[11px] text-slate-400">
                      {line.sku ? (
                        <code className="shrink-0 rounded bg-orange-50 px-1.5 py-0.5 font-mono text-orange-700">
                          {line.sku}
                        </code>
                      ) : (
                        <span className="shrink-0">ไม่มี SKU</span>
                      )}
                      {line.note ? <span className="truncate">{line.note}</span> : null}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                  {Number(line.qty ?? 0).toLocaleString("th-TH")}
                </td>
                <td className="px-3 py-2 text-slate-600">{line.unit || "-"}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                  {formatMoney(money(Number(line.unit_price ?? 0)))}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">
                  {compactDiscountLabel(line)}
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                  {formatMoney(money(compactLineTotal(line)))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 bg-slate-50">
            <tr className="border-t border-slate-200">
              <td colSpan={7} className="px-3 py-2 text-right text-xs font-semibold text-slate-600">
                รวมรายการสินค้า
              </td>
              <td className="px-3 py-2 text-right font-mono text-sm font-semibold tabular-nums text-slate-900">
                {formatMoney(money(total))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-500">
        {label}{hint && <span className="ml-1 font-normal text-slate-400">({hint})</span>}
      </span>
      {children}
    </label>
  );
}

export function SalesTotalsPreview({
  result,
  payerLabel = "ลูกค้าจ่ายจริง",
}: {
  result: DocumentResult;
  payerLabel?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700">สรุปรวม</span>
        <span className="text-[11px] text-slate-400">คำนวณจากรายการด้านบนทันที</span>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
        <PreviewRow label="ยอดก่อนลด" value={formatMoney(result.subtotal)} />
        <PreviewRow label="ลดรายบรรทัด" value={formatMoney(result.total_line_discount)} />
        <PreviewRow label="ลดท้ายบิล" value={formatMoney(result.header_discount)} />
        <PreviewRow label="ค่าจัดส่ง" value={formatMoney(result.shipping)} />
        <PreviewRow label="ฐานภาษี" value={formatMoney(result.taxable)} />
        <PreviewRow label="VAT" value={formatMoney(result.total_vat)} />
        <PreviewRow label="WHT" value={formatMoney(result.total_wht)} />
        <PreviewRow label="รวมทั้งสิ้น" value={formatMoney(result.grand_total)} strong />
        <PreviewRow label={payerLabel} value={formatMoney(result.amount_due)} strong accent />
      </div>
    </div>
  );
}

function PreviewRow({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? "font-semibold" : ""}`}>
      <span className={accent ? "text-emerald-700" : "text-slate-500"}>{label}</span>
      <span className={`font-mono tabular-nums ${accent ? "text-emerald-700" : strong ? "text-blue-700" : "text-slate-800"}`}>{value}</span>
    </div>
  );
}

// ── ภาษีขาย: มี VAT / ไม่มี VAT (ของกลาง) ──
// ผู้ออกบิลที่ไม่ได้จด VAT (companies.vat_registered = false) → ล็อก "ไม่มี VAT" ให้เลย กันลืม
// ใช้ที่: ใบสั่งขาย (/sales/orders) · ป๊อปลงออเดอร์หลายรายการ (components/order-batch-entry)
export const DEFAULT_VAT_RATE = 7;

/** อัตรา VAT ตั้งต้นตามผู้ออกบิล — ไม่ได้จด VAT = 0 · นอกนั้น 7% */
export function vatRateForCompany(company?: { vat_registered?: boolean | null } | null): number {
  return company?.vat_registered === false ? 0 : DEFAULT_VAT_RATE;
}

export function VatModeToggle({
  rate,
  included,
  onChange,
  companyNoVat = false,
  disabled = false,
}: {
  rate: number;
  included: boolean;
  onChange: (v: { rate: number; included: boolean }) => void;
  /** ผู้ออกบิลไม่ได้จด VAT → กด "มี VAT" ไม่ได้ */
  companyNoVat?: boolean;
  disabled?: boolean;
}) {
  const on = rate > 0;
  return (
    <div>
      <span className="text-[11px] text-slate-500">ภาษีขาย{companyNoVat && <span className="ml-1 text-slate-400">(บริษัทนี้ไม่ได้จด VAT)</span>}</span>
      <div className="mt-0.5 flex flex-wrap items-center gap-3">
        <div className="inline-flex h-9 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs">
          {[
            { v: true, label: `มี VAT ${on ? rate : DEFAULT_VAT_RATE}%` },
            { v: false, label: "ไม่มี VAT" },
          ].map((opt) => (
            <button key={String(opt.v)} type="button" disabled={disabled || (companyNoVat && opt.v)}
              onClick={() => onChange({ rate: opt.v ? (rate || DEFAULT_VAT_RATE) : 0, included: opt.v ? included : false })}
              className={`rounded-md px-3 font-medium transition disabled:opacity-40 ${on === opt.v ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
              {opt.label}
            </button>
          ))}
        </div>
        {on && (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={included} disabled={disabled} onChange={(e) => onChange({ rate, included: e.target.checked })} className="h-4 w-4 accent-blue-600" />
            ราคารวม VAT แล้ว
          </label>
        )}
      </div>
    </div>
  );
}
