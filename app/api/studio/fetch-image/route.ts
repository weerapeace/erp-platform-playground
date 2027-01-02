/**
 * 🎨 Creative Studio รอบ 2 — ดึงรูปจากลิงก์ที่วาง (ข้อเสนอ 1 "วางลิงก์รูป")
 * GET /api/studio/fetch-image?url=https://...  → ตัวไฟล์รูป (หน้าจอเอาไปอัปโหลดเข้าคลังกลางต่อ = กันไฟล์ซ้ำด้วย checksum ที่เดียว)
 *   https เท่านั้น · ห้ามที่อยู่ภายใน · รูป jpg/png/webp/gif · ≤ 12MB · 15 วิ · ไม่เก็บอะไรที่เซิร์ฟเวอร์
 * สิทธิ์ studio.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { STUDIO_EDIT } from "@/lib/creative-studio";
import { isFetchableImageUrl } from "@/lib/creative-studio-refs";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_BYTES = 12 * 1024 * 1024;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse | Response> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const url = (new URL(request.url).searchParams.get("url") ?? "").trim();
  if (!isFetchableImageUrl(url)) return bad(t("ใช้ได้เฉพาะลิงก์รูปที่ขึ้นต้นด้วย https://", "Only image links that start with https:// work"));
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow", headers: { accept: "image/*" } });
    if (r.url && !isFetchableImageUrl(r.url)) return bad(t("ลิงก์นี้พาไปที่อยู่ที่ไม่อนุญาต", "This link leads to an address that is not allowed"));
    const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok) return bad(t("เปิดลิงก์ไม่ได้ (เว็บต้นทางไม่ให้ดึงรูป) — ลองคลิกขวาที่รูป → คัดลอกรูป แล้ววาง (Ctrl+V)", "Could not open the link (the site does not allow image downloads) — right-click the image → Copy image, then paste (Ctrl+V)"), 422);
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return bad(t("ลิงก์นี้ไม่ใช่ไฟล์รูป — ถ้าเป็นลิงก์หน้าเว็บ ให้คลิกขวาที่รูป → คัดลอกที่อยู่รูป หรือคัดลอกรูปแล้ววาง", "This link is not an image file — for a web page, right-click the image → Copy image address, or copy the image and paste it"), 422);
    if (Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) return bad(t("รูปใหญ่เกิน 12MB", "The image is larger than 12MB"), 413);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > MAX_BYTES) return bad(t("รูปว่างหรือใหญ่เกิน 12MB", "The image is empty or larger than 12MB"), 413);
    return new Response(buf, { headers: { "content-type": mime, "cache-control": "no-store" } });
  } catch {
    return bad(t("ดึงรูปจากลิงก์ไม่สำเร็จ (ช้าเกินไปหรือเว็บต้นทางปิดกั้น) — ลองคัดลอกรูปแล้ววาง (Ctrl+V)", "Could not get the image from the link (too slow, or the site blocks it) — try copying the image and pasting it (Ctrl+V)"), 422);
  }
}
