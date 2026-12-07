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
import { PlatformCategoryPicker } from "@/components/platform-category-picker";
import { ListingImageGrid, ListingImagePicker, listingImgSrc, useSystemImages } from "@/components/platform-catalog/listing-images";
import { noteToText } from "@/lib/rich-note";
import { TTS_MAX_IMAGES } from "@/lib/tiktok-listing-edit";
import type { TtsCreatePreview } from "@/lib/tiktok-create-plan";
import { kgToUnit, sameAttrState, ttsAttrDef, ttsAttrFromText, ttsAttrToText, unitToKg, type TtsAttrState, type WeightUnit } from "@/lib/tiktok-attrs";
import { LazadaAttrField } from "@/components/platform-catalog/lazada-listing-panels";
import { useWeightUnit } from "@/components/platform-catalog/weight-unit";
import { ToggleSwitch } from "@/components/toggle-switch";
import { TiktokSizeChartBox } from "@/components/platform-catalog/tiktok-size-chart-picker";
import { TiktokDeliveryBox } from "@/components/platform-catalog/tiktok-delivery";
import { sameDelivery, type TtsDeliveryValue } from "@/lib/tiktok-delivery";
import { suggestAttrsFromText, suggestText, type SuggestHit } from "@/lib/attr-suggest";
import { ListingDescriptionBox } from "@/components/platform-listing/listing-description-box";

type LastAttempt = { status: string | null; at: string | null; error: string | null; product_id: string | null };
type Resp = { preview: TtsCreatePreview | null; blockers?: string[]; live?: boolean; mode?: "draft"; platform_id?: string; brand_id?: string | null; last_attempt?: LastAttempt | null; error: string | null };
const thDateTime = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
type EditKey = "name" | "desc" | "weight" | null;
const baht = (n: number | null) => (n == null ? "—" : n.toLocaleString("th-TH"));

