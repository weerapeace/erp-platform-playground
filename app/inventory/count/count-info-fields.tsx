"use client";

/**
 * ช่องกรอกในแถบข้อมูลสินค้า (หน้านับ) — แยกไฟล์ให้โหลดตอนกางแถบเท่านั้น
 * (ตัวเลือกร้าน/หน่วย + ชุดรูปถ่าย/แนบรูป หนัก → ไม่ต้องโหลดตอนเปิดหน้านับ)
 * ค่า/กติกาอยู่ count-info-strip.tsx
 */
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { UomPicker } from "@/components/uom-picker";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { PhotoCapture } from "@/components/photo-capture";
import { CURRENCIES, type EditFieldKey, type SkuMaster } from "@/lib/count-item-edit";
import { fillTone, type FillField, type FillRules } from "@/lib/stock-count-fill-rules";
import { skuPresence, toneCls, uploadCountPhotos, type StripValue } from "./count-info-strip";

const img = (key: string, w = 120) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;

/* ── แถวรูป ── */
export function PhotoRow({ existing, existingCount = 0, added, primary, onAdd, onPrimary, onRemoveAdded, uploading, tone, disabled }: {
  existing: { key: string; id: string }[];
  /** มีรูปเดิมที่ไม่ได้โชว์อีกกี่รูป (SKU หลัก) */
  existingCount?: number;
  added: { key: string }[];
  primary: string | null;
  onAdd: (files: File[]) => void;
  onPrimary: (id: string) => void;
  onRemoveAdded: (key: string) => void;
  uploading: number;
  tone: "red" | "amber" | null;
  disabled?: boolean;
}) {
  const cell = "relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2";
  return (
    <div className={`rounded-lg border border-dashed p-2 ${tone === "red" ? "border-red-400 bg-red-50/40" : tone === "amber" ? "border-amber-400 bg-amber-50/40" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {existing.map((p) => (
          <div key={p.id} className={`${cell} ${primary === p.id ? "border-blue-500" : "border-transparent"}`}>
            <img src={img(p.key)} alt="" className="h-full w-full object-cover" />
          </div>
        ))}
        {existingCount > existing.length && <span className="text-xs text-slate-500">+{existingCount - existing.length} รูปเดิม</span>}
        {added.map((a) => {
          const id = `k:${a.key}`;
          return (
            <div key={a.key} className={`${cell} ${primary === id ? "border-blue-500" : "border-transparent"}`}>
              <img src={img(a.key)} alt="" className="h-full w-full object-cover" />
              <button type="button" disabled={disabled} onClick={() => onPrimary(id)} title="ตั้งเป็นรูปหลัก" className="absolute left-0.5 top-0.5 rounded bg-white/90 px-0.5 text-[10px]">
                <Icon name="star" className={primary === id ? "text-amber-500" : "text-slate-400"} />
              </button>
              <button type="button" disabled={disabled} onClick={() => onRemoveAdded(a.key)} title="เอารูปนี้ออก" className="absolute right-0.5 top-0.5 rounded bg-white/90 px-0.5 text-[10px] text-slate-600"><Icon name="x" /></button>
            </div>
          );
        })}
        {uploading > 0 && <div className={`${cell} grid place-items-center border-transparent bg-slate-100 text-[10px] text-slate-500`}>กำลังส่ง…</div>}
        {!disabled && (
          <label className="flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-500 hover:bg-slate-50">
            <Icon name="photo-plus" size="1.2em" /> รูป
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onAdd(fs); }} />
          </label>
        )}
        {!disabled && <PhotoCapture onFiles={(fs) => onAdd(fs)} maxSide={1600} size="sm" />}
      </div>
    </div>
  );
}

function Field({ label, tone, children, className = "" }: { label: ReactNode; tone?: "red" | "amber" | null; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="flex items-center gap-1 text-[11px] text-slate-500">{label}
        {tone === "red" && <span className="rounded bg-red-50 px-1 text-[10px] text-red-600">ต้องมี</span>}
        {tone === "amber" && <span className="rounded bg-amber-50 px-1 text-[10px] text-amber-700">ควรมี</span>}
      </span>
      <div className="mt-0.5">{children}</div>
    </label>
  );
}

/* ── ฟอร์มในแถบ (SKU เดิม) ── */
export function SkuStripFields({ master, value, onChange, rules, disabled, onUploadError }: {
  master: SkuMaster;
  value: StripValue;
  onChange: (fn: (v: StripValue) => StripValue) => void;
  rules: FillRules;
  disabled?: boolean;
  onUploadError?: (msg: string) => void;
}) {
  const [suppliers] = usePartnerSuppliers(true);
  const has = skuPresence(master, value);
  const tone = (f: FillField) => fillTone(f, has[f] !== false, rules);
  const setF = (k: EditFieldKey) => (v: string) => onChange((x) => ({ ...x, form: { ...x.form, [k]: v } }));
  const inp = (t: "red" | "amber" | null = null) => `h-9 w-full rounded-lg border px-2.5 text-sm outline-none focus:border-blue-400 disabled:bg-slate-50 disabled:text-slate-500 ${toneCls(t)}`;
  const cover = master.cover_image_r2_key ? [{ key: master.cover_image_r2_key, id: "cover" }] : [];

  const add = async (files: File[]) => {
    onChange((x) => ({ ...x, uploading: x.uploading + files.length }));
    const { keys, errors } = await uploadCountPhotos(files);
    onChange((x) => ({
      ...x, uploading: Math.max(0, x.uploading - files.length), added: [...x.added, ...keys.map((key) => ({ key }))],
      primary: x.primary ?? (!master.image_count && !master.cover_image_r2_key && keys[0] ? `k:${keys[0]}` : x.primary),
    }));
    if (errors.length) onUploadError?.(errors.join(" · "));
  };

  return (
    <div className="space-y-2.5 pt-2">
      <PhotoRow existing={cover} existingCount={master.image_count} added={value.added} primary={value.primary ?? (cover.length ? "cover" : null)}
        onAdd={(fs) => void add(fs)} onPrimary={(id) => onChange((x) => ({ ...x, primary: id }))}
        onRemoveAdded={(key) => onChange((x) => ({ ...x, added: x.added.filter((a) => a.key !== key), primary: x.primary === `k:${key}` ? null : x.primary }))}
        uploading={value.uploading} tone={tone("photo")} disabled={disabled} />
      <Field label="ชื่อสินค้า"><input value={value.form.name_th} onChange={(e) => setF("name_th")(e.target.value)} disabled={disabled} className={inp()} /></Field>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Field label="ตัวเลือก / สี"><input value={value.form.color} onChange={(e) => setF("color")(e.target.value)} disabled={disabled} className={inp()} /></Field>
        <Field label="หน่วย" tone={tone("uom")}>
          <div className={`rounded-lg ${tone("uom") ? `border ${toneCls(tone("uom"))}` : ""}`}><UomPicker value={value.form.uom_id || null} onChange={(v) => setF("uom_id")(v ?? "")} disabled={disabled} /></div>
        </Field>
        <Field label="ราคาขาย (บาท)" className="col-span-2 sm:col-span-1"><input inputMode="decimal" value={value.form.list_price} onChange={(e) => setF("list_price")(e.target.value)} disabled={disabled} className={`${inp()} text-right tabular-nums`} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <Field label="ร้านค้า" tone={tone("supplier")} className="col-span-2 sm:col-span-1">
          <div className={`rounded-lg ${tone("supplier") ? `border ${toneCls(tone("supplier"))}` : ""}`}>
            <SupplierPicker value={value.form.buy_partner_id} suppliers={suppliers} disabled={disabled} placeholder="— เลือกร้าน —" onChange={(id) => setF("buy_partner_id")(id)} />
          </div>
        </Field>
        <Field label="ราคาซื้อ" tone={tone("buy_price")}>
          <input inputMode="decimal" value={value.form.buy_price} onChange={(e) => setF("buy_price")(e.target.value)} disabled={disabled} className={`${inp(tone("buy_price"))} text-right tabular-nums`} />
        </Field>
        <Field label="สกุลเงิน">
          <select value={value.form.buy_currency || "THB"} onChange={(e) => setF("buy_currency")(e.target.value)} disabled={disabled} className={inp()}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c === "CNY" ? "หยวน" : "บาท"}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="ยาว (ซม.)"><input inputMode="decimal" value={value.form.size_length_cm} onChange={(e) => setF("size_length_cm")(e.target.value)} disabled={disabled} className={inp()} /></Field>
        <Field label="สูง (ซม.)"><input inputMode="decimal" value={value.form.size_height_cm} onChange={(e) => setF("size_height_cm")(e.target.value)} disabled={disabled} className={inp()} /></Field>
        <Field label="หนา (ซม.)"><input inputMode="decimal" value={value.form.size_thickness_cm} onChange={(e) => setF("size_thickness_cm")(e.target.value)} disabled={disabled} className={inp()} /></Field>
      </div>
      <p className="text-[11px] text-slate-400">ขนาดใช้ร่วมทุกสีของรุ่นนี้</p>
      <Field label="Parent SKU" tone={tone("parent")}>
        <div className={`flex h-9 items-center rounded-lg border bg-slate-50 px-2.5 text-sm ${toneCls(tone("parent"))}`}>
          {master.parent_code ? <span className="truncate"><span className="font-mono text-xs text-slate-500">{master.parent_code}</span> {master.parent_name ?? ""}</span>
            : <span className="text-slate-400">ยังไม่มี — ตั้ง/สร้าง Parent ได้ในตาราง &ldquo;บันทึกในรอบนี้&rdquo; (ติ๊กหลายรายการ)</span>}
        </div>
      </Field>
      <p className="text-[11px] text-slate-400">ที่กรอกตรงนี้เก็บไว้ในรอบนับก่อน (SKU หลักยังไม่เปลี่ยน) — ส่งขึ้น SKU หลักด้วยปุ่ม &ldquo;อัปเดต SKU หลักที่ค้าง&rdquo; ในตาราง</p>
    </div>
  );
}

