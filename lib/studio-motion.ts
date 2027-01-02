// 🎬 ทะเบียนเทมเพลตภาพขยับ (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02) — เพิ่มแบบใหม่: ใส่แถวที่นี่ + ตัววาดของแบบนั้นใน motion-tab.tsx
import { REVEAL_KEY } from "@/lib/studio-reveal";

export type MotionGroup = "reveal";
export const MOTION_GROUPS: { key: MotionGroup; th: string; en: string }[] = [{ key: "reveal", th: "เฉลยสินค้า", en: "Reveal" }];
export type MotionTemplate = { /** template_key ของงานที่บันทึก */ key: string; group: MotionGroup; th: string; en: string; photos: [number, number]; sizes: string[] };
export const MOTION_TEMPLATES: MotionTemplate[] = [
  { key: REVEAL_KEY, group: "reveal", th: "กำลังโหลด → เฉลย", en: "Loading, then reveal", photos: [3, 6], sizes: ["3:4", "9:16"] },
];
export const MOTION_KEYS = MOTION_TEMPLATES.map((x) => x.key);
export const motionTemplate = (key: string): MotionTemplate => MOTION_TEMPLATES.find((x) => x.key === key) ?? MOTION_TEMPLATES[0];
/** รหัสที่ใช้ผูกกับเทศกาล (ไม่ชนกับรหัสเทมเพลตรูป) */
export const motionCode = (key: string) => `motion:${key}`;
