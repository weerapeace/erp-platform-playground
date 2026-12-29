/**
 * /api/avatar-3d — ตัวละคร 3D ของฉัน เก็บกับบัญชี (ตาราง avatar3d_items · ตรรกะ lib/avatar3d + lib/avatar3d-server)
 *   GET              { items, used, photo, user_id } ของคนที่ล็อกอินเท่านั้น · ยังไม่มีตาราง = { off: true } (หน้า 3D เก็บในเครื่องตามเดิม)
 *   GET ?photo=1     แค่รูปโปรไฟล์ 3D ที่ใช้อยู่ (การ์ดในหน้าโปรไฟล์)
 *   GET ?real=1      ของโหมด "3D สมจริง" (เฉพาะคนที่เปิดให้ · lib/avatar3d-real) — ปกติไม่ส่งของโหมดนี้ให้ตุ๊กตา 3D
 *   PUT { items }    บันทึก/ลบ (deleted: true)/เอาคืน (deleted: false) ทีละไม่เกิน 40 ชิ้น → ผลรายชิ้น: rev ใหม่ · conflict (อีกเครื่องแก้ไปแล้ว) · error
 *   ไฟล์ของชิ้นที่นำเข้า = /api/avatar-3d/file · รูปโปรไฟล์ = /api/avatar-3d/photo
 *   ลบ = ถังขยะ 30 วัน · ทุกการแก้ลงประวัติ (audit_logs)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn } from "@/lib/api-auth";
import { reqT } from "@/lib/lang-server";
import { A3D_TOTAL_MAX, activeAvatar3d } from "@/lib/avatar3d";
import { canReal3d, listItems, putItems } from "@/lib/avatar3d-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest) {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return gate;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401);
  const admin = supabaseAdmin();
  // การ์ดโปรไฟล์ถามแค่ "ใช้รูป 3D อยู่ไหม" (ไม่ต้องขนตัวละครทั้งหมด)
  if (request.nextUrl.searchParams.get("photo")) {
    const { data, error } = await admin.from("user_profiles").select("avatar_url,avatar_3d").eq("id", user.id).maybeSingle();
    const p = (data ?? {}) as { avatar_url?: string | null; avatar_3d?: unknown };
    return NextResponse.json({ data: { off: !!error, photo: error ? null : activeAvatar3d(p.avatar_3d, p.avatar_url) }, error: null });
  }
  if (request.nextUrl.searchParams.get("real")) {
    if (!(await canReal3d(admin, user.id))) return err(t("ยังไม่ได้เปิดโหมดนี้ให้คุณ", "This mode is not open for you"), 403);
    const mine = await listItems(admin, user.id, true);
    if ("error" in mine) return err(mine.error, 500);
    return NextResponse.json({ data: mine.off ? { off: true } : { items: mine.items }, error: null });
  }
  const [list, prof] = await Promise.all([
    listItems(admin, user.id),
    admin.from("user_profiles").select("avatar_url,avatar_3d").eq("id", user.id).maybeSingle(),
  ]);
  if ("error" in list) return err(list.error, 500);
  if (list.off || prof.error) return NextResponse.json({ data: { off: true, user_id: user.id }, error: null });
  const p = (prof.data ?? {}) as { avatar_url?: string | null; avatar_3d?: unknown };
  return NextResponse.json({ data: { items: list.items, used: list.used, max: A3D_TOTAL_MAX, user_id: user.id, photo: activeAvatar3d(p.avatar_3d, p.avatar_url) }, error: null });
}

export async function PUT(request: NextRequest) {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return gate;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401);
  const body = (await request.json().catch(() => null)) as { items?: unknown } | null;
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 40) return err(t("ข้อมูลไม่ถูกต้อง", "Invalid data"));
  const admin = supabaseAdmin();
  if (body.items.some((x) => (x as { kind?: unknown } | null)?.kind === "real") && !(await canReal3d(admin, user.id))) return err(t("ยังไม่ได้เปิดโหมดนี้ให้คุณ", "This mode is not open for you"), 403);
  const results = await putItems(admin, { id: user.id, name: user.email ?? null }, body.items);
  return NextResponse.json({ data: { results }, error: null });
}
