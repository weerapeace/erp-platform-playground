/**
 * 🎞️ คลังไอคอนขยับ — ส่วนหลังบ้าน (ใช้ใน API เท่านั้น · service role)
 *   loadAnimRefs = รายการที่ตัววาดไอคอนต้องใช้ (ส่งไปพร้อมค่าไอคอนกลาง GET /api/admin/icon-settings)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { animRefFromRow, type AnimIconRef } from "@/lib/anim-icons";

type Admin = ReturnType<typeof supabaseAdmin>;

export const ANIM_ICON_COLS = "id, code, name, name_en, category, kind, r2_key, svg_markup, asset_id, tint, sort, size_bytes, created_by, created_by_name, created_at, updated_at, deleted_at";

/** ทุกไอคอนในคลัง (รวมในถังขยะ — ที่ที่ใช้อยู่ยังต้องวาดได้) · ตารางยังไม่มี/อ่านไม่ได้ = [] (ไม่ให้หน้าไหนพัง) */
export async function loadAnimRefs(admin: Admin): Promise<AnimIconRef[]> {
  const { data, error } = await admin.from("erp_anim_icons").select("code, name, name_en, category, kind, r2_key, svg_markup, tint, deleted_at").order("sort").order("created_at").limit(2000);
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(animRefFromRow).filter((x): x is AnimIconRef => !!x);
}
