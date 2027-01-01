"use client";

/** 📱 ดูอัลบั้มแบบโพสต์จริง: ทีละแผ่น ปัดซ้ายขวา (ตัดจากแถบยาวที่วาดไว้แล้ว) */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";

export function AlbumPost({ source, count, onClose }: { source: HTMLCanvasElement | null; count: number; onClose: () => void }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const [shots, setShots] = useState<string[] | null>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    try {
      if (!source || source.width < 10) throw new Error("empty");
      const w = Math.round(source.width / count);
      setShots(Array.from({ length: count }, (_, k) => {
        const c = document.createElement("canvas"); c.width = w; c.height = source.height;
        c.getContext("2d")?.drawImage(source, k * w, 0, w, source.height, 0, 0, w, source.height);
        return c.toDataURL("image/jpeg", 0.9);
      }));
    } catch { setShots([]); }
  }, [source, count]);
  const go = (k: number) => { const el = row.current; if (el) el.scrollTo({ left: Math.max(0, Math.min(count - 1, k)) * el.clientWidth, behavior: "smooth" }); };
  const arrow = "absolute top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow";
  return (
    <ERPModal open onClose={onClose} size="sm" title={t("ดูแบบโพสต์จริง", "See it as a post")} defaultExpanded={false} storageKey="studio-album-post">
      {shots && !shots.length ? <p className="p-4 text-center text-sm text-slate-500">{t("ตัวอย่างยังวาดไม่เสร็จ ปิดแล้วลองใหม่อีกครั้ง", "The preview isn't ready yet. Close this and try again")}</p> : (
        <div className="mx-auto w-full max-w-[380px]" onKeyDown={(e) => { if (e.key === "ArrowLeft") go(i - 1); if (e.key === "ArrowRight") go(i + 1); }}>
          <div className="relative">
            <div ref={row} data-no-swipe tabIndex={0} aria-label={t("ปัดดูทีละแผ่น", "Swipe through the pages")} className="flex snap-x snap-mandatory overflow-x-auto bg-slate-100 [scrollbar-width:none]" onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(shots ?? []).map((s, k) => <img key={k} src={s} alt={t(`แผ่น ${k + 1}`, `Page ${k + 1}`)} className="w-full shrink-0 snap-start" />)}
            </div>
            <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[12px] text-white">{i + 1}/{count}</span>
            {i > 0 && <button type="button" aria-label={t("แผ่นก่อนหน้า", "Previous page")} className={`${arrow} left-2`} onClick={() => go(i - 1)}><Icon name="chevron-left" /></button>}
            {i < count - 1 && <button type="button" aria-label={t("แผ่นถัดไป", "Next page")} className={`${arrow} right-2`} onClick={() => go(i + 1)}><Icon name="chevron-right" /></button>}
          </div>
          <div className="flex justify-center gap-1.5 py-3">{Array.from({ length: count }, (_, k) => <button key={k} type="button" aria-label={t(`ไปแผ่น ${k + 1}`, `Go to page ${k + 1}`)} onClick={() => go(k)} className={`h-2 w-2 rounded-full ${k === i ? "bg-sky-500" : "bg-slate-300"}`} />)}</div>
        </div>
      )}
    </ERPModal>
  );
}
