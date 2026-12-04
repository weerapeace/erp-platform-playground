/**
 * ✏️ แก้งานย่อย (Creative Subtask) ฝั่งเซิร์ฟเวอร์ — ของกลาง (ย้ายมาจาก PATCH /api/creative-tasks/[id]/subtasks 2026-11-30)
 *   ใช้ที่: PATCH /api/creative-tasks/[id]/subtasks (หน้าเว็บ) · หน้าเล็ก "งานของฉัน" ในไลน์ (lib/line-task-view-server · ล็อกอินด้วยไลน์)
 *   ทำครบเหมือนเดิมทุกบรรทัด: ช่วย/ถอนตัวเอง · สิทธิ์อนุมัติ/ขอแก้/ยกเลิก · เส้นทางสถานะงานย่อย · เริ่มงาน/ยกเลิกเริ่ม
 *   · sync รูป/ข้อความเข้าสินค้า (อนุมัติ) / ถอดกลับ (ขอแก้/ยกเลิก) · แจ้งเตือน + กลุ่มไลน์ตอนส่งงาน · audit · เลื่อนสถานะงานหลัก
 *   ผู้เรียกต้องเช็กสิทธิ์ tasks.edit เอง · actor.role = role ใน user_profiles · can = เช็กสิทธิ์รายตัวของคนนั้น
 *   คืน { status, body } — ผู้เรียกแปลงเป็นคำตอบ HTTP เอง
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditChangeMeta } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { subtaskAssigneesMap, setSubtaskAssignees, notify, userIdsReviewers, recomputeTaskStatusFromSubtasks, pushTasksLineTpl, employeeLabelMap, taskLink, isSubtaskWorker } from "@/lib/creative-tasks-server";
import { terminalStatusKeys } from "@/lib/creative-statuses-server";
import { applySubtaskSync, reverseSubtaskSync, restoreSkuImagesBackup } from "@/lib/subtask-sync";
import { taskLiffLink } from "@/lib/line-task-view";
import { syncDraftFromSubtask } from "@/lib/creative-studio-review-sync-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SubtaskActor = { id: string | null; email: string | null; role: string };
export type SubtaskUpdateResult = { status: number; body: Record<string, unknown> };
const R = (body: Record<string, unknown>, status = 200): SubtaskUpdateResult => ({ status, body });

// หมายเหตุ: "config" ต้องอยู่ในนี้ ไม่งั้น PATCH จะทิ้ง config → กด 💾 ในงาน (arrange_print/platform_notes) ไม่บันทึก
// ผู้เรียกทุกที่ส่ง config "เต็ม" (…sub.config + คีย์ที่แก้) จึงเป็นการแทนที่ทั้งก้อนอย่างปลอดภัย
const EDITABLE = new Set(["title", "title_en", "description", "assignee_id", "status", "due_date", "required_before_next", "sort_order", "image_sync_targets", "config"]);

export async function updateCreativeSubtask(
  admin: Admin, taskId: string, body: Record<string, unknown>, actor: SubtaskActor, can: (perm: string) => Promise<boolean>,
): Promise<SubtaskUpdateResult> {
  const id = taskId;
  const user = actor.id ? { id: actor.id, email: actor.email } : null;
  const subtaskId = String(body.subtask_id ?? "");
  if (!subtaskId) return R({ error: "subtask_id required" }, 400);

  // งานแม่ (ผู้สร้าง + ผู้ตรวจ) + รายชื่อผู้ตรวจ (m2m) + role ผู้ใช้ — ใช้คุมสิทธิ์ละเอียด
  const [{ data: parent }, role, reviewerSet, { data: curSub }] = await Promise.all([
    admin.from("erp_creative_tasks").select("created_by, reviewer_id, task_no, title, status").eq("id", id).maybeSingle(),
    Promise.resolve(actor.role),
    userIdsReviewers(admin, id),
    admin.from("erp_creative_subtasks").select("*").eq("id", subtaskId).maybeSingle(),   // แถวเต็ม = ค่าเดิมไว้จดประวัติ
  ]);
  const wasApproved = ((curSub as { status?: string } | null)?.status) === "approved";
  const isManager = role === "admin" || role === "manager";
  const isCreator = !!user?.id && user.id === (parent?.created_by as string | null);
  // ผู้ตรวจ = อยู่ในรายชื่อผู้ตรวจหลายคน หรือ reviewer_id เดี่ยว (เผื่อข้อมูลเก่า)
  const isReviewer = !!user?.id && (reviewerSet.has(user.id) || user.id === (parent?.reviewer_id as string | null));

  // ── พนักงานเพิ่ม/เอาตัวเองออกเป็นผู้ช่วย (self-join) — กันมั่วระดับ 1: เฉพาะตัวเอง · เฉพาะงานยังไม่จบ · audit + แจ้งคนสร้าง ──
  if (body.self_join === true || body.self_leave === true) {
    if (!user?.id) return R({ error: "ต้องเข้าสู่ระบบ" }, 401);
    const status = ((curSub as { status?: string } | null)?.status) ?? "";
    if (body.self_join === true) {
      if (["approved", "canceled", "posted", "done"].includes(status))
        return R({ error: "งานย่อยนี้จบแล้ว เพิ่มตัวเองไม่ได้" }, 400);
      const { data: curA } = await admin.from("erp_creative_subtask_assignees").select("user_id").eq("subtask_id", subtaskId);
      const set = new Set(((curA ?? []) as { user_id: string }[]).map((r) => r.user_id));
      if (!set.has(user.id)) {
        await admin.from("erp_creative_subtask_assignees").insert({ subtask_id: subtaskId, user_id: user.id });
        await writeAudit(admin, { action: "subtask:self_join", entityType: "creative_subtask", entityId: subtaskId, actorId: user.id, actorName: user.email ?? null, metadata: { task_id: id } });
        const creator = parent?.created_by ? String(parent.created_by) : "";
        if (creator && creator !== user.id) {
          const who = (await employeeLabelMap(admin, [user.id])).get(user.id) ?? "";
          await notify(admin, { userId: creator, eventType: "subtask_self_join", title: `${who} เพิ่มตัวเองช่วยงานย่อย`, body: `${parent?.task_no ? parent.task_no + " " : ""}${parent?.title ?? ""}`.trim() || null, linkUrl: `/tasks?task=${id}`, entityId: id });
        }
      }
    } else {
      await admin.from("erp_creative_subtask_assignees").delete().eq("subtask_id", subtaskId).eq("user_id", user.id);
      // ไม่เหลือผู้รับผิดชอบแล้ว + งานยัง "กำลังทำ" → ย้อนกลับเป็นยังไม่เริ่ม (todo)
      // เคสจริง: เผลอกด Start แล้วไม่ได้ทำ → กดออก งานต้องกลับไปรอคนมารับ ไม่ค้างเป็น "กำลังทำ" ที่ไม่มีใครทำ
      let backToTodo = false;
      const { data: leftA } = await admin.from("erp_creative_subtask_assignees").select("user_id").eq("subtask_id", subtaskId);
      const left = ((leftA ?? []) as { user_id: string }[]).map((r) => r.user_id);
      if (left.length === 0 && status === "in_progress") {
        await admin.from("erp_creative_subtasks").update({ status: "todo", updated_at: new Date().toISOString() }).eq("id", subtaskId);
        backToTodo = true;
      }
      // ช่องผู้รับผิดชอบเดี่ยว (ระบบเก่า) ยังเป็นชื่อเรา → ย้ายเป็นคนที่เหลือ (ไม่งั้นงานยังโผล่ใน "งานย่อยของฉัน")
      if (((curSub as { assignee_id?: string | null } | null)?.assignee_id) === user.id)
        await admin.from("erp_creative_subtasks").update({ assignee_id: left[0] ?? null }).eq("id", subtaskId);
      await writeAudit(admin, { action: "subtask:self_leave", entityType: "creative_subtask", entityId: subtaskId, actorId: user.id, actorName: user.email ?? null, metadata: { task_id: id, back_to_todo: backToTodo } });
    }
    await recomputeTaskStatusFromSubtasks(admin, id);
    const { data: row } = await admin.from("erp_creative_subtasks").select("*").eq("id", subtaskId).maybeSingle();
    const aMap = await subtaskAssigneesMap(admin, [subtaskId]);
    return R({ data: row ? { ...row, assignees: aMap.get(subtaskId) ?? [] } : null, error: null });
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(body)) if (EDITABLE.has(k)) patch[k] = v === "" ? null : v;

  // ⑤ แก้ "ผู้รับผิดชอบ" ได้เฉพาะ admin/ผจก./คนสร้างงานแม่
  //    ยกเว้น "ถอนตัวเองออก" (ออกจากงาน) — ใครก็ทำกับตัวเองได้ ไม่ต้องรอหัวหน้า
  //    เงื่อนไข: รายชื่อใหม่ = รายชื่อเดิมที่เอาตัวเองออกเท่านั้น (เพิ่ม/ถอนคนอื่นยังต้องมีสิทธิ์)
  if (Array.isArray(body.assignee_ids) && !(isManager || isCreator)) {
    const nextIds = (body.assignee_ids as string[]).map(String);
    const { data: curAsg } = await admin.from("erp_creative_subtask_assignees").select("user_id").eq("subtask_id", subtaskId);
    const curIds = ((curAsg ?? []) as { user_id: string }[]).map((a) => String(a.user_id));
    const selfLeave = !!user?.id
      && curIds.includes(user.id)
      && !nextIds.includes(user.id)
      && curIds.filter((id) => id !== user.id).sort().join(",") === [...nextIds].sort().join(",");
    if (!selfLeave)
      return R({ error: "คุณไม่มีสิทธิ์เปลี่ยนผู้รับผิดชอบงานย่อย (ถอนตัวเองออกได้เท่านั้น)" }, 403);
  }
  // ④ อนุมัติ (status → approved) ได้เฉพาะ admin/ผจก./ผู้ตรวจของงาน (หรือมีสิทธิ์ task_subtask.approve)
  if (patch.status === "approved" && !(isManager || isReviewer || await can("task_subtask.approve")))
    return R({ error: "คุณไม่มีสิทธิ์อนุมัติงานย่อยนี้" }, 403);
  if (patch.status === "revision_requested" && !(isManager || isReviewer || await can("task_subtask.revise")))
    return R({ error: "คุณไม่มีสิทธิ์ขอแก้งานย่อยนี้" }, 403);
  if (patch.status === "canceled" && !(isManager || await can("task_subtask.cancel")))
    return R({ error: "คุณไม่มีสิทธิ์ยกเลิกงานย่อยนี้" }, 403);
  // ⑧ งานหลักปิดแล้ว (เสร็จ/ยกเลิก) → ห้ามส่ง/อนุมัติงานย่อยต่อ (กันรูป/ข้อความเก่าถูกดันเข้าหน้าสินค้าทับของใหม่)
  if ((patch.status === "approved" || patch.status === "submitted") && parent?.status && (await terminalStatusKeys(admin)).has(String(parent.status)))
    return R({ error: "งานหลักปิดไปแล้ว — ส่ง/อนุมัติงานย่อยต่อไม่ได้ (ถ้าจำเป็นให้ย้อนสถานะงานหลักก่อน)" }, 400);
  // ⑨ ห้ามอนุมัติงานที่ตัวเองเป็นคนทำ — ยกเว้นหัวหน้า/แอดมิน หรือผู้มีสิทธิ์ "อนุมัติงานย่อย"
  if (patch.status === "approved" && user?.id && !isManager && !(await can("task_subtask.approve"))
    && await isSubtaskWorker(admin, subtaskId, user.id, (curSub as { assignee_id?: string | null } | null)?.assignee_id ?? null))
    return R({ error: "อนุมัติงานที่ตัวเองทำไม่ได้ — ให้ผู้ตรวจคนอื่นหรือหัวหน้าเป็นคนอนุมัติ" }, 403);
  // ย้อนสถานะงานย่อยที่ "อนุมัติแล้ว" (เช่น approved → submitted) — เฉพาะ admin/ผจก./ผู้ตรวจ
  if (wasApproved && patch.status && patch.status !== "approved" && !(isManager || isReviewer || await can("task_subtask.approve")))
    return R({ error: "คุณไม่มีสิทธิ์ย้อนสถานะงานย่อยที่อนุมัติแล้ว" }, 403);
  // ── กฎเส้นทางสถานะงานย่อย (server-side) — กันข้ามขั้น เช่น todo → approved โดยไม่ผ่านส่งงาน ──
  // (UI แสดงเฉพาะปุ่มที่ถูกต้องอยู่แล้ว — ตรงนี้กันยิงตรง/บั๊ก · สถานะเก่า/ไม่รู้จัก = ปล่อยผ่านกันข้อมูลค้าง)
  if (typeof patch.status === "string") {
    const SUB_TRANSITIONS: Record<string, string[]> = {
      todo: ["in_progress", "submitted", "canceled"],
      in_progress: ["todo", "submitted", "canceled"],
      submitted: ["approved", "revision_requested", "canceled"],
      revision_requested: ["in_progress", "submitted", "canceled"],
      approved: ["submitted", "revision_requested", "canceled", "posted", "done"],
      canceled: ["todo", "in_progress"],
      posted: ["approved"],
      done: ["approved", "submitted"],
    };
    const fromSt = ((curSub as { status?: string } | null)?.status) ?? "";
    const toSt = patch.status as string;
    const allowed = SUB_TRANSITIONS[fromSt];
    if (toSt !== fromSt && allowed && !allowed.includes(toSt))
      return R({ error: `เปลี่ยนสถานะงานย่อยจาก "${fromSt}" ไป "${toSt}" ไม่ได้ (ข้ามขั้นตอน)` }, 400);
  }

  if (Array.isArray(body.assignee_ids)) {
    const { data: curA } = await admin.from("erp_creative_subtask_assignees").select("user_id").eq("subtask_id", subtaskId);
    const oldSet = new Set(((curA ?? []) as { user_id: string }[]).map((r) => r.user_id));
    await setSubtaskAssignees(admin, subtaskId, body.assignee_ids as string[]);
    patch.assignee_id = (body.assignee_ids as string[])[0] || null; // sync legacy single field
    // แจ้งเตือนเฉพาะคนที่เพิ่งถูกเพิ่ม (ไม่เตือนตัวเอง/คนเดิม)
    const added = (body.assignee_ids as string[]).filter((uid) => uid && !oldSet.has(uid) && uid !== user?.id);
    if (added.length) {
      const { data: sub } = await admin.from("erp_creative_subtasks").select("title").eq("id", subtaskId).maybeSingle();
      const subTitle = ((sub as { title?: string } | null)?.title) ?? "งานย่อย";
      const taskLabel = `${parent?.task_no ? parent.task_no + " " : ""}${parent?.title ?? ""}`.trim();
      await Promise.all(added.map((uid) => notify(admin, { userId: uid, eventType: "subtask_assigned", priority: "normal", title: `มอบหมายงานย่อย: ${subTitle}`, body: taskLabel || null, linkUrl: `/tasks?task=${id}`, entityId: id })));
    }
  }

  // ⑦ "เริ่มงาน" = คนกดเป็นผู้รับผิดชอบ "คนเดียว" (ลบคนอื่นออก — งานย่อย 1 งาน = ผู้ทำ 1 คน)
  //    "ยกเลิกเริ่มงาน" (กลับเป็นยังไม่เริ่ม) = คืนผู้รับผิดชอบ "ทั้งหมด" ที่มีอยู่ก่อนเริ่ม · ส่งงาน/อนุมัติแล้วยกเลิกไม่ได้
  if (patch.status === "in_progress" && user?.id && !Array.isArray(body.assignee_ids)) {
    // เก็บ "ผู้รับผิดชอบเดิมทั้งหมด" ก่อนเริ่ม ไว้ใน config.pre_start_assignees → ใช้คืนทั้งหมดตอนยกเลิกเริ่ม
    const [{ data: curRow }, { data: curA }] = await Promise.all([
      admin.from("erp_creative_subtasks").select("config, assignee_id").eq("id", subtaskId).eq("task_id", id).maybeSingle(),
      admin.from("erp_creative_subtask_assignees").select("user_id").eq("subtask_id", subtaskId),
    ]);
    const legacy = (curRow as { assignee_id?: string | null } | null)?.assignee_id ?? null;
    const junction = ((curA ?? []) as { user_id: string }[]).map((r) => r.user_id).filter(Boolean);
    const before = junction.length ? junction : (legacy ? [legacy] : []);
    const prevCfg = (((curRow as { config?: Record<string, unknown> } | null)?.config) ?? {}) as Record<string, unknown>;
    patch.config = { ...prevCfg, pre_start_assignees: before };
    // เริ่มงาน = คนกดเป็นผู้ทำคนเดียว (ลบคนอื่น) + ช่องผู้รับผิดชอบเดี่ยวเป็นคนนี้ด้วย (เดิมค้างชื่อคนเก่า → งานไปโผล่ใน "งานย่อยของฉัน" ของคนอื่น)
    await setSubtaskAssignees(admin, subtaskId, [user.id]);
    patch.assignee_id = user.id;
  } else if (patch.status === "todo" && user?.id && !Array.isArray(body.assignee_ids)) {
    const { data: cur } = await admin.from("erp_creative_subtasks").select("status, assignee_id, config").eq("id", subtaskId).eq("task_id", id).maybeSingle();
    const curStatus = (cur as { status?: string } | null)?.status;
    if (curStatus === "submitted" || curStatus === "approved")
      return R({ error: "ส่งงานแล้ว ยกเลิกการเริ่มงานไม่ได้" }, 400);
    // ยกเลิกเริ่ม = คืน "ผู้รับผิดชอบทั้งหมด" ที่เก็บไว้ตอนเริ่ม · ไม่มี snapshot → ใช้ assignee_id เดิม · ไม่มีเลย → ว่าง
    const prevCfg = (((cur as { config?: Record<string, unknown> } | null)?.config) ?? {}) as Record<string, unknown>;
    const snapshot = Array.isArray(prevCfg.pre_start_assignees) ? (prevCfg.pre_start_assignees as string[]).filter(Boolean) : null;
    const def = (cur as { assignee_id?: string | null } | null)?.assignee_id ?? null;
    // def = คนที่กดเริ่ม (ระบบใหม่ตั้งไว้ตอนเริ่ม) → ไม่ใช่ "เจ้าของเดิม" ห้ามคืนเป็นตัวเอง
    const restore = snapshot && snapshot.length ? snapshot : (def && def !== user.id ? [def] : []);
    await setSubtaskAssignees(admin, subtaskId, restore);
    patch.assignee_id = restore[0] ?? null;
    // ล้าง snapshot หลังคืนค่าแล้ว
    const restCfg: Record<string, unknown> = { ...prevCfg };
    delete restCfg.pre_start_assignees;
    patch.config = restCfg;
  }
  let row: Record<string, unknown> | null = null;
  if (Object.keys(patch).length > 1) {
    const { data, error } = await admin.from("erp_creative_subtasks").update(patch).eq("id", subtaskId).eq("task_id", id).select("*").single();
    if (error) return R({ error: friendlyDbError(error.message) }, 400);
    row = data as Record<string, unknown>;
  } else {
    const { data } = await admin.from("erp_creative_subtasks").select("*").eq("id", subtaskId).maybeSingle();
    row = data as Record<string, unknown> | null;
  }
  // บันทึกประวัติแยกตามการกระทำ — อนุมัติ/ขอแก้/ยกเลิก/ส่งงาน เห็นชัดใน audit log (ไม่รวมเป็น "update" หมด)
  const fromStatus = ((curSub as { status?: string } | null)?.status) ?? null;
  const toStatus = typeof patch.status === "string" ? patch.status : null;
  const auditAction = toStatus === "approved" ? "subtask:approve"
    : toStatus === "revision_requested" ? "subtask:revise"
    : toStatus === "canceled" ? "subtask:cancel"
    : toStatus === "submitted" ? "subtask:submit"
    : toStatus && toStatus !== fromStatus ? "subtask:status" : "subtask:update";
  await writeAudit(admin, {
    action: auditAction, entityType: "creative_task", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: {
      task_no: parent?.task_no ?? null, title: parent?.title ?? null,
      subtask_id: subtaskId, subtask_title: (row?.title as string) ?? null,
      ...(toStatus ? { status_from: fromStatus, status_to: toStatus } : {}),
      // ค่าเดิม → ใหม่ (curSub = แถวก่อนแก้) · config/รูปที่ส่งเข้าสินค้า = ก้อนข้อมูลภายใน จดแค่ว่าแก้รายละเอียด
      ...auditChangeMeta(curSub as Record<string, unknown> | null, patch, { opaque: ["config", "image_sync_targets"] }),
    },
  });

  // ⑥ Sync เข้าสินค้า (best-effort) — อนุมัติ → ส่งรูป/ข้อความเข้า Parent SKU/SKU · ขอแก้/ยกเลิก → ถอดกลับ
  const reason = typeof body.comment === "string" ? body.comment.trim() : "";
  if (patch.status === "approved" && row) {
    try {
      await applySubtaskSync(admin, row as Parameters<typeof applySubtaskSync>[1], { actorId: user?.id ?? null });
      // "ย้าย" รูปที่ส่งเข้าสินค้าแล้ว — เคลียร์ draft sku_images ออกจากงานย่อย (รูปไปอยู่ที่อัลบั้ม Parent SKU/SKU แล้ว · ไฟล์ R2 ใช้ร่วมกัน ไม่ลบ)
      const ist = (row.image_sync_targets as Record<string, unknown> | null) ?? null;
      if (ist && Object.keys((ist.sku_images as Record<string, unknown>) ?? {}).length) {
        // สำรอง sku_images ไว้ (sku_images_backup) — ถ้าตีกลับแก้ทีหลังจะคืนให้ช่างเห็น ไม่หาย
        const moved = { ...ist, sku_images_backup: ist.sku_images, sku_images: {}, moved_to_product: true };
        await admin.from("erp_creative_subtasks").update({ image_sync_targets: moved }).eq("id", subtaskId);
        if (row) row.image_sync_targets = moved;
      }
    } catch { /* sync พลาดไม่ทำให้อนุมัติพัง */ }
  } else if ((patch.status === "revision_requested" || patch.status === "canceled")) {
    try { await reverseSubtaskSync(admin, subtaskId, { actorId: user?.id ?? null, reason: reason || null }); } catch { /* ถอดพลาดไม่ทำให้บันทึกพัง */ }
    try { await restoreSkuImagesBackup(admin, subtaskId); } catch { /* คืนรูปสำรองพลาดไม่กระทบ */ }
    // รูปที่ผู้ตรวจชี้ว่าต้องแก้ (เลือกได้หลายรูป + เหตุผลต่อรูป) → เก็บใน config ให้ช่างเห็นบนการ์ด
    const rawImgs = Array.isArray(body.revise_images) ? (body.revise_images as unknown[]) : [];
    const reviseImages = rawImgs.slice(0, 30).map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const key = String(o.r2_key ?? "").trim();
      return key ? { r2_key: key, file_name: o.file_name ? String(o.file_name).slice(0, 200) : null, index: Number(o.index) || null, reason: String(o.reason ?? "").trim().slice(0, 300) } : null;
    }).filter((x): x is { r2_key: string; file_name: string | null; index: number | null; reason: string } => !!x);
    if (reason || reviseImages.length) {
      try {
        const cfg = (row?.config as Record<string, unknown>) ?? {};
        await admin.from("erp_creative_subtasks").update({
          config: { ...cfg, review_note: reason || null, review_status: patch.status, review_images: reviseImages.length ? reviseImages : null },
        }).eq("id", subtaskId);
      } catch { /* noop */ }
    }
  }
  // ย้อนจาก "อนุมัติแล้ว" → สถานะอื่น (เช่น submitted) → ถอดข้อมูลที่ส่งเข้าสินค้าออก (revise/cancel ถอดในบล็อกบนแล้ว)
  if (wasApproved && patch.status && !["approved", "revision_requested", "canceled"].includes(String(patch.status))) {
    try { await reverseSubtaskSync(admin, subtaskId, { actorId: user?.id ?? null, reason: "revert from approved" }); } catch { /* noop */ }
    try { await restoreSkuImagesBackup(admin, subtaskId); } catch { /* noop */ }
  }

  // ④ ส่งงาน (status → submitted) → แจ้งเตือน ผู้ตรวจ + admin/ผจก. ให้มากดอนุมัติ
  if (patch.status === "submitted") {
    try {
      const { data: mgrs } = await admin.from("user_profiles").select("id").in("role", ["admin", "manager"]);
      const recipients = new Set<string>([...((mgrs ?? []) as { id: string }[]).map((m) => m.id)]);
      if (parent?.reviewer_id) recipients.add(String(parent.reviewer_id));
      recipients.delete(String(user?.id ?? "")); // ไม่ต้องเตือนตัวเอง
      const subTitle = String(row?.title ?? "งานย่อย");
      const taskLabel = `${parent?.task_no ? parent.task_no + " " : ""}${parent?.title ?? ""}`.trim();
      await Promise.all([...recipients].map((uid) => notify(admin, {
        userId: uid, eventType: "subtask_submitted", priority: "high",
        title: `รออนุมัติงานย่อย: ${subTitle}`, body: taskLabel || null,
        linkUrl: `/tasks?task=${id}`, entityId: id,
      })));
      // แจ้งเข้ากลุ่ม LINE ของทีม ตามแม่แบบ (best-effort) — ส่งทั้งแถวงานย่อย + บริบทงาน → ใช้ {ฟิลด์ใดก็ได้}
      const submitter = user?.id ? (await employeeLabelMap(admin, [user.id])).get(user.id) ?? null : null;
      // {link} ใน LINE = หน้าเล็ก "งานของฉัน" ที่งานนี้ (ล็อกอินด้วยไลน์ · อนุมัติ/ขอแก้งานย่อยได้เลย · 2026-11-30 ข้อ 2) — งานเต็มบนเว็บ = {link_full}
      await pushTasksLineTpl(admin, "subtask_submitted", { ...(row ?? {}), subtask: subTitle, task: taskLabel, submitter, task_no: parent?.task_no, link: taskLiffLink(String(id)), link_full: taskLink(String(id)) });
    } catch { /* แจ้งเตือนล้มเหลวไม่ทำให้บันทึกพัง */ }
  }

  // เลื่อนสถานะงานหลักอัตโนมัติตามงานย่อย (เมื่อสถานะงานย่อยเปลี่ยน) — best-effort
  if ("status" in patch) { try { await recomputeTaskStatusFromSubtasks(admin, id); } catch { /* ไม่ให้กระทบการบันทึกงานย่อย */ } }
  // Creative Studio รอบ 6: งานย่อยจากแบบร่าง Studio → สถานะแบบร่างเปลี่ยนตาม (from_studio = กดมาจากหน้า Studio เอง ไม่ต้องวนกลับ)
  if ("status" in patch && row && body.from_studio !== true) { try { await syncDraftFromSubtask(admin, row, { id: user?.id ?? null, email: user?.email ?? null }); } catch { /* best-effort */ } }

  const aMap = await subtaskAssigneesMap(admin, [subtaskId]);
  return R({ data: row ? { ...row, assignees: aMap.get(subtaskId) ?? [] } : null, error: null });
}
