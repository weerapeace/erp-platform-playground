/**
 * ฝั่งเซิร์ฟเวอร์ของคลังชิ้นส่วนตัวละคร (ตาราง avatar_parts) — ใช้ใน API เท่านั้น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { avatarForPerson, genderFromEmployee, normalizeDeptLook, personChibi, readAvatarMood, type AvatarMoodState, rowToExtra, type AvatarDeptLook, type AvatarExtraPart, type AvatarPartRow, type PersonChibi } from "@/lib/avatar-parts";
export { AVATAR_PART_COLS, rowToExtra, type AvatarPartRow } from "@/lib/avatar-parts";

/** ชิ้นที่อนุมัติแล้ว (เรียงตาม sort_order) — ใช้ตรวจค่า avatar_config ตอนบันทึก */
export async function loadApprovedAvatarParts(admin: SupabaseClient): Promise<AvatarExtraPart[]> {
  const { data } = await admin.from("avatar_parts").select("part_key,category,gender,name_th,name_en,image_key,meta")
    .eq("status", "approved").order("sort_order").order("created_at");
  return ((data ?? []) as AvatarPartRow[]).map(rowToExtra);
}

/** ข้อมูลที่ต้องใช้สร้างตัวละครของทุกคน (คลัง + ชุดแผนก) — โหลดครั้งเดียวต่อ request */
export type AvatarWorld = { extra: AvatarExtraPart[]; looks: Record<string, AvatarDeptLook>; moods: Map<string, AvatarMoodState> };
export async function loadAvatarWorld(admin: SupabaseClient): Promise<AvatarWorld> {
  const [extra, { data }, { data: up }] = await Promise.all([
    loadApprovedAvatarParts(admin),
    admin.from("avatar_dept_looks").select("department_id,look"),
    // อารมณ์วันนี้ของคนที่ผูกประวัติพนักงาน (employee_id → mood)
    admin.from("user_profiles").select("employee_id,avatar_mood").not("employee_id", "is", null).not("avatar_mood", "is", null),
  ]);
  const looks: Record<string, AvatarDeptLook> = {};
  for (const r of (data ?? []) as { department_id: string; look: unknown }[]) looks[r.department_id] = normalizeDeptLook(r.look, extra);
  const moods = new Map<string, AvatarMoodState>();
  for (const r of (up ?? []) as { employee_id: string; avatar_mood: unknown }[]) { const m = readAvatarMood(r.avatar_mood); if (m) moods.set(r.employee_id, m); }
  return { extra, looks, moods };
}
/** ตัวละครพร้อมวาดของพนักงานหนึ่งคน (แต่งไว้ = ของเขา · ยังไม่แต่ง = หน้าสุ่มคงที่ + ชุดแผนก · หัวหน้าแผนกได้ของบนหัวพิเศษ) */
export function resolvePersonChibi(world: AvatarWorld,
  e: { id: string; avatar_config?: unknown; department_id?: string | null; gender?: unknown; head?: boolean }): PersonChibi {
  const cfg = avatarForPerson({ saved: e.avatar_config ?? null, look: e.department_id ? world.looks[e.department_id] ?? null : null, gender: genderFromEmployee(e.gender), seed: e.id, extra: world.extra, head: e.head });
  return personChibi(cfg, world.extra, world.moods.get(e.id) ?? null);
}
