/**
 * GET /api/image-upload-rules — ขนาดรูปตอนอัปโหลดของทุกจุด (ค่าเริ่มต้นในโค้ด + ที่แอดมินแก้)
 *   ทุกคนที่ล็อกอินอ่านได้ (ช่องอัปทุกช่องต้องรู้ว่าจะย่อแค่ไหน · ไม่ใช่ข้อมูลลับ) · แก้ที่ /api/image-upload-rules/[spot]
 * กฎ/ชนิดข้อมูล: lib/image-upload-rules.ts · คู่มือ docs/image-upload-rules.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { mergeRules, type ImageUploadRuleRow } from "@/lib/image-upload-rules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ data: [], error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("erp_image_upload_rules").select("spot_key, mode, max_px, quality, max_kb, min_quality, only_over_kb, format, keep_drive, drive_folder, drive_folder_name, updated_by, updated_at");
  if (error) return NextResponse.json({ data: mergeRules([]), error: null, warning: "โหลดค่าที่ตั้งไว้ไม่สำเร็จ — ใช้ค่าเริ่มต้น" });
  return NextResponse.json({ data: mergeRules((data ?? []) as ImageUploadRuleRow[]), error: null });
}
