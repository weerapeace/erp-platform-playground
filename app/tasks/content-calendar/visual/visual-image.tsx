"use client";
/**
 * 🖼 รูปของโพสต์ในโหมดดูรูป — รูปจริง = เต็มสี · รูปอ้างอิง/ปกงาน = ขอบเส้นประ + ป้าย (ไม่ให้เข้าใจผิดว่าเป็นของจริง)
 * กติกาเลือกรูป = lib/content-visual visualOf · อ้างอิงที่มีแต่ลิงก์ = ดึงรูปตัวอย่างของลิงก์ (ref-preview-cache)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import type { Visual, VisualKind } from "@/lib/content-visual";

export function visualTag(t: (th: string, en: string) => string, kind: VisualKind): string | null {
  return kind === "ref" || kind === "link" ? t("อ้างอิง", "Reference") : kind === "task" ? t("ปกงาน", "Task cover") : null;
}

/** เต็มกล่องที่ครอบ (กล่องต้อง relative + overflow-hidden) */
export function VisualImage({ v, title, w = 300 }: { v: Visual; title: string; w?: number }) {
  const t = useT();
  const [linkImg, setLinkImg] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const link = v.kind === "link" ? v.url : undefined;
  useEffect(() => {
    if (!link) return;
    let alive = true;
    void import("../../content/ref-preview-cache").then((m) => m.previewOf(link)).then((p) => { if (alive) setLinkImg(p.image); }).catch(() => {});
    return () => { alive = false; };
  }, [link]);
  const src = v.kind === "link" ? linkImg : v.key ? r2ImageUrl(v.key, w) : v.url ?? null;
  const tag = visualTag(t, v.kind);
  return (
    <>
      {src && src !== broken
        ? <img src={src} alt={title} draggable={false} loading="lazy" referrerPolicy={link ? "no-referrer" : undefined} onError={() => setBroken(src)} className={`absolute inset-0 h-full w-full object-cover ${tag ? "opacity-80" : ""}`} />
        : <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-100 p-1.5 text-center text-[10px] leading-tight text-slate-500"><Icon value="i:photo" className="text-slate-300" /><span className="line-clamp-3">{title}</span></span>}
      {tag && <>
        <span className="pointer-events-none absolute inset-0 rounded-[inherit] border-2 border-dashed border-amber-400" />
        <span className="pointer-events-none absolute left-1 top-1 max-w-[90%] truncate rounded bg-amber-100 px-1 text-[9px] leading-4 text-amber-800">{tag}</span>
      </>}
    </>
  );
}
