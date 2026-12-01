/**
 * หน้าเล็ก "งานของฉัน" ในไลน์ (server) — API /api/line-tasks · หน้า app/a/tasks-view.tsx · กติกา lib/line-task-view
 *
 * ล็อกอินด้วยไลน์: id_token (LIFF) ตรวจกับ LINE ทุกครั้ง → บัญชี ERP (lib/line-erp-user-server) → สิทธิ์เท่าบัญชีนั้น (loadUserAccess)
 * ทุกการแก้ผ่านตัวแก้กลางเดียวกับหน้าเว็บ (ไม่มีทางลัด):
 *   งานหลัก  = updateCreativeTask (lib/creative-task-update-server) — เส้นทางสถานะ · อนุมัติ/ตีกลับต้อง tasks.approve · audit · แจ้งเตือน
 *   งานย่อย  = updateCreativeSubtask (lib/creative-subtask-update-server) — สิทธิ์ผู้ตรวจ/คนทำ · sync เข้าสินค้า · audit
 * ข้อมูลที่โชว์ = ตัวโหลดกลาง: งานรอฉัน (lib/task-inbox-server) · รูป (lib/task-images-server) · ความพร้อมสินค้า (lib/task-readiness-server)
 * ราคาที่โชว์ = ราคาขาย/ราคาขีดฆ่าเท่านั้น (ไม่มีต้นทุน)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { APPROVE_CHANNEL_ID } from "@/lib/approval-token";
import { verifyLineIdToken } from "@/lib/line-employee-portal-db";
import { resolveLineErpUser, type LineErpUser } from "@/lib/line-erp-user-server";
import { loadUserAccess, type CanFn } from "@/lib/menu-pages-server";
import { loadTaskInbox } from "@/lib/task-inbox-server";
import { todayBkk, overdueDays } from "@/lib/task-inbox";
import { listCreativeWorkflow, findTransition, terminalStatusKeys } from "@/lib/creative-statuses-server";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { updateCreativeSubtask } from "@/lib/creative-subtask-update-server";
import { subtaskAssigneesMap, taskAssigneesMap, userIdsReviewers } from "@/lib/creative-tasks-server";
import { loadTaskImages } from "@/lib/task-images-server";
import { loadReadinessParents, loadReadinessRules } from "@/lib/task-readiness-server";
import { readinessKeysFor, taskReadiness } from "@/lib/task-readiness";
import { putLineImage } from "@/lib/line-intake";
import {
  cleanReason, LINE_TASK_MAX_PHOTOS, LINE_TASK_UNDO_MIN, subtaskActionsFor, SUBTASK_STATUS_TEXT, taskActionsFor,
  type LineTaskGate, type LineTaskItem, type SubtaskAction, type TaskAction, type TeamTaskCounts,
} from "@/lib/line-task-view";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const UUID = /^[0-9a-f-]{36}$/i;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export type LineTaskCtx = { admin: Admin; user: LineErpUser; can: CanFn; role: string; lineUserId: string };
export type LineTaskAuth = { ok: true; ctx: LineTaskCtx } | { ok: false; gate: LineTaskGate };

/** id_token → บัญชี ERP + สิทธิ์ · ตรวจไม่ผ่าน = โยน error ภาษาคน (ผู้เรียกตอบ 401) */
export async function lineTaskAuth(admin: Admin, idToken: unknown): Promise<LineTaskAuth> {
  const prof = await verifyLineIdToken(idToken, undefined, APPROVE_CHANNEL_ID);
  const lineUserId = s(prof.sub);
  const r = await resolveLineErpUser(admin, lineUserId);
  if (!r.ok) return { ok: false, gate: r.gate };
  const access = await loadUserAccess(r.user.userId);
  if (!access.active) return { ok: false, gate: "blocked" };
  if (!access.can("tasks.view")) return { ok: false, gate: "no_perm" };
  const { data: p } = await admin.from("user_profiles").select("role").eq("id", r.user.userId).maybeSingle();
  return { ok: true, ctx: { admin, user: r.user, can: access.can, role: s((p as Row | null)?.role) || "viewer", lineUserId } };
}

