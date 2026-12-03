/**
 * พอร์ทัลลูกค้า — ส่วน "สถานะงาน" (หลังบ้าน) · หน้า app/a/portal/status.tsx
 * รอบฐาน: ใช้ customerOrders เดิม (ใบสั่งขายของร้าน + ขั้นงานต่อรายการ ไม่มีราคา) — session ส่วนสถานะเติม "รอวัตถุดิบ"/ตัวกรองต่อ
 */
import { customerOrders } from "@/lib/line-customer-view-server";
import { PortalUserError } from "@/lib/customer-portal";
import type { PortalHandler } from "./types";

export const statusHandler: PortalHandler = async (admin, ctx, op) => {
  if (op === "list") return { ready: true, orders: await customerOrders(admin, ctx.partnerId) };
  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
