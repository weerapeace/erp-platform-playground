"use client";
/**
 * 🎨 Box Studio — วาดลายลง canvas (ฝั่งเบราว์เซอร์เท่านั้น) · ใช้ชุดเดียวกันทั้ง ผิวกล่อง 3D · PDF โรงพิมพ์ · ใบอนุมัติแบบ A4
 *   รูปจาก R2 โหลดแบบ crossOrigin="anonymous" (ไม่งั้นอ่าน canvas กลับไม่ได้ — docs/image-worker.md)
 *   QR = ของกลาง qrDataUrl (components/qr-code) · บาร์โค้ด = jsbarcode (โหลดตอนใช้)
 *   ฟอนต์ Google โหลดก่อนวาด (document.fonts) — ไม่งั้นข้อความไทยออกเป็นฟอนต์สำรอง
 *   พิกัด: วาดในมุมมองด้านพิมพ์ (ArtSheet) · paperSpace = แปลงกลับเป็นพิกัดกระดาษ (ผิว 3D ที่ใช้พิกัดแบบคลี่)
 */
import { r2ImageUrl } from "@/lib/r2-image";
import { qrDataUrl } from "@/components/qr-code";
import {
  ART_FONTS, itemPlacement, textFontMm, textLines,
  type ArtCode, type ArtItem, type ArtSheet, type BoxArtwork, type ImageSizes,
} from "@/lib/box-artwork";
import type { Pt } from "@/lib/box-studio";

type Src = CanvasImageSource & { width: number; height: number };
const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
const codeCache = new Map<string, Promise<Src | null>>();
const loaded = new Map<string, HTMLImageElement | null>();

/** รูปจาก R2 (ขนาดเต็ม · crossOrigin) — โหลดไม่ได้ = null */
export function loadArtImage(key: string): Promise<HTMLImageElement | null> {
  let p = imgCache.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      const url = r2ImageUrl(key);
      if (!url) { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => { loaded.set(key, img); resolve(img); };
      img.onerror = () => { loaded.set(key, null); resolve(null); };
      img.src = url;
    });
    imgCache.set(key, p);
  }
  return p;
}
export const loadedArtImage = (key: string) => loaded.get(key);

