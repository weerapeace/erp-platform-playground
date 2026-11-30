/**
 * เช็กลิสต์รูปถ่ายของงาน — ช็อตที่ต้องถ่ายตามหมวดกลางสำหรับลงขายของแต่ละ Parent ที่ผูกงาน (กติกา lib/photo-shots)
 *
 * GET   /api/creative-tasks/[id]/photo-shots
 *   → { data: { parents: [{ id, code, name, cover, category_id, category_name, shots: ShotDef[], state: ShotStateMap }] } }
 * PATCH /api/creative-tasks/[id]/photo-shots  body { parent_id, shot_id, done?, image_keys?, actor? }
 *   ติ๊ก/เอาติ๊กออก + แนบ/ลบรูปของช็อต → เก็บที่เช็กลิสต์กลาง erp_record_tasks (module creative_task_shots · issue_key shot:<parent>:<shot>)
 *   ลงประวัติ (changes: auditDiff) · คำนวณความพร้อมของงานใหม่ให้แถบบนการ์ดทันที
 * สิทธิ์: ดู = tasks.view · แก้ = tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { orderTaskParentIds } from "@/lib/task-images";
import { shotIssueKey, shotsFor, SHOT_MODULE_KEY } from "@/lib/photo-shots";
import { loadShotLists, loadShotRows, shotStateFromRows } from "@/lib/photo-shots-server";
import { computeTaskReadiness, saveTaskReadiness } from "@/lib/task-readiness-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f-]{36}$/i;
type Db = ReturnType<typeof supabaseAdmin>;

async function taskParentIds(admin: Db, taskId: string): Promise<string[] | null> {
  const [tRes, plRes, slRes] = await Promise.all([
    admin.from("erp_creative_tasks").select("id, parent_sku_id").eq("id", taskId).maybeSingle(),
    admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", taskId),
    admin.from("erp_creative_task_skus").select("sku:skus_v2!sku_id(parent_sku_id)").eq("task_id", taskId),
  ]);
  const task = tRes.data as { parent_sku_id: string | null } | null;
  if (!task) return null;
  const skuParents = ((slRes.data ?? []) as { sku: { parent_sku_id: string | null } | { parent_sku_id: string | null }[] | null }[])
    .map((r) => (Array.isArray(r.sku) ? r.sku[0] : r.sku)?.parent_sku_id ?? null);
  return orderTaskParentIds(task.parent_sku_id, ((plRes.data ?? []) as { parent_sku_id: string | null }[]).map((r) => r.parent_sku_id), skuParents);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ data: null, error: "รหัสงานไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const ids = await taskParentIds(admin, id);
  if (!ids) return NextResponse.json({ data: null, error: "ไม่พบงาน" }, { status: 404 });
  if (!ids.length) return NextResponse.json({ data: { parents: [] }, error: null });
  const [pRes, lists, rows] = await Promise.all([
    admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key, platform_category_id").in("id", ids),
    loadShotLists(admin),
    loadShotRows(admin, id),
  ]);
  if (pRes.error) return NextResponse.json({ data: null, error: "โหลดสินค้าไม่สำเร็จ" }, { status: 500 });
  const pRows = (pRes.data ?? []) as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null; platform_category_id: string | null }[];
  const catIds = [...new Set(pRows.map((p) => p.platform_category_id).filter(Boolean))] as string[];
  const { data: cats } = catIds.length ? await admin.from("platform_central_categories").select("id, name").in("id", catIds) : { data: [] };
  const catName = new Map(((cats ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const state = shotStateFromRows(rows);
  const byId = new Map(pRows.map((p) => [p.id, p]));
  const parents = ids.map((pid) => byId.get(pid)).filter(Boolean).map((p) => {
    const shots = shotsFor(lists, p!.platform_category_id);
    const own = Object.fromEntries(shots.map((s) => [shotIssueKey(p!.id, s.id), state[shotIssueKey(p!.id, s.id)]]).filter(([, v]) => v));
    return { id: p!.id, code: p!.code, name: p!.name_th ?? "", cover: p!.cover_image_r2_key, category_id: p!.platform_category_id, category_name: p!.platform_category_id ? catName.get(p!.platform_category_id) ?? null : null, shots, state: own };
  });
  return NextResponse.json({ data: { parents }, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "รหัสงานไม่ถูกต้อง" }, { status: 400 });
  let body: { parent_id?: unknown; shot_id?: unknown; done?: unknown; image_keys?: unknown; actor?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const parentId = String(body.parent_id ?? ""), shotId = String(body.shot_id ?? "");
  if (!UUID.test(parentId) || !shotId) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const admin = supabaseAdmin();

  // ช็อตต้องอยู่ในเช็กลิสต์ของหมวด Parent นี้ และ Parent ต้องผูกกับงานนี้
  const ids = await taskParentIds(admin, id);
  if (!ids) return NextResponse.json({ error: "ไม่พบงาน" }, { status: 404 });
  if (!ids.includes(parentId)) return NextResponse.json({ error: "สินค้านี้ไม่ได้ผูกกับงาน" }, { status: 400 });
  const [{ data: par }, lists] = await Promise.all([
    admin.from("parent_skus_v2").select("code, platform_category_id").eq("id", parentId).maybeSingle(),
    loadShotLists(admin),
  ]);
  const shot = shotsFor(lists, (par as { platform_category_id: string | null } | null)?.platform_category_id).find((s) => s.id === shotId);
  if (!shot) return NextResponse.json({ error: "ไม่พบช็อตนี้ในเช็กลิสต์ของหมวด (อาจถูกแก้รายการไปแล้ว — เปิดงานใหม่)" }, { status: 409 });

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  const actor = (typeof body.actor === "string" && body.actor.trim() ? body.actor.trim().slice(0, 80) : null) || user?.email || null;

  const issueKey = shotIssueKey(parentId, shotId);
  const { data: cur } = await admin.from("erp_record_tasks").select("id, status, metadata").eq("module_key", SHOT_MODULE_KEY).eq("record_type", "creative_task").eq("record_id", id).eq("issue_key", issueKey).maybeSingle();
  const c = cur as { id: string; status: string; metadata: Record<string, unknown> | null } | null;
  const beforeKeys = Array.isArray(c?.metadata?.image_keys) ? (c!.metadata!.image_keys as string[]) : [];
  const before = { done: c?.status === "resolved", image_keys: beforeKeys };
  const done = typeof body.done === "boolean" ? body.done : before.done;
  const imageKeys = Array.isArray(body.image_keys) ? (body.image_keys as unknown[]).filter((k): k is string => typeof k === "string" && !!k).slice(0, 20) : beforeKeys;
  const now = new Date().toISOString();
  const row = {
    status: done ? "resolved" : "open",
    resolved_by: done ? actor : null, resolved_at: done ? (before.done ? undefined : now) : null,
    title: shot.label,
    metadata: { ...(c?.metadata ?? {}), parent_id: parentId, shot_id: shotId, image_keys: imageKeys },
    updated_at: now,
  };
  if (row.resolved_at === undefined) delete (row as Record<string, unknown>).resolved_at;
  const res = c
    ? await admin.from("erp_record_tasks").update(row).eq("id", c.id).select("id").single()
    : await admin.from("erp_record_tasks").insert({ ...row, module_key: SHOT_MODULE_KEY, record_type: "creative_task", record_id: id, issue_key: issueKey, created_by: actor, priority: "normal" }).select("id").single();
  if (res.error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });

  const changes = auditDiff(before, { done, image_keys: imageKeys });
  if (changes.length) await writeAudit(admin, {
    action: "update", entityType: "creative_task", entityId: id, actorId: user?.id ?? null, actorName: actor,
    metadata: { what: "photo_shot", parent_id: parentId, parent_code: (par as { code?: string } | null)?.code ?? null, shot: shot.label, changes },
  });

  // ความพร้อมของงาน (ข้อถ่ายรูปครบ) → อัปเดตแถบบนการ์ดทันที · พลาดไม่เป็นไร ลิ้นชักคำนวณซ้ำตอนเปิด
  try {
    const { data: t } = await admin.from("erp_creative_tasks").select("task_type").eq("id", id).maybeSingle();
    await saveTaskReadiness(admin, id, await computeTaskReadiness(admin, { id, task_type: (t as { task_type: string | null } | null)?.task_type ?? null }));
  } catch { /* ignore */ }

  return NextResponse.json({ ok: true, state: { done, image_keys: imageKeys, by: done ? actor : null, at: done ? now : null } });
}
