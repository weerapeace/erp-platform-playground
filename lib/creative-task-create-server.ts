/**
 * 🆕 สร้างงานหลัก (Creative Task) ฝั่งเซิร์ฟเวอร์ — ของกลาง (ย้ายมาจาก POST /api/creative-tasks 2026-11-30)
 *   ใช้ที่: POST /api/creative-tasks (หน้าเว็บ) · ประตู Claude เครื่องมือ create_task (lib/mcp/erp-task-tools-server)
 *   ทำครบเหมือนเดิม: เลขงาน (กันชน) · ผู้รับผิดชอบ/ผู้ตรวจ (m2m) · งานย่อย · คอนเทนต์พ่วง · แพลตฟอร์ม · SKU/Parent · audit · แจ้งเตือน · แจ้งกลุ่ม LINE
 *   ผู้เรียกต้องเช็กสิทธิ์ tasks.create เอง
 */
import { writeAudit } from "@/lib/audit";
import { taskLiffLink } from "@/lib/line-task-view";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { approvedStatusKeys, defaultStatusKey, getStatusMeta } from "@/lib/creative-statuses-server";
import { nextTaskNo, nextContentNo, notify, employeeLabelMap, employeeAuthId, setSubtaskAssignees, setTaskAssignees, setTaskReviewers, pushTasksLineTpl, taskLink, materializeContentSubtasks } from "@/lib/creative-tasks-server";
import { SELECT, flattenTask, validateTaskFields } from "@/app/api/creative-tasks/shared";
import { enqueueDiscordEvent } from "@/lib/discord-events-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type CreateTaskBody = {
  title?: string; description?: string | null; task_type?: string | null;
  brand_id?: string | null; campaign_id?: string | null; sku_id?: string | null; parent_sku_id?: string | null; product_name?: string | null;
  sku_ids?: string[]; parent_sku_ids?: string[];
  priority?: string; status?: string; progress_percent?: number | null;
  assignee_id?: string | null; assignee_ids?: string[]; reviewer_id?: string | null; reviewer_ids?: string[]; approver_id?: string | null; assigned_by_id?: string | null;
  start_date?: string | null; due_date?: string | null;
  asset_status?: string | null; platforms?: string[] | null;
  drive_folder_url?: string | null; cover_image_r2_key?: string | null; reference_images?: string[];
  subtasks?: { title: string; title_en?: string | null; description?: string | null; assignee_id?: string | null; assignee_ids?: string[]; required_before_next?: boolean; type?: string | null; config?: Record<string, unknown> }[];
  content_items?: { title: string; post_type?: string | null; platforms?: string[]; assignee_id?: string | null; assignee_ids?: string[] }[];   // คอนเทนต์พ่วงจากแม่แบบ → สร้างผูกงานอัตโนมัติ
};
export type CreateTaskResult = { ok: true; id: string; task_no: string } | { ok: false; error: string; status: number };

