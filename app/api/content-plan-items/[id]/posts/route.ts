/**
 * 📌 โพสต์ร่างจากแผน (ปุ่ม "สร้างโพสต์ร่าง" ในแผง/ลิ้นชักแผน)
 *
 * POST   /api/content-plan-items/:id/posts  body = { per_week (1–7), platforms?, from?, to?, weekdays? (0=จันทร์), time? "HH:mm", share? (true = 1 โพสต์ลงทุกแพลตฟอร์ม), brief?, dry_run? }
 *        dry_run=true → { slots, skipped, capped } (ยังไม่บันทึก) · ไม่ใส่ → สร้างจริง { created, failed }
 *        ข้ามวันที่ผ่านมาแล้ว + วัน/แพลตฟอร์มที่แผนนี้มีโพสต์อยู่แล้ว (กดซ้ำไม่สร้างซ้ำ)
 * DELETE /api/content-plan-items/:id/posts  body = { post_ids: [] } → ย้อน: ย้ายโพสต์ชุดนั้นไปถัง (เฉพาะของแผนนี้)
 *
 * ของกลาง: ตัวสร้างโพสต์กลาง runContentCreate (ผ่าน lib/content-plan-items-server) · guardApi tasks.create / tasks.delete · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { createPlanPosts, findPlans, planViewer, previewPlanPosts, trashPlanBatch } from "@/lib/content-plan-items-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแผนนี้" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const [plan] = await findPlans(admin, id);
  if (!plan) return NextResponse.json({ error: "ไม่พบแผนนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
  const p = {
    id, name: String(plan.name), start_date: (plan.start_date as string) ?? null, end_date: (plan.end_date as string) ?? null,
    platforms: Array.isArray(plan.platforms) ? (plan.platforms as string[]) : [], brand_id: (plan.brand_id as string) ?? null,
    goal: (plan.goal as string) ?? null, parent_sku_ids: Array.isArray(plan.parent_sku_ids) ? (plan.parent_sku_ids as string[]) : [],
  };
  const pv = await previewPlanPosts(admin, p, {
    per_week: Number(body.per_week), from: typeof body.from === "string" ? body.from : undefined, to: typeof body.to === "string" ? body.to : undefined,
    platforms: Array.isArray(body.platforms) ? body.platforms.map(String) : undefined,
    weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(Number) : undefined,
    time: typeof body.time === "string" ? body.time : undefined, share: body.share === false ? false : true,
  });
  if (!pv.ok) return NextResponse.json({ error: pv.error }, { status: 400 });
  if (body.dry_run) return NextResponse.json({ slots: pv.slots.map((s) => ({ ...s.slot, title: s.title })), skipped: pv.skipped, capped: pv.capped, error: null });
  if (!pv.slots.length) return NextResponse.json({ created: [], failed: [], skipped: pv.skipped, error: null });
  const viewer = await planViewer(request);
  const brief = typeof body.brief === "string" ? body.brief.trim().slice(0, 2000) || null : null;
  const r = await createPlanPosts(admin, p, pv.slots, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { brief, auditExtra: { via: "web", source: "plan_posts" } });
  return NextResponse.json({ ...r, skipped: pv.skipped, capped: pv.capped, error: null });
}

export async function DELETE(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแผนนี้" }, { status: 404 });
  let body: { post_ids?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const ids = Array.isArray(body.post_ids) ? body.post_ids.map(String).filter((x) => UUID.test(x)).slice(0, 200) : [];
  if (!ids.length) return NextResponse.json({ error: "ไม่มีโพสต์ให้ย้อน" }, { status: 400 });
  const admin = supabaseAdmin();
  // ย้อนได้เฉพาะโพสต์ของแผนนี้ (กันส่ง id อื่นมาลบ)
  const { data } = await admin.from("erp_creative_content").select("id").in("id", ids).eq("campaign_id", id);
  const own = ((data ?? []) as { id: string }[]).map((r) => r.id);
  const viewer = await planViewer(request);
  const r = await trashPlanBatch(admin, { posts: own }, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { via: "web", op: "undo_plan_posts", plan_id: id });
  return NextResponse.json({ removed: r.posts, error: null });
}
