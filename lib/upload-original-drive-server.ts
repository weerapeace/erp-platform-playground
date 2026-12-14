/**
 * เก็บต้นฉบับรูปที่ Google Drive (ฝั่งเซิร์ฟเวอร์ · ของกลาง) — เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2" ข้อ 7
 *   ใช้กับจุดอัปรูปที่กฎ (lib/image-upload-rules) เปิด "เก็บต้นฉบับที่ Drive" — ไฟล์ในระบบเป็นตัวย่อ ไฟล์เต็มอยู่ Drive
 *   โฟลเดอร์: ที่แอดมินเลือก (drive_folder) หรือ <โฟลเดอร์หลัก ERP>/<ชื่อเริ่มต้นของจุด> แล้วแยกโฟลเดอร์ย่อยรายเดือน (YYYY-MM เวลาไทย)
 * ใช้ที่: /api/upload-original (เริ่มส่ง) · /api/upload-original/finish (ผูกกับรูปในคลัง) · ฝั่งจอ lib/upload-original-drive.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { DRIVE_ROOT_FOLDER_ID, driveEnsureFolder } from "@/lib/google-drive";
import { UPLOAD_SPOT_BY_KEY, mergeRules, type ImageUploadRule, type ImageUploadRuleRow, type UploadSpotKey } from "@/lib/image-upload-rules";

/** กฎปัจจุบันของจุด (ค่าเริ่มในโค้ด + ที่แอดมินแก้) */
export async function loadSpotRule(admin: SupabaseClient, spot: UploadSpotKey): Promise<ImageUploadRule> {
  const { data } = await admin.from("erp_image_upload_rules")
    .select("spot_key, mode, max_px, quality, max_kb, min_quality, only_over_kb, format, keep_drive, drive_folder, drive_folder_name, updated_by, updated_at")
    .eq("spot_key", spot).maybeSingle();
  return mergeRules(data ? [data as ImageUploadRuleRow] : []).find((r) => r.spot === spot)!;
}

/** เดือนปัจจุบันเวลาไทย เช่น 2026-12 */
export function monthFolderName(now = new Date()): string {
  const th = new Date(now.getTime() + 7 * 3600 * 1000);
  return `${th.getUTCFullYear()}-${String(th.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** โฟลเดอร์ปลายทางของต้นฉบับ (สร้างให้ถ้ายังไม่มี) → id + ลิงก์ */
export async function resolveOriginalFolder(rule: ImageUploadRule): Promise<{ id: string; url: string }> {
  const def = UPLOAD_SPOT_BY_KEY[rule.spot];
  const base = rule.drive_folder || await driveEnsureFolder(def.driveFolder || def.label, DRIVE_ROOT_FOLDER_ID);
  const id = await driveEnsureFolder(monthFolderName(), base);
  return { id, url: `https://drive.google.com/drive/folders/${id}` };
}

/** ลิงก์เปิดไฟล์ใน Drive */
export const driveFileLink = (fileId: string) => `https://drive.google.com/file/d/${fileId}/view`;
