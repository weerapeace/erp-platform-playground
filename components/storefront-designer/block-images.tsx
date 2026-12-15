"use client";
/**
 * 🏪 รูปของบล็อก (ในแผงรายละเอียดตัวแต่งร้าน)
 * - แท็บ "ทุกร้าน | Shopee | Lazada | TikTok": รูปรวมใช้ทุกร้าน · แยกรูปเฉพาะร้านได้ (เจ้าของเลือก "บล็อกเดียวใช้รูปต่างกันแต่ละร้านได้")
 * - ✂ ครอปให้ตรงสัดส่วนของบล็อก (ของกลาง ImageCropPicker) · เพิ่ม/เปลี่ยนรูป = ImageInput (อัปโหลด / คลังไฟล์กลาง)
 * - ป้ายรูป 2 ภาษา (แถบสลับ / แผงพับได้ / หมวด) · จุดกดบนรูป (ของกลาง ImageRegions โหมด edit) ผูกสินค้าในบล็อก
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ImageInput } from "@/components/image-input";
import { ImageCropPicker } from "@/components/image-crop-picker";
import { ImageRegions } from "@/components/image-regions";
import { ERPSelect } from "@/components/form";
import { PlatformIcon } from "@/components/platform-icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { STOREFRONT_PLATFORMS, PLATFORM_LABEL, type StorefrontBlock, type StorefrontBlockDef, type StorefrontCaption, type StorefrontPlatform, type StorefrontRegion } from "@/lib/storefront-blocks";

const MAX_IMAGES = 10;
type Target = "all" | StorefrontPlatform;
const small = "w-full rounded-md border border-slate-200 px-2 py-1 text-[12px] focus:border-violet-300 focus:outline-none";

export function BlockImages({ block, def, readOnly, onChange }: {
  block: StorefrontBlock;
  def: StorefrontBlockDef;
  readOnly?: boolean;
  onChange: (patch: Partial<StorefrontBlock>) => void;
}) {
  const t = useT();
  const [target, setTarget] = useState<Target>("all");
  const [cropIdx, setCropIdx] = useState<number | null>(null);
  const [regionSel, setRegionSel] = useState<string | null>(null);
  const shops = STOREFRONT_PLATFORMS.filter((p) => def.platforms[p]);
  const own = target !== "all" && !!block.images?.[target]?.length;
  const list = target === "all" ? block.images?.all ?? [] : own ? block.images![target]! : [];
  const single = def.needs.images === "single";
  const captions = block.captions ?? [];

  const setList = (next: string[], nextCaps?: StorefrontCaption[]) => {
    const images = { ...block.images, [target]: next };
    if (target !== "all" && !next.length) delete images[target];
    onChange(nextCaps ? { images, captions: nextCaps } : { images });
  };
  const move = (i: number) => {   // สลับรูป i กับ i-1 (ป้ายรูปตามไปด้วยเมื่อแก้รูปรวม)
    const sw = <T,>(a: T[]) => a.map((x, j) => (j === i - 1 ? a[i] : j === i ? a[i - 1] : x));
    setList(sw(list), target === "all" ? sw(list.map((_, j) => captions[j] ?? {})) : undefined);
  };
  const removeAt = (i: number) => setList(list.filter((_, j) => j !== i), target === "all" ? captions.filter((_, j) => j !== i) : undefined);
  const setCap = (i: number, patch: StorefrontCaption) => {
    const next = list.map((_, j) => captions[j] ?? {});
    next[i] = { ...next[i], ...patch };
    onChange({ captions: next });
  };

  // ── จุดกดบนรูป ──
  const regions = block.regions ?? [];
  const prods = block.products ?? [];
  const regionImg = r2ImageUrl((block.images?.all ?? [])[0] ?? null, 900);
  const selRegion = regions.find((r) => r.id === regionSel) ?? null;
  const setRegions = (next: StorefrontRegion[]) => onChange({ regions: next });

  return (
    <div className="space-y-2">
      <div className="text-[11px] font-semibold text-slate-500">
        {single ? t("รูป", "Image") : t(`รูป (${list.length}/${MAX_IMAGES})`, `Images (${list.length}/${MAX_IMAGES})`)}
        {def.aspect && <span className="ml-1 font-normal text-slate-400">· {t("สัดส่วนแนะนำ", "suggested ratio")} {Math.round(def.aspect * 100) / 100}:1</span>}
      </div>
      {/* ทุกร้าน | รายร้าน */}
      <div className="flex flex-wrap gap-1">
        {(["all", ...shops] as Target[]).map((k) => {
          const on = target === k;
          const has = k !== "all" && !!block.images?.[k]?.length;
          return (
            <button key={k} type="button" onClick={() => { setTarget(k); setCropIdx(null); }}
              className={`inline-flex h-7 items-center gap-1 rounded-full border px-2 text-[11px] ${on ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>
              {k === "all" ? <Icon value="i:building-store" /> : <PlatformIcon code={k} size={14} title={false} />}
              {k === "all" ? t("ทุกร้าน", "All shops") : PLATFORM_LABEL[k]}
              {has && <span className="rounded bg-violet-100 px-1 text-[9px] text-violet-700">{t("แยก", "own")}</span>}
            </button>
          );
        })}
      </div>

      {target !== "all" && !own ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-2.5 text-[12px] text-slate-500">
          {t(`${PLATFORM_LABEL[target]} ใช้รูปเดียวกับทุกร้านอยู่`, `${PLATFORM_LABEL[target]} uses the shared images`)}
          {!readOnly && (
            <button type="button" onClick={() => onChange({ images: { ...block.images, [target]: [...(block.images?.all ?? [])].slice(0, MAX_IMAGES) } })}
              className="ml-2 inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 px-2 text-[11px] font-medium text-violet-700 hover:bg-violet-50">
              <Icon value="i:copy" />{t("แยกรูปสำหรับร้านนี้", "Use separate images here")}
            </button>
          )}
        </div>
      ) : (<>
        {target !== "all" && !readOnly && (
          <button type="button" onClick={() => setList([])} className="text-[11px] text-slate-500 hover:text-red-600 hover:underline">
            <Icon value="i:arrow-back-up" className="mr-0.5" />{t("กลับไปใช้รูปเดียวกับทุกร้าน", "Back to the shared images")}
          </button>
        )}
        {single ? (
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1"><ImageInput value={list[0] ?? null} folder="storefront" disabled={readOnly} onChange={(k) => setList(k ? [k] : [])} /></div>
            {!readOnly && list[0] && def.aspect && <CropBtn onClick={() => setCropIdx(0)} />}
          </div>
        ) : (
          <div className={def.captions && target === "all" ? "space-y-1.5" : "grid grid-cols-3 gap-1.5"}>
            {list.map((k, i) => (
              <div key={`${k}-${i}`} className={def.captions && target === "all" ? "flex items-start gap-1.5" : "relative"}>
                <div className={def.captions && target === "all" ? "w-20 shrink-0" : ""}>
                  <ImageInput compact value={k} folder="storefront" disabled={readOnly}
                    onChange={(nk) => (nk ? setList(list.map((x, j) => (j === i ? nk : x))) : removeAt(i))} />
                </div>
                {def.captions && target === "all" && (
                  <div className="min-w-0 flex-1 space-y-1">
                    <input className={small} disabled={readOnly} value={captions[i]?.th ?? ""} placeholder={t(`ป้าย ${i + 1} (ไทย)`, `Label ${i + 1} (Thai)`)} onChange={(e) => setCap(i, { th: e.target.value })} />
                    <input className={small} disabled={readOnly} value={captions[i]?.en ?? ""} placeholder={t("ป้าย (อังกฤษ)", "Label (English)")} onChange={(e) => setCap(i, { en: e.target.value })} />
                  </div>
                )}
                {!readOnly && (
                  <div className={def.captions && target === "all" ? "flex flex-col gap-1" : "absolute left-0.5 top-0.5 flex gap-0.5"}>
                    {i > 0 && <button type="button" onClick={() => move(i)} title={t("เลื่อนไปก่อนหน้า", "Move earlier")} className="rounded bg-white/90 px-1 text-[10px] text-slate-600 shadow">←</button>}
                    {def.aspect && <CropBtn small onClick={() => setCropIdx(i)} />}
                  </div>
                )}
              </div>
            ))}
            {!readOnly && list.length < MAX_IMAGES && (
              <div className={def.captions && target === "all" ? "w-20" : ""}>
                <ImageInput compact value={null} folder="storefront" onChange={(k) => { if (k) setList([...list, k]); }} />
              </div>
            )}
          </div>
        )}
      </>)}

      {/* จุดกดบนรูป (ใช้รูปรวมรูปแรก) */}
      {def.motion === "regions" && (
        <div className="rounded-lg border border-slate-100 p-2">
          <div className="mb-1 text-[11px] font-semibold text-slate-500">{t(`จุดกดบนรูป · ${regions.length}`, `Hotspots · ${regions.length}`)}
            <span className="ml-1 font-normal text-slate-400">{readOnly ? "" : t("ลากบนรูปเพื่อวางจุด แล้วเลือกสินค้า", "drag on the image to add a spot, then pick a product")}</span>
          </div>
          {!regionImg ? <p className="text-[11px] text-slate-400">{t("ใส่รูปก่อน แล้วค่อยวางจุด", "Add an image first")}</p> : (
            <ImageRegions src={regionImg} regions={regions} mode={readOnly ? "view" : "edit"} selectedId={regionSel} onSelect={setRegionSel}
              regionLabel={(r) => { const i = regions.findIndex((x) => x.id === r.id); const p = prods.find((x) => x.parent_sku_id === r.parent_sku_id); return `${i + 1}${p ? ` · ${p.code}` : ""}`; }}
              isMuted={(r) => !r.parent_sku_id}
              onCreate={(rect) => { const id = Math.random().toString(36).slice(2, 9); setRegions([...regions, { id, ...rect, parent_sku_id: prods[regions.length]?.parent_sku_id ?? null }]); setRegionSel(id); }}
              onChange={(rid, rect) => setRegions(regions.map((r) => (r.id === rid ? { ...r, ...rect } : r)))} />
          )}
          {selRegion && !readOnly && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <ERPSelect value={selRegion.parent_sku_id ?? ""} onChange={(e) => setRegions(regions.map((r) => (r.id === selRegion.id ? { ...r, parent_sku_id: e.target.value || null } : r)))}
                options={[{ value: "", label: prods.length ? t("— เลือกสินค้าของจุดนี้ —", "— product for this spot —") : t("— เลือกสินค้าให้บล็อกก่อน —", "— pick block products first —") }, ...prods.map((p) => ({ value: p.parent_sku_id, label: `${p.code} · ${p.name}` }))]}
                className="!h-8 text-[12px]" />
              <button type="button" onClick={() => { setRegions(regions.filter((r) => r.id !== selRegion.id)); setRegionSel(null); }} title={t("ลบจุดนี้", "Delete this spot")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-red-200 text-red-600 hover:bg-red-50"><Icon value="i:trash" /></button>
            </div>
          )}
        </div>
      )}

      {cropIdx != null && (
        <ImageCropPicker open onClose={() => setCropIdx(null)} aspect={def.aspect ?? 1} outSize={1600} folder="storefront"
          title={t("ครอปให้ตรงสัดส่วนบล็อก", "Crop to the block ratio")}
          description={t("ลากกรอบไปตรงส่วนที่ต้องการ · จับมุมเพื่อย่อ/ขยาย · ได้รูปใหม่แทนรูปเดิม (รูปเดิมยังอยู่ในประวัติ)", "Drag the frame · pull corners to resize · the result replaces this image (the old one stays in history)")}
          groups={[{ key: "block", label: t("รูปในบล็อกนี้", "Images in this block"), images: list }]}
          onDone={(k) => { const i = cropIdx; setCropIdx(null); setList(list.map((x, j) => (j === i ? k : x))); }} />
      )}
    </div>
  );
}

function CropBtn({ onClick, small: sm }: { onClick: () => void; small?: boolean }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} title={t("ครอปให้ตรงสัดส่วน", "Crop to ratio")}
      className={sm ? "rounded bg-white/90 px-1 text-[10px] text-slate-600 shadow" : "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"}>
      <Icon value="i:crop" />
    </button>
  );
}
