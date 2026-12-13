"use client";
/**
 * แถบ "ช่วงเทศกาล" ในการ์ดตัวละครของฉัน (หน้าโปรไฟล์) — ข้อเสนอ 1 (เจ้าของเลือก 2026-12-13)
 *   บอกว่าตอนนี้ใส่ชุดเทศกาลอยู่ · ชุดปกติยังอยู่ กลับมาเองวันไหน · [สุ่มใหม่] [เลือกเองในแท็ก]
 *   ทุกการกดย้อนกลับได้ (ปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ) · ใช้ตัวละครเป็นรูปโปรไฟล์ = ทำรูปเทศกาลใหม่ให้ด้วย
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { formatDate } from "@/lib/date";
import type { AvatarConfig, AvatarExtraPart } from "@/lib/avatar-parts";
import { applySeason, seasonPartsFor, type SeasonCat, type SeasonPick } from "@/lib/avatar-seasons";
import { AvatarPartThumb, AvatarView, avatarStageStyle } from "./index";
import { useCatLabel } from "./parts-common";
import { callSeasons, clearAvatarSeasonCache, useAvatarSeason } from "./use-season";

export function SeasonOutfitBanner({ base, extra, usesPhoto, onPhoto }: {
  /** ตัวละครชุดปกติ (ยังไม่ใส่ชุดเทศกาล) */ base: AvatarConfig; extra: AvatarExtraPart[];
  /** ใช้ตัวละครเป็นรูปโปรไฟล์อยู่ → ทำรูปเทศกาลใหม่หลังสุ่ม/เลือก */ usesPhoto?: boolean;
  onPhoto?: (url: string | null) => void;
}) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const s = useAvatarSeason();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const a = s.active;
  if (!a) return null;
  const name = t(a.season.name_th, a.season.name_en || a.season.name_th);
  // วันสุดท้ายที่ใส่ (เวลาไทย) — จบเที่ยงคืน = วันก่อนหน้า
  const backOn = formatDate(new Date(a.window.end - 1 + 7 * 3600_000).toISOString().slice(0, 10));
  const me = s.me.person_key;
  const pick = s.me.pick;
  const look = applySeason(base, a, { personKey: me, extra, pick });
  const cats = a.season.cats.filter((c) => seasonPartsFor(extra, a.season.tag_id, c, base.g).length > 0);

  const photo = async () => {
    if (!usesPhoto) return;
    const m = await import("./season-photo");
    const url = await m.syncSeasonPhoto().catch(() => undefined);
    if (url !== undefined) onPhoto?.(url);
  };
  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      const r = await callSeasons<{ before: SeasonPick }>(body);
      clearAvatarSeasonCache();
      toast.undo(done, async () => { await callSeasons({ action: "my_set", pick: r.before }); clearAvatarSeasonCache(); void photo(); });
      void photo();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50";
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
        <Icon name="confetti" className="text-rose-500" />
        <div className="min-w-0 flex-1 text-xs text-rose-800">
          <div className="font-semibold">{t(`ช่วง${name} ตัวละครคุณใส่ชุดเทศกาลอยู่`, `It's ${name}: your character is wearing a festive outfit`)}</div>
          <div className="text-rose-700/80">{t(`ใส่ถึง ${backOn} · ชุดปกติของคุณยังอยู่ กลับมาเองหลังหมดเทศกาล`, `Until ${backOn}. Your usual outfit is kept and comes back after the season.`)}</div>
        </div>
        <button type="button" className={btn} disabled={busy} onClick={() => run({ action: "my_reroll" }, t("สุ่มชุดใหม่แล้ว", "New outfit picked"))}><Icon name="arrows-shuffle" /> {t("สุ่มใหม่", "Shuffle")}</button>
        {cats.length > 0 && <button type="button" className={btn} disabled={busy} onClick={() => setPicking(true)}><Icon name="tag" /> {t("เลือกเองในแท็ก", "Pick from the set")}</button>}
      </div>
      {picking && (
        <ERPModal open onClose={() => setPicking(false)} title={t(`เลือกชุด${name}เอง`, `Pick your ${name} outfit`)} size="lg"
          footer={<div className="flex justify-end"><button type="button" onClick={() => setPicking(false)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("เสร็จ", "Done")}</button></div>}>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_170px]">
            <div className="min-w-0 space-y-3">
              {cats.map((c: SeasonCat) => {
                const list = seasonPartsFor(extra, a.season.tag_id, c, base.g);
                const chosen = pick?.picks?.[c] ?? null;
                return (
                  <div key={c}>
                    <div className="mb-1 text-xs font-medium text-slate-600">{catLabel(c)}</div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy} aria-pressed={!chosen} onClick={() => chosen && run({ action: "my_pick", cat: c, part_key: null }, t("กลับเป็นสุ่มแล้ว", "Back to random"))}
                        className={`flex h-[88px] w-[72px] flex-col items-center justify-center gap-1 rounded-xl border text-[11px] ${!chosen ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                        <Icon name="arrows-shuffle" /> {t("สุ่มให้", "Random")}
                      </button>
                      {list.map((p) => {
                        const on = chosen === p.id;
                        const cfg = { ...look, [c]: p.id } as AvatarConfig;
                        return (
                          <button key={p.id} type="button" disabled={busy} aria-pressed={on} title={t(p.th, p.en || p.th)}
                            onClick={() => !on && run({ action: "my_pick", cat: c, part_key: p.id }, t("เลือกแล้ว", "Picked"))}
                            className={`flex w-[72px] flex-col items-center rounded-xl border p-1 ${on ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                            <AvatarPartThumb config={cfg} cat={c} extra={extra} size={60} />
                            <span className="line-clamp-1 w-full text-center text-[10px] text-slate-600">{t(p.th, p.en || p.th)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="space-y-1 md:sticky md:top-0 md:self-start">
              <div className="flex justify-center rounded-xl p-1.5" style={avatarStageStyle(look.bg)}><AvatarView config={look} extra={extra} className="h-[220px] w-auto" /></div>
              <div className="text-center text-[11px] text-slate-500">{t("ใช้ถึงหมดเทศกาล แล้วกลับชุดปกติเอง", "Worn until the season ends, then your usual outfit comes back")}</div>
            </div>
          </div>
        </ERPModal>
      )}
    </>
  );
}
