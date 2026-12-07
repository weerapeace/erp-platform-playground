/**
 * 📡 ยิง Supabase Realtime Broadcast จากเซิร์ฟเวอร์ (REST + service key) — ของกลาง
 *   ใช้ที่: lib/screen-open-server (เปิดหน้าบนจอผู้ใช้ · ห้อง private) · lib/tv-dashboard-server (คำสั่งสดถึงทีวี · ห้อง public ชื่อลับ)
 *   ไม่มีใครฟังอยู่ = ไม่ error (ส่งแล้วหายไป) → ผู้เรียกต้องมีทางสำรองเสมอ
 */
export type BroadcastMessage = { topic: string; event: string; payload: Record<string, unknown>; private?: boolean };

export async function realtimeBroadcast(messages: BroadcastMessage[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ok: false, error: "ยังไม่ได้ตั้งค่า Supabase" };
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.map((m) => ({ ...m, private: m.private === true })) }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, error: `realtime ${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "ส่งไม่สำเร็จ" };
  }
}
