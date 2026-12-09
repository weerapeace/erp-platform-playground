"use client";

/**
 * แถบ "ข้อมูลสินค้า" ใต้แต่ละรายการที่กำลังนับ (หน้านับสต๊อก · สเปก E8 · เจ้าของเลือก 2026-12-09)
 *   พับ/กางได้ · ช่องต้องมี = กรอบแดง · ควรมี = กรอบเหลือง (ตั้งค่ากลาง lib/stock-count-fill-rules) · กรอกแล้วกรอบหาย
 *   กรอกตอนนับได้เลย — ค่าที่กรอกบันทึกพร้อมผลนับ เป็น "ร่างในรอบ" (erp_stock_count_item_drafts · แบบ A ของ session 3)
 *   ไม่ทับ SKU หลักทันที → ส่งขึ้น SKU หลักผ่านปุ่ม "อัปเดต SKU หลักที่ค้าง" (หน้ายืนยัน เก่า → ใหม่) เหมือนป๊อปแก้รายการ
 *   ช่อง: รูป · ชื่อ · ตัวเลือก/สี · หน่วย · ราคาขาย · ร้านค้า + ราคาซื้อ · ขนาด (ใช้ร่วมทุกสีของรุ่น) · Parent (ดูอย่างเดียว ตั้งในตารางต้องเติม)
 *   เอาออกตามสเปก C: สีอะไหล่ · รายละเอียด (ค่าเดิมในร่าง/SKU ไม่ถูกลบ)
 */
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { UomPicker } from "@/components/uom-picker";
import { SupplierPicker, type Supplier } from "@/components/supplier-picker";
import { PhotoCapture } from "@/components/photo-capture";
import { prepareResizedImage, uploadPreparedImage } from "@/components/image-attach";
import { apiFetch } from "@/lib/api";
import { compactDraft, masterValues, CURRENCIES, type CountDraft, type DraftData, type EditFieldKey, type SkuMaster } from "@/lib/count-item-edit";
import { cleanFillRules, FILL_FIELD_LABEL, FILL_RULES_DEFAULT, fillGaps, fillTone, type FillField, type FillPresence, type FillRules } from "@/lib/stock-count-fill-rules";

const img = (key: string, w = 120) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;

/* ── ตั้งค่าต้องมี/ควรมี (โหลดครั้งเดียวต่อหน้า · ใช้ร่วมกับตาราง "ต้องเติม") ── */
let rulesCache: Promise<{ rules: FillRules; canEdit: boolean }> | null = null;
export function loadFillRules(force = false) {
  if (!rulesCache || force) {
    rulesCache = apiFetch("/api/inventory/count/fill-rules").then((r) => r.json())
      .then((j) => ({ rules: cleanFillRules(j?.rules), canEdit: !!j?.canEdit }))
      .catch(() => ({ rules: FILL_RULES_DEFAULT, canEdit: false }));
  }
  return rulesCache;
}
export function useFillRules(): [FillRules, boolean, () => void] {
  const [st, setSt] = useState<{ rules: FillRules; canEdit: boolean }>({ rules: FILL_RULES_DEFAULT, canEdit: false });
  const [tick, setTick] = useState(0);
  useEffect(() => { let alive = true; void loadFillRules(tick > 0).then((v) => { if (alive) setSt(v); }); return () => { alive = false; }; }, [tick]);
  return [st.rules, st.canEdit, () => setTick((t) => t + 1)];
}

const TONE_CLS = { red: "border-red-400 ring-1 ring-red-100", amber: "border-amber-400 ring-1 ring-amber-100" } as const;
const toneCls = (t: "red" | "amber" | null) => (t ? TONE_CLS[t] : "border-slate-200");

/* ── ค่าในแถบ (SKU เดิม) ── */
export type StripValue = { form: Record<EditFieldKey, string>; added: { key: string }[]; primary: string | null; uploading: number };

