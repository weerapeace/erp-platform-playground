/**
 * ✏️ แก้งานหลัก (Creative Task) ฝั่งเซิร์ฟเวอร์ — ของกลาง (ย้ายมาจาก PATCH /api/creative-tasks/[id] 2026-11-30)
 *   ใช้ที่: PATCH /api/creative-tasks/[id] (หน้าเว็บ) · ประตู Claude (update_task / link_product / change_task_status — lib/mcp/erp-task-tools-server)
 *   ทำครบเหมือนเดิม: แก้ฟิลด์ทั่วไป · เปลี่ยนสถานะตามเส้นทางกลาง (findTransition) · อนุมัติ/ตีกลับ (สิทธิ์ tasks.approve)
 *   · ปิดงานที่ยังมีงานย่อยค้าง (ถามก่อน = 409 code open_subtasks) · รับงาน · ผู้รับผิดชอบ/ผู้ตรวจ/สินค้า m2m · audit · แจ้งเตือน
 *   ผู้เรียกต้องเช็กสิทธิ์ tasks.edit เอง · can = เช็กสิทธิ์เพิ่ม (tasks.approve)
 */
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendTaskReviewCard } from "@/lib/task-review-card-server";
import { writeAudit, auditChangeMeta } from "@/lib/audit";
import { SELECT, flattenTask, validateTaskFields } from "@/app/api/creative-tasks/shared";
import { canTransition as canTransitionDB, findTransition, getStatusMeta, REVIEW_KINDS } from "@/lib/creative-statuses-server";
import { listingGateMissing } from "@/lib/task-listing-check-server";
import { isProgressStage, listingGateText, REVIEW_STATUS } from "@/lib/task-review-flow";
import { syncTaskProgressStage } from "@/lib/task-progress-stage-server";
import { taskLiffLink } from "@/lib/line-task-view";
import { pushTasksLineTpl, taskLink, notify, employeeLabelMap, employeeAuthId, setTaskAssignees, taskAssigneesMap, setTaskReviewers, taskReviewersMap, userIdsReviewers } from "@/lib/creative-tasks-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type UpdateTaskFail = { ok: false; status: number; error: string; extra?: Record<string, unknown> };
export type UpdateTaskResult = { ok: true; data: Record<string, unknown> } | UpdateTaskFail;
type PatchBody = Record<string, unknown> & { action?: string; to?: string; comment?: string | null; actor?: string };

// ฟิลด์ที่แก้ผ่าน PATCH ธรรมดาได้ (กันเขียนทับคอลัมน์ระบบ)
const EDITABLE = new Set([
  "title", "description", "task_type", "brand_id", "campaign_id", "sku_id", "product_name",
  "priority", "progress_percent", "assignee_id", "reviewer_id", "approver_id", "assigned_by_id",
  "start_date", "due_date", "asset_status", "platforms",
  "drive_folder_url", "final_asset_url", "published_url", "blocker_reason",
  "cover_image_r2_key", "reference_html", "reference_images",
]);

// งานย่อยที่ยัง "ไม่จบ" — ถ้าปิดงานหลักทั้งที่ยังมีพวกนี้ จะค้างในคิวรอตรวจ/งานของฉันไปตลอด (เคยค้าง 43 ชิ้น)
const OPEN_SUB_STATUSES = ["todo", "in_progress", "submitted", "revision_requested"];

/**
 * ด่านก่อนปิดงานหลัก (ไปสถานะจบ เช่น เสร็จ/ยกเลิก)
 * - ยังมีงานย่อยค้าง + ไม่ได้ยืนยัน → 409 code "open_subtasks" (หน้าเว็บถามผู้ใช้ก่อน)
 * - ยืนยันแล้ว (close_open_subtasks: true) → ยกเลิกงานย่อยที่ค้างให้ + บันทึกประวัติ แล้วค่อยปิดงาน
 */
