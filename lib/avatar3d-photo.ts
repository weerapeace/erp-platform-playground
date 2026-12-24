/**
 * กติกาสลับรูปโปรไฟล์ 3D ↔ รูปเดิม (ล้วน ๆ ไม่แตะฐานข้อมูล — /api/avatar-3d/photo ใช้ · มีเทสต์)
 *   เปิดใช้: จำรูปเดิมจริง (ถ้าตอนนี้เป็นรูปชุดเทศกาล = จำรูปปกติของคนนั้น) + จำว่าตอนนั้นใช้จิบิ 2D อยู่ไหม แล้วปิดจิบิเป็นรูปโปรไฟล์
 *   ถ่ายใหม่ระหว่างใช้อยู่: รูปเดิมที่จำไว้ไม่เปลี่ยน
 *   ปิด: คืนทั้งรูปและสถานะจิบิ
 */
import { activeAvatar3d, isA3dPicKey, readAvatar3d, type Avatar3dPhoto } from "@/lib/avatar3d-pic";

export type ProfileForPhoto = {
  avatar_url: string | null;
  avatar_config: (Record<string, unknown> & { use_as_photo?: unknown }) | null;
  avatar_season_photo: { key?: string; normal?: string | null } | null;
  avatar_3d: Record<string, unknown> | null;
};
type Old = { k: string; t: number };
const DAY = 86_400_000;
const oldOf = (raw: Record<string, unknown> | null): Old[] => (Array.isArray(raw?.old) ? (raw!.old as Partial<Old>[]).filter((x): x is Old => isA3dPicKey(x?.k) && typeof x?.t === "number").slice(-80) : []);

export function photoOn(prof: ProfileForPhoto, next: Omit<Avatar3dPhoto, "on" | "prev_photo" | "prev_chibi">, now: number): { patch: Partial<ProfileForPhoto>; trash: string[] } {
  const cur = activeAvatar3d(prof.avatar_3d, prof.avatar_url), saved = readAvatar3d(prof.avatar_3d), sp = prof.avatar_season_photo;
  const wasChibi = prof.avatar_config?.use_as_photo === true;
  const real = sp?.key && sp.key === prof.avatar_url ? sp.normal ?? null : prof.avatar_url;
  const prev = cur ? { prev_photo: cur.prev_photo, prev_chibi: cur.prev_chibi } : { prev_photo: real || null, prev_chibi: wasChibi };
  // รูปครึ่งตัว/วงเล็กรุ่นก่อน: หน้าที่เปิดค้างอาจยังโชว์อยู่ → เก็บไว้ 1 วันค่อยทิ้ง · รูปโปรไฟล์ (photo_key) ไม่ทิ้ง เพราะอาจถูกจำเป็น "รูปเดิม"
  const keep = new Set([next.half_key, next.face_key]);
  const old = oldOf(prof.avatar_3d);
  if (saved) for (const k of [saved.half_key, saved.face_key]) if (!keep.has(k)) old.push({ k, t: now });
  const trash = old.filter((x) => now - x.t > DAY && !keep.has(x.k)).map((x) => x.k);
  const { crop, yaw, zoom, bg, photo_key, half_key, face_key, sig, follow } = next;
  return {
    trash,
    patch: {
      avatar_url: photo_key,
      avatar_3d: { on: true, crop, yaw, zoom, bg, photo_key, half_key, face_key, sig, follow, ...prev, old: old.filter((x) => now - x.t <= DAY && !keep.has(x.k)) },
      ...(wasChibi ? { avatar_config: { ...prof.avatar_config, use_as_photo: false } } : {}),
      ...(sp ? { avatar_season_photo: null } : {}),
    },
  };
}

export function photoOff(prof: ProfileForPhoto, saved: Avatar3dPhoto): Partial<ProfileForPhoto> {
  return {
    avatar_url: saved.prev_photo,
    avatar_3d: { ...(prof.avatar_3d ?? {}), on: false },
    ...(saved.prev_chibi && prof.avatar_config ? { avatar_config: { ...prof.avatar_config, use_as_photo: true } } : {}),
  };
}
