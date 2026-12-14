/**
 * เรียกฟังก์ชันฐานข้อมูลที่เช็กสิทธิ์ด้วย erp_can() "ในนามผู้ใช้" จากฝั่งเซิร์ฟเวอร์ (ไม่มีคุกกี้ล็อกอิน — เช่น ประตู Claude / MCP)
 *   ผ่าน erp_rpc_as_user (supabase/migrations/202701030900_rpc_as_user.sql) — เรียกได้เฉพาะ service role · เฉพาะฟังก์ชันในรายการที่อนุญาต
 *   ผู้ใช้ไม่มีสิทธิ์อะไร → ฟังก์ชันปฏิเสธเหมือนตอนกดบนเว็บ
 * ใช้ที่: lib/mcp/erp-doc-tools-server (ใบเสนอราคา) · lib/automation-chain-server (กฎ "ทำให้เลย" ในนามคนตั้งกฎ) · เพิ่มฟังก์ชันใหม่ = แก้รายการทั้งใน SQL และ AS_USER_FNS
 * ห้ามใช้: ฝั่งหน้าเว็บ (ใช้ supabaseFromRequest ตามปกติ) · ห้ามส่ง userId ที่ไม่ได้มาจากตัวตนที่ตรวจแล้ว
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
export const AS_USER_FNS = ["erp_playground_quote_create", "erp_playground_quote_update", "erp_playground_quote_transition", "erp_playground_so_transition", "erp_playground_delivery_note_transition", "erp_playground_billing_note_transition", "erp_playground_delivery_note_create"] as const;
export type AsUserFn = (typeof AS_USER_FNS)[number];

export function rpcAsUser(admin: Admin, userId: string) {
  return (fn: AsUserFn, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> =>
    admin.rpc("erp_rpc_as_user", { p_user: userId, p_fn: fn, p_args: args });
}
