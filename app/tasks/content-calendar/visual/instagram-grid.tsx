"use client";
/**
 * 📷 โหมด "Instagram" — ดูหน้าโปรไฟล์ล่วงหน้า: 3 คอลัมน์ 3:4 · ใหม่สุดบนซ้าย · ที่ลงแล้วต่อท้าย (เจ้าของเลือก 2027-01-02)
 *   คลิกรูป = บอกว่าเป็นโพสต์ไหน · ลากรูปทับอีกรูป = สลับวันลงกัน (มือถือกดค้าง) · เซฟทั้งหน้าเป็น JPG
 * ของกลาง: useDragReorder · SaveImageButton · BrandMark · ตรรกะ lib/content-visual · โหลดเมื่อเปิดโหมดนี้
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { BrandMark, type BrandMarkBrand } from "@/components/brand-mark";
import { EmptyState } from "@/components/state-views";
import { useDragReorder } from "@/components/sortable-list";
import { SaveImageButton } from "@/components/report/save-image-button";
import { r2ImageUrl } from "@/lib/r2-image";
import { igGrid, igSheetHtml, isIgPosted, visualOf, type VisualEntry } from "@/lib/content-visual";
import { VisualImage, visualTag } from "./visual-image";

const PAGE = 30;

export function InstagramGrid<T extends VisualEntry>({ entries, brands, brandId, onBrand, canMove, onSwap, onOpen }: {
  entries: T[];
  brands: (BrandMarkBrand & { id: string })[];
  /** null = ทุกแบรนด์ */
  brandId: string | null;
  onBrand: (id: string | null) => void;
  canMove: (e: T) => boolean;
  onSwap: (a: T, b: T) => void;
  onOpen: (e: T, ev: React.MouseEvent) => void;
}) {
  const t = useT();
  const all = useMemo(() => igGrid(entries), [entries]);
  const [limit, setLimit] = useState(PAGE);
  const [selId, setSelId] = useState<string | null>(null);
  useEffect(() => { setLimit(PAGE); setSelId(null); }, [brandId]);
  const list = all.slice(0, limit);
  const drag = useDragReorder((from, to) => { if (list[from] && list[to]) onSwap(list[from], list[to]); });
  const brand = brands.find((b) => b.id === brandId) ?? null;
  const sel = list.find((e) => e.id === selId) ?? null;
  const posted = all.filter(isIgPosted).length;
  const name = brand?.name ?? t("ทุกแบรนด์", "All brands");
  const sub = t(`กำลังจะลง ${all.length - posted} · ลงแล้ว ${posted}`, `${all.length - posted} upcoming · ${posted} posted`);
  const dateOf = (e: T, long = false) => new Date(`${e.dateKey}T00:00:00`).toLocaleDateString(t("th-TH", "en-GB"), long ? { weekday: "short", day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" });
  const sheet = list.length ? igSheetHtml({ name, logo: brand?.logo_url ? r2ImageUrl(brand.logo_url, 160) : null, sub }, list.map((e) => {
    const v = visualOf(e, "instagram");
    return { src: v.key ? r2ImageUrl(v.key, 600) : v.kind === "task" ? v.url ?? null : null, title: e.title, date: dateOf(e) + (isIgPosted(e) ? ` · ${t("ลงแล้ว", "Posted")}` : ""), tag: visualTag(t, v.kind) };
  })) : null;

  return (
    <div className="mx-auto w-full max-w-[640px]">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {brand ? <BrandMark brand={brand} size={52} className="!rounded-full" /> : <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-slate-100 text-xl text-slate-400"><Icon value="i:layout-grid" /></span>}
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold text-slate-800">{name}</div>
          <div className="text-xs text-slate-500">{sub}</div>
        </div>
        <SaveImageButton html={sheet} fileName={`Instagram ${name}`} pageWidthPx={900} label={t("เซฟเป็นรูป", "Save as image")} />
      </div>
      <div className="mb-3 flex items-center gap-1.5 overflow-x-auto p-1" role="group" aria-label={t("เลือกแบรนด์", "Pick a brand")}>
        <button type="button" aria-pressed={!brandId} onClick={() => onBrand(null)} className={`h-8 shrink-0 rounded-lg border px-2.5 text-xs ${!brandId ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500"}`}>{t("ทั้งหมด", "All")}</button>
        {brands.map((b) => (
          <button key={b.id} type="button" aria-pressed={b.id === brandId} aria-label={b.name} onClick={() => onBrand(b.id)} className="shrink-0 rounded-md"><BrandMark brand={b} size={32} ring={b.id === brandId} /></button>
        ))}
      </div>
      {!list.length ? <EmptyState title={t("ยังไม่มีโพสต์ Instagram", "No Instagram posts yet")} hint={t("โพสต์หรือแผนที่เลือกช่องทาง Instagram และลงวันแล้ว จะขึ้นที่นี่", "Posts and plans set to Instagram with a date show up here")} /> : (
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
          {list.map((e, i) => {
            const done = isIgPosted(e);
            const move = canMove(e);
            return (
              <div key={e.id} {...drag.rowProps(i)} {...(move ? drag.holdProps(i) : {})}
                className={`relative aspect-[3/4] overflow-hidden bg-slate-100 ${move ? "cursor-grab" : ""} ${e.id === selId ? "outline outline-2 -outline-offset-2 outline-violet-500" : ""} ${drag.rowCls(i)}`}>
                <button type="button" onClick={() => setSelId(e.id === selId ? null : e.id)} aria-pressed={e.id === selId} aria-label={`${dateOf(e)} ${e.title}`} title={e.title} className="absolute inset-0 h-full w-full">
                  <VisualImage v={visualOf(e, "instagram")} title={e.title} w={400} />
                  <span className="absolute bottom-1 left-1 rounded bg-slate-900/70 px-1 text-[10px] leading-4 text-white">{dateOf(e)}</span>
                  {done && <span className="absolute bottom-1 right-1 rounded bg-emerald-600 px-1 text-[10px] leading-4 text-white">{t("ลงแล้ว", "Posted")}</span>}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {all.length > limit && <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="mt-3 h-9 w-full rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t(`ดูเพิ่ม (เหลือ ${all.length - limit})`, `Show more (${all.length - limit} left)`)}</button>}
      {sel && (
        <div className="sticky bottom-3 z-10 mt-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-slate-800">{sel.title}</div>
            <div className="text-xs text-slate-500">{dateOf(sel, true)}{sel.time ? ` · ${sel.time}` : ""} · {visualOf(sel, "instagram").kind === "real" ? t("มีรูปจริงแล้ว", "Has the real image") : t("ยังไม่มีรูปจริง", "No real image yet")}</div>
          </div>
          <button type="button" onClick={(ev) => onOpen(sel, ev)} className="h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700">{t("เปิดโพสต์", "Open")}</button>
          <button type="button" onClick={() => setSelId(null)} aria-label={t("ปิด", "Close")} className="h-9 w-9 shrink-0 rounded-lg text-slate-400 hover:bg-slate-50"><Icon value="i:x" /></button>
        </div>
      )}
      {list.length > 1 && <p className="mt-2 text-[11px] text-slate-400"><Icon value="i:bulb" className="mr-1" />{t("ลากรูปไปทับอีกรูป = สลับวันลงกัน (มือถือกดค้างก่อนลาก) · เส้นประ = ยังไม่ใช่รูปจริง", "Drag one picture onto another to swap their dates (long-press on phones) · dashed = not the real image yet")}</p>}
    </div>
  );
}
