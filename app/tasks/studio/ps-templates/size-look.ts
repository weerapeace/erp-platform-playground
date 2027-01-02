"use client";

/** 📐 ตัวหนังสือแต่งของขนาดหนึ่ง ๆ: ตำแหน่งคิดจากกรอบหัวเรื่องของขนาดนั้น ใช้ตัวเลขเดียวกันทั้งตัวอย่างและ Photoshop */
import { useEffect, useState } from "react";
import { hasHead, letteringRect, type JobLettering, type Rect01 } from "@/lib/studio-lettering";
import type { PreviewDoc, TplSize } from "@/lib/studio-psd-templates";
import { elementUrl, inSize, type DraftElement } from "@/lib/studio-tpl-elements";
import { growBox } from "@/lib/studio-tpl-fx";
import type { FxArt } from "./fx-art";
import { reshapeWords } from "@/lib/studio-tpl-words";
import { jobLook, textsIn, type DraftLook, type JobLook } from "@/lib/studio-tpl-look";
import { piecesOf } from "@/lib/studio-tpl-pieces";
import type { AppliedTheme } from "@/lib/studio-themes";
import { adjustFor, type Draft, type DraftLettering } from "./detail-parts";
import { headBoxOf, type RenderInput, type RenderLook } from "./preview-render";
import { loadDoc } from "./template-preview";

export const wordsFor = (size: TplSize, words: Record<string, string>) => reshapeWords(size.texts, words);
export const rectFor = (doc: PreviewDoc | null, l: DraftLettering | null, size: string): Rect01 | null => { const b = doc && headBoxOf(doc); return l && doc && b ? letteringRect(b, l, doc.w, doc.h, adjustFor(l, size)) : null; };
export const lookOf = (l: DraftLettering, rect: Rect01, size: string): NonNullable<RenderInput["lettering"]> => { const a = adjustFor(l, size); return { src: elementUrl(l.key, 1200), rect, front: a.front, edge: a.edge }; };

/** ชิ้นส่วนของขนาดนี้ พร้อมที่อยู่รูป ให้ตัววาดตัวอย่าง */
export const elementArt = (list: readonly DraftElement[], size: string, art: FxArt = {}): NonNullable<RenderInput["elements"]> => inSize(list, size).map((x) => { const a = art[`e:${x.id}`]; return { e: a ? growBox(x, a.pad) : x, url: a?.url }; }).map(({ e, url }) => ({ src: url ?? elementUrl(e.key, 1200), x: e.x, y: e.y, w: e.w, rot: e.rot, ratio: e.ratio, opacity: e.opacity, flip: e.flip, back: e.back })).filter((e) => e.src);

/** หน้าตาคำของขนาดนี้ ให้ตัววาดตัวอย่าง */
export const renderLook = (l: DraftLook, size: string): RenderLook => ({ texts: textsIn(l, size), colors: l.colors, tone: l.tone, lut: l.lut, photoOnly: l.photoOnly, pieces: piecesOf(l.pieces, size), swatches: l.swatches });
/** คำทั้งหมดของแบบ พร้อมสีเดิม (ชื่อซ้ำ = ชั้นบนสุด) */
export const docTexts = (doc: PreviewDoc) => [...new Map(doc.layers.flatMap((l) => { const x = l.t === "art" ? l.text : l.mask?.text; return x ? [[x.id, { ...x, con: l.t === "art" && !!l.con }] as const] : []; })).values()];
/** ค่าหน้าตาที่ส่งไปกับงาน · โหลดข้อมูลแบบไม่ได้ = false */
export async function lookFor(tplId: string, size: TplSize, draft: Draft, theme: AppliedTheme | null): Promise<JobLook | null | false> {
  const doc = size.preview_key ? await loadDoc(tplId, size).catch(() => null) : null, l = draft.look, set = !!theme || !!l.tone || !!l.lut || Object.keys(piecesOf(l.pieces, size.key)).length > 0 || (!!l.swatches && !!size.swatches) || [l.all, l.colors, l.by[size.key] ?? {}].some((x) => Object.keys(x).length > 0);
  return !set ? null : doc ? jobLook(l, size.key, docTexts(doc), { theme, color: draft.color, defaultColor: size.color }) : false;
}

export function useLook(tplId: string, size: TplSize | undefined, draft: Draft) {
  const [doc, setDoc] = useState<PreviewDoc | null>(null);
  useEffect(() => {
    let on = true; setDoc(null);
    if (size?.preview_key) loadDoc(tplId, size).then((d) => { if (on) setDoc(d); }, () => {});
    return () => { on = false; };
  }, [tplId, size]);
  const canLetter = hasHead(size?.texts ?? []), dl = canLetter ? draft.lettering : null, rect = size ? rectFor(doc, dl, size.key) : null;
  return { doc, canLetter, dl, lettering: dl && rect && size && elementUrl(dl.key, 1200) ? lookOf(dl, rect, size.key) : null };
}
/** ค่าที่ส่งไปกับงาน · มีตัวหนังสือแต่งแต่หากรอบไม่ได้ = false */
export async function letteringFor(tplId: string, size: TplSize, draft: Draft): Promise<Pick<JobLettering, "id" | "adjust" | "rect"> | null | false> {
  const l = hasHead(size.texts) ? draft.lettering : null;
  if (!l) return null;
  const rect = rectFor(await loadDoc(tplId, size).catch(() => null), l, size.key);
  return rect ? { id: l.id, adjust: adjustFor(l, size.key), rect } : false;
}
