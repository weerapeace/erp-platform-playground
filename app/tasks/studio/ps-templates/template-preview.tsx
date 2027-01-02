"use client";

/** 🖼 ภาพตัวอย่างเทมเพลต Photoshop — ใส่รูป/คำ/สีแล้วเห็นทันที (ประกอบบนเว็บจากชิ้นส่วนของ PSD จริง ดู preview-render.ts) */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { PreviewDoc, TplSize } from "@/lib/studio-psd-templates";
import type { AppliedTheme } from "@/lib/studio-themes";
import type { Legibility } from "@/lib/studio-legibility";
import { renderPreview, type RenderInput, type TextBoxAt } from "./preview-render";

const docs = new Map<string, Promise<PreviewDoc>>();
export function loadDoc(id: string, size: Pick<TplSize, "key" | "preview_key">, page?: string): Promise<PreviewDoc> {
  const k = size.preview_key as string;
  let p = docs.get(k);
  if (!p) {
    p = apiFetch(`/api/studio/psd-templates/${id}/preview?size=${size.key}${page ? `&page=${page}` : ""}`).then(async (r) => { const j = await r.json(); if (!r.ok || j.v !== 1) throw new Error(j.error || "preview"); return j as PreviewDoc; });
    p.catch(() => docs.delete(k));
    docs.set(k, p);
  }
  return p;
}

export function TemplatePreview({ templateId, size, photos, words, color, theme = null, lettering = null, onLook, small = false, className = "", elements, look, onTexts, bare = false, thumb = false, delay = 220, onState }: {
  elements?: RenderInput["elements"]; look?: RenderInput["look"]; onTexts?: (b: Record<string, TextBoxAt>) => void; /** เฉพาะผืนภาพ เต็มกล่องแม่ (หน้าตัวแก้) */ bare?: boolean; /** ภาพหลักของหน้าตัวแก้ ใช้ทำรูปย่อของดราฟต์ */ thumb?: boolean; /** รอให้หยุดแก้ก่อนวาด (ms) */ delay?: number; onState?: (s: "loading" | "ok" | "error", bad: string[]) => void;
  lettering?: RenderInput["lettering"]; /** ตัวหนังสือแต่งอ่านออกไหม (หลังวาดเสร็จทุกครั้ง) */ onLook?: (x: Legibility | null) => void; /** รูปย่อ ไม่มีข้อความใต้ภาพ */ small?: boolean;
  templateId: string; size: TplSize; photos: Record<string, string>; words: Record<string, string>; color: string | null; theme?: AppliedTheme | null; className?: string;
}) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const run = useRef(0);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [bad, setBad] = useState<string[]>([]);
  const sig = JSON.stringify([templateId, size.key, size.preview_key, photos, words, color, theme, lettering, elements, look, size.pieces]);
  useEffect(() => {
    const me = ++run.current;
    if (!size.preview_key) { setState("error"); return; }
    setState("loading");
    const timer = setTimeout(async () => {
      try {
        const doc = await loadDoc(templateId, size);
        if (me !== run.current || !ref.current) return;
        let seen: Legibility | null = null, boxes: Record<string, TextBoxAt> = {};
        const b = await renderPreview(ref.current, doc, { photos, words, color, defaultColor: size.color, theme, lettering, elements, look, pieces: size.pieces, onTexts: onTexts && ((x) => { boxes = x; }), onLook: onLook && ((x) => { seen = x; }) }, () => me === run.current);
        if (me === run.current) { onLook?.(seen); onTexts?.(boxes); setBad(b); setState("ok"); }
      } catch { if (me === run.current) setState("error"); }
    }, delay);
    return () => { clearTimeout(timer); run.current++; };
    // sig รวมทุกค่าที่มีผลกับภาพแล้ว
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  useEffect(() => { onState?.(state, bad); }, [state, bad, onState]);
  const pic = <>
    {state !== "ok" && size.cover_key && (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={r2ImageUrl(size.cover_key, 800) ?? ""} alt="" draggable={false} className="absolute inset-0 h-full w-full object-contain" />
    )}
    <canvas ref={ref} data-draft-thumb={thumb ? "" : undefined} width={1} height={1} aria-label={t("ภาพตัวอย่าง", "Preview")} className={`absolute inset-0 h-full w-full object-contain ${state === "error" ? "hidden" : ""}`} />
  </>;
  if (bare) return pic;
  return (
    <div className={className}>
      <div className="relative mx-auto overflow-hidden rounded-lg border border-slate-200 bg-slate-100" style={{ aspectRatio: `${size.w}/${size.h}`, maxHeight: "52vh", maxWidth: "100%" }}>
        {pic}
        {state === "loading" && !small && <span className="absolute right-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] text-slate-600">{t("กำลังวาดตัวอย่าง…", "Drawing preview…")}</span>}
      </div>
      {!small && <p className="mt-1 text-center text-[11px] text-slate-400">
        {state === "error" ? t("วาดตัวอย่างไม่ได้ตอนนี้ ภาพนี้คือแบบต้นฉบับ ส่งงานได้ตามปกติ", "Can't draw the preview right now. This is the original design; you can still send the job.")
          : bad.length ? t(`โหลดรูป ${bad.join(", ")} ไม่ได้ เลือกรูปใหม่`, `Photo ${bad.join(", ")} could not be loaded. Pick another one.`)
          : t("ตัวอย่างใกล้เคียง สีจริงดูใน Photoshop", "Close preview. Final colours are in Photoshop.")}
      </p>}
    </div>
  );
}
