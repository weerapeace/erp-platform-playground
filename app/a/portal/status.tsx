"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "สถานะงาน" · หลังบ้าน lib/customer-portal/status-server.ts
// รอบฐาน: ใช้รายการใบสั่งขายแบบเดียวกับหน้าเล็กเดิม (OrdersPage) — session ส่วนสถานะเติมตัวกรอง/รอวัตถุดิบต่อ
import type { CustomerOrder } from "@/lib/line-customer-view";
import { OrdersPage } from "../customer-view";
import { ComingSoon } from "./coming-soon";
import { isNotReady, type PortalSectionProps } from "./types";

export function StatusSection({ data }: PortalSectionProps) {
  if (isNotReady(data)) return <ComingSoon icon="truck" label="สถานะงาน" />;
  const orders = ((data as { orders?: CustomerOrder[] })?.orders) ?? [];
  return <OrdersPage orders={orders} />;
}
