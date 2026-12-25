/**
 * รูปที่ถ่ายจากตัวละคร 3D (user_profiles.avatar_3d) — ส่วนเบา ใช้ทุกหน้าที่โชว์หน้าคน
 *   แยกจาก lib/avatar3d (กติกาเทียบกับบัญชี + แปลงไฟล์ชิ้นที่นำเข้า) เพื่อไม่ให้ติดไปกับทุกหน้า · หน้าที่โชว์รูปอย่างเดียว import จากไฟล์นี้
 */
import { r2ImageUrl } from "@/lib/r2-image";

// ── รูปโปรไฟล์จากตัวละคร 3D (user_profiles.avatar_3d) ─────────────────────────────
export const A3D_CROPS = ["face", "half", "full"] as const;
export type A3dCrop = (typeof A3D_CROPS)[number];
/** มุมและกรอบของรูป (ผู้ใช้หมุน/ซูมเอง) */
export type A3dShot = { crop: A3dCrop; yaw: number; zoom: number; bg: string };
export const A3D_SHOT_DEFAULT: A3dShot = { crop: "face", yaw: -0.15, zoom: 1, bg: "#f9dde3" };
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export function normalizeShot(raw: unknown): A3dShot {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    crop: (A3D_CROPS as readonly unknown[]).includes(r.crop) ? (r.crop as A3dCrop) : A3D_SHOT_DEFAULT.crop,
    yaw: num(r.yaw, -3.2, 3.2, A3D_SHOT_DEFAULT.yaw), zoom: num(r.zoom, 0.6, 1.8, 1),
    bg: typeof r.bg === "string" && /^#[0-9a-f]{6}$/i.test(r.bg) ? r.bg.toLowerCase() : A3D_SHOT_DEFAULT.bg,
  };
}
/** ที่เก็บจริงในข้อมูลผู้ใช้ */
export type Avatar3dPhoto = A3dShot & {
  on: boolean; photo_key: string; half_key: string; face_key: string;
  /** ลายนิ้วมือของตัวที่ถ่าย (ตัวเปลี่ยน = ถ่ายใหม่) */ sig: string;
  /** ถ่ายใหม่เองเมื่อแก้ตัวละคร */ follow: boolean;
  /** รูปก่อนหน้า + ตอนนั้นใช้จิบิ 2D เป็นรูปอยู่ไหม (ปุ่มกลับไปใช้รูปเดิม) */ prev_photo: string | null; prev_chibi: boolean;
};
const PIC_KEY = /^avatars\/3d-[a-z0-9-]{8,60}\.(webp|png)$/;
export const isA3dPicKey = (v: unknown): v is string => typeof v === "string" && PIC_KEY.test(v);
export function readAvatar3d(raw: unknown): Avatar3dPhoto | null {
  const r = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!r || !isA3dPicKey(r.photo_key) || !isA3dPicKey(r.half_key) || !isA3dPicKey(r.face_key)) return null;
  return {
    ...normalizeShot(r), on: r.on === true, photo_key: r.photo_key, half_key: r.half_key, face_key: r.face_key,
    sig: typeof r.sig === "string" ? r.sig.slice(0, 40) : "", follow: r.follow !== false,
    prev_photo: typeof r.prev_photo === "string" && r.prev_photo ? r.prev_photo : null, prev_chibi: r.prev_chibi === true,
  };
}
/** ใช้รูป 3D อยู่จริงไหม = เปิดไว้ และรูปโปรไฟล์ตอนนี้ยังเป็นรูปนั้น (เปลี่ยนรูปจากที่อื่น = เลิกใช้เองทุกที่) */
export function activeAvatar3d(raw: unknown, avatarUrl: string | null | undefined): Avatar3dPhoto | null {
  const a = readAvatar3d(raw);
  return a && a.on && a.photo_key === avatarUrl ? a : null;
}
/** รูปที่รายชื่อ/ผังใช้วาดแทนจิบิ (คีย์ไฟล์ + สีพื้นวงกลม) */
export type Pic3d = { half: string; face: string; bg: string };
export const pic3dOf = (a: Avatar3dPhoto | null): Pic3d | null => (a ? { half: a.half_key, face: a.face_key, bg: a.bg } : null);
export const pic3dUrl = (key: string, w: number) => r2ImageUrl(key, w) as string;
/** จากแถวผู้ใช้ → รูป 3D ของแต่ละคน (กุญแจ = รหัสพนักงาน และรหัสผู้ใช้) */
export function pic3dMap(rows: { id?: string; employee_id?: string | null; avatar_url?: string | null; avatar_3d?: unknown }[] | null | undefined): Map<string, Pic3d> {
  const m = new Map<string, Pic3d>();
  for (const r of rows ?? []) {
    const p = pic3dOf(activeAvatar3d(r.avatar_3d, r.avatar_url)); if (!p) continue;
    if (r.employee_id) m.set(r.employee_id, p);
    if (r.id) m.set(r.id, p);
  }
  return m;
}