async function guardOpenSubtasks(
  admin: Admin, taskId: string, confirmed: boolean, actor: { id: string | null; email: string | null }, friendly: (m: string) => string,
): Promise<UpdateTaskFail | null> {
  const { data } = await admin.from("erp_creative_subtasks").select("id, title, status").eq("task_id", taskId).in("status", OPEN_SUB_STATUSES);
  const open = (data ?? []) as { id: string; title: string | null; status: string }[];
  if (!open.length) return null;
  const submitted = open.filter((s) => s.status === "submitted").length;
  if (!confirmed) {
    return {
      ok: false, status: 409,
      error: `ยังมีงานย่อยที่ยังไม่จบ ${open.length} ชิ้น${submitted ? ` (รอตรวจ ${submitted} ชิ้น)` : ""} — ถ้าปิดงาน งานย่อยเหล่านี้จะถูกยกเลิก`,
      extra: { code: "open_subtasks", open: open.length, submitted },
    };
  }
  const { error } = await admin.from("erp_creative_subtasks").update({ status: "canceled", updated_at: new Date().toISOString() }).in("id", open.map((s) => s.id));
  if (error) return { ok: false, status: 400, error: friendly(error.message) };
  await writeAudit(admin, {
    action: "subtask:auto_cancel", entityType: "creative_task", entityId: taskId, actorId: actor.id, actorName: actor.email,
    metadata: { reason: "task_closed", count: open.length, submitted, subtasks: open.map((s) => ({ id: s.id, title: s.title, status_from: s.status })) },
  });
  return null;
}

export async function loadTask(admin: Admin, id: string) {
  const { data, error } = await admin.from("erp_creative_tasks").select(SELECT).eq("id", id).maybeSingle();
  if (error) return { error: error.message, row: null as Record<string, unknown> | null };
  return { error: null, row: (data as Record<string, unknown> | null) };
}

