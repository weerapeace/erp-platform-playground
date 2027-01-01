"use client";

/** 📐 ตัวหนังสือแต่งของขนาดหนึ่ง ๆ: ตำแหน่งคิดจากกรอบหัวเรื่องของขนาดนั้น ใช้ตัวเลขเดียวกันทั้งตัวอย่างและ Photoshop */
import { useEffect, useState } from "react";
import { r2ImageUrl } from "@/lib/r2-image";
import { hasHead, letteringRect, type JobLettering, type Rect01 } from "@/lib/studio-lettering";
import type { PreviewDoc, TplSize } from "@/lib/studio-psd-templates";
import { reshapeWords } from "@/lib/studio-tpl-words";
import { adjustFor, type Draft, type DraftLettering } from "./detail-parts";
import { headBoxOf, type RenderInput } from "./preview-render";
import { loadDoc } from "./template-preview";

export const wordsFor = (size: TplSize, words: Record<string, string>) => reshapeWords(size.texts, words);
export const rectFor = (doc: PreviewDoc | null, l: DraftLettering | null, size: string): Rect01 | null => { const b = doc && headBoxOf(doc); return l && doc && b ? letteringRect(b, l, doc.w, doc.h, adjustFor(l, size)) : null; };
export const lookOf = (l: DraftLettering, rect: Rect01, size: string): NonNullable<RenderInput["lettering"]> => { const a = adjustFor(l, size); return { src: r2ImageUrl(l.key, 1200) ?? "", rect, front: a.front, edge: a.edge }; };

export function useLook(tplId: string, size: TplSize | undefined, draft: Draft) {
  const [doc, setDoc] = useState<PreviewDoc | null>(null);
  useEffect(() => {
    let on = true; setDoc(null);
    if (size?.preview_key) loadDoc(tplId, size).then((d) => { if (on) setDoc(d); }, () => {});
    return () => { on = false; };
  }, [tplId, size]);
  const canLetter = hasHead(size?.texts ?? []), dl = canLetter ? draft.lettering : null, rect = size ? rectFor(doc, dl, size.key) : null;
  return { doc, canLetter, dl, lettering: dl && rect && size ? lookOf(dl, rect, size.key) : null };
}
/** ค่าที่ส่งไปกับงาน · มีตัวหนังสือแต่งแต่หากรอบไม่ได้ = false */
export async function letteringFor(tplId: string, size: TplSize, draft: Draft): Promise<Pick<JobLettering, "id" | "adjust" | "rect"> | null | false> {
  const l = hasHead(size.texts) ? draft.lettering : null;
  if (!l) return null;
  const rect = rectFor(await loadDoc(tplId, size).catch(() => null), l, size.key);
  return rect ? { id: l.id, adjust: adjustFor(l, size.key), rect } : false;
}
