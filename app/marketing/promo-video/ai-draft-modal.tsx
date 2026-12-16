"use client";
/**
 * ทำคลิปจากประโยคเดียว (ระยะ 5) — พิมพ์สิ่งที่อยากได้ → AI ร่าง ชื่องาน/ข้อความ/ฉาก/เทศกาล + ค้นสินค้าให้ → ดูร่างก่อน → กด "ใช้ร่างนี้"
 *   ผลเป็นร่าง: หน้าแก้งานใส่ให้พร้อมปุ่มย้อนกลับ · หน้ารายการสร้างงานใหม่ให้ (ลบได้)
 *   2026-12-16: AI เลือกท่าเคลื่อนไหวต่อฉากจากคลัง (motion-catalog) · แนบคลิป/รูปตัวอย่าง → ดึงภาพในเบราว์เซอร์ส่งให้ AI ดูท่า (ไม่อัปโหลดคลิป)
 */
import { useEffect, useRef, useState } from "react";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { framesFromFile } from "@/lib/promo-video/media";
import { motionDef, type PromoSceneFx } from "@/lib/promo-video/motion-catalog";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { AiPriceTag } from "@/components/ai-price-tag";
import type { SkuPickerValue } from "@/components/pickers";
import type { BrandOption } from "@/app/tasks/data";
import { r2ImageUrl } from "@/lib/r2-image";
import { aiPromoDraft, searchSkus, type AiDraft } from "@/lib/promo-video/client";
import { festivalOf } from "@/lib/promo-video/motions";
import { PROMO_ASPECTS, PROMO_MAX_ITEMS, type PromoAspect, type PromoTexts } from "@/lib/promo-video/types";

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
const ENGINES = ["pop", "unbox", "slide"];

export type AppliedDraft = {
  name: string; texts: PromoTexts; aspect: PromoAspect | null; festival: string | null;
  scenes: { template: string; per_item: boolean; motion?: string | null; fx?: PromoSceneFx; duration?: number | null }[]; skus: SkuPickerValue[]; brandId: string | null;
};

