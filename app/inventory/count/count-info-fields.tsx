"use client";

/**
 * ช่องกรอกในแถบข้อมูลสินค้า (หน้านับ) — แยกไฟล์ให้โหลดตอนกางแถบเท่านั้น
 * (ตัวเลือกร้าน/หน่วย + ชุดรูปถ่าย/แนบรูป หนัก → ไม่ต้องโหลดตอนเปิดหน้านับ)
 * ค่า/กติกาอยู่ count-info-strip.tsx
 */
import { useEffect, useState, type ReactNode, useRef } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { OptionGroupChips, OptionPicker, TypeTagSuggest, notInGroup, swapTypeTags, useOptions } from "@/components/option-manager";
import { ProductPhotoReadButton } from "@/components/product-photo-read";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { EMPTY_DRAFT, ITEM_CONDITIONS, type NpDraft } from "@/lib/count-new-product";
import type { PhotoReadResult } from "@/lib/product-photo-read";
import type { CopySource, FormValues } from "./new-product-form";
import { SupplierPicker, usePartnerSuppliers } from "@/components/supplier-picker";
import { PhotoCapture } from "@/components/photo-capture";
import { CURRENCIES, type EditFieldKey, type SkuMaster } from "@/lib/count-item-edit";
import { fillTone, type FillField, type FillRules } from "@/lib/stock-count-fill-rules";
import { SIZE_GRID, SizeCell, SuggestChips, USAGE_GROUP } from "./count-form-bits";
import { tr } from "@/lib/lang";
import { skuPresence, toneCls, uploadCountPhotos, type StripFams, type StripValue } from "./count-info-strip";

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
    <div className={`rounded-lg border border-dashed p-2 border-slate-200`}>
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
        {tone === "red" && <span title={tr("ต้องมี", "Required")} aria-label={tr("ต้องมี", "Required")} className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" />}
        {tone === "amber" && <span className="rounded bg-amber-50 px-1 text-[10px] text-amber-700">{tr("ควรมี", "Recommended")}</span>}
      </span>
      <div className="mt-0.5">{children}</div>
    </label>
  );
}

/* ── ฟอร์มในแถบ (SKU เดิม) — ช่องครบเหมือนฟอร์มเพิ่มสินค้าใหม่ (แบบ A · 2026-12-18) ── */
const CopyFromModal = dynamic(() => import("./new-product-form").then((m) => m.CopyFromModal), { ssr: false });

const str = (v: unknown) => (v == null ? "" : String(v));
/** ขนาดจากป๊อป Copy อาจมาเป็น มม. → แถบเก็บเป็น ซม. */
const toCm = (v: string, unit: string) => { if (unit !== "mm" || v.trim() === "") return v; const n = Number(v); return Number.isFinite(n) ? String(Math.round(n * 10) / 100) : v; };

