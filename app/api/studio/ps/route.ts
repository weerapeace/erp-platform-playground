/**
 * 🎨 Creative Studio รอบ 4 — คิวของแผง Photoshop "ISG Studio"
 * GET /api/studio/ps          → { data: PsJob[], me: { id, name }, can: { edit } }  งานที่ยังไม่จบ ที่ฉันส่ง
 *     ?all=1                  → งานที่ยังไม่จบของทั้งทีม
 * แผงล็อกอินผ่านหน้าเชื่อมบัญชีโปรแกรม (/desktop-link) แล้วส่ง Bearer token มาเหมือนหน้าเว็บ
 * สิทธิ์ studio.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW } from "@/lib/creative-studio";
import { loadPsJobs } from "@/lib/creative-studio-server";
import { reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const admin = supabaseAdmin();
  let me: { id: string | null; name: string | null } = { id: null, name: null };
  try {
    const u = (await supabaseFromRequest(request).auth.getUser()).data.user;
    if (u) {
      const { data: p } = await admin.from("user_profiles").select("display_name, username").eq("id", u.id).maybeSingle();
      const prof = p as { display_name: string | null; username: string | null } | null;
      me = { id: u.id, name: prof?.display_name || prof?.username || u.email || null };
    }
  } catch { /* */ }
  const all = new URL(request.url).searchParams.get("all") === "1";
  try {
    const [data, edit] = await Promise.all([
      loadPsJobs(admin, { queue: true, mine: all ? null : me.id ?? "00000000-0000-0000-0000-000000000000" }),
      apiCan(request, STUDIO_EDIT),
    ]);
    return NextResponse.json({ data, me, can: { edit }, error: null });
  } catch (e) { return NextResponse.json({ data: null, error: friendlyDbError((e as Error).message, reqLang(request)) }, { status: 500 }); }
}
