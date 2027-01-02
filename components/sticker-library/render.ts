"use client";
// คลังสติกเกอร์กลาง — งานรูปฝั่งเบราว์เซอร์: อ่านไฟล์ที่โยนมา · วาด PNG จาก SVG/Lottie · ทาสี · ดาวน์โหลด · ส่งขึ้นคลัง
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { lottieFileUrl, listLottieColors, recolorLottie, sanitizeLottie, type LottieJson } from "@/lib/lottie-recolor";
import { listSvgColors, recolorSvg, vectorUrl } from "@/lib/svg-recolor";
import { sameMap, type StickerRow } from "@/lib/stickers";
import type { AssetRow } from "@/app/api/assets/shared";

export const STILL_PX = 1024;
export type ColorMap = Record<string, string>;
export type StickerArt = { svg: string | null; lottie: LottieJson | null; colors: string[] };

const artCache = new Map<string, Promise<StickerArt>>();
/** ไฟล์ SVG + Lottie ของสติกเกอร์ (จำไว้ในหน้า) */
export function loadArt(s: StickerRow): Promise<StickerArt> {
  let p = artCache.get(s.id);
  if (!p) {
    const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(tr("โหลดไฟล์สติกเกอร์ไม่สำเร็จ", "Couldn't load the sticker file")); return r; };
    p = Promise.all([
      s.has_svg && s.asset.vector_key ? get(vectorUrl(s.asset.vector_key)).then((r) => r.text()) : null,
      s.lottie_key ? get(lottieFileUrl(s.lottie_key)).then((r) => r.json() as Promise<LottieJson>) : null,
    ]).then(([svg, lottie]) => ({ svg, lottie, colors: (svg ? listSvgColors(svg) : lottie ? listLottieColors(lottie) : []).slice(0, 16).map((c) => c.color) }));
    p.catch(() => artCache.delete(s.id));
    artCache.set(s.id, p);
  }
  return p;
}

