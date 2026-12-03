"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "samples" · หลังบ้าน lib/customer-portal/samples-server.ts · props ดู ./types.ts
// ยังไม่ได้ทำ — session ของส่วนนี้เติมต่อ (แก้แค่ไฟล์ของส่วนนี้)
import { PORTAL_SECTION_META } from "@/lib/customer-portal";
import { ComingSoon } from "./coming-soon";
import type { PortalSectionProps } from "./types";

export function SamplesSection(_props: PortalSectionProps) {
  const m = PORTAL_SECTION_META.samples;
  return <ComingSoon icon={m.icon} label={m.label} />;
}