const codeSig = (c: Pick<ArtCode, "format" | "value" | "color">) => `${c.format}|${c.color}|${c.value}`;
/** รูป QR / บาร์โค้ด (ความละเอียดสูงพอพิมพ์) */
export function loadCodeImage(c: Pick<ArtCode, "format" | "value" | "color">): Promise<Src | null> {
  const sig = codeSig(c);
  let p = codeCache.get(sig);
  if (!p) {
    p = (async () => {
      try {
        if (c.format === "qr") {
          const url = await qrDataUrl(c.value, { width: 1200, margin: 1, dark: c.color, light: "#ffffff", ecc: "M" });
          return await new Promise<Src | null>((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
        }
        const JsBarcode = (await import("jsbarcode")).default;
        const cv = document.createElement("canvas");
        JsBarcode(cv, c.value, { format: "CODE128", width: 6, height: 260, margin: 30, displayValue: true, fontSize: 64, lineColor: c.color, background: "#ffffff" });
        return cv;
      } catch { return null; }
    })();
    codeCache.set(sig, p);
  }
  return p;
}
export async function codeDataUrl(c: Pick<ArtCode, "format" | "value" | "color">): Promise<string | null> {
  const s = await loadCodeImage(c);
  if (!s) return null;
  if (s instanceof HTMLImageElement) return s.src;
  try { return (s as HTMLCanvasElement).toDataURL("image/png"); } catch { return null; }
}

/** โหลดฟอนต์ Google ที่ลายใช้ (400 + 700) แล้วรอให้พร้อม */
export async function ensureArtFonts(fonts: string[]) {
  if (typeof document === "undefined") return;
  const g = [...new Set(fonts)].filter((f) => ART_FONTS.some((x) => x.value === f && x.google));
  if (!g.length) return;
  const href = `https://fonts.googleapis.com/css2?${g.map((n) => `family=${n.replace(/ /g, "+")}:wght@400;700`).join("&")}&display=swap`;
  const id = `bx-art-font-${g.join("-").replace(/[^a-z0-9-]/gi, "")}`;
  if (!document.getElementById(id)) {
    const el = document.createElement("link"); el.id = id; el.rel = "stylesheet"; el.href = href; document.head.appendChild(el);
    await new Promise<void>((res) => { el.onload = () => res(); el.onerror = () => res(); setTimeout(res, 4000); });
  }
  try { await Promise.all(g.flatMap((f) => [document.fonts.load(`400 20px "${f}"`, "กขAa"), document.fonts.load(`700 20px "${f}"`, "กขAa")])); } catch { /* ใช้ฟอนต์สำรอง */ }
}

export type ArtAssets = { images: Map<string, HTMLImageElement | null>; codes: Map<string, Src | null> };
/** โหลดของที่ต้องใช้วาดทั้งหมด (รูป · QR/บาร์โค้ด · ฟอนต์) */
export async function loadArtAssets(art: BoxArtwork | undefined): Promise<ArtAssets> {
  const images = new Map<string, HTMLImageElement | null>(), codes = new Map<string, Src | null>();
  if (!art) return { images, codes };
  const items = Object.values(art.panels).flatMap((p) => p.items);
  const keys = new Set(items.filter((i) => i.kind === "image").map((i) => (i as { key: string }).key));
  if (art.sheet) keys.add(art.sheet.key);
  await Promise.all([
    ...[...keys].map(async (k) => images.set(k, await loadArtImage(k))),
    ...items.filter((i): i is ArtCode => i.kind === "code").map(async (c) => codes.set(codeSig(c), await loadCodeImage(c))),
    ensureArtFonts(items.filter((i) => i.kind === "text").map((i) => (i as { font: string }).font)),
  ]);
  return { images, codes };
}
/** ขนาดรูปจริง (ไว้ตรวจความละเอียด) */
export function assetSizes(a: ArtAssets): ImageSizes {
  const out: ImageSizes = {};
  for (const [k, im] of a.images) if (im) out[k] = { w: im.naturalWidth, h: im.naturalHeight };
  return out;
}

export const artFontCss = (it: { font: string; bold: boolean }, px: number) => `${it.bold ? 700 : 400} ${px}px "${it.font}", Sarabun, "Noto Sans Thai", Tahoma, sans-serif`;

function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

function drawItem(ctx: CanvasRenderingContext2D, it: ArtItem, a: ArtAssets) {
  const hw = it.w / 2, hh = it.h / 2;
  if (it.kind === "image") {
    const im = a.images.get(it.key);
    if (!im) { ctx.fillStyle = "rgba(148,163,184,0.35)"; ctx.fillRect(-hw, -hh, it.w, it.h); return; }
    ctx.globalAlpha = it.opacity;
    ctx.drawImage(im, -hw, -hh, it.w, it.h);
    ctx.globalAlpha = 1;
  } else if (it.kind === "code") {
    const im = a.codes.get(codeSig(it));
    if (!im) return;
    if (it.format === "qr") { const s = Math.min(it.w, it.h); ctx.drawImage(im, -s / 2, -s / 2, s, s); }
    else ctx.drawImage(im, -hw, -hh, it.w, it.h);
  } else {
    const lines = textLines(it.text);
    const fs = textFontMm(it);
    // canvas วาดฟอนต์เล็กมาก (หน่วย มม.) ไม่คม → วาดที่ 100 หน่วยแล้วย่อ
    const K = 100 / fs;
    ctx.save();
    ctx.scale(1 / K, 1 / K);
    ctx.font = artFontCss(it, 100);
    ctx.fillStyle = it.color;
    ctx.textBaseline = "middle";
    ctx.textAlign = it.align;
    const x = it.align === "left" ? -hw * K : it.align === "right" ? hw * K : 0;
    lines.forEach((ln, i) => ctx.fillText(ln, x, (-hh + fs * 1.25 * (i + 0.5)) * K));
    ctx.restore();
  }
}

/**
 * วาดลายของชิ้นหนึ่งลง canvas
 *   map(x,y มุมมองด้านพิมพ์ มม.) → px = ((x − ox)·k , (y − oy)·k) · paperSpace + กลับซ้ายขวา = ใช้พิกัดกระดาษแทน
 *   bg = สีนอกแผง (null = โปร่งใส)
 */
export function drawSheetArt(ctx: CanvasRenderingContext2D, sheet: ArtSheet, art: BoxArtwork, a: ArtAssets, view: { k: number; ox: number; oy: number; paperSpace?: boolean; only?: string; clip?: "bleed" | "panel" }) {
  ctx.save();
  ctx.setTransform(view.k, 0, 0, view.k, -view.ox * view.k, -view.oy * view.k);
  if (view.paperSpace && sheet.mirrored) ctx.transform(-1, 0, 0, 1, sheet.mirrorAxis, 0);
  ctx.imageSmoothingQuality = "high";
  // ลายพื้นทั้งแผ่น
  if (art.sheet && !view.only) {
    const im = a.images.get(art.sheet.key);
    if (im) {
      ctx.save();
      tracePath(ctx, sheet.bleedOutline); ctx.clip();
      const xs = sheet.bleedOutline.map((p) => p[0]), ys = sheet.bleedOutline.map((p) => p[1]);
      const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
      const s = art.sheet.fit === "cover" ? Math.max(bw / im.naturalWidth, bh / im.naturalHeight) : Math.min(bw / im.naturalWidth, bh / im.naturalHeight);
      const w = im.naturalWidth * s, h = im.naturalHeight * s;
      ctx.globalAlpha = art.sheet.opacity;
      ctx.drawImage(im, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
      ctx.restore();
    }
  }
  for (const pn of sheet.panels) {
    if (view.only && pn.key !== view.only) continue;
    const pa = art.panels[pn.key];
    if (!pa) continue;
    ctx.save();
    tracePath(ctx, view.clip === "panel" ? pn.poly : pn.bleedPoly); ctx.clip();
    if (pa.bg) { ctx.fillStyle = pa.bg; ctx.fill(); }
    for (const it of pa.items) {
      const pl = itemPlacement(pn, it);
      ctx.save();
      ctx.translate(pl.x, pl.y);
      ctx.rotate((pl.rot * Math.PI) / 180);
      drawItem(ctx, it, a);
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** เส้นตัด/พับทับลาย (ใช้ในใบอนุมัติ/หน้าตรวจ) */
export function drawDieline(ctx: CanvasRenderingContext2D, sheet: ArtSheet, view: { k: number; ox: number; oy: number }, opts?: { guides?: { bleed?: boolean; safe?: boolean }; lineMm?: number }) {
  ctx.save();
  ctx.setTransform(view.k, 0, 0, view.k, -view.ox * view.k, -view.oy * view.k);
  const lw = opts?.lineMm ?? 0.35;
  if (opts?.guides?.bleed) { ctx.setLineDash([1.5, 1.5]); ctx.lineWidth = lw * 0.6; ctx.strokeStyle = "#ef4444"; tracePath(ctx, sheet.bleedOutline); ctx.stroke(); }
  if (opts?.guides?.safe) { ctx.setLineDash([1, 1.5]); ctx.lineWidth = lw * 0.5; ctx.strokeStyle = "#3b82f6"; for (const p of sheet.panels) { tracePath(ctx, p.safePoly); ctx.stroke(); } }
  ctx.setLineDash([]); ctx.lineWidth = lw; ctx.strokeStyle = "#cf392c"; tracePath(ctx, sheet.outline); ctx.stroke();
  for (const h of sheet.holes) { tracePath(ctx, h); ctx.stroke(); }
  ctx.setLineDash([2.5, 1.5]); ctx.strokeStyle = "#1164bb";
  for (const [a, b] of sheet.creases) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  ctx.restore();
}

/** ภาพลายของแผงเดียวในพิกัดกระดาษ (ผิว 3D) — คืน canvas + กรอบ (มม.) */
export function panelTexture(sheet: ArtSheet, art: BoxArtwork, a: ArtAssets, panelKey: string, paperPoly: Pt[], maxPx = 1024): { canvas: HTMLCanvasElement; minX: number; minY: number; w: number; h: number } | null {
  if (!art.panels[panelKey] && !art.sheet) return null;
  const xs = paperPoly.map((p) => p[0]), ys = paperPoly.map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys), w = Math.max(...xs) - minX, h = Math.max(...ys) - minY;
  if (!(w > 0 && h > 0)) return null;
  const k = Math.min(6, maxPx / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(w * k)); cv.height = Math.max(2, Math.round(h * k));
  const ctx = cv.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height);
  // ลายพื้นทั้งแผ่นเฉพาะส่วนของแผงนี้ + ลายแผง
  const sub: ArtSheet = { ...sheet, panels: sheet.panels.filter((p) => p.key === panelKey) };
  drawSheetArt(ctx, sub, art, a, { k, ox: minX, oy: minY, paperSpace: true, clip: "panel" });
  return { canvas: cv, minX, minY, w, h };
}
