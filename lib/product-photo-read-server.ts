/**
 * ของกลาง "AI อ่านรูปสินค้าเติมข้อมูล" — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากไฟล์ "use client")
 *   รูปใน R2 (สูงสุด 6 รูป) → ย่อ JPEG ≤1024px → aiChat(ai.product_photo_read) ผ่านด่านกลางศูนย์ AI (เปิด/ปิด · สิทธิ์ · งบ · บันทึกค่าใช้จ่าย)
 *   → normalizePhotoRead (เก็บเฉพาะค่าที่ใช้ได้) · ไม่บันทึกลงฐานข้อมูล
 * คู่มือ: docs/product-photo-read.md
 */
import sharp from "sharp";
import { aiChat, type UseCtx } from "@/lib/paid-services-server";
import { r2GetObject } from "@/lib/r2";
import { PHOTO_READ_KEY, PHOTO_SLOT_LABEL, normalizePhotoRead, photoReadSystem, type PhotoReadResult, type PhotoSlot } from "@/lib/product-photo-read";

export const PHOTO_READ_MAX_IMAGES = 6;
/** รุ่นเริ่มต้น (อ่านรูป · ผู้ดูแลเปลี่ยนได้ที่ศูนย์ AI) */
const DEFAULT_MODEL = "gpt-4.1-mini";

async function r2Jpeg(key: string): Promise<string> {
  const obj = await r2GetObject(key);
  if (!obj) throw new Error(`ไม่พบรูป ${key}`);
  const buf = Buffer.from(await new Response(obj.body).arrayBuffer());
  const jpeg = await sharp(buf, { failOn: "none" }).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

export async function readProductPhotos(
  images: { key: string; slot: PhotoSlot }[],
  opts: { colors?: string[]; type?: string; name?: string },
  ctx?: UseCtx,
): Promise<PhotoReadResult> {
  const list = images.filter((x) => x.key).slice(0, PHOTO_READ_MAX_IMAGES);
  if (!list.length) throw new Error("ยังไม่มีรูปให้อ่าน");
  const parts: unknown[] = [{ type: "text", text: "อ่านรูปต่อไปนี้แล้วตอบ JSON" }];
  for (const im of list) {
    parts.push({ type: "text", text: `[${PHOTO_SLOT_LABEL[im.slot]?.th.replace("รูป", "") ?? "สินค้า"}]` });
    parts.push({ type: "image_url", image_url: { url: await r2Jpeg(im.key), detail: im.slot === "size" ? "high" : "auto" } });
  }
  const raw = await aiChat(PHOTO_READ_KEY, photoReadSystem(opts.colors ?? [], { type: opts.type, name: opts.name }), parts, 700, DEFAULT_MODEL, ctx);
  return normalizePhotoRead(raw, opts.colors ?? []);
}
