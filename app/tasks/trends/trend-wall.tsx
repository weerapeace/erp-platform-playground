"use client";

// ============================================================
// ผนังรูปของเทรนด์ (หน้า /tasks/trends/[id] · เจ้าของเลือกแบบ A 2026-12-27)
//   2027-01-02: "หมวด" ของรูป = หมวดย่อยเทรนด์ 2 ชั้น (erp_trend_themes · OptionPicker trend_theme เลือกได้หลายหมวด) แทนหมวดคงที่ 5 ตัวเดิม
//   กริดรูป (รูปแรก = ปก ใหญ่กว่า) · กรองตามหมวด · กดรูป = ดูเต็มจอ + แผงขวา (หมวด · โน้ต · ลิงก์ที่มา · ตั้งปก · ย้าย · ลบ+ย้อนกลับ)
//   เพิ่มรูป: ลากวาง / Ctrl+V / เลือกไฟล์ / เลือกจากคลังรูป (สูงสุด TREND_MAX_REFS)
// ของกลาง: CardGrid + CardViewBar · Choice · ImageLightbox (side) · ImageAttach (hideList) · EmptyState · toast.undo
// ============================================================

import { useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { EmptyState } from "@/components/state-views";
import { ImageAttach } from "@/components/image-attach";
import { ImageLightbox } from "@/components/image-lightbox";
import { CardGrid, CardViewBar, useGalleryColumns } from "@/components/gallery-columns";
import { useToast } from "@/components/toast";
import { OptionPicker, useOptions } from "@/components/option-manager";
import { r2ImageUrl } from "@/lib/r2-image";
import { TREND_MAX_REFS, isHttpUrl, type TrendRefInfo, type TrendRefMeta } from "@/lib/creative-trends-meta";

type WallPatch = { ref_images?: string[]; ref_meta?: TrendRefMeta };

export function TrendWall({ trendId, title, images, meta, disabled = false, onChange }: {
  trendId: string;
  title: string;
  images: string[];
  meta: TrendRefMeta;
  disabled?: boolean;
  onChange: (p: WallPatch) => void;
}) {
  const t = useT();
  const toast = useToast();
  const themes = useOptions("trend_theme").items;
  const gallery = useGalleryColumns("trend-wall", 4, "0.5rem");
  const [cat, setCat] = useState<string>("all");
  // ชุดรูปที่กำลังเปิดดู = จำตอนกดเปิด — เปลี่ยนหมวดระหว่างดูแล้วรูปไม่กระโดดหายจากชุด
  const [view, setView] = useState<{ keys: string[]; index: number } | null>(null);

  // อัปหลายรูปติดกัน: แต่ละรูปต่อท้ายค่าล่าสุดเสมอ (ไม่รอ render)
  const imgRef = useRef(images); imgRef.current = images;
  const metaRef = useRef(meta); metaRef.current = meta;
  const setImages = (next: string[], nextMeta?: TrendRefMeta) => {
    imgRef.current = next;
    if (nextMeta) metaRef.current = nextMeta;
    onChange(nextMeta ? { ref_images: next, ref_meta: nextMeta } : { ref_images: next });
  };

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const k of images) for (const c of meta[k]?.themes ?? []) if (themes.some((x) => x.id === c)) m.set(c, (m.get(c) ?? 0) + 1);
    return m;
  }, [images, meta, themes]);
  // หมวดที่กรองอยู่ไม่มีรูปแล้ว (ลบ/ย้ายหมวดหมด) → กลับไปโชว์ทั้งหมด
  const activeCat = cat !== "all" && counts.has(cat) ? cat : "all";
  const shown = activeCat === "all" ? images : images.filter((k) => meta[k]?.themes?.includes(activeCat));

  const setInfo = (key: string, p: Partial<TrendRefInfo>) => {
    const info = { ...metaRef.current[key], ...p };
    for (const f of ["cat", "note", "link"] as const) if (!info[f]) delete info[f];
    if (!info.themes?.length) delete info.themes;
    const next = { ...metaRef.current };
    if (Object.keys(info).length) next[key] = info; else delete next[key];
    metaRef.current = next;
    onChange({ ref_meta: next });
  };
  const move = (key: string, to: number) => {
    const rest = imgRef.current.filter((k) => k !== key);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, key);
    setImages(rest);
  };
  const remove = (key: string) => {
    const at = imgRef.current.indexOf(key);
    if (at < 0) return;
    const info = metaRef.current[key];
    const nextMeta = { ...metaRef.current };
    delete nextMeta[key];
    setImages(imgRef.current.filter((k) => k !== key), nextMeta);
    setView(null);   // ปิดตัวดูรูป — ปุ่มย้อนกลับในแจ้งผลจะได้ไม่จมอยู่ข้างหลัง
    toast.undo(t("เอารูปออกแล้ว", "Image removed"), () => {
      if (imgRef.current.includes(key)) return;
      const back = [...imgRef.current];
      back.splice(Math.min(at, back.length), 0, key);
      setImages(back, info ? { ...metaRef.current, [key]: info } : undefined);
    });
  };

  const catLabel = (ids?: string[]) => themes.filter((x) => ids?.includes(x.id)).map((x) => t(x.name, x.name_en || x.name)).join(" · ") || null;
  const full = images.length >= TREND_MAX_REFS;
  // รูปปกใหญ่ 2×2 — เฉพาะตอนโชว์ทั้งหมดและมีที่พอ
  const bigCover = activeCat === "all" && gallery.cols >= 3 && !gallery.compact && shown.length >= 3;

  return (
    <div>
      <CardViewBar gallery={gallery} count={t(`${images.length} รูป`, `${images.length} image(s)`)} />
      {counts.size > 0 && (
        <Choice use="one" className="mb-3" value={activeCat} onChange={setCat} collapseAtMobile={3}
          options={[{ key: "all", label: "ทั้งหมด", label_en: "All", count: images.length },
            ...themes.filter((c) => counts.has(c.id)).map((c) => ({ key: c.id, label: c.name, label_en: c.name_en, count: counts.get(c.id) }))]} />
      )}
      <CardGrid gallery={gallery} isEmpty={shown.length === 0}
        empty={<EmptyState icon={<Icon name="image" />} title={t("ยังไม่มีรูป", "No images yet")}
          hint={disabled ? undefined : t("ลากรูปมาวาง กด Ctrl+V หรือเลือกจากคลังรูปด้านล่าง", "Drop images, press Ctrl+V, or pick from the library below")} />}>
        {shown.map((k, i) => {
          const info = meta[k];
          const big = bigCover && i === 0;
          return (
            <button key={k} type="button" onClick={() => setView({ keys: shown, index: i })} title={info?.note || t("กดเพื่อดูรูปใหญ่", "Click to enlarge")}
              aria-label={t(`เปิดรูปที่ ${i + 1}`, `Open image ${i + 1}`)}
              className={`group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${big ? "col-span-2 row-span-2" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(k, big ? 800 : gallery.thumbW(480)) ?? ""} alt={info?.note ?? ""} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" />
              {!gallery.compact && (info?.note || info?.link) && (
                <span className="absolute bottom-1 right-1 flex h-5 items-center gap-1 rounded bg-white/90 px-1 text-[11px] text-slate-600">
                  {info.note && <Icon name="note" size={12} />}{info.link && <Icon name="link" size={12} />}
                </span>
              )}
            </button>
          );
        })}
      </CardGrid>

      {!disabled && (
        <div className="mt-3">
          {full
            ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">{t(`ครบ ${TREND_MAX_REFS} รูปแล้ว — เอารูปเก่าออกก่อนเพิ่มใหม่`, `Reached ${TREND_MAX_REFS} images — remove some to add more`)}</p>
            : <ImageAttach hideList images={images.map((k) => ({ id: k, r2_key: k }))} libraryKey="creative-trend" contextLabel={title || undefined}
                usage={{ module: "creative_trend", recordId: trendId, recordLabel: title, field: "ref_images" }}
                pushToast={(type, m) => toast.show(m, type)} onDelete={async (k) => remove(k)}
                onAttach={async (r) => {
                  if (imgRef.current.includes(r.r2_key)) return;
                  if (imgRef.current.length >= TREND_MAX_REFS) throw new Error(t(`ใส่ได้สูงสุด ${TREND_MAX_REFS} รูป`, `Up to ${TREND_MAX_REFS} images`));
                  setImages([...imgRef.current, r.r2_key]);
                }} />}
        </div>
      )}

      <ImageLightbox swipe="follow" index={view ? view.index : -1} onClose={() => setView(null)}
        onIndex={(i) => setView((v) => (v ? { ...v, index: i } : v))}
        images={(view?.keys ?? []).map((k) => ({ url: r2ImageUrl(k, 1600) ?? "", label: catLabel(meta[k]?.themes) }))}
        side={(i) => {
          const key = view?.keys[i];
          if (!key) return null;
          const at = images.indexOf(key);
          return (
            <RefPanel key={key} info={meta[key] ?? {}} themeLabel={catLabel(meta[key]?.themes)} themeIds={(meta[key]?.themes ?? []).filter((x) => themes.some((y) => y.id === x))} disabled={disabled} isCover={at === 0} isLast={at === images.length - 1}
              onInfo={(p) => setInfo(key, p)} onCover={() => move(key, 0)}
              onMove={(d) => move(key, at + d)} position={at + 1} total={images.length} onRemove={() => remove(key)} />
          );
        }} />
    </div>
  );
}

/** แผงข้างรูปในตัวดูเต็มจอ: หมวด · โน้ต · ลิงก์ที่มา + ปุ่มจัดการรูป */
function RefPanel({ info, themeLabel, themeIds, disabled, isCover, isLast, position, total, onInfo, onCover, onMove, onRemove }: {
  info: TrendRefInfo; themeLabel: string | null; themeIds: string[]; disabled: boolean; isCover: boolean; isLast: boolean; position: number; total: number;
  onInfo: (p: Partial<TrendRefInfo>) => void; onCover: () => void; onMove: (delta: number) => void; onRemove: () => void;
}) {
  const t = useT();
  const input = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-300";
  const btn = "inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40";
  const badLink = !!info.link && !isHttpUrl(info.link);
  return (
    <div className="space-y-3 rounded-xl bg-white p-3 text-slate-700">
      <p className="text-xs text-slate-400">{t(`ลำดับที่ ${position} จาก ${total}`, `Position ${position} of ${total}`)}{isCover ? ` · ${t("รูปปก", "Cover")}` : ""}</p>
      {disabled ? (
        <>
          {themeLabel && <p className="text-sm"><span className="text-slate-400">{t("หมวด", "Category")}: </span>{themeLabel}</p>}
          <p className="whitespace-pre-line text-sm">{info.note || <span className="text-slate-400">{t("ไม่มีโน้ต", "No note")}</span>}</p>
        </>
      ) : (
        <>
          <div><p className="mb-1 text-xs text-slate-500">{t("หมวด (เลือกได้หลายหมวด)", "Categories (pick several)")}</p>
            <OptionPicker kind="trend_theme" multi noManage panelZ={10050} value={themeIds} onChange={(ids) => onInfo({ themes: ids })} placeholder={t("เลือกหมวด", "Choose categories")} /></div>
          <label className="block text-xs text-slate-500">{t("โน้ตของรูปนี้", "Note for this image")}
            <textarea value={info.note ?? ""} rows={4} maxLength={500} onChange={(e) => onInfo({ note: e.target.value })}
              placeholder={t("ชอบอะไรในรูปนี้ / เอาไปใช้ตรงไหน", "What we like / where to use it")} className={`${input} resize-y`} />
          </label>
          <label className="block text-xs text-slate-500">{t("ลิงก์ที่มา", "Source link")}
            <input value={info.link ?? ""} maxLength={1000} onChange={(e) => onInfo({ link: e.target.value.trim() })} placeholder="https://..." className={input} />
          </label>
          {badLink && <p className="text-xs text-rose-600">{t("ลิงก์ต้องขึ้นต้นด้วย https://", "The link must start with https://")}</p>}
        </>
      )}
      {isHttpUrl(info.link) && (
        <a href={info.link} target="_blank" rel="noopener noreferrer" className={`${btn} w-full`}><Icon name="external-link" />{t("เปิดต้นทาง", "Open source")}</a>
      )}
      {!disabled && (
        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
          <button type="button" className={btn} disabled={isCover} onClick={() => onMove(-1)}>← {t("ขึ้นก่อน", "Earlier")}</button>
          <button type="button" className={btn} disabled={isLast} onClick={() => onMove(1)}>{t("ไปหลัง", "Later")} →</button>
          <button type="button" className={btn} disabled={isCover} onClick={onCover}><Icon name="star" />{t("ตั้งเป็นปก", "Set as cover")}</button>
          <button type="button" className={`${btn} text-rose-600`} onClick={onRemove}><Icon name="trash" />{t("เอารูปออก", "Remove")}</button>
        </div>
      )}
    </div>
  );
}
