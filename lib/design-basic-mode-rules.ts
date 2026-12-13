/**
 * 🧩 กติกาโหมดง่ายของดีไซน์แดชบอร์ด (ไม่มี React — เทสต์ได้) · ตัวใช้งาน = lib/design-basic-mode.ts
 *   ยังไม่เคยเลือกเอง → ตำแหน่ง "พนักงาน" (staff) เริ่มที่โหมดง่าย · ตำแหน่งอื่นเริ่มที่โหมดเต็ม (เจ้าของเลือก 2026-12-11 ข้อ B)
 */
export function defaultBasicForRole(role: string | null | undefined): boolean {
  return role === "staff";
}

/** เลือกเองแล้ว (true/false) = ใช้ค่านั้น · ยังไม่เลือก (null/undefined) = ตามตำแหน่ง */
export function resolveBasicMode(pref: boolean | null | undefined, role: string | null | undefined): boolean {
  return typeof pref === "boolean" ? pref : defaultBasicForRole(role);
}

/** บังคับโหมดง่าย (สลับไปโหมดเต็มไม่ได้): มีสิทธิ์ design.basic_only (แอดมินติ๊กให้ตำแหน่ง/รายคน) · แอดมินไม่ถูกบังคับเสมอ
 *  ต้องรอสิทธิ์จริงจากฐานข้อมูลโหลดเสร็จก่อน (permsReady) — กันกระพริบ/บังคับผิดคน (เจ้าของสั่ง 2026-12-13) */
export function isBasicForced(role: string | null | undefined, permsReady: boolean, hasBasicOnly: boolean): boolean {
  return role !== "admin" && permsReady && hasBasicOnly;
}
