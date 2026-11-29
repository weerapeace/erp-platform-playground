/**
 * GET /api/global-search?q=&scope= — ค้นหารวม (ช่องค้นหาบนสุด + ผู้ช่วยเสียง)
 * ตัวค้นจริงอยู่ที่ lib/global-search-server (ของกลาง · ผู้ช่วยสั่งงานผ่าน LINE ใช้ตัวเดียวกัน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { getSearchScope } from "@/lib/search-scopes";
import { loadMyAccess, type CanFn } from "@/lib/menu-pages-server";
import { globalSearch, type GlobalSearchResponse } from "@/lib/global-search-server";

export type { SearchEntity, SearchHit, GlobalSearchResponse } from "@/lib/global-search-server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  // ?scope=payroll → ค้นเฉพาะของแอปนั้น (ทะเบียน lib/search-scopes) · ไม่ส่ง/ไม่รู้จัก = ค้นรวมทุกโมดูล
  const scope = getSearchScope(searchParams.get("scope"));

  if (!q) return NextResponse.json({ data: [], error: null } satisfies GlobalSearchResponse);

  const sb = supabaseFromRequest(request);
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ data: [], error: "กรุณาเข้าสู่ระบบ" } satisfies GlobalSearchResponse, { status: 401 });

  const access = await loadMyAccess(sb, auth.user.id).catch((): { can: CanFn } => ({ can: (k) => !k }));
  const hits = await globalSearch(q, access.can, scope);
  return NextResponse.json({ data: hits, error: null } satisfies GlobalSearchResponse);
}
