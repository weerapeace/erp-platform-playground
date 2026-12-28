/**
 * 🧍 ตัวละคร 3D — ไฟล์โมเดล ทีละก้อน (≤ 4 MB)
 * GET /api/characters-3d/file?v=<version>&part=<0…>  → ไบต์ดิบของคลังรวม (ทุกตัวใช้ไฟล์เดียว)
 * GET ?kit=pet-cat&v=<version>&part=0 → ไฟล์แมว (สัตว์เลี้ยง)
 * สิทธิ์ characters3d.view · ชื่อไฟล์มาจากทะเบียนในโค้ดเท่านั้น (ไม่รับ path จากผู้ใช้) · หน้าปั้นเก็บไว้ในเครื่องหลังโหลดครั้งแรก
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { r2GetRange } from "@/lib/r2";
import { CHAR3D_KIT, CHAR3D_PART, CHAR3D_PET, CHARACTERS_3D_VIEW, char3dFileKey, char3dPetKey } from "@/lib/characters-3d";
import { bad } from "../_shared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<Response> {
  const denied = await guardApi(request, CHARACTERS_3D_VIEW); if (denied) return denied;
  const q = new URL(request.url).searchParams, part = Number(q.get("part"));
  const pet = q.get("kit") === CHAR3D_PET.key, file = pet ? CHAR3D_PET : CHAR3D_KIT;
  if (q.get("v") !== file.version) return bad("ตัวละครนี้มีรุ่นใหม่แล้ว รีเฟรชหน้านี้ก่อน", 409);
  if (!Number.isInteger(part) || part < 0 || part >= Math.ceil(file.bytes / CHAR3D_PART)) return bad("ไม่พบไฟล์ตัวละคร", 404);
  const start = part * CHAR3D_PART, end = Math.min(file.bytes, start + CHAR3D_PART) - 1;
  try {
    const r = await r2GetRange(pet ? char3dPetKey() : char3dFileKey(), start, end);
    if (!r || r.status !== "ok" || r.start !== start || r.end !== end) return bad("ไม่พบไฟล์ตัวละคร", 404);
    const buf = await new Response(r.body).arrayBuffer();
    return new NextResponse(buf, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(buf.byteLength), "Cache-Control": "private, no-store" } });
  } catch { return bad("โหลดไฟล์ตัวละครไม่ได้ ลองใหม่อีกครั้ง", 502); }
}
