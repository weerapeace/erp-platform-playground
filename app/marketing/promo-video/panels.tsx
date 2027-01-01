"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — แผงเสริมในหน้าแก้งาน (ระยะ 4-6)
 *   useErpLive     = ราคาขาย/ราคาเต็มจาก ERP (ตัวค้นสินค้ากลาง) + สต๊อก (lib/sku-stock) ของสินค้าในงาน
 *   priceWarnings  = เตือนราคาในคลิปไม่ตรง ERP · ErpPriceBox = กล่องราคาจริง + ปุ่มใช้ราคาจาก ERP
 *   MotionSection  = ท่าโผล่ของสินค้าในฉาก (ท่าตั้งต้น + ท่าที่บันทึกเอง) · FestivalSection = ชุดเทศกาล
 *   (ตำแหน่งตามบอร์ด Claude Design) FestivalSection = แผงซ้าย · MusicRow = แถวใต้แถบเวลา · HeadlineAI = แผงขวา · CaptionBox = หน้าต่างส่งออก
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { getSkuPrices, getSkuStock, aiPromoCaption, uploadPromoFile, type SkuLive } from "@/lib/promo-video/client";
import { detectBeats, loadMusic, prepareMusicFile } from "@/lib/promo-video/media";
import { buildSoundtrack } from "@/lib/promo-video/sfx";
import type { PromoScene } from "@/lib/promo-video/render";
import { FESTIVALS, nextFestival } from "@/lib/promo-video/motions";
import { MOTION_PRESETS, motionDef, type FxSlot, type MotionCat } from "@/lib/promo-video/motion-catalog";
import type { SceneMotionValue } from "./motion-library-modal";
import { engineUsesMotion } from "@/lib/promo-video/template-engines";
import type { PromoItem, PromoMotion, PromoMusic, PromoTexts } from "@/lib/promo-video/types";

