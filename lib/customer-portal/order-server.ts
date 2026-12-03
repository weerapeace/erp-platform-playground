/**
 * พอร์ทัลลูกค้า — ส่วน "สั่งของ (ข้อ 1 ตะกร้า→ใบสั่งรอพนักงานยืนยัน · ข้อ 2 สั่งซ้ำ)" (หลังบ้าน) · หน้า app/a/portal/order.tsx · กติกาตัวจัดการ: lib/customer-portal/types.ts
 * ยังไม่ได้ทำ — session ของส่วนนี้เติมต่อ (แก้แค่ไฟล์ของส่วนนี้)
 */
import { PORTAL_NOT_READY, type PortalHandler } from "./types";
import { PortalUserError } from "@/lib/customer-portal";

export const orderHandler: PortalHandler = async (_admin, _ctx, op) => {
  if (op === "list") return PORTAL_NOT_READY;
  throw new PortalUserError("ยังไม่เปิดให้ใช้ส่วนนี้");
};
