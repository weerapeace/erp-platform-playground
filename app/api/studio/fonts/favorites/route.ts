/**
 * คลังฟอนต์แบบใหม่ (Vector Editor R-D) — ฟอนต์โปรดต่อคน (ต่อตระกูล)
 * POST /api/studio/fonts/favorites { family, on } → { data: string[] (กุญแจตระกูลที่โปรดทั้งหมดของฉัน) }
 * สิทธิ์ดูคลังฟอนต์ (studio.view หรือ vector.view) · ค่าส่วนตัวของผู้ใช้ ไม่ลง audit (ไม่กระทบข้อมูลคนอื่น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { FONT_FAVORITES_TABLE, guardFontAccess, loadFontFavorites } from "@/lib/brand-fonts-server";
import { familyKey } from "@/lib/font-family";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardFontAccess(request, "view"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return bad("กรุณาเข้าสู่ระบบ", 401);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const key = familyKey(String(body.family ?? ""));
  if (!key) return bad("ไม่ระบุฟอนต์");
  const admin = supabaseAdmin();
  const { error } = body.on === false
    ? await admin.from(FONT_FAVORITES_TABLE).delete().eq("user_id", user.id).eq("family_key", key)
    : await admin.from(FONT_FAVORITES_TABLE).upsert({ user_id: user.id, family_key: key }, { onConflict: "user_id,family_key" });
  if (error) return bad("บันทึกฟอนต์โปรดไม่สำเร็จ", 500);
  return NextResponse.json({ data: await loadFontFavorites(admin, user.id), error: null });
}
