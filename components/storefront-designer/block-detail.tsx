"use client";
/**
 * 🏪 แผงรายละเอียดบล็อก (ขวาของตัวแต่งร้าน · ติดจอเลื่อนตาม)
 * ชื่อบล็อกในแต่ละร้าน + โควต้า · หัวข้อ/ข้อความ 2 ภาษา · รูป (อัปโหลด / คลังไฟล์ ผ่าน ImageInput) · สินค้าที่ลิงก์ (กดคัดลอกรหัส) · ลบ
 * ของกลาง: ImageInput · MarketingSkuPickerModal · useToast · PlatformIcon
 */
import { useCallback, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ImageInput } from "@/components/image-input";
import { PlatformIcon } from "@/components/platform-icon";
import { MarketingSkuPickerModal, type SkuPickerCatalog } from "@/components/marketing-sku-picker-modal";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  STOREFRONT_PLATFORMS, PLATFORM_LABEL, blockDef, quotaUse, slotName, suggestAlt,
  type StorefrontBlock, type StorefrontProduct,
} from "@/lib/storefront-blocks";

const MAX_IMAGES = 10;
const inputCls = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-100";

export function BlockDetail({ block, blocks, readOnly, brandId, campaignEnd, onChange, onDelete }: {
  block: StorefrontBlock;
  blocks: StorefrontBlock[];
  readOnly?: boolean;
  brandId?: string | null;
  campaignEnd?: string | null;
  onChange: (patch: Partial<StorefrontBlock>) => void;
  onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [pickOpen, setPickOpen] = useState(false);
  const catRef = useRef<SkuPickerCatalog | null>(null);   // รายการล่าสุดที่โหลด (ไว้เอารหัส/ชื่อ/รูปตอนยืนยัน)
  const def = blockDef(block.kind);
  const load = useCallback(async (): Promise<SkuPickerCatalog> => {
    let j: { data?: SkuPickerCatalog; error?: string };
    try { j = await (await apiFetch("/api/parent-skus/spec-export?catalog=1")).json(); }
    catch { throw new Error(t("โหลดรายการสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load products — try again")); }
    if (j.error || !j.data) throw new Error(j.error || t("โหลดรายการสินค้าไม่สำเร็จ", "Couldn't load products"));
    catRef.current = j.data;
    return { ...j.data, startBrandId: brandId ?? null, takenIds: [] };
  }, [brandId, t]);
  if (!def) return null;

  const imgs = block.images?.all ?? [];
  const setImgs = (list: string[]) => onChange({ images: { ...block.images, all: list } });
  const prods = block.products ?? [];
  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(code); toast.success(t(`คัดลอก ${code} แล้ว`, `Copied ${code}`)); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{t(def.th, def.en)}</h3>
          {!readOnly && (
            <button type="button" onClick={onDelete} title={t("ลบบล็อกนี้ (ย้อนกลับได้)", "Delete this block (undoable)")}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 px-2 text-[11px] text-red-600 hover:bg-red-50"><Icon value="i:trash" />{t("ลบ", "Delete")}</button>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">{t(def.hint_th, def.hint_en)}</p>
      </div>

      {/* ชื่อบล็อกในแต่ละร้าน + โควต้า */}
      <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-2">
        <div className="mb-1 text-[11px] font-semibold text-slate-500">{t("ชื่อในหน้าผู้ขายแต่ละร้าน", "Name in each seller center")}</div>
        {STOREFRONT_PLATFORMS.map((p) => {
          const slot = def.platforms[p];
          const q = quotaUse(blocks, p).get(block.kind);
          const over = !!slot && (q?.used ?? 0) > slot.max;
          const alt = !slot ? suggestAlt(block.kind, p) : null;
          return (
            <div key={p} className="flex items-center gap-1.5 py-0.5 text-[12px]">
              <PlatformIcon code={p} size={16} title={PLATFORM_LABEL[p]} />
              {slot ? (<>
                <span className="min-w-0 flex-1 truncate text-slate-700">{slotName(slot)}{slot.unsure && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700">{t("รอยืนยัน", "unconfirmed")}</span>}</span>
                <span className={`shrink-0 tabular-nums ${over ? "font-semibold text-red-600" : "text-slate-400"}`}>{q?.used ?? 0}/{slot.max}</span>
              </>) : (
                <span className="min-w-0 flex-1 truncate text-slate-400 line-through decoration-slate-300">{t("ไม่มี — ข้าม", "none — skipped")}{alt && <span className="ml-1 text-violet-600 no-underline">({t("แทนด้วย", "use")} {t(alt.th, alt.en)})</span>}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* หัวข้อ / ข้อความ 2 ภาษา */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <label className="block text-[11px] text-slate-500">{t("หัวข้อ (ไทย)", "Title (Thai)")}
          <input className={inputCls} disabled={readOnly} value={block.title ?? ""} onChange={(e) => onChange({ title: e.target.value })} />
        </label>
        <label className="block text-[11px] text-slate-500">{t("หัวข้อ (อังกฤษ)", "Title (English)")}
          <input className={inputCls} disabled={readOnly} value={block.title_en ?? ""} placeholder={block.title ?? ""} onChange={(e) => onChange({ title_en: e.target.value })} />
        </label>
      </div>
      {def.needs.text && (
        <div className="grid gap-2">
          <label className="block text-[11px] text-slate-500">{t("ข้อความ (ไทย)", "Text (Thai)")}
            <textarea rows={3} className={inputCls} disabled={readOnly} value={block.text ?? ""} onChange={(e) => onChange({ text: e.target.value })} />
          </label>
          <label className="block text-[11px] text-slate-500">{t("ข้อความ (อังกฤษ)", "Text (English)")}
            <textarea rows={3} className={inputCls} disabled={readOnly} value={block.text_en ?? ""} placeholder={block.text ?? ""} onChange={(e) => onChange({ text_en: e.target.value })} />
          </label>
        </div>
      )}

      {/* รูป */}
      {def.needs.images && (
        <div>
          <div className="mb-1 text-[11px] font-semibold text-slate-500">
            {def.needs.images === "single" ? t("รูป", "Image") : t(`รูป (${imgs.length}/${MAX_IMAGES})`, `Images (${imgs.length}/${MAX_IMAGES})`)}
            <span className="ml-1 font-normal text-slate-400">· {t("ใช้ทุกร้าน (แยกรูปรายร้านได้ในเฟสถัดไป)", "used for all shops (per-shop images coming next)")}</span>
          </div>
          {def.needs.images === "single" ? (
            <ImageInput value={imgs[0] ?? null} folder="storefront" disabled={readOnly} onChange={(k) => setImgs(k ? [k] : [])} />
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {imgs.map((k, i) => (
                <div key={`${k}-${i}`} className="relative">
                  <ImageInput compact value={k} folder="storefront" disabled={readOnly}
                    onChange={(nk) => setImgs(nk ? imgs.map((x, j) => (j === i ? nk : x)) : imgs.filter((_, j) => j !== i))} />
                  {!readOnly && i > 0 && (
                    <button type="button" onClick={() => setImgs(imgs.map((x, j) => (j === i - 1 ? imgs[i] : j === i ? imgs[i - 1] : x)))}
                      title={t("เลื่อนไปก่อนหน้า", "Move earlier")} className="absolute left-0.5 top-0.5 rounded bg-white/90 px-1 text-[10px] text-slate-600 shadow">←</button>
                  )}
                </div>
              ))}
              {!readOnly && imgs.length < MAX_IMAGES && (
                <ImageInput compact value={null} folder="storefront" onChange={(k) => { if (k) setImgs([...imgs, k]); }} />
              )}
            </div>
          )}
        </div>
      )}

      {def.needs.video && (
        <label className="block text-[11px] text-slate-500">{t("ลิงก์วิดีโอ", "Video link")}
          <input className={inputCls} disabled={readOnly} value={block.video_url ?? ""} placeholder="https://" onChange={(e) => onChange({ video_url: e.target.value })} />
        </label>
      )}

      {def.motion === "countdown" && (
        <label className="block text-[11px] text-slate-500">{t("วันจบ (ว่าง = ใช้วันจบแคมเปญ)", "End date (empty = campaign end)")}
          <input type="date" className={inputCls} disabled={readOnly} value={(block.ends_at ?? "").slice(0, 10)} placeholder={campaignEnd ?? ""} onChange={(e) => onChange({ ends_at: e.target.value })} />
          {!block.ends_at && campaignEnd && <span className="text-[10px] text-slate-400">{t("ใช้วันจบแคมเปญ", "Using campaign end")}: {campaignEnd}</span>}
        </label>
      )}

      {/* สินค้าที่ลิงก์ */}
      {(def.needs.products || def.smart) && (
        <div>
          <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold text-slate-500">
            {def.smart ? t("สินค้าตัวอย่าง (ร้านเลือกให้เอง)", "Sample products (picked by the shop)") : t("สินค้าที่ลิงก์", "Linked products")} · {prods.length}
            {!readOnly && <button type="button" onClick={() => setPickOpen(true)} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 px-2 font-medium text-violet-700 hover:bg-violet-50"><Icon value="i:plus" />{t("เลือกสินค้า", "Pick products")}</button>}
          </div>
          {!prods.length ? <p className="text-[11px] text-slate-400">{t("ยังไม่ได้เลือกสินค้า", "No products yet")}</p> : (
            <div className="space-y-1">
              {prods.map((p) => {
                const src = r2ImageUrl(p.image_key, 80);
                return (
                  <div key={p.parent_sku_id} className="flex items-center gap-2 rounded-md border border-slate-100 p-1">
                    {src ? <img src={src} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded bg-slate-100 text-slate-300"><Icon value="i:photo" /></span>}
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => void copy(p.code)} title={t("กดเพื่อคัดลอกรหัส", "Click to copy the code")} className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-800 hover:text-violet-700">{p.code}<Icon value="i:copy" className="text-slate-400" /></button>
                      <div className="truncate text-[11px] text-slate-500">{p.name}</div>
                    </div>
                    {!readOnly && <button type="button" onClick={() => onChange({ products: prods.filter((x) => x.parent_sku_id !== p.parent_sku_id) })} title={t("เอาออก", "Remove")} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon value="i:trash" /></button>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {pickOpen && (
        <MarketingSkuPickerModal open={pickOpen} onClose={() => setPickOpen(false)}
          title={t("เลือกสินค้าให้บล็อก", "Pick products for this block")}
          load={load} startBrandId={brandId ?? null} initialSelected={prods.map((p) => p.parent_sku_id)}
          tabPrefKey="storefront-sku-pick-tab" colsPrefKey="storefront-sku-pick-cols"
          confirmText={(n) => (n ? t(`ใช้ ${n} รุ่น`, `Use ${n} models`) : t("เลือกสินค้า", "Pick products"))}
          onConfirm={async (ids) => {
            const byId = new Map((catRef.current?.items ?? []).map((i) => [i.parent_sku_id, i]));
            const keep = new Map(prods.map((p) => [p.parent_sku_id, p]));
            const next: StorefrontProduct[] = ids.map((id) => {
              const it = byId.get(id);
              return it ? { parent_sku_id: id, code: it.code, name: it.name, image_key: it.image_key } : keep.get(id) ?? { parent_sku_id: id, code: "", name: "", image_key: null };
            });
            onChange({ products: next });
          }} />
      )}
    </div>
  );
}
