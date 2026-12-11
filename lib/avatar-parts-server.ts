/**
 * ฝั่งเซิร์ฟเวอร์ของคลังชิ้นส่วนตัวละคร (ตาราง avatar_parts) — ใช้ใน API เท่านั้น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowToExtra, type AvatarExtraPart, type AvatarPartRow } from "@/lib/avatar-parts";
export { AVATAR_PART_COLS, rowToExtra, type AvatarPartRow } from "@/lib/avatar-parts";

/** ชิ้นที่อนุมัติแล้ว (เรียงตาม sort_order) — ใช้ตรวจค่า avatar_config ตอนบันทึก */
export async function loadApprovedAvatarParts(admin: SupabaseClient): Promise<AvatarExtraPart[]> {
  const { data } = await admin.from("avatar_parts").select("part_key,category,gender,name_th,name_en,image_key,meta")
    .eq("status", "approved").order("sort_order").order("created_at");
  return ((data ?? []) as AvatarPartRow[]).map(rowToExtra);
}
