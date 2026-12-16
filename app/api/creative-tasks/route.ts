/**
 * Creative Tasks API — งานหลัก (list + create)
 *
 * GET  /api/creative-tasks?search=&status=&priority=&task_type=&campaign_id=&assignee_id=&brand_id=&include_inactive=1&sort_by=&sort_dir=
 * POST /api/creative-tasks  body = { title, ...fields, subtasks?: [{title, assignee_id?}] }
 *
 * ของกลาง: guardApi (tasks.view/tasks.create) + writeAudit → audit_logs + erp_notifications
 * Join: brands / erp_creative_campaigns / skus_v2 / employees (assignee/reviewer/approver)
 */
import { NextRequest, NextResponse, after } from "next/server";
import { fillMissingReadiness } from "@/lib/task-readiness-server";
import { fillMissingAutoReview } from "@/lib/task-auto-review-server";
import { fillMissingListing } from "@/lib/task-listing-check-server";
import { progressStageFor, waitingListing } from "@/lib/task-review-flow";
import { syncTaskProgressStages } from "@/lib/task-progress-stage-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { employeeLabelMap, taskAssigneesMap, arrangeImagesMap, taskIdsForUser } from "@/lib/creative-tasks-server";
import { createCreativeTask, type CreateTaskBody } from "@/lib/creative-task-create-server";
import { SELECT, flattenTask } from "./shared";
import { loadChecklistSummaries } from "@/lib/record-tasks-server";
import { CREATIVE_TASK_CHECK } from "@/lib/creative-task-checklist";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SORTABLE = ["task_no", "title", "status", "priority", "due_date", "created_at", "updated_at", "progress_percent"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const search    = (searchParams.get("search") ?? "").trim();
  const status    = (searchParams.get("status") ?? "").trim();
  const priority  = (searchParams.get("priority") ?? "").trim();
  const taskType  = (searchParams.get("task_type") ?? "").trim();
  const campaign  = (searchParams.get("campaign_id") ?? "").trim();
  const assignee  = (searchParams.get("assignee_id") ?? "").trim();
  const brandId   = (searchParams.get("brand_id") ?? "").trim();
  const mine      = searchParams.get("mine") === "1";
  const includeInactive = searchParams.get("include_inactive") === "1";
  const limit  = Math.min(1000, Math.max(1, parseInt(searchParams.get("limit") ?? "300", 10)));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0", 10));
  const sortBy = searchParams.get("sort_by");
  const orderCol = sortBy && SORTABLE.includes(sortBy) ? sortBy : "updated_at";
  const orderAsc = sortBy ? searchParams.get("sort_dir") === "asc" : false;

  const admin = supabaseAdmin();

  // mine=1 → เฉพาะงานที่ฉันรับผิดชอบ = ตั้งเอง (m2m) ∪ คนที่กดเริ่มงานย่อย
  let myTaskIds: string[] | null = null;
  if (mine) {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user?.id) return NextResponse.json({ data: [], total: 0, error: null });
    myTaskIds = await taskIdsForUser(admin, user.id);
    if (myTaskIds.length === 0) return NextResponse.json({ data: [], total: 0, error: null });
  }

  let q = admin.from("erp_creative_tasks").select(SELECT, { count: "exact" })
    .order(orderCol, { ascending: orderAsc })
    .range(offset, offset + limit - 1);
  if (!includeInactive) q = q.eq("is_active", true);
  if (myTaskIds) q = q.in("id", myTaskIds);
  if (search)   { const t = `%${search}%`; q = q.or(`title.ilike.${t},task_no.ilike.${t},product_name.ilike.${t}`); }
  if (status)   q = q.eq("status", status);
  if (priority) q = q.eq("priority", priority);
  if (taskType) q = q.eq("task_type", taskType);
  if (campaign) q = q.eq("campaign_id", campaign);
  if (assignee) q = q.eq("assignee_id", assignee);
  if (brandId)  q = q.eq("brand_id", brandId);

  const { data, error, count } = await q;
  if (error) return NextResponse.json({ data: [], total: 0, error: friendlyDbError(error.message) }, { status: 500 });

  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const [empMap, aMap, artMap, checkMap] = await Promise.all([
    employeeLabelMap(admin, rows.flatMap((r) => [r.assignee_id as string, r.reviewer_id as string, r.approver_id as string, r.assigned_by_id as string])),
    taskAssigneesMap(admin, rows.map((r) => String(r.id))),
    arrangeImagesMap(admin, rows.map((r) => String(r.id))),   // งานเรียงพิมพ์ → รูป Artwork ที่จะพิมพ์ (ทำการ์ดโชว์รูป)
    // เช็กลิสต์ในรายละเอียดงาน → ป้าย "เสร็จ x/y" บนการ์ด (ยิงครั้งเดียวทุกใบ · พลาด = ไม่มีป้าย)
    loadChecklistSummaries(admin, CREATIVE_TASK_CHECK.moduleKey, rows.map((r) => String(r.id))).catch(() => new Map()),
  ]);
  const items = rows.map((r) => {
    const it = flattenTask(r, empMap);
    const arr = aMap.get(String(r.id)) ?? [];
    it.assignees = arr;   // ผู้รับผิดชอบหลายคน (ตั้งเอง ∪ คนเริ่มงานย่อย)
    if (arr.length) it.assignee_label = arr.map((a) => a.label).filter(Boolean).join(", ");  // back-compat + ค้นหาได้
    const art = artMap.get(String(r.id));
    if (art?.length) it.arrange_image_keys = art;
    const chk = checkMap.get(String(r.id));
    if (chk) it.checklist = chk;
    return it;
  });
  // งานที่ยังไม่เคยเช็กความพร้อม → คำนวณเบื้องหลังหลังตอบแล้ว ทีละไม่กี่งาน (รอบ poll ถัดไปการ์ดได้ตัวเลข)
  if (rows.some((r) => r.readiness_at == null)) after(async () => { try { await fillMissingReadiness(admin, 8); } catch { /* รอบหน้าลองใหม่ */ } });
  // งานที่ยังไม่เคยเช็กกฎ 8/8 → รอตรวจ (readiness_core_ok ว่าง) → เช็กเบื้องหลังทีละไม่กี่งาน (ป้ายบนการ์ด + ย้ายถ้าครบ)
  if (rows.some((r) => r.readiness_core_ok == null)) after(async () => { try { await fillMissingAutoReview(admin, 6); } catch { /* ตรวจรายวันเก็บตก */ } });
  // รายละเอียดครบแล้วแต่ยังไม่เคยเช็กร้าน (หรือเช็กนานแล้ว) → เช็กเบื้องหลังทีละไม่กี่งาน (ป้าย "รอลงสินค้า")
  if (rows.some((r) => waitingListing({ ...(r as { status: string; readiness_done?: number | null; readiness_total?: number | null }), listing_done: 0, listing_total: 1 }) && (r.listing_at == null || Date.parse(String(r.listing_at)) < Date.now() - 6 * 3600_000)))
    after(async () => { try { await fillMissingListing(admin, 6); } catch { /* รอบหน้าลองใหม่ */ } });
  // 🪜 สถานะย่อยไม่ตรงผลความพร้อม (เช่น ชุด ① ครบแต่ยังอยู่ "กำลังทำ" เพราะยังไม่มีอะไรมาสะกิด) → ขยับเบื้องหลังทีละไม่กี่งาน
  //    แก้เคสชิป "รายละเอียดครบ 0" ทั้งที่การ์ด 8/8 (2026-12-16) · ตัวตัดสินเดียวกับตัวขยับหลัก (progressStageFor)
  const staleStage = rows.filter((r) => progressStageFor({
    status: String(r.status ?? ""), coreOk: (r.readiness_core_ok as boolean | null) ?? null,
    listing_done: r.listing_done as number | null, listing_total: r.listing_total as number | null, listing_at: r.listing_at as string | null,
  })).map((r) => String(r.id)).slice(0, 10);
  if (staleStage.length) after(async () => { try { await syncTaskProgressStages(admin, staleStage); } catch { /* ตรวจรายวันเก็บตก */ } });
  return NextResponse.json({ data: items, total: count ?? items.length, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: CreateTaskBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // ทั้งหมดอยู่ในของกลาง lib/creative-task-create-server (ประตู Claude create_task ใช้ตัวเดียวกัน)
  const r = await createCreativeTask(supabaseAdmin(), body, { id: user?.id ?? null, name: user?.email ?? null }, friendlyDbError);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ id: r.id, task_no: r.task_no, error: null });
}
