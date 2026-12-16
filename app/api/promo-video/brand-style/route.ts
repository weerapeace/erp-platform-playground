/**
 * /api/promo-video/brand-style — สไตล์ท่าประจำแบรนด์ (ข้อเสนอข้อ 7 · 2026-12-16)
 *   เก็บใน ui_config key "promo_video_brand_styles" = { [brand_id]: BrandMotionStyle } (ไม่มีตารางใหม่)
 *   GET  ?brand_id=…                         → สไตล์ของแบรนด์ (null = ยังไม่ตั้ง) — tasks.view
 *   PUT  { brand_id, style: {motion, fx, note?} | null } → บันทึก/ลบ (null = ลบ) — tasks.edit · audit พร้อม changes
 *   ร่างด้วย AI อ่านสไตล์นี้ไปเป็นค่าตั้งต้น (lib/promo-video/server.ts loadBrandStyle)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { BRAND_STYLE_KEY, cleanBrandStyle, loadBrandStyles } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const brandId = new URL(request.url).searchParams.get("brand_id");
  if (!isUuid(brandId)) return bad("ไม่ได้เลือกแบรนด์");
  const all = await loadBrandStyles(supabaseAdmin()).catch(() => null);
  if (!all) return bad("โหลดสไตล์แบรนด์ไม่สำเร็จ", 500);
  return NextResponse.json({ data: all[brandId] ?? null, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (!isUuid(b.brand_id)) return bad("ไม่ได้เลือกแบรนด์");
  const brandId = b.brand_id;
  const admin = supabaseAdmin();
  const all = await loadBrandStyles(admin).catch(() => null);
  if (!all) return bad("โหลดสไตล์แบรนด์ไม่สำเร็จ", 500);
  const before = all[brandId] ?? null;
  const next = { ...all };
  if (b.style === null) delete next[brandId];
  else {
    const style = cleanBrandStyle(b.style);
    if (!style) return bad("สไตล์ไม่ถูกต้อง");
    const actor = await requestActor(supabaseFromRequest(request));
    next[brandId] = { ...style, updated_at: new Date().toISOString(), updated_by_name: actor.name ?? null };
  }
  const { error } = await admin.from("ui_config").upsert({ key: BRAND_STYLE_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return bad("บันทึกสไตล์แบรนด์ไม่สำเร็จ", 500);
  await writeAuditFor(request, admin, {
    action: b.style === null ? "delete" : before ? "update" : "create", entityType: "promo_video_brand_style", entityId: brandId,
    metadata: { changes: auditDiff((before ?? {}) as Record<string, unknown>, (next[brandId] ?? {}) as Record<string, unknown>) },
  });
  return NextResponse.json({ data: next[brandId] ?? null, error: null });
}