const str = (v: unknown) => (v == null ? "" : String(v));
export function stripFrom(master: SkuMaster, draft?: CountDraft | null): StripValue {
  const base = { ...masterValues(master), ...(draft?.data ?? {}) } as Record<string, unknown>;
  const form = {} as Record<EditFieldKey, string>;
  for (const k of Object.keys(masterValues(master)) as EditFieldKey[]) form[k] = str(base[k]);
  return { form, added: draft?.data.images_add ?? [], primary: draft?.data.primary ?? null, uploading: 0 };
}
/** ร่างที่จะบันทึก (เก็บเฉพาะช่องที่ต่างจาก SKU หลัก · รูปที่ลบ/ช่องที่ซ่อนจากร่างเดิมคงไว้) */
export function stripDraft(master: SkuMaster, draft: CountDraft | null | undefined, v: StripValue): DraftData {
  const raw: DraftData = { ...(draft?.data ?? {}) };
  for (const k of Object.keys(v.form) as EditFieldKey[]) raw[k] = v.form[k];
  raw.images_add = v.added; raw.primary = v.primary;
  return compactDraft(master, raw);
}
export function stripDirty(master: SkuMaster, draft: CountDraft | null | undefined, v: StripValue): boolean {
  return JSON.stringify(stripDraft(master, draft, v)) !== JSON.stringify(compactDraft(master, draft?.data ?? {}));
}
export function skuPresence(master: SkuMaster, v: StripValue): FillPresence {
  return {
    photo: master.image_count > 0 || !!master.cover_image_r2_key || v.added.length > 0,
    supplier: !!v.form.buy_partner_id, buy_price: v.form.buy_price.trim() !== "", uom: !!v.form.uom_id, parent: !!master.parent_sku_id,
  };
}

/** ส่งรูป (ย่อก่อน) → r2 key · ใช้ทั้ง SKU เดิม (ร่าง images_add) และสินค้าใหม่ (images) */
export async function uploadCountPhotos(files: File[]): Promise<{ keys: string[]; errors: string[] }> {
  const keys: string[] = [], errors: string[] = [];
  for (const f of files) {
    try {
      let p = f; try { p = await prepareResizedImage(f, 1600); } catch { /* ส่งตัวเดิม */ }
      keys.push((await uploadPreparedImage(p, { folder: "stock-count" })).r2_key);
    } catch (e) { errors.push(e instanceof Error ? e.message : "ส่งรูปไม่สำเร็จ"); }
  }
  return { keys, errors };
}

/* ── หัวแถบ (พับ/กาง + ขาดกี่ช่อง) ── */
export function StripHeader({ open, onToggle, gaps }: { open: boolean; onToggle: () => void; gaps: { required: FillField[]; recommended: FillField[] } }) {
  const n = gaps.required.length + gaps.recommended.length;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open}
      className="flex w-full items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-left text-sm hover:bg-slate-100">
      <span className={`h-2 w-2 shrink-0 rounded-full ${gaps.required.length ? "bg-red-500" : gaps.recommended.length ? "bg-amber-400" : "bg-emerald-500"}`} />
      <span className="font-medium text-slate-700">ข้อมูลสินค้า</span>
      <span className="min-w-0 flex-1 truncate text-xs">
        {n === 0 ? <span className="text-emerald-700">ครบแล้ว</span> : (
          <>
            {gaps.required.length > 0 && <span className="text-red-600">ขาด {gaps.required.map((f) => FILL_FIELD_LABEL[f]).join(" · ")}</span>}
            {gaps.required.length > 0 && gaps.recommended.length > 0 && <span className="text-slate-300"> | </span>}
            {gaps.recommended.length > 0 && <span className="text-amber-700">ควรมี {gaps.recommended.map((f) => FILL_FIELD_LABEL[f]).join(" · ")}</span>}
          </>
        )}
      </span>
      <Icon name="chevron-down" className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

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
export function SkuStripFields({ master, value, onChange, rules, suppliers, disabled, onUploadError }: {
  master: SkuMaster;
  value: StripValue;
  onChange: (fn: (v: StripValue) => StripValue) => void;
  rules: FillRules;
  suppliers: Supplier[];
  disabled?: boolean;
  onUploadError?: (msg: string) => void;
}) {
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

export { fillGaps };
