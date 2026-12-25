/**
 * 🎀 ตัวละครขยับได้ — เก็บภาพต้นทาง 1 ไฟล์ (ภาพเต็มตัว · พื้นที่แขน/ผม · ภาพหลับตา)
 * POST /api/mascot-studio/<id>/files  (form: file = PNG/WebP ≤ 4MB) → { data: { key } } · ไฟล์ใหม่ทุกครั้ง ไม่ทับของเดิม (ย้อนเวอร์ชันแล้วภาพยังอยู่)
 * สิทธิ์ mascot.edit · ลง audit ตอนบันทึกตัวละคร (PATCH) ไม่ใช่ที่นี่
 */
import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { r2PutObject } from "@/lib/r2";
import { imageKind } from "@/lib/mascot/image-kind";
import { MASCOT_EDIT } from "@/lib/mascot/rig";
import { bad, UUID, type Ctx } from "../../_shared";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, MASCOT_EDIT); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบตัวละครนี้", 404); // ตัวใหม่: อัปภาพก่อน แล้วค่อยสร้างแถวด้วย id เดียวกัน
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return bad("ไม่มีไฟล์ภาพ");
  if (file.size > 4_000_000) return bad("ภาพใหญ่เกิน 4MB");
  const buf = new Uint8Array(await file.arrayBuffer()), kind = imageKind(buf);
  if (!kind) return bad("ใช้ได้เฉพาะภาพ PNG หรือ WebP");
  const key = `mascots/${id.toLowerCase()}/src/${randomUUID()}.${kind}`;
  try { await r2PutObject(key, buf, `image/${kind}`); } catch { return bad("เก็บภาพไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }
  return NextResponse.json({ data: { key }, error: null });
}