export function TiktokCreatePreviewEditor({ parentId, canEdit, onLoaded }: {
  parentId: string;
  canEdit: boolean;
  /** โหลดแล้ว — ให้ตัวช่วยรู้จำนวนข้อที่ขาด */
  onLoaded?: (pv: TtsCreatePreview, blockers: string[]) => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<EditKey>(null);
  const [val, setVal] = useState("");
  const [imgs, setImgs] = useState<string[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [attrs, setAttrs] = useState<TtsAttrState | null>(null);
  const [moreAttrs, setMoreAttrs] = useState(false);
  // ค่าที่ระบบแนะนำจากชื่อ + รายละเอียด (lib/attr-suggest) · การจัดส่งที่กำลังแก้ (undefined = ยังไม่แตะ)
  const [sugHits, setSugHits] = useState<SuggestHit[] | null>(null);
  const [sugIds, setSugIds] = useState<Record<string, string[]>>({});
  const [dlv, setDlv] = useState<TtsDeliveryValue | undefined>(undefined);
  const [unit, setUnit] = useWeightUnit();
  const sys = useSystemImages(parentId);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await apiFetch(`/api/tiktok-shop/create-product?parent_sku_id=${encodeURIComponent(parentId)}`).then((r) => r.json()) as Resp;
      if (j.error || !j.preview) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j); setImgs(null); setAttrs(null); setDlv(undefined); setSugHits(null); onLoaded?.(j.preview, j.blockers ?? []);
    } catch (e) { setErr((e as Error).message || "โหลดไม่สำเร็จ"); }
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
    } catch (e) { toast.error((e as Error).message || "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };
  const patchExtra = (partial: Record<string, unknown>, okMsg: string) => patch({ extra: { ...(pv?.draft_extra ?? {}), ...partial } }, okMsg);
  const dropExtra = (keys: string[], okMsg: string) => { const ex = { ...(pv?.draft_extra ?? {}) }; for (const k of keys) delete ex[k]; return patch({ extra: ex }, okMsg); };

  if (err) return <ErrorState title="โหลดข้อมูลที่จะส่ง TikTok ไม่สำเร็จ" hint={err} onRetry={() => void load()} className="py-6" />;
  if (!pv || !data) return <LoadingState label="กำลังเตรียมข้อมูลที่จะส่ง TikTok…" className="py-6" />;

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
            <div className="flex gap-1.5">
              <button type="button" disabled={saving} onClick={() => opts.save(val)} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">บันทึกลงร่าง TikTok</button>
              <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">ยกเลิก</button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2">
            <div className={`min-w-0 flex-1 break-words text-sm ${opts.bad ? "text-rose-600" : "text-slate-800"}`}>{shown}</div>
            {canEdit && <button type="button" onClick={() => { setEdit(k); setVal(start); }} className="shrink-0 text-xs text-violet-700 hover:underline">แก้</button>}
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">มาจาก: {src}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
        <Icon name="info" /> ลงเป็น <b>ฉบับร่าง</b> ใน Seller Center — ยังไม่ขึ้นขาย · ใส่สต๊อกตั้งต้นในร่าง {pv.stock.qty} ชิ้นต่อตัวเลือก (TikTok บังคับแม้เป็นร่าง) · หลังสร้างให้เข้า Seller Center › สินค้า › ฉบับร่าง ตรวจ/กรอกช่องที่เหลือ/<b>แก้สต๊อกเป็นจำนวนจริง</b> แล้วกดเผยแพร่เอง
      </p>
      {data.last_attempt && <LastAttemptBox a={data.last_attempt} />}
      {(pv.missing.length > 0 || blockers.length > 0) && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {pv.missing.length > 0 && <div><Icon name="warning" /> ยังขาด: {pv.missing.join(" · ")}</div>}
          {blockers.map((b) => <div key={b}><Icon name="warning" /> {b}</div>)}
        </div>
      )}
      {pv.warnings.length > 0 && <ul className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">{pv.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}

      {/* รูป */}
      <div>
        <ListingImageGrid images={curImgs} onChange={(next) => setImgs(next)} canEdit={canEdit} max={TTS_MAX_IMAGES} platformName="TikTok" dragGroup="tiktok-create-images"
          onOpen={() => {}} onAdd={() => { setPicker(true); sys.load(); }} canAdd={canEdit}
          note="รูปแรก = ปก (ควรพื้นขาว) · ระบบทำเป็น JPG จัตุรัสพื้นขาวแล้วฝากกับ TikTok ให้ตอนสร้าง · TikTok แนะนำ ≥ 5 รูป" />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span>มาจาก: {imgDirty ? "ที่เลือกตอนนี้ (ยังไม่บันทึก)" : pv.images.src}</span>
          {canEdit && imgDirty && <button type="button" disabled={saving || curImgs.length === 0} onClick={() => void patchExtra({ tiktok_images: curImgs }, "บันทึกรูปแล้ว")} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">บันทึกรูปที่เลือก</button>}
          {canEdit && imgDirty && <button type="button" onClick={() => setImgs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">ยกเลิก</button>}
          {canEdit && !imgDirty && pv.images.custom && <button type="button" disabled={saving} onClick={() => { const ex = { ...pv.draft_extra }; delete ex.tiktok_images; void patch({ extra: ex }, "กลับไปใช้รูปอัตโนมัติ"); }} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">กลับไปใช้รูปอัตโนมัติ</button>}
        </div>
        <ListingImagePicker open={picker} onClose={() => setPicker(false)} mode="product" title="เลือกรูปสินค้าสำหรับ TikTok"
          description={`เลือกได้อีก ${Math.max(0, TTS_MAX_IMAGES - curImgs.length)} รูป (TikTok รับไม่เกิน ${TTS_MAX_IMAGES})`}
          matchedParent={parentId} matchedCode={pv.parent_code} sysImages={sys.images} isUsed={(ref) => curImgs.includes(ref)} full={curImgs.length >= TTS_MAX_IMAGES}
          onPick={(ref) => setImgs((xs) => [...(xs ?? pv.images.refs), ref].slice(0, TTS_MAX_IMAGES))} storageKey="tiktok-create-image-picker" />
      </div>

      {/* ข้อความ */}
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
        {fieldRow("name", "ชื่อ", pv.name.value || "(ยังไม่มีชื่อ)", pv.name.src, pv.name.value, { bad: !pv.name.value, save: (v) => void patch({ title: v.trim() || null }, "บันทึกชื่อแล้ว"), placeholder: "TikTok ไทย 25–255 ตัวอักษร" })}
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">หมวด TikTok</span>
          <div className="min-w-0">
            <div className={`text-sm ${pv.category.id ? "text-slate-800" : "text-rose-600"}`}>{pv.category.label || "ยังไม่ได้เลือก — ต้องเลือกก่อนลง"}</div>
            {canEdit && data.platform_id && <div className="mt-1 max-w-md"><PlatformCategoryPicker platformId={data.platform_id} placeholder="เปลี่ยนหมวด TikTok (พิมพ์ค้น เช่น กระเป๋า / wallet)" onPick={(label) => void patch({ category_path: label }, "บันทึกหมวดแล้ว")} /></div>}
            <div className="mt-0.5 text-[11px] text-slate-400">มาจาก: {pv.category.src}</div>
          </div>
        </div>
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">แบรนด์</span>
          <div><div className="text-sm text-slate-800">{pv.brand.name ?? <span className="text-slate-400">ไม่ใส่</span>}</div><div className="mt-0.5 text-[11px] text-slate-400">มาจาก: {pv.brand.src}</div></div>
        </div>
        {/* รายละเอียด + รูปในรายละเอียด (กล่องกลาง ListingDescriptionBox แบบเดียวกับ Lazada/Shopee · รูป Description ของ Parent SKU ต่อท้ายข้อความ · 2026-12-07) */}
        <div className="grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
          <span className="text-xs text-slate-500">รายละเอียด</span>
          <div className="min-w-0">
            <ListingDescriptionBox platformName="TikTok" text={noteToText(pv.description.value)} html={pv.description.value} src={pv.description.src} canEdit={canEdit} saving={saving} required maxLen={10_000}
              onSave={(v) => void patch({ description: v.trim() || null }, "บันทึกรายละเอียดแล้ว")}
              images={{ ...pv.descImages, parentId, parentCode: pv.parent_code,
                onSave: (refs) => void patchExtra({ tiktok_desc_images: refs }, refs.length ? "บันทึกรูปในรายละเอียดแล้ว" : "เอารูปในรายละเอียดออกแล้ว"),
                onReset: () => void dropExtra(["tiktok_desc_images"], "กลับไปใช้รูป Description อัตโนมัติ") }} />
          </div>
        </div>
      </div>

      {/* พัสดุ */}
      <div className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
        <div className="mb-1 text-xs font-medium text-slate-600">พัสดุ (น้ำหนักบังคับ · ขนาดกล่องไม่บังคับ)</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <span className={pv.package.weight ? "" : "text-rose-600"}>น้ำหนัก {pv.package.weight ? `${pv.package.weight} กก.` : "— ยังไม่มี"}</span>
          <span className={pv.package.l && pv.package.w && pv.package.h ? "" : "text-slate-400"}>กล่อง {pv.package.l && pv.package.w && pv.package.h ? `${pv.package.l}×${pv.package.w}×${pv.package.h} ซม.` : "— ไม่มี (ไม่ส่ง)"}</span>
          {canEdit && edit !== "weight" && <button type="button" onClick={() => { setEdit("weight"); setVal(pv.package.weight ? String(kgToUnit(pv.package.weight, unit)) : ""); }} className="text-xs text-violet-700 hover:underline">ใส่น้ำหนักสำหรับ TikTok</button>}
        </div>
        {edit === "weight" && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <input value={val} onChange={(e) => setVal(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" className="h-8 w-24 rounded-md border border-slate-200 px-2 text-sm" aria-label="น้ำหนัก" />
            <select value={unit} onChange={(e) => { const u = e.target.value as WeightUnit; const kg = unitToKg(Number(val) > 0 ? Number(val) : null, unit); setUnit(u); setVal(kg != null ? String(kgToUnit(kg, u)) : ""); }} className="h-8 rounded-md border border-slate-200 bg-white px-1 text-xs" aria-label="หน่วยน้ำหนัก">
              <option value="kg">กิโลกรัม</option><option value="g">กรัม</option>
            </select>
            <button type="button" disabled={saving} onClick={() => void patchExtra({ tiktok_weight: unitToKg(Number(val) > 0 ? Number(val) : null, unit) }, "บันทึกน้ำหนักแล้ว")} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">บันทึก</button>
            <button type="button" onClick={() => setEdit(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">ยกเลิก</button>
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-400">มาจาก: {pv.package.src} · ขนาดกล่องแก้ที่หน้าสินค้า (Parent SKU)</div>
      </div>

      {/* ตัวเลือก + ราคา */}
      <div className="rounded-xl border border-slate-200 p-3 text-sm">
        <div className="mb-2 text-xs font-medium text-slate-600">
          ตัวเลือก & ราคา ({pv.variants.length.toLocaleString()} SKU{pv.dims.length ? ` · ชั้น: ${pv.dims.map((d) => `${d.name} (${d.values.length})`).join(" · ")}` : " · ตัวเลือกเดียว"} · สต๊อกในร่าง {pv.stock.qty} ชิ้น/ตัวเลือก)
        </div>
        {/* ตัวเลือกที่ไม่มีรูป — เตือนก่อนส่ง (สเปก 6 ธ.ค. ส่วน 2 ข้อ 5) */}
        {pv.variants.length > 1 && pv.variants.some((v) => !v.image_ref) && (
          <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <Icon name="warning" className="mt-0.5 shrink-0" />
            <span>{pv.variants.filter((v) => !v.image_ref).length.toLocaleString()} ตัวเลือกยังไม่มีรูป ({pv.variants.filter((v) => !v.image_ref).slice(0, 6).map((v) => v.code).join(", ")}) — TikTok จะไม่ใส่รูปตัวเลือกให้เลยทั้งชุด ถ้ามีตัวไหนไม่มีรูป · เพิ่มรูปให้ SKU ในระบบก่อน</span>
          </div>
        )}
        <div className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100">
          {pv.variants.map((v) => (
            <div key={v.sku_id} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-1.5 text-xs">
              {v.image_ref ? <img src={listingImgSrc(v.image_ref, 96)} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded border border-dashed border-rose-300 text-[9px] text-rose-500">ไม่มีรูป</span>}
              <div className="min-w-0"><div className="truncate font-mono">{v.code}</div><div className="truncate text-slate-500">{Object.values(v.attrs).join(" · ") || "—"}</div></div>
              <div className="text-right leading-tight">
                <span className={v.price ? "font-medium" : "text-rose-600"}>{v.price ? `${baht(v.price)}฿` : "ไม่มีราคา"}</span>
                {v.fake && v.sale && v.sale < v.fake && <span className="block text-[11px] text-slate-400">ขายในระบบ {baht(v.sale)}฿</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 text-[11px] text-slate-400">ราคาบน TikTok = ราคาเต็มในระบบ (ไม่มี = ราคาขาย) · ส่วนลดตั้งโปรโมชันใน Seller Center · แก้ราคาที่หน้า SKU</div>
      </div>

      {/* คุณลักษณะของหมวด (กรอกในร่าง → ส่งพร้อมตอนสร้าง) — ช่องกรอกกลาง LazadaAttrField */}
      {(() => {
        const fields = pv.attrs.fields;
        const vals = attrs ?? pv.attrs.values;
        const dirty = !!attrs && !sameAttrState(attrs, pv.attrs.values);
        const filled = (id: string) => (vals[id] ?? []).length > 0;
        const main = fields.filter((f) => f.required || filled(f.id) || !!sugIds[f.id]);
        const findSuggest = () => setSugHits(suggestAttrsFromText(fields, suggestText(pv.name.value, pv.description.value), { skip: (id) => filled(id) }));
        const applySuggest = () => {
          if (!sugHits) return;
          const n = { ...(attrs ?? pv.attrs.values) }; const ids = { ...sugIds };
          for (const h of sugHits) { n[h.fieldId] = h.values.map((x) => ({ id: x.id, name: x.name })); ids[h.fieldId] = h.values.map((x) => x.id); }
          setAttrs(n); setSugIds(ids); setSugHits(null);
        };
        const rest = fields.filter((f) => !main.includes(f));
        return (
          <div className="rounded-xl border border-slate-200 p-3 text-sm">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600">คุณลักษณะของหมวด {pv.attrs.required.length ? <span className="text-rose-600">· ช่องบังคับยังว่าง {pv.attrs.required.length}</span> : null}</span>
              {canEdit && !!fields.length && !dirty && (
                <button type="button" onClick={findSuggest} className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-[11px] text-amber-800 hover:bg-amber-100"
                  title="อ่านชื่อ + รายละเอียดสินค้า แล้วหาคำที่ตรงกับตัวเลือกของ TikTok (เติมเฉพาะช่องที่ว่าง · ตรวจก่อนใส่)"><Icon name="ai" />ติ๊กอันที่แนะนำ (อ่านจากรายละเอียด)</button>
              )}
              {canEdit && dirty && (
                <div className="flex gap-1.5">
                  <button type="button" disabled={saving} onClick={() => void patchExtra({ tiktok_attrs: attrs }, "บันทึกคุณลักษณะแล้ว")} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">บันทึกลงร่าง TikTok</button>
                  <button type="button" onClick={() => setAttrs(null)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">ยกเลิก</button>
                </div>
              )}
            </div>
            {sugHits && (
              <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {sugHits.length === 0 ? <span>ไม่เจอคำที่ตรงกับตัวเลือกในชื่อ/รายละเอียด (หรือช่องที่เจอมีค่าอยู่แล้ว)</span> : (
                  <>
                    <div className="mb-1 font-medium">เจอคำในชื่อ/รายละเอียด {sugHits.length} ช่อง — ตรวจก่อนใส่ (เติมเฉพาะช่องที่ว่าง แล้วกดบันทึกลงร่าง)</div>
                    <ul className="space-y-0.5">{sugHits.map((h) => <li key={h.fieldId}><span className="text-amber-700">{h.fieldName}:</span> {h.values.map((x) => x.name).join(", ")}</li>)}</ul>
                  </>
                )}
                <div className="mt-1.5 flex gap-2">
                  {sugHits.length > 0 && <button type="button" onClick={applySuggest} className="h-7 rounded-md bg-amber-600 px-2.5 text-white hover:bg-amber-700">ใส่ทั้งหมด</button>}
                  <button type="button" onClick={() => setSugHits(null)} className="h-7 rounded-md border border-amber-300 px-2.5 hover:bg-amber-100">{sugHits.length ? "ไม่ใช้" : "ปิด"}</button>
                </div>
              </div>
            )}
            {!pv.category.id ? <p className="text-xs text-slate-500">เลือกหมวด TikTok ก่อน แล้วช่องของหมวดจะขึ้นที่นี่</p>
              : !pv.attrs.loaded ? <p className="text-xs text-slate-500">ดึงช่องของหมวดจาก TikTok ไม่ได้ — กรอกใน Seller Center</p>
              : fields.length === 0 ? <p className="text-xs text-emerald-700">หมวดนี้ไม่มีช่องคุณลักษณะ</p>
              : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(moreAttrs ? fields : main).map((f) => (
                      <LazadaAttrField key={f.id} def={ttsAttrDef(f)} value={ttsAttrToText(vals[f.id])} base={ttsAttrToText(pv.attrs.values[f.id])} can={canEdit}
                        suggested={sugIds[f.id]?.filter((id) => (vals[f.id] ?? []).some((x) => x.id === id))}
                        onChange={(text) => setAttrs((a) => { const n = { ...(a ?? pv.attrs.values) }; const v = ttsAttrFromText(f, text); if (v.length) n[f.id] = v; else delete n[f.id]; return n; })} />
                    ))}
                  </div>
                  {rest.length > 0 && <button type="button" onClick={() => setMoreAttrs((x) => !x)} className="mt-2 text-xs text-violet-700 hover:underline">{moreAttrs ? "ซ่อนช่องเพิ่มเติม" : `แสดงเพิ่มเติม (${rest.length} ช่อง)`}</button>}
                  <p className="mt-2 text-[11px] text-slate-400">ตัวเลือกมาจาก TikTok ตามหมวด · ช่อง * = บังคับ (ฉบับร่างยังไม่บังคับ แต่ต้องครบก่อนเผยแพร่) · กรอกที่นี่แล้วไม่ต้องไปกรอกใน Seller Center</p>
                </>
              )}
          </div>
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
                <button type="button" disabled={saving || (value != null && value.length === 0)} onClick={() => void patchExtra({ tiktok_delivery: value }, value == null ? "ใช้การจัดส่งค่าเริ่มต้นของร้านแล้ว" : "บันทึกตัวเลือกการจัดส่งลงร่างแล้ว")} className="h-7 rounded-md bg-violet-600 px-2 text-xs text-white hover:bg-violet-700 disabled:opacity-50">บันทึกลงร่าง TikTok</button>
                <button type="button" onClick={() => setDlv(undefined)} className="h-7 rounded-md border border-slate-200 px-2 text-xs hover:bg-slate-50">ยกเลิก</button>
              </div>
            )}
          </div>
        );
      })()}

      {/* เก็บเงินปลายทาง + ตารางขนาด */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <div className="mb-2 text-xs font-medium text-slate-600">เก็บเงินปลายทาง (COD)</div>
          {pv.cod.supported === false
            ? <p className="text-xs text-slate-500">หมวดนี้ TikTok ไม่รองรับเก็บเงินปลายทาง</p>
            : canEdit
              ? <ToggleSwitch on={!!pv.cod.value} disabled={saving} size="sm" label={<span className="text-sm text-slate-700">{pv.cod.value ? "เปิดให้เก็บเงินปลายทาง" : pv.cod.value === false ? "ปิด" : "ใช้ค่าเริ่มต้นของร้าน"}</span>} onChange={(on) => void patchExtra({ tiktok_cod: on }, on ? "เปิด COD ในร่างแล้ว" : "ปิด COD ในร่างแล้ว")} />
              : <span className="text-sm text-slate-700">{pv.cod.value == null ? "ค่าเริ่มต้นของร้าน" : pv.cod.value ? "เปิด" : "ปิด"}</span>}
        </div>
        <div className="rounded-xl border border-slate-200 p-3 text-sm">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600">
            ตารางขนาด {pv.sizeChart.required && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-normal text-rose-700">หมวดนี้บังคับ</span>}
          </div>
          {/* รูป หรือ แม่แบบตาราง (กรอกเป็นแถว) — ตัวเดียวกับลิ้นชัก · เลือกแล้วเก็บในร่าง (ส่งตอนสร้าง) */}
          <TiktokSizeChartBox by={{ brandId: data.brand_id ?? null }} categoryId={pv.category.id}
            rules={{ codSupported: pv.cod.supported, sizeChartSupported: pv.sizeChart.supported, sizeChartRequired: pv.sizeChart.required, ...(pv.sizeChart.size ? { size: pv.sizeChart.size } : {}) }}
            value={pv.sizeChart.ref} baseRef={pv.sizeChart.ref} can={canEdit && !saving}
            onChange={(ref) => { if (ref === pv.sizeChart.ref) return; void patchExtra({ tiktok_size_chart: ref }, ref?.startsWith("tpl:") ? "บันทึกแม่แบบตารางขนาดในร่างแล้ว" : "บันทึกรูปตารางขนาดแล้ว"); }}
            matchedParent={parentId} matchedCode={pv.parent_code}
            extraActions={pv.sizeChart.ref ? <button type="button" disabled={saving} onClick={() => { const ex = { ...pv.draft_extra }; delete ex.tiktok_size_chart; void patch({ extra: ex }, "เอาตารางขนาดออกแล้ว"); }} className="text-rose-600 hover:underline">เอาออก</button> : null} />
        </div>
      </div>
    </div>
  );
}

/** ครั้งล่าสุดที่กดลงบน TikTok (จากร่าง) — สร้างแล้ว / ไม่สำเร็จ (เหตุผล) / กำลังสร้าง */
function LastAttemptBox({ a }: { a: LastAttempt }) {
  const when = thDateTime(a.at);
  if (a.product_id) {
    return (
      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <Icon name="done" /> สร้างฉบับร่างบน TikTok แล้ว #{a.product_id}{when ? ` (${when})` : ""} — ไปที่ Seller Center › สินค้า › ฉบับร่าง เพื่อตรวจ กรอกช่องที่เหลือ แก้สต๊อก แล้วกดเผยแพร่
      </p>
    );
  }
  if (a.status === "failed") {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
        <div className="font-medium"><Icon name="warning" /> ครั้งล่าสุดที่กดลง{when ? ` (${when})` : ""}: ไม่สำเร็จ</div>
        {a.error && <div className="mt-0.5">{a.error}</div>}
        <div className="mt-0.5 text-rose-700/80">ยังไม่ได้สร้างอะไรบน TikTok — แก้ตามเหตุผลแล้วกดลงใหม่ได้</div>
      </div>
    );
  }
  if (a.status === "creating") {
    return <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon name="refresh" /> กำลังสร้างบน TikTok{when ? ` (เริ่ม ${when})` : ""} — ถ้าค้างเกิน 3 นาที ให้ดูฉบับร่างใน Seller Center ก่อนกดใหม่</p>;
  }
  return null;
}
