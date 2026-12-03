/**
 * ลายนิ้วมือรูป (image embedding) ฝั่งเซิร์ฟเวอร์ — ของกลาง "สแกนหาอะไหล่ด้วยรูป"
 *
 * รูป → ย่อเป็น JPEG ≤512px (sharp) → Gemini Embedding 2 → ตัวเลข 768 ตัว → เก็บ/ค้นใน sku_image_embeddings (pgvector)
 *   • เรียกผ่านด่านกลางศูนย์ AI ที่เสียเงิน: serviceOn + logServiceUse ด้วย key IMAGE_SEARCH_KEY (ปิดที่ /admin/paid-services ได้)
 *   • ต้องตั้ง GEMINI_API_KEY ใน Vercel · ไม่มีรหัส/ปิดอยู่ = imageSearchReady() false → ปุ่มกล้องบอกว่ายังไม่พร้อม
 * ห้าม import จากไฟล์ "use client"
 */
import sharp from "sharp";
import { serviceOn, logServiceUse, type UseCtx } from "@/lib/paid-services-server";
import { r2GetObject } from "@/lib/r2";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

async function ctxUserId(ctx?: UseCtx): Promise<string | null> {
  if (ctx?.userId !== undefined) return ctx.userId ?? null;
  if (!ctx?.request) return null;
  try { const { data } = await supabaseFromRequest(ctx.request).auth.getUser(); return data.user?.id ?? null; } catch { return null; }
}

export const IMAGE_SEARCH_KEY = "ai.image_search";
export const IMAGE_EMBED_MODEL = "gemini-embedding-2";
export const IMAGE_EMBED_DIM = 768;
/** ราคาโดยประมาณต่อรูป (Gemini $0.45/ล้าน token รูป · รูป ≤512px ≈ 258 token ≈ $0.00012) → ~฿0.004 */
export const IMAGE_EMBED_THB = 0.005;

export const geminiKey = () => (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_AI_API_KEY ?? "").replace(/^﻿/, "").trim();

/** พร้อมใช้ไหม (เปิดในศูนย์ AI + ตั้งรหัสแล้ว) */
export async function imageSearchReady(ctx?: UseCtx): Promise<boolean> {
  return !!geminiKey() && (await serviceOn(IMAGE_SEARCH_KEY, ctx?.place));
}

export class ImageSearchNotReady extends Error {
  constructor() { super("ระบบค้นด้วยรูปยังไม่พร้อม — ผู้ดูแลต้องตั้งรหัส Gemini หรือเปิดฟีเจอร์ในศูนย์ AI ที่เสียเงิน"); this.name = "ImageSearchNotReady"; }
}

/** ย่อ + แปลงเป็น JPEG (Gemini รับแค่ PNG/JPEG · รูปใน R2 ส่วนใหญ่เป็น webp ไม่มีนามสกุล) */
export async function toEmbedJpeg(input: ArrayBuffer | Uint8Array | Buffer, max = 512): Promise<Buffer> {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input instanceof Uint8Array ? input : new Uint8Array(input));
  return sharp(buf, { failOn: "none" })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize(max, max, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/** รูป (ไบต์) → ลายนิ้วมือ 768 ตัว · throw ImageSearchNotReady เมื่อปิด/ไม่มีรหัส */
export async function embedImage(input: ArrayBuffer | Uint8Array | Buffer, ctx?: UseCtx): Promise<number[]> {
  const key = geminiKey();
  if (!key || !(await serviceOn(IMAGE_SEARCH_KEY, ctx?.place))) throw new ImageSearchNotReady();
  const jpeg = await toEmbedJpeg(input);
  const userId = await ctxUserId(ctx);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_EMBED_MODEL}:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        content: { parts: [{ inline_data: { mime_type: "image/jpeg", data: jpeg.toString("base64") } }] },
        output_dimensionality: IMAGE_EMBED_DIM,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { embedding?: { values?: number[] }; embeddings?: { values?: number[] }[]; error?: { message?: string } };
    // แนบ status ไปด้วย — 429 = เกินโควตาต่อนาทีของ Google (บัญชีฟรี ~100 รูป/นาที) ให้ผู้เรียกรอแล้วทำต่อได้
    if (!res.ok) throw Object.assign(new Error(j.error?.message || `Gemini ${res.status}`), { status: res.status });
    const values = j.embedding?.values ?? j.embeddings?.[0]?.values ?? [];
    if (values.length !== IMAGE_EMBED_DIM) throw new Error(`Gemini ตอบไม่ครบ (${values.length})`);
    void logServiceUse(IMAGE_SEARCH_KEY, { model: IMAGE_EMBED_MODEL, tokensIn: 258, costThb: IMAGE_EMBED_THB, ok: true, userId, place: ctx?.place ?? null });
    return values;
  } catch (e) {
    void logServiceUse(IMAGE_SEARCH_KEY, { model: IMAGE_EMBED_MODEL, ok: false, error: String((e as Error)?.message ?? e).slice(0, 300), userId, place: ctx?.place ?? null });
    throw e;
  }
}

/** อ่านรูปจาก R2 แล้วทำลายนิ้วมือ */
export async function embedR2Image(key: string, ctx?: UseCtx): Promise<number[]> {
  const obj = await r2GetObject(key);
  if (!obj) throw new Error(`ไม่พบรูป ${key}`);
  const buf = await new Response(obj.body).arrayBuffer();
  return embedImage(buf, ctx);
}

/** pgvector รับเป็นข้อความ "[0.1,0.2,…]" */
export const toPgVector = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? Number(x.toFixed(6)) : 0)).join(",")}]`;
