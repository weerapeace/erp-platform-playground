/**
 * POST /api/book-library/read-photo — 📷 โยนรูปให้ AI: อ่านรูปปก/สันหนังสือ แล้วคืน "ร่าง" รายการหนังสือ
 *
 * body: { image: "data:image/jpeg;base64,..." }      → { books: BookPhotoDraft[], error: null }
 *       { prompt_only: true, photos?: number }       → { prompt: string } (โหมด prompt ฟรี · ไม่เรียก AI)
 *
 * ไม่เขียนอะไรลงฐานข้อมูล — บันทึกจริงผ่าน /api/book-library/drafts หลังคนตรวจแล้ว
 * หน้าจอย่อรูปเหลือด้านยาว ≤1600px ก่อนส่ง (ค่า AI ~0.05-0.3 บาท/รูป ตามจำนวนเล่มในรูป)
 * คำสั่ง + ตัวอ่านผล = lib/book-photo.ts (ตัวเดียวกับโหมด prompt)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { openAiKey } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { buttonPrompt } from "@/lib/ai-prompt-mode-server";
import { BOOK_PHOTO_KEY, BOOK_PHOTO_MAX_BOOKS, BOOK_PHOTO_ROLE, bookPhotoAsk, parseBookPhotoJson } from "@/lib/book-photo";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 90;

const MAX_DATA_URL = 6_000_000;   // ~4.4MB รูป (หน้าจอย่อให้แล้ว ปกติ <600KB)

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;

  let body: { image?: string; prompt_only?: boolean; photos?: number };
  try { body = await request.json(); } catch { return NextResponse.json({ books: [], error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }

  if (body.prompt_only === true) {
    const photos = Math.min(20, Math.max(1, Math.floor(Number(body.photos) || 1)));
    const prompt = await buttonPrompt(supabaseAdmin(), BOOK_PHOTO_KEY, { role: BOOK_PHOTO_ROLE, details: bookPhotoAsk(photos) });
    return NextResponse.json({ prompt, error: null });
  }

  if (!openAiKey()) return NextResponse.json({ books: [], error: "ยังไม่ได้ตั้งค่า AI (OPENAI_API_KEY) — ใช้โหมด prompt (ฟรี) ไปก่อน" });
  const image = String(body.image ?? "");
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) return NextResponse.json({ books: [], error: "ส่งได้เฉพาะรูป JPG / PNG / WebP" }, { status: 400 });
  if (image.length > MAX_DATA_URL) return NextResponse.json({ books: [], error: "รูปใหญ่เกินไป — ลองรูปที่เล็กลง" }, { status: 400 });

  try {
    // gpt-4.1-mini = ถูก (~0.05-0.2 บาท/รูป) · ถ้าอ่านสันไทยเล็ก ๆ พลาดบ่อย แอดมินเปลี่ยนเป็น gpt-5.4-mini ที่ศูนย์ AI ได้ (แพงขึ้น ~3 เท่า)
    const out = await aiChat("ai.book_photo", BOOK_PHOTO_ROLE,
      [{ type: "text", text: bookPhotoAsk(1) }, { type: "image_url", image_url: { url: image, detail: "high" } }],
      Math.min(4000, 120 * BOOK_PHOTO_MAX_BOOKS), "gpt-4.1-mini", { request });
    return NextResponse.json({ books: parseBookPhotoJson(out, 1), error: null });
  } catch (e) {
    return NextResponse.json({ books: [], error: (e as Error).message ?? "อ่านรูปไม่สำเร็จ" });
  }
}
