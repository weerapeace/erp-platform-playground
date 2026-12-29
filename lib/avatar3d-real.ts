/**
 * โหมด "3D สมจริง" ในหน้าแต่งตัวละคร — ทะเบียนไฟล์โมเดล + สิทธิ์ (ใช้ทั้งหน้าจอ/API/เทสต์) · docs/avatar-3d.md
 *   เปิดให้เป็นรายคน: ต้องมีแถว grant ใน erp_user_permissions ของคนนั้นตรง ๆ (แอดมินก็ไม่เห็นเองอัตโนมัติ)
 *   ไฟล์โมเดลอยู่ใน R2 ไม่ได้อยู่ใน public/ (คนไม่มีสิทธิ์โหลดไม่ได้) · รุ่นใหม่ = ส่งไฟล์ใหม่ด้วย scripts/char3d-upload.mjs แล้วแก้ค่าข้างล่าง
 */
export const REAL3D_PERM = "avatar3d.real" as const;
/** ขอไฟล์ทีละก้อน (ใต้เพดานขนาดตอบกลับของ Vercel ~4.5 MB) */
export const REAL3D_PART = 4 * 1024 * 1024;
export const REAL3D_KIT = { key: "adult-doll", version: "b6f6cb6ebbcb", bytes: 13950736 };
export const real3dFileKey = (): string => `char3d/${REAL3D_KIT.key}/${REAL3D_KIT.version}.bin`;
export const real3dParts = (): number => Math.ceil(REAL3D_KIT.bytes / REAL3D_PART);
/** รหัสของ "ตัวที่แต่งอยู่" ในโหมดนี้ (คนละ 1 ตัว) */
export const REAL3D_NOW_ID = "real-now";
