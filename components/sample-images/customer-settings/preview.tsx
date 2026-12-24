"use client";
/** ตัวอย่างสดด้านขวา — "ลูกค้าเห็นแบบนี้" ใช้ค่าที่กำลังแก้ (ยังไม่ต้องบันทึก) · กฎหมวดตัวเดียวกับหน้าลูกค้าจริง (visibleTabs) */
import { useMemo, useState } from "react";
import { Elephant } from "@/components/customer-gallery/decor";
import { GG_WORDMARK } from "@/components/customer-gallery/good-goods-logo";
import { useLang, useT } from "@/components/i18n";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { ELEPHANT_DEFAULT } from "@/lib/sample-gallery";
import { catsOf, customerTabs, inTab, visibleTabs, type GallerySettings } from "@/lib/sample-gallery-settings";
import { sampleImgUrl } from "../parts";
import { cardName, catName, type NumberedCard } from "./shared";

const SHOW = 12;
export function SettingsPreview({ settings: s, cards, brandName, goodGoods }: { settings: GallerySettings; cards: readonly NumberedCard[]; brandName: string; goodGoods: boolean }) {
  const t = useT(), { lang } = useLang();
  const [tab, setTab] = useState("all");
  const list = useMemo(() => cards.map((c) => ({ ...c, liked: false, cats: catsOf(c, s.categories) })), [cards, s.categories]);
  const tabs = visibleTabs(customerTabs(s.categories), list), now = tabs.some((x) => x.key === tab) ? tab : "all";
  const shown = list.filter((c) => inTab(now, c)), title = t(s.title ?? "", s.title_en || s.title || ""), message = t(s.message ?? "", s.message_en || s.message || "");
  const month = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "short", year: "numeric" });
  return (
    <section aria-label={t("ลูกค้าเห็นแบบนี้", "What the customer sees")} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-3 py-2 text-[12px] font-medium text-slate-600">{t("ลูกค้าเห็นแบบนี้", "What the customer sees")}</div>
      <div className="p-3 text-[#12395b]">
        <div className="flex flex-col items-center text-center">
          {goodGoods ? <><Elephant className="h-auto w-14" /><svg viewBox="0 0 948 216" role="img" aria-label="good goods" className="mt-1.5 w-20"><path fill="currentColor" fillRule="evenodd" d={GG_WORDMARK} /></svg></> : <span className="text-base font-semibold">{brandName}</span>}
          {title && <p className="mt-2 text-[14px] font-semibold">{title}</p>}
          {message && <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed">{message}</p>}
        </div>
        {goodGoods && <div className="mt-2 flex min-h-6 items-end justify-center gap-2 border-b border-[#b98a1e]/50">{(s.elephants ?? ELEPHANT_DEFAULT).map((c, i) => <span key={i} style={{ color: c }}><Elephant className="h-auto w-7" /></span>)}</div>}
        <div className="my-3"><ScrollTabRow activeKey={now}>
          {tabs.map((x) => <button key={x.key} data-tab-key={x.key} type="button" aria-pressed={now === x.key} onClick={() => setTab(x.key)}
            className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-[12px] ${now === x.key ? "border-[#12395b] bg-[#12395b] text-white" : "border-slate-200 bg-white"}`}>{/^\d{4}-\d\d$/.test(x.key) ? month(x.key) : catName(x, t)} <span className="opacity-70">{x.n}</span></button>)}
        </ScrollTabRow></div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${s.cols},minmax(0,1fr))` }}>
          {shown.slice(0, SHOW).map((c) => <div key={c.ref} className="min-w-0"><img src={sampleImgUrl(c.photo.key, 320)} alt="" loading="lazy" className="aspect-square w-full rounded object-cover" /><div className="truncate pt-0.5 text-[10.5px]">{cardName(c, t)}</div></div>)}
        </div>
        {shown.length > SHOW && <p className="pt-2 text-center text-[11px] text-slate-500">{t(`และอีก ${shown.length - SHOW} ชุด`, `and ${shown.length - SHOW} more sets`)}</p>}
        {!cards.length && <p className="py-6 text-center text-[12px] text-slate-500">{t("แบรนด์นี้ยังไม่มีอัลบั้มที่มีรูป", "This brand has no albums with photos yet")}</p>}
      </div>
    </section>
  );
}
