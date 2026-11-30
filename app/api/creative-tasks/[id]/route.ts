/**
 * Creative Task — รายตัว (detail / update / status / approval / soft-delete)
 *
 * GET    /api/creative-tasks/[id]            → งาน + subtasks + comments + attachments
 * PATCH  /api/creative-tasks/[id]            → แก้ฟิลด์ทั่วไป หรือ { action: "transition", to } / { action: "approve"|"reject"|"revise", comment }
 * DELETE /api/creative-tasks/[id]            → soft delete (is_active=false)
 *
 * ของกลาง: guardApi + writeAudit + erp_notifications + workflow กลาง (canTransition)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { flattenTask } from "../shared";
import { loadTask, updateCreativeTask } from "@/lib/creative-task-update-server";
import { employeeLabelMap, subtaskAssigneesMap, taskAssigneesMap, taskReviewersMap, userLabelMap } from "@/lib/creative-tasks-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ---- GET detail ----
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const { error, row } = await loadTask(admin, id);
  if (error) return NextResponse.json({ error: friendlyDbError(error) }, { status: 500 });
  if (!row) return NextResponse.json({ error: "ไม่พบงาน" }, { status: 404 });

  const [{ data: subtasks }, { data: comments }, { data: attachments }, { data: skuLinks }, { data: parentLinks }, { count: contentCount }] = await Promise.all([
    admin.from("erp_creative_subtasks").select("*").eq("task_id", id).order("sort_order", { ascending: true }),
    admin.from("erp_creative_comments").select("*").eq("task_id", id).order("created_at", { ascending: true }),
    admin.from("erp_creative_attachments").select("*").eq("task_id", id).order("created_at", { ascending: true }),
    // parent = Parent SKU ของ SKU ลูก → drawer ใช้เป็น "ค่าแนะนำ" ตอนงานยังไม่ผูก Parent
    admin.from("erp_creative_task_skus").select("sku:skus_v2!sku_id(id, code, name_th, color, color_th, list_price, cover_image_r2_key, parent:parent_skus_v2!parent_sku_id(id, code, name_th, cover_image_r2_key))").eq("task_id", id),
    admin.from("erp_creative_task_parent_skus").select("parent:parent_skus_v2!parent_sku_id(id, code, name_th, cover_image_r2_key)").eq("task_id", id),
    admin.from("erp_creative_content").select("id", { count: "exact", head: true }).eq("task_id", id).eq("is_active", true),
  ]);

  const skus = ((skuLinks ?? []) as Record<string, unknown>[]).map((l) => {
    const s = (Array.isArray(l.sku) ? l.sku[0] : l.sku) as Record<string, unknown> | null;
    if (!s) return null;
    const p = (Array.isArray(s.parent) ? s.parent[0] : s.parent) as Record<string, unknown> | null;
    return { id: s.id, code: s.code, name: s.name_th, color: (s.color_th as string) ?? (s.color as string) ?? null, price: s.list_price, image_key: s.cover_image_r2_key,
      parent: p ? { id: p.id, code: p.code, name: p.name_th, image_key: p.cover_image_r2_key ?? null } : null };
  }).filter(Boolean);
  const parent_skus = ((parentLinks ?? []) as Record<string, unknown>[]).map((l) => { const p = (Array.isArray(l.parent) ? l.parent[0] : l.parent) as Record<string, unknown> | null; return p ? { id: p.id, code: p.code, name: p.name_th, image_key: p.cover_image_r2_key ?? null } : null; }).filter(Boolean);

  const subRows = (subtasks ?? []) as Record<string, unknown>[];
  // empMap (จาก row) กับ aMap (จาก subRows) อิสระต่อกัน → ยิงพร้อมกัน ลด round-trip ตอนเปิดงาน
  const [empMap, aMap, taMap, trMap, cbMap] = await Promise.all([
    employeeLabelMap(admin, [row.assignee_id as string, row.reviewer_id as string, row.approver_id as string, row.assigned_by_id as string]),
    subtaskAssigneesMap(admin, subRows.map((s) => String(s.id))),
    taskAssigneesMap(admin, [id]),
    taskReviewersMap(admin, [id]),
    userLabelMap(admin, [row.created_by as string]),   // ชื่อผู้สร้าง (created_by = user_profiles.id)
  ]);
  const task = flattenTask(row, empMap);
  task.assignees = taMap.get(id) ?? [];   // ผู้รับผิดชอบหลายคน (ตั้งเอง ∪ คนเริ่มงานย่อย)
  task.reviewers = trMap.get(id) ?? [];   // ผู้ตรวจหลายคน
  task.created_by_label = row.created_by ? (cbMap.get(String(row.created_by)) ?? null) : null;   // ชื่อผู้สร้าง

  // แยกไฟล์แนบ: ระดับงาน (subtask_id null) vs ระดับ subtask
  const allAtt = (attachments ?? []) as Record<string, unknown>[];
  const taskAtt = allAtt.filter((a) => !a.subtask_id);
  const subAtt = new Map<string, Record<string, unknown>[]>();
  for (const a of allAtt) { if (a.subtask_id) { const k = String(a.subtask_id); const arr = subAtt.get(k) ?? []; arr.push(a); subAtt.set(k, arr); } }

  const subs = subRows.map((s) => ({ ...s, assignees: aMap.get(String(s.id)) ?? [], attachments: subAtt.get(String(s.id)) ?? [] }));

  return NextResponse.json({ data: { ...task, subtasks: subs, comments: comments ?? [], attachments: taskAtt, skus, parent_skus, content_count: contentCount ?? 0 }, error: null });
}

// ---- PATCH ---- (ทั้งหมดอยู่ในของกลาง lib/creative-task-update-server — ประตู Claude ใช้ตัวเดียวกัน)
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const r = await updateCreativeTask(supabaseAdmin(), id, body, { id: user?.id ?? null, email: user?.email ?? null }, (perm) => apiCan(request, perm), friendlyDbError);
  if (!r.ok) return NextResponse.json({ error: r.error, ...(r.extra ?? {}) }, { status: r.status });
  return NextResponse.json({ data: r.data, error: null });
}

// ---- DELETE (soft) ----
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from("erp_creative_tasks").update({ is_active: false, updated_at: now }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  // คอนเทนต์ที่ผูกงานนี้ → ลบตาม (แบบซ่อน กู้ได้) — ป๊อปยืนยันบอกผู้ใช้ไว้แล้วว่า "รวมคอนเทนต์ที่ผูกอยู่"
  // (เดิมไม่ได้ลบจริง → คอนเทนต์ของงานที่ลบค้างโชว์ในปฏิทินเป็นเศษ)
  const { data: gone } = await admin.from("erp_creative_content").update({ is_active: false, updated_at: now }).eq("task_id", id).eq("is_active", true).select("id");
  const contentIds = ((gone ?? []) as { id: string }[]).map((c) => c.id);
  await writeAudit(admin, { action: "delete", entityType: "creative_task", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { content_deleted: contentIds.length, content_ids: contentIds } });
  return NextResponse.json({ success: true, error: null });
}