export function AiDraftModal({ open, onClose, brands, defaultBrandId, onApply, applyLabel, initialPrompt }: {
  open: boolean; onClose: () => void; brands: BrandOption[]; defaultBrandId: string | null;
  /** พิมพ์มาจากกล่องม่วงในแผงเทมเพลตแล้ว → เปิดมาร่างให้ทันที */
  initialPrompt?: string;
  onApply: (d: AppliedDraft) => void | Promise<void>; applyLabel?: string;
}) {
  const t = useT();
  const [prompt, setPrompt] = useState("");
  const [brandId, setBrandId] = useState<string | null>(defaultBrandId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [skus, setSkus] = useState<SkuPickerValue[]>([]);
  const [pick, setPick] = useState<string[]>([]);
  /** ภาพจากคลิป/รูปตัวอย่าง (ให้ AI ดูท่า) */
  const [frames, setFrames] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const takeFile = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); setErr(null);
    try {
      const got = await framesFromFile(file, 4);
      if (!got.length) throw new Error(t("อ่านไฟล์นี้ไม่ได้ — ใช้คลิป (mp4/webm/mov) หรือรูปภาพ", "Can't read this file — use a video (mp4/webm/mov) or an image"));
      setFrames((f) => (file.type.startsWith("image/") ? [...f, ...got].slice(-4) : got));
    } catch (e) { setErr((e as Error).message); }
    finally { setReading(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const drop = useFileDrop((files) => void takeFile(files[0]), { accept: ["video/", "image/"], disabled: !open || busy, onReject: () => setErr(t("วางได้เฉพาะคลิปหรือรูป", "Only videos or images")) });
  const zone = drop.zone("example");
  useEffect(() => {
    if (!open) return;
    setDraft(null); setErr(null); setSkus([]); setPick([]); setBrandId(defaultBrandId); setFrames([]);
    if (initialPrompt?.trim()) { setPrompt(initialPrompt); void run(initialPrompt); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async (text = prompt) => {
    setBusy(true); setErr(null);
    try {
      const d = await aiPromoDraft(text, brandId ?? defaultBrandId, frames);
      setDraft(d);
      const q = (d.search ?? "").trim();
      const found = q ? await searchSkus(q, PROMO_MAX_ITEMS).catch(() => []) : [];
      setSkus(found); setPick(found.filter((s) => s.image_key).slice(0, PROMO_MAX_ITEMS).map((s) => s.id));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const scenes = (draft?.scenes ?? []).filter((s) => ENGINES.includes(s.template ?? "")).slice(0, 4).map((s) => ({ template: s.template as string, per_item: !!s.per_item, motion: s.motion ?? null, fx: s.fx }));
  /** ชื่อท่าที่ AI เลือกของฉากหนึ่ง (โชว์ในร่างก่อนกดใช้) */
  const motionNames = (sc: (typeof scenes)[number]) => {
    const keys = [sc.motion, sc.fx?.out, sc.fx?.loop, sc.fx?.title, sc.fx?.price, sc.fx?.transition, sc.fx?.camera, sc.fx?.bg, ...(sc.fx?.deco ?? [])];
    return keys.map((k) => motionDef(k)).filter((d): d is NonNullable<typeof d> => !!d).map((d) => t(d.name, d.name_en));
  };
  const fest = festivalOf(draft?.festival ?? null);
  const apply = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await onApply({
        name: (draft.name ?? "").slice(0, 120) || prompt.slice(0, 60), texts: draft.texts ?? {},
        aspect: PROMO_ASPECTS.includes(draft.aspect as PromoAspect) ? (draft.aspect as PromoAspect) : null,
        festival: fest?.key ?? null, scenes: scenes.length ? scenes : [{ template: "pop", per_item: false, motion: null }],
        skus: skus.filter((s) => pick.includes(s.id)), brandId,
      });
      onClose();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const tx = draft?.texts ?? {};
  return (
    <ERPModal open={open} onClose={onClose} title={t("ทำคลิปจากประโยคเดียว (AI)", "Make a clip from one sentence (AI)")} size="md" closeOnBackdrop={!busy}
      footer={<><AiPriceTag k="ai.promo_video" place="draft" className="mr-auto" /><button className={btnLine} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        {draft ? <><button className={btnLine} disabled={busy} onClick={() => void run()}>{t("ร่างใหม่", "Redo")}</button>
          <button className={btnMain} disabled={busy} onClick={apply}>{applyLabel ?? t("ใช้ร่างนี้", "Use this draft")}</button></>
          : <button className={btnMain} disabled={busy || reading || (!prompt.trim() && !frames.length)} onClick={() => void run()}>{busy ? t("AI กำลังคิด…", "AI is thinking…") : t("ให้ AI ร่าง", "Draft with AI")}</button>}</>}>
      <div className="space-y-3 text-[13px]">
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} autoFocus
          placeholder={t("เช่น โปร 12.12 กระเป๋า Pixie ทุกสี เหลือ 990 จาก 1,290 อยากได้แบบแกะกล่องแล้วโชว์ทีละสี", "e.g. 12.12 sale, Pixie bags in every color, now 990 from 1,290, unbox then show each color")}
          className="w-full rounded-lg border border-[var(--ui-border)] p-2.5" />
        <div {...drop.guard} {...zone} className="relative rounded-lg border border-dashed border-[var(--ui-border)] p-2.5">
          <FileDropHint show={drop.over === "example"} label={t("วางคลิป/รูปตัวอย่างตรงนี้", "Drop an example clip/image here")} />
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="movie" />
            <div className="min-w-0 flex-1 text-[12.5px]">
              <div className="font-semibold">{t("อยากได้ท่าแบบคลิปไหน? (ไม่บังคับ)", "Want motion like a clip you saw? (optional)")}</div>
              <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("แนบคลิปหรือรูปตัวอย่าง AI จะดูแล้วเลือกท่าจากคลังที่ใกล้เคียงที่สุด · ลากมาวาง/Ctrl+V ได้", "Attach an example clip or images; AI picks the closest motions from the library · drag-drop or Ctrl+V")}</div>
            </div>
            <button className={btnLine} disabled={reading || busy} onClick={() => fileRef.current?.click()}>{reading ? t("กำลังอ่าน…", "Reading…") : t("แนบคลิป/รูป", "Attach")}</button>
            <input ref={fileRef} type="file" accept="video/*,image/*" className="hidden" onChange={(e) => void takeFile(e.target.files?.[0])} />
          </div>
          {frames.length > 0 && (
            <div className="mt-2 flex items-center gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {frames.map((f, i) => <img key={i} src={f} alt="" className="h-14 w-auto rounded-md border border-[var(--ui-border-soft)]" />)}
              <button className="ml-1 text-[12px] text-[var(--ui-danger-text)]" onClick={() => setFrames([])}>{t("เอาออก", "Remove")}</button>
            </div>
          )}
        </div>
        <select value={brandId ?? ""} onChange={(e) => setBrandId(e.target.value || null)} className="h-9 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2" aria-label={t("แบรนด์", "Brand")}>
          <option value="">{t("— แบรนด์ (ให้ AI เขียนตามโทน) —", "— Brand (for its tone) —")}</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {err && <div className="rounded-lg bg-[var(--ui-danger-bg)] p-2 text-[var(--ui-danger-text)]">{err}</div>}
        {draft && (
          <div className="space-y-2 rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-page-2)] p-3">
            <div className="font-semibold">{draft.name}</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12.5px]">
              <span className="text-[var(--ui-text-3)]">{t("หัวข้อ", "Headline")}</span><span>{tx.title || "-"}</span>
              <span className="text-[var(--ui-text-3)]">{t("ข้อความรอง", "Subheading")}</span><span>{tx.subtitle || "-"}</span>
              <span className="text-[var(--ui-text-3)]">{t("ราคา", "Price")}</span><span>{tx.price || "-"} {tx.old_price ? <s className="text-[var(--ui-muted)]">{tx.old_price}</s> : null}</span>
              <span className="text-[var(--ui-text-3)]">{t("ปุ่ม", "CTA")}</span><span>{tx.cta || "-"}</span>
              <span className="text-[var(--ui-text-3)]">{t("ฉาก", "Scenes")}</span><span>{scenes.map((s) => `${({ pop: t("ป๊อปทีละชิ้น", "Pop one by one"), unbox: t("แกะกล่อง", "Unbox"), slide: t("เลื่อนสไลด์", "Slide") } as Record<string, string>)[s.template] ?? s.template}${s.per_item ? t(" (ฉากละชิ้น)", " (per item)") : ""}`).join(" → ") || t("ป๊อปทีละชิ้น", "Pop one by one")}</span>
              <span className="text-[var(--ui-text-3)]">{t("เทศกาล", "Festival")}</span><span>{fest ? t(fest.name, fest.name_en) : "-"}</span>
            </div>
            {scenes.some((sc) => motionNames(sc).length) && (
              <div className="space-y-0.5 text-[12px]">
                <div className="text-[var(--ui-text-3)]">{t("ท่าเคลื่อนไหวที่ AI เลือก (แก้ได้ทีหลังในคลังท่า)", "Motions AI picked (editable later in the library)")}</div>
                {scenes.map((sc, i) => <div key={i}>{t(`ฉาก ${i + 1}`, `Scene ${i + 1}`)}: {motionNames(sc).join(" · ") || t("ท่าปกติ", "Default")}</div>)}
              </div>
            )}
            {draft.motion_note && <div className="text-[12px] text-[var(--ui-text-3)]">{draft.motion_note}</div>}
            {draft.note && <div className="text-[12px] text-[var(--ui-text-3)]">{draft.note}</div>}
            <div className="text-[12px] font-semibold">{skus.length ? t(`สินค้าที่ค้นเจอ "${draft.search}" (ติ๊กที่จะใส่)`, `Products found for "${draft.search}" (tick to add)`) : t("ไม่พบสินค้าจากคำค้น — เพิ่มสินค้าเองได้ภายหลัง", "No products found — add them yourself later")}</div>
            <div className="flex flex-wrap gap-1.5">
              {skus.map((s) => {
                const on = pick.includes(s.id);
                return (
                  <button key={s.id} onClick={() => setPick((p) => (on ? p.filter((x) => x !== s.id) : p.length >= PROMO_MAX_ITEMS ? p : [...p, s.id]))}
                    className={`flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2 text-[12px] ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-muted)]"}`}>
                    {s.image_key
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={r2ImageUrl(s.image_key, 64) ?? ""} alt="" className="h-6 w-6 rounded-full object-cover" />
                      : <span className="h-6 w-6 rounded-full bg-[var(--ui-raised)]" />}
                    {s.code}{on && <Icon name="check" size={11} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ERPModal>
  );
}
