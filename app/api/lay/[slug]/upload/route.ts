/** POST /api/lay/[slug]/upload — ลูกค้าอัปรูปผ้า (รูปเท่านั้น ≤ 15MB) → R2 fabric-lay/customer/<linkId>/… · ไม่ลงคลังกลาง */
import { NextRequest, NextResponse } from "next/server";
import { r2PutObject } from "@/lib/r2";
import { customerPrefix, isImageBytes } from "@/lib/fabric-lay-customer";
import { layBad, needLogin, requireLink, type LayCtx } from "../_ctx";

export const dynamic = "force-dynamic";
const OK = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX = 15 * 1024 * 1024;

export async function POST(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  let fd: FormData;
  try { fd = await request.formData(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const file = fd.get("file");
  if (!(file instanceof File)) return layBad("ต้องแนบรูป");
  if (!OK.has(file.type)) return layBad("รองรับเฉพาะรูป JPG / PNG / WEBP");
  if (file.size > MAX) return layBad("รูปใหญ่เกิน 15MB");
  const bytes = await file.arrayBuffer();
  if (!isImageBytes(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)), file.type)) return layBad("ไฟล์นี้ไม่ใช่รูปภาพ");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const key = `${customerPrefix(link.id)}${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  try { await r2PutObject(key, bytes, file.type); }
  catch { return layBad("อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่", 500); }
  return NextResponse.json({ r2_key: key, data: { r2_key: key }, error: null });
}
