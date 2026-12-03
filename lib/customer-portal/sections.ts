/**
 * พอร์ทัลลูกค้า — ทะเบียนตัวจัดการต่อส่วน (ไฟล์นี้ไม่ต้องแก้เมื่อเติมส่วน — แก้ที่ <section>-server.ts ของส่วนนั้น)
 */
import type { PortalSection } from "@/lib/customer-portal";
import type { PortalHandler } from "./types";
import { statusHandler } from "./status-server";
import { orderHandler } from "./order-server";
import { imagesHandler } from "./images-server";
import { samplesHandler } from "./samples-server";
import { billsHandler } from "./bills-server";

export const PORTAL_HANDLERS: Record<PortalSection, PortalHandler> = {
  status: statusHandler, order: orderHandler, images: imagesHandler, samples: samplesHandler, bills: billsHandler,
};