const card = "rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)]";
const btnSm = "h-8 shrink-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnSmMain = "h-8 shrink-0 rounded-md bg-[var(--ui-accent)] px-2.5 text-[12px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
export const baht = (n: number) => `฿${n.toLocaleString("en-US")}`;
const numOf = (s: string | number | undefined | null) => { const m = String(s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

/* ───────── ราคา + สต๊อกจาก ERP (ระยะ 4) ───────── */
export type ErpLive = { prices: Record<string, SkuLive>; stock: Record<string, { on_hand: number; available: number }>; loading: boolean; reload: () => void };
export function useErpLive(items: PromoItem[]): ErpLive {
  const [prices, setPrices] = useState<Record<string, SkuLive>>({});
  const [stock, setStock] = useState<Record<string, { on_hand: number; available: number }>>({});
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const key = items.map((i) => i.sku_id).sort().join(",");
  useEffect(() => {
    if (!items.length) { setPrices({}); setStock({}); return; }
    let alive = true; setLoading(true);
    Promise.all([
      getSkuPrices(items.map((i) => i.code)).catch(() => ({})),
      getSkuStock(items.map((i) => i.sku_id)).catch(() => ({})),
    ]).then(([p, s]) => { if (alive) { setPrices(p); setStock(s); } }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);
  return { prices, stock, loading, reload: useCallback(() => setTick((x) => x + 1), []) };
}
export const isOutOfStock = (live: ErpLive, it: PromoItem) => { const s = live.stock[it.sku_id]; return !!s && s.available <= 0; };

export function erpPriceOf(live: ErpLive, items: PromoItem[]) {
  const list = [...new Set(items.map((i) => live.prices[i.code]?.list_price).filter((x): x is number => typeof x === "number" && x > 0))].sort((a, b) => a - b);
  const fake = [...new Set(items.map((i) => live.prices[i.code]?.fake_price).filter((x): x is number => typeof x === "number" && x > 0))].sort((a, b) => a - b);
  return { list, fake };
}
/** เตือนราคาในคลิปไม่ตรง ERP (ข้อความภาษาคน) */
export function priceWarnings(t: (th: string, en: string) => string, texts: PromoTexts, live: ErpLive, items: PromoItem[]): string[] {
  const out: string[] = [];
  const { list, fake } = erpPriceOf(live, items);
  const p = numOf(texts.price), o = numOf(texts.old_price);
  if (list.length > 1) out.push(t(`สินค้าในคลิปราคาขายไม่เท่ากัน (${list.map(baht).join(", ")})`, `Products have different prices (${list.map(baht).join(", ")})`));
  if (p != null && list.length && !list.includes(p)) out.push(t(`ราคาในคลิป ${baht(p)} ไม่ตรงราคาขายใน ERP (${list.map(baht).join(", ")})`, `Clip price ${baht(p)} doesn't match the ERP price (${list.map(baht).join(", ")})`));
  if (o != null && fake.length && !fake.includes(o)) out.push(t(`ราคาเดิม ${baht(o)} ไม่ตรงราคาเต็มใน ERP (${fake.map(baht).join(", ")})`, `Old price ${baht(o)} doesn't match the ERP full price (${fake.map(baht).join(", ")})`));
  if (p != null && o != null && p >= o) out.push(t("ราคาโปรต้องน้อยกว่าราคาเดิม", "Promo price should be lower than the old price"));
  return out;
}

export function ErpPriceBox({ live, items, texts, canEdit, onApply }: {
  live: ErpLive; items: PromoItem[]; texts: PromoTexts; canEdit: boolean; onApply: (t: Partial<PromoTexts>) => void;
}) {
  const t = useT();
  if (!items.length) return null;
  const { list, fake } = erpPriceOf(live, items);
  const warns = priceWarnings(t, texts, live, items);
  const out = items.filter((it) => isOutOfStock(live, it));
  const apply = () => {
    if (!list.length) return;
    onApply({ price: list.length > 1 ? t(`เริ่ม ${baht(list[0])}`, `From ${baht(list[0])}`) : baht(list[0]), old_price: fake.length ? baht(fake[fake.length - 1]) : texts.old_price ?? "" });
  };
  return (
    <div className="space-y-1.5 rounded-lg bg-[var(--ui-page)] p-2 text-[12px]">
      <div className="flex items-center gap-2">
        <span className="text-[var(--ui-text-2)]">{t("ราคาใน ERP:", "ERP price:")}</span>
        <span className="font-semibold text-[var(--ui-text)]">{live.loading ? "…" : list.length ? list.map(baht).join(" / ") : t("ไม่มีราคา", "no price")}</span>
        {fake.length > 0 && <span className="text-[var(--ui-muted)] line-through">{fake.map(baht).join(" / ")}</span>}
        <span className="flex-1" />
        <button className={btnSm} onClick={live.reload} title={t("โหลดใหม่", "Reload")} aria-label={t("โหลดใหม่", "Reload")}><Icon name="refresh" /></button>
        {canEdit && <button className={btnSm} disabled={!list.length} onClick={apply}>{t("ใช้ราคาจาก ERP", "Use ERP price")}</button>}
      </div>
      {warns.map((w) => <div key={w} className="flex gap-1.5 text-[var(--ui-warn-text)]"><Icon name="alert-triangle" />{w}</div>)}
      {out.length > 0 && <div className="flex gap-1.5 text-[var(--ui-danger-text)]"><Icon name="alert-triangle" />{t(`หมดสต๊อก: ${out.map((i) => i.code).join(" · ")}`, `Out of stock: ${out.map((i) => i.code).join(" · ")}`)}</div>}
    </div>
  );
}

/* ───────── ท่าโผล่ของสินค้า (ระยะ 6) — แผงขวา "ท่าเข้า" ตามบอร์ด ───────── */
export function MotionSection({ value, engine, custom, canEdit, onOpen, onClear, onPreset, onBadge, brandStyle }: {
  value: SceneMotionValue; engine: string; custom: PromoMotion[]; canEdit: boolean;
  /** เปิดคลังท่าที่หมวดนี้ */ onOpen: (cat: MotionCat) => void;
  /** เอาท่าของช่องนี้ออก (ท่าเข้า = กลับเป็นป๊อปเด้ง · ของตกแต่ง = เอาชิ้นนี้ออก) */ onClear: (slot: FxSlot, key: string) => void;
  /** ใส่ชุดท่าสำเร็จรูปทุกฉาก */ onPreset?: (key: string) => void;
  /** คำบนป้าย/ริบบิ้นของฉากนี้ */ onBadge?: (text: string) => void;
  /** สไตล์ท่าประจำแบรนด์ (มีเมื่อเลือกแบรนด์แล้ว) · has = ตั้งไว้แล้ว → มีปุ่ม "สไตล์แบรนด์" ในชุดท่า */
  brandStyle?: { has: boolean; onSave: () => void; onClear: () => void };
}) {
  const t = useT();
  const usable = engineUsesMotion(engine);
  const nameOf = (k: string) => {
    if (k.startsWith("c:")) { const m = custom.find((x) => `c:${x.id}` === k); return m ? t(m.name, m.name_en || m.name) : t("(ท่าที่ลบไปแล้ว)", "(deleted motion)"); }
    const d = motionDef(k); return d ? t(d.name, d.name_en) : k;
  };
  const rows: { cat: MotionCat; slot: FxSlot; label: string; keys: string[] }[] = [
    { cat: "in", slot: "motion", label: t("ท่าเข้า", "Entrance"), keys: [value.motion || "pop"] },
    { cat: "out", slot: "out", label: t("ท่าออก", "Exit"), keys: value.fx?.out ? [value.fx.out] : [] },
    { cat: "loop", slot: "loop", label: t("ท่าวน", "Loop"), keys: value.fx?.loop ? [value.fx.loop] : [] },
    { cat: "text", slot: "title", label: t("หัวข้อ", "Headline"), keys: value.fx?.title ? [value.fx.title] : [] },
    { cat: "text", slot: "price", label: t("ราคา", "Price"), keys: value.fx?.price ? [value.fx.price] : [] },
    { cat: "transition", slot: "transition", label: t("เข้าฉากนี้", "Transition in"), keys: value.fx?.transition ? [value.fx.transition] : [] },
    { cat: "camera", slot: "camera", label: t("กล้อง", "Camera"), keys: value.fx?.camera ? [value.fx.camera] : [] },
    { cat: "bg", slot: "bg", label: t("พื้นหลัง", "Background"), keys: value.fx?.bg ? [value.fx.bg] : [] },
    { cat: "deco", slot: "deco", label: t("ของตกแต่ง", "Decorations"), keys: value.fx?.deco ?? [] },
  ];
  return (
    <div className={`${card} space-y-2 p-3`}>
      <div className="flex items-center gap-2">
        <div className="flex-1 text-[13px] font-semibold text-[var(--ui-text)]">{t("ท่าเคลื่อนไหวของฉากนี้", "This scene's motion")}</div>
        <button className={btnSm} onClick={() => onOpen("in")}><Icon name="layout-grid" /> {t("คลังท่า", "Motion library")}</button>
      </div>
      {onPreset && canEdit && (
        <div className="space-y-1">
          <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("ชุดท่าสำเร็จรูป — กดเดียวใส่ครบทุกฉาก (ย้อนกลับได้)", "Ready-made styles — one tap fills every scene (undo-able)")}</div>
          <div className="flex flex-wrap gap-1.5">
            {brandStyle?.has && <button title={t("ท่าที่บันทึกไว้เป็นสไตล์ของแบรนด์นี้", "Moves saved as this brand's style")} onClick={() => onPreset("__brand")}
              className="rounded-full border border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ui-accent-text)]">{t("★ สไตล์แบรนด์", "★ Brand style")}</button>}
            {MOTION_PRESETS.map((pr) => (
              <button key={pr.key} title={t(pr.desc, pr.desc_en)} onClick={() => onPreset(pr.key)}
                className="rounded-full border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2.5 py-1 text-[12px] text-[var(--ui-text)] hover:border-[var(--ui-accent)] hover:bg-[var(--ui-accent-soft)]">{t(pr.name, pr.name_en)}</button>
            ))}
          </div>
          {brandStyle && (
            <div className="flex flex-wrap gap-x-3 text-[11.5px]">
              <button className="text-[var(--ui-accent-text)] hover:underline" onClick={brandStyle.onSave}>{brandStyle.has ? t("อัปเดตสไตล์แบรนด์จากฉากนี้", "Update brand style from this scene") : t("บันทึกท่าฉากนี้เป็นสไตล์แบรนด์", "Save this scene's moves as the brand style")}</button>
              {brandStyle.has && <button className="text-[var(--ui-danger-text)] hover:underline" onClick={brandStyle.onClear}>{t("ลบสไตล์แบรนด์", "Remove brand style")}</button>}
            </div>
          )}
        </div>
      )}
      <div className="divide-y divide-[var(--ui-border-soft)]">
        {rows.map((r) => {
          const off = r.slot === "motion" && !usable;
          return (
            <div key={r.slot} className="flex items-center gap-2 py-1.5">
              <span className="w-[86px] shrink-0 text-[12px] text-[var(--ui-text-3)]">{r.label}</span>
              <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                {off && <span className="text-[11.5px] text-[var(--ui-muted)]">{t("ใช้ท่าของเทมเพลต", "Template's own")}</span>}
                {!off && r.keys.map((k) => (
                  <span key={k} className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] py-0.5 pl-2 pr-1 text-[12px] text-[var(--ui-accent-strong)]">
                    <span className="truncate">{nameOf(k)}</span>
                    {canEdit && !(r.slot === "motion" && k === "pop") && <button aria-label={t("เอาออก", "Remove")} className="rounded-full px-1 hover:bg-[var(--ui-panel)]" onClick={() => onClear(r.slot, k)}>×</button>}
                  </span>
                ))}
                {!off && !r.keys.length && <span className="text-[11.5px] text-[var(--ui-muted)]">{r.slot === "transition" ? t("จางเข้า (ปกติ)", "Crossfade (default)") : t("ไม่ใช้", "None")}</span>}
              </div>
              {!off && <button className="shrink-0 text-[12px] text-[var(--ui-info-text)] disabled:opacity-40" disabled={!canEdit} onClick={() => onOpen(r.cat)}>{r.keys.length && r.slot !== "deco" ? t("เปลี่ยน", "Change") : t("+ เพิ่ม", "+ Add")}</button>}
            </div>
          );
        })}
      </div>
      {onBadge && (value.fx?.deco ?? []).some((k) => { const b = k.startsWith("c:") ? custom.find((m) => `c:${m.id}` === k)?.base : k; return b === "dc_badge" || b === "dc_ribbon"; }) && (
        <label className="flex items-center gap-2 text-[12px] text-[var(--ui-text-3)]">
          <span className="w-[86px] shrink-0">{t("คำบนป้าย", "Badge text")}</span>
          <input defaultValue={value.fx?.badge ?? ""} key={value.fx?.badge ?? ""} disabled={!canEdit} maxLength={12} placeholder="SALE"
            onBlur={(e) => { if (e.target.value !== (value.fx?.badge ?? "")) onBadge(e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12.5px] text-[var(--ui-text)]" />
        </label>
      )}
    </div>
  );
}

/** ชุดเทศกาล — แผงซ้าย (ตามบอร์ด: แถบส้ม "อีก X วันถึง…" + ชิปชุดเทศกาล) */
export function FestivalSection({ value, canEdit, onPick }: { value: string | null | undefined; canEdit: boolean; onPick: (key: string | null) => void }) {
  const t = useT();
  const next = nextFestival();
  const order = next ? [next.pack, ...FESTIVALS.filter((f) => f.key !== next.pack.key)] : FESTIVALS;
  return (
    <div className="space-y-2">
      {next && (
        <button disabled={!canEdit} onClick={() => onPick(next.pack.key)} className="flex w-full items-center gap-2 rounded-lg bg-[var(--ui-accent-soft)] px-2.5 py-1.5 text-left text-[12px] text-[var(--ui-accent-strong)] disabled:opacity-70">
          <Icon name="calendar" />
          <span className="flex-1">{next.days === 0
            ? t(`วันนี้ ${next.pack.name} · ใช้ชุดตกแต่ง ${next.pack.name}`, `${next.pack.name_en} is today · use its decoration pack`)
            : t(`อีก ${next.days} วันถึง ${next.pack.name} · แนะนำชุดตกแต่ง ${next.pack.name}`, `${next.days} days to ${next.pack.name_en} · try its decoration pack`)}</span>
        </button>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button disabled={!canEdit} onClick={() => onPick(null)} className={`rounded-full border px-2.5 py-1 text-[12px] ${!value ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent-strong)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)]"}`}>{t("ไม่ใช้ชุดเทศกาล", "No festival")}</button>
        {order.map((f) => (
          <button key={f.key} disabled={!canEdit} onClick={() => onPick(f.key)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${value === f.key ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent-strong)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text)]"}`}>
            <span className="h-3 w-3 rounded-full border border-[var(--ui-border)]" style={{ background: `linear-gradient(135deg, ${f.bg} 50%, ${f.accent} 50%)` }} />{t(`ชุดเทศกาล ${f.name}`, `${f.name_en} pack`)}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────── เพลง · ลงจังหวะ (ระยะ 6) — แถวใต้แถบเวลา ตามบอร์ด ───────── */
type MixFn = (music: { buffer: AudioBuffer; offset: number; volume: number } | null) => Promise<AudioBuffer | null>;
export function MusicRow({ music, duration, canEdit, onChange, onBeatSync, playing, time, scenes, sfx, onSfx, mix, sfxHint }: {
  music: PromoMusic | null | undefined; duration: number; canEdit: boolean; playing: boolean; time: number;
  onChange: (m: PromoMusic | null) => void;
  /** ไม่ส่ง = ไม่มีปุ่มลงจังหวะ */
  onBeatSync?: () => void;
  /** งานที่ไม่มีฉาก: ผสมเสียงเอง (ต้องนิ่งด้วย useCallback) · ข้อความบอกว่ามีเสียงอะไรบ้าง */
  mix?: MixFn; sfxHint?: string;
  /** เสียงประกอบท่า (ข้อเสนอข้อ 6) · scenes = ไว้คิดว่าเสียงตรงไหน */
  scenes?: PromoScene[]; sfx?: { on: boolean; volume: number } | null; onSfx?: (v: { on: boolean; volume: number }) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  usePreviewMusic(music, playing, time, duration, scenes, sfx, mix);

  const pick = async (f: File) => {
    try {
      setBusy(t("กำลังเตรียมเพลง…", "Preparing music…"));
      const { wav, buffer } = await prepareMusicFile(f);
      setBusy(t("กำลังหาจังหวะ…", "Finding the beat…"));
      const { bpm, beats } = detectBeats(buffer);
      setBusy(t("กำลังอัปโหลด…", "Uploading…"));
      const key = await uploadPromoFile(wav, "promo-video-music");
      const before = music ?? null;
      onChange({ key, name: f.name.replace(/\.[^.]+$/, "").slice(0, 80), volume: 0.8, offset: 0, duration: Math.round(buffer.duration * 10) / 10, bpm, beats });
      toast.undo(bpm ? t(`ใส่เพลงแล้ว · จังหวะ ${Math.round(bpm)} BPM`, `Music added · ${Math.round(bpm)} BPM`) : t("ใส่เพลงแล้ว (จับจังหวะไม่ได้)", "Music added (no clear beat)"), () => onChange(before));
    } catch (e) { toast.error(t("ใส่เพลงไม่สำเร็จ", "Couldn't add music"), { details: (e as Error).message }); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };
  const ticks = music ? music.beats.map((b) => b - music.offset).filter((x) => x >= 0 && x <= duration) : [];
  return (
    <div className="mt-2 border-t border-[var(--ui-raised)] pt-2 text-[12px]">
      <div className="flex items-center gap-2">
        <span className="w-24 shrink-0 font-semibold text-[var(--ui-text-2)]">{onBeatSync ? t("เพลง · ลงจังหวะ", "Music · beat") : t("เพลง", "Music")}</span>
        <button className="relative h-7 min-w-0 flex-1 overflow-hidden rounded-md border border-[var(--ui-border-soft)] bg-[var(--ui-page)] text-left" onClick={() => (music ? setOpen((v) => !v) : canEdit && fileRef.current?.click())} disabled={!!busy || (!music && !canEdit)}>
          {music ? <>
            <span className="absolute inset-y-0 left-0 bg-[var(--ui-ai-bg)]" style={{ width: `${Math.min(100, ((music.duration - music.offset) / Math.max(0.1, duration)) * 100)}%` }} />
            {ticks.map((b, i) => <span key={i} className="absolute top-1 bottom-1 w-[2px] rounded bg-[var(--ui-accent)]" style={{ left: `${(b / Math.max(0.1, duration)) * 100}%` }} />)}
            <span className="absolute left-0 top-0 h-full w-[2px] bg-[var(--ui-text)]" style={{ left: `${(Math.min(time, duration) / Math.max(0.1, duration)) * 100}%` }} />
            <span className="relative truncate px-2 leading-7 text-[var(--ui-text)]">{music.name}{music.bpm ? ` · ${Math.round(music.bpm)} BPM` : ""}</span>
          </> : <span className="px-2 leading-7 text-[var(--ui-muted)]">{busy ?? (canEdit ? t("+ ใส่เพลง (MP3/M4A/WAV)", "+ Add music (MP3/M4A/WAV)") : t("ไม่มีเพลง", "No music"))}</span>}
        </button>
        {music && canEdit && onBeatSync && <button className={btnSm} disabled={!music.beats.length} onClick={onBeatSync} title={t("ความยาวฉาก + จังหวะโผล่ ตามบีท", "Scene lengths + entrances on the beat")}>{t("ลงจังหวะ", "Beat-sync")}</button>}
        <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); }} />
      </div>
      {music && open && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pl-0 sm:pl-[104px]">
          <label className="flex min-w-[160px] flex-1 items-center gap-2">{t("ความดัง", "Volume")}
            <input type="range" min={0} max={1} step={0.05} disabled={!canEdit} value={music.volume} onChange={(e) => onChange({ ...music, volume: Number(e.target.value) })} className="flex-1" />
            <span className="w-8 text-right tabular-nums">{Math.round(music.volume * 100)}</span></label>
          <label className="flex min-w-[160px] flex-1 items-center gap-2">{t("เริ่มที่ (วิ)", "Start at (s)")}
            <input type="range" min={0} max={Math.max(0, music.duration - Math.min(duration, music.duration))} step={0.1} disabled={!canEdit} value={music.offset} onChange={(e) => onChange({ ...music, offset: Number(e.target.value) })} className="flex-1" />
            <span className="w-8 text-right tabular-nums">{music.offset.toFixed(1)}</span></label>
          {canEdit && <button className={btnSm} disabled={!!busy} onClick={() => fileRef.current?.click()}>{t("เปลี่ยนเพลง", "Change")}</button>}
          {canEdit && <button className={btnSm + " text-[var(--ui-danger-text)]"} onClick={() => { const b = music; onChange(null); setOpen(false); toast.undo(t("เอาเพลงออกแล้ว", "Music removed"), () => onChange(b)); }}>{t("เอาเพลงออก", "Remove")}</button>}
          <span className="w-full text-[11.5px] text-[var(--ui-muted)]">{t("ระบบตัดเหลือ 75 วินาทีแรก · ขีดส้ม = จังหวะ · ใช้เพลงที่มีสิทธิ์ใช้เท่านั้น", "We keep the first 75 s · orange ticks = beats · use music you have rights to")}{music.duration - music.offset < duration ? t(" · เพลงสั้นกว่าคลิป ช่วงท้ายจะเงียบ", " · music is shorter than the clip") : ""}</span>
        </div>
      )}
      {onSfx && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="w-24 shrink-0 font-semibold text-[var(--ui-text-2)]">{mix ? t("เสียงประกอบ", "Sound effects") : t("เสียงประกอบท่า", "Move sounds")}</span>
          <label className="flex items-center gap-1.5 text-[var(--ui-text)]">
            <input type="checkbox" disabled={!canEdit} checked={!!sfx?.on} onChange={(e) => onSfx({ on: e.target.checked, volume: sfx?.volume ?? 0.6 })} />
            {sfxHint ?? t("วูบตอนเปลี่ยนฉาก · ป๊อปตอนสินค้าโผล่ · ติ๊งตอนราคา", "Whoosh on transitions · pop on items · ding on price")}
          </label>
          {sfx?.on && <label className="flex min-w-[160px] flex-1 items-center gap-2">{t("ความดัง", "Volume")}
            <input type="range" min={0} max={1} step={0.05} disabled={!canEdit} value={sfx.volume} onChange={(e) => onSfx({ on: true, volume: Number(e.target.value) })} className="flex-1" />
            <span className="w-8 text-right tabular-nums">{Math.round(sfx.volume * 100)}</span></label>}
        </div>
      )}
    </div>
  );
}
/** เล่นเพลงตามจอตัวอย่าง (เล่น/หยุด/กระโดดตามแถบเวลา) */
function usePreviewMusic(music: PromoMusic | null | undefined, playing: boolean, time: number, duration: number, scenes?: PromoScene[], sfx?: { on: boolean; volume: number } | null, mix?: MixFn) {
  const ctxRef = useRef<AudioContext | null>(null);
  const [rawBuf, setBuf] = useState<AudioBuffer | null>(null);
  // เปิดเสียงประกอบ → ผสมเพลง + เสียงประกอบเป็นก้อนเดียว (รอแก้เสร็จ 0.4 วิ ค่อยผสมใหม่) แล้วเล่นก้อนนั้นแทนเพลง
  const [mixed, setMixed] = useState<AudioBuffer | null>(null);
  const sfxOn = !!sfx?.on && (sfx?.volume ?? 0) > 0;
  useEffect(() => {
    if (!sfxOn || (!mix && !scenes?.length)) { setMixed(null); return; }
    let alive = true;
    const tm = setTimeout(() => { const m = rawBuf && music ? { buffer: rawBuf, offset: music.offset, volume: music.volume } : null; void (mix ? mix(m) : buildSoundtrack(scenes ?? [], m, sfx)).then((b) => { if (alive) setMixed(b); }).catch(() => {}); }, 400);
    return () => { alive = false; clearTimeout(tm); };
  }, [sfxOn, sfx, scenes, rawBuf, music, mix]);
  const buf = mixed ?? rawBuf;
  const timeRef = useRef(time);
  useEffect(() => { timeRef.current = time; }, [time]);
  useEffect(() => { let alive = true; setBuf(null); if (music?.key) loadMusic(music.key).then((b) => { if (alive) setBuf(b); }).catch(() => {}); return () => { alive = false; }; }, [music?.key]);
  const vol = mixed ? 1 : music?.volume ?? 0, offset = mixed ? 0 : music?.offset ?? 0;
  useEffect(() => {
    if (!buf || !playing) return;
    const ctx = ctxRef.current ?? (ctxRef.current = new AudioContext());
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const gain = ctx.createGain(); gain.gain.value = vol; gain.connect(ctx.destination);
    const startAt = (tt: number) => { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(gain); s.start(0, Math.min(buf.duration, offset + tt)); return s; };
    let src = startAt(timeRef.current % Math.max(0.1, duration));
    let lastT = timeRef.current;
    const iv = setInterval(() => {   // จอวนกลับต้นคลิป → เริ่มเพลงใหม่
      const now = timeRef.current;
      if (now < lastT - 0.3) { try { src.stop(); } catch { /* หยุดไปแล้ว */ } src = startAt(now); }
      lastT = now;
    }, 120);
    return () => { clearInterval(iv); try { src.stop(); } catch { /* หยุดไปแล้ว */ } gain.disconnect(); };
  }, [buf, playing, duration, vol, offset]);
  // เบราว์เซอร์ไม่ให้เปิดเสียงก่อนผู้ใช้แตะจอ (เปิดงานที่มีเพลงอยู่แล้ว = เงียบ) → แตะ/กดครั้งแรกแล้วปลุกเสียง
  useEffect(() => {
    const wake = () => { const c = ctxRef.current; if (c && c.state === "suspended") void c.resume().catch(() => {}); };
    window.addEventListener("pointerdown", wake); window.addEventListener("keydown", wake);
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); void ctxRef.current?.close(); };
  }, []);
}

/* ───────── AI คิดหัวข้อ 5 แบบ (ระยะ 5) — แผงขวา ตามบอร์ด ───────── */
export function HeadlineAI({ brandId, texts, items, live, canEdit, onPick }: {
  brandId: string | null; texts: PromoTexts; items: PromoItem[]; live: ErpLive; canEdit: boolean; onPick: (h: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [heads, setHeads] = useState<string[]>([]);
  const run = async () => {
    setBusy(true);
    try {
      const r = await aiPromoCaption({ brand_id: brandId, texts, items: items.map((i) => ({ code: i.code, name: i.name, price: live.prices[i.code]?.list_price ?? null })) });
      const hs = (r.headlines ?? []).filter(Boolean).slice(0, 5);
      setHeads(hs);
      if (!hs.length) toast.error(t("AI ยังคิดไม่ออก ลองใหม่อีกครั้ง", "No ideas yet — try again"));
    } catch (e) { toast.error(t("AI คิดไม่สำเร็จ", "AI couldn't help"), { details: (e as Error).message }); }
    finally { setBusy(false); }
  };
  if (!canEdit) return null;
  return (
    <div className="space-y-1">
      <button className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--ui-ai-border)] bg-[var(--ui-ai-bg)] text-[12.5px] font-medium text-[var(--ui-ai-text)] hover:bg-[var(--ui-ai-bg)] disabled:opacity-50" disabled={busy} onClick={run}>
        <Icon name="sparkles" /> {busy ? t("AI กำลังคิด…", "AI is thinking…") : t("AI คิดหัวข้อให้ 5 แบบ", "AI: 5 headline ideas")}
      </button>
      {!brandId && heads.length === 0 && <div className="text-[11px] text-[var(--ui-muted)]">{t("เลือกแบรนด์ที่แถบบน AI จะเขียนตามโทนแบรนด์", "Pick a brand in the top bar so AI matches its tone")}</div>}
      {heads.map((h) => (
        <button key={h} onClick={() => { const before = texts.title ?? ""; onPick(h); toast.undo(t("เปลี่ยนหัวข้อแล้ว", "Headline changed"), () => onPick(before)); }}
          className="block w-full rounded-md border border-[var(--ui-border-soft)] bg-[var(--ui-page-2)] px-2 py-1 text-left text-[12.5px] hover:border-[var(--ui-accent)]">{h}</button>
      ))}
    </div>
  );
}

/* ───────── แคปชัน + แฮชแท็ก (AI ร่างให้) — หน้าต่างส่งออก ตามบอร์ด ───────── */
export function CaptionBox({ brandId, caption, texts, items, canEdit, onCaption }: {
  brandId: string | null; caption: string; texts: PromoTexts; items: { code: string; name: string; price?: number | null }[]; canEdit: boolean; onCaption: (c: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await aiPromoCaption({ brand_id: brandId, texts, items });
      const cap = [r.caption ?? "", (r.hashtags ?? []).join(" ")].filter(Boolean).join("\n\n");
      if (cap) { const before = caption; onCaption(cap); toast.undo(t("AI ร่างแคปชันให้แล้ว", "AI drafted a caption"), () => onCaption(before)); }
    } catch (e) { toast.error(t("AI เขียนไม่สำเร็จ", "AI couldn't write"), { details: (e as Error).message }); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <div className="flex-1 text-[12px] font-semibold text-[var(--ui-text-2)]">{t("แคปชัน + แฮชแท็ก (AI ร่างให้)", "Caption + hashtags (AI draft)")}</div>
        {canEdit && <button className={btnSm} disabled={busy} onClick={run}><Icon name="sparkles" /> {busy ? t("กำลังเขียน…", "Writing…") : caption ? t("ร่างใหม่", "Redraft") : t("ให้ AI ร่าง", "Draft with AI")}</button>}
        {caption && <button className={btnSm} onClick={() => { void navigator.clipboard?.writeText(caption); toast.success(t("คัดลอกแล้ว", "Copied")); }} aria-label={t("คัดลอก", "Copy")}><Icon name="copy" /></button>}
      </div>
      <textarea value={caption} disabled={!canEdit} onChange={(e) => onCaption(e.target.value)} rows={4}
        placeholder={t("แคปชันโพสต์ — ใช้ตอนสร้างโพสต์จากคลิปนี้ · AI เขียนตามโทนแบรนด์ที่เลือกไว้", "Post caption — used when creating a post from this clip · AI follows the selected brand's tone")}
        className="w-full rounded-md border border-[var(--ui-border)] p-2 text-[12.5px]" />
    </div>
  );
}