const actor = (c: LineTaskCtx) => ({ id: c.user.userId, email: c.user.name || null });
const canAsync = (c: LineTaskCtx) => async (perm: string) => c.can(perm);

/* ─────────── งานค้างทั้งทีม (แท็บ "ทั้งทีม" + การ์ดตอบในกลุ่ม) ─────────── */

const TEAM_LIMIT = 100;
const REVIEW_STATUS = "need_review";   // ตรงกับตัวโหลดงานรอฉัน (lib/task-inbox-server)

/** งานที่ยังไม่จบทั้งหมด (ไม่ลบ · สถานะไม่ใช่ปลายทาง) — เรียงเกินกำหนดก่อน แล้วกำหนดส่งใกล้สุด */
async function teamOpenRows(admin: Admin): Promise<Row[]> {
  const terminal = await terminalStatusKeys(admin);
  const { data, error } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, status, due_date, task_type, parent_sku_id, cover_image_r2_key, assignee_id")
    .not("is_active", "is", false).limit(2000);
  if (error) throw new Error("โหลดงานของทีมไม่สำเร็จ ลองใหม่อีกครั้ง");
  const today = todayBkk();
  const due = (r: Row) => s(r.due_date).slice(0, 10);
  return ((data ?? []) as Row[]).filter((r) => !terminal.has(s(r.status))).sort((a, b) => {
    const oa = (overdueDays(due(a) || null, today) ?? -1) > 0 ? 0 : 1, ob = (overdueDays(due(b) || null, today) ?? -1) > 0 ? 0 : 1;
    if (oa !== ob) return oa - ob;
    return (due(a) || "9999") < (due(b) || "9999") ? -1 : (due(a) || "9999") > (due(b) || "9999") ? 1 : 0;
  });
}

/** ยอดรวมของทีม (การ์ดในกลุ่ม — ไม่มีชื่องาน/ชื่อคน) */
export async function loadTeamTaskCounts(admin: Admin): Promise<TeamTaskCounts> {
  const rows = await teamOpenRows(admin);
  const ids = rows.map((r) => s(r.id));
  const asg = await taskAssigneesMap(admin, ids);
  const today = todayBkk();
  return {
    total: rows.length,
    overdue: rows.filter((r) => (overdueDays(s(r.due_date).slice(0, 10) || null, today) ?? -1) > 0).length,
    review: rows.filter((r) => s(r.status) === REVIEW_STATUS).length,
    unassigned: rows.filter((r) => !(asg.get(s(r.id)) ?? []).length && !r.assignee_id).length,
  };
}

/** รายการงานค้างทั้งทีม (≤100 งาน) — รูปปก = รูปปกสินค้าที่ผูก (เหมือนงานรอฉัน) ไม่มีก็รูปปกงาน */
async function loadTeamItems(admin: Admin, label: Map<string, string>): Promise<{ items: LineTaskItem[]; total: number }> {
  const rows = await teamOpenRows(admin);
  const top = rows.slice(0, TEAM_LIMIT);
  const ids = top.map((r) => s(r.id));
  if (!ids.length) return { items: [], total: 0 };
  const typeCodes = [...new Set(top.map((r) => s(r.task_type)).filter(Boolean))];
  const [asg, links, types] = await Promise.all([
    taskAssigneesMap(admin, ids),
    admin.from("erp_creative_task_parent_skus").select("task_id, parent_sku_id").in("task_id", ids),
    typeCodes.length ? admin.from("erp_task_types").select("code, name_th").in("code", typeCodes) : Promise.resolve({ data: [] as Row[] }),
  ]);
  const linkParent = new Map<string, string>();
  for (const r of (links.data ?? []) as Row[]) if (!linkParent.has(s(r.task_id)) && r.parent_sku_id) linkParent.set(s(r.task_id), s(r.parent_sku_id));
  const parentOf = (r: Row) => s(r.parent_sku_id) || linkParent.get(s(r.id)) || "";
  const parentIds = [...new Set(top.map(parentOf).filter(Boolean))];
  const { data: pData } = parentIds.length
    ? await admin.from("parent_skus_v2").select("id, cover_image_r2_key").in("id", parentIds)
    : { data: [] as Row[] };
  const cover = new Map(((pData ?? []) as Row[]).map((p) => [s(p.id), s(p.cover_image_r2_key)]));
  const typeName = new Map(((types.data ?? []) as Row[]).map((r) => [s(r.code), s(r.name_th)]));
  const items: LineTaskItem[] = top.map((r) => ({
    id: s(r.id), task_no: s(r.task_no) || null, title: s(r.title), status: s(r.status), status_label: label.get(s(r.status)) ?? s(r.status),
    due_date: s(r.due_date).slice(0, 10) || null, task_type: typeName.get(s(r.task_type)) || null,
    cover_key: cover.get(parentOf(r)) || s(r.cover_image_r2_key) || null, checks: null, group: "team",
    assignees: (asg.get(s(r.id)) ?? []).map((a) => a.label).filter(Boolean),
  }));
  return { items, total: rows.length };
}

