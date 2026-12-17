/**
 * 🎨 หน้าตาปุ่มเมนูบนหน้าแรกแอปพนักงาน (ไฟล์ pure ห้ามใส่ "use client" — API / เทสต์ import ได้)
 * เจ้าของเลือกแบบ A "กล่องสี" จาก widget 2026-12-17 · docs/staff-apps.md §หน้าตาปุ่ม
 *
 *   สีปุ่ม (color)   = แอดมินตั้งรายปุ่มในตัวช่วยสร้างแอป (StaffAppMenu.color → app_overrides[appKey].color)
 *                      ไม่ตั้ง = สีประจำปุ่มจากจานสี (คิดจาก id เมนู → เรียงปุ่มใหม่สีไม่เปลี่ยน)
 *   ท่าตอนชี้ (hover) = เด้ง · ส่าย · หมุน · เต้นตุบ · ไม่ตั้ง = เด้ง
 *   ไอคอนเฉพาะแอป (icon) = เลือกจากตัวเลือกไอคอนกลาง (รวมไอคอนขยับ a:u-*) · ไม่ตั้ง = ไอคอนเมนูกลาง
 * ใช้ที่: components/staff-app-home (หน้าแรก) · components/staff-app-builder (ตั้งค่า + ตัวอย่าง)
 */

export const HOVER_ANIMS = ["bounce", "wiggle", "spin", "pulse"] as const;
export type HoverAnim = (typeof HOVER_ANIMS)[number];
export const HOVER_ANIM_LABEL: Record<HoverAnim, [string, string]> = {
  bounce: ["เด้ง", "Bounce"],
  wiggle: ["ส่าย", "Wiggle"],
  spin: ["หมุน", "Spin"],
  pulse: ["เต้นตุบ", "Pulse"],
};
export const DEFAULT_HOVER: HoverAnim = "bounce";

/** จานสีปุ่ม (สีเข้มพอให้ไอคอนขาวอ่านชัด) */
export const ITEM_COLORS = ["#0891b2", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#d97706", "#16a34a", "#475569"] as const;

const COLOR = /^#[0-9a-fA-F]{6}$/;

export function cleanColor(v: unknown): string | undefined {
  const s = String(v ?? "").trim();
  return COLOR.test(s) ? s.toLowerCase() : undefined;
}
export function cleanHover(v: unknown): HoverAnim | undefined {
  return typeof v === "string" && (HOVER_ANIMS as readonly string[]).includes(v) ? (v as HoverAnim) : undefined;
}

/** สีประจำปุ่มเมื่อแอดมินไม่ได้ตั้ง — คงที่ต่อเมนู (hash ของ id) */
export function defaultItemColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ITEM_COLORS[h % ITEM_COLORS.length];
}

/** สีที่ใช้จริง: ตั้งเอง > สีประจำปุ่ม */
export function itemColor(it: { id: string; color?: string | null }): string {
  return cleanColor(it.color) ?? defaultItemColor(it.id);
}

/** ไอคอนบนกล่องสี ต้องเป็นสีขาว → ตัดสีที่ฝังมากับไอคอนเส้น ("i:box#2563eb" → "i:box") */
export function iconOnColor(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.startsWith("i:") ? value.replace(/#[0-9a-fA-F]{6}$/, "") : value;
}

/** ตัวเลขงานค้างเพิ่มขึ้นจากที่เห็นครั้งก่อนไหม (ไว้ให้ป้ายตัวเลขเด้งเตือน) · ไม่เคยเห็น = นับว่าใหม่ถ้ามีงาน */
export function badgeGrew(prev: number | null | undefined, now: number | null | undefined): boolean {
  const n = Number(now) || 0;
  if (n <= 0) return false;
  return prev == null ? true : n > (Number(prev) || 0);
}
