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
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const kind = new URL(request.url).searchParams.get("kind");
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length || buf.length > 4 * 1024 * 1024) return bad(t("ไฟล์ตัวอย่างต้องไม่เกิน 4 MB", "The preview file must be 4 MB or smaller"), 413);
  if (kind === "cover") { if (buf[0] !== 0xff || buf[1] !== 0xd8) return bad(t("ภาพปกต้องเป็น JPG", "The cover must be a JPG")); }
  else if (kind === "preview") {
    try { const j = JSON.parse(new TextDecoder().decode(buf)) as { v?: number; layers?: unknown }; if (j.v !== 1 || !Array.isArray(j.layers)) throw new Error("x"); } catch { return bad(t("ไฟล์ภาพตัวอย่างไม่ถูกต้อง", "The preview image file is not valid")); }
  } else return bad(t("ไม่รู้จักชนิดไฟล์", "Unknown file type"));
  const key = `${PSD_TPL_R2_PREFIX}${crypto.randomUUID()}.${kind === "cover" ? "jpg" : "json"}`;
  try { await r2PutObject(key, buf, kind === "cover" ? "image/jpeg" : "application/json"); } catch { return bad(t("เก็บไฟล์ตัวอย่างไม่สำเร็จ ลองใหม่", "Could not save the preview file. Try again"), 502); }
  return NextResponse.json({ data: { key }, error: null });
}
