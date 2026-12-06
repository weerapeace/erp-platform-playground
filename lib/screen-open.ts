/**
 * 🖥️ "เปิดหน้าบนจอ" — ผู้ช่วย (Claude / Codex / ChatGPT) สั่งให้แท็บ ERP ที่ผู้ใช้เปิดค้างไว้ไปหน้าที่ต้องการ
 *   ส่ง = lib/screen-open-server (เซิร์ฟเวอร์ ยิง Supabase Realtime Broadcast ห้อง private "screen:<user id>")
 *   รับ = components/screen-open-listener (อยู่ใน app/layout ทุกหน้า) — ห้องนี้ฟังได้เฉพาะเจ้าของบัญชี (RLS realtime.messages)
 *   เจ้าของเลือกแบบ A (2026-12-06): แท็บเปลี่ยนหน้าให้เอง · ถ้ากำลังกรอกฟอร์ม/เปิดป๊อปค้าง → ขึ้นปุ่มถามก่อน
 * pure — ใช้ได้ทั้งสองฝั่ง
 */

export const SCREEN_TOPIC = (userId: string) => `screen:${userId}`;
export const SCREEN_EVENT = "open";

export type ScreenOpenPayload = { path: string; label: string; by: string; at: number; id: string };

/** รับเฉพาะ path ภายใน ERP (กันถูกสั่งให้ไปเว็บอื่น) — ไม่ผ่าน = null */
export function safeInternalPath(p: unknown): string | null {
  const s = String(p ?? "").trim();
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\")) return null;
  if (/^\/(api|auth|_next)\b/.test(s)) return null;
  if (s.length > 500) return null;
  return s;
}
