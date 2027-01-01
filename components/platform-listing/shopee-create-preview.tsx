"use client";

/**
 * ดูและแก้ก่อนลงสินค้าใหม่บน Shopee (เฟส 5A · ของกลาง) — แท็บ Shopee ในตัวช่วยลงสินค้า (AddToPlatformWizard ขั้น "ดูและแก้")
 * --------------------------------------------------------------------------
 * ข้อมูล = GET /api/shopee/create-product?parent_sku_id= (ตัวประกอบเดียวกับตอนลงจริง — lib/shopee-create-plan)
 * แก้แล้วเขียนลง "ร่าง Shopee" (PATCH /api/product-platforms) — ไม่แก้ข้อมูลสินค้าในระบบ:
 *   ชื่อ / รายละเอียด / หมวด → ร่าง · รูป → extra.shopee_images · น้ำหนัก (แทนของสินค้า) → extra.shopee_weight · ช่องของหมวด → extra.shopee_attrs
 *   ขนส่ง (ติ๊กเปิด/ปิด · เจ้าของขอ 2026-11-15) → extra.shopee_logistics · ช่องของหมวด: บอกที่มา + แนะนำจากข้อความ (ฟรี) / AI ช่วยเติม (ของกลาง ../platform-catalog/attr-suggest-box)
 * ลงแบบ "ปิดขาย" + สต๊อก 0 เสมอ (BigSeller ยังคุมสต๊อก) · 5B: ลงจริงจากขั้นสุดท้ายของตัวช่วย (POST /api/shopee/create-product)
 * รอบ LY22 (เจ้าของเลือก 2026-11-20): ตารางตัวเลือกแก้ได้ในร่าง — ราคา (extra.shopee_prices) · ชื่อสีจาก Color Platform [TH] (extra.shopee_option_names)
 *   · รูปประจำสี (extra.shopee_option_images) · สต๊อกล็อก 0 · ปุ่มกลับไปใช้ค่าจากระบบ — ไม่เขียนกลับข้อมูลสินค้าในระบบ
 *   ช่องของหมวด: ค่าเริ่มต้นของร้าน (ป๊อป AttrDefaultsDialog · ui_config) + ขนาด/รับประกันจากสินค้า · รายละเอียดเต็ม กดย่อ/ขยาย
 *   บันทึกลงร่างทุกครั้ง กด "ย้อนกลับ" ในแจ้งผลได้ (คืนร่างก่อนหน้า)
 * ของกลางที่ใช้: ListingImageGrid/ListingImagePicker (รูป) · PlatformCategoryPicker (หมวด) · LazadaAttrField + ttsAttrDef (ช่องของหมวด)
 *   · AttrDefaultsDialog (ค่าเริ่มต้นของร้าน) · ListingVariantTable (ตารางตัวเลือก · ตัวเดียวกับ Lazada) · ListingDescriptionBox (รายละเอียด) · state-views · Icon
 * แบรนด์ (เจ้าของเลือก 2026-12-14 ข้อ B-F): ช่องแบรนด์กลาง ShopBrandEditor — อัตโนมัติ / ไม่มีแบรนด์ / เลือกจากรายชื่อแบรนด์ที่หมวดนี้รับ → extra.shopee_brand
 *   ("none" | { id, name } · ลบ = อัตโนมัติ · กติกา lib/shopee-create-plan pickShopeeBrand) · กล่องแดงโดนปัดเพราะแบรนด์ = ปุ่ม "ส่งใหม่แบบไม่มีแบรนด์" (ตั้งร่าง ไม่ส่งเอง)
 *   แถว "ส่งไปร้าน" = บัญชีร้านที่ใช้ (ขายผ่านร้านของแบรนด์อื่น · lib/shop-host-brand)
 * ห้ามใช้: แก้สินค้าที่มีบน Shopee แล้ว (ใช้ลิ้นชักสินค้าบนร้าน)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PlatformCategoryPicker } from "@/components/platform-category-picker";
import { ListingImageGrid, ListingImagePicker, listingImgSrc, useSystemImages } from "@/components/platform-catalog/listing-images";
import { LazadaAttrField } from "@/components/platform-catalog/lazada-listing-panels";
import { useWeightUnit } from "@/components/platform-catalog/weight-unit";
import { kgToUnit, sameAttrState, ttsAttrDef, ttsAttrFromText, ttsAttrToText, unitToKg, type TtsAttrState, type WeightUnit } from "@/lib/tiktok-attrs";
import type { ShopeeCreatePreview } from "@/lib/shopee-create-plan";
import { ToggleSwitch } from "@/components/toggle-switch";
import { AttrSuggestButtons, AttrSuggestPanel, applyAttrHits, useAttrSuggest, type AttrSuggestSource } from "@/components/platform-catalog/attr-suggest-box";
import { AttrDefaultsDialog } from "@/components/platform-catalog/attr-defaults-dialog";
import { ListingVariantTable, NO_VARIANT_EDIT, variantName, type VariantEdit, type VariantTableRow } from "@/components/platform-listing/listing-variant-table";
import { ListingDescriptionBox } from "@/components/platform-listing/listing-description-box";
import { DraftTranslate } from "@/components/field-translate";
import { ShopAccountLine, ShopBrandEditor } from "@/components/platform-listing/shop-brand-editor";
import { isShopeeBrandInvalid, SHOPEE_BRAND_NONE } from "@/lib/shopee-create-plan";
import type { ShopAccount } from "@/lib/shop-host-brand";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

type LastAttempt = { status: string | null; at: string | null; error: string | null; product_id: string | null };
type Resp = { preview: ShopeeCreatePreview | null; blockers?: string[]; live?: boolean; platform_id?: string; brand_id?: string | null; shop_account?: ShopAccount; last_attempt?: LastAttempt | null; error: string | null };
type EditKey = "name" | "desc" | "weight" | null;
const baht = (n: number | null) => (n == null ? "—" : n.toLocaleString("th-TH"));
const thDateTime = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

export function ShopeeCreatePreviewEditor({ parentId, canEdit, onLoaded }: {
  parentId: string;
  canEdit: boolean;
  /** โหลดแล้ว — ให้ตัวช่วยรู้จำนวนข้อที่ขาด */
  onLoaded?: (pv: ShopeeCreatePreview, blockers: string[]) => void;
}) {
  const toast = useToast();
  const t = useT();
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<EditKey>(null);
  const [val, setVal] = useState("");
  const [imgs, setImgs] = useState<string[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [attrs, setAttrs] = useState<TtsAttrState | null>(null);
  const [moreAttrs, setMoreAttrs] = useState(false);
  const [attrSrc, setAttrSrc] = useState<Record<string, AttrSuggestSource>>({});   // ช่องที่เพิ่งเติมจากตัวแนะนำ (ยังไม่บันทึก)
  const [logs, setLogs] = useState<number[] | null>(null);                          // ขนส่งที่ติ๊กไว้ (ยังไม่บันทึก)
  const [vEdit, setVEdit] = useState<VariantEdit>(NO_VARIANT_EDIT);                  // ตารางตัวเลือกที่แก้ (ยังไม่บันทึก)
  const [optPick, setOptPick] = useState<string | null>(null);                       // เลือกรูปสีให้แถวนี้ (sku_id)
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [unit, setUnit] = useWeightUnit();
  const sys = useSystemImages(parentId);
  const pvx = data?.preview ?? null;
  const sug = useAttrSuggest({
    fields: pvx?.attrs.fields ?? [], values: attrs ?? pvx?.attrs.values ?? {},
    text: () => `${pvx?.name.value ?? ""}\n${pvx?.description.value ?? ""}`,
    ai: pvx && canEdit ? { platform: "Shopee", name: pvx.name.value, description: pvx.description.value, category: pvx.category.label, imageKeys: pvx.images.refs.filter((r) => r.startsWith("r2:")).map((r) => r.slice(3)) } : null,
  });

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await apiFetch(`/api/shopee/create-product?parent_sku_id=${encodeURIComponent(parentId)}`).then((r) => r.json()) as Resp;
      if (j.error || !j.preview) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
      setData(j); setImgs(null); setAttrs(null); setAttrSrc({}); setLogs(null); setVEdit(NO_VARIANT_EDIT); onLoaded?.(j.preview, j.blockers ?? []);
    } catch (e) { setErr((e as Error).message || tr("โหลดไม่สำเร็จ", "Could not load")); }
  }, [parentId, onLoaded]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const pv = data?.preview ?? null;
  /** undo = ก้อนที่ส่งซ้ำเพื่อคืนค่าก่อนหน้า (ปุ่ม "ย้อนกลับ" ในแจ้งผล 5 วินาที) */
  const patch = async (body: Record<string, unknown>, okMsg: string, undo?: Record<string, unknown>) => {
    if (!pv || !data?.platform_id) return;
    setSaving(true);
    try {
      const r = await apiFetch("/api/product-platforms", { method: "PATCH", body: JSON.stringify({ parent_sku_id: parentId, platform_id: data.platform_id, ...body }) });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      if (undo) toast.undo(okMsg, () => void patch(undo, t("ย้อนกลับแล้ว", "Undone"))); else toast.success(okMsg);
      setEdit(null); await load();
    } catch (e) { toast.error((e as Error).message || t("บันทึกไม่สำเร็จ", "Could not save")); }
    finally { setSaving(false); }
  };
  const prevExtra = () => ({ extra: { ...(pv?.draft_extra ?? {}) } });
  const patchExtra = (partial: Record<string, unknown>, okMsg: string) => patch({ extra: { ...(pv?.draft_extra ?? {}), ...partial } }, okMsg, prevExtra());
  const dropExtra = (key: string | string[], okMsg: string) => { const ex = { ...(pv?.draft_extra ?? {}) }; for (const k of [key].flat()) delete ex[k]; return patch({ extra: ex }, okMsg, prevExtra()); };

  if (err) return <ErrorState title={t("โหลดข้อมูลที่จะส่ง Shopee ไม่สำเร็จ", "Could not load the data to send to Shopee")} hint={err} onRetry={() => void load()} className="py-6" />;
  if (!pv || !data) return <LoadingState label={t("กำลังเตรียมข้อมูลที่จะส่ง Shopee (ดึงหมวด/ช่องบังคับจากร้าน)…", "Preparing the data to send to Shopee (loading category and required fields from the shop)…")} className="py-6" />;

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
              <button type="button" disabled={saving} onClick={() => opts.save(val)} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง Shopee", "Save to Shopee draft")}</button>
              <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2">
            <div className={`min-w-0 flex-1 break-words text-sm ${opts.bad ? "text-rose-600" : "text-slate-800"}`}>{shown}</div>
            {canEdit && <button type="button" onClick={() => { setEdit(k); setVal(start); }} className="shrink-0 text-xs text-violet-700 hover:underline">{t("แก้", "Edit")}</button>}
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "From:")} {src}</div>
      </div>
    </div>
  );

  // ช่องของหมวด: บังคับก่อน · ที่เหลือซ่อนไว้
  const fields = pv.attrs.fields;
  const vals = attrs ?? pv.attrs.values;
  const attrDirty = !!attrs && !sameAttrState(attrs, pv.attrs.values);
  // โชว์ก่อน: ช่องบังคับ + ช่องที่มีค่าแล้ว (ร่าง/ค่าเริ่มต้นของร้าน/จากสินค้า) · ที่เหลือซ่อนไว้
  const shownFirst = (f: (typeof fields)[number]) => f.required || (pv.attrs.values[f.id] ?? []).length > 0;
  const mainFields = fields.filter(shownFirst);
  const restFields = fields.filter((f) => !shownFirst(f));

  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
        <Icon name="info" /> {t("ลงแบบ", "Always listed as")} <b>{t("ปิดขาย", "not on sale")}</b> + <b>{t("สต๊อก 0", "stock 0")}</b> {t("เสมอ (BigSeller ยังคุมสต๊อก) — หลังลง ตรวจ/แก้ในลิ้นชักสินค้าบนร้าน แล้วค่อยเปิดขายและใส่สต๊อก", "(BigSeller still controls stock) — after listing, check/edit in the shop product drawer, then put it on sale and add stock")}
        {!data.live && <> · <b>{t("ตอนนี้ยังลงจริงไม่ได้", "Live listing is not available yet")}</b> {t("(ดูก่อนส่ง + บันทึกร่างไว้ก่อน)", "(preview and save a draft for now)")}</>}
      </p>
      {data.last_attempt && <LastAttemptBox a={data.last_attempt} saving={saving}
        onRetryNoBrand={canEdit && pv.brand.mode !== "none" && data.last_attempt.status === "failed" && isShopeeBrandInvalid(data.last_attempt.error)
          ? () => void patchExtra({ shopee_brand: SHOPEE_BRAND_NONE }, t("ตั้งเป็นไม่มีแบรนด์แล้ว — กดลงสินค้าใหม่ได้เลย (ยังต้องยืนยันก่อนส่ง)", "Set to no brand — you can list again now (you'll still confirm before sending)"))
          : undefined} />}
      {(pv.missing.length > 0 || blockers.length > 0) && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {pv.missing.length > 0 && <div><Icon name="warning" /> {t("ต้องแก้ก่อนลง:", "Fix before listing:")} {pv.missing.join(" · ")}</div>}
          {blockers.map((b) => <div key={b}><Icon name="warning" /> {b}</div>)}
        </div>
      )}
      {pv.warnings.length > 0 && <ul className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{pv.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

      {/* รูป */}
      <div>
        <ListingImageGrid images={curImgs} onChange={(next) => setImgs(next)} canEdit={canEdit} max={pv.images.max} platformName="Shopee" dragGroup="shopee-create-images"
          onOpen={() => {}} onAdd={() => { setPicker(true); sys.load(); }} canAdd={canEdit}
          note={t(`รูปแรก = ปก · Shopee ต้องมี ${pv.images.min}–${pv.images.max} รูป · ระบบทำเป็น JPG จัตุรัสพื้นขาวแล้วฝากกับ Shopee ให้ตอนลง`, `First image = cover · Shopee needs ${pv.images.min}–${pv.images.max} images · They are made into square white-background JPGs and uploaded to Shopee when listing`)} />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span>{t("มาจาก:", "From:")} {imgDirty ? t("ที่เลือกตอนนี้ (ยังไม่บันทึก)", "current selection (not saved)") : pv.images.src}</span>
          {canEdit && imgDirty && <button type="button" disabled={saving || curImgs.length === 0} onClick={() => void patchExtra({ shopee_images: curImgs }, t("บันทึกรูปแล้ว", "Images saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกรูปที่เลือก", "Save selected images")}</button>}
          {canEdit && imgDirty && <button type="button" onClick={() => setImgs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>}
          {canEdit && !imgDirty && pv.images.custom && <button type="button" disabled={saving} onClick={() => void dropExtra("shopee_images", t("กลับไปใช้รูปอัตโนมัติ", "Back to automatic images"))} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("กลับไปใช้รูปอัตโนมัติ", "Use automatic images")}</button>}
        </div>
        <ListingImagePicker open={picker} onClose={() => setPicker(false)} mode="product" title={t("เลือกรูปสินค้าสำหรับ Shopee", "Choose product images for Shopee")}
          description={t(`เลือกได้อีก ${Math.max(0, pv.images.max - curImgs.length)} รูป (Shopee รับไม่เกิน ${pv.images.max})`, `You can add ${Math.max(0, pv.images.max - curImgs.length)} more (Shopee allows up to ${pv.images.max})`)}
          matchedParent={parentId} matchedCode={pv.parent_code} sysImages={sys.images} isUsed={(ref) => curImgs.includes(ref)} full={curImgs.length >= pv.images.max}
          onPick={(ref) => setImgs((xs) => [...(xs ?? pv.images.refs), ref].slice(0, pv.images.max))} storageKey="shopee-create-image-picker" />
      </div>

      {/* ข้อความ + หมวด + แบรนด์ */}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
        {fieldRow("name", t("ชื่อ", "Name"), pv.name.value || t("(ยังไม่มีชื่อ)", "(no name yet)"), pv.name.src, pv.name.value, { bad: !pv.name.value, save: (v) => void patch({ title: v.trim() || null }, t("บันทึกชื่อแล้ว", "Name saved")) })}
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("หมวด Shopee", "Shopee category")}</span>
          <div className="min-w-0">
            <div className={`text-sm ${pv.category.id ? "text-slate-800" : "text-rose-600"}`}>{pv.category.label || t("ยังไม่ได้เลือก — ต้องเลือกก่อนลง", "Not selected — required before listing")}</div>
            <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "From:")} {pv.category.src}</div>
            {canEdit && pv.category.id && pv.category.label && (pv.category.kind === "recommend" || pv.category.kind === "same_type") && (
              <button type="button" disabled={saving} onClick={() => void patch({ category_path: pv.category.label }, t("ยืนยันหมวดแล้ว", "Category confirmed"))}
                className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50"><Icon name="done" />{t("ใช้หมวดนี้", "Use this category")}</button>
            )}
            {canEdit && pv.category.candidates.filter((c) => c.id !== pv.category.id).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                <span className="text-[11px] text-slate-500">{t("หมวดอื่นที่น่าจะใช่:", "Other likely categories:")}</span>
                {pv.category.candidates.filter((c) => c.id !== pv.category.id).map((c) => (
                  <button key={c.id} type="button" disabled={saving} title={c.src} onClick={() => void patch({ category_path: c.label }, t("บันทึกหมวดแล้ว", "Category saved"))}
                    className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:border-violet-300 hover:bg-violet-50 disabled:opacity-50">{c.label}</button>
                ))}
              </div>
            )}
            {canEdit && data.platform_id && <div className="mt-1.5 max-w-md"><PlatformCategoryPicker platformId={data.platform_id} placeholder={t("เลือกหมวด Shopee เอง (พิมพ์ค้น เช่น กระเป๋า / wallet)", "Choose a Shopee category yourself (type to search, e.g. wallet)")} onPick={(label) => void patch({ category_path: label }, t("บันทึกหมวดแล้ว", "Category saved"))} /></div>}
          </div>
        </div>
        <ShopAccountLine account={data.shop_account} platformName="Shopee" />
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
          {(() => {
            // ช่องแบรนด์กลาง · ข้อ 4: Shopee เคยปัด (จดต่อหมวด หรือครั้งล่าสุดโดนปัด) = ป้ายเหลือง
            const la = data.last_attempt;
            const lastRejected = !!la && la.status === "failed" && isShopeeBrandInvalid(la.error) && pv.brand.id > 0;
            const warning = pv.brand.rejected ? t(`Shopee เคยปัดแบรนด์ "${pv.brand.rejected}" ในหมวดนี้ — ระบบใส่ "ไม่มีแบรนด์" ให้แล้ว`, `Shopee rejected "${pv.brand.rejected}" in this category before — sending "No brand"`)
              : lastRejected ? t(`ครั้งล่าสุด Shopee ปัดแบรนด์ "${pv.brand.name}" — ลองไม่มีแบรนด์ หรือเลือกแบรนด์อื่นจากรายชื่อ`, `Shopee rejected "${pv.brand.name}" last time — try no brand or pick another brand`)
              : pv.brand.warning;
            return (
              <ShopBrandEditor value={pv.brand.name} noBrand={pv.brand.id === 0} src={pv.brand.src} mode={pv.brand.mode} canEdit={canEdit} saving={saving}
                autoTitle={t("หาชื่อแบรนด์ในรายชื่อแบรนด์ที่หมวดนี้รับ → แบรนด์ของสินค้าแบบบนร้าน → ไม่มีแบรนด์", "Look the brand up in this category's brand list → template item's brand → no brand")}
                onAuto={() => void dropExtra(["shopee_brand"], t("แบรนด์กลับไปอัตโนมัติแล้ว", "Brand set back to auto"))}
                onNone={() => void patchExtra({ shopee_brand: SHOPEE_BRAND_NONE }, t("ตั้งเป็นไม่มีแบรนด์แล้ว", "Set to no brand"))}
                pick={pv.brand.options ? {
                  options: pv.brand.options.map((o) => ({ value: String(o.id), label: o.name })),
                  current: pv.brand.mode === "pick" ? String(pv.brand.id) : null,
                  placeholder: t("เลือกจากแบรนด์ที่ Shopee รับในหมวดนี้…", "Pick from brands Shopee accepts here…"),
                  emptyText: pv.category.id ? t("หมวดนี้ไม่มีแบรนด์ที่ชื่อตรงกับสินค้า", "No matching brand in this category") : undefined,
                  onPick: (v) => { const o = pv.brand.options?.find((x) => String(x.id) === v); if (o) void patchExtra({ shopee_brand: { id: o.id, name: o.name } }, t(`ตั้งแบรนด์เป็น ${o.name} แล้ว`, `Brand set to ${o.name}`)); },
                } : undefined}
                warning={warning}
                hint={t("อยากใช้แบรนด์จริงแต่ไม่อยู่ในรายชื่อ: ลงทะเบียนแบรนด์ในหมวดนี้ที่ Shopee Seller Centre ก่อน · ตั้งที่นี่เปลี่ยนแค่ร่าง Shopee แบรนด์ใน ERP ไม่เปลี่ยน", "To use a real brand that isn't listed, register it for this category in Shopee Seller Centre first. This only changes the Shopee draft; the ERP brand stays the same.")} />
            );
          })()}
        </div>
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">{t("รายละเอียด", "Description")}</span>
          <div className="min-w-0">
            <ListingDescriptionBox platformName="Shopee" text={pv.description.value} src={pv.description.src} canEdit={canEdit} saving={saving} required
              onSave={(v) => void patch({ description: v.trim() || null }, t("บันทึกรายละเอียดแล้ว", "Description saved"), { description: pv.description.value || null })}
              note={<><Icon name="image" /> {t("รูปในรายละเอียด: ร้านนี้ได้สิทธิ์ใส่รูปแล้ว — ส่งเป็นข้อความ + รูปต่อท้าย (ฝากรูปไม่ได้ = ส่งข้อความอย่างเดียว)", "Description images: this shop is allowed to add images — sent as text followed by images (if upload fails, only the text is sent)")}</>}
              images={pv.descImages ? { ...pv.descImages, parentId, parentCode: pv.parent_code,
                onSave: (refs) => void patchExtra({ shopee_desc_images: refs }, refs.length ? t("บันทึกรูปในรายละเอียดแล้ว", "Description images saved") : t("เอารูปในรายละเอียดออกแล้ว", "Description images removed")),
                onReset: () => void dropExtra(["shopee_desc_images"], t("กลับไปใช้รูปอัตโนมัติ", "Back to automatic images")),
                // ข้อ 3: ใช้รูปชุดเดียวกับ Lazada (เฉพาะที่เลือกไว้ในร่าง Lazada และยังไม่เหมือนกัน)
                actions: pv.descImages.lazadaRefs && pv.descImages.lazadaRefs.join("|") !== pv.descImages.refs.join("|")
                  ? [{ label: t("ใช้รูปชุดเดียวกับ Lazada", "Use the same images as Lazada"), onClick: () => void patchExtra({ shopee_desc_images: pv.descImages.lazadaRefs!.slice(0, pv.descImages.max) }, t("ใช้รูปชุดเดียวกับ Lazada แล้ว", "Now using the same images as Lazada")) }] : undefined,
                // ข้อ 2: เตือนรูปไม่คม
                warning: pv.descImages.lowRes.length ? `${t("รูปที่", "Image")} ${pv.descImages.lowRes.map((r) => pv.descImages.refs.indexOf(r) + 1).filter((n) => n > 0).join(", ")} ${t("กว้างไม่ถึง 800px — บนร้านอาจไม่คม", "narrower than 800px — may look blurry on the shop")}` : null,
              } : undefined} />
          </div>
        </div>
      </div>

      {/* พัสดุ + ขนส่ง */}
      <div className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
        <div className="mb-1 text-xs font-medium text-slate-600">{t("พัสดุ & ขนส่ง", "Parcel & shipping")}</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <span className={pv.weight.kg ? "" : "text-rose-600"}>{t("น้ำหนัก", "Weight")} {pv.weight.kg ? `${pv.weight.kg} ${t("กก.", "kg")}` : t("— ยังไม่มี (Shopee บังคับ)", "— not set (required by Shopee)")}</span>
          <span className={pv.box.l && pv.box.w && pv.box.h ? "" : pv.box.mandatory ? "text-rose-600" : "text-slate-400"}>{t("กล่อง", "Box")} {pv.box.l && pv.box.w && pv.box.h ? `${pv.box.l}×${pv.box.w}×${pv.box.h} ${t("ซม.", "cm")}` : pv.box.mandatory ? t("— หมวดนี้บังคับ", "— required for this category") : t("— ไม่มี (ไม่บังคับ)", "— none (optional)")}</span>
          {canEdit && edit !== "weight" && <button type="button" onClick={() => { setEdit("weight"); setVal(pv.weight.kg ? String(kgToUnit(pv.weight.kg, unit)) : ""); }} className="text-xs text-violet-700 hover:underline">{t("ใส่น้ำหนักสำหรับ Shopee", "Set weight for Shopee")}</button>}
        </div>
        {edit === "weight" && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <input value={val} onChange={(e) => setVal(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="h-8 w-24 rounded-md border border-slate-200 px-2 text-sm" aria-label={t("น้ำหนัก", "Weight")} />
            <select value={unit} onChange={(e) => { const u = e.target.value as WeightUnit; const kg = unitToKg(Number(val) > 0 ? Number(val) : null, unit); setUnit(u); setVal(kg != null ? String(kgToUnit(kg, u)) : ""); }} className="h-8 rounded-md border border-slate-200 bg-white px-1 text-xs" aria-label={t("หน่วยน้ำหนัก", "Weight unit")}>
              <option value="kg">{t("กิโลกรัม", "Kilograms")}</option><option value="g">{t("กรัม", "Grams")}</option>
            </select>
            <button type="button" disabled={saving} onClick={() => void patchExtra({ shopee_weight: unitToKg(Number(val) > 0 ? Number(val) : null, unit) }, t("บันทึกน้ำหนักแล้ว", "Weight saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">{t("น้ำหนักมาจาก:", "Weight from:")} {pv.weight.src} · {t("ขนาดกล่องแก้ที่หน้าสินค้า (Parent SKU)", "edit box size on the product page (Parent SKU)")}</div>
        {(() => {
          const baseOn = pv.logistics.options.filter((o) => o.on).map((o) => o.id);
          const cur = logs ?? baseOn;
          const logDirty = !!logs && [...logs].sort().join(",") !== [...baseOn].sort().join(",");
          return (
            <div className="mt-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>{t("ขนส่ง (ติ๊กเปิด/ปิดได้)", "Shipping (toggle on/off)")}{pv.daysToShip ? <span className="text-slate-500"> · {t(`ส่งภายใน ${pv.daysToShip} วัน (ไม่ใช่พรีออเดอร์)`, `ships within ${pv.daysToShip} days (not pre-order)`)}</span> : null}</span>
                {canEdit && logDirty && (
                  <div className="flex gap-1.5">
                    <button type="button" disabled={saving || cur.length === 0} onClick={() => void patchExtra({ shopee_logistics: cur }, t("บันทึกขนส่งแล้ว", "Shipping saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง Shopee", "Save to Shopee draft")}</button>
                    <button type="button" onClick={() => setLogs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
                  </div>
                )}
                {canEdit && !logDirty && pv.logistics.custom && <button type="button" disabled={saving} onClick={() => void dropExtra("shopee_logistics", t("กลับไปใช้ขนส่งค่าเริ่ม", "Back to default shipping"))} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("กลับไปใช้ค่าเริ่ม", "Use default")}</button>}
              </div>
              {pv.logistics.options.length === 0 ? <p className="text-xs text-rose-600">{t("ไม่พบขนส่ง — ต้องมีสินค้าแบรนด์เดียวกันขายอยู่บนร้านอย่างน้อย 1 ตัว", "No shipping options found — at least one product of the same brand must be on sale in the shop")}</p> : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {pv.logistics.options.map((o) => {
                    const on = cur.includes(o.id);
                    return (
                      <div key={o.id} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                        <ToggleSwitch on={on} size="sm" disabled={!canEdit || o.forced || (!!o.blocked && !on)} title={o.forced ? t("ร้านบังคับเปิดขนส่งนี้", "The shop requires this courier") : o.blocked ?? (on ? t("ปิดขนส่งนี้", "Turn off this courier") : t("เปิดขนส่งนี้", "Turn on this courier"))}
                          onChange={(v) => setLogs(() => { const s = new Set(cur); if (v) s.add(o.id); else s.delete(o.id); return [...s]; })} />
                        <span className={`min-w-0 flex-1 ${on ? "text-slate-800" : "text-slate-400"}`}>
                          {o.name}{o.forced ? <span className="text-[11px] text-slate-400"> · {t("ร้านบังคับเปิด", "required by shop")}</span> : null}
                          {o.blocked && <span className="block text-[11px] text-amber-700">{o.blocked}</span>}
                        </span>
                        <span className={on ? "text-slate-600" : "text-slate-300"}>{o.fee == null ? t("ตามน้ำหนัก", "By weight") : o.fee === 0 ? "฿0" : `฿${o.fee.toLocaleString("th-TH")}`}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="mt-0.5 text-[11px] text-slate-400">{t("มาจาก:", "From:")} {pv.logistics.src} · {t("ค่าส่งเป็นค่าประมาณตามน้ำหนัก (Shopee คิดจริงตอนสั่งซื้อ)", "shipping fee is a weight-based estimate (Shopee calculates it at checkout)")}</div>
            </div>
          );
        })()}
      </div>

      {/* ตัวเลือก + ราคา (แก้ในร่าง Shopee ได้ · ไม่แก้ระบบ) */}
      {(() => {
        const colorDim = pv.dims[0]?.key === "color" ? pv.dims[0] : null;
        const others = pv.dims.filter((d) => d !== colorDim);
        const rows: VariantTableRow[] = pv.variants.map((v) => ({
          sku_id: v.sku_id, code: v.code, color: colorDim ? v.attrs[colorDim.name] ?? null : null, color_base: v.color_base, color_custom: v.color_custom,
          others: others.map((d) => v.attrs[d.name] ?? ""), price: v.price, price_base: v.price_base, price_custom: v.price_custom,
          price_note: v.fake && v.sale && v.sale < v.fake ? t(`ขายในระบบ ${baht(v.sale)}฿`, `ERP selling price ${baht(v.sale)}฿`) : null,
          images: v.image_ref ? [v.image_ref] : [], image_base: v.image_base, image_custom: v.image_custom,
        }));
        return (
          <>
            <ListingVariantTable rows={rows} platformName="Shopee" colorLabel={colorDim ? t("ชื่อสีบน Shopee", "Color name on Shopee") : null} otherLabels={others.map((d) => d.name)} colorChoices={pv.colorChoices}
              stock={pv.stock} canEdit={canEdit} saving={saving} edit={vEdit} setEdit={setVEdit} imageMode="single" imageTitle={t("เลือกรูปประจำสี", "Choose the color's image")}
              onImageClick={colorDim ? (row) => { setOptPick(row.sku_id); sys.load(); } : undefined}
              onSave={(r) => void patchExtra({ shopee_prices: r.prices, shopee_option_names: r.names, shopee_option_images: r.imgs }, t("บันทึกตัวเลือกลงร่าง Shopee แล้ว", "Options saved to Shopee draft"))}
              onRevertAll={() => void dropExtra(["shopee_prices", "shopee_option_names", "shopee_option_images"], t("กลับไปใช้ราคา/ชื่อสี/รูปจากระบบแล้ว", "Back to ERP prices/color names/images"))}
              footnote={t("ราคาตั้ง = ราคาเต็มในระบบ (ไม่มี = ราคาขาย) · ส่วนลดทำด้วยโปรโมชันของร้าน", "List price = ERP full price (if none, selling price) · Discounts are done with shop promotions")} />
            <ListingImagePicker open={!!optPick} onClose={() => setOptPick(null)} mode="variant" title={t("เลือกรูปประจำสี", "Choose the color's image")}
              description={t("รูปนี้จะขึ้นตอนลูกค้ากดเลือกสีบน Shopee (ใช้กับทุกแถวที่เป็นสีเดียวกัน)", "Shown when a customer picks this color on Shopee (applies to every row of the same color)")} shopImages={curImgs} shopLabel={t("รูปที่จะส่ง (รูปสินค้า)", "Images to send (product images)")}
              matchedParent={parentId} matchedCode={pv.parent_code} sysImages={sys.images} storageKey="shopee-create-option-image-picker"
              onPick={(ref) => {
                const row = rows.find((v) => v.sku_id === optPick); setOptPick(null); if (!row) return;
                const same = rows.filter((v) => variantName(v, vEdit) === variantName(row, vEdit));
                setVEdit((e) => ({ ...e, img: { ...e.img, ...Object.fromEntries(same.map((v) => [v.sku_id, ref])) } }));
              }} />
          </>
        );
      })()}

      {/* ช่องของหมวด (กรอกในร่าง → ส่งพร้อมตอนลง) — ช่องกรอกกลาง LazadaAttrField */}
      <div className="rounded-xl border border-slate-200 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-600">{t("ช่องของหมวด", "Category fields")} {pv.attrs.required.length ? <span className="text-rose-600">· {t("ช่องบังคับยังว่าง", "empty required fields")} {pv.attrs.required.length}</span> : null}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit && fields.length > 0 && <AttrSuggestButtons s={sug} />}
            <button type="button" onClick={() => setDefaultsOpen(true)} title={t("ค่าที่ใส่ให้อัตโนมัติทุกสินค้า (เช่น ประเทศ = ไทย · สภาพ = ใหม่)", "Values filled automatically for every product (e.g. Country = Thailand · Condition = New)")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50"><Icon name="sliders" />{t("ค่าเริ่มต้นของร้าน", "Shop defaults")}</button>
          </div>
          {canEdit && attrDirty && (
            <div className="flex gap-1.5">
              <button type="button" disabled={saving} onClick={() => void patchExtra({ shopee_attrs: attrs }, t("บันทึกช่องของหมวดแล้ว", "Category fields saved"))} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">{t("บันทึกลงร่าง Shopee", "Save to Shopee draft")}</button>
              <button type="button" onClick={() => { setAttrs(null); setAttrSrc({}); }} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            </div>
          )}
        </div>
        <AttrDefaultsDialog open={defaultsOpen} onClose={() => setDefaultsOpen(false)} platform="shopee" platformName="Shopee" brandId={data.brand_id ?? null}
          rules={pv.attrs.rules} custom={pv.attrs.rulesCustom} fieldNames={fields.map((f) => f.name)} canEdit={canEdit} onSaved={() => void load()} />
        <div className="mb-2"><AttrSuggestPanel s={sug} onApply={(hits, src) => {
          const { next, filledIds } = applyAttrHits(attrs ?? pv.attrs.values, hits);
          setAttrs(next); setAttrSrc((m) => ({ ...m, ...Object.fromEntries(filledIds.map((id) => [id, src])) }));
          if (filledIds.some((id) => restFields.some((f) => f.id === id))) setMoreAttrs(true);
        }} /></div>
        {!pv.category.id ? <p className="text-xs text-slate-500">{t("เลือกหมวดก่อน แล้วช่องของหมวดจะขึ้นที่นี่", "Choose a category first; its fields will appear here")}</p>
          : !pv.attrs.loaded ? <p className="text-xs text-slate-500">{t("ดึงช่องของหมวดจาก Shopee ไม่ได้", "Could not load category fields from Shopee")}</p>
          : fields.length === 0 ? <p className="text-xs text-slate-500">{t("หมวดนี้ไม่มีช่องให้กรอก", "This category has no fields")}</p>
          : (
            <>
              {pv.attrs.fromTemplate && <p className="mb-2 text-[11px] text-amber-700">{t(`ช่องบังคับเติมจากสินค้าบนร้านหมวดเดียวกัน (#${pv.attrs.fromTemplate}) — ตรวจว่าตรงกับสินค้านี้ แล้วกดบันทึก`, `Required fields were filled from a shop product in the same category (#${pv.attrs.fromTemplate}) — check they match this product, then save`)}</p>}
              <div className="grid gap-2 sm:grid-cols-2">
                {(moreAttrs ? [...mainFields, ...restFields] : mainFields).map((f) => {
                  const has = (vals[f.id] ?? []).length > 0;
                  const pend = has ? attrSrc[f.id] : undefined;
                  const saved = has && !pend && sameAttrState({ x: vals[f.id] ?? [] }, { x: pv.attrs.values[f.id] ?? [] }) ? pv.attrs.sources[f.id] : undefined;
                  const label = pend === "ai" ? t("AI เดา · ตรวจก่อน (ยังไม่บันทึก)", "AI guess · check first (not saved)") : pend === "text" ? t("แนะนำจากชื่อ/รายละเอียด (ยังไม่บันทึก)", "suggested from name/description (not saved)")
                    : saved === "template" ? t(`จากสินค้าบนร้านหมวดเดียวกัน #${pv.attrs.fromTemplate ?? ""} — ตรวจก่อน`, `from a shop product in the same category #${pv.attrs.fromTemplate ?? ""} — check first`) : saved === "draft" ? t("บันทึกไว้ในร่าง", "saved in draft")
                    : saved === "default" ? `${t("ค่าเริ่มต้นของร้าน", "shop default")}${pv.attrs.rulesCustom ? "" : t(" (ของระบบ)", " (built-in)")}` : saved === "product" ? t("ข้อมูลสินค้า (ขนาด / รับประกัน / น้ำหนัก)", "product data (size / warranty / weight)")
                    : has ? t("แก้ตอนนี้ (ยังไม่บันทึก)", "edited now (not saved)") : null;
                  return (
                    <div key={f.id}>
                      <LazadaAttrField def={ttsAttrDef(f)} value={ttsAttrToText(vals[f.id])} base={ttsAttrToText(pv.attrs.values[f.id])} can={canEdit}
                        suggested={pend ? (vals[f.id] ?? []).map((x) => x.id).filter((x): x is string => !!x) : undefined}
                        onChange={(text) => { setAttrSrc((m) => { const n = { ...m }; delete n[f.id]; return n; }); setAttrs((a) => { const n = { ...(a ?? pv.attrs.values) }; const v = ttsAttrFromText(f, text); if (v.length) n[f.id] = v; else delete n[f.id]; return n; }); }} />
                      {label && <div className={`mt-0.5 text-[10px] ${pend === "ai" ? "text-violet-700" : pend === "text" || saved === "template" ? "text-amber-700" : "text-slate-400"}`}>{t("มาจาก:", "From:")} {label}</div>}
                    </div>
                  );
                })}
              </div>
              {mainFields.length === 0 && !moreAttrs && <p className="text-xs text-slate-500">{t("หมวดนี้ไม่มีช่องบังคับ", "This category has no required fields")}</p>}
              {Object.values(pv.attrs.sources).some((s) => s === "default" || s === "product") && <p className="mt-2 text-[11px] text-slate-400">{t("ช่องที่ขึ้น “ค่าเริ่มต้นของร้าน / ข้อมูลสินค้า” ส่งพร้อมตอนลงเลย (แก้ทับได้ · แก้ค่าเริ่มต้นที่ปุ่มด้านบน)", "Fields tagged “shop default / product data” are sent when listing (you can override them · edit defaults with the button above)")}</p>}
              {restFields.length > 0 && <button type="button" onClick={() => setMoreAttrs((x) => !x)} className="mt-2 text-xs text-violet-700 hover:underline">{moreAttrs ? t("ซ่อนช่องไม่บังคับ", "Hide optional fields") : t(`แสดงช่องไม่บังคับ (${restFields.length} ช่อง)`, `Show optional fields (${restFields.length})`)}</button>}
            </>
          )}
      </div>
    </div>
  );
}

function LastAttemptBox({ a, onRetryNoBrand, saving }: { a: LastAttempt; /** โดนปัดเพราะแบรนด์ = ปุ่มตั้งร่างไม่มีแบรนด์ (ไม่ส่งเอง) */ onRetryNoBrand?: () => void; saving?: boolean }) {
  const t = useT();
  const when = thDateTime(a.at);
  if (a.status === "tier_failed") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        <div className="font-medium"><Icon name="warning" /> {t("สร้างสินค้าบน Shopee แล้ว", "Product created on Shopee")} #{a.product_id}{when ? ` (${when})` : ""} {t("แต่ยังไม่มีตัวเลือก (ปิดขายอยู่ · ลูกค้ายังไม่เห็น)", "but has no options yet (not on sale · customers can't see it)")}</div>
        {a.error && <div className="mt-0.5">{a.error}</div>}
        <div className="mt-0.5">{t("เพิ่มตัวเลือกใน Seller Centre หรือลบสินค้านี้แล้วลงใหม่ — ระบบไม่สร้างซ้ำให้อัตโนมัติ", "Add options in Seller Centre, or delete this product and list it again — the system will not recreate it automatically")}</div>
      </div>
    );
  }
  if (a.status === "creating") {
    return <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon name="refresh" /> {t("กำลังสร้างบน Shopee", "Creating on Shopee")}{when ? t(` (เริ่ม ${when})`, ` (started ${when})`) : ""}{a.product_id ? t(` · สร้างสินค้าแล้ว #${a.product_id}`, ` · product created #${a.product_id}`) : ""} — {t("ถ้าค้างเกิน 3 นาที ให้ดูใน Seller Centre ก่อนกดใหม่", "if stuck for more than 3 minutes, check Seller Centre before retrying")}</p>;
  }
  if (a.product_id) {
    return <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"><Icon name="done" /> {t("ลงบน Shopee แล้ว", "Listed on Shopee")} #{a.product_id}{when ? ` (${when})` : ""} — {t("ตรวจ/แก้ในลิ้นชักสินค้าบนร้าน แล้วค่อยเปิดขาย", "check/edit in the shop product drawer, then put it on sale")}</p>;
  }
  if (a.status === "failed") {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
        <div className="font-medium"><Icon name="warning" /> {t("ครั้งล่าสุดที่กดลง", "Last listing attempt")}{when ? ` (${when})` : ""}: {t("ไม่สำเร็จ", "failed")}</div>
        {a.error && <div className="mt-0.5">{a.error}</div>}
        {onRetryNoBrand && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button type="button" disabled={saving} onClick={onRetryNoBrand}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-rose-300 bg-white px-2 text-xs text-rose-700 hover:bg-rose-100 disabled:opacity-50"><Icon name="refresh" /> {t("ส่งใหม่แบบไม่มีแบรนด์", "Retry without a brand")}</button>
            <span className="text-[11px] text-rose-700/80">{t("ตั้งร่างเป็นไม่มีแบรนด์ แล้วกดลงใหม่ตามขั้นตอนเดิม (ยังไม่ส่งจนกว่าจะกดยืนยัน)", "Sets the draft to no brand; then list again as usual (nothing is sent until you confirm)")}</span>
          </div>
        )}
      </div>
    );
  }
  return null;
}
