/**
 * ✂️ หน้า "วิธีใช้" ของลูกค้า (ใช้ทุกลิงก์) — พนักงาน
 * GET → { data: { pages, custom } }  สิทธิ์ fabric_lay.view
 * PUT { pages } → บันทึก (หัวข้อ/คำอธิบาย ไทย+อังกฤษ · รูป · ลำดับ) สิทธิ์ fabric_lay.edit · audit (ย้อนดูค่าเดิมได้จากประวัติ)
 * DELETE → กลับไปค่าเริ่ม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { actorOf, loadTour } from "@/lib/fabric-lay-customer-server";
import { DEFAULT_TOUR, TOUR_KEY, cleanTour } from "@/lib/fabric-lay-customer";
import { EDIT_PERM, VIEW_PERM, bad } from "../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const T = "fabric_lay_settings";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW_PERM); if (denied) return denied;
  const pages = await loadTour(supabaseAdmin());
  return NextResponse.json({ data: { pages, custom: pages !== DEFAULT_TOUR }, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  if (!Array.isArray(body.pages) || !body.pages.length) return bad("ต้องมีอย่างน้อย 1 หน้า");
  const pages = cleanTour(body.pages);
  const admin = supabaseAdmin();
  const before = await loadTour(admin);
  const actor = await actorOf(request);
  const { error } = await admin.from(T).upsert({ key: TOUR_KEY, value: { pages }, updated_at: new Date().toISOString(), updated_by: actor.id });
  if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "update", entityType: T, entityId: TOUR_KEY, actorId: actor.id, actorName: actor.name, metadata: { changes: auditDiff({ pages: before } as Record<string, unknown>, { pages } as Record<string, unknown>) } });
  return NextResponse.json({ data: { pages, custom: true }, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const admin = supabaseAdmin();
  const before = await loadTour(admin);
  const actor = await actorOf(request);
  await admin.from(T).delete().eq("key", TOUR_KEY);
  await writeAudit(admin, { action: "update", entityType: T, entityId: TOUR_KEY, actorId: actor.id, actorName: actor.name, metadata: { reset: true, changes: auditDiff({ pages: before } as Record<string, unknown>, { pages: DEFAULT_TOUR } as Record<string, unknown>) } });
  return NextResponse.json({ data: { pages: DEFAULT_TOUR, custom: false }, error: null });
}
