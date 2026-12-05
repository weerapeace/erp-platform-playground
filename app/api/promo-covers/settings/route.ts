/**
 * 🖼 ตั้งค่าร้านของหน้าเปลี่ยนปกโปร (ข้อ 5.6) — ร้านไหนเปิดใช้ (ไม่ฝังในโค้ด · เพิ่มร้านทีหลังได้จากที่นี่)
 *  GET → { enabled: PromoPlatform[], all: PromoPlatform[] }      (products.platforms.view)
 *  PUT { enabled: string[] } → { enabled }                        (products.platforms.publish · ลงประวัติ)
 *  เก็บใน ui_config key promo_cover_platforms · ค่าเริ่ม Shopee + Lazada (เจ้าของสั่ง 2026-12-05)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { PLATFORM_SETTING_KEY, PROMO_PLATFORMS, enabledPlatformsOf, isPromoPlatform } from "@/lib/promo-cover";
import { loadEnabledPlatforms } from "@/lib/promo-cover-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  return NextResponse.json({ enabled: await loadEnabledPlatforms(supabaseAdmin()), all: PROMO_PLATFORMS }, { headers: NO_STORE });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let b: { enabled?: unknown } = {};
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const want = Array.isArray(b.enabled) ? (b.enabled as unknown[]).map(String).filter(isPromoPlatform) : [];
  if (!want.length) return NextResponse.json({ error: "เปิดใช้อย่างน้อย 1 ร้าน" }, { status: 400 });
  const admin = supabaseAdmin();
  const before = await loadEnabledPlatforms(admin);
  const enabled = enabledPlatformsOf({ enabled: want });
  const { error } = await admin.from("ui_config").upsert({ key: PLATFORM_SETTING_KEY, value: { enabled }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: `บันทึกไม่สำเร็จ: ${error.message}` }, { status: 500 });
  await writeAudit(admin, { action: "update", entityType: "ui_config", entityId: PLATFORM_SETTING_KEY, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { label: "ร้านที่เปิดใช้ในหน้าเปลี่ยนปกโปร", changes: auditDiff({ enabled: before.join(", ") }, { enabled: enabled.join(", ") }) } });
  return NextResponse.json({ enabled }, { headers: NO_STORE });
}