export async function createCreativeTask(
  admin: Admin, body: CreateTaskBody, actor: { id: string | null; name: string | null },
  friendly: (msg: string) => string = (m) => m,
): Promise<CreateTaskResult> {
  const title = (body.title ?? "").trim();
  if (!title) return { ok: false, error: "กรุณาใส่ชื่องาน", status: 400 };
  const vErr = validateTaskFields(body as Record<string, unknown>);
  if (vErr) return { ok: false, error: vErr, status: 400 };

  const status = (body.status as string) || (await defaultStatusKey(admin));
  const statusMeta = await getStatusMeta(admin, status);
  // สถานะตอนสร้าง (ถ้าส่งมาเอง): ต้องเป็นสถานะที่เปิดใช้ · ห้ามสร้างงานที่ "จบแล้ว" หรือ "ผ่านการตรวจแล้ว" ตั้งแต่แรก (= ข้ามขั้นตอนตรวจ)
  if (body.status) {
    if (!statusMeta) return { ok: false, error: `ไม่พบสถานะ "${status}"`, status: 400 };
    if (statusMeta.is_terminal || (await approvedStatusKeys(admin)).has(status))
      return { ok: false, error: `สร้างงานในสถานะ "${statusMeta.label}" ไม่ได้ — สร้างแล้วเดินตามขั้นตอนตรวจงานก่อน`, status: 400 };
  }
  const progress = typeof body.progress_percent === "number" ? body.progress_percent : (statusMeta?.progress_percent ?? 0);

  const insertRow = (taskNo: string) => ({
    task_no: taskNo, title, description: body.description?.trim() || null, task_type: body.task_type || null,
    brand_id: body.brand_id || null, campaign_id: body.campaign_id || null, sku_id: body.sku_id || null,
    parent_sku_id: body.parent_sku_id || null,
    product_name: body.product_name?.trim() || null, priority: body.priority || "normal", status,
    progress_percent: progress, assignee_id: body.assignee_ids?.[0] || body.assignee_id || null, reviewer_id: body.reviewer_ids?.[0] || body.reviewer_id || null,
    approver_id: body.approver_id || null, assigned_by_id: body.assigned_by_id || actor.id || null, start_date: body.start_date || null, due_date: body.due_date || null,
    asset_status: body.asset_status || "missing", platforms: body.platforms ?? [],
    drive_folder_url: body.drive_folder_url?.trim() || null, cover_image_r2_key: body.cover_image_r2_key || null,
    reference_images: Array.isArray(body.reference_images) ? body.reference_images.filter(Boolean) : [],
    created_by: actor.id,
  });

  // เลขรันชนกัน (unique) → retry อีกครั้ง
  let taskNo = await nextTaskNo(admin);
  let { data: row, error } = await admin.from("erp_creative_tasks").insert(insertRow(taskNo)).select("id, task_no").single();
  if (error && /duplicate|unique/i.test(error.message)) {
    taskNo = await nextTaskNo(admin);
    ({ data: row, error } = await admin.from("erp_creative_tasks").insert(insertRow(taskNo)).select("id, task_no").single());
  }
  if (error || !row) return { ok: false, error: friendly(error?.message ?? "insert failed"), status: 400 };

  // ผู้รับผิดชอบงานหลัก (m2m) — ตั้งหลายคน หรือ mirror จาก assignee_id เดี่ยว (ให้ตารางเชื่อมตรงกับ assignee_id)
  const taskAssignees = [...new Set((Array.isArray(body.assignee_ids) ? body.assignee_ids : (body.assignee_id ? [body.assignee_id] : [])).filter(Boolean))] as string[];
  if (taskAssignees.length) await setTaskAssignees(admin, row.id, taskAssignees);

  // ผู้ตรวจงานหลัก (m2m) — หลายคน หรือ mirror จาก reviewer_id เดี่ยว
  const taskReviewers = [...new Set((Array.isArray(body.reviewer_ids) ? body.reviewer_ids : (body.reviewer_id ? [body.reviewer_id] : [])).filter(Boolean))] as string[];
  if (taskReviewers.length) await setTaskReviewers(admin, row.id, taskReviewers);

  // งานย่อยเริ่มต้น (ถ้าส่งมาจาก template) — รองรับ description + ผู้รับผิดชอบหลายคน
  if (Array.isArray(body.subtasks) && body.subtasks.length > 0) {
    const steps = body.subtasks.filter((s) => s?.title?.trim());
    if (steps.length) {
      // ชื่ออังกฤษของงานย่อย: ใช้ที่ส่งมา หรือเติมจาก label_en ของชนิด (ตั้งให้ก่อน)
      const typeKeys = [...new Set(steps.map((s) => s.type).filter(Boolean) as string[])];
      const typeEn: Record<string, string> = {};
      if (typeKeys.length) {
        const { data: tps } = await admin.from("erp_subtask_types").select("key, label_en").in("key", typeKeys);
        (tps ?? []).forEach((tp) => { const r = tp as { key: string; label_en: string | null }; if (r.label_en) typeEn[r.key] = r.label_en; });
      }
      const { data: subs } = await admin.from("erp_creative_subtasks")
        .insert(steps.map((s, i) => ({ task_id: row!.id, title: s.title.trim(), title_en: (s.title_en?.trim() || (s.type && s.type !== "custom" ? typeEn[s.type] : null)) || null, description: s.description ?? null, assignee_id: s.assignee_ids?.[0] || s.assignee_id || null, required_before_next: !!s.required_before_next, sort_order: i, subtask_type: s.type ?? "custom", config: s.config ?? {} })))
        .select("id, subtask_type, config, title");
      const subRows = (subs ?? []) as { id: string; subtask_type?: string | null; config?: Record<string, unknown> | null; title?: string | null }[];
      for (let i = 0; i < subRows.length; i++) {
        const ids = steps[i]?.assignee_ids;
        if (Array.isArray(ids) && ids.length) await setSubtaskAssignees(admin, subRows[i].id, ids);
      }
      // B2: งานย่อยชนิด content → สร้างคอนเทนต์ผูกงานอัตโนมัติ (best-effort)
      await materializeContentSubtasks(admin, row!.id, body.brand_id ?? null, subRows, actor.id);
    }
  }

  // คอนเทนต์พ่วง (จากแม่แบบงาน) — สร้างคอนเทนต์ผูกกับงานนี้อัตโนมัติ (status=draft, brand ตามงาน)
  if (Array.isArray(body.content_items) && body.content_items.length > 0) {
    const blueprints = body.content_items.filter((c) => c?.title?.trim());
    for (const ci of blueprints) {
      let cno = await nextContentNo(admin);
      const cids = (Array.isArray(ci.assignee_ids) ? ci.assignee_ids : (ci.assignee_id ? [ci.assignee_id] : [])).filter(Boolean) as string[];
      const crow = { content_no: cno, title: ci.title.trim(), task_id: row.id, brand_id: body.brand_id || null, post_type: ci.post_type || null, platforms: ci.platforms ?? [], status: "draft", created_by: actor.id, assignee_ids: cids, assignee_id: cids[0] ?? null };
      let { error: cErr } = await admin.from("erp_creative_content").insert(crow);
      if (cErr && /duplicate|unique/i.test(cErr.message)) { cno = await nextContentNo(admin); ({ error: cErr } = await admin.from("erp_creative_content").insert({ ...crow, content_no: cno })); }
    }
  }

  // แพลตฟอร์ม m2m → junction (Phase A) — map code→id; ยังเขียน text[] คู่ขนานไว้ (insertRow) เป็น fallback
  if (Array.isArray(body.platforms) && body.platforms.length) {
    const { data: pf } = await admin.from("erp_platforms").select("id, code").in("code", body.platforms);
    const links = (pf ?? []).map((p) => ({ task_id: row!.id, platform_id: p.id as string }));
    if (links.length) await admin.from("erp_creative_task_platforms").insert(links);
  }

  // SKU / Parent SKU m2m → junction (② คง sku_id/parent_sku_id เดิม = ตัวแรก เป็น fallback)
  const skuIds = [...new Set((Array.isArray(body.sku_ids) ? body.sku_ids : (body.sku_id ? [body.sku_id] : [])).filter(Boolean))];
  if (skuIds.length) await admin.from("erp_creative_task_skus").insert(skuIds.map((s) => ({ task_id: row!.id, sku_id: s })));
  const parentIds = [...new Set((Array.isArray(body.parent_sku_ids) ? body.parent_sku_ids : (body.parent_sku_id ? [body.parent_sku_id] : [])).filter(Boolean))];
  if (parentIds.length) await admin.from("erp_creative_task_parent_skus").insert(parentIds.map((p) => ({ task_id: row!.id, parent_sku_id: p })));

  await writeAudit(admin, {
    action: "create", entityType: "creative_task", entityId: row.id,
    actorId: actor.id, actorName: actor.name, metadata: { task_no: taskNo, title },
  });

  // แจ้งเตือนผู้รับผิดชอบ "ทุกคน" (เจ้าของเลือก 2026-12-14 ข้อ 4 · เดิมแจ้งแค่คนหลัก) — แปลง employee → auth user id ก่อน · ไม่มีบัญชีคู่ = ข้าม · ไม่แจ้งตัวเอง
  {
    const empIds = [...new Set([body.assignee_id, ...taskAssignees].filter(Boolean) as string[])];
    const authIds = [...new Set((await Promise.all(empIds.map((e) => employeeAuthId(admin, e)))).filter(Boolean) as string[])].filter((id) => id !== actor.id);
    for (const authId of authIds) {
      await notify(admin, {
        userId: authId, eventType: "task_assigned",
        title: `มอบหมายงานใหม่: ${title}`, body: taskNo, entityId: row.id, priority: "normal",
      });
    }
  }

  // แจ้งเข้ากลุ่ม LINE ของทีม ตามแม่แบบ (best-effort — ไม่กระทบการสร้างงาน)
  // ส่ง "ทั้งงาน" (flatten + label) เป็นตัวแปร → แม่แบบใช้ {ฟิลด์ใดก็ได้} ของงานได้
  try {
    const { data: full } = await admin.from("erp_creative_tasks").select(SELECT).eq("id", row.id).maybeSingle();
    if (full) {
      const f = full as Record<string, unknown>;
      const empMap = await employeeLabelMap(admin, [f.assignee_id, f.reviewer_id, f.approver_id, f.assigned_by_id, ...taskAssignees].filter(Boolean) as string[]);
      const flat = flattenTask(f, empMap);
      const names = taskAssignees.length ? taskAssignees.map((id) => empMap.get(id)).filter(Boolean).join(", ") : (flat.assignee_label as string) ?? "";
      await pushTasksLineTpl(admin, "new_task", { ...flat, assignees: names, due: flat.due_date, task: `${taskNo} ${title}`.trim(), link: taskLiffLink(String(row.id)), link_full: taskLink(String(row.id)) });
      // Discord ข้อ 1 (lib/discord-events-server · ไม่ throw · ช่วงเงียบเก็บไว้ส่งทีหลัง)
      const { data: who } = actor.id ? await admin.from("user_profiles").select("display_name").eq("id", actor.id).maybeSingle() : { data: null };
      const by = (who as { display_name?: string | null } | null)?.display_name || (actor.name ?? "").split("@")[0] || null;
      await enqueueDiscordEvent(admin, "task_created", { dedupeKey: String(row.id), sendNow: true, createdBy: by, link: taskLink(String(row.id)),
        vars: { task_no: taskNo, title, brand: flat.brand_label, assignees: names, due: flat.due_date ? new Date(`${String(flat.due_date).slice(0, 10)}T00:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }) : "", by } });
    }
  } catch { /* noop */ }

  return { ok: true, id: String(row.id), task_no: taskNo };
}
