/**
 * 📌 แผนโปรโมท 1 แผน
 *
 * GET    /api/content-plan-items/:id            → { item }
 * PATCH  /api/content-plan-items/:id  body = ช่องที่แก้ (name, goal, status, start_date, end_date, platforms, parent_sku_ids, upcoming, owner_id, brand_id, note, parent_id, post_target)
 *        → { item, before } (before = ค่าเดิม ไว้ปุ่มย้อนกลับ)
 * DELETE /api/content-plan-items/:id            → ลบแบบเก็บไว้ (is_active=false) · โพสต์/งานที่ผูกไว้ไม่ถูกลบ
 * POST   /api/content-plan-items/:id  body = { action: "restore" } → กู้คืน
 *
 * ของกลาง: guardApi (tasks.view / tasks.edit / tasks.delete) · lib/content-plan-items-server · audit พร้อม changes
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanPlanPatch, loadPlanItems, planViewer, setPlanActive, updatePlanRow } from "@/lib/content-plan-items-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function one(id: string) {
  const [item] = await loadPlanItems(supabaseAdmin(), { ids: [id], includeInactive: true });
  return item ?? null;
}

export async function GET(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ item: null, error: "ไม่พบแผนนี้" }, { status: 404 });
  const item = await one(id);
  return item ? NextResponse.json({ item, error: null }) : NextResponse.json({ item: null, error: "ไม่พบแผนนี้" }, { status: 404 });
}

export async function PATCH(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแผนนี้" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const c = cleanPlanPatch(body, true);
  if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  const viewer = await planViewer(request);
  const r = await updatePlanRow(supabaseAdmin(), id, c.row, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { via: "web", op: body.undo ? "undo" : "update" });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ item: await one(id), before: r.before, changed: r.changes.length, error: null });
}

export async function DELETE(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแผนนี้" }, { status: 404 });
  const viewer = await planViewer(request);
  const r = await setPlanActive(supabaseAdmin(), id, false, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { via: "web" });
  return r.ok ? NextResponse.json({ ok: true, name: r.name, error: null }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function POST(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแผนนี้" }, { status: 404 });
  let body: { action?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (body.action !== "restore") return NextResponse.json({ error: "action ไม่ถูกต้อง" }, { status: 400 });
  const viewer = await planViewer(request);
  const r = await setPlanActive(supabaseAdmin(), id, true, { id: viewer?.id ?? null, name: viewer?.name ?? null }, { via: "web" });
  return r.ok ? NextResponse.json({ item: await one(id), error: null }) : NextResponse.json({ error: r.error }, { status: 400 });
}
