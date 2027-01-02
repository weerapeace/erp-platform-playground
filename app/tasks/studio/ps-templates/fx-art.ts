"use client";

/** ✨ อบค่าแต่งลงรูป: ตัวอย่างบนหน้าแก้ (รูปเล็ก จำไว้ในเครื่อง) และรูปเต็มตอนส่งเข้า Photoshop — ใช้ฟิลเตอร์ชุดเดียวกัน ผลจึงเหมือนกัน */
import { useEffect, useMemo, useRef, useState } from "react";
import { bakeSvgFilter, canvasToBlob } from "@/components/image-editor/bake";
import type { JobPhoto } from "@/lib/studio-psd-templates";
import { elementName, elementUrl, type JobElement } from "@/lib/studio-tpl-elements";
import { cleanFxLook, fxFilter, fxFlipY, fxPad, growBox, type PhotoLook } from "@/lib/studio-tpl-fx";
import { uploadPicture } from "./cut-photo";

const VIEW = 800, FULL = 2400;
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("image")); i.src = src; });
let uid = 0;
async function bake(key: string, look: PhotoLook, side: number, pad: number): Promise<HTMLCanvasElement> {
  const img = await load(elementUrl(key, side > VIEW ? 2400 : 1200)), k = Math.min(1, side / Math.max(1, img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k)), m = Math.round((w * pad) / 100), c = document.createElement("canvas");
  c.width = w + m * 2; c.height = h + m * 2;
  const g = c.getContext("2d"); if (!g) throw new Error("canvas");
  if (fxFlipY(look)) { g.translate(0, c.height); g.scale(1, -1); }
  g.drawImage(img, m, m, w, h);
  const f = fxFilter(look, `tplfx${++uid}`, w);
  return f ? bakeSvgFilter(c, f.defs, f.filter) : c;
}

/** id → รูปที่แต่งแล้ว · pad = ขอบที่เผื่อ (% ของความกว้างรูป) */
export type FxArt = Record<string, { url: string; pad: number }>;
export type FxItem = { id: string; key: string; look?: PhotoLook; /** เผื่อขอบให้เงา/เส้นขอบ (รูปเต็มช่องไม่ต้อง ขอบอยู่นอกช่องอยู่แล้ว) */ pad: boolean };
const seen = new Map<string, Promise<string>>();
function view(sig: string, key: string, look: PhotoLook, pad: number): Promise<string> {
  let p = seen.get(sig);
  if (p) { seen.delete(sig); seen.set(sig, p); return p; }
  p = bake(key, look, VIEW, pad).then((c) => canvasToBlob(c, "image/webp", 0.9)).then((b) => URL.createObjectURL(b));
  p.catch(() => seen.delete(sig));
  seen.set(sig, p);
  // ลากแถบ = ได้รูปใหม่ทุกจังหวะ → เก็บแค่ชุดล่าสุด
  while (seen.size > 90) { const [k, old] = seen.entries().next().value as [string, Promise<string>]; seen.delete(k); void old.then((u) => URL.revokeObjectURL(u), () => {}); }
  return p;
}
/** รูปที่แต่งแล้วของทุกชิ้น · ระหว่างวาดใหม่ใช้รูปก่อนหน้าไปก่อน (ไม่กะพริบ) */
export function useFxArt(items: FxItem[]): FxArt {
  const want = items.flatMap((x) => { const look = cleanFxLook(x.look); return look ? [{ id: x.id, key: x.key, look, pad: x.pad ? fxPad(look) : 0 }] : []; }), sig = JSON.stringify(want);
  const [art, setArt] = useState<Record<string, { key: string; url: string; pad: number }>>({}), run = useRef(0), list = useRef(want); list.current = want;
  useEffect(() => {
    const me = ++run.current; if (!list.current.length) return;
    const timer = setTimeout(async () => {
      for (const x of list.current) {
        const url = await view(JSON.stringify([x.key, x.look, x.pad]), x.key, x.look, x.pad).catch(() => null);
        if (me !== run.current) return;
        if (url) setArt((a) => (a[x.id]?.url === url ? a : { ...a, [x.id]: { key: x.key, url, pad: x.pad } }));
      }
    }, 100);
    return () => { clearTimeout(timer); run.current++; };
  }, [sig]);
  return useMemo(() => Object.fromEntries(list.current.flatMap((x) => (art[x.id]?.key === x.key ? [[x.id, { url: art[x.id].url, pad: art[x.id].pad }]] : []))),
    // sig รวมทุกชิ้นที่มีค่าแต่งแล้ว
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [art, sig]);
}

// ─── ตอนส่ง: อบเต็มขนาด → เก็บเข้าคลัง (ส่งซ้ำไม่อัปใหม่) ───
const sent = new Map<string, Promise<string>>();
function full(key: string, look: PhotoLook, pad: number, label: string, fail: string): Promise<string> {
  const sig = JSON.stringify([key, look, pad]); let p = sent.get(sig);
  if (!p) { p = bake(key, look, FULL, pad).then((c) => canvasToBlob(c, "image/webp", 0.95)).then((b) => uploadPicture(b, `${label || "picture"} (styled)`, fail)).then((x) => x.key); p.catch(() => sent.delete(sig)); sent.set(sig, p); }
  return p;
}
export const bakeElements = (list: readonly JobElement[], fail: string): Promise<JobElement[]> => Promise.all(list.map(async (e) => {
  const { look: raw, ...rest } = e, look = cleanFxLook(raw); if (!look) return rest;
  const pad = fxPad(look), key = await full(e.key, look, pad, elementName(e, true), fail);
  return { ...growBox(rest, pad), key, look, fx: { src: e.key, pad } };
}));
export async function bakePhotos(photos: Record<string, JobPhoto>, padded: (id: string) => boolean, fail: string): Promise<Record<string, JobPhoto>> {
  return Object.fromEntries(await Promise.all(Object.entries(photos).map(async ([id, p]) => {
    const { look: raw, ...rest } = p, look = cleanFxLook(raw); if (!look) return [id, rest] as const;
    const pad = padded(id) ? fxPad(look) : 0;
    return [id, { ...rest, key: await full(p.key, look, pad, p.label, fail), look, fx: { src: p.key, pad } }] as const;
  })));
}
