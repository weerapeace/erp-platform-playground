/**
 * จุดจ่ายงาน (เครื่องกลางที่พนักงานจ่ายงานเหมาให้ตัวเอง) — ฝั่งเซิร์ฟเวอร์
 *   แอดมินผูกเครื่องที่ /master/piecework-dispatch → แท็บ "รอยืนยัน" → ปุ่ม "เครื่องจุดจ่ายงาน" ได้ลิงก์ /station?k=<โทเคน> (โชว์ครั้งเดียว)
 *   โทเคนเก็บแบบ hash (แบบเดียวกับทีวีโรงงาน lib/tv-dashboard-server แต่คนละเกลือ — โทเคนทีวีใช้ที่นี่ไม่ได้ และกลับกัน)
 *   สิทธิ์ของโทเคน: อ่านใบงาน/รายชื่อช่าง/รายชื่องาน + บันทึกแถว 'awaiting_confirm' เท่านั้น (ไม่เห็นราคา/เงิน · แก้/ลบไม่ได้)
 *   ยกเลิกเครื่อง = ใช้ไม่ได้ทันที
 */
import { createHash, randomBytes } from "crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
export const hashStationToken = (t: string) => createHash("sha256").update(`station|${t}`).digest("hex");
export const newStationToken = () => randomBytes(24).toString("base64url");
export type DispatchStation = { id: string; name: string; token_hint: string | null; last_seen_at: string | null; last_agent: string | null; revoked_at: string | null; deleted_at: string | null; created_at: string };
export const STATION_COLS = "id, name, token_hint, last_seen_at, last_agent, revoked_at, deleted_at, created_at";

export async function stationByToken(admin: Admin, token: string): Promise<{ station: DispatchStation | null; state: "ok" | "revoked" | "unknown" }> {
  if (!token || token.length < 20 || token.length > 100) return { station: null, state: "unknown" };
  const { data } = await admin.from("erp_dispatch_stations").select(STATION_COLS).eq("token_hash", hashStationToken(token)).maybeSingle();
  if (!data) return { station: null, state: "unknown" };
  const s = data as DispatchStation;
  if (s.revoked_at || s.deleted_at) return { station: null, state: "revoked" };
  return { station: s, state: "ok" };
}

export async function touchStation(admin: Admin, s: DispatchStation, agent: string | null) {
  const last = s.last_seen_at ? Date.parse(s.last_seen_at) : 0;
  if (Date.now() - last < 60_000) return;   // จดทุก ~1 นาทีพอ
  await admin.from("erp_dispatch_stations").update({ last_seen_at: new Date().toISOString(), last_agent: (agent ?? "").slice(0, 200) }).eq("id", s.id);
}
