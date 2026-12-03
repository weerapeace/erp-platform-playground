// พอร์ทัลลูกค้า — สิ่งที่โครงหน้า (app/a/portal-view.tsx) ส่งให้หน้าแต่ละส่วน
//   data   = ผลของ op "list" ของส่วนนั้น (โครงหน้าโหลด/จัดการ error/ด่านให้แล้ว)
//   call   = เรียกคำสั่งอื่นของส่วนเดียวกัน (เช่น ใส่ตะกร้า) → คืน data ของคำสั่งนั้น · ผิดพลาด = throw Error(ข้อความภาษาคน)
//   reload = โหลด list ใหม่ · readOnly = โหมดดูแทน (แอดมิน/พนักงาน) ห้ามโชว์ปุ่มทำรายการ
import type { PortalHead } from "@/lib/customer-portal";

export type PortalSectionProps = {
  data: unknown;
  head: PortalHead;
  readOnly: boolean;
  call: (op: string, body?: Record<string, unknown>) => Promise<unknown>;
  reload: () => void;
};

/** ส่วนที่ยังไม่ได้ทำ ตอบ { ready: false } */
export const isNotReady = (d: unknown): boolean => !!d && typeof d === "object" && (d as { ready?: unknown }).ready === false;
