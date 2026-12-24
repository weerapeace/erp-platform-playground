/**
 * ฝั่งเซิร์ฟเวอร์ของคลังชิ้นส่วนตัวละคร (ตาราง avatar_parts) — ใช้ใน API เท่านั้น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { avatarForPerson, genderFromEmployee, normalizeDeptLook, personChibi, readAvatarMood, type AvatarMoodState, rowToExtra, type AvatarDeptLook, type AvatarExtraPart, type AvatarPartRow, type PersonChibi } from "@/lib/avatar-parts";
import { AVATAR_SEASON_COLS, activeSeason, applySeason, normalizePick, normalizeSeasonRow, type ActiveSeason, type SeasonPhoto, type SeasonPick } from "@/lib/avatar-seasons";
import { pic3dMap, type Pic3d } from "@/lib/avatar3d-pic";
export { AVATAR_PART_COLS, rowToExtra, type AvatarPartRow } from "@/lib/avatar-parts";

/** ชิ้นที่อนุมัติแล้ว (เรียงตาม sort_order) — ใช้ตรวจค่า avatar_config ตอนบันทึก */
export async function loadApprovedAvatarParts(admin: SupabaseClient): Promise<AvatarExtraPart[]> {
  const { data } = await admin.from("avatar_parts").select("part_key,category,gender,name_th,name_en,image_key,meta")
    .eq("status", "approved").order("sort_order").order("created_at");
  return ((data ?? []) as AvatarPartRow[]).map(rowToExtra);
}

/** เทศกาลที่ใช้อยู่ตอนนี้ + การเลือกรายคนของรอบนี้ (person_key = รหัสพนักงาน · ไม่ผูก = รหัสผู้ใช้) — lib/avatar-seasons */
export async function loadActiveSeason(admin: SupabaseClient): Promise<{ season: ActiveSeason | null; picks: Record<string, SeasonPick> }> {
  const { data } = await admin.from("avatar_seasons").select(AVATAR_SEASON_COLS).eq("status", "active");
  const season = activeSeason(((data ?? []) as Record<string, unknown>[]).map(normalizeSeasonRow));
  const picks: Record<string, SeasonPick> = {};
  if (season) {
    const { data: rows } = await admin.from("avatar_season_picks").select("person_key,picks,reroll").eq("season_id", season.season.id).eq("occ", season.window.occ);
    for (const r of (rows ?? []) as { person_key: string; picks: unknown; reroll: number }[]) picks[r.person_key] = normalizePick({ picks: r.picks, reroll: r.reroll });
  }
  return { season, picks };
}
/** คืนรูปโปรไฟล์ปกติหลังหมดเทศกาล (เฉพาะถ้ารูปตอนนี้ยังเป็นรูปเทศกาล · เปลี่ยนรูปเองระหว่างนั้น = ไม่ทับ) */
export async function restoreSeasonPhoto(admin: SupabaseClient, userId: string, sp: SeasonPhoto, avatarUrl: string | null): Promise<void> {
  const patch: Record<string, unknown> = { avatar_season_photo: null };
  if (avatarUrl === sp.key) patch.avatar_url = sp.normal ?? null;
  await admin.from("user_profiles").update(patch).eq("id", userId);
}

/** ข้อมูลที่ต้องใช้สร้างตัวละครของทุกคน (คลัง + ชุดแผนก + เทศกาล) — โหลดครั้งเดียวต่อ request */
export type AvatarWorld = { extra: AvatarExtraPart[]; looks: Record<string, AvatarDeptLook>; moods: Map<string, AvatarMoodState>; season?: ActiveSeason | null; picks?: Record<string, SeasonPick>;
  /** คนที่ใช้ตัวละคร 3D เป็นรูปโปรไฟล์ (รหัสพนักงาน/รหัสผู้ใช้ → รูปที่เก็บไว้) */ pics3d?: Map<string, Pic3d> };
/** รูปตัวละคร 3D ของทุกคนที่ใช้เป็นรูปโปรไฟล์ — ยังไม่มีช่อง avatar_3d ในฐานข้อมูล = ว่าง (ใช้จิบิตามเดิม) */
export async function loadPics3d(admin: SupabaseClient): Promise<Map<string, Pic3d>> {
  const { data } = await admin.from("user_profiles").select("id,employee_id,avatar_url,avatar_3d").eq("avatar_3d->>on", "true");
  return pic3dMap(data as Parameters<typeof pic3dMap>[0]);
}
export async function loadAvatarWorld(admin: SupabaseClient): Promise<AvatarWorld> {
  const [extra, { data }, { data: up }, seasonal, pics3d] = await Promise.all([
    loadApprovedAvatarParts(admin),
    admin.from("avatar_dept_looks").select("department_id,look"),
    // อารมณ์วันนี้ของคนที่ผูกประวัติพนักงาน (employee_id → mood)
    admin.from("user_profiles").select("employee_id,avatar_mood").not("employee_id", "is", null).not("avatar_mood", "is", null),
    loadActiveSeason(admin).catch(() => ({ season: null, picks: {} })),
    loadPics3d(admin).catch(() => new Map<string, Pic3d>()),
  ]);
  const looks: Record<string, AvatarDeptLook> = {};
  for (const r of (data ?? []) as { department_id: string; look: unknown }[]) looks[r.department_id] = normalizeDeptLook(r.look, extra);
  const moods = new Map<string, AvatarMoodState>();
  for (const r of (up ?? []) as { employee_id: string; avatar_mood: unknown }[]) { const m = readAvatarMood(r.avatar_mood); if (m) moods.set(r.employee_id, m); }
  return { extra, looks, moods, season: seasonal.season, picks: seasonal.picks, pics3d };
}
/** ตัวละครพร้อมวาดของพนักงานหนึ่งคน (แต่งไว้ = ของเขา · ยังไม่แต่ง = หน้าสุ่มคงที่ + ชุดแผนก · หัวหน้าแผนกได้ของบนหัวพิเศษ · ช่วงเทศกาล = ใส่ชุดเทศกาลทับ) */
export function resolvePersonChibi(world: AvatarWorld,
  e: { id: string; avatar_config?: unknown; department_id?: string | null; gender?: unknown; head?: boolean }): PersonChibi {
  const base = avatarForPerson({ saved: e.avatar_config ?? null, look: e.department_id ? world.looks[e.department_id] ?? null : null, gender: genderFromEmployee(e.gender), seed: e.id, extra: world.extra, head: e.head });
  const cfg = applySeason(base, world.season, { personKey: e.id, extra: world.extra, pick: world.picks?.[e.id] ?? null });
  return personChibi(cfg, world.extra, world.moods.get(e.id) ?? null, world.pics3d?.get(e.id) ?? null);
}
