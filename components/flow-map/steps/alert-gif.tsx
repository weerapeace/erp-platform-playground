"use client";
/**
 * GIF ขยับต่อกฎ (รอบ 6) — เลือกจากคลังรูปกลาง (AssetPicker) หรือวางลิงก์ https · เลือกช่องทาง · ลบได้
 *   ค่า = EvGifSpec (lib/doc-events) · ส่ง = gifFor (lib/doc-events-server) → ในระบบ · Discord · อีเมล · ทีวี
 *   LINE ทำภาพขยับไม่ได้ จึงไม่มีให้เลือก · ใช้ในป๊อปตั้งค่าแจ้งเตือน (alert-popup) เท่านั้น
 */
import { useState } from "react";
import { Choice, type ChoiceOption } from "@/components/choice";
import { AssetPicker } from "@/components/asset-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { EV_CHANNELS, GIF_CHANNELS, isGifUrl, type EvChannel, type EvGifSpec } from "@/lib/doc-events";

export const gifPreviewUrl = (src: string) => (isGifUrl(src) ? src : `/api/r2-image?key=${encodeURIComponent(src)}`);

export function AlertGifSettings({ value, onChange, channels }: { value: EvGifSpec | null; onChange: (v: EvGifSpec | null) => void; channels: EvChannel[] }) {
  const t = useT();
  const toast = useToast();
  const [pick, setPick] = useState(false);
  const [url, setUrl] = useState("");
  const chs = GIF_CHANNELS.filter((c) => channels.includes(c));
  const chOpts: ChoiceOption<EvChannel>[] = chs.map((c) => ({ key: c, label: EV_CHANNELS[c].th, label_en: EV_CHANNELS[c].en, icon: EV_CHANNELS[c].icon }));
  const setSrc = (src: string, name?: string) => onChange({ src, chs: value?.chs ?? chs, ...(name ? { name } : {}) });
  const remove = () => {
    const old = value;
    onChange(null);
    toast.undo(t("เอา GIF ออกแล้ว", "GIF removed"), () => onChange(old));
  };
  return (
    <div className="space-y-2">
      <div className="text-[12.5px] font-medium text-slate-700">{t("GIF ขยับ", "Animated GIF")}</div>
      {value ? (
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gifPreviewUrl(value.src)} alt="" className="h-20 max-w-[140px] rounded-lg border border-slate-200 object-contain bg-slate-50" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="truncate text-[11.5px] text-slate-500">{value.name || value.src}</div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPick(true)} className="text-[11.5px] text-blue-600 hover:underline">{t("เปลี่ยน", "Change")}</button>
              <button type="button" onClick={remove} className="text-[11.5px] text-red-600 hover:underline">{t("เอาออก", "Remove")}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setPick(true)} className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-[12.5px] inline-flex items-center gap-1.5 hover:bg-slate-50"><Icon value="i:photo" size={14} />{t("เลือกจากคลังรูป", "Pick from library")}</button>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("หรือวางลิงก์ GIF (https://…)", "or paste a GIF link (https://…)")} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[12.5px]" />
          <button type="button" disabled={!isGifUrl(url.trim())} onClick={() => { setSrc(url.trim()); setUrl(""); }} className="h-8 px-3 rounded-lg bg-slate-800 text-white text-[12.5px] disabled:opacity-40">{t("ใช้ลิงก์นี้", "Use link")}</button>
        </div>
      )}
      {value && chOpts.length > 0 && <Choice use="few" label={t("ขึ้นที่ช่องทาง", "Show on")} options={chOpts} values={value.chs.filter((c) => chs.includes(c))} onChange={(c) => onChange({ ...value, chs: c })} />}
      <div className="text-[11px] text-slate-400">{t("LINE ทำภาพขยับไม่ได้ จึงไม่ส่ง GIF ไป LINE · ไฟล์ใหญ่ ๆ อาจโหลดช้า (ควรไม่เกิน 3 MB)", "LINE can't animate, so no GIF there · large files load slowly (keep under 3 MB)")}</div>
      <AssetPicker open={pick} onClose={() => setPick(false)} typeFilter="image" title={t("เลือก GIF", "Pick a GIF")} defaultSearch="gif"
        onSelect={(as) => {
          const a = as[0];
          setPick(false);
          if (!a) return;
          if (!/\.gif$/i.test(a.r2_key) && !/\.gif$/i.test(a.file_name)) toast.error(t("ไฟล์นี้ไม่ใช่ GIF — ใช้ได้แต่จะไม่ขยับ", "Not a GIF — it will not animate"));
          setSrc(a.r2_key, a.file_name);
        }} />
    </div>
  );
}
