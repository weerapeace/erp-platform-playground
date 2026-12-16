/**
 * ค่า UI ทั่วไป (key-value jsonb) — /api/ui-config
 * GET ?key=production_game → { value }
 * PATCH { key, value } → บันทึก (merge ทับทั้งก้อน)
 * ของกลาง: guardApi + supabaseAdmin · ตาราง ui_config(key, value jsonb) · PATCH บันทึก audit (setting_change)
 * key ขึ้นต้น "admin_" = ค่ากลางที่แอดมินเท่านั้นแก้ได้ (เช่น admin_wb_table_presets ชุดหน้าตาตารางบอร์ด) — อ่านได้ตามปกติ
 * LOGIN_READ_KEYS = อ่านได้แค่ล็อกอิน (ไม่ต้อง products.view) เช่น admin_launcher_orbit หน้าตาวงแอป · admin_launcher_theme แต่งหน้าแรกของทีม · admin_print_presets แบบหน้าพิมพ์ของทีม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { ORBIT_TEAM_KEY } from "@/lib/app-orbit-style";
import { THEME_TEAM_KEY } from "@/lib/launcher-theme";
import { PRINT_TEAM_PRESETS_KEY } from "@/lib/list-print";
import { docPrintPerms } from "@/lib/doc-print-prefs";
import { BLOCK_TEAM_PREFIX } from "@/lib/block-layout";
import { FORM_LANG_TEAM_KEY } from "@/lib/form-lang-prefs";
import { STAT_CARDS_TEAM_KEY } from "@/lib/stat-cards-look";
import { MY_LOOK_TEAM_KEY } from "@/lib/my-look";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ค่ากลางที่ "ทุกคนที่ล็อกอิน" ต้องอ่านได้ (ไม่ต้องมีสิทธิ์สินค้า) — เช่น หน้าตาวงแอปหน้าแรก /apps · แก้ยังต้อง admin.users (ขึ้นต้น admin_)
const LOGIN_READ_KEYS = new Set<string>([ORBIT_TEAM_KEY, THEME_TEAM_KEY, PRINT_TEAM_PRESETS_KEY, FORM_LANG_TEAM_KEY, STAT_CARDS_TEAM_KEY, MY_LOOK_TEAM_KEY]);   // FORM_LANG_TEAM_KEY = ภาษาที่แสดงในลิ้นชักกลาง (ค่าเริ่มต้นทีม) · STAT_CARDS_TEAM_KEY = หน้าตาการ์ดตัวเลขของทีม (lib/stat-cards-look) · MY_LOOK_TEAM_KEY = ค่าเริ่ม/ล็อก "หน้าตาของฉัน" ของทีม (lib/my-look)

export async function GET(request: NextRequest): Promise<NextResponse> {
  const key = (new URL(request.url).searchParams.get("key") ?? "").trim();
  // ค่าตั้งการพิมพ์เอกสาร (doc_print_<ชนิด>) ที่มีสิทธิ์เฉพาะ — เช่น ใบวางบิล อ่านด้วย so.view (ฝ่ายขายไม่ต้องมีสิทธิ์สินค้า)
  const docPerm = docPrintPerms(key);
  if (docPerm) {
    const denied = await guardApi(request, docPerm.view); if (denied) return denied;
  } else if (LOGIN_READ_KEYS.has(key) || key.startsWith(BLOCK_TEAM_PREFIX) || key.startsWith("admin_cal_team_")) {   // admin_cal_team_<ปฏิทิน> = ค่าเริ่มต้นปฏิทินของทีม (components/doc-calendar/settings) · แก้ได้เฉพาะแอดมิน (prefix admin_)
      // แบบจัดกล่องของทีม (lib/block-layout) — ทุกคนที่ล็อกอินอ่านได้ (หน้าตาเท่านั้น ไม่มีข้อมูลธุรกิจ)
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return NextResponse.json({ value: {}, error: "unauthenticated" }, { status: 401 });
  } else {
    const denied = await guardApi(request, "products.view"); if (denied) return denied;
  }
  if (!key) return NextResponse.json({ value: {}, error: "ต้องระบุ key" }, { status: 400 });
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", key).maybeSingle();
  return NextResponse.json({ value: (data as { value?: Record<string, unknown> } | null)?.value ?? {}, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  let body: { key?: string; value?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const key = (body.key ?? "").trim();
  // ค่าตั้งการพิมพ์ที่มีสิทธิ์เฉพาะ (เช่น ใบวางบิล = so.edit · เจ้าของเลือก 2026-11-03) · key อื่นใช้ products.edit เหมือนเดิม
  const denied = await guardApi(request, docPrintPerms(key)?.edit ?? "products.edit"); if (denied) return denied;
  if (!key) return NextResponse.json({ error: "ต้องระบุ key" }, { status: 400 });
  if (key.startsWith("admin_")) { const adminDenied = await guardApi(request, "admin.users"); if (adminDenied) return adminDenied; }
  const admin = supabaseAdmin();
  const { error } = await admin.from("ui_config")
    .upsert({ key, value: body.value ?? {}, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // ประวัติว่าใครเปลี่ยนตั้งค่าอะไร (ตั้งค่ากลาง = ต้อง audit) — จดชื่อ key ไม่จดค่าทั้งก้อน
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, { action: "setting_change", entityType: "ui_config", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { key } });
  return NextResponse.json({ ok: true, error: null });
}
