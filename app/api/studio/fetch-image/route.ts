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

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_BYTES = 12 * 1024 * 1024;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse | Response> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const url = (new URL(request.url).searchParams.get("url") ?? "").trim();
  if (!isFetchableImageUrl(url)) return bad("ใช้ได้เฉพาะลิงก์รูปที่ขึ้นต้นด้วย https://");
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "follow", headers: { accept: "image/*" } });
    if (r.url && !isFetchableImageUrl(r.url)) return bad("ลิงก์นี้พาไปที่อยู่ที่ไม่อนุญาต");
    const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok) return bad("เปิดลิงก์ไม่ได้ (เว็บต้นทางไม่ให้ดึงรูป) — ลองคลิกขวาที่รูป → คัดลอกรูป แล้ววาง (Ctrl+V)", 422);
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return bad("ลิงก์นี้ไม่ใช่ไฟล์รูป — ถ้าเป็นลิงก์หน้าเว็บ ให้คลิกขวาที่รูป → คัดลอกที่อยู่รูป หรือคัดลอกรูปแล้ววาง", 422);
    if (Number(r.headers.get("content-length") ?? 0) > MAX_BYTES) return bad("รูปใหญ่เกิน 12MB", 413);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > MAX_BYTES) return bad("รูปว่างหรือใหญ่เกิน 12MB", 413);
    return new Response(buf, { headers: { "content-type": mime, "cache-control": "no-store" } });
  } catch {
    return bad("ดึงรูปจากลิงก์ไม่สำเร็จ (ช้าเกินไปหรือเว็บต้นทางปิดกั้น) — ลองคัดลอกรูปแล้ววาง (Ctrl+V)", 422);
  }
}
