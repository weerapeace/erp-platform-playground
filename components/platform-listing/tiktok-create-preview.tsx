"use client";

/**
 * ดูและแก้ก่อนสร้าง "ฉบับร่าง" บน TikTok Shop (ของกลาง) — แท็บ TikTok ในตัวช่วยลงสินค้า (AddToPlatformWizard ขั้น "ดูและแก้")
 * --------------------------------------------------------------------------
 * ข้อมูล = GET /api/tiktok-shop/create-product?parent_sku_id= (ตัวประกอบเดียวกับตอนสร้างจริง — lib/tiktok-create-plan)
 * แก้แล้วเขียนลง "ร่าง TikTok" (PATCH /api/product-platforms) — ไม่แก้ข้อมูลสินค้าในระบบ:
 *   ชื่อ / รายละเอียด / หมวด → ร่าง · รูป → extra.tiktok_images · น้ำหนัก (แทนของสินค้า) → extra.tiktok_weight
 * ลงเป็นฉบับร่างเสมอ (ไม่ขึ้นขาย · สต๊อกตั้งต้นในร่าง 1 ชิ้น เพราะ TikTok บังคับ) — ช่องบังคับของหมวด/สต๊อกจริง กรอกใน Seller Center ก่อนกดเผยแพร่
 * ของกลางที่ใช้: ListingImageGrid/ListingImagePicker (รูป) · PlatformCategoryPicker (หมวด) · state-views · Icon
 * ห้ามใช้: แก้สินค้าที่มีบน TikTok แล้ว (ใช้ลิ้นชักสินค้าบนร้าน)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { ShopAccountLine } from "@/components/platform-listing/shop-brand-editor";
import type { ShopAccount } from "@/lib/shop-host-brand";
import { PlatformCategoryPicker } from "@/components/platform-category-picker";
import { ListingImageGrid, ListingImagePicker, listingImgSrc, useSystemImages } from "@/components/platform-catalog/listing-images";
import { noteToText } from "@/lib/rich-note";
import { TTS_MAX_IMAGES } from "@/lib/tiktok-listing-edit";
import type { TtsCreatePreview } from "@/lib/tiktok-create-plan";
import { kgToUnit, sameAttrState, unitToKg, type TtsAttrState, type WeightUnit } from "@/lib/tiktok-attrs";
import { useWeightUnit } from "@/components/platform-catalog/weight-unit";
import { ToggleSwitch } from "@/components/toggle-switch";
import { TiktokSizeChartBox } from "@/components/platform-catalog/tiktok-size-chart-picker";
import { TiktokDeliveryBox } from "@/components/platform-catalog/tiktok-delivery";
import { sameDelivery, type TtsDeliveryValue } from "@/lib/tiktok-delivery";
import { suggestText } from "@/lib/attr-suggest";
import { ListingDescriptionBox } from "@/components/platform-listing/listing-description-box";
import { DraftTranslate } from "@/components/field-translate";
import { ListingAttrsPanel } from "@/components/platform-catalog/listing-attrs-panel";
import { attrsByName } from "@/lib/listing-attr-panel";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

type LastAttempt = { status: string | null; at: string | null; error: string | null; product_id: string | null };
type Resp = { preview: TtsCreatePreview | null; blockers?: string[]; live?: boolean; mode?: "draft"; platform_id?: string; brand_id?: string | null; shop_account?: ShopAccount; last_attempt?: LastAttempt | null; error: string | null };
const thDateTime = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
type EditKey = "name" | "desc" | "weight" | null;
const baht = (n: number | null) => (n == null ? "—" : n.toLocaleString("th-TH"));

export function TiktokCreatePreviewEditor({ parentId, canEdit, onLoaded }: {
  parentId: string;
  canEdit: boolean;
  /** โหลดแล้ว — ให้ตัวช่วยรู้จำนวนข้อที่ขาด */
  onLoaded?: (pv: TtsCreatePreview, blockers: string[]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<EditKey>(null);
  const [val, setVal] = useState("");
  const [imgs, setImgs] = useState<string[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [attrs, setAttrs] = useState<TtsAttrState | null>(null);
  // การจัดส่งที่กำลังแก้ (undefined = ยังไม่แตะ)
  const [dlv, setDlv] = useState<TtsDeliveryValue | undefined>(undefined);
  const [unit, setUnit] = useWeightUnit();
  const sys = useSystemImages(parentId);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await apiFetch(`/api/tiktok-shop/create-product?parent_sku_id=${encodeURIComponent(parentId)}`).then((r) => r.json()) as Resp;
      if (j.error || !j.preview) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Failed to load"));
      setData(j); setImgs(null); setAttrs(null); setDlv(undefined); onLoaded?.(j.preview, j.blockers ?? []);
    } catch (e) { setErr((e as Error).message || tr("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [parentId, onLoaded]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const pv = data?.preview ?? null;
  const patch = async (body: Record<string, unknown>, okMsg: string) => {
    if (!pv || !data?.platform_id) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/product-platforms", { method: "PATCH", body: JSON.stringify({ parent_sku_id: parentId, platform_id: data.platform_id, ...body }) });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      toast.success(okMsg); setEdit(null); await load();
    } catch (e) { toast.error((e as Error).message || tr("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setSaving(false); }
  };
  const patchExtra = (partial: Record<string, unknown>, okMsg: string) => patch({ extra: { ...(pv?.draft_extra ?? {}), ...partial } }, okMsg);
  const dropExtra = (keys: string[], okMsg: string) => { const ex = { ...(pv?.draft_extra ?? {}) }; for (const k of keys) delete ex[k]; return patch({ extra: ex }, okMsg); };

  if (err) return <ErrorState title={t("โหลดข้อมูลที่จะส่ง TikTok ไม่สำเร็จ", "Could not load the data to send to TikTok")} hint={err} onRetry={() => void load()} className="py-6" />;
  if (!pv || !data) return <LoadingState label={t("กำลังเตรียมข้อมูลที่จะส่ง TikTok…", "Preparing the data to send to TikTok…")} className="py-6" />;

  const blockers = data.blockers ?? [];
  const curImgs = imgs ?? pv.images.refs;
  const imgDirty = !!imgs && imgs.join("|") !== pv.images.refs.join("|");

  const fieldRow = (k: Exclude<EditKey, null>, label: string, shown: React.ReactNode, src: string, start: string, opts: { multiline?: boolean; bad?: boolean; save: (v: string) => void; placeholder?: string }) => (
    <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <span className="text-xs text-slate-500">{label}</span>
      <div className="min-w-0">
        {edit === k ? (
          <div className="space-y-1.5">
            {opts.multiline
              ? <textarea value={val} onChange={(e) => setVal(e.target.value)} rows={6} placeholder={opts.placeholder} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              : <input value={val} onChange={(e) => setVal(e.target.value)} placeholder={opts.placeholder} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />}
            {k === "name" && <DraftTranslate value={val} onUse={setVal} />}
            <div className="flex gap-1.5">
              <button type="button" disabled={saving} onClick={() => opts.save(val)} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง TikTok", "Save to TikTok draft")}</button>
              <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2">
            <div className={`min-w-0 flex-1 break-words text-sm ${opts.bad ? "text-rose-600" : "text-slate-800"}`}>{shown}</div>
            {canEdit && <button type="button" onClick={() => { setEdit(k); setVal(start); }} className="shrink-0 text-xs text-violet-700 hover:underline">{t("แก้", "Edit")}</button>}
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "Source:")} {src}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
        <Icon name="info" /> {t("ลงเป็น", "Listed as a")} <b>{t("ฉบับร่าง", "draft")}</b> {t(`ใน Seller Center — ยังไม่ขึ้นขาย · ใส่สต๊อกตั้งต้นในร่าง ${pv.stock.qty} ชิ้นต่อตัวเลือก (TikTok บังคับแม้เป็นร่าง) · หลังสร้างให้เข้า Seller Center › สินค้า › ฉบับร่าง ตรวจ/กรอกช่องที่เหลือ/`, `in Seller Center — not on sale yet · starting stock in the draft: ${pv.stock.qty} per option (TikTok requires it even for drafts) · after creating, open Seller Center › Products › Drafts, check / fill the remaining fields / `)}<b>{t("แก้สต๊อกเป็นจำนวนจริง", "set the real stock quantity")}</b> {t("แล้วกดเผยแพร่เอง", "then publish it yourself")}
      </p>
      {data.last_attempt && <LastAttemptBox a={data.last_attempt} />}
      {(pv.missing.length > 0 || blockers.length > 0) && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {pv.missing.length > 0 && <div><Icon name="warning" /> {t("ยังขาด:", "Missing:")} {pv.missing.join(" · ")}</div>}
          {blockers.map((b) => <div key={b}><Icon name="warning" /> {b}</div>)}
        </div>
      )}
      {pv.warnings.length > 0 && <ul className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{pv.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

      {/* รูป */}
      <div>
        <ListingImageGrid images={curImgs} onChange={(next) => setImgs(next)} canEdit={canEdit} max={TTS_MAX_IMAGES} platformName="TikTok" dragGroup="tiktok-create-images"
          onOpen={() => {}} onAdd={() => { setPicker(true); sys.load(); }} canAdd={canEdit}
          note={t("รูปแรก = ปก (ควรพื้นขาว) · ระบบทำเป็น JPG จัตุรัสพื้นขาวแล้วฝากกับ TikTok ให้ตอนสร้าง · TikTok แนะนำ ≥ 5 รูป", "First image = cover (white background preferred) · converted to a square JPG on white and uploaded to TikTok when creating · TikTok recommends ≥ 5 images")} />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span>{t("มาจาก:", "Source:")} {imgDirty ? t("ที่เลือกตอนนี้ (ยังไม่บันทึก)", "current selection (not saved)") : pv.images.src}</span>
          {canEdit && imgDirty && <button type="button" disabled={saving || curImgs.length === 0} onClick={() => void patchExtra({ tiktok_images: curImgs }, t("บันทึกรูปแล้ว", "Images saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกรูปที่เลือก", "Save selected images")}</button>}
          {canEdit && imgDirty && <button type="button" onClick={() => setImgs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>}
          {canEdit && !imgDirty && pv.images.custom && <button type="button" disabled={saving} onClick={() => { const ex = { ...pv.draft_extra }; delete ex.tiktok_images; void patch({ extra: ex }, t("กลับไปใช้รูปอัตโนมัติ", "Back to automatic images")); }} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("กลับไปใช้รูปอัตโนมัติ", "Back to automatic images")}</button>}
        </div>
        <ListingImagePicker open={picker} onClose={() => setPicker(false)} mode="product" title={t("เลือกรูปสินค้าสำหรับ TikTok", "Choose product images for TikTok")}
          description={t(`เลือกได้อีก ${Math.max(0, TTS_MAX_IMAGES - curImgs.length)} รูป (TikTok รับไม่เกิน ${TTS_MAX_IMAGES})`, `${Math.max(0, TTS_MAX_IMAGES - curImgs.length)} more can be selected (TikTok allows up to ${TTS_MAX_IMAGES})`)}
          matchedParent={parentId} matchedCode={pv.parent_code} sysImages={sys.images} isUsed={(ref) => curImgs.includes(ref)} full={curImgs.length >= TTS_MAX_IMAGES}
          onPick={(ref) => setImgs((xs) => [...(xs ?? pv.images.refs), ref].slice(0, TTS_MAX_IMAGES))} storageKey="tiktok-create-image-picker" />
      </div>

      {/* ข้อความ */}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
        {fieldRow("name", t("ชื่อ", "Name"), pv.name.value || t("(ยังไม่มีชื่อ)", "(no name yet)"), pv.name.src, pv.name.value, { bad: !pv.name.value, save: (v) => void patch({ title: v.trim() || null }, t("บันทึกชื่อแล้ว", "Name saved")), placeholder: t("TikTok ไทย 25–255 ตัวอักษร", "TikTok Thailand: 25–255 characters") })}
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("หมวด TikTok", "TikTok category")}</span>
          <div className="min-w-0">
            <div className={`text-sm ${pv.category.id ? "text-slate-800" : "text-rose-600"}`}>{pv.category.label || t("ยังไม่ได้เลือก — ต้องเลือกก่อนลง", "Not chosen — required before listing")}</div>
            {canEdit && data.platform_id && <div className="mt-1 max-w-md"><PlatformCategoryPicker platformId={data.platform_id} placeholder={t("เปลี่ยนหมวด TikTok (พิมพ์ค้น เช่น กระเป๋า / wallet)", "Change TikTok category (search e.g. กระเป๋า / wallet)")} onPick={(label) => void patch({ category_path: label }, t("บันทึกหมวดแล้ว", "Category saved"))} /></div>}
            <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "Source:")} {pv.category.src}</div>
          </div>
        </div>
        <ShopAccountLine account={data.shop_account} platformName="TikTok" />
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
          <div><div className="text-sm text-slate-800">{pv.brand.name ?? <span className="text-slate-400">{t("ไม่ใส่", "None")}</span>}</div><div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "Source:")} {pv.brand.src}</div></div>
        </div>
        {/* รายละเอียด + รูปในรายละเอียด (กล่องกลาง ListingDescriptionBox แบบเดียวกับ Lazada/Shopee · รูป Description ของ Parent SKU ต่อท้ายข้อความ · 2026-12-07) */}
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("รายละเอียด", "Description")}</span>
          <div className="min-w-0">
            <ListingDescriptionBox platformName="TikTok" text={noteToText(pv.description.value)} html={pv.description.value} src={pv.description.src} canEdit={canEdit} saving={saving} required maxLen={10_000}
              onSave={(v) => void patch({ description: v.trim() || null }, t("บันทึกรายละเอียดแล้ว", "Description saved"))}
              images={{ ...pv.descImages, parentId, parentCode: pv.parent_code,
                onSave: (refs) => void patchExtra({ tiktok_desc_images: refs }, refs.length ? t("บันทึกรูปในรายละเอียดแล้ว", "Description images saved") : t("เอารูปในรายละเอียดออกแล้ว", "Description images removed")),
                onReset: () => void dropExtra(["tiktok_desc_images"], t("กลับไปใช้รูป Description อัตโนมัติ", "Back to automatic description images")) }} />
          </div>
        </div>
      </div>

      {/* พัสดุ */}
      <div className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
        <div className="mb-1 text-xs font-medium text-slate-600">{t("พัสดุ (น้ำหนักบังคับ · ขนาดกล่องไม่บังคับ)", "Parcel (weight required · box size optional)")}</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <span className={pv.package.weight ? "" : "text-rose-600"}>{t("น้ำหนัก", "Weight")} {pv.package.weight ? t(`${pv.package.weight} กก.`, `${pv.package.weight} kg`) : t("— ยังไม่มี", "— not set")}</span>
          <span className={pv.package.l && pv.package.w && pv.package.h ? "" : "text-slate-400"}>{t("กล่อง", "Box")} {pv.package.l && pv.package.w && pv.package.h ? t(`${pv.package.l}×${pv.package.w}×${pv.package.h} ซม.`, `${pv.package.l}×${pv.package.w}×${pv.package.h} cm`) : t("— ไม่มี (ไม่ส่ง)", "— none (not sent)")}</span>
          {canEdit && edit !== "weight" && <button type="button" onClick={() => { setEdit("weight"); setVal(pv.package.weight ? String(kgToUnit(pv.package.weight, unit)) : ""); }} className="text-xs text-violet-700 hover:underline">{t("ใส่น้ำหนักสำหรับ TikTok", "Set weight for TikTok")}</button>}
        </div>
        {edit === "weight" && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <input value={val} onChange={(e) => setVal(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="h-8 w-24 rounded-md border border-slate-200 px-2 text-sm" aria-label={t("น้ำหนัก", "Weight")} />
            <select value={unit} onChange={(e) => { const u = e.target.value as WeightUnit; const kg = unitToKg(Number(val) > 0 ? Number(val) : null, unit); setUnit(u); setVal(kg != null ? String(kgToUnit(kg, u)) : ""); }} className="h-8 rounded-md border border-slate-200 bg-white px-1 text-xs" aria-label={t("หน่วยน้ำหนัก", "Weight unit")}>
              <option value="kg">{t("กิโลกรัม", "Kilograms")}</option><option value="g">{t("กรัม", "Grams")}</option>
            </select>
            <button type="button" disabled={saving} onClick={() => void patchExtra({ tiktok_weight: unitToKg(Number(val) > 0 ? Number(val) : null, unit) }, t("บันทึกน้ำหนักแล้ว", "Weight saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "Source:")} {pv.package.src} · {t("ขนาดกล่องแก้ที่หน้าสินค้า (Parent SKU)", "edit box size on the product page (Parent SKU)")}</div>
      </div>

      {/* ตัวเลือก + ราคา */}
      <div className="rounded-xl border border-slate-200 p-3 text-sm">
        <div className="mb-2 text-xs font-medium text-slate-600">
          {t("ตัวเลือก & ราคา", "Options & prices")} ({pv.variants.length.toLocaleString()} SKU{pv.dims.length ? t(` · ชั้น: ${pv.dims.map((d) => `${d.name} (${d.values.length})`).join(" · ")}`, ` · levels: ${pv.dims.map((d) => `${d.name} (${d.values.length})`).join(" · ")}`) : t(" · ตัวเลือกเดียว", " · single option")} · {t(`สต๊อกในร่าง ${pv.stock.qty} ชิ้น/ตัวเลือก`, `draft stock ${pv.stock.qty} per option`)})
        </div>
        {/* ตัวเลือกที่ไม่มีรูป — เตือนก่อนส่ง (สเปก 6 ธ.ค. ส่วน 2 ข้อ 5) */}
        {pv.variants.length > 1 && pv.variants.some((v) => !v.image_ref) && (
          <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Icon name="warning" className="mt-0.5 shrink-0" />
            <span>{pv.variants.filter((v) => !v.image_ref).length.toLocaleString()} {t("ตัวเลือกยังไม่มีรูป", "options have no image")} ({pv.variants.filter((v) => !v.image_ref).slice(0, 6).map((v) => v.code).join(", ")}) — {t("TikTok จะไม่ใส่รูปตัวเลือกให้เลยทั้งชุด ถ้ามีตัวไหนไม่มีรูป · เพิ่มรูปให้ SKU ในระบบก่อน", "TikTok will skip all option images if any option has none · add images to the SKU in the system first")}</span>
          </div>
        )}
        <div className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100">
          {pv.variants.map((v) => (
            <div key={v.sku_id} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 text-xs">
              {v.image_ref ? <img src={listingImgSrc(v.image_ref, 96)} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded border border-dashed border-rose-300 text-[9px] text-rose-500">{t("ไม่มีรูป", "No image")}</span>}
              <div className="min-w-0"><div className="truncate font-mono">{v.code}</div><div className="truncate text-slate-500">{Object.values(v.attrs).join(" · ") || "—"}</div></div>
              <div className="text-right leading-tight">
                <span className={v.price ? "font-medium" : "text-rose-600"}>{v.price ? `${baht(v.price)}฿` : t("ไม่มีราคา", "No price")}</span>
                {v.fake && v.sale && v.sale < v.fake && <span className="block text-[11px] text-slate-400">{t("ขายในระบบ", "System selling price")} {baht(v.sale)}฿</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-slate-400">{t("ราคาบน TikTok = ราคาเต็มในระบบ (ไม่มี = ราคาขาย) · ส่วนลดตั้งโปรโมชันใน Seller Center · แก้ราคาที่หน้า SKU", "TikTok price = full price in the system (none = selling price) · set discounts as promotions in Seller Center · edit prices on the SKU page")}</div>
      </div>

      {/* คุณลักษณะของหมวด — ของกลาง ListingAttrsPanel (แบบ A · เจ้าของเลือก 2026-12-07 ข้อ 1-6) · กรอกในร่าง → ส่งพร้อมตอนสร้าง */}
      {(() => {
        const vals = attrs ?? pv.attrs.values;
        const dirty = !!attrs && !sameAttrState(attrs, pv.attrs.values);
        const setOne = (id: string, v: TtsAttrState[string]) => setAttrs((a) => { const n = { ...(a ?? pv.attrs.values) }; if (v.length) n[id] = v; else delete n[id]; return n; });
        // บันทึกคู่ชื่อช่อง → ค่า ด้วย (ข้อ 6: เปลี่ยนหมวดแล้วย้ายค่าช่องชื่อเดียวกันให้)
        const save = () => { if (attrs) void patchExtra({ tiktok_attrs: attrs, tiktok_attrs_by_name: attrsByName(pv.attrs.fields, attrs) }, t("บันทึกคุณลักษณะแล้ว", "Attributes saved")); };
        return (
          <ListingAttrsPanel platform="tiktok" platformName="TikTok"
            fields={pv.attrs.loaded ? pv.attrs.fields : null} noCategory={!pv.category.id} error={pv.attrs.loaded ? null : t("ดึงช่องของหมวดจาก TikTok ไม่ได้ — กรอกใน Seller Center", "Could not get category fields from TikTok — fill them in Seller Center")}
            values={vals} base={pv.attrs.values} sources={pv.attrs.sources} canEdit={canEdit}
            onSet={setOne} onApply={(patch) => setAttrs((a) => ({ ...(a ?? pv.attrs.values), ...patch }))}
            text={() => suggestText(pv.name.value, pv.description.value)}
            ai={{ platform: "tiktok", name: pv.name.value, description: noteToText(pv.description.value), category: pv.category.label, imageKeys: pv.images.refs.filter((r) => r.startsWith("r2:")).map((r) => r.slice(3)) }}
            defaults={{ rules: pv.attrs.rules, custom: pv.attrs.rulesCustom, brandId: data.brand_id ?? null, onSaved: () => void load() }}
            lost={pv.attrs.lost} resetKey={JSON.stringify(pv.attrs.values)}
            note={t("ฉบับร่างยังไม่บังคับช่อง * แต่ต้องครบก่อนเผยแพร่ · กรอกที่นี่แล้วไม่ต้องไปกรอกใน Seller Center", "Drafts do not require * fields yet, but they must be complete before publishing · fill them here and you need not do it in Seller Center")}
            actions={canEdit && dirty ? (
              <>
                <button type="button" disabled={saving} onClick={save} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง TikTok", "Save to TikTok draft")}</button>
                <button type="button" onClick={() => setAttrs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              </>
            ) : null} />
        );
      })()}

      {/* ตัวเลือกการจัดส่ง (ตัวเดียวกับลิ้นชัก) — แก้แล้วกดบันทึกลงร่าง · ส่งตอนสร้าง */}
      {(() => {
        const value = dlv === undefined ? pv.delivery.ids : dlv;
        const dirty = !sameDelivery(value, pv.delivery.ids);
        return (
          <div>
            <TiktokDeliveryBox by={{ brandId: data.brand_id ?? null }} value={value} base={pv.delivery.ids} can={canEdit && !saving} onChange={(v) => setDlv(v)} weightKg={pv.package.weight} />
            {canEdit && dirty && (
              <div className="mt-1.5 flex justify-end gap-1.5">
                <button type="button" disabled={saving || (value != null && value.length === 0)} onClick={() => void patchExtra({ tiktok_delivery: value }, value == null ? t("ใช้การจัดส่งค่าเริ่มต้นของร้านแล้ว", "Now using the shop default delivery") : t("บันทึกตัวเลือกการจัดส่งลงร่างแล้ว", "Delivery options saved to draft"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง TikTok", "Save to TikTok draft")}</button>
                <button type="button" onClick={() => setDlv(undefined)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              </div>
            )}
          </div>
        );
      })()}

      {/* เก็บเงินปลายทาง + ตารางขนาด */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <div className="mb-2 text-xs font-medium text-slate-600">{t("เก็บเงินปลายทาง (COD)", "Cash on delivery (COD)")}</div>
          {pv.cod.supported === false
            ? <p className="text-xs text-slate-500">{t("หมวดนี้ TikTok ไม่รองรับเก็บเงินปลายทาง", "TikTok does not support cash on delivery for this category")}</p>
            : canEdit
              ? <ToggleSwitch on={!!pv.cod.value} disabled={saving} size="sm" label={<span className="text-sm text-slate-700">{pv.cod.value ? t("เปิดให้เก็บเงินปลายทาง", "Cash on delivery on") : pv.cod.value === false ? t("ปิด", "Off") : t("ใช้ค่าเริ่มต้นของร้าน", "Use shop default")}</span>} onChange={(on) => void patchExtra({ tiktok_cod: on }, on ? t("เปิด COD ในร่างแล้ว", "COD turned on in draft") : t("ปิด COD ในร่างแล้ว", "COD turned off in draft"))} />
              : <span className="text-sm text-slate-700">{pv.cod.value == null ? t("ค่าเริ่มต้นของร้าน", "Shop default") : pv.cod.value ? t("เปิด", "On") : t("ปิด", "Off")}</span>}
        </div>
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600">
            {t("ตารางขนาด", "Size chart")} {pv.sizeChart.required && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-normal text-rose-700">{t("หมวดนี้บังคับ", "Required for this category")}</span>}
          </div>
          {/* รูป หรือ แม่แบบตาราง (กรอกเป็นแถว) — ตัวเดียวกับลิ้นชัก · เลือกแล้วเก็บในร่าง (ส่งตอนสร้าง) */}
          <TiktokSizeChartBox by={{ brandId: data.brand_id ?? null }} categoryId={pv.category.id}
            rules={{ codSupported: pv.cod.supported, sizeChartSupported: pv.sizeChart.supported, sizeChartRequired: pv.sizeChart.required, ...(pv.sizeChart.size ? { size: pv.sizeChart.size } : {}) }}
            value={pv.sizeChart.ref} baseRef={pv.sizeChart.ref} can={canEdit && !saving}
            onChange={(ref) => { if (ref === pv.sizeChart.ref) return; void patchExtra({ tiktok_size_chart: ref }, ref?.startsWith("tpl:") ? t("บันทึกแม่แบบตารางขนาดในร่างแล้ว", "Size chart template saved to draft") : t("บันทึกรูปตารางขนาดแล้ว", "Size chart image saved")); }}
            matchedParent={parentId} matchedCode={pv.parent_code}
            extraActions={pv.sizeChart.ref ? <button type="button" disabled={saving} onClick={() => { const ex = { ...pv.draft_extra }; delete ex.tiktok_size_chart; void patch({ extra: ex }, t("เอาตารางขนาดออกแล้ว", "Size chart removed")); }} className="text-rose-600 hover:underline">{t("เอาออก", "Remove")}</button> : null} />
        </div>
      </div>
    </div>
  );
}

/** ครั้งล่าสุดที่กดลงบน TikTok (จากร่าง) — สร้างแล้ว / ไม่สำเร็จ (เหตุผล) / กำลังสร้าง */
function LastAttemptBox({ a }: { a: LastAttempt }) {
  const t = useT();
  const when = thDateTime(a.at);
  if (a.product_id) {
    return (
      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <Icon name="done" /> {t("สร้างฉบับร่างบน TikTok แล้ว", "Draft created on TikTok")} #{a.product_id}{when ? ` (${when})` : ""} — {t("ไปที่ Seller Center › สินค้า › ฉบับร่าง เพื่อตรวจ กรอกช่องที่เหลือ แก้สต๊อก แล้วกดเผยแพร่", "go to Seller Center › Products › Drafts to check, fill the remaining fields, set stock, then publish")}
      </p>
    );
  }
  if (a.status === "failed") {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
        <div className="font-medium"><Icon name="warning" /> {t("ครั้งล่าสุดที่กดลง", "Last listing attempt")}{when ? ` (${when})` : ""}: {t("ไม่สำเร็จ", "failed")}</div>
        {a.error && <div className="mt-0.5">{a.error}</div>}
        <div className="mt-0.5 text-rose-700/80">{t("ยังไม่ได้สร้างอะไรบน TikTok — แก้ตามเหตุผลแล้วกดลงใหม่ได้", "Nothing was created on TikTok — fix the reason above and list again")}</div>
      </div>
    );
  }
  if (a.status === "creating") {
    return <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon name="refresh" /> {t("กำลังสร้างบน TikTok", "Creating on TikTok")}{when ? t(` (เริ่ม ${when})`, ` (started ${when})`) : ""} — {t("ถ้าค้างเกิน 3 นาที ให้ดูฉบับร่างใน Seller Center ก่อนกดใหม่", "if stuck for over 3 minutes, check drafts in Seller Center before retrying")}</p>;
  }
  return null;
}
