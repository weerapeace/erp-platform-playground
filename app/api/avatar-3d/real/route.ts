/**
 * /api/avatar-3d/real — โหมด "3D สมจริง" (เปิดให้เป็นรายคน · lib/avatar3d-real)
 *   GET                      { on } เปิดให้คนที่ล็อกอินไหม (หน้าแต่งตัวละครใช้ตัดสินว่าโชว์ปุ่ม)
 *   GET ?v=<รุ่น>&part=<0…>   ไฟล์โมเดลทีละก้อน · ชื่อไฟล์มาจากทะเบียนในโค้ดเท่านั้น
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn } from "@/lib/api-auth";
import { reqT } from "@/lib/lang-server";
import { r2GetRange } from "@/lib/r2";
import { REAL3D_KIT, REAL3D_PART, real3dFileKey, real3dParts } from "@/lib/avatar3d-real";
import { canReal3d } from "@/lib/avatar3d-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const err = (error: string, status: number) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<Response> {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return gate;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401);
  const on = await canReal3d(supabaseAdmin(), user.id), q = request.nextUrl.searchParams;
  if (!q.has("part")) return NextResponse.json({ data: { on }, error: null });
  if (!on) return err(t("ยังไม่ได้เปิดโหมดนี้ให้คุณ", "This mode is not open for you"), 403);
  if (q.get("v") !== REAL3D_KIT.version) return err(t("มีรุ่นใหม่แล้ว รีเฟรชหน้านี้ก่อน", "There is a newer version. Please refresh this page."), 409);
  const raw = q.get("part") ?? "", part = /^\d{1,2}$/.test(raw) ? Number(raw) : -1;
  if (part < 0 || part >= real3dParts()) return err(t("ไม่พบไฟล์ตัวละคร", "Character file not found"), 404);
  const start = part * REAL3D_PART, end = Math.min(REAL3D_KIT.bytes, start + REAL3D_PART) - 1;
  try {
    const r = await r2GetRange(real3dFileKey(), start, end);
    if (!r || r.status !== "ok" || r.start !== start || r.end !== end) return err(t("ไม่พบไฟล์ตัวละคร", "Character file not found"), 404);
    const buf = await new Response(r.body).arrayBuffer();
    return new NextResponse(buf, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(buf.byteLength), "Cache-Control": "private, no-store" } });
  } catch { return err(t("โหลดไฟล์ตัวละครไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the character file. Try again."), 502); }
}