export const svgDataUrl = (svg: string, map?: ColorMap) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(map ? recolorSvg(svg, map) : svg)}`;
export function loadImage(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    if (cors) i.crossOrigin = "anonymous";
    i.onload = () => res(i); i.onerror = () => rej(new Error(tr("เปิดรูปนี้ไม่ได้", "Can't open this image")));
    i.src = src;
  });
}
const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr("แปลง PNG ไม่สำเร็จ", "PNG conversion failed")))), "image/png"));

/** SVG → PNG พื้นใส ด้านยาว 1024 */
export async function svgToPng(svg: string): Promise<{ png: Blob; w: number; h: number; empty: boolean }> {
  const el = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  if (el.nodeName.toLowerCase() !== "svg") throw new Error(tr("ไฟล์ SVG นี้อ่านไม่ได้", "Can't read this SVG"));
  const vb = (el.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  const num = (v: string | null) => (v && !v.includes("%") ? parseFloat(v) || 0 : 0);
  const w0 = vb[2] || num(el.getAttribute("width")) || 512, h0 = vb[3] || num(el.getAttribute("height")) || 512;
  if (!el.getAttribute("viewBox")) el.setAttribute("viewBox", `0 0 ${w0} ${h0}`);
  const k = STILL_PX / Math.max(w0, h0), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  el.setAttribute("width", String(w)); el.setAttribute("height", String(h));
  const img = await loadImage(svgDataUrl(new XMLSerializer().serializeToString(el)));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 64) if (d[i] > 20) n++;
  return { png: await toPng(c), w, h, empty: n < 8 };
}
/** ทาสีเดียวทั้งรูป คงความโปร่งใส (ชิ้นที่มีแต่ PNG) */
export async function tintPng(url: string, hex: string): Promise<{ png: Blob; w: number; h: number }> {
  const img = await loadImage(url, true);
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  ctx.globalCompositeOperation = "source-in"; ctx.fillStyle = hex; ctx.fillRect(0, 0, c.width, c.height);
  return { png: await toPng(c), w: c.width, h: c.height };
}
/** ภาพนิ่งจาก Lottie: เฟรมแรก (ว่างเปล่า = ลองกลางเรื่อง) */
async function lottieStill(json: LottieJson): Promise<{ svg: string; png: Blob; w: number; h: number }> {
  const lottie = (await import("lottie-web")).default;
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-9999px;top:0;width:512px;height:512px";
  document.body.appendChild(box);
  const anim = lottie.loadAnimation({ container: box, renderer: "svg", loop: false, autoplay: false, animationData: JSON.parse(JSON.stringify(json)) });
  try {
    const total = Math.max(1, anim.totalFrames);
    for (const at of [0, 0.5, 0.75]) {
      anim.goToAndStop(Math.floor(total * at), true);
      const el = box.querySelector("svg");
      if (!el) break;
      const svg = new XMLSerializer().serializeToString(el);
      const r = await svgToPng(svg);
      if (!r.empty) return { svg, png: r.png, w: r.w, h: r.h };
    }
    throw new Error(tr("ไฟล์ Lottie นี้วาดภาพนิ่งไม่ได้", "Couldn't draw a still from this Lottie"));
  } finally { anim.destroy(); box.remove(); }
}

export type PreparedSticker = { name: string; kind: "Lottie" | "SVG" | "PNG"; still: File; svg: string | null; lottie: string | null; w: number; h: number; url: string };
export const STICKER_ACCEPT = "image/png,image/webp,image/jpeg,image/svg+xml,application/json,.json,.lottie";
/** แยกประเภทไฟล์ให้เอง แล้วเตรียมภาพนิ่ง */
export async function prepareSticker(file: File): Promise<PreparedSticker> {
  const n = file.name.toLowerCase();
  const name = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120) || "sticker";
  const mk = (png: Blob, type = "image/png") => new File([png], `${name}.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`, { type });
  if (n.endsWith(".json") || n.endsWith(".lottie") || file.type === "application/json") {
    const { dotLottieToJson } = await import("@/components/icon/anim-upload");
    const c = sanitizeLottie(n.endsWith(".lottie") ? await dotLottieToJson(await file.arrayBuffer()) : await file.text());
    if (!c.ok) throw new Error(tr(c.error, c.error_en));
    if (c.json.length > 1024 * 1024) throw new Error(tr("ไฟล์ Lottie ใหญ่เกิน 1 MB", "Lottie file is over 1 MB"));
    const r = await lottieStill(JSON.parse(c.json) as LottieJson);
    const svg = r.svg.length < 1024 * 1024 && !/<image[\s>]/i.test(r.svg) ? r.svg : null;
    return { name, kind: "Lottie", still: mk(r.png), svg, lottie: c.json, w: r.w, h: r.h, url: URL.createObjectURL(r.png) };
  }
  if (n.endsWith(".svg") || file.type === "image/svg+xml") {
    if (file.size > 1024 * 1024) throw new Error(tr("ไฟล์ SVG ใหญ่เกิน 1 MB", "SVG file is over 1 MB"));
    const { cleanSvgText } = await import("@/components/icon/anim-upload");
    const svg = await cleanSvgText(await file.text());
    const r = await svgToPng(svg);
    if (r.empty) throw new Error(tr("ไฟล์ SVG นี้ไม่มีอะไรให้วาด", "This SVG looks empty"));
    return { name, kind: "SVG", still: mk(r.png), svg, lottie: null, w: r.w, h: r.h, url: URL.createObjectURL(r.png) };
  }
  if (!/^image\/(png|webp|jpeg)$/.test(file.type)) throw new Error(tr("รับ PNG · WEBP · JPG · SVG · Lottie (.json / .lottie)", "Use PNG, WEBP, JPG, SVG or Lottie (.json / .lottie)"));
  const url = URL.createObjectURL(file);
  const img = await loadImage(url);
  let still = file, w = img.naturalWidth, h = img.naturalHeight;
  if (Math.max(w, h) > 2048 || file.size > 3.5 * 1024 * 1024) {
    const k = Math.min(1, 1600 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d")!.drawImage(img, 0, 0, w, h);
    const webp = await new Promise<Blob | null>((res) => c.toBlob(res, "image/webp", 0.92));
    still = mk(webp && webp.type === "image/webp" ? webp : await toPng(c), webp?.type === "image/webp" ? "image/webp" : "image/png");
  }
  return { name, kind: "PNG", still, svg: null, lottie: null, w, h, url };
}

export type AddMeta = { name: string; name_en?: string; category: string; brand_id: string | null; origin_page: string; force?: boolean };
export type AddResult = { row: StickerRow | null; duplicate: StickerRow | null; library: { id: string; title: string; r2_key: string } | null };
export async function uploadSticker(p: PreparedSticker, m: AddMeta): Promise<AddResult> {
  const fd = new FormData();
  fd.append("file", p.still);
  if (p.svg) fd.append("vector", new File([p.svg], "v.svg", { type: "image/svg+xml" }));
  if (p.lottie) fd.append("lottie", new File([p.lottie], "a.json", { type: "application/json" }));
  for (const [k, v] of Object.entries({ name: m.name, name_en: m.name_en ?? "", category: m.category, brand_id: m.brand_id ?? "", origin: "upload", origin_page: m.origin_page, width: p.w, height: p.h })) fd.append(k, String(v));
  if (m.force) fd.append("force", "1");
  const j = await call("/api/stickers", { method: "POST", body: fd });
  return { row: (j.data as StickerRow) ?? null, duplicate: (j.duplicate as StickerRow) ?? null, library: (j.library_asset as AddResult["library"]) ?? null };
}
export async function call(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const r = await apiFetch(url, init);
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok || j.error) throw new Error(String(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong — please try again")));
  return j;
}
export const send = (url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) =>
  call(url, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });

/** ภาพนิ่งตามสีที่เลือก */
export async function renderStill(s: StickerRow, map: ColorMap): Promise<{ png: Blob; w: number; h: number; svg: string | null }> {
  if (map["*"]) return { ...(await tintPng(s.asset.url, map["*"])), svg: null };
  const art = await loadArt(s);
  if (!art.svg) throw new Error(tr("ชิ้นนี้เปลี่ยนสีทีละสีไม่ได้", "This piece can't be recoloured per colour"));
  const svg = recolorSvg(art.svg, map);
  const r = await svgToPng(svg);
  return { png: r.png, w: r.w, h: r.h, svg };
}
/** ไฟล์ที่จะเอาไปใช้ในช่องรูป: สีเดิม = ไฟล์ในคลัง · เปลี่ยนสี = สำเนา PNG ใหม่ (สีเดิมเป๊ะ = ใช้สำเนาที่มีแล้ว) */
export async function materialize(s: StickerRow, map: ColorMap): Promise<AssetRow> {
  if (sameMap(map, {})) return s.asset;
  const r = await renderStill(s, map);
  const title = `${s.asset.title} (${tr("เปลี่ยนสี", "recoloured")})`;
  const fd = new FormData();
  fd.append("file", new File([r.png], `${s.asset.title.replace(/[\\/:*?"<>|]+/g, "_")}.png`, { type: "image/png" }));
  if (r.svg) fd.append("vector", new File([r.svg], "v.svg", { type: "image/svg+xml" }));
  fd.append("title", title); fd.append("width", String(r.w)); fd.append("height", String(r.h));
  fd.append("tags", tr("เปลี่ยนสี", "Change colour")); fd.append("source_asset_id", s.id);
  if (s.brand_id) fd.append("brand_id", s.brand_id);
  return (await call("/api/assets", { method: "POST", body: fd })).data as AssetRow;
}
/** ดาวน์โหลดตามสีที่เห็นอยู่ */
export async function downloadSticker(s: StickerRow, kind: "Lottie" | "SVG" | "PNG", map: ColorMap): Promise<void> {
  const art = kind === "PNG" ? null : await loadArt(s);
  const plain = sameMap(map, {});
  const blob = kind === "Lottie" && art?.lottie ? new Blob([JSON.stringify(recolorLottie(art.lottie, map))], { type: "application/json" })
    : kind === "SVG" && art?.svg ? new Blob([recolorSvg(art.svg, map)], { type: "image/svg+xml" })
    : !plain ? (await renderStill(s, map)).png
    : await fetch(s.asset.url).then((r) => { if (!r.ok) throw new Error(tr("ดาวน์โหลดไม่สำเร็จ", "Download failed")); return r.blob(); });
  const ext = kind === "Lottie" ? "json" : kind === "SVG" ? "svg" : plain ? s.asset.ext ?? "png" : "png";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(s.name_en || s.asset.title).replace(/[\\/:*?"<>|]+/g, "_")}.${ext}`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
