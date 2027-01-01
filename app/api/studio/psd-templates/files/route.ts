/**
 * POST /api/studio/psd-templates/files?kind=cover|preview  (ไบต์ดิบ ≤ 4 MB) → { key }
 *   cover = ภาพปก JPG · preview = ชิ้นส่วนภาพตัวอย่าง JSON (PreviewDoc) — ไฟล์เล็กเท่านั้น ตัว PSD ไปที่ Google Drive
 * สิทธิ์ studio.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { r2PutObject } from "@/lib/r2";
import { STUDIO_EDIT } from "@/lib/creative-studio";
import { PSD_TPL_R2_PREFIX } from "@/lib/studio-psd-templates";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const kind = new URL(request.url).searchParams.get("kind");
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length || buf.length > 4 * 1024 * 1024) return bad("ไฟล์ตัวอย่างต้องไม่เกิน 4 MB", 413);
  if (kind === "cover") { if (buf[0] !== 0xff || buf[1] !== 0xd8) return bad("ภาพปกต้องเป็น JPG"); }
  else if (kind === "preview") {
    try { const j = JSON.parse(new TextDecoder().decode(buf)) as { v?: number; layers?: unknown }; if (j.v !== 1 || !Array.isArray(j.layers)) throw new Error("x"); } catch { return bad("ไฟล์ภาพตัวอย่างไม่ถูกต้อง"); }
  } else return bad("ไม่รู้จักชนิดไฟล์");
  const key = `${PSD_TPL_R2_PREFIX}${crypto.randomUUID()}.${kind === "cover" ? "jpg" : "json"}`;
  try { await r2PutObject(key, buf, kind === "cover" ? "image/jpeg" : "application/json"); } catch { return bad("เก็บไฟล์ตัวอย่างไม่สำเร็จ ลองใหม่", 502); }
  return NextResponse.json({ data: { key }, error: null });
}