export async function updateCreativeTask(
  admin: Admin, id: string, body: PatchBody, actor: { id: string | null; email: string | null },
  can: (perm: string) => Promise<boolean> | boolean, friendly: (msg: string) => string = (m) => m,
): Promise<UpdateTaskResult> {
  const { row: current, error: loadErr } = await loadTask(admin, id);
  if (loadErr) return { ok: false, status: 500, error: friendly(loadErr) };
  if (!current) return { ok: false, status: 404, error: "ไม่พบงาน" };

  const action = body.action ?? "update";
  const patch: Record<string, unknown> = {};
  let auditAction = "update";
  let notifyTarget: { empId: string | null; eventType: string; title: string } | null = null;

  if (action === "transition") {
    // เปลี่ยนสถานะตาม workflow (อ่านจาก DB) — force=true ข้ามกฎ (โหมดย้ายอิสระบน Canvas / แอดมินตั้งสถานะ)
    const to = String(body.to ?? "");
    const from = String(current.status);
    const force = body.force === true;
    const meta = await getStatusMeta(admin, to);
    if (force) {
      // ข้ามขั้นตอนได้เฉพาะผู้มีสิทธิ์อนุมัติงาน — กันพนักงานลากงานตัวเองข้ามไป "อนุมัติแล้ว/เสร็จ"
      if (!(await can("tasks.approve"))) return { ok: false, status: 403, error: "ย้ายสถานะแบบข้ามขั้นตอน ต้องมีสิทธิ์ \"อนุมัติงาน\"" };
      if (!meta) return { ok: false, status: 400, error: "สถานะไม่ถูกต้อง" };
    } else {
      const tr = await findTransition(admin, from, to);
      if (!tr) return { ok: false, status: 400, error: `เปลี่ยนสถานะจาก "${from}" ไป "${to}" ไม่ได้` };
      // เส้นทางชนิด อนุมัติ/ไม่ผ่าน/ให้แก้ = การตัดสินผลงาน → ต้องมีสิทธิ์อนุมัติงาน (เดิมใช้แค่สิทธิ์แก้งาน = กดผ่านงานตัวเองได้)
      if (REVIEW_KINDS.has(tr.kind) && !(await can("tasks.approve")))
        return { ok: false, status: 403, error: "การอนุมัติ/ตีกลับงาน ต้องมีสิทธิ์ \"อนุมัติงาน\"" };
    }
    // 🏬 ลงร้านครบก่อนค่อยส่งตรวจ (เจ้าของเลือก 2026-12-14 แบบ A) — ทุกทาง (เว็บ/LINE/Claude/ย้ายเองอัตโนมัติ) · คนที่มีสิทธิ์อนุมัติ "บังคับตั้งสถานะ" ข้ามได้
    if (to === REVIEW_STATUS && from !== REVIEW_STATUS && (!force || !actor.id)) {
      const miss = await listingGateMissing(admin, id).catch(() => null);
      if (miss) { const m = listingGateText(miss); return { ok: false, status: 409, error: m.th, extra: { code: "listing_incomplete", missing: miss, error_en: m.en } }; }
    }
    if (meta?.is_terminal) {
      const blocked = await guardOpenSubtasks(admin, id, body.close_open_subtasks === true, { id: actor.id, email: actor.email }, friendly);
      if (blocked) return blocked;
    }
    patch.status = to;
    patch.progress_percent = meta ? meta.progress_percent : current.progress_percent;
    if (meta?.is_approval_gate) patch.approval_status = "pending";
    if (meta?.is_terminal) patch.completed_at = new Date().toISOString();
    if (typeof body.comment === "string" && body.comment.trim()) patch.blocker_reason = body.comment.trim();
    auditAction = `status:${from}→${to}`;
    if (meta?.is_approval_gate) notifyTarget = { empId: (current.reviewer_id as string) ?? null, eventType: "task_need_review", title: `งานรอตรวจ: ${current.title}` };
  } else if (action === "approve" || action === "reject" || action === "revise") {
    // อนุมัติ / ไม่ผ่าน / ตีกลับแก้ — ต้องมีสิทธิ์ tasks.approve. ปลายทาง (to) มาจาก transition
    if (!(await can("tasks.approve"))) return { ok: false, status: 403, error: "ต้องมีสิทธิ์ \"อนุมัติงาน\"" };
    const to = String(body.to ?? "");
    if (to && !(await canTransitionDB(admin, String(current.status), to))) {
      return { ok: false, status: 400, error: "เปลี่ยนสถานะไม่ได้ตาม workflow" };
    }
    const approvalMap: Record<string, string> = { approve: "approved", reject: "rejected", revise: "revision" };
    patch.approval_status = approvalMap[action];
    if (to) {
      const meta = await getStatusMeta(admin, to);
      if (meta?.is_terminal) {
        const blocked = await guardOpenSubtasks(admin, id, body.close_open_subtasks === true, { id: actor.id, email: actor.email }, friendly);
        if (blocked) return blocked;
      }
      patch.status = to;
      patch.progress_percent = meta ? meta.progress_percent : current.progress_percent;
      if (meta?.is_terminal) patch.completed_at = new Date().toISOString();
    }
    if (action !== "approve" && typeof body.comment === "string") patch.blocker_reason = body.comment.trim() || null;
    const label = action === "approve" ? "อนุมัติงาน" : action === "reject" ? "ตีกลับ (ไม่ผ่าน)" : "ขอให้แก้ไข";
    auditAction = `task_${action}`;
    notifyTarget = { empId: (current.assignee_id as string) ?? null, eventType: `task_${action}`, title: `${label}: ${current.title}` };
  } else if (action === "claim") {
    // 🙋 รับงาน = ใส่ตัวเองเป็นผู้รับผิดชอบ (เจ้าของขอ 2026-11-11: งานโหมดใหม่ส่วนใหญ่ไม่มีผู้รับผิดชอบ → พนักงานกดแก้สินค้าไม่ได้)
    // รับได้เฉพาะงานที่ "ยังไม่มีผู้รับผิดชอบเลย" (กันทับชื่อคนอื่น / กดพร้อมกัน) และงานยังไม่ปิด
    if (!actor.id) return { ok: false, status: 401, error: "ต้องเข้าสู่ระบบก่อน" };
    const curMeta = await getStatusMeta(admin, String(current.status));
    if (curMeta?.is_terminal) return { ok: false, status: 400, error: `งานนี้ปิดแล้ว (สถานะ "${curMeta.label}") — รับงานไม่ได้` };
    const { data: curA } = await admin.from("erp_creative_task_assignees").select("user_id").eq("task_id", id);
    if ((curA ?? []).length > 0 || current.assignee_id)
      return { ok: false, status: 409, error: "งานนี้มีผู้รับผิดชอบแล้ว — รีเฟรชเพื่อดูชื่อล่าสุด", extra: { code: "already_assigned" } };
    await setTaskAssignees(admin, id, [actor.id]);
    patch.assignee_id = actor.id;
    auditAction = "task_claim";
  } else {
    // ── ล็อกงานที่ปิดจบแล้ว (สถานะ terminal เช่น เสร็จ/ยกเลิก) — ห้ามแก้ฟิลด์ทั่วไป ต้องย้อนสถานะก่อน ──
    const curMeta = await getStatusMeta(admin, String(current.status));
    if (curMeta?.is_terminal)
      return { ok: false, status: 400, error: `งานนี้ปิดแล้ว (สถานะ "${curMeta.label}") — ย้อนสถานะก่อนจึงจะแก้ไขได้` };
    // ── ตรวจข้อมูลก่อนบันทึก (วันที่/ความสำคัญ/เปอร์เซ็นต์) — กันข้อมูลเพี้ยนเข้า DB ──
    const vErr = validateTaskFields(body);
    if (vErr) return { ok: false, status: 400, error: vErr };
    // ── ผู้ตรวจ = คนที่กดผ่านงานย่อยได้ → ตั้ง/เปลี่ยนได้เฉพาะคนสร้างงาน หรือผู้มีสิทธิ์อนุมัติงาน ──
    //    (กันพนักงานใส่ชื่อตัวเองเป็นผู้ตรวจ แล้วกดผ่านงานเพื่อดันรูป/ข้อความเข้าหน้าสินค้า) · เช็กก่อนเขียนอะไรลง DB
    const wantRev = Array.isArray(body.reviewer_ids) ? [...new Set((body.reviewer_ids as string[]).filter(Boolean))] : null;
    const curRev = wantRev ? await userIdsReviewers(admin, id) : null;
    const revChanged = (!!wantRev && !!curRev && (wantRev.length !== curRev.size || wantRev.some((u) => !curRev.has(u))))
      || ("reviewer_id" in body && ((body.reviewer_id as string | null) || null) !== ((current.reviewer_id as string | null) ?? null))
      || ("approver_id" in body && ((body.approver_id as string | null) || null) !== ((current.approver_id as string | null) ?? null));
    if (revChanged && actor.id !== current.created_by && !(await can("tasks.approve")))
      return { ok: false, status: 403, error: "เปลี่ยนผู้ตรวจได้เฉพาะคนสร้างงาน หรือผู้มีสิทธิ์ \"อนุมัติงาน\"" };
    // แก้ฟิลด์ทั่วไป — เฉพาะ field ที่อนุญาต
    for (const [k, v] of Object.entries(body)) {
      if (k === "action" || k === "actor") continue;
      if (EDITABLE.has(k)) patch[k] = v === "" ? null : v;
    }
    // m2m: Parent SKU / SKU (quick edit) — แทนที่ทั้งชุด + sync ฟิลด์เดี่ยว legacy
    const mParents = Array.isArray(body.parent_sku_ids) ? [...new Set((body.parent_sku_ids as string[]).filter(Boolean))] : null;
    const mSkus = Array.isArray(body.sku_ids) ? [...new Set((body.sku_ids as string[]).filter(Boolean))] : null;
    if (mParents) {
      await admin.from("erp_creative_task_parent_skus").delete().eq("task_id", id);
      if (mParents.length) await admin.from("erp_creative_task_parent_skus").insert(mParents.map((p) => ({ task_id: id, parent_sku_id: p })));
      patch.parent_sku_id = mParents[0] ?? null;
      patch.readiness_at = null;   // สินค้าเปลี่ยน → ให้คำนวณความพร้อมใหม่เบื้องหลัง (lib/task-readiness-server)
    }
    if (mSkus) {
      await admin.from("erp_creative_task_skus").delete().eq("task_id", id);
      if (mSkus.length) await admin.from("erp_creative_task_skus").insert(mSkus.map((s) => ({ task_id: id, sku_id: s })));
      patch.sku_id = mSkus[0] ?? null;
    }
    // m2m: ผู้รับผิดชอบงานหลักหลายคน — แทนที่ทั้งชุด + sync ฟิลด์เดี่ยว legacy (assignee_id = ตัวแรก)
    const mAssignees = Array.isArray(body.assignee_ids) ? [...new Set((body.assignee_ids as string[]).filter(Boolean))] : null;
    if (mAssignees) {
      const { data: cur } = await admin.from("erp_creative_task_assignees").select("user_id").eq("task_id", id);
      const oldSet = new Set(((cur ?? []) as { user_id: string }[]).map((r) => r.user_id));
      await setTaskAssignees(admin, id, mAssignees);
      patch.assignee_id = mAssignees[0] ?? null;
      // แจ้งเตือนเฉพาะคนที่เพิ่งถูกเพิ่ม (ไม่เตือนตัวเอง/คนเดิม)
      const added = mAssignees.filter((uid) => !oldSet.has(uid) && uid !== actor.id);
      for (const uid of added) await notify(admin, { userId: uid, eventType: "task_assigned", priority: "normal", title: `มอบหมายงาน: ${current.title}`, body: String(current.task_no ?? ""), linkUrl: `/tasks?task=${id}`, entityId: id });
    }
    // m2m: ผู้ตรวจหลายคน — แทนที่ทั้งชุด + sync reviewer_id เดี่ยว (= ตัวแรก) · แจ้งคนที่เพิ่งถูกเพิ่ม
    const mReviewers = Array.isArray(body.reviewer_ids) ? [...new Set((body.reviewer_ids as string[]).filter(Boolean))] : null;
    if (mReviewers) {
      const { data: curR } = await admin.from("erp_creative_task_reviewers").select("user_id").eq("task_id", id);
      const oldR = new Set(((curR ?? []) as { user_id: string }[]).map((r) => r.user_id));
      await setTaskReviewers(admin, id, mReviewers);
      patch.reviewer_id = mReviewers[0] ?? null;
      for (const uid of mReviewers.filter((u) => !oldR.has(u) && u !== actor.id)) await notify(admin, { userId: uid, eventType: "task_need_review", priority: "normal", title: `เป็นผู้ตรวจงาน: ${current.title}`, body: String(current.task_no ?? ""), linkUrl: `/tasks?task=${id}`, entityId: id });
    }
    if (Object.keys(patch).length === 0) return { ok: false, status: 400, error: "ไม่มีข้อมูลให้แก้ไข" };
    // เปลี่ยนผู้รับผิดชอบ → แจ้งคนใหม่
    if ("assignee_id" in patch && patch.assignee_id && patch.assignee_id !== current.assignee_id) {
      notifyTarget = { empId: String(patch.assignee_id), eventType: "task_assigned", title: `มอบหมายงาน: ${current.title}` };
    }
  }

  patch.updated_at = new Date().toISOString();
  const { data: updated, error } = await admin.from("erp_creative_tasks").update(patch).eq("id", id).select(SELECT).single();
  if (error) return { ok: false, status: 400, error: friendly(error.message) };

  await writeAudit(admin, {
    action: auditAction, entityType: "creative_task", entityId: id,
    actorId: actor.id, actorName: actor.email,
    // จดค่าเดิม → ใหม่ (current = แถวก่อนแก้) · ก้อน HTML/รูปอ้างอิง จดแค่ว่า "แก้รายละเอียด"
    metadata: {
      task_no: current.task_no, title: current.title,
      ...auditChangeMeta(current as Record<string, unknown>, patch, { opaque: ["reference_html", "reference_images"] }),
    },
  });

  // 📤 เข้า "รอตรวจ" → การ์ดมีปุ่ม อนุมัติ/ขอแก้ ใน Discord (ตั้งช่องทางที่ ui_config task_review_flow · lib/task-review-flow)
  if (patch.status === "need_review" && current.status !== "need_review") {
    // + LINE กลุ่มครีเอทีฟ "ส่งงานรอตรวจ" (แม่แบบ task_submitted · ปิดได้ที่กล่องรอตรวจบนผัง / ศูนย์ LINE · เจ้าของเลือก 2026-12-16 ข้อ ก1)
    const line = async () => {
      let submitter = actor.email ?? "";
      if (actor.id) {
        const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", actor.id).maybeSingle();
        submitter = (prof as { display_name?: string | null } | null)?.display_name || submitter;
      }
      const c = current as Record<string, unknown>;
      const frac = (d: unknown, t: unknown) => (t != null && Number(t) > 0 ? `${Number(d ?? 0)}/${Number(t)}` : "-");
      await pushTasksLineTpl(admin, "task_submitted", {
        ...c, submitter, readiness: frac(c.readiness_done, c.readiness_total), listing: frac(c.listing_done, c.listing_total),
        link: taskLiffLink(String(id)), link_full: taskLink(String(id)),
      });
    };
    const send = () => Promise.all([sendTaskReviewCard(admin, id, actor), line()]).then(() => undefined, () => undefined);
    try { after(send); } catch { void send(); }
  }

  // 🪜 มีคนย้ายเข้า "กำลังทำ" (เช่น ต้องแก้ → แก้ต่อ) → ขยับเป็น รายละเอียดครบ/ลงร้านครบ ตามความพร้อมจริง (เจ้าของเลือก 2026-12-16)
  if (typeof patch.status === "string" && isProgressStage(patch.status) && patch.status !== current.status) {
    const sync = () => syncTaskProgressStage(admin, id).then(() => undefined, () => undefined);
    try { after(sync); } catch { void sync(); }
  }

  if (notifyTarget?.empId) {
    const authId = await employeeAuthId(admin, notifyTarget.empId);
    if (authId) await notify(admin, { userId: authId, eventType: notifyTarget.eventType, title: notifyTarget.title, body: String(current.task_no ?? ""), entityId: id });
  }

  const [empMap, taMap, trMap] = await Promise.all([
    employeeLabelMap(admin, [updated.assignee_id, updated.reviewer_id, updated.approver_id, updated.assigned_by_id] as string[]),
    taskAssigneesMap(admin, [id]),
    taskReviewersMap(admin, [id]),
  ]);
  const out = flattenTask(updated as Record<string, unknown>, empMap);
  out.assignees = taMap.get(id) ?? [];
  out.reviewers = trMap.get(id) ?? [];
  return { ok: true, data: out };
}
