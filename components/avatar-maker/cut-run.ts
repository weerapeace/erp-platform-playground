/**
 * ตัดชิ้นส่วนในเบราว์เซอร์ (ใช้ lib/avatar-cut) — รูป AI → ชั้นชิ้นส่วน 362×620 + รูป AI ที่วางตรงแล้ว 362×620 (ไว้ให้พู่กัน "คืนส่วนที่ลบ")
 */
import { AVATAR_H, AVATAR_W, type AvatarCategory, type AvatarGender } from "@/lib/avatar-parts";
import { placeTransform, resolvePlace, type PartPlace } from "@/lib/avatar-place";
import { CUT_CROP, CUT_H, CUT_W, alignToBase, cropToAvatar, cutPart, removeSolidBg, warpImage, type CutOptions } from "@/lib/avatar-cut";

function pixelsOf(src: CanvasImageSource): Uint8ClampedArray {
  const c = document.createElement("canvas"); c.width = CUT_W; c.height = CUT_H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, CUT_W, CUT_H);
  x.drawImage(src, 0, 0, CUT_W, CUT_H);   // ยืดให้เต็ม 1024×1536 เหมือนสคริปต์ต้นแบบ
  return x.getImageData(0, 0, CUT_W, CUT_H).data;
}
const refCache = new Map<string, Promise<Uint8ClampedArray>>();
function refPixels(name: string) {
  let p = refCache.get(name);
  if (!p) {
    p = new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(name)); im.src = `/avatar/src/${name}.png`; })
      .then(pixelsOf);
    p.catch(() => refCache.delete(name));
    refCache.set(name, p);
  }
  return p;
}
async function fileImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try { return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
/** ครอป 724×1240 → ย่อเป็น 362×620 */
function shrink(px: Uint8ClampedArray): ImageData {
  const big = document.createElement("canvas"); big.width = CUT_CROP.width; big.height = CUT_CROP.height;
  big.getContext("2d")!.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, CUT_CROP.width, CUT_CROP.height), 0, 0);
  const sm = document.createElement("canvas"); sm.width = AVATAR_W; sm.height = AVATAR_H;
  const x = sm.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingQuality = "high";
  x.drawImage(big, 0, 0, AVATAR_W, AVATAR_H);
  return x.getImageData(0, 0, AVATAR_W, AVATAR_H);
}
const tick = () => new Promise((r) => setTimeout(r, 0));

export type CutResult = { layer: ImageData; source: ImageData; warped: Uint8ClampedArray };

/** ขั้นที่ 1: วางรูป AI ให้ตรงตัวเปล่า (ช้าสุด ~1-3 วิ) · ขั้นที่ 2: ตัดตามหมวด (เรียกซ้ำได้เมื่อเปลี่ยนตัวเลือก) */
export async function alignAiImage(file: Blob, g: AvatarGender): Promise<Uint8ClampedArray> {
  const [img, base] = await Promise.all([fileImage(file), refPixels(`base_${g}`)]);
  await tick();
  const px = pixelsOf(img);
  const a = alignToBase(base, px);
  return warpImage(px, a);
}
export async function cutFromWarped(warped: Uint8ClampedArray, cat: AvatarCategory, g: AvatarGender, opt: CutOptions = {}): Promise<CutResult> {
  const [base, blank] = await Promise.all([refPixels(`base_${g}`), refPixels(`blank_${g}`)]);
  await tick();
  const layer = cutPart(cat, warped, base, blank, opt);
  return { layer: shrink(cropToAvatar(layer)), source: shrink(cropToAvatar(warped)), warped };
}

export function imageDataToBlob(d: ImageData): Promise<Blob> {
  const c = document.createElement("canvas"); c.width = d.width; c.height = d.height;
  c.getContext("2d")!.putImageData(d, 0, 0);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
}
export function imageDataToUrl(d: ImageData): string {
  const c = document.createElement("canvas"); c.width = d.width; c.height = d.height;
  c.getContext("2d")!.putImageData(d, 0, 0);
  return c.toDataURL("image/png");
}
/** รูปจาก URL → ImageData 362×620 (ใช้ตอนแก้รอยตัดชิ้นที่ส่งไปแล้ว) */
export async function urlToImageData(src: string): Promise<ImageData> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const c = document.createElement("canvas"); c.width = AVATAR_W; c.height = AVATAR_H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(im, 0, 0, AVATAR_W, AVATAR_H);
  return x.getImageData(0, 0, AVATAR_W, AVATAR_H);
}

