/**
 * พอร์ทัลลูกค้า — ชนิดตัวจัดการของแต่ละส่วน (ใช้ร่วมทุกไฟล์ใน lib/customer-portal/)
 * ตัวจัดการ 1 ส่วน = (admin, ctx, op, body) → ข้อมูลที่ลูกค้าเห็นได้
 *   - ctx มาจาก server เท่านั้น (ร้าน/แบรนด์ตรวจแล้ว) — ห้ามเชื่อรหัสร้าน/แบรนด์ใน body
 *   - กรองด้วย ctx.partnerId / ctx.brandIds ทุกครั้ง · ส่งออกเฉพาะช่องที่ลูกค้าเห็นได้ (ผลลัพธ์ผ่าน assertCustomerSafe อีกชั้น)
 *   - op อ่าน = ขึ้นต้น list/get/view/load/search (ลงประวัติให้อัตโนมัติ) · op แก้ = ตั้งชื่ออื่น + ลงประวัติเองด้วย portalAudit + changes: auditDiff
 *   - ข้อผิดพลาดที่บอกลูกค้าได้ → throw new PortalUserError("ข้อความภาษาคน")
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { PortalCtx } from "@/lib/customer-portal";

export type PortalAdmin = ReturnType<typeof supabaseAdmin>;
export type PortalHandler = (admin: PortalAdmin, ctx: PortalCtx, op: string, body: Record<string, unknown>) => Promise<unknown>;

/** ส่วนที่ยังไม่ได้ทำ — หน้าเว็บโชว์ "กำลังเปิดให้ใช้" */
export const PORTAL_NOT_READY = { ready: false as const };
