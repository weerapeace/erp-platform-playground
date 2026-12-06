/**
 * 🤖 ให้ AI อ่านรูปปก "เล่มเดียว" → ชื่อเรื่อง / ชื่อชุด / เลขเล่ม (ไว้จับคู่กับเล่มในคลัง)
 *
 * ใช้เมื่อจับคู่แบบฟรี (ชื่อหน้าเว็บ · ชื่อที่ติดมากับรูป) ไม่เจอ แล้วผู้ใช้ "กดเอง" เท่านั้น
 * ใช้คำสั่ง + ตัวอ่านผลชุดเดียวกับ "โยนรูปให้ AI" (lib/book-photo.ts · ที่ ai.book_photo ในศูนย์ AI)
 * ค่า AI ~0.05 บาท/ปก (gpt-4.1-mini) · ไม่เขียนฐานข้อมูล
 * ผู้เรียก: /api/book-library/ext (ส่วนเสริม Chrome) — หน้า ERP เรียก /api/book-library/read-photo ตรง
 *
 * ทำไมไม่อ่านฟรีในเครื่อง (Tesseract): ทดสอบกับปกการ์ตูนจริงของนายอินทร์ 2026-12-06 แล้วอ่านชื่อ/เลขเล่มไม่ได้เลย (ตัวอักษรลายวาด)
 */
import { openAiKey } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { BOOK_PHOTO_KEY, BOOK_PHOTO_ROLE, bookPhotoAsk, parseBookPhotoJson, pickCoverDraft, type BookPhotoDraft } from "@/lib/book-photo";
import { safeExternalUrl } from "@/lib/book-cover-search";

const MAX_DATA_URL = 6_000_000;

export type AiCoverRead = { ok: true; book: BookPhotoDraft | null } | { ok: false; error: string };

/** image = dataURL (jpeg/png/webp) หรือลิงก์รูป https ภายนอก */
export async function aiReadCover(image: string, ctx: { request?: Request | null; userId?: string | null }): Promise<AiCoverRead> {
  if (!openAiKey()) return { ok: false, error: "ยังไม่ได้ตั้งค่า AI (OPENAI_API_KEY) — เลือกเล่มเองไปก่อน" };
  const img = String(image ?? "").trim();
  if (/^data:/i.test(img)) {
    if (!/^data:image\/(jpeg|png|webp);base64,/i.test(img)) return { ok: false, error: "ส่งได้เฉพาะรูป JPG / PNG / WebP" };
    if (img.length > MAX_DATA_URL) return { ok: false, error: "รูปใหญ่เกินไป — ลองรูปที่เล็กลง" };
  } else if (!safeExternalUrl(img)) {
    return { ok: false, error: "ลิงก์รูปไม่ถูกต้อง (ต้องเป็น https จากเว็บภายนอก)" };
  }
  try {
    const out = await aiChat(BOOK_PHOTO_KEY, BOOK_PHOTO_ROLE,
      [{ type: "text", text: bookPhotoAsk(1) }, { type: "image_url", image_url: { url: img, detail: "high" } }],
      600, "gpt-4.1-mini", { request: ctx.request ?? null, userId: ctx.userId });
    return { ok: true, book: pickCoverDraft(parseBookPhotoJson(out, 1)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message || "AI อ่านปกไม่สำเร็จ" };
  }
}