/* ─────────── รายการ ─────────── */

export async function lineTaskList(c: LineTaskCtx): Promise<{ me: { name: string }; items: LineTaskItem[]; counts: Record<string, number> } | { error: string }> {
  const [inbox, wf] = await Promise.all([loadTaskInbox(c.admin, c.user.userId, c.can("tasks.approve")), listCreativeWorkflow(c.admin)]);
  if ("error" in inbox) return { error: inbox.error };
  const label0 = new Map(wf.allStatuses.map((x) => [x.key, x.label]));
  let team: { items: LineTaskItem[]; total: number };
  try { team = await loadTeamItems(c.admin, label0); } catch (e) { return { error: e instanceof Error ? e.message : "โหลดงานของทีมไม่สำเร็จ" }; }
  const label = new Map(wf.allStatuses.map((x) => [x.key, x.label]));
  const items: LineTaskItem[] = [];
  for (const g of ["review", "revision", "assigned"] as const) {
    for (const it of inbox.data[g]) {
      items.push({ id: it.id, task_no: it.task_no, title: it.title, status: it.status, status_label: label.get(it.status) ?? it.status,
        due_date: it.due_date, task_type: it.task_type, cover_key: it.cover_key, checks: it.checks, group: g });
    }
  }
  const today = todayBkk();
  const overdue = items.filter((x) => (overdueDays(x.due_date, today) ?? -1) > 0).length;
  return {
    me: { name: c.user.name },
    items: [...items, ...team.items],
    counts: { team: team.total, review: inbox.data.review.length, mine: inbox.data.revision.length + inbox.data.assigned.length, overdue },
  };
}

/* ─────────── รายละเอียด ─────────── */

export type LineTaskDetail = {
  id: string; task_no: string | null; title: string; description: string | null; status: string; status_label: string;
  due_date: string | null; blocker_reason: string | null; assignees: string[]; reviewers: string[];
  can_claim: boolean; actions: TaskAction[];
  subtasks: { id: string; title: string; status: string; status_label: string; assignees: string[]; review_note: string | null; actions: SubtaskAction[] }[];
  images: { parents: { id: string; code: string; name: string; images: string[]; skus: { code: string; color: string | null; images: string[] }[] }[] };
  products: { id: string; code: string; name: string; skus: { code: string; color: string | null; list_price: number | null; fake_price: number | null }[] }[];
  readiness: { label: string; ok: boolean; issues: string[] }[];
  comments: { author: string; body: string; at: string }[];
};