// ── อัปโหลดเฉพาะชิ้น (ไม่มีตัว) ──────────────────────────────────────────────────────────
/** cut = ลบพื้นแล้ว · raw = รูปเดิม (ไว้ให้พู่กัน "คืน") · ครอปพอดีชิ้นแล้วทั้งคู่ */
export type PartImage = { cut: ImageData; raw: ImageData; url: string };
/** วางชิ้นบนตัวละคร 362×620: กึ่งกลางแนวนอน cx · ขอบบน top · กว้าง w · สูง h · หมุน rot · กลับซ้ายขวา flip (lib/avatar-place) */
export type { PartPlace } from "@/lib/avatar-place";
export const PART_PLACE_DEFAULT: Record<AvatarCategory, PartPlace> = {
  hair: { cx: 183, top: 92, w: 262 }, hat: { cx: 183, top: 58, w: 236 }, outfit: { cx: 183, top: 292, w: 230 },
  eyes: { cx: 183, top: 205, w: 150 }, brows: { cx: 183, top: 185, w: 150 }, mouth: { cx: 183, top: 250, w: 60 }, facc: { cx: 183, top: 190, w: 170 },
  held: { cx: 92, top: 330, w: 110 },   // ใกล้มือขวาของตัวละคร (ซ้ายมือคนดู)
};
export async function loadPartOnly(file: Blob): Promise<PartImage> {
  const img = await fileImage(file);
  const k = Math.min(1, 1200 / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  const raw = x.getImageData(0, 0, w, h);
  const cut = new Uint8ClampedArray(raw.data);
  let see = 0; for (let i = 3; i < cut.length; i += 4) if (cut[i] < 200) see++;
  if (see < w * h * 0.02) removeSolidBg(cut, w, h);   // ไม่มีพื้นโปร่ง → ลบพื้นสีเรียบให้
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (cut[(yy * w + xx) * 4 + 3] > 16) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
  if (x1 < 0) throw new Error("empty");
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const crop = (src: Uint8ClampedArray) => { const o = new ImageData(cw, ch); for (let yy = 0; yy < ch; yy++) o.data.set(src.subarray(((y0 + yy) * w + x0) * 4, ((y0 + yy) * w + x0 + cw) * 4), yy * cw * 4); return o; };
  const cutI = crop(cut);
  return { cut: cutI, raw: crop(raw.data), url: imageDataToUrl(cutI) };
}
/** วางชิ้นลงกรอบตัวละคร → ชั้นชิ้นส่วน + รูปเดิมที่วางตรงกัน (ไว้ "คืน") */
export function placePart(part: PartImage, pl: PartPlace): { layer: ImageData; source: ImageData } {
  const draw = (d: ImageData) => {
    const src = document.createElement("canvas"); src.width = d.width; src.height = d.height; src.getContext("2d")!.putImageData(d, 0, 0);
    const c = document.createElement("canvas"); c.width = AVATAR_W; c.height = AVATAR_H;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingQuality = "high";
    const t = placeTransform(resolvePlace(pl, d.height / d.width), d.width, d.height);
    x.translate(t.tx, t.ty); x.rotate(t.rad); x.scale(t.sx, t.sy);
    x.drawImage(src, -d.width / 2, -d.height / 2);
    return x.getImageData(0, 0, AVATAR_W, AVATAR_H);
  };
  return { layer: draw(part.cut), source: draw(part.raw) };
}
/** ตัดภาพตามกรอบ (ImageData) */
export function cropImage(d: ImageData, b: { x: number; y: number; w: number; h: number }): ImageData {
  const o = new ImageData(b.w, b.h);
  for (let y = 0; y < b.h; y++) o.data.set(d.data.subarray(((b.y + y) * d.width + b.x) * 4, ((b.y + y) * d.width + b.x + b.w) * 4), y * b.w * 4);
  return o;
}
/** รูปจาก Blob ขนาดจริง (ไม่ยืดเป็น 362×620) */
export async function blobToImageDataNatural(b: Blob): Promise<ImageData> {
  const img = await fileImage(b);
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0);
  return x.getImageData(0, 0, img.width, img.height);
}
