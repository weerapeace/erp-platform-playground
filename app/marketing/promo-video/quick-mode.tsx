"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — "โหมดด่วน 3 ขั้น" (เจ้าของเลือก 2026-12-16 ข้อเสนอ 1-3)
 *   ① คลิปตัวอย่าง → AI ทำตาม (จำนวนฉาก · ความยาวแต่ละฉาก · ข้อความ · ท่า) — ดึงภาพในเบราว์เซอร์ ไม่อัปคลิปขึ้นระบบ
 *   ② เปลี่ยนรูป: ช่องสินค้า (กด = เปลี่ยนสินค้าจาก ERP · รูปจากเครื่อง = ตัดพื้นให้เอง) · ลากรูปมาวางบนสินค้าบนจอก็ได้ (editor.tsx)
 *   ③ ส่งออก: MP4 / ชุด CapCut (export-modal.tsx)
 *   "แต่งละเอียด" = เปิดหน้าแก้เต็ม (ตัวเดิม) · ทุกขั้นย้อนได้ด้วย toast "ย้อนกลับ"
 *   ของกลาง: useFileDrop/FileDropHint · AiPriceTag · aiPromoDraft (/api/promo-video/ai) · framesWithTimes · r2ImageUrl
 */
import { useRef, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { FileDropHint, useFileDrop } from "@/components/file-drop";
import { AiPriceTag } from "@/components/ai-price-tag";
import type { SkuPickerValue } from "@/components/pickers";
import type { BrandOption } from "@/app/tasks/data";
import { r2ImageUrl } from "@/lib/r2-image";
import { framesWithTimes } from "@/lib/promo-video/media";
import { aiPromoDraft, searchSkus } from "@/lib/promo-video/client";
import { festivalOf } from "@/lib/promo-video/motions";
import { PROMO_ASPECTS, PROMO_MAX_ITEMS, type PromoAspect, type PromoItem } from "@/lib/promo-video/types";
import type { AppliedDraft } from "./ai-draft-modal";

const btnLine = "flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
const ENGINES = ["pop", "unbox", "slide"];
const REF_FRAMES = 8;

function Step({ n, title, done, children, hint }: { n: number; title: string; done?: boolean; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${done ? "bg-[var(--ui-ok-bg)] text-[var(--ui-ok-text)]" : "bg-[var(--ui-accent)] text-white"}`}>{done ? <Icon name="check" size={13} /> : n}</span>
        <h2 className="text-[14px] font-semibold text-[var(--ui-text)]">{title}</h2>
      </div>
      {hint && <p className="mb-2 text-[12px] text-[var(--ui-text-3)]">{hint}</p>}
      {children}
    </section>
  );
}

export function QuickMode({ name, items, sceneCount, duration, canEdit, brandId, brands, stage, slotBusy, onPlan, onSwapSku, onSwapFile, onAddItems, onRemoveItem, onExport, onAdvanced }: {
  name: string; items: PromoItem[]; sceneCount: number; duration: number; canEdit: boolean;
  brandId: string | null; brands: BrandOption[];
  /** จอตัวอย่าง (กล่องเดียวกับหน้าแก้เต็ม · ลากรูปมาวางบนสินค้าได้) */
  stage: ReactNode;
  /** sku ที่กำลังตัดพื้น/อัปรูป */
  slotBusy: string | null;
  onPlan: (d: AppliedDraft) => void | Promise<void>;
  onSwapSku: (sku: string) => void;
  onSwapFile: (sku: string, file: File) => void;
  onAddItems: () => void;
  onRemoveItem: (sku: string) => void;
  onExport: (pack: boolean) => void;
  onAdvanced: () => void;
}) {
  const t = useT();
  const [ref, setRef] = useState<{ name: string; frames: string[]; times: number[]; len: number } | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [extra, setExtra] = useState("");
  const [brand, setBrand] = useState<string | null>(brandId);
  const fileRef = useRef<HTMLInputElement>(null);
  const slotFile = useRef<HTMLInputElement>(null);
  const slotFor = useRef<string | null>(null);

  const takeClip = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); setErr(null); setNote(null);
    try {
      const got = await framesWithTimes(file, REF_FRAMES);
      if (!got.frames.length) throw new Error(t("อ่านไฟล์นี้ไม่ได้ — ใช้คลิป mp4/webm/mov", "Can't read this file — use an mp4/webm/mov clip"));
      setRef({ name: file.name, ...got });
    } catch (e) { setErr((e as Error).message); }
    finally { setReading(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const drop = useFileDrop((files) => void takeClip(files[0]), { accept: ["video/"], disabled: !canEdit || busy || reading, onReject: () => setErr(t("วางได้เฉพาะไฟล์คลิป", "Only video files")) });
  const zone = drop.zone("ref");

  const runAi = async () => {
    if (!ref) return;
    setBusy(true); setErr(null);
    try {
      const d = await aiPromoDraft(extra.trim(), brand, ref.frames, { clip_len: ref.len, frame_times: ref.times });
      const q = (d.search ?? "").trim();
      const skus: SkuPickerValue[] = !items.length && q ? (await searchSkus(q, PROMO_MAX_ITEMS).catch(() => [])).filter((s) => s.image_key).slice(0, PROMO_MAX_ITEMS) : [];
      const scenes = (d.scenes ?? []).filter((s) => ENGINES.includes(s.template ?? "")).slice(0, 6)
        .map((s) => ({ template: s.template as string, per_item: !!s.per_item, motion: s.motion ?? null, fx: s.fx, duration: s.duration ?? null }));
      await onPlan({
        name: (d.name ?? "").slice(0, 120) || name, texts: d.texts ?? {},
        aspect: PROMO_ASPECTS.includes(d.aspect as PromoAspect) ? (d.aspect as PromoAspect) : null,
        festival: festivalOf(d.festival ?? null)?.key ?? null, scenes: scenes.length ? scenes : [{ template: "pop", per_item: false, motion: null }],
        skus, brandId: brand,
      });
      setNote([d.motion_note, d.note].filter(Boolean).join(" · ") || null);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const hasItems = items.length > 0;
  const steps = (
    <div className="space-y-3">
      <Step n={1} done={!!note} title={t("โยนคลิปตัวอย่าง", "Drop a reference clip")}
        hint={t("คลิปที่ชอบจาก TikTok/Reels (ดาวน์โหลดเป็น MP4 ก่อน) — AI ดูจังหวะตัดฉาก ความยาว ข้อความ ท่าเข้า แล้วทำโครงให้ · ไม่มีคลิปก็ข้ามไปขั้น 2 ได้", "A clip you like from TikTok/Reels (download it as MP4 first) — AI copies its cuts, lengths, text and moves · no clip? skip to step 2")}>
        <div {...drop.guard} {...zone} className="relative rounded-lg border border-dashed border-[var(--ui-border)] p-2.5">
          <FileDropHint show={drop.over === "ref"} label={t("วางคลิปตัวอย่างตรงนี้", "Drop the reference clip here")} />
          {ref ? (
            <div className="space-y-2">
              <div className="flex gap-1 overflow-x-auto">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {ref.frames.map((f, i) => <img key={i} src={f} alt="" className="h-16 w-auto shrink-0 rounded border border-[var(--ui-border-soft)]" title={`${ref.times[i]?.toFixed(1) ?? ""}s`} />)}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--ui-text-2)]">
                <span className="min-w-0 truncate">{ref.name} · {ref.len.toFixed(1)} {t("วิ", "s")}</span>
                <button className="text-[var(--ui-accent)] underline" disabled={busy} onClick={() => fileRef.current?.click()}>{t("เปลี่ยนคลิป", "Change clip")}</button>
              </div>
            </div>
          ) : (
            <button className={btnLine + " w-full"} disabled={!canEdit || reading} onClick={() => fileRef.current?.click()}>
              <Icon name="upload" /> {reading ? t("กำลังอ่านคลิป…", "Reading the clip…") : t("เลือกคลิป หรือ ลากมาวาง", "Choose a clip or drag it here")}
            </button>
          )}
          <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm" className="hidden" onChange={(e) => void takeClip(e.target.files?.[0])} />
        </div>
        {ref && (
          <div className="mt-2 space-y-2">
            <input value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={300} disabled={busy}
              placeholder={t("บอก AI เพิ่ม (ไม่ใส่ก็ได้) เช่น โปร 12.12 เหลือ 990", "Extra notes for AI (optional), e.g. 12.12 sale ฿990")}
              className="h-9 w-full rounded-lg border border-[var(--ui-border)] px-2.5 text-[13px]" />
            <div className="flex flex-wrap items-center gap-2">
              <select value={brand ?? ""} disabled={busy} onChange={(e) => setBrand(e.target.value || null)} className="h-9 max-w-[180px] rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[13px]" aria-label={t("แบรนด์", "Brand")}>
                <option value="">{t("แบรนด์: —", "Brand: —")}</option>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <button className={btnMain} disabled={!canEdit || busy} onClick={() => void runAi()}>
                <Icon name="sparkles" /> {busy ? t("AI กำลังดูคลิป…", "AI is watching…") : t("ให้ AI ทำตามคลิปนี้", "Make it like this clip")}
              </button>
              <AiPriceTag k="ai.promo_video" place="draft" />
            </div>
            <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("ทำแล้วไม่ชอบ กด \"ย้อนกลับ\" ที่แจ้งมุมจอได้ · ฉากเดิมไม่หาย", "Don't like it? Press \"Undo\" on the notice · your old scenes come back")}</div>
          </div>
        )}
        {note && <div className="mt-2 rounded-lg bg-[var(--ui-ok-bg)] p-2 text-[12px] text-[var(--ui-ok-text)]">{t(`ได้ ${sceneCount} ฉาก · ${duration.toFixed(1)} วิ`, `${sceneCount} scenes · ${duration.toFixed(1)} s`)} — {note}</div>}
        {err && <div className="mt-2 rounded-lg bg-[var(--ui-danger-bg)] p-2 text-[12px] text-[var(--ui-danger-text)]">{err}</div>}
      </Step>

      <Step n={2} done={hasItems} title={t("เปลี่ยนรูป", "Swap the pictures")}
        hint={t("กดช่องเพื่อเปลี่ยนเป็นสินค้าอื่นใน ERP · หรือใช้รูปจากเครื่อง (ตัดพื้นให้อัตโนมัติ) · ลากรูปมาวางบนสินค้าบนจอก็ได้", "Tap a slot to swap in another ERP product · or use a picture from your computer (background removed for you) · or drop a picture onto a product on the stage")}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {items.map((it, i) => {
            const src = r2ImageUrl(it.cutout_key || it.image_key, 240);
            const working = slotBusy === it.sku_id;
            return (
              <div key={it.sku_id} className="group relative overflow-hidden rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-page-2)]">
                <button className="block w-full" disabled={!canEdit || working} onClick={() => onSwapSku(it.sku_id)} title={t("เปลี่ยนเป็นสินค้าอื่น", "Swap for another product")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt={it.code} className="aspect-square w-full object-contain" loading="lazy" /> : <div className="flex aspect-square items-center justify-center text-[11px] text-[var(--ui-muted)]">{it.code}</div>}
                </button>
                <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[10px] text-white">{i + 1}</span>
                {working && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-[11px] text-white">{t("กำลังตัดพื้น…", "Removing bg…")}</div>}
                <div className="flex items-center gap-0.5 border-t border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-0.5">
                  <span className="min-w-0 flex-1 truncate px-1 text-[10.5px] text-[var(--ui-text-2)]">{it.code}</span>
                  <button className="rounded p-1 hover:bg-[var(--ui-page)] disabled:opacity-40" disabled={!canEdit || working} title={t("ใช้รูปจากเครื่อง", "Use a picture from this device")} aria-label={t("ใช้รูปจากเครื่อง", "Use a picture from this device")}
                    onClick={() => { slotFor.current = it.sku_id; slotFile.current?.click(); }}><Icon name="photo" size={13} /></button>
                  <button className="rounded p-1 hover:bg-[var(--ui-page)] disabled:opacity-40" disabled={!canEdit || working} title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")}
                    onClick={() => onRemoveItem(it.sku_id)}><Icon name="x" size={13} /></button>
                </div>
              </div>
            );
          })}
          {canEdit && items.length < PROMO_MAX_ITEMS && (
            <button className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--ui-border)] text-[12px] text-[var(--ui-text-2)] hover:bg-[var(--ui-page)]" onClick={onAddItems}>
              <Icon name="plus" /> {t("เพิ่มสินค้า", "Add product")}
            </button>
          )}
        </div>
        <input ref={slotFile} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; const sku = slotFor.current; if (f && sku) onSwapFile(sku, f); e.target.value = ""; }} />
      </Step>

      <Step n={3} title={t("ส่งออก", "Export")}>
        <div className="grid gap-2 sm:grid-cols-2">
          <button className={btnMain + " h-11"} disabled={!hasItems} onClick={() => onExport(false)}><Icon name="download" /> {t("ส่งออก MP4", "Export MP4")}</button>
          <button className={btnLine + " h-11"} disabled={!hasItems} onClick={() => onExport(true)}><Icon name="package" /> {t("ชุดสำหรับ CapCut", "CapCut pack")}</button>
        </div>
        <div className="mt-1.5 text-[11.5px] text-[var(--ui-text-3)]">{t("ชุด CapCut = ZIP: คลิปเต็ม HD 1080 · ทีละฉาก · ไม่มีตัวหนังสือ · PNG สินค้า · ไฟล์บอกเวลา", "CapCut pack = ZIP: full clip HD 1080 · per scene · no text · product PNGs · timing notes")}</div>
      </Step>

      <button className={btnLine + " w-full"} onClick={onAdvanced}><Icon name="adjustments" /> {t("แต่งละเอียด (เปิดหน้าแก้เต็ม)", "Fine-tune (open the full editor)")}</button>
    </div>
  );

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,420px)] md:p-4">
      <div className="flex flex-col items-center gap-2 md:sticky md:top-3 md:self-start">
        {stage}
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t(`${sceneCount} ฉาก · ${duration.toFixed(1)} วิ · กดสินค้าบนจอ หรือลากรูปมาวางเพื่อเปลี่ยน`, `${sceneCount} scenes · ${duration.toFixed(1)} s · tap a product or drop a picture on it to swap`)}</div>
      </div>
      {steps}
    </div>
  );
}
