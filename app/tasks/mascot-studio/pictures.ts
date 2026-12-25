"use client";

/**
 * 🎀 ภาพของตัวละคร (ฝั่งเบราว์เซอร์): เปิดไฟล์ PSD/PNG · เก็บภาพที่ยังไม่อัปเป็นรหัส "local:…" · อัปตอนบันทึก · สร้างชิ้นส่วนให้ตัวขยับ
 *   ภาพแต่ละรหัสไม่เปลี่ยนเนื้อ → ย้อนกลับ/ทำซ้ำได้โดยเก็บแค่รหัส
 */
import { tr } from "@/lib/lang";
import { buildParts, blank, type BuiltParts } from "@/lib/mascot/cut";
import type { MascotData, MascotPad, MascotRig } from "@/lib/mascot/engine";
import { BUILTIN_RIGS, MASCOT_PAD } from "@/lib/mascot/engine";
import { MASCOT_MAX_H, MASCOT_MAX_W, type BuiltinId, type Img, type MascotDoc, type MascotSrc } from "@/lib/mascot/rig";
import type { MascotPack } from "@/lib/mascot/pack";
import { r2ImageUrl, r2ReadableUrl } from "@/lib/r2-image";
import type { OpenedPsd } from "@/components/psd-splitter/read";
import { uploadPicture } from "./store";

/* ─────────── แปลงไปมา ─────────── */
export const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const ctx = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;
export const toImg = (c: HTMLCanvasElement): Img => ({ w: c.width, h: c.height, d: ctx(c).getImageData(0, 0, c.width, c.height).data });
export function toCanvas(i: Img): HTMLCanvasElement { const c = mk(i.w, i.h); ctx(c).putImageData(new ImageData(new Uint8ClampedArray(i.d), i.w, i.h), 0, 0); return c; }
export const toMask = (i: Img) => { const m = new Uint8Array(i.w * i.h); for (let p = 0; p < m.length; p++) m[p] = i.d[p * 4 + 3] > 127 ? 1 : 0; return m; };
export function maskImg(m: Uint8Array, w: number, h: number): Img { const o = blank(w, h); for (let p = 0; p < m.length; p++) if (m[p]) o.d.fill(255, p * 4, p * 4 + 4); return o; }
export const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error(tr("แปลงภาพไม่สำเร็จ", "Couldn't convert the picture")))), type, q));

/* ─────────── คลังภาพในหน้า ─────────── */
const store = new Map<string, Promise<Img>>();
export function addLocal(img: Img): string { const k = `local:${crypto.randomUUID()}`; store.set(k, Promise.resolve(img)); return k; }
async function fetchImage(url: string): Promise<HTMLCanvasElement> {
  const i = new Image(); i.crossOrigin = "anonymous";
  // onload ไม่ใช่ decode(): แท็บที่ซ่อนอยู่ decode() ค้างไม่จบ (สลับแท็บระหว่างเปิดภาพ/บันทึกแล้วงานหยุด)
  await new Promise<void>((ok, no) => { i.onload = () => ok(); i.onerror = () => no(new Error(tr("โหลดภาพตัวละครไม่สำเร็จ ลองเปิดใหม่", "Couldn't load the character picture. Try reopening"))); i.src = url; });
  const c = mk(i.naturalWidth, i.naturalHeight); ctx(c).drawImage(i, 0, 0); return c;
}
export function loadPic(key: string): Promise<Img> {
  let p = store.get(key);
  if (!p) { p = fetchImage(r2ReadableUrl(r2ImageUrl(key)!)).then(toImg); p.catch(() => store.delete(key)); store.set(key, p); }
  return p;
}
/** อัปภาพที่ยังอยู่ในเครื่อง → คืน doc ที่ใช้รหัสจริง */
export async function uploadLocals(id: string, doc: MascotDoc, onStep?: (done: number, total: number) => void): Promise<MascotDoc> {
  if (!doc.src) return doc;
  const src = { ...doc.src } as MascotSrc, todo = (Object.keys(src) as (keyof MascotSrc)[]).filter((k) => src[k]?.startsWith("local:"));
  for (let n = 0; n < todo.length; n++) {
    onStep?.(n, todo.length);
    const k = todo[n], img = await loadPic(src[k]!), c = toCanvas(img), photo = k !== "arm" && k !== "hair";
    let blob = await toBlob(c, photo ? "image/webp" : "image/png", 0.95);
    if (blob.size > 3_900_000) blob = await toBlob(c, "image/webp", 0.8);
    const key = await uploadPicture(id, blob);
    store.set(key, Promise.resolve(img)); src[k] = key;
  }
  return { ...doc, src };
}

