/**
 * 🖥️ ส่งคำสั่ง "เปิดหน้าบนจอ" ไปแท็บ ERP ของผู้ใช้ (ดูภาพรวม lib/screen-open)
 *   ยิง Supabase Realtime Broadcast (REST) ด้วย service key → ห้อง private screen:<user id>
 *   ไม่มีแท็บเปิดอยู่ = ไม่มีใครรับ (ไม่ error) → ผู้เรียกต้องให้ลิงก์ผู้ใช้กดเองด้วยเสมอ
 */
import { SCREEN_EVENT, SCREEN_TOPIC, safeInternalPath, type ScreenOpenPayload } from "@/lib/screen-open";
import { realtimeBroadcast } from "@/lib/realtime-broadcast-server";

export async function sendScreenOpen(userId: string, path: string, label: string, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const safe = safeInternalPath(path);
  if (!safe) return { ok: false, error: "path ไม่ใช่หน้าภายใน ERP" };
  const payload: ScreenOpenPayload = { path: safe, label: label.slice(0, 120), by: by.slice(0, 60), at: Date.now(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  return realtimeBroadcast([{ topic: SCREEN_TOPIC(userId), event: SCREEN_EVENT, payload: payload as unknown as Record<string, unknown>, private: true }]);
}
