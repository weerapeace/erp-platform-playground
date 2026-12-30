/**
 * /api/avatar-3d/around — ภาพรอบตัว 12 มุมของตัวละคร 3D ที่ฉันแต่ง (ใช้เป็นตัวฉันในผังโกดัง 3D · docs/warehouse-layout-3d.md)
 *   GET           { linked, sig }  บัญชีผูกพนักงานไหม · ภาพที่เก็บไว้ถ่ายจากหน้าตาไหน
 *   POST (form)   pic (webp/png แถว 12 มุม) + sig   → เก็บ ui_config "wh_person_pic:<employee_id>" (แยกคนละแถว ไม่เขียนทับกัน)
 *   แก้ได้เฉพาะของตัวเอง (พนักงานที่ผูกกับบัญชีที่ล็อกอิน) · การแก้ตัวละครจดประวัติอยู่แล้วที่ตัวแต่ง จึงจดแค่ครั้งแรกที่มีภาพ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn } from "@/lib/api-auth";
import { reqT } from "@/lib/lang-server";
import { writeAudit } from "@/lib/audit";
import { r2MoveToTrash, r2PutObject } from "@/lib/r2";
import { isPersonPicKey, PERSON_PIC_PREFIX } from "@/lib/warehouse-people";

export const dynamic = "force-dynamic";
const err = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function me(request: NextRequest) {
  const t = reqT(request), gate = requireSignedIn(request); if (gate) return { res: gate };
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return { res: err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401) };
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("user_profiles").select("employee_id").eq("id", user.id).maybeSingle();
  if (error) return { res: err(t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load"), 500) };
  const emp = (data?.employee_id as string | null) ?? null;
  if (!emp) return { user, admin, emp: null, saved: null };
  const { data: row } = await admin.from("ui_config").select("value").eq("key", PERSON_PIC_PREFIX + emp).maybeSingle();
  const v = (row?.value ?? null) as { key?: unknown; sig?: unknown } | null;
  return { user, admin, emp, saved: v && isPersonPicKey(v.key) ? { key: v.key, sig: String(v.sig ?? "") } : null };
}

export async function GET(request: NextRequest) {
  const m = await me(request); if (m.res) return m.res;
  return NextResponse.json({ data: { linked: !!m.emp, sig: m.saved?.sig ?? null }, error: null });
}

export async function POST(request: NextRequest) {
  const t = reqT(request), m = await me(request); if (m.res) return m.res;
  if (!m.emp) return err(t("บัญชีนี้ยังไม่ได้ผูกกับพนักงาน", "This account isn't linked to an employee"), 409);
  const fd = await request.formData().catch(() => null), f = fd?.get("pic"), sig = String(fd?.get("sig") ?? "").slice(0, 40);
  if (!(f instanceof File) || !f.size || f.size > 1024 * 1024 || !sig) return err(t("รูปไม่ถูกต้องหรือใหญ่เกินไป", "The picture is invalid or too large"));
  const b = new Uint8Array(await f.arrayBuffer()), head = String.fromCharCode(...b.subarray(0, 12));
  const type = b[0] === 0x89 && head.slice(1, 4) === "PNG" ? "png" : head.startsWith("RIFF") && head.endsWith("WEBP") ? "webp" : null;
  if (!type) return err(t("รูปไม่ถูกต้อง", "Invalid picture"));
  const key = `avatars/3d-around-${crypto.randomUUID()}.${type}`;
  try { await r2PutObject(key, b, `image/${type}`); } catch { return err(t("ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't upload the picture. Try again."), 502); }
  const { error } = await m.admin.from("ui_config").upsert({ key: PERSON_PIC_PREFIX + m.emp, value: { key, sig }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) { await r2MoveToTrash(key).catch(() => null); return err(t("บันทึกไม่สำเร็จ", "Couldn't save"), 500); }
  if (m.saved) await r2MoveToTrash(m.saved.key).catch(() => null);
  else await writeAudit(m.admin, { action: "create", entityType: "wh_people_look", entityId: m.emp, actorId: m.user.id, actorName: m.user.email ?? null, metadata: { what: "own_3d_character" } });
  return NextResponse.json({ data: { sig }, error: null });
}
