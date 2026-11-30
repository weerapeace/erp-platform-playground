/**
 * คนไลน์ → บัญชี ERP (ของกลาง · server เท่านั้น) — ใช้กับทุกอย่างที่ "ทำงานใน ERP แทนคนนั้น" ผ่านไลน์
 *   ผู้ช่วยสั่งงานในแชต (lib/voice-line-server) · หน้าเล็ก "งานของฉัน" (lib/line-task-view-server)
 * กติกา (เช็กสดทุกครั้ง):
 *   - แอดมิน = บัญชีที่ผูกไลน์เอง + สิทธิ์ admin.users (lib/line-identity)
 *   - ผูกเองที่ /account/line (user_profiles.line_user_id) ยังใช้งานอยู่ = บัญชีนั้น
 *   - พนักงานที่ผูกบัตร QR / รหัส+เบอร์ (line_memberships) ต้อง HR ยืนยันแล้ว + มีบัญชี ERP (user_profiles.employee_id)
 *   - ลูกค้า / ถูกระงับ / ไม่รู้จัก = ไม่มีบัญชี
 * สิทธิ์ของบัญชี = loadUserAccess (lib/menu-pages-server) — ผู้เรียกเช็กเอง
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { resolveLineIdentity, type LineIdentity } from "@/lib/line-identity";

type Admin = ReturnType<typeof supabaseAdmin>;
export type LineErpUser = { userId: string; name: string };
const t = (v: unknown) => String(v ?? "").trim();

/** ตัวตนไลน์ (resolveLineIdentity แล้ว) → บัญชี ERP · ไม่มี = null · ฐานข้อมูลอ่านไม่ได้ = โยน error */
export async function lineErpUser(admin: Admin, id: LineIdentity): Promise<LineErpUser | null> {
  if (id.who === "admin") return { userId: id.userId, name: id.name };
  let q;
  if (id.who === "employee") {
    if (!id.hrConfirmed) return null;   // ผูกด้วยรหัส+เบอร์ที่ HR ยังไม่ยืนยัน = ยังไม่เชื่อว่าเป็นตัวจริง
    q = admin.from("user_profiles").select("id, display_name, username").eq("employee_id", id.employeeId).eq("active", true).limit(1);
  } else if (id.who === "unknown") {
    q = admin.from("user_profiles").select("id, display_name, username").eq("line_user_id", id.lineUserId).eq("active", true).limit(1);
  } else return null;
  const { data, error } = await q;
  if (error) throw new Error(`user_profiles: ${error.message}`);
  const u = (data?.[0] ?? null) as { id?: string; display_name?: string; username?: string } | null;
  return u?.id ? { userId: t(u.id), name: t(u.display_name) || t(u.username) || (id.who === "employee" ? id.name : "") } : null;
}

export type LineErpGate = "not_linked" | "wait_hr" | "blocked";
/** line userId → บัญชี ERP หรือเหตุผลที่ยังใช้ไม่ได้ (ภาษาคนอยู่ฝั่งหน้าจอ) */
export async function resolveLineErpUser(admin: Admin, lineUserId: string): Promise<{ ok: true; user: LineErpUser; identity: LineIdentity } | { ok: false; gate: LineErpGate }> {
  const identity = await resolveLineIdentity(admin, lineUserId);
  if (identity.who === "blocked") return { ok: false, gate: "blocked" };
  if (identity.who === "employee" && !identity.hrConfirmed) {
    // HR ยังไม่ยืนยันบัตร แต่ถ้าเจ้าตัวผูกบัญชีเองที่ /account/line แล้ว ก็ใช้บัญชีนั้นได้
    const own = await lineErpUser(admin, { who: "unknown", lineUserId });
    return own ? { ok: true, user: own, identity } : { ok: false, gate: "wait_hr" };
  }
  const user = await lineErpUser(admin, identity);
  return user ? { ok: true, user, identity } : { ok: false, gate: "not_linked" };
}
