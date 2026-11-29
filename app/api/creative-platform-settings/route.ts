/**
 * ตั้งค่าต่อแพลตฟอร์ม (ของกลาง Creative) — /api/creative-platform-settings
 * GET  → { settings: { [platform]: { template_key, use_caption, use_hashtags, post_url, note } } }
 * PUT  body = { settings } → บันทึกทั้งก้อน
 *
 * เก็บใน ui_config(key='creative_platform_settings') · guardApi tasks.view/tasks.edit
 * ใช้กำหนด: แม่แบบแคปชั่นเริ่มต้นต่อแพลตฟอร์ม / ปิดแคปชั่น-แฮชแท็ก / ลิงก์ไปโพสต์ / โน้ตบอกคนทำงาน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { TASKS_SETTINGS_PERM } from "@/lib/creative-perms";   // ตั้งค่าแอป = หัวหน้า/แอดมิน

export const dynamic = "force-dynamic";
export const revalidate = 0;

const KEY = "creative_platform_settings";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", KEY).maybeSingle();
  const value = (data as { value?: Record<string, unknown> } | null)?.value ?? {};
  // ?pages=1 → เพจ FB ที่แต่ละแบรนด์เชื่อมไว้ { brand_id: page_id } (ปุ่มไปหน้าโพสต์เปิด Business Suite ตรงเพจแบรนด์ · page id ไม่ใช่ความลับ)
  if (request.nextUrl.searchParams.get("pages") === "1") {
    const admin = supabaseAdmin();
    const { data: pf } = await admin.from("erp_platforms").select("id").eq("code", "facebook").maybeSingle();
    const fb_pages: Record<string, string> = {};
    if (pf) {
      const { data: rows } = await admin.from("platform_credentials").select("brand_id, meta").eq("platform_id", (pf as { id: string }).id);
      for (const r of (rows ?? []) as { brand_id: string | null; meta: { page_id?: string; stage?: string } | null }[])
        if (r.brand_id && r.meta?.page_id) fb_pages[r.brand_id] = String(r.meta.page_id);
    }
    return NextResponse.json({ settings: value, fb_pages, error: null });
  }
  return NextResponse.json({ settings: value, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, TASKS_SETTINGS_PERM); if (denied) return denied;
  let body: { settings?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const { error } = await supabaseAdmin().from("ui_config")
    .upsert({ key: KEY, value: body.settings ?? {}, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditFor(request, supabaseAdmin(), { action: "settings_update", entityType: "ui_config", entityId: null, metadata: { key: KEY } });
  return NextResponse.json({ ok: true, error: null });
}
