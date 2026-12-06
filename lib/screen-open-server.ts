/**
 * 🖥️ ส่งคำสั่ง "เปิดหน้าบนจอ" ไปแท็บ ERP ของผู้ใช้ (ดูภาพรวม lib/screen-open)
 *   ยิง Supabase Realtime Broadcast (REST) ด้วย service key → ห้อง private screen:<user id>
 *   ไม่มีแท็บเปิดอยู่ = ไม่มีใครรับ (ไม่ error) → ผู้เรียกต้องให้ลิงก์ผู้ใช้กดเองด้วยเสมอ
 */
import { SCREEN_EVENT, SCREEN_TOPIC, safeInternalPath, type ScreenOpenPayload } from "@/lib/screen-open";

export async function sendScreenOpen(userId: string, path: string, label: string, by: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const safe = safeInternalPath(path);
  if (!safe) return { ok: false, error: "path ไม่ใช่หน้าภายใน ERP" };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ok: false, error: "ยังไม่ได้ตั้งค่า Supabase" };
  const payload: ScreenOpenPayload = { path: safe, label: label.slice(0, 120), by: by.slice(0, 60), at: Date.now(), id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: SCREEN_TOPIC(userId), event: SCREEN_EVENT, payload, private: true }] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, error: `realtime ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ส่งไม่สำเร็จ" };
  }
}