export function SkuStripFields({ master, value, onChange, rules, disabled, onUploadError, shelf = [] }: {
  master: SkuMaster;
  value: StripValue;
  onChange: (fn: (v: StripValue) => StripValue) => void;
  rules: FillRules;
  disabled?: boolean;
  onUploadError?: (msg: string) => void;
  /** สินค้าอื่นในช่องที่นับ (แหล่ง Copy) */
  shelf?: CopySource[];
}) {
  const t = useT();
  const toast = useToast();
  const [suppliers] = usePartnerSuppliers(true);
  const canCost = usePermission("products.cost.view");
  const types = useOptions("type"), tags = useOptions("tag"), uoms = useOptions("uom"), colors = useOptions("color");
  const [copyOpen, setCopyOpen] = useState(false);
  // แท็ก "ต้องมี" นับเฉพาะแท็กปกติ — ชิปสถานะการใช้ไม่นับ
  const realTag = notInGroup(USAGE_GROUP);
  const has = { ...skuPresence(master, value), ...(value.fams ? { tag: value.fams.tags.some((id) => { const it = tags.items.find((x) => x.id === id); return !it || realTag(it); }) } : {}) };
  const tone = (f: FillField) => fillTone(f, has[f] !== false, rules);
  const setF = (k: EditFieldKey) => (v: string) => onChange((x) => ({ ...x, form: { ...x.form, [k]: v } }));
  const inp = (tn: "red" | "amber" | null = null) => `h-9 w-full rounded-lg border px-2.5 text-sm outline-none focus:border-blue-400 disabled:bg-slate-50 disabled:text-slate-500 ${toneCls(tn)}`;
  const num = `${inp()} text-right tabular-nums`;
  const cover = master.cover_image_r2_key ? [{ key: master.cover_image_r2_key, id: "cover" }] : [];

  // ประเภท/แท็กเดิมของ SKU (แยกจาก family_ids ตามรายการตัวเลือก) — ตั้งครั้งแรกเมื่อรายการพร้อม
  useEffect(() => {
    if (value.fams || !types.loaded || !tags.loaded) return;
    const ids = master.family_ids ?? [];
    const typeIds = new Set(types.items.map((x) => x.id)), tagIds = new Set(tags.items.map((x) => x.id));
    const base = { type: ids.find((f) => typeIds.has(f)) ?? "", tags: ids.filter((f) => tagIds.has(f)) };
    onChange((x) => (x.fams ? x : { ...x, fams: { ...base, base } }));
  }, [value.fams, types.loaded, tags.loaded, types.items, tags.items, master.family_ids]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fams = value.fams;
  // เลือกประเภท → เติมแท็ก/หน่วยที่ประเภทผูกไว้ (ย้อนได้) · ถอดแท็กที่ระบบเติมจากประเภทเก่า
  const autoTags = useRef<string[]>([]);
  const pickType = (id: string | null) => {
    if (!fams) return;
    const it = types.items.find((x) => x.id === id) ?? null;
    const prev = { fams, uom: value.form.uom_id, auto: autoTags.current };
    const sw = swapTypeTags(it, fams.tags, autoTags.current);
    autoTags.current = sw.auto;
    const uomFilled = !!(it?.default_uom_id && !value.form.uom_id);
    onChange((x) => ({ ...x, ...(x.fams ? { fams: { ...x.fams, type: id ?? "", tags: sw.tags } } : {}), ...(uomFilled ? { form: { ...x.form, uom_id: it!.default_uom_id! } } : {}) }));
    if (sw.added.length || uomFilled) toast.undo(t(`เติมจากประเภท "${it?.name}": แท็ก ${sw.added.length}${uomFilled ? " + หน่วย" : ""}`, `Filled from type "${it?.name_en || it?.name}": ${sw.added.length} tag(s)${uomFilled ? " + unit" : ""}`), () => {
      autoTags.current = prev.auto;
      onChange((x) => ({ ...x, fams: x.fams ? { ...x.fams, tags: prev.fams.tags } : x.fams, form: { ...x.form, uom_id: prev.uom } }));
    }, { ms: 6000 });
  };
  const setFams = (p: Partial<Pick<StripFams, "type" | "tags">>) => onChange((x) => (x.fams ? { ...x, fams: { ...x.fams, ...p } } : x));

  const add = async (files: File[]) => {
    onChange((x) => ({ ...x, uploading: x.uploading + files.length }));
    const { keys, errors } = await uploadCountPhotos(files);
    onChange((x) => ({
      ...x, uploading: Math.max(0, x.uploading - files.length), added: [...x.added, ...keys.map((key) => ({ key }))],
      primary: x.primary ?? (!master.image_count && !master.cover_image_r2_key && keys[0] ? `k:${keys[0]}` : x.primary),
    }));
    if (errors.length) onUploadError?.(errors.join(" · "));
  };

  // AI อ่านขนาดจากรูป (ของกลาง ProductPhotoReadButton · ค่าเป็น ซม. ตรงกับแถบ)
  const photoKeys = [...cover.map((c) => c.key), ...value.added.map((a) => a.key)].map((key) => ({ key, slot: "product" as const }));
  const typeName = types.items.find((x) => x.id === fams?.type)?.name;
  const applyAi = (f: PhotoReadResult) => {
    const prev = value;
    onChange((x) => {
      const form = { ...x.form };
      const put = (k: EditFieldKey, v: unknown) => { if (v != null && String(v) !== "") form[k] = String(v); };
      put("name_th", f.name); put("color", f.color);
      put("size_length_cm", f.size_l); put("size_height_cm", f.size_h); put("size_thickness_cm", f.size_t);
      put("inner_w", f.inner_w); put("inner_h", f.inner_h); put("weight_g", f.weight_g);
      const extra = [f.material ? `${t("วัสดุ", "Material")}: ${f.material}` : "", f.highlights ? `${t("จุดเด่น", "Highlights")}: ${f.highlights}` : ""].filter(Boolean).join(" · ");
      if (extra) form.note = form.note.trim() ? `${form.note.trim()}\n${extra}` : extra;
      return { ...x, form };
    });
    toast.undo(t("ใส่ค่าที่ AI อ่านจากรูปแล้ว (ยังไม่บันทึก)", "Filled in what AI read from the photo (not saved yet)"), () => onChange(() => prev));
  };

  // Copy จากสินค้าอื่น (ของกลาง CopyFromModal ตัวเดียวกับป๊อปเพิ่มสินค้าใหม่)
  const supplierName = (id: string) => suppliers.find((s) => s.id === id)?.name ?? (id === master.seller_partner_id ? master.seller_name ?? "" : "");
  const asForm = (): FormValues => {
    const v = value.form;
    return {
      name: v.name_th,
      parent: master.parent_sku_id ? { id: master.parent_sku_id, code: master.parent_code ?? "", name: master.parent_name ?? "", image_key: null } : null,
      draft: {
        ...EMPTY_DRAFT, sku_code: master.code, type_id: fams?.type ?? "", type_name: typeName ?? "", tag_ids: fams?.tags ?? [], name_auto: false,
        color: v.color, uom_id: v.uom_id, price: v.list_price, size_l: v.size_length_cm, size_h: v.size_height_cm, size_t: v.size_thickness_cm, size_unit: "cm",
        inner_w: v.inner_w, inner_h: v.inner_h, weight_g: v.weight_g, note: v.note,
        item_condition: (ITEM_CONDITIONS.some((c) => c.key === v.item_condition) ? v.item_condition : "") as NpDraft["item_condition"],
        supplier_id: v.buy_partner_id, supplier_name: supplierName(v.buy_partner_id), buy_price: v.buy_price, buy_currency: v.buy_currency === "CNY" ? "CNY" : "THB",
      },
    };
  };
  const applyCopy = (next: FormValues, label: string, n: number) => {
    const prev = value, d = next.draft;
    onChange((x) => ({
      ...x,
      form: {
        ...x.form, name_th: next.name, color: d.color, uom_id: d.uom_id, list_price: d.price,
        size_length_cm: toCm(d.size_l, d.size_unit), size_height_cm: toCm(d.size_h, d.size_unit), size_thickness_cm: toCm(d.size_t, d.size_unit),
        inner_w: toCm(d.inner_w, d.size_unit), inner_h: toCm(d.inner_h, d.size_unit), weight_g: d.weight_g,
        buy_partner_id: d.supplier_id, buy_price: d.buy_price, buy_currency: d.buy_price || d.supplier_id ? d.buy_currency : x.form.buy_currency,
      },
      fams: x.fams ? { ...x.fams, type: d.type_id, tags: d.tag_ids } : x.fams,
    }));
    setCopyOpen(false);
    toast.undo(t(`Copy ${n} ช่องจาก ${label} แล้ว (ยังไม่บันทึก)`, `Copied ${n} fields from ${label} (not saved yet)`), () => onChange(() => prev));
  };

  const g3 = "grid grid-cols-2 gap-2 sm:grid-cols-3";
  return (
    <div className="space-y-2.5 pt-2">
      <PhotoRow existing={cover} existingCount={master.image_count} added={value.added} primary={value.primary ?? (cover.length ? "cover" : null)}
        onAdd={(fs) => void add(fs)} onPrimary={(id) => onChange((x) => ({ ...x, primary: id }))}
        onRemoveAdded={(key) => onChange((x) => ({ ...x, added: x.added.filter((a) => a.key !== key), primary: x.primary === `k:${key}` ? null : x.primary }))}
        uploading={value.uploading} tone={tone("photo")} disabled={disabled} />
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2">
          {photoKeys.length > 0 && (
            <ProductPhotoReadButton images={photoKeys} colors={colors.items.map((c) => c.name)} type={typeName} name={value.form.name_th}
              current={{ name: value.form.name_th, color: value.form.color, size_l: value.form.size_length_cm, size_h: value.form.size_height_cm, size_t: value.form.size_thickness_cm, inner_w: value.form.inner_w, inner_h: value.form.inner_h, weight_g: value.form.weight_g }}
              onApply={applyAi} />
          )}
          <button type="button" disabled={!fams} onClick={() => setCopyOpen(true)} title={t("Copy ข้อมูลจากสินค้าอื่น (ในช่องนี้ / SKU ใน Parent เดียวกัน / ค้นเอง)", "Copy from another product (this bin / same Parent / search)")}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Icon name="copy" /> {t("Copy จากสินค้าอื่น", "Copy from another product")}
          </button>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("ประเภท", "Type")} tone={tone("type")}>
          <OptionPicker kind="type" value={fams?.type || null} disabled={disabled || !fams} placeholder={t("ค้นหา / เลือกประเภท", "Search / pick a type")} onChange={(id) => pickType(id)} />
          <SuggestChips name={value.form.name_th} items={types.items} currentId={fams?.type} disabled={disabled || !fams} onPick={(it) => pickType(it.id)} />
        </Field>
        <Field label={t("แท็ก (พิมพ์แล้ว Enter = เป็นป้าย)", "Tags (type, then Enter)")} tone={tone("tag")}>
          <OptionPicker kind="tag" multi filter={notInGroup(USAGE_GROUP)} value={fams?.tags ?? []} disabled={disabled || !fams} placeholder={t("พิมพ์ชื่อแท็ก หรือเลือกจากที่มี", "Type a tag or pick one")} onChange={(ids) => setFams({ tags: ids })} />
          <TypeTagSuggest typeId={fams?.type || null} value={fams?.tags ?? []} disabled={disabled || !fams} exclude={(x) => !notInGroup(USAGE_GROUP)(x)} onAdd={(id) => setFams({ tags: [...(fams?.tags ?? []), id] })} />
        </Field>
      </div>
      <Field label={t("สถานะการใช้ (เลือกได้หลายอัน)", "Usage (pick any)")}>
        <OptionGroupChips groupName={USAGE_GROUP} value={fams?.tags ?? []} disabled={disabled || !fams} onChange={(ids) => setFams({ tags: ids })} />
      </Field>
      <div>
        <Field label={t("ชื่อสินค้า", "Product name")} tone={tone("name")}><input value={value.form.name_th} onChange={(e) => setF("name_th")(e.target.value)} disabled={disabled} className={inp()} /></Field>
      </div>
      <div className={g3}>
        <Field label={t("ตัวเลือก / สี", "Option / color")}><input value={value.form.color} onChange={(e) => setF("color")(e.target.value)} disabled={disabled} className={inp()} /><SuggestChips name={value.form.name_th} items={colors.items} currentId={colors.items.find((c) => c.name === value.form.color)?.id} disabled={disabled} onPick={(it) => setF("color")(it.name)} /></Field>
        <Field label={t("หน่วย", "Unit")} tone={tone("uom")}>
          <div className={`rounded-lg ${tone("uom") ? `border ${toneCls(tone("uom"))}` : ""}`}>
            <OptionPicker kind="uom" value={value.form.uom_id || null} disabled={disabled} placeholder={t("ชิ้น / คู่ / เมตร", "pcs / pair / m")} onChange={(id) => setF("uom_id")(id ?? "")} />
          </div>
        </Field>
        <Field label={t("ราคาขาย (บาท)", "Selling price (THB)")} className="col-span-2 sm:col-span-1"><input inputMode="decimal" value={value.form.list_price} onChange={(e) => setF("list_price")(e.target.value)} disabled={disabled} className={num} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <Field label={t("ร้านค้า", "Supplier")} tone={tone("supplier")} className="col-span-2 sm:col-span-1">
          <div className={`rounded-lg ${tone("supplier") ? `border ${toneCls(tone("supplier"))}` : ""}`}>
            <SupplierPicker value={value.form.buy_partner_id} suppliers={suppliers} disabled={disabled} placeholder={t("— เลือกร้าน —", "— pick a supplier —")} onChange={(id) => setF("buy_partner_id")(id)} />
          </div>
        </Field>
        {canCost ? (
          <>
            <Field label={t("ราคาซื้อ", "Buy price")} tone={tone("buy_price")}>
              <input inputMode="decimal" value={value.form.buy_price} onChange={(e) => setF("buy_price")(e.target.value)} disabled={disabled} className={`${inp(tone("buy_price"))} text-right tabular-nums`} />
            </Field>
            <Field label={t("สกุลเงิน", "Currency")}>
              <select value={value.form.buy_currency || "THB"} onChange={(e) => setF("buy_currency")(e.target.value)} disabled={disabled} className={inp()}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c === "CNY" ? "¥" : "฿"}</option>)}
              </select>
            </Field>
          </>
        ) : (
          <Field label={t("ราคาซื้อ", "Buy price")} className="sm:col-span-2"><div className={`${inp()} flex items-center bg-slate-50 text-[12px] text-slate-400`}>{t("คุณไม่มีสิทธิ์ดูต้นทุน", "You can't view costs")}</div></Field>
        )}
      </div>
      <div>
        <div className="mb-0.5 text-[11px] text-slate-500">{t("ขนาด (ซม.) · น้ำหนัก (กรัม)", "Size (cm) · weight (g)")}</div>
        <div className={SIZE_GRID}>
          {([["size_length_cm", t("กว้าง", "W")], ["size_height_cm", t("ยาว", "L")], ["size_thickness_cm", t("สูง", "H")], ["inner_w", t("วงในนอน", "Inner W")], ["inner_h", t("วงในตั้ง", "Inner H")], ["weight_g", t("หนัก g", "Weight g")]] as const).map(([k, l]) => (
            <SizeCell key={k} label={l} value={value.form[k]} onChange={setF(k)} disabled={disabled} />
          ))}
        </div>
      </div>
      <p className="text-[11px] text-slate-400">{t("กว้าง/ยาว/สูง ใช้ร่วมทุกสีของรุ่นนี้", "Width/length/height are shared by every color of this model")}</p>
      <div>
        <Field label={t("หมายเหตุ", "Note")} tone={tone("note")}>
          <textarea value={value.form.note} onChange={(e) => setF("note")(e.target.value)} disabled={disabled} rows={2} placeholder={t("จดไว้กันลืม เช่น ฟันหลุดบางตัว · เก็บคู่กับรุ่น…", "A reminder, e.g. some teeth missing · stored with model…")}
            className={`w-full rounded-lg border px-2.5 py-1.5 text-sm outline-none focus:border-blue-400 disabled:bg-slate-50 ${toneCls(tone("note"))}`} />
        </Field>
      </div>
      <Field label="Parent SKU" tone={tone("parent")}>
        <div className={`flex h-9 items-center rounded-lg border bg-slate-50 px-2.5 text-sm ${toneCls(tone("parent"))}`}>
          {master.parent_code ? <span className="truncate"><span className="font-mono text-xs text-slate-500">{master.parent_code}</span> {master.parent_name ?? ""}</span>
            : <span className="text-slate-400">{t("ยังไม่มี — ตั้ง/สร้าง Parent ได้ในตาราง “บันทึกในรอบนี้” (ติ๊กหลายรายการ)", "None yet — set/create a Parent in the “Saved this round” table (tick several rows)")}</span>}
        </div>
      </Field>
      <p className="text-[11px] text-slate-400">{t("ที่กรอกตรงนี้เก็บไว้ในรอบนับก่อน (SKU หลักยังไม่เปลี่ยน) — ส่งขึ้น SKU หลักด้วยปุ่ม “อัปเดต SKU หลักที่ค้าง” ในตาราง · ประเภท/แท็ก ติดที่ SKU ทันทีตอนบันทึกผลนับ (ย้อนได้)", "Saved in the count round first (the main SKU is unchanged) — push it with “Update pending main SKUs” in the table · type/tags go on the SKU when you save the count (undoable)")}</p>
      {copyOpen && fams && (
        <CopyFromModal onClose={() => setCopyOpen(false)} shelf={shelf} selfSkuId={master.id} parentId={master.parent_sku_id} current={asForm()}
          types={types.items} tags={tags.items} uoms={uoms.items} suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))} canCost={canCost} lockCode lockParent
          onApply={applyCopy} />
      )}
    </div>
  );
}

function conditionLabel(k: string, t: (th: string, en: string) => string): string {
  return k === "discontinued" ? t("เลิกผลิต", "Discontinued") : k === "defective" ? t("ของเสีย", "Defective") : k === "sample" ? t("ของตัวอย่าง", "Sample") : t("ใช้งาน", "Active");
}
