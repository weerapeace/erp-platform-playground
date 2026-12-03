/**
 * หน้าตาหน้าเข้าสู่ระบบ — GET /api/public/login-page (ไม่ต้องล็อกอิน · หน้า /login ใช้ก่อนเข้าระบบ)
 *   → { config: LoginPageConfig, theme: LoginTheme }
 *   ส่งเฉพาะ "หน้าตา" (ชื่อ/ข้อความ/รูปพื้นหลัง/สี/ฟอนต์ของธีมบริษัท) — ไม่มีข้อมูลธุรกิจหรือข้อมูลคน
 *   แก้ค่า = /admin/login-page → PATCH /api/ui-config (key admin_login_page · admin.users · มี audit)
 *   ของกลาง lib/login-page-config · docs/login-page.md
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeThemeConfig } from "@/lib/erp-theme-config";
import { COMPANY_SCOPE } from "@/lib/erp-theme-assign";
import { DEFAULT_LOGIN_PAGE, DEFAULT_LOGIN_THEME, LOGIN_PAGE_KEY, normalizeLoginPageConfig, pickLoginTheme } from "@/lib/login-page-config";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(): Promise<NextResponse> {
  try {
    const admin = supabaseAdmin();
    const [cfgRes, assignRes] = await Promise.all([
      admin.from("ui_config").select("value").eq("key", LOGIN_PAGE_KEY).maybeSingle(),
      admin.from("erp_theme_assignments").select("theme_id").eq("scope", COMPANY_SCOPE).maybeSingle(),
    ]);
    const config = normalizeLoginPageConfig((cfgRes.data as { value?: unknown } | null)?.value ?? DEFAULT_LOGIN_PAGE);
    let theme = DEFAULT_LOGIN_THEME;
    const themeId = (assignRes.data as { theme_id?: string } | null)?.theme_id;
    if (themeId) {
      const { data: t } = await admin.from("erp_themes").select("published_config, deleted_at").eq("id", themeId).maybeSingle();
      const row = t as { published_config?: unknown; deleted_at?: string | null } | null;
      if (row?.published_config && !row.deleted_at) theme = pickLoginTheme(normalizeThemeConfig(row.published_config));
    }
    // เก็บไว้ที่ CDN สั้น ๆ (หน้าตาเท่านั้น) — แอดมินแก้แล้วเห็นผลภายใน ~1 นาที
    return NextResponse.json({ config, theme }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=600" } });
  } catch {
    return NextResponse.json({ config: DEFAULT_LOGIN_PAGE, theme: DEFAULT_LOGIN_THEME });
  }
}