export async function lineTaskDetail(c: LineTaskCtx, taskId: string): Promise<{ data: LineTaskDetail } | { error: string; status: number }> {
  if (!UUID.test(taskId)) return { error: "รหัสงานไม่ถูกต้อง", status: 400 };
  const { admin } = c;
  const { data: t, error } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, description, status, due_date, task_type, blocker_reason, is_active, assignee_id, reviewer_id, approver_id")
    .eq("id", taskId).maybeSingle();
  if (error) return { error: "โหลดงานไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
  const task = t as Row | null;
  if (!task || task.is_active === false) return { error: "ไม่พบงานนี้ (อาจถูกลบแล้ว)", status: 404 };

  const [wf, asg, revSet, subs, imgs, parents, rules, cm] = await Promise.all([
    listCreativeWorkflow(admin),
    taskAssigneesMap(admin, [taskId]),
    userIdsReviewers(admin, taskId),
    admin.from("erp_creative_subtasks").select("id, title, status, assignee_id, config, sort_order").eq("task_id", taskId).order("sort_order", { ascending: true }),
    loadTaskImages(admin, taskId),
    loadReadinessParents(admin, taskId),
    loadReadinessRules(admin),
    admin.from("erp_creative_comments").select("author_name, body, created_at").eq("task_id", taskId).order("created_at", { ascending: false }).limit(5),
  ]);
  const label = new Map(wf.allStatuses.map((x) => [x.key, x.label]));
  const terminal = new Set(wf.allStatuses.filter((x) => x.is_terminal).map((x) => x.key));
  const status = s(task.status);
  const assignees = (asg.get(taskId) ?? []).map((a) => a.label).filter(Boolean);
  const reviewerIds = new Set([...revSet, s(task.reviewer_id), s(task.approver_id)].filter(Boolean));
  const isManager = c.role === "admin" || c.role === "manager";
  const iAmReviewer = isManager || reviewerIds.has(c.user.userId) || c.can("task_subtask.approve");

  const subRows = ((subs.data ?? []) as Row[]).filter((r) => s(r.status) !== "canceled");
  const subAsg = await subtaskAssigneesMap(admin, subRows.map((r) => s(r.id)));
  const subtasks = subRows.map((r) => {
    const id = s(r.id);
    const list = subAsg.get(id) ?? [];
    const worker = list.some((a) => a.id === c.user.userId) || s(r.assignee_id) === c.user.userId || list.length === 0;
    const cfg = (r.config ?? {}) as Row;
    return {
      id, title: s(r.title) || "งานย่อย", status: s(r.status), status_label: SUBTASK_STATUS_TEXT[s(r.status)] ?? s(r.status),
      assignees: list.map((a) => a.label), review_note: s(cfg.review_note) || null,
      actions: terminal.has(status) || !c.can("tasks.edit") ? [] : subtaskActionsFor(s(r.status), { worker, reviewer: iAmReviewer }),
    };
  });

  const actions = terminal.has(status) && status !== "done" ? [] : taskActionsFor(wf.transitions, status,
    { edit: c.can("tasks.edit"), approve: c.can("tasks.approve") }, subtasks.length > 0, (k) => label.get(k) ?? k);

  // รูป: Parent → SKU (key ล้วน · หน้าเว็บย่อผ่าน /api/r2-image)
  const imgParents = imgs.ok ? imgs.data.parents.map((p) => ({
    id: p.id, code: p.code, name: p.name, images: p.images.map((i) => i.key).slice(0, 24),
    skus: p.skus.map((k) => ({ code: k.code, color: k.color, images: k.images.map((i) => i.key).slice(0, 8) })),
  })) : [];
  // สินค้า + ความพร้อม (ตัวเช็กเดียวกับปุ่ม "ตรวจเร็ว" · ร้านค้ายังไม่โหลด = ข้ามข้อ "ลงร้าน")
  const rp = parents.ok ? parents.parents : [];
  const keys = readinessKeysFor(rules, s(task.task_type)).filter((k) => k !== "platform");
  const readiness = rp.length ? taskReadiness(rp, keys).map((x) => ({ label: x.label, ok: x.ok, issues: x.issues.slice(0, 4) })) : [];
  const products = rp.map((p) => ({ id: p.id, code: p.code, name: p.name,
    skus: p.skus.map((k) => ({ code: k.code, color: k.color_th, list_price: k.list_price, fake_price: k.fake_price })) }));

  return {
    data: {
      id: taskId, task_no: s(task.task_no) || null, title: s(task.title), description: s(task.description) || null,
      status, status_label: label.get(status) ?? status, due_date: s(task.due_date) || null, blocker_reason: s(task.blocker_reason) || null,
      assignees, reviewers: [], can_claim: !terminal.has(status) && assignees.length === 0 && !s(task.assignee_id) && c.can("tasks.edit"),
      actions, subtasks, images: { parents: imgParents }, products, readiness,
      comments: ((cm.data ?? []) as Row[]).map((r) => ({ author: s(r.author_name), body: s(r.body).slice(0, 400), at: s(r.created_at) })),
    },
  };
}

/* ─────────── เปลี่ยนสถานะ / ย้อน / รับงาน / งานย่อย ─────────── */

type ActResult = { ok: true; undo?: { from: string; to: string } | null; message: string } | { ok: false; error: string; status: number };

/** หมายเหตุ + รูปประกอบ (ข้อ 3) → ความเห็นในงาน (เห็นในหน้าเว็บ) */
async function addReviewNote(c: LineTaskCtx, taskId: string, text: string, photos: string[]) {
  if (!text && !photos.length) return;
  const body = `${text}${photos.length ? `${text ? "\n" : ""}(แนบรูป ${photos.length} รูปจากไลน์)` : ""}`;
  await c.admin.from("erp_creative_comments").insert({ task_id: taskId, author_id: c.user.userId, author_name: c.user.name || null, body, mentions: [] });
}

/** รูปที่อัปผ่าน /api/line-tasks/photo ของงานนี้ + คนนี้เท่านั้น */
async function ownPhotos(c: LineTaskCtx, taskId: string, keys: unknown): Promise<string[]> {
  const list = Array.isArray(keys) ? keys.map(s).filter(Boolean).slice(0, LINE_TASK_MAX_PHOTOS) : [];
  if (!list.length) return [];
  const { data } = await c.admin.from("erp_creative_attachments").select("r2_key").eq("task_id", taskId).eq("uploaded_by", c.user.userId).in("r2_key", list);
  return ((data ?? []) as Row[]).map((r) => s(r.r2_key));
}

export async function lineTaskTransition(c: LineTaskCtx, taskId: string, to: string, reasonRaw: unknown, photoKeys: unknown): Promise<ActResult> {
  if (!UUID.test(taskId)) return { ok: false, error: "รหัสงานไม่ถูกต้อง", status: 400 };
  if (!c.can("tasks.edit")) return { ok: false, error: "บัญชีนี้ยังไม่มีสิทธิ์แก้งาน", status: 403 };
  const { data: cur } = await c.admin.from("erp_creative_tasks").select("status").eq("id", taskId).maybeSingle();
  const from = s((cur as Row | null)?.status);
  const tr = await findTransition(c.admin, from, to);
  if (!tr) return { ok: false, error: "สถานะงานเปลี่ยนไปแล้ว — โหลดใหม่แล้วลองอีกครั้ง", status: 409 };
  const reason = cleanReason(reasonRaw);
  const needReason = tr.kind === "revise" || tr.kind === "reject";
  if (needReason && !reason) return { ok: false, error: "ต้องพิมพ์เหตุผลก่อนตีกลับ", status: 400 };
  const photos = needReason ? await ownPhotos(c, taskId, photoKeys) : [];
  const body = ["approve", "reject", "revise"].includes(tr.kind)
    ? { action: tr.kind, to, comment: reason || null }
    : { action: "transition", to, comment: reason || null };
  const r = await updateCreativeTask(c.admin, taskId, body, actor(c), canAsync(c));
  if (!r.ok) return { ok: false, error: r.error, status: r.status };
  await addReviewNote(c, taskId, reason, photos).catch(() => undefined);
  return { ok: true, undo: { from, to }, message: `เปลี่ยนเป็น "${tr.label || to}" แล้ว` };
}

/**
 * ย้อนการเปลี่ยนสถานะของตัวเอง (ภายใน 10 นาที) — ต้องเป็นสถานะเดิมที่เพิ่งเปลี่ยน + มีประวัติว่าคนนี้เปลี่ยนจริง
 * ไม่มีเส้นทางย้อนในระบบ (เช่น อนุมัติแล้ว → รอตรวจ) = ย้อนแบบข้ามขั้นได้เฉพาะกรณีนี้ (คืนค่าที่ตัวเองเพิ่งทำ)
 */
export async function lineTaskUndo(c: LineTaskCtx, taskId: string, from: string, to: string): Promise<ActResult> {
  if (!UUID.test(taskId) || !from || !to) return { ok: false, error: "ข้อมูลย้อนกลับไม่ครบ", status: 400 };
  const { data: cur } = await c.admin.from("erp_creative_tasks").select("status").eq("id", taskId).maybeSingle();
  if (s((cur as Row | null)?.status) !== to) return { ok: false, error: "สถานะงานเปลี่ยนไปแล้ว ย้อนจากที่นี่ไม่ได้ — แก้ในหน้าเว็บแทน", status: 409 };
  const since = new Date(Date.now() - LINE_TASK_UNDO_MIN * 60_000).toISOString();
  const { data: logs } = await c.admin.from("audit_logs").select("id, action").eq("entity_type", "creative_task").eq("entity_id", taskId)
    .eq("actor_id", c.user.userId).gte("created_at", since).order("created_at", { ascending: false }).limit(5);
  const mine = ((logs ?? []) as Row[]).some((l) => [`status:${from}→${to}`, "task_approve", "task_revise", "task_reject"].includes(s(l.action)));
  if (!mine) return { ok: false, error: `ย้อนได้ภายใน ${LINE_TASK_UNDO_MIN} นาที และเฉพาะที่คุณเปลี่ยนเอง`, status: 409 };
  const back = await findTransition(c.admin, to, from);
  // ข้ามขั้นได้เฉพาะ "คืนค่าที่ตัวเองเพิ่งเปลี่ยน" (ตรวจประวัติแล้วด้านบน) — ตัวแก้กลางยังจดประวัติ/แจ้งเตือนตามปกติ
  const r = await updateCreativeTask(c.admin, taskId, { action: "transition", to: from, force: !back }, actor(c),
    async (perm) => (perm === "tasks.approve" && !back ? true : c.can(perm)));
  if (!r.ok) return { ok: false, error: r.error, status: r.status };
  await writeAudit(c.admin, { action: "line_task.undo", entityType: "creative_task", entityId: taskId, actorId: c.user.userId, actorName: c.user.name || null, metadata: { from: to, to: from } }).catch(() => undefined);
  return { ok: true, undo: null, message: "ย้อนกลับแล้ว" };
}

export async function lineTaskClaim(c: LineTaskCtx, taskId: string): Promise<ActResult> {
  if (!UUID.test(taskId)) return { ok: false, error: "รหัสงานไม่ถูกต้อง", status: 400 };
  if (!c.can("tasks.edit")) return { ok: false, error: "บัญชีนี้ยังไม่มีสิทธิ์แก้งาน", status: 403 };
  const r = await updateCreativeTask(c.admin, taskId, { action: "claim" }, actor(c), canAsync(c));
  return r.ok ? { ok: true, undo: null, message: "รับงานแล้ว — งานนี้อยู่ในแท็บ \"ฉันทำอยู่\"" } : { ok: false, error: r.error, status: r.status };
}

export async function lineSubtaskSet(c: LineTaskCtx, taskId: string, subtaskId: string, to: string, reasonRaw: unknown, photoKeys: unknown): Promise<ActResult> {
  if (!UUID.test(taskId) || !UUID.test(subtaskId)) return { ok: false, error: "รหัสงานไม่ถูกต้อง", status: 400 };
  if (!c.can("tasks.edit")) return { ok: false, error: "บัญชีนี้ยังไม่มีสิทธิ์แก้งาน", status: 403 };
  const { data: cur } = await c.admin.from("erp_creative_subtasks").select("status").eq("id", subtaskId).eq("task_id", taskId).maybeSingle();
  if (!cur) return { ok: false, error: "ไม่พบงานย่อยนี้", status: 404 };
  const from = s((cur as Row).status);
  const reason = cleanReason(reasonRaw);
  if (to === "revision_requested" && !reason) return { ok: false, error: "ต้องพิมพ์เหตุผลก่อนขอแก้", status: 400 };
  const photos = to === "revision_requested" ? await ownPhotos(c, taskId, photoKeys) : [];
  const body: Row = { subtask_id: subtaskId, status: to };
  if (reason) body.comment = reason;
  if (photos.length) body.revise_images = photos.map((k, i) => ({ r2_key: k, index: i + 1, reason }));
  const r = await updateCreativeSubtask(c.admin, taskId, body, { id: c.user.userId, email: c.user.name || null, role: c.role }, canAsync(c));
  if (r.status >= 400) return { ok: false, error: s(r.body.error) || "บันทึกไม่สำเร็จ", status: r.status };
  return { ok: true, undo: null, message: `งานย่อย: ${SUBTASK_STATUS_TEXT[to] ?? to}${from === to ? "" : " แล้ว"}` };
}

/** รูปประกอบตีกลับจากมือถือ (ข้อ 3) → R2 + ไฟล์แนบของงาน (เห็นในหน้าเว็บ) */
export async function lineTaskPhoto(c: LineTaskCtx, taskId: string, file: { bytes: Uint8Array; type: string; name: string }): Promise<{ ok: true; key: string } | { ok: false; error: string; status: number }> {
  if (!UUID.test(taskId)) return { ok: false, error: "รหัสงานไม่ถูกต้อง", status: 400 };
  if (!c.can("tasks.edit")) return { ok: false, error: "บัญชีนี้ยังไม่มีสิทธิ์แก้งาน", status: 403 };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { ok: false, error: "รองรับเฉพาะรูป JPG / PNG / WEBP", status: 400 };
  if (file.bytes.byteLength > 8 * 1024 * 1024) return { ok: false, error: "รูปใหญ่เกิน 8 MB", status: 413 };
  const key = await putLineImage("creative-review-line", file.bytes, file.type);
  const { error } = await c.admin.from("erp_creative_attachments").insert({
    task_id: taskId, kind: "image", label: "รูปประกอบตีกลับ (จากไลน์)", r2_key: key, file_name: file.name.slice(0, 200) || "line-photo.jpg",
    content_type: file.type, size_bytes: file.bytes.byteLength, uploaded_by: c.user.userId,
  });
  if (error) return { ok: false, error: "บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
  await writeAudit(c.admin, { action: "line_task.photo", entityType: "creative_task", entityId: taskId, actorId: c.user.userId, actorName: c.user.name || null, metadata: { r2_key: key } }).catch(() => undefined);
  return { ok: true, key };
}

/** ลบรูปประกอบที่เพิ่งแนบแต่ไม่ได้ใช้ (กดเอาออกก่อนส่ง) — เฉพาะรูปของคนนี้ในงานนี้ · ไฟล์ R2 เก็บไว้ (ไม่ลบถาวร) */
export async function lineTaskPhotoRemove(c: LineTaskCtx, taskId: string, key: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!UUID.test(taskId) || !key) return { ok: false, error: "ข้อมูลไม่ครบ", status: 400 };
  const { error } = await c.admin.from("erp_creative_attachments").delete().eq("task_id", taskId).eq("uploaded_by", c.user.userId).eq("r2_key", key);
  if (error) return { ok: false, error: "เอารูปออกไม่สำเร็จ", status: 500 };
  await writeAudit(c.admin, { action: "line_task.photo_remove", entityType: "creative_task", entityId: taskId, actorId: c.user.userId, actorName: c.user.name || null, metadata: { r2_key: key } }).catch(() => undefined);
  return { ok: true };
}