/* ─────────── เปิดไฟล์ ─────────── */
type Crop = { x: number; y: number; w: number; h: number; k: number };
/** ตัดขอบใสทิ้ง แล้วย่อให้พอดีขนาดทำงาน */
function cropOf(c: HTMLCanvasElement): Crop | null {
  const i = toImg(c); let x0 = i.w, y0 = i.h, x1 = -1, y1 = -1;
  for (let y = 0; y < i.h; y++) for (let x = 0; x < i.w; x++) if (i.d[(y * i.w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 - x0 < 39 || y1 - y0 < 39) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1; return { x: x0, y: y0, w, h, k: Math.min(1, MASCOT_MAX_W / w, MASCOT_MAX_H / h) };
}
/** วาดเฉพาะส่วนที่มีภาพ ให้พอดีรูปเล็ก */
export function drawThumb(el: HTMLCanvasElement, src: HTMLCanvasElement) {
  const s = Math.min(1, 200 / Math.max(src.width, src.height)), low = mk(Math.ceil(src.width * s), Math.ceil(src.height * s)); ctx(low).drawImage(src, 0, 0, low.width, low.height); // หากรอบจากภาพย่อ เร็วกว่าเยอะ
  const d = toImg(low); let x0 = d.w, y0 = d.h, x1 = -1, y1 = -1;
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) if (d.d[(y * d.w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return;
  const w = (x1 - x0 + 1) / s, h = (y1 - y0 + 1) / s, k = Math.min(el.width / w, el.height / h) * 0.92;
  el.getContext("2d")!.drawImage(src, x0 / s, y0 / s, w, h, (el.width - w * k) / 2, (el.height - h * k) / 2, w * k, h * k);
}
function cut(c: HTMLCanvasElement, r: Crop, dx = 0, dy = 0): Img {
  const o = mk(Math.round(r.w * r.k), Math.round(r.h * r.k)), g = ctx(o); g.imageSmoothingQuality = "high";
  g.drawImage(c, (dx - r.x) * r.k, (dy - r.y) * r.k, c.width * r.k, c.height * r.k); return toImg(o);
}
const noPic = () => new Error(tr("ภาพนี้ว่างหรือเล็กเกินไป", "This picture is empty or too small"));
/** พื้นหลังทึบไหม (มุมทั้ง 4 ไม่ใส) */
export const isSolid = (i: Img) => [0, i.w - 1, (i.h - 1) * i.w, i.w * i.h - 1].every((p) => i.d[p * 4 + 3] > 250);

export async function openFlat(file: Blob): Promise<Img> {
  const url = URL.createObjectURL(file);
  try { const c = await fetchImage(url), r = cropOf(c); if (!r) throw noPic(); return cut(c, r); } finally { URL.revokeObjectURL(url); }
}
/** หน้าที่ของเลเยอร์ใน PSD */
export type LayerRole = "arm" | "hair" | "closed" | "off" | "on"; // on = เลเยอร์ที่ซ่อนไว้ในไฟล์ แต่อยากใช้
export const guessRole = (name: string): LayerRole | null =>
  /หลับตา|ตาหลับ|clos(ed)?[ _-]*eye|eyes?[ _-]*clos/i.test(name) ? "closed" : /^(background|bg|พื้นหลัง|พื้น)( \d+)?$/i.test(name.trim()) ? "off" : /แขน|มือ|\b(arms?|hands?)\b/i.test(name) ? "arm" : /ผม|\bhairs?\b/i.test(name) ? "hair" : null;
export function fromPsd(psd: OpenedPsd, roles: Record<string, LayerRole>): { W: number; H: number; src: MascotSrc } {
  const ids = (r: LayerRole) => Object.keys(roles).filter((k) => roles[k] === r), arm = ids("arm"), hair = ids("hair"), closed = ids("closed"), off = ids("off"), on = new Set([...ids("on"), ...arm, ...hair]);
  const full = psd.compose(new Set([...closed, ...off]), on), crop = cropOf(full); if (!crop) throw noPic();
  const pic = cut(full, crop), mask = (list: string[]) => {
    const m = new Uint8Array(pic.w * pic.h);
    for (const id of list) { const r = psd.render(id); if (!r) continue; const i = cut(r.canvas, crop, r.left, r.top); for (let p = 0; p < m.length; p++) if (i.d[p * 4 + 3] > 127 && pic.d[p * 4 + 3] > 60) m[p] = 1; }
    return m.some(Boolean) ? addLocal(maskImg(m, pic.w, pic.h)) : null;
  };
  const armKey = arm.length ? mask(arm) : null;
  return { W: pic.w, H: pic.h, src: {
    pic: addLocal(pic), arm: armKey, hair: hair.length ? mask(hair) : null,
    body: armKey ? addLocal(cut(psd.compose(new Set([...arm, ...closed, ...off]), on), crop)) : null,
    closed: closed.length ? addLocal(cut(psd.compose(new Set([...arm, ...off]), new Set([...on, ...closed])), crop)) : null,
  } };
}

/* ─────────── ชิ้นส่วนพร้อมขยับ ─────────── */
export type Built = { data: MascotData; rig: MascotRig; pad: MascotPad; pack: Omit<MascotPack, "play">; still: HTMLCanvasElement | string };
const cache = new Map<string, Promise<Built>>();
/** รหัสหน้าตา: ภาพ + จุด (ท่า/คำพูดไม่ต้องสร้างใหม่) */
export const lookKey = (d: MascotDoc) => JSON.stringify([d.builtin, d.src, d.marks]);
export function buildLook(d: MascotDoc): Promise<Built> {
  const k = lookKey(d); let p = cache.get(k);
  if (!p) { p = d.builtin ? builtin(d.builtin) : custom(d); p.catch(() => cache.delete(k)); cache.set(k, p); if (cache.size > 6) cache.delete(cache.keys().next().value!); }
  return p;
}
export const builtinPic = (id: BuiltinId, part: "base" | "eyes" | "hand" | "still") => `/mascot-studio/${id}-${part}.webp`;
async function builtin(id: BuiltinId): Promise<Built> {
  const meta = (await fetch(`/mascot-studio/${id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(tr("โหลดตัวละครไม่สำเร็จ", "Couldn't load the character")))))) as Pick<MascotPack, "W" | "H" | "eyes" | "atlas" | "hand" | "map">;
  const [base, eyesImg, handImg] = await Promise.all((["base", "eyes", "hand"] as const).map((x) => fetchImage(builtinPic(id, x))));
  const m = { W: meta.W, H: meta.H, eyes: meta.eyes, atlas: meta.atlas, hand: meta.hand, map: meta.map };
  return { data: { ...m, base, eyesImg, handImg }, rig: BUILTIN_RIGS[id], pad: MASCOT_PAD, pack: { ...m, rig: id, pad: MASCOT_PAD }, still: builtinPic(id, "still") };
}
async function custom(d: MascotDoc): Promise<Built> {
  const s = d.src!, get = (k?: string | null) => (k ? loadPic(k) : null);
  const [pic, body, arm, hair, closed] = await Promise.all([loadPic(s.pic), get(s.body), get(s.arm), get(s.hair), get(s.closed)]);
  await new Promise((r) => setTimeout(r)); // ให้จอวาดก่อน งานตัดภาพใช้เครื่อง ~0.1-0.2 วิ
  const b: BuiltParts = buildParts(pic, { body, arm: arm && toMask(arm), hair: hair && toMask(hair), closed, marks: d.marks! });
  const m = { W: b.W, H: b.H, eyes: b.eyes, atlas: b.atlas, hand: b.hand, map: b.map };
  return { data: { ...m, base: toCanvas(b.base), eyesImg: toCanvas(b.eyesImg), handImg: b.handImg && toCanvas(b.handImg) }, rig: b.rig, pad: b.pad, pack: { ...m, rig: b.rig, pad: b.pad }, still: toCanvas(pic) };
}
/** ชุดภาพสำหรับเว็บร้าน: ใหญ่ (สูงไม่เกิน 1200) + เล็กสำหรับมุมจอ (สูงไม่เกิน 480) */
export async function packForm(d: MascotDoc): Promise<FormData> {
  const b = await buildLook(d), f = new FormData();
  f.set("pack", JSON.stringify({ ...b.pack, play: d.play }));
  const still = typeof b.still === "string" ? await fetchImage(b.still) : b.still, all: [string, HTMLCanvasElement | null][] = [["base", b.data.base as HTMLCanvasElement], ["eyes", b.data.eyesImg as HTMLCanvasElement], ["hand", (b.data.handImg ?? null) as HTMLCanvasElement | null], ["still", still]];
  for (const [n, c] of all) if (c) for (const [suffix, max] of [["", 1200], ["-s", 480]] as const) {
    const k = Math.min(1, max / d.H), o = mk(Math.round(c.width * k), Math.round(c.height * k)), g = ctx(o); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height);
    f.set(n + suffix, await toBlob(o, "image/webp", 0.86), `${n}${suffix}.webp`);
  }
  return f;
}
