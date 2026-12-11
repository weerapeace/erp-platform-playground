/**
 * ตัดชิ้นส่วนในเบราว์เซอร์ (ใช้ lib/avatar-cut) — รูป AI → ชั้นชิ้นส่วน 362×620 + รูป AI ที่วางตรงแล้ว 362×620 (ไว้ให้พู่กัน "คืนส่วนที่ลบ")
 */
import { AVATAR_H, AVATAR_W, type AvatarCategory, type AvatarGender } from "@/lib/avatar-parts";
import { CUT_CROP, CUT_H, CUT_W, alignToBase, cropToAvatar, cutPart, warpImage, type CutOptions } from "@/lib/avatar-cut";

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
