/**
 * 📌 แผนโปรโมท (รายการแผน) — หน้าวางแผนคอนเทนต์ / แถบแผนบนปฏิทินคอนเทนต์
 *
 * GET  /api/content-plan-items?from=YYYY-MM-DD&to=YYYY-MM-DD&campaigns=1&brand_id=&include_inactive=1   → { items, today }
 *      campaigns=1 = รวมแคมเปญใหญ่ (แถบเส้นประ + ความคืบหน้ารวมแผนย่อย) · include_inactive=1 = รวมแผนที่ลบไว้ (ถังขยะ)
 * POST /api/content-plan-items  body = { name, brand_id?, goal?, platforms?, parent_sku_ids?, upcoming?, start_date?, end_date?, owner_id?, note?, status?, parent_id?, post_target? }
 *
 * ของกลาง: guardApi (tasks.view / tasks.create) · ตัวโหลด/บันทึก lib/content-plan-items-server (ทางเดียวกับเครื่องมือ AI) · audit พร้อม changes
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isDateKey } from "@/lib/content-plan-items";
import { bkkToday, cleanPlanPatch, createPlanRow, loadPlanItems, planViewer } from "@/lib/content-plan-items-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const from = sp.get("from"), to = sp.get("to");
  if ((from && !isDateKey(from)) || (to && !isDateKey(to))) return NextResponse.json({ items: [], error: "วันที่ต้องเป็น YYYY-MM-DD" }, { status: 400 });
  const viewer = await planViewer(request);
  try {
    const items = await loadPlanItems(supabaseAdmin(), {
      from, to, kinds: sp.get("campaigns") === "1" ? ["plan", "campaign"] : ["plan"],
      brandId: sp.get("brand_id") || null, includeInactive: sp.get("include_inactive") === "1",
      viewer: viewer ? { id: viewer.id, isManager: viewer.isManager } : null,
    });
    return NextResponse.json({ items, today: bkkToday(), error: null });
  } catch {
    return NextResponse.json({ items: [], error: "โหลดแผนไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const c = cleanPlanPatch(body, false);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const viewer = await planViewer(request);
  const admin = supabaseAdmin();
  const r = await createPlanRow(admin, c.row, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { via: "web" });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  const [item] = await loadPlanItems(admin, { ids: [r.id], includeInactive: true });
  return NextResponse.json({ item: item ?? null, id: r.id, error: null });
}
