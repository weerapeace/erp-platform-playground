/** อ่าน/เขียนสวิตช์พักแจ้งเตือน LINE รายกลุ่ม (server เท่านั้น) — กติกา/รูปแบบข้อมูลดู lib/line-group-pause */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { LINE_GROUP_PAUSE_KEY, activePauses, isLineGroupId, type LineGroupPause, type LineGroupPauseMap } from "@/lib/line-group-pause";

type Admin = ReturnType<typeof supabaseAdmin>;

/** กลุ่มที่พักอยู่ตอนนี้ — อ่านไม่ได้ = โยน error (ผู้เรียกตัดสินเอง) */
export async function loadGroupPauses(admin: Admin): Promise<LineGroupPauseMap> {
  const { data, error } = await admin.from("china_app_settings").select("sval").eq("skey", LINE_GROUP_PAUSE_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return activePauses((data as { sval?: unknown } | null)?.sval);
}

export async function saveGroupPauses(admin: Admin, map: LineGroupPauseMap): Promise<string | null> {
  const { error } = await admin.from("china_app_settings")
    .upsert({ skey: LINE_GROUP_PAUSE_KEY, sval: map, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  return error?.message ?? null;
}

/** ปลายทางนี้พักอยู่ไหม — คนรายตัว/อ่านไม่ได้ = ไม่พัก (แจ้งเตือนสำคัญกว่าการปิด) · ไม่จำค่า ปิดแล้วมีผลทันที */
export async function groupPaused(to: string): Promise<LineGroupPause | null> {
  if (!isLineGroupId(to)) return null;
  try { return (await loadGroupPauses(supabaseAdmin()))[to] ?? null; } catch { return null; }
}
