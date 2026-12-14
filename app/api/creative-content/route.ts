/**
 * Creative Content API — โพสต์ social (list + create)
 *
 * GET  /api/creative-content?search=&status=&campaign_id=&brand_id=&platform=&include_inactive=1
 * POST /api/creative-content  body = { title, ...fields, captions?: [{platform, caption, hashtags}] }
 *
 * ของกลาง: guardApi (tasks.*) + writeAudit. Join brands / campaigns / skus_v2.
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { runContentCreate, type ContentCreateBody } from "./run-create";
import { SELECT, flattenContent, attachAssignees, attachProducts, attachReadiness } from "./shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const search   = (searchParams.get("search") ?? "").trim();
  const status   = (searchParams.get("status") ?? "").trim();
  const campaign = (searchParams.get("campaign_id") ?? "").trim();
  const brandId  = (searchParams.get("brand_id") ?? "").trim();
  const platform = (searchParams.get("platform") ?? "").trim();
  const taskId   = (searchParams.get("task_id") ?? "").trim();   // คอนเทนต์ของงานนี้
  const onlyUnlinked = searchParams.get("unlinked") === "1";     // เฉพาะคอนเทนต์ที่ยังไม่ผูกงาน (สำหรับ "แนบ")
  const includeInactive = searchParams.get("include_inactive") === "1";
  const templatesOnly = searchParams.get("templates") === "1";
  const withProposals = searchParams.get("proposals") === "1";   // ข้อเสนอ AI (การ์ดชมพู) — เฉพาะปฏิทินคอนเทนต์ขอ · ที่อื่นไม่เห็น

  const admin = supabaseAdmin();
  let q = admin.from("erp_creative_content").select(SELECT, { count: "exact" })
    .order("updated_at", { ascending: false }).limit(500);
  q = q.eq("is_template", templatesOnly); // ปกติ=คอนเทนต์จริง, ?templates=1=แม่แบบ
  if (!includeInactive) q = q.eq("is_active", true);
  if (search)   { const t = `%${search}%`; q = q.or(`title.ilike.${t},content_no.ilike.${t}`); }
  if (status)   q = q.eq("status", status);
  if (campaign) q = q.eq("campaign_id", campaign);
  if (brandId)  q = q.eq("brand_id", brandId);
  if (platform) q = q.contains("platforms", [platform]);
  if (taskId)   q = q.eq("task_id", taskId);
  if (onlyUnlinked) q = q.is("task_id", null);
  if (searchParams.get("proposals") === "only") q = q.eq("plan_state", "proposal");
  else if (!withProposals) q = q.or(NOT_PROPOSAL_OR);

  const { data, error, count } = await q;
  if (error) return NextResponse.json({ data: [], total: 0, error: friendlyDbError(error.message) }, { status: 500 });
  const items = ((data ?? []) as Record<string, unknown>[]).map(flattenContent);
  await attachAssignees(admin, items);
  await attachProducts(admin, items);   // สินค้าทุกตัวในโพสต์ (การ์ด/ปฏิทินโชว์ +N ได้)
  await attachReadiness(admin, items);  // แคปชั่น/รูป พร้อมแล้วยัง (การ์ดปฏิทิน + quick view)
  return NextResponse.json({ data: items, total: count ?? items.length, error: null });
}


export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: ContentCreateBody;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // ตัวสร้างกลาง (ตัวเดียวกับ Claude create_content_post) — app/api/creative-content/run-create
  const r = await runContentCreate(supabaseAdmin(), body, { id: user?.id ?? null, name: user?.email ?? null });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.id, content_no: r.content_no, album_files: r.album_files, warning: r.warning, error: null });
}
