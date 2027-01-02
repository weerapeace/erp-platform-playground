// ============================================================
// Creative Task Manager — Data Layer (client)
// เรียก API จริงผ่าน apiFetch (แนบ token). ของกลางค่าคงที่จาก lib/creative-tasks
// ============================================================
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { todayBangkok } from "@/lib/date";   // วันนี้ตามเวลาไทย (ไม่ใช่เวลาสากล)
import { isTerminal } from "./use-statuses";
import { pickPostSlot, recTimesForDay, type SlotKind, type SlotPick, type SlotTaken } from "@/lib/content-post-slot";

export type {
  CreativeStatus, CreativePriority, ApprovalStatus, AssetStatus, SubtaskStatus, ContentStatus,
} from "@/lib/creative-tasks";
export {
  STATUS_META, PRIORITY_META, APPROVAL_META, ASSET_META, PRIORITY_RANK,
  TASK_TYPES, PLATFORMS, TRANSITIONS, PRIMARY_ACTIONS, STATUS_PROGRESS,
  ALL_STATUSES, canTransition,
  CONTENT_STATUS_META, CONTENT_DONE, POST_TYPES, HASHTAG_CATEGORIES, splitPostTypes, joinPostTypes,
  priorityLabel, approvalLabel, assetLabel, statusLabelFb, contentStatusLabel, postTypeLabel,
} from "@/lib/creative-tasks";

import type { CreativeStatus, CreativePriority, ApprovalStatus, AssetStatus, SubtaskStatus, ContentStatus } from "@/lib/creative-tasks";
import type { FixedPost, MassCreatePost, MassFreq, MassRawRow } from "@/lib/marketing/mass-plan";
import type { IdeaAsk, IdeaProduct } from "@/lib/marketing/mass-ideas";
import type { BrandProfile } from "@/lib/marketing/brand-profile";
import type { BriefTemplate } from "@/lib/brief-templates";
import type { FitSpec } from "@/lib/social-publish/fit";
import type { TaskImagesPayload } from "@/lib/task-images";
import type { ChecklistSummary } from "@/lib/record-tasks";
import type { QuickCheckParent } from "@/lib/product-listing-checks";
import type { PlanPreset } from "@/lib/content-plan-presets";
import type { JobType } from "@/lib/content-job-types";

// ---- Types (ตรงกับ output ของ /api/creative-tasks) ----
export type CreativeTask = {
  [key: string]: unknown;
  id: string;
  task_no: string | null;
  title: string;
  description: string | null;
  task_type: string | null;
  brand_id: string | null; brand_label: string | null; brand_color: string | null;
  campaign_id: string | null; campaign_label: string | null;
  sku_id: string | null; sku_code: string | null; sku_name: string | null;
  sku_color: string | null; sku_price: number | null; sku_image_key: string | null;
  parent_sku_id: string | null; parent_sku_code: string | null; parent_sku_name: string | null; parent_sku_image_key: string | null;
  product_name: string | null;
  cover_image_r2_key: string | null;
  reference_html?: string | null;   // โน้ต/อ้างอิง (rich text)
  reference_images?: string[];   // รูปประกอบ/บรีฟ (array ของ r2_key) — แสดงใต้รายละเอียด
  arrange_image_keys?: string[]; // งานเรียงพิมพ์: รูป Artwork ที่จะพิมพ์ (จาก subtask config) — โชว์เป็นรูปเล็กบนการ์ด
  /** เช็กลิสต์ในรายละเอียดงาน (lib/creative-task-checklist) — ป้าย "เสร็จ x/y" บนการ์ด · ไม่มีข้อ = ไม่มีค่า */
  checklist?: ChecklistSummary;
  priority: CreativePriority;
  status: CreativeStatus;
  progress_percent: number;
  /** ความพร้อมสินค้าล่าสุด (ผ่าน/ทั้งหมด · null = ยังไม่เคยเช็ก) — แถบบนการ์ด (task-progress.ts · lib/task-readiness-server) */
  readiness_done?: number | null; readiness_total?: number | null; readiness_at?: string | null;
  /** ความพร้อมข้อหลัก (ไม่นับลงร้าน) ครบไหม — server คิด · กฎ 8/8 → รอตรวจ (lib/task-auto-review) */
  readiness_core_ok?: boolean | null; auto_review_at?: string | null;
  /** ความพร้อมชุด ② ลงแพลตฟอร์ม (ร้านที่ลงแล้ว/ทั้งหมด · null = ยังไม่เช็ก) — ป้าย "รอลงสินค้า" (lib/task-review-flow waitingListing) */
  listing_done?: number | null; listing_total?: number | null; listing_at?: string | null;
  assignee_id: string | null; assignee_label: string | null;
  assignees?: SubtaskAssignee[];   // ผู้รับผิดชอบหลายคน (ตั้งเอง ∪ คนเริ่มงานย่อย) — m2m
  reviewer_id: string | null; reviewer_label: string | null;
  reviewers?: SubtaskAssignee[];   // ผู้ตรวจหลายคน — m2m
  approver_id: string | null; approver_label: string | null;
  assigned_by_id?: string | null; assigned_by_label?: string | null;
  start_date: string | null; due_date: string | null; completed_at: string | null;
  approval_status: ApprovalStatus;
  asset_status: AssetStatus;
  platforms: string[] | null;
  drive_folder_url: string | null; final_asset_url: string | null; published_url: string | null;
  blocker_status: string | null; blocker_reason: string | null;
  is_active: boolean;
  created_by: string | null;
  created_by_label?: string | null;   // ชื่อผู้สร้าง (resolve ในหน้ารายละเอียด)
  created_at: string; updated_at: string;
};

export type SubtaskAssignee = { id: string; label: string; color?: string | null; avatar_url?: string | null };
export type CreativeSubtask = {
  id: string; task_id: string; title: string; title_en?: string | null; description: string | null;
  assignee_id: string | null;
  assignees: SubtaskAssignee[];
  attachments?: CreativeAttachment[];
  status: SubtaskStatus; due_date: string | null;
  required_before_next: boolean; sort_order: number;
  subtask_type?: string | null; config?: SubtaskStepConfig;
  content_preview?: { title: string | null; platforms: string[]; post_type: string | null; status: string | null; scheduled_at: string | null; captions: { platform: string; caption: string | null }[] } | null;   // งานย่อยชนิด content — พรีวิวคอนเทนต์ที่ผูก
  image_sync_targets?: { parent_ids?: string[]; sku_ids?: string[]; sku_images?: Record<string, string[]>; image_order?: string[]; replace_map?: Record<string, Record<string, string>> } | null; // ปลายทางรูป + รูปร่างต่อ SKU + จับคู่แทนรูป ตอนส่งงาน
};

export type CreativeComment = {
  id: string; task_id: string; author_id: string | null; author_name: string | null;
  body: string; mentions: string[]; created_at: string;
};

export type CreativeAttachment = {
  id: string; task_id: string; kind: string; label: string | null;
  url: string | null; r2_key: string | null; file_name: string | null;
  content_type: string | null; size_bytes: number | null; created_at: string;
};

export type TaskParentRef = { id: string; code: string | null; name: string | null; image_key?: string | null };
/** parent = Parent SKU ของ SKU ลูกตัวนี้ (มาจาก GET งาน) — ใช้แนะนำตอนงานยังไม่ผูก Parent */
export type TaskSkuRef = { id: string; code: string | null; name: string | null; color?: string | null; price?: number | null; image_key?: string | null; parent?: TaskParentRef | null };
export type TaskDetail = CreativeTask & {
  subtasks: CreativeSubtask[];
  comments: CreativeComment[];
  attachments: CreativeAttachment[];
  skus?: TaskSkuRef[];
  parent_skus?: TaskParentRef[];
  content_count?: number;
};

export type Campaign = {
  id: string; name: string; brand_id: string | null; brand_label: string | null; brand_color: string | null;
  category_id?: string | null; category_label?: string | null; category_color?: string | null; category_icon?: string | null;   // หมวดแคมเปญ
  objective: string | null; status: string; start_date: string | null; end_date: string | null;
  owner_id: string | null; owner_label: string | null; note: string | null; detail_html?: string | null;
  visibility?: string;   // team | private | shared
  shared_user_ids?: string[]; shared_users?: { id: string; name: string }[];
  kind?: "campaign" | "plan";   // plan = แผนโปรโมท (หน้าวางแผน) — ชื่อในรายการขึ้นต้น "แผน · " · หน้าแคมเปญซ่อนแผน
  parent_id?: string | null;    // แผนย่อยอยู่ใต้แคมเปญใหญ่ไหน
  raw_name?: string;            // ชื่อจริง (ไม่มีคำนำหน้า "แผน · ")
};
export const PLAN_NAME_PREFIX = "แผน · ";

export type BrandOption = { id: string; name: string; color: string | null; logo_url?: string | null };

// ---- helpers ----
function today(): string { return todayBangkok(); }

// งานจบแล้ว = สถานะที่ตั้งเป็น "จบงาน" ใน DB (isTerminal) · ยังโหลดสถานะไม่เสร็จ → ใช้รายการเดิมสำรอง
const isClosed = (status: string) => isTerminal(status) || status === "done" || status === "cancelled" || status === "published";
export function isOverdue(t: { due_date: string | null; status: string }): boolean {
  return !!t.due_date && t.due_date < today() && !isClosed(t.status);
}
export function withinThisWeek(t: { due_date: string | null; status: string }): boolean {
  if (!t.due_date) return false;
  const diff = (new Date(t.due_date).getTime() - new Date(today()).getTime()) / 86400000;
  return diff >= 0 && diff <= 7 && !isClosed(t.status);
}

/** Error ที่มีรหัสจาก server (เช่น code "open_subtasks") — ให้หน้าเว็บถามต่อได้แทนแค่โชว์ข้อความ */
export type ApiError = Error & { code?: string; status?: number; data?: Record<string, unknown> };

async function jsonOrThrow(res: Response): Promise<Record<string, unknown>> {
  const j = await res.json().catch(() => ({ error: tr("เครือข่ายผิดพลาด", "Network error") }));
  if (!res.ok || j.error) {
    const err = new Error((j.error as string) || `HTTP ${res.status}`) as ApiError;
    err.status = res.status; err.data = j;
    if (typeof j.code === "string") err.code = j.code;
    throw err;
  }
  return j;
}

// ---- Tasks ----
export type TaskListParams = {
  search?: string; status?: string; priority?: string; task_type?: string;
  campaign_id?: string; assignee_id?: string; brand_id?: string; mine?: boolean;
  sort_by?: string; sort_dir?: "asc" | "desc"; include_inactive?: boolean;
};

export async function listTasks(params: TaskListParams = {}): Promise<CreativeTask[]> {
  const q = new URLSearchParams();
  if (params.search) q.set("search", params.search);
  if (params.status) q.set("status", params.status);
  if (params.priority) q.set("priority", params.priority);
  if (params.task_type) q.set("task_type", params.task_type);
  if (params.campaign_id) q.set("campaign_id", params.campaign_id);
  if (params.assignee_id) q.set("assignee_id", params.assignee_id);
  if (params.brand_id) q.set("brand_id", params.brand_id);
  if (params.mine) q.set("mine", "1");
  if (params.sort_by) q.set("sort_by", params.sort_by);
  if (params.sort_dir) q.set("sort_dir", params.sort_dir);
  if (params.include_inactive) q.set("include_inactive", "1");
  const res = await apiFetch(`/api/creative-tasks?${q.toString()}`);
  const j = await jsonOrThrow(res);
  return (j.data as CreativeTask[]) ?? [];
}

export async function getTask(id: string): Promise<TaskDetail> {
  const res = await apiFetch(`/api/creative-tasks/${id}`);
  const j = await jsonOrThrow(res);
  return j.data as TaskDetail;
}

/** รูปทั้งหมดของงาน แบ่งกลุ่ม Parent / SKU / Description / คอนเทนต์ (ปุ่ม "ดูรูป" ในลิ้นชักงาน · ดูอย่างเดียว) */
export async function getTaskImages(id: string): Promise<TaskImagesPayload> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${id}/images`));
  return j.data as TaskImagesPayload;
}

/** ข้อมูลแผงตรวจสินค้าเร็ว: Description ไทย/อังกฤษ · ชื่อสี · ราคาขาย/ขีดฆ่า · จำนวนรูป (ไม่มีต้นทุน) */
export async function getTaskQuickCheck(id: string): Promise<QuickCheckParent[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${id}/quick-check`));
  return ((j.data as { parents?: QuickCheckParent[] } | null)?.parents) ?? [];
}

export type CreateTaskBody = Partial<Omit<CreativeTask, "id">> & { title: string; platforms?: string[]; subtasks?: { title: string; title_en?: string | null; description?: string | null; assignee_id?: string | null; assignee_ids?: string[]; required_before_next?: boolean; type?: string | null; config?: SubtaskStepConfig }[]; content_items?: TemplateContentItem[] };

export async function createTask(body: CreateTaskBody): Promise<{ id: string; task_no: string }> {
  const res = await apiFetch("/api/creative-tasks", { method: "POST", body: JSON.stringify(body) });
  const j = await jsonOrThrow(res);
  return { id: j.id as string, task_no: j.task_no as string };
}

export async function updateTask(id: string, patch: Record<string, unknown>): Promise<CreativeTask> {
  const res = await apiFetch(`/api/creative-tasks/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
  const j = await jsonOrThrow(res);
  return j.data as CreativeTask;
}

/** 🙋 รับงาน = ใส่ตัวเองเป็นผู้รับผิดชอบ — server รับเฉพาะงานที่ยังไม่มีผู้รับผิดชอบเลย (มีคนรับแล้วตอบ 409) */
export async function claimTask(id: string): Promise<CreativeTask> {
  return updateTask(id, { action: "claim" });
}

// closeOpenSubtasks = ยืนยันแล้วว่า "ปิดงานได้ งานย่อยที่ค้างให้ยกเลิก" (server ตอบ 409 code open_subtasks ถ้ายังไม่ยืนยัน)
export async function transitionTask(id: string, to: string, comment?: string, force?: boolean, closeOpenSubtasks?: boolean): Promise<CreativeTask> {
  return updateTask(id, { action: "transition", to, comment, force, ...(closeOpenSubtasks ? { close_open_subtasks: true } : {}) });
}

export async function approveTask(id: string, action: "approve" | "reject" | "revise", comment?: string, to?: string, closeOpenSubtasks?: boolean): Promise<CreativeTask> {
  return updateTask(id, { action, comment, to, ...(closeOpenSubtasks ? { close_open_subtasks: true } : {}) });
}

export async function deleteTask(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-tasks/${id}`, { method: "DELETE" }));
}

// สร้างโฟลเดอร์ Google Drive ของงาน (ถ้ายังไม่มี) + อัปไฟล์แนบที่ยังไม่ขึ้น Drive → คืนลิงก์ + จำนวนที่อัป
export async function syncTaskDrive(id: string, opts?: { destination_name?: string; folder_name?: string }): Promise<{ url: string | null; uploaded: number; archived: number }> {
  const res = await apiFetch(`/api/creative-tasks/${id}/drive-folder`, { method: "POST", body: opts ? JSON.stringify(opts) : undefined });
  const j = await res.json();
  if (!res.ok || j.error) throw new Error(j.error || tr("สร้างโฟลเดอร์/อัปไฟล์ไม่สำเร็จ", "Couldn't create folder / upload files"));
  return { url: (j.url as string) ?? null, uploaded: Number(j.uploaded ?? 0), archived: Number(j.archived ?? 0) };
}
export type DriveFolderInfo = { configured: boolean; structured: boolean; parent_name?: string; suggested_name?: string; suggested_destination?: string; destinations?: { id: string; name: string }[] };
export async function driveFolderInfo(id: string): Promise<DriveFolderInfo> {
  return await apiFetch(`/api/creative-tasks/${id}/drive-folder`).then((r) => r.json());
}
export async function driveFolderCheckDup(id: string, destination: string, folderName: string): Promise<boolean> {
  const p = new URLSearchParams({ check: "1", destination, folder_name: folderName });
  const j = await apiFetch(`/api/creative-tasks/${id}/drive-folder?${p.toString()}`).then((r) => r.json());
  return !!j.exists;
}

// ---- ฟิลด์ Parent SKU ที่ต้องกรอกก่อนส่งงาน (ค่ากลาง) ----
// ตัวเลือกฟิลด์ = ดึง "ทุกฟิลด์ Parent SKU" จาก field registry กลาง (ไม่ hardcode)
export async function getParentSkuFieldOptions(): Promise<{ col: string; label: string }[]> {
  const j = await jsonOrThrow(await apiFetch("/api/admin/field-registry-v2?module=parent-skus-v2"));
  const fields = (j.fields as { column_name: string | null; field_label: string; is_editable: boolean }[]) ?? [];
  return fields.filter((f) => f.column_name && f.is_editable).map((f) => ({ col: f.column_name as string, label: f.field_label || (f.column_name as string) }));
}
export async function getSubmitRequiredFields(): Promise<string[]> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-submit-settings"));
  return (j.fields as string[]) ?? [];
}
export async function saveSubmitRequiredFields(fields: string[]): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-submit-settings", { method: "PUT", body: JSON.stringify({ fields }) }));
}

// ---- คิวรอตรวจ/อนุมัติ (งานย่อยที่ส่งมาแล้ว) ----
export type ReviewQueueItem = {
  id: string; title: string; description?: string | null; updated_at: string; status: string; approve_target?: string | null;
  task_id: string; task_no: string | null; task_title: string; task_desc?: string | null;
  brand_label: string | null; brand_color: string | null;
  assignees: SubtaskAssignee[]; images: { r2_key: string; file_name: string | null }[];
  image_sync_targets?: { parent_ids?: string[]; sku_ids?: string[]; sku_images?: Record<string, string[]>; product_images?: Record<string, string[]>; product_labels?: Record<string, string>; replace_map?: Record<string, Record<string, string>>; image_order?: string[] } | null;
  dest?: { parents: { id: string; code: string }[]; skus: { id: string; code: string }[] };
};
export async function listReviewQueue(): Promise<ReviewQueueItem[]> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-tasks/review-queue"));
  return (j.data as ReviewQueueItem[]) ?? [];
}

// ---- Subtasks ----
export async function listSubtasks(taskId: string): Promise<CreativeSubtask[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/subtasks`));
  return (j.data as CreativeSubtask[]) ?? [];
}
export async function addSubtask(taskId: string, body: { title: string; title_en?: string | null; description?: string | null; assignee_ids?: string[]; due_date?: string | null; required_before_next?: boolean; type?: string | null; config?: Record<string, unknown> }): Promise<CreativeSubtask> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/subtasks`, { method: "POST", body: JSON.stringify(body) }));
  return j.data as CreativeSubtask;
}
export async function updateSubtask(taskId: string, subtaskId: string, patch: Record<string, unknown>): Promise<CreativeSubtask> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/subtasks`, { method: "PATCH", body: JSON.stringify({ subtask_id: subtaskId, ...patch }) }));
  return j.data as CreativeSubtask;
}
export async function deleteSubtask(taskId: string, subtaskId: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/subtasks?subtask_id=${subtaskId}`, { method: "DELETE" }));
}

// ---- งานย่อยของฉัน (queue พนักงาน) ----
export type MySubtask = {
  id: string; title: string; title_en?: string | null; status: string; due_date: string | null; required_before_next: boolean;
  subtask_type?: string | null; type_color?: string | null; type_icon?: string | null;
  task_id: string; task_no: string | null; task_title: string | null; task_status: string | null; priority?: string | null;
  cover_image_r2_key?: string | null;
};
export async function listMySubtasks(): Promise<MySubtask[]> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-tasks/my-subtasks"));
  return (j.data as MySubtask[]) ?? [];
}

// ---- Comments ----
export async function addComment(taskId: string, body: string, mentions: string[] = []): Promise<CreativeComment> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/comments`, { method: "POST", body: JSON.stringify({ body, mentions }) }));
  return j.data as CreativeComment;
}

export async function updateComment(taskId: string, commentId: string, body: string): Promise<CreativeComment> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/comments`, { method: "PATCH", body: JSON.stringify({ comment_id: commentId, body }) }));
  return j.data as CreativeComment;
}
export async function deleteComment(taskId: string, commentId: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/comments?comment_id=${commentId}`, { method: "DELETE" }));
}

// ---- Attachments ----
export async function addAttachment(taskId: string, body: { kind?: string; label?: string; url?: string; r2_key?: string; file_name?: string; content_type?: string; size_bytes?: number; subtask_id?: string }): Promise<CreativeAttachment> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/attachments`, { method: "POST", body: JSON.stringify(body) }));
  return j.data as CreativeAttachment;
}
export async function deleteAttachment(taskId: string, attId: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-tasks/${taskId}/attachments?attachment_id=${attId}`, { method: "DELETE" }));
}

// ---- Campaigns ----
export type CampaignDetail = {
  campaign: Campaign & { is_active: boolean };
  tasks: CreativeTask[];
  summary: Record<string, number>;
  task_count: number;
};

export async function listCampaigns(includeInactive = false): Promise<Campaign[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-campaigns${includeInactive ? "?include_inactive=1" : ""}`));
  // แผนโปรโมทเลือกเป็น "แคมเปญ" ของโพสต์/งานได้ — ติดคำนำหน้าให้รู้ว่าเป็นแผน (หน้าแคมเปญกรองแผนออกเอง)
  return ((j.data as Campaign[]) ?? []).map((c) => (c.kind === "plan" ? { ...c, raw_name: c.name, name: PLAN_NAME_PREFIX + c.name } : { ...c, raw_name: c.name }));
}
export async function getCampaign(id: string): Promise<CampaignDetail> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-campaigns/${id}`));
  return j.data as CampaignDetail;
}
export async function createCampaign(body: { name: string; brand_id?: string | null; category_id?: string | null; objective?: string | null; start_date?: string | null; end_date?: string | null; owner_id?: string | null; note?: string | null }): Promise<{ id: string }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-campaigns", { method: "POST", body: JSON.stringify(body) }));
  return { id: j.id as string };
}
export async function updateCampaign(id: string, patch: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-campaigns/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
}
export async function deleteCampaign(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-campaigns/${id}`, { method: "DELETE" }));
}

// ---- คลังความรู้ (Knowledge) ----
export type KnowledgePage = { id: string; title: string; body_html: string | null; sort_order: number; updated_at: string };
export async function listKnowledge(): Promise<KnowledgePage[]> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-knowledge"));
  return (j.data as KnowledgePage[]) ?? [];
}
export async function createKnowledge(title: string): Promise<KnowledgePage> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-knowledge", { method: "POST", body: JSON.stringify({ title }) }));
  return j.data as KnowledgePage;
}
export async function updateKnowledge(id: string, patch: { title?: string; body_html?: string | null; sort_order?: number }): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-knowledge/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
}
export async function deleteKnowledge(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-knowledge/${id}`, { method: "DELETE" }));
}

// ---- เทรนด์ (Trends) — 1 เทรนด์ = 1 กระดาน 1 หน้า + เช็คลิสต์สิ่งที่ต้องมี ----
export type { TrendItem } from "@/lib/creative-trends-server";
import type { TrendItem } from "@/lib/creative-trends-server";
import type { TrendChecklist, TrendRefMeta } from "@/lib/creative-trends-meta";

export async function listTrends(opts?: { all?: boolean; ids?: string[] }): Promise<TrendItem[]> {
  const sp = new URLSearchParams();
  if (opts?.all) sp.set("all", "1");
  if (opts?.ids?.length) sp.set("ids", opts.ids.join(","));
  const j = await jsonOrThrow(await apiFetch(`/api/creative-trends${sp.toString() ? `?${sp}` : ""}`));
  return (j.data as TrendItem[]) ?? [];
}
export async function getTrend(id: string): Promise<TrendItem> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-trends/${id}`));
  return j.data as TrendItem;
}
export type TrendPatch = {
  title?: string; summary?: string | null; heat?: string; brand_id?: string | null;
  platforms?: string[]; tags?: string[]; source_url?: string | null;
  start_date?: string | null; end_date?: string | null; checklist?: TrendChecklist; is_active?: boolean;
  ref_images?: string[]; ref_meta?: TrendRefMeta; colors?: string[]; how_to_use?: string | null;
};
export async function createTrend(body: TrendPatch): Promise<TrendItem> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-trends", { method: "POST", body: JSON.stringify(body) }));
  return j.data as TrendItem;
}
export async function updateTrend(id: string, patch: TrendPatch): Promise<TrendItem> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-trends/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
  return j.data as TrendItem;
}
export async function deleteTrend(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-trends/${id}`, { method: "DELETE" }));
}

import type { MassRecipe, PieceType } from "@/lib/marketing/mass-pieces";
import type { MassDraftFull, MassDraftRow, MassDraftSave } from "@/lib/marketing/mass-drafts";
// ---- งานประจำเดือน (หน้าวางแผน) — /api/marketing/content-plan/recurring ----
import type { PlanRule, PlanOccurrence } from "@/lib/content-plan-recurring-rules";
export type { PlanRule, PlanOccurrence };
export const PLAN_RECURRING_SWR = "content-plan:recurring";
export async function listPlanRecurring(opts: { from?: string; to?: string; manage?: boolean } = {}): Promise<{ from: string; to: string; rules: PlanRule[]; occurrences: PlanOccurrence[]; auto_created: number }> {
  const sp = new URLSearchParams();
  if (opts.from) sp.set("from", opts.from);
  if (opts.to) sp.set("to", opts.to);
  if (opts.manage) sp.set("manage", "1");
  const j = await jsonOrThrow(await apiFetch(`/api/marketing/content-plan/recurring${sp.toString() ? `?${sp}` : ""}`));
  return j.data as { from: string; to: string; rules: PlanRule[]; occurrences: PlanOccurrence[]; auto_created: number };
}
export async function savePlanRule(id: string | null, body: Partial<PlanRule> & { restore?: boolean }): Promise<PlanRule> {
  const j = await jsonOrThrow(await apiFetch(id ? `/api/marketing/content-plan/recurring/${id}` : "/api/marketing/content-plan/recurring", { method: id ? "PATCH" : "POST", body: JSON.stringify(body) }));
  return j.data as PlanRule;
}
export async function deletePlanRule(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/marketing/content-plan/recurring/${id}`, { method: "DELETE" }));
}
export async function planOccurrenceAction(recurring_id: string, campaign_date: string, action: "create_task" | "skip" | "reset" | "make_real"): Promise<{ task_id?: string; task_no?: string | null; removed_task?: string | null; content_id?: string }> {
  const j = await jsonOrThrow(await apiFetch("/api/marketing/content-plan/recurring/occurrence", { method: "POST", body: JSON.stringify({ recurring_id, campaign_date, action }) }));
  return (j.data ?? {}) as { task_id?: string; task_no?: string | null; removed_task?: string | null };
}

// ---- Brands (ของกลาง /api/brands) ----
export async function listBrands(): Promise<BrandOption[]> {
  const j = await jsonOrThrow(await apiFetch("/api/brands"));
  // กรองเฉพาะแบรนด์ของเรา (ไม่ใช่ "งานลูกค้า") — ใช้ทุกฟอร์มที่เลือกแบรนด์ใน Creative
  return ((j.data as { id: string; name: string; color: string | null; is_customer_job?: boolean; logo_url?: string | null }[]) ?? [])
    .filter((b) => !b.is_customer_job)
    .map((b) => ({ id: b.id, name: b.name, color: b.color, logo_url: b.logo_url ?? null }));
}

// ---- แต่งหน้าแท็บแบรนด์ในปฏิทินคอนเทนต์ (ต่อแบรนด์ · /api/content-calendar/brand-styles) ----
export type BrandCalStyle = { brand_id: string; accent_color: string | null; bg_image_key: string | null };
export async function listBrandCalStyles(): Promise<BrandCalStyle[]> {
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/brand-styles"));
  return (j.data as BrandCalStyle[]) ?? [];
}
export async function saveBrandCalStyle(s: BrandCalStyle): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/content-calendar/brand-styles", { method: "PUT", body: JSON.stringify(s) }));
}
// ชุดสำเร็จรูป ประเภท+ช่องทาง ของป๊อปเพิ่มแผน (lib/content-plan-presets) — ใช้ร่วมทั้งทีม
export const PLAN_PRESETS_SWR_KEY = "creative:plan-presets";
export async function listPlanPresets(): Promise<PlanPreset[]> {
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/plan-presets"));
  return (j.data as PlanPreset[]) ?? [];
}

// ประเภทงาน (วัตถุประสงค์) ของแผนคอนเทนต์ — ui_config ใช้ร่วมทั้งทีม (lib/content-job-types)
export const JOB_TYPES_SWR_KEY = "creative:job-types";
export async function listJobTypes(): Promise<JobType[]> {
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/job-types"));
  return (j.data as JobType[]) ?? [];
}
export async function postJobTypes(body: { action: "save"; job_type: Partial<JobType> } | { action: "remove" | "restore"; id: string } | { action: "reorder"; ids: string[] }): Promise<JobType[]> {
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/job-types", { method: "POST", body: JSON.stringify(body) }));
  return (j.data as JobType[]) ?? [];
}
/** parent_sku_id ที่ติดป้ายการตลาด NEW IN (ไว้ติ๊กประเภท "สินค้าใหม่" ให้เอง) */
export async function newInParentIds(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/job-types?new_in=" + encodeURIComponent(ids.join(","))));
  return (j.data as string[]) ?? [];
}
export async function postPlanPresets(body: { action: "save"; preset: Partial<PlanPreset> } | { action: "remove" | "restore"; id: string } | { action: "reorder"; ids: string[] }): Promise<PlanPreset[]> {
  const j = await jsonOrThrow(await apiFetch("/api/content-calendar/plan-presets", { method: "POST", body: JSON.stringify(body) }));
  return (j.data as PlanPreset[]) ?? [];
}

// ============================================================
// Content / Social
// ============================================================
export type ContentCaption = { id?: string; platform: string; caption: string | null; hashtags: string | null; caption_type?: string; sort_order?: number };
/** สินค้าในคอนเทนต์ (หลายตัวต่อโพสต์ — erp_creative_content_products) · แถว is_primary = ตัวหลัก (ตรงกับ sku_id/parent_sku_id ของคอนเทนต์) */
export type ContentProduct = {
  id?: string; parent_sku_id: string | null; sku_id: string | null; sku_ids?: string[]; sort_order?: number; is_primary?: boolean;   // sku_ids = สีลูกที่เลือกหลายสี (ว่าง = ทุกสี)
  parent_code?: string | null; parent_name?: string | null; parent_image_url?: string | null; parent_links?: { platform: string; url: string }[];
  sku_code?: string | null; sku_name?: string | null; sku_color_th?: string | null; sku_color_en?: string | null; sku_price?: number | null; sku_fake_price?: number | null;
};
export type ContentItem = {
  [key: string]: unknown;
  id: string; content_no: string | null; title: string;
  task_id?: string | null; task_label?: string | null; task_no?: string | null; task_cover_url?: string | null;   // งานที่ผูก (ชื่อ/เลข/รูปปกงาน)
  campaign_id: string | null; campaign_label: string | null; campaign_kind?: string | null;   // plan = มาจากแผนโปรโมท
  brand_id: string | null; brand_label: string | null; brand_color: string | null;
  sku_id: string | null; sku_code: string | null; sku_name: string | null; sku_color: string | null; sku_color_en?: string | null; sku_color_th?: string | null; sku_price: number | null; sku_fake_price?: number | null; product_name: string | null;
  color_source?: string | null;   // 'th' | 'en' — ภาษาที่ใช้แสดง {color}
  parent_sku_id?: string | null; parent_sku_code?: string | null; parent_sku_name?: string | null;
  parent_links?: { platform: string; url: string }[];
  parent_sku_image_url?: string | null;   // รูปปก Parent SKU   // ลิงก์ร้านที่เก็บไว้ที่ Parent SKU (shopee/lazada/tiktok) — ใช้เติมลิงก์สินค้าให้
  products?: ContentProduct[];   // สินค้าทุกตัวในโพสต์ (ตัวหลัก + เพิ่มเติม) — ว่าง/ไม่มี = ใช้ sku_id/parent_sku_id ตามเดิม
  cover_image_url?: string | null;   // รูปหน้าปก (resolve จากสื่อแนบ/SKU/งาน) — ใช้โชว์บนการ์ดกระดานแคมเปญ
  caption_platforms?: string[];      // แพลตฟอร์มที่เขียนแคปชั่นแล้ว (list API attachReadiness)
  image_keys?: string[]; image_count?: number;   // รูปแนบ (r2_key สูงสุด 6) + จำนวนทั้งหมด
  file_count?: number;                           // ไฟล์แนบทุกชนิด รวมลิงก์/วิดีโอ Drive (0 = ยังไม่มีไฟล์)
  post_type: string | null; platforms: string[] | null; status: ContentStatus; approval_status: string;
  scheduled_at: string | null; published_at: string | null; published_url: string | null;
  product_links: { platform: string; url: string }[]; posted_links?: Record<string, string> | null; post_status?: Record<string, string> | null; platform_images?: Record<string, string[]> | null; platform_formats?: Record<string, string> | null; story_settings?: { platforms?: string[]; at?: string | null } | null; note: string | null; is_template?: boolean; template_icon?: string | null; updated_at: string;
  discount_value?: number | null; discount_is_percent?: boolean;
  brand_shop_channels?: { label: string; value: string }[];
  assignee_id?: string | null; assignee_label?: string | null;   // ผู้รับผิดชอบคอนเทนต์ (เดี่ยว = back-compat)
  assignee_ids?: string[] | null; assignees?: { id: string; name: string }[];   // ผู้รับผิดชอบหลายคน (m2m)
  // ฝั่งวางแผน (หน้า /marketing/content-plan): แนวคอนเทนต์ (marketing_sku_labels kind=pillar) · เป้าหมาย · บรีฟ · รูปอ้างอิง
  pillar_id?: string | null; goal?: string | null; brief?: string | null; ref_image_keys?: string[]; ref_image_urls?: string[];
  ref_notes?: Record<string, string> | null;
  job_type?: string | null;   // ประเภทงาน (lib/content-job-types) เช่น new_in / restock   // โน้ตสั้นต่อรูปอ้างอิง { r2_key: โน้ต } (ป๊อปเพิ่มแผน)
  ref_links?: { url: string; label?: string }[];   // ลิงก์อ้างอิงของบรีฟ (คู่กับรูปอ้างอิง) — ป๊อปโพสต์ "รายการงานที่ต้องการ"
  placements?: string[];   // ลงที่ไหน แบบแบ่งประเภท "ประเภท:ช่องทาง" (platforms ยังเก็บช่องทางรวมเหมือนเดิม)
  album_id?: string | null;   // สร้างจากอัลบั้ม Contents (คลังไฟล์ › Contents)
  plan_state?: "plan" | "proposal" | null;   // แผน (การ์ดเส้นประในปฏิทิน) / ข้อเสนอ AI · null = โพสต์จริง (lib/content-plan-cards)
  plan_reason?: string | null;
  due_date?: string | null;   // วันส่งงาน (แผนที่มอบให้พนักงาน) — ต่างจาก scheduled_at = วันโพสต์
};

// หาแบรนด์จากสินค้าที่เลือก (Parent SKU หรือ SKU เดี่ยว) — ให้ฟอร์มคอนเทนต์เติมแบรนด์อัตโนมัติ
export async function resolveBrandFromProduct(p: { parentSkuId?: string | null; skuId?: string | null }): Promise<string | null> {
  const q = new URLSearchParams();
  if (p.parentSkuId) q.set("parent_sku_id", p.parentSkuId);
  else if (p.skuId) q.set("sku_id", p.skuId);
  if (![...q.keys()].length) return null;
  try {
    const j = await jsonOrThrow(await apiFetch(`/api/creative-content/resolve-brand?${q.toString()}`));
    return (j.data as { brand_id: string | null } | null)?.brand_id ?? null;
  } catch { return null; }
}

// ดึงสีของ SKU ลูกทั้งหมดใต้ Parent SKU (รวมไม่ซ้ำ เช่น ["ดำ","น้ำตาล","แดง"])
export async function getParentSkuColors(parentId: string): Promise<string[]> {
  const res = await apiFetch(`/api/pickers/skus?parent_sku_id=${parentId}&limit=50`);
  const j = await res.json().catch(() => ({}));
  const rows = (j.data as { color?: string | null }[]) ?? [];
  return [...new Set(rows.map((r) => (r.color ?? "").trim()).filter(Boolean))];
}

// ลูก SKU ของ Parent (รหัส/สี 2 ภาษา/ราคา) — ใช้ทำ dropdown เลือกราคา + สลับภาษาสีในคอนเทนต์
export type ParentSkuChild = { id: string; code: string; name: string; color_en: string | null; color_th: string | null; list_price: number | null; fake_price: number | null; image_key: string | null };
export async function getParentSkuChildren(parentId: string): Promise<ParentSkuChild[]> {
  const res = await apiFetch(`/api/pickers/skus?parent_sku_id=${parentId}&limit=100`);
  const j = await res.json().catch(() => ({}));
  const rows = (j.data as { id: string; code?: string | null; name?: string | null; color_en?: string | null; color_th?: string | null; list_price?: number | null; fake_price?: number | null; image_key?: string | null }[]) ?? [];
  return rows.map((r) => ({ id: r.id, code: r.code ?? "", name: r.name ?? r.code ?? "", color_en: r.color_en ?? null, color_th: r.color_th ?? null, list_price: r.list_price ?? null, fake_price: r.fake_price ?? null, image_key: r.image_key ?? null }));
}

// ---- แม่แบบแคปชั่น + ช่องทางร้าน ----
export type CaptionTemplate = { id?: string; key: string; label: string; body: string; sort_order?: number };
export type ShopChannel = { label: string; value: string };
export async function getCaptionTemplates(brandId: string | null): Promise<{ templates: CaptionTemplate[]; shop_channels: ShopChannel[]; is_brand_specific: boolean }> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-caption-templates${brandId ? `?brand_id=${brandId}` : ""}`));
  const d = j.data as { templates: CaptionTemplate[]; shop_channels: ShopChannel[]; is_brand_specific: boolean };
  return { templates: d.templates ?? [], shop_channels: d.shop_channels ?? [], is_brand_specific: !!d.is_brand_specific };
}
export async function saveCaptionTemplates(brandId: string | null, templates: CaptionTemplate[], shop_channels?: ShopChannel[]): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-caption-templates", { method: "PUT", body: JSON.stringify({ brand_id: brandId, templates, shop_channels }) }));
}
export type ContentDetail = ContentItem & { captions: ContentCaption[] };
export type Hashtag = { id: string; text: string; brand_id: string | null; category: string; platform: string | null; usage_count: number; status: string };

export type ContentListParams = { search?: string; status?: string; campaign_id?: string; brand_id?: string; platform?: string; templates?: boolean; task_id?: string; unlinked?: boolean; proposals?: boolean | "only" };
export async function listContent(p: ContentListParams = {}): Promise<ContentItem[]> {
  const q = new URLSearchParams();
  if (p.search) q.set("search", p.search);
  if (p.status) q.set("status", p.status);
  if (p.campaign_id) q.set("campaign_id", p.campaign_id);
  if (p.brand_id) q.set("brand_id", p.brand_id);
  if (p.platform) q.set("platform", p.platform);
  if (p.templates) q.set("templates", "1");
  if (p.task_id) q.set("task_id", p.task_id);
  if (p.unlinked) q.set("unlinked", "1");
  if (p.proposals) q.set("proposals", p.proposals === "only" ? "only" : "1");
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content?${q.toString()}`));
  return (j.data as ContentItem[]) ?? [];
}
export async function listContentTemplates(): Promise<ContentItem[]> { return listContent({ templates: true }); }
export async function getContent(id: string): Promise<ContentDetail> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${id}`));
  return j.data as ContentDetail;
}
export async function createContent(body: Record<string, unknown>): Promise<{ id: string; content_no: string; warning?: string | null }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-content", { method: "POST", body: JSON.stringify(body) }));
  return { id: j.id as string, content_no: j.content_no as string, warning: (j.warning as string | null) ?? null };
}
export async function updateContent(id: string, patch: Record<string, unknown>): Promise<ContentDetail> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
  return j.data as ContentDetail;
}
/** กู้คืนโพสต์/แผนที่ลบไปแล้ว (ปุ่มย้อนกลับในแจ้งผล) */
export async function restoreContent(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-content/${id}`, { method: "PATCH", body: JSON.stringify({ restore: true }) }));
}
export async function deleteContent(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-content/${id}`, { method: "DELETE" }));
}
// ลบหลายรายการทีเดียว (คำขอเดียว — ไม่วนยิงทีละตัว) + คืนจำนวนที่สำเร็จ
export async function bulkDeleteContent(ids: string[]): Promise<{ success: number; failed: number }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-content/bulk", { method: "POST", body: JSON.stringify({ action: "delete", ids }) }));
  return { success: (j.success as number) ?? 0, failed: (j.failed as number) ?? 0 };
}
// ---- วางแผนแบบ Mass (ป๊อปในปฏิทินคอนเทนต์) ----
export const PIECE_TYPES_SWR = "content-plan:piece-types";
export const MASS_RECIPES_SWR = "content-plan:mass-recipes";
type UiListBody<K extends string, T> = ({ action: "save" } & Record<K, Partial<T>>) | { action: "remove" | "restore"; id: string } | { action: "reorder"; ids: string[] };
export async function listPieceTypes(): Promise<PieceType[]> { return ((await jsonOrThrow(await apiFetch("/api/content-calendar/piece-types"))).data as PieceType[]) ?? []; }
export async function postPieceTypes(body: UiListBody<"piece", PieceType>): Promise<PieceType[]> { return ((await jsonOrThrow(await apiFetch("/api/content-calendar/piece-types", { method: "POST", body: JSON.stringify(body) }))).data as PieceType[]) ?? []; }
export async function listMassRecipes(): Promise<MassRecipe[]> { return ((await jsonOrThrow(await apiFetch("/api/content-calendar/mass-recipes"))).data as MassRecipe[]) ?? []; }
export async function postMassRecipes(body: UiListBody<"recipe", MassRecipe>): Promise<MassRecipe[]> { return ((await jsonOrThrow(await apiFetch("/api/content-calendar/mass-recipes", { method: "POST", body: JSON.stringify(body) }))).data as MassRecipe[]) ?? []; }
/** ดราฟต์แผน Mass (แผนที่ทำค้าง) — err.code "not_ready" = ที่เก็บยังไม่เปิด · "conflict" = มีคนอื่นแก้ไปแล้ว */
export async function listMassDrafts(): Promise<MassDraftRow[]> { return ((await jsonOrThrow(await apiFetch("/api/marketing/content-plan/mass-drafts"))).data as MassDraftRow[]) ?? []; }
export async function getMassDraft(id: string): Promise<MassDraftFull> { return (await jsonOrThrow(await apiFetch(`/api/marketing/content-plan/mass-drafts?id=${encodeURIComponent(id)}`))).data as MassDraftFull; }
export async function postMassDraft(body: ({ action: "save" } & MassDraftSave) | { action: "rename"; id: string; name: string } | { action: "copy" | "remove" | "restore"; id: string; name?: string }): Promise<MassDraftRow> {
  return (await jsonOrThrow(await apiFetch("/api/marketing/content-plan/mass-drafts", { method: "POST", body: JSON.stringify(body) }))).data as MassDraftRow;
}
export type MassImportResult = { created: number; ids: string[]; refs?: { ref: string; id: string }[]; content_nos: string[]; skipped: { title: string; date: string; reason: string }[]; caption_error: string | null; product_error?: string | null; recurring_error?: string | null; product_links?: number };
/** ลงโพสต์ที่ผ่านหน้าตรวจแล้วเป็นร่างทีเดียวหลายชิ้น (ไม่ทับของเดิม) */
export async function massImportContent(brandId: string, posts: MassCreatePost[]): Promise<MassImportResult> {
  const j = await jsonOrThrow(await apiFetch("/api/marketing/content-plan/mass", { method: "POST", body: JSON.stringify({ brand_id: brandId, posts }) }));
  return j.data as MassImportResult;
}
export type AiMassPlanInput = { skip_days?: string[]; skip_mode?: "move" | "drop"; sources?: string[]; photo_keys?: string[]; brand_id: string; start: string; end: string; freq: Record<string, MassFreq>; pieces?: Record<string, MassFreq>; share: boolean; links?: string[][]; fixed?: FixedPost[]; platforms: string[]; product_ids?: string[]; product_roles?: Record<string, string>; trend_ids?: string[]; pillars: string[]; campaign?: string; extra?: string; tone?: string; recommended_times?: string };
/** ให้ AI ในระบบร่างแผน → แถวดิบ (ยังไม่บันทึก · เข้าหน้าตรวจเหมือนวางคำตอบเอง) */
export async function aiMassPlan(input: AiMassPlanInput): Promise<{ rows: MassRawRow[]; posts: number; model: string; warnings: string[] }> {
  const j = await jsonOrThrow(await apiFetch("/api/ai/mass-plan", { method: "POST", body: JSON.stringify(input) }));
  return { rows: (j.rows as MassRawRow[]) ?? [], posts: (j.posts as number) ?? 0, model: (j.model as string) ?? "", warnings: (j.warnings as string[]) ?? [] };
}
export type MassIdeaAnswer = { ideas: { slot: string; title: string; idea: string; reason: string; product: IdeaProduct | null }[]; missing: number; calls: number; warnings: string[] };
const massIdeas = async (body: Record<string, unknown>) => jsonOrThrow(await apiFetch("/api/ai/mass-ideas", { method: "POST", body: JSON.stringify(body) }));
type MassIdeaInput = AiMassPlanInput & { asks: IdeaAsk[]; taken: string[] };
/** ไอเดียรายวัน: ให้ AI ในระบบคิด (answer = อ่านคำตอบที่วางจาก AI ข้างนอก ไม่เสียเงิน) — ไม่บันทึกอะไร */
export async function aiMassIdeas(input: MassIdeaInput, answer?: string): Promise<MassIdeaAnswer> {
  const j = await massIdeas({ ...input, ...(answer != null ? { answer } : {}) });
  return { ideas: (j.ideas as MassIdeaAnswer["ideas"]) ?? [], missing: (j.missing as number) ?? 0, calls: (j.calls as number) ?? 0, warnings: (j.warnings as string[]) ?? [] };
}
/** prompt หาไอเดียไปถาม ChatGPT/Gemini เอง (ฟรี) */
export async function massIdeasPrompt(input: MassIdeaInput): Promise<string> {
  return String((await massIdeas({ ...input, prompt_only: true })).prompt ?? "");
}
// ---- การ์ดรู้จักแบรนด์ (ข้อมูลแบรนด์ให้ AI · ของกลางทุกปุ่ม AI) ----
export type BrandRecentCaption = { platform: string; caption: string; title: string };
export async function getBrandProfile(brandId: string, withCaptions = false): Promise<{ profile: BrandProfile; highlights: string[]; filled: { done: number; total: number }; recent_captions?: BrandRecentCaption[] }> {
  const j = await jsonOrThrow(await apiFetch(`/api/brand-ai-profile?brand_id=${encodeURIComponent(brandId)}${withCaptions ? "&captions=1" : ""}`));
  return { profile: j.profile as BrandProfile, highlights: (j.highlights as string[]) ?? [], filled: j.filled as { done: number; total: number }, recent_captions: j.recent_captions as BrandRecentCaption[] | undefined };
}
/** ภาพรวมทุกแบรนด์: กรอกไปกี่ช่องแล้ว */
export async function getBrandProfileSummary(): Promise<Record<string, { done: number; total: number }>> {
  const j = await jsonOrThrow(await apiFetch("/api/brand-ai-profile"));
  return (j.profiles as Record<string, { done: number; total: number }>) ?? {};
}
export async function saveBrandProfile(brandId: string, profile: BrandProfile): Promise<BrandProfile> {
  const j = await jsonOrThrow(await apiFetch("/api/brand-ai-profile", { method: "PUT", body: JSON.stringify({ brand_id: brandId, profile }) }));
  return j.profile as BrandProfile;
}
/** ให้ AI ร่างการ์ดจากข้อมูลที่ระบบมี (ยังไม่บันทึก) */
export async function draftBrandProfile(brandId: string): Promise<{ draft: Partial<Record<keyof BrandProfile, string>>; examples: string[] }> {
  const j = await jsonOrThrow(await apiFetch("/api/ai/brand-profile-draft", { method: "POST", body: JSON.stringify({ brand_id: brandId }) }));
  return { draft: (j.draft as Partial<Record<keyof BrandProfile, string>>) ?? {}, examples: (j.examples as string[]) ?? [] };
}
/** โหมด prompt (ฟรี · ไม่เรียก AI): prompt ร่างการ์ด + แคปชั่นเก่าที่แนบไป (ไว้อ่าน example_idx ตอนวางคำตอบ) */
export async function brandProfilePrompt(brandId: string): Promise<{ prompt: string; captions: string[] }> {
  const j = await jsonOrThrow(await apiFetch("/api/ai/brand-profile-draft", { method: "POST", body: JSON.stringify({ brand_id: brandId, prompt_only: true }) }));
  const d = (j.data ?? {}) as { prompt?: string; captions?: string[] };
  return { prompt: String(d.prompt ?? ""), captions: d.captions ?? [] };
}
/** เป้ารายเดือน "ทุกประเภท + ทุกรูปแบบ" ของแบรนด์ (ตารางเดียวกับ 🎯 เป้าเดือนในหน้าวางแผน) → { platform: จำนวน/เดือน } */
export async function getBrandMonthlyTargets(brandId: string): Promise<Record<string, number>> {
  const j = await jsonOrThrow(await apiFetch(`/api/marketing/content-plan/targets?brand_id=${encodeURIComponent(brandId)}`));
  const rows = (j.data as { platform: string; placement_type: string | null; post_type: string | null; monthly_count: number }[]) ?? [];
  return Object.fromEntries(rows.filter((r) => !r.placement_type && !r.post_type).map((r) => [r.platform, r.monthly_count]));
}
/** จำชุดเป้ารายเดือนของแบรนด์ (แทนที่ทั้งชุด · ช่องทางที่ไม่ส่ง = เอาออก) — ต้องมีสิทธิ์ marketing.label.manage */
export async function saveBrandMonthlyTargets(brandId: string, targets: Record<string, number>): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/marketing/content-plan/targets", {
    method: "PUT", body: JSON.stringify({ brand_id: brandId, targets: Object.entries(targets).map(([platform, monthly_count]) => ({ platform, monthly_count })) }),
  }));
}
// แก้หลายงานทีเดียว (คำขอเดียว) + รายงานผลต่อรายการ
export async function bulkUpdateTasks(items: { id: string; changes: Record<string, unknown> }[]): Promise<{ success: number; failed: number; failures: { id: string; error: string }[] }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-tasks/bulk", { method: "POST", body: JSON.stringify({ items }) }));
  return { success: (j.success as number) ?? 0, failed: (j.failed as number) ?? 0, failures: (j.failures as { id: string; error: string }[]) ?? [] };
}

// ---- Hashtags ----
export async function listHashtags(p: { search?: string; brand_id?: string; platform?: string; category?: string } = {}): Promise<Hashtag[]> {
  const q = new URLSearchParams();
  if (p.search) q.set("search", p.search);
  if (p.brand_id) q.set("brand_id", p.brand_id);
  if (p.platform) q.set("platform", p.platform);
  if (p.category) q.set("category", p.category);
  const j = await jsonOrThrow(await apiFetch(`/api/creative-hashtags?${q.toString()}`));
  return (j.data as Hashtag[]) ?? [];
}
export async function createHashtag(body: { text: string; brand_id?: string | null; category?: string; platform?: string | null }): Promise<Hashtag> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-hashtags", { method: "POST", body: JSON.stringify(body) }));
  return j.data as Hashtag;
}
export async function updateHashtag(id: string, text: string): Promise<Hashtag> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-hashtags", { method: "PATCH", body: JSON.stringify({ id, text }) }));
  return j.data as Hashtag;
}
export async function deleteHashtag(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-hashtags?id=${id}`, { method: "DELETE" }));
}

// ---- Content attachments (รูป/วิดีโอ/ลิงก์ ของคอนเทนต์) ----
export type ContentAttachment = {
  id: string; kind: string; label: string | null; url: string | null; r2_key: string | null;
  file_name: string | null; content_type: string | null; size_bytes: number | null; created_at?: string;
  drive_file_id?: string | null;   // ต้นฉบับใน Google Drive ที่ระบบอัปให้ (รูป: r2_key = รูปย่อ · วิดีโอ: url = drive:<id>)
};
export async function listContentAttachments(contentId: string): Promise<ContentAttachment[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/attachments`));
  return (j.data as ContentAttachment[]) ?? [];
}
export async function addContentAttachment(contentId: string, body: { kind?: string; label?: string | null; url?: string | null; r2_key?: string | null; file_name?: string | null; content_type?: string | null; size_bytes?: number | null }): Promise<ContentAttachment> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/attachments`, { method: "POST", body: JSON.stringify(body) }));
  return j.data as ContentAttachment;
}
// ลิงก์ Google Drive → ตรวจว่าระบบอ่านได้ (แชร์ให้ service account แล้ว) · accept=image รับลิงก์โฟลเดอร์ได้ (คืนรายการรูปให้ติ๊ก)
export type DriveFileRef = { file_id: string; name: string; mime_type: string | null; size: number | null };
export async function resolveDriveLink(link: string, accept: "image" | "video"): Promise<{ file?: DriveFileRef; folder?: { id: string; name: string }; files?: DriveFileRef[] }> {
  const j = await jsonOrThrow(await apiFetch("/api/drive-video/resolve", { method: "POST", body: JSON.stringify({ link, accept }) }));
  if (j.folder) return { folder: j.folder as { id: string; name: string }, files: (j.files ?? []) as DriveFileRef[] };
  return { file: { file_id: String(j.file_id), name: String(j.name ?? ""), mime_type: (j.mime_type as string | null) ?? null, size: (j.size as number | null) ?? null } };
}
export async function deleteContentAttachment(contentId: string, attId: string, opts: { trashDrive?: boolean } = {}): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/attachments?attachment_id=${attId}${opts.trashDrive ? "&drive=1" : ""}`, { method: "DELETE" }));
}
// ต้นฉบับใน Google Drive ของงานจริงที่ใช้ลง — โฟลเดอร์ปลายทาง (ดูอย่างเดียว) / เริ่มอัป / อัปเสร็จ (กติกาโฟลเดอร์ lib/content-drive)
export type ContentDriveInfo = { ok: boolean; reason?: string; folder_url?: string | null; label?: string; pending?: boolean };
export async function getContentDriveInfo(contentId: string): Promise<ContentDriveInfo> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/drive`));
  return j.data as ContentDriveInfo;
}
export async function startContentDriveUpload(contentId: string, f: { name: string; mime: string; size: number }): Promise<{ upload_url: string; folder_url: string | null }> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/drive`, { method: "POST", body: JSON.stringify(f) }));
  return j.data as { upload_url: string; folder_url: string | null };
}
export async function finishContentDriveUpload(contentId: string, body: { file_id: string; attachment_id?: string | null; kind?: "video"; name?: string; mime?: string; size?: number }): Promise<ContentAttachment> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/${contentId}/drive/finish`, { method: "POST", body: JSON.stringify(body) }));
  return j.data as ContentAttachment;
}
/** ลิงก์เปิดไฟล์ต้นฉบับใน Drive / ดาวน์โหลดต้นฉบับผ่านแอป */
export const driveFileViewUrl = (fileId: string) => `https://drive.google.com/file/d/${fileId}/view`;
export const driveFileDownloadUrl = (fileId: string, name?: string | null) => `/api/drive-video/${fileId}?dl=${encodeURIComponent(name ?? "")}`;

// ---- ตั้งค่าต่อแพลตฟอร์ม (แม่แบบเริ่มต้น/ปิดแคปชั่น-แฮชแท็ก/ลิงก์โพสต์/โน้ต) ----
export type PlatformSetting = { template_key?: string | null; use_caption?: boolean; use_hashtags?: boolean; post_url?: string | null; note?: string | null;
  /** ลิงก์หน้าโพสต์รายแบรนด์ { brand_id: url } — ชนะ post_url (lib/platform-post-pages) */
  brand_post_urls?: Record<string, string> | null };
export type PlatformSettings = Record<string, PlatformSetting>;
/** key แคช (useSWRLite) ของตั้งค่าแพลตฟอร์ม — ปฏิทินอ่าน · drawer บันทึกแล้ว mutateSWR key นี้ให้ปฏิทินเปลี่ยนตามทันที */
export const PLATFORM_SETTINGS_SWR_KEY = "creative:platform-settings";
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-platform-settings"));
  return (j.settings as PlatformSettings) ?? {};
}
/** เพจ FB ที่แต่ละแบรนด์เชื่อมไว้ { brand_id: page_id } — ปุ่มไปหน้าโพสต์ (ปฏิทิน) */
export const FB_PAGES_SWR_KEY = "creative:fb-pages";
export async function getFbPageIds(): Promise<Record<string, string>> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-platform-settings?pages=1"));
  return (j.fb_pages as Record<string, string>) ?? {};
}
export async function savePlatformSettings(settings: PlatformSettings): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-platform-settings", { method: "PUT", body: JSON.stringify({ settings }) }));
}

// ---- สถานะเชื่อมต่อ Meta (Facebook/Instagram) ต่อแบรนด์ — ใช้รู้ว่า "โพสต์เลย" ยิงจริงได้ไหม ----
// problem = การเชื่อมต่อใช้ไม่ได้จริง (ตรวจกับ Meta · เช่น บัญชีที่กดเชื่อมติดด่านตรวจสอบ) — มีค่า = ปุ่มโพสต์กลับเป็นโหมดมือ
export type MetaConnStatus = { configured?: boolean; facebook?: { connected: boolean; page_name?: string | null; problem?: string | null }; instagram?: { connected: boolean } };
export async function getMetaStatus(brandId: string): Promise<MetaConnStatus> {
  try { return (await apiFetch(`/api/meta/status?brand_id=${encodeURIComponent(brandId)}&check=1`).then((r) => r.json())) as MetaConnStatus; }
  catch { return {}; }
}
/** แบรนด์ไหนเชื่อม Facebook/Instagram แล้วบ้าง (อ่านจากที่บันทึกไว้ ไม่เรียก Meta) · ไม่มีสิทธิ์/โหลดไม่ได้ = null (ไม่โชว์สถานะ) */
export type MetaConnMap = Record<string, { facebook: boolean; instagram: boolean }>;
export async function getMetaConnMap(): Promise<MetaConnMap | null> {
  try { const r = await apiFetch("/api/meta/status?all=1"); if (!r.ok) return null; return ((await r.json()).brands as MetaConnMap) ?? null; }
  catch { return null; }
}
// ยิงโพสต์คอนเทนต์ขึ้นแพลตฟอร์มจริง (facebook/instagram) — media หลายชิ้น (รูป/วิดีโอ) + ตั้งเวลา (unix, 0=ทันที)
// คืน: url+scheduled · หรือ processing+creationId (IG วิดีโอ ต้องไปตามเช็กที่ igFinalize)
// fit = ปรับรูปให้พอดีแพลตฟอร์ม (เติมขอบ/ครอป · lib/social-publish/fit) — ไม่ใส่ = ตามค่าตั้งต้นของตัวยิง
export type PostMediaRef = { key: string; type: "image" | "video"; fit?: FitSpec | null; fallback?: string | null };   // fallback = รูปย่อ R2 เมื่อ key เป็นต้นฉบับ Drive
export type PublishResult = { url: string; scheduled: boolean; processing: boolean; creationId?: string };
export async function publishToPlatform(contentId: string, platform: string, captionText: string, media: PostMediaRef[], scheduledTime?: number, format?: string, opts?: { extraStory?: boolean }): Promise<PublishResult> {
  const j = await jsonOrThrow(await apiFetch("/api/meta/publish", { method: "POST", body: JSON.stringify({ content_id: contentId, platform, caption_text: captionText, media, scheduled_time: scheduledTime ?? 0, format: format ?? null, extra_story: !!opts?.extraStory }) }));
  const r = j as { url?: string; scheduled?: boolean; processing?: boolean; creation_id?: string };
  return { url: String(r.url ?? ""), scheduled: !!r.scheduled, processing: !!r.processing, creationId: r.creation_id };
}
// IG Reels: ตามเช็กสถานะ container แล้วเผยแพร่เมื่อพร้อม (client เรียกซ้ำ) · คืน url เมื่อเสร็จ / processing=true ระหว่างรอ
export async function igFinalize(contentId: string, creationId: string): Promise<{ url?: string; processing: boolean }> {
  const j = await jsonOrThrow(await apiFetch("/api/meta/ig-finalize", { method: "POST", body: JSON.stringify({ content_id: contentId, creation_id: creationId }) }));
  const r = j as { url?: string; processing?: boolean };
  return { url: r.url, processing: !!r.processing };
}

// ---- 📤 คิวโพสต์อัตโนมัติ (ระบบโพสต์ให้ตามเวลา · ของกลาง lib/social-publish/queue) ----
export type PublishJobStatus = "queued" | "running" | "processing" | "posted" | "failed" | "cancelled";
export type PublishJob = {
  id: string; content_id: string; platform: string; format: string | null; caption_text: string; media: PostMediaRef[];
  run_at: string; status: PublishJobStatus; attempts: number; result_url: string | null; last_error: string | null;
  posted_at: string | null; created_by_name: string | null; created_at: string; updated_at: string;
  content?: { title: string | null; content_no: string | null; brand_id: string | null; scheduled_at: string | null } | null;
};
export type PublishJobInput = { platform: string; format?: string | null; caption_text: string; media: PostMediaRef[]; run_at: string };
/** key แคชภาพรวมคิว (ป๊อปคิวในปฏิทิน) — ตั้ง/ยกเลิกคิวแล้ว mutateSWR key นี้ */
export const PUBLISH_JOBS_SWR_KEY = "creative:publish-jobs";
export async function listPublishJobs(contentId?: string): Promise<PublishJob[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/social-publish/jobs${contentId ? `?content_id=${encodeURIComponent(contentId)}` : ""}`));
  return (j.data ?? []) as PublishJob[];
}
export async function queuePublishJobs(contentId: string, items: PublishJobInput[]): Promise<PublishJob[]> {
  const j = await jsonOrThrow(await apiFetch("/api/social-publish/jobs", { method: "POST", body: JSON.stringify({ content_id: contentId, items }) }));
  return (j.data ?? []) as PublishJob[];
}
export async function updatePublishJob(id: string, body: { action: "cancel" | "retry" | "caption"; run_at?: string | null; caption_text?: string }): Promise<PublishJob> {
  const j = await jsonOrThrow(await apiFetch(`/api/social-publish/jobs/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }));
  return j.data as PublishJob;
}

// ---- เวลาแนะนำการโพสต์ต่อวัน (จันทร์-อาทิตย์) — เก็บ ui_config key 'creative_recommended_times' ----
// คีย์ = วันในสัปดาห์ตาม Date.getDay() ('0'=อาทิตย์ .. '6'=เสาร์) · ค่า = รายการเวลา [{time:"HH:MM", note?}]
export type RecTime = { time: string; note?: string };
export type RecommendedTimes = Record<string, RecTime[]>;
export async function getRecommendedTimes(): Promise<RecommendedTimes> {
  const j = await apiFetch("/api/ui-config?key=creative_recommended_times").then((r) => r.json()).catch(() => ({}));
  const raw = (j.value as Record<string, unknown>) ?? {};
  const out: RecommendedTimes = {};
  for (const [k, v] of Object.entries(raw)) {
    const items = Array.isArray(v) ? v : (v ? [v] : []);
    const arr: RecTime[] = [];
    for (const it of items) {
      if (typeof it === "string") { if (it) arr.push({ time: it }); }   // ข้อมูลเก่า: string เดี่ยว
      else if (it && typeof it === "object" && typeof (it as { time?: unknown }).time === "string") { const o = it as { time: string; note?: string }; if (o.time) arr.push({ time: o.time, note: o.note || undefined }); }
    }
    if (arr.length) out[k] = arr;
  }
  return out;
}
export async function saveRecommendedTimes(times: RecommendedTimes): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/ui-config", { method: "PATCH", body: JSON.stringify({ key: "creative_recommended_times", value: times }) }));
}

// ---- ⏰ เวลาว่างถัดไปของวัน (ของกลาง lib/content-post-slot · นับทุกแบรนด์) — ใช้ทุกที่ที่ตั้งเวลาโพสต์ ----
export async function getDaySlots(day: string, opts: { excludeId?: string | null; kind?: SlotKind } = {}): Promise<SlotTaken[]> {
  const q = new URLSearchParams({ day: day.slice(0, 10), kind: opts.kind ?? "post" });
  if (opts.excludeId) q.set("exclude", opts.excludeId);
  const j = await jsonOrThrow(await apiFetch(`/api/creative-content/day-slots?${q.toString()}`));
  return ((j.data as { taken?: SlotTaken[] } | null)?.taken) ?? [];
}
/** เลือกเวลาโพสต์ของวัน day: เวลาแนะนำแรกที่ยังว่าง · เต็ม = เวลาสุดท้าย + clash · โหลดไม่ได้ = เวลาแนะนำแรก (ไม่ขวางงาน)
 *  ใช้: const p = await suggestPostSlot("2026-12-18", recTimes, { excludeId, fallback: "10:00" }); → `${day}T${p.time}` */
export async function suggestPostSlot(day: string, rec: RecommendedTimes, opts: { excludeId?: string | null; kind?: SlotKind; fallback?: string | null } = {}): Promise<SlotPick & { taken: SlotTaken[] }> {
  const recs = recTimesForDay(rec, day);
  let taken: SlotTaken[] = [];
  try { taken = await getDaySlots(day, opts); } catch { /* โหลดไม่ได้ = ถือว่าว่าง */ }
  return { ...pickPostSlot(recs, taken, opts.fallback ?? "10:00"), taken };
}

// ---- พรอมต์ตั้งต้น + แฮชแท็กเริ่มต้น (ต่อแบรนด์/แพลตฟอร์ม + ตัวรวม) ----
export type CaptionConfig = {
  prompt?: string;                                  // พรอมต์รวม (fallback)
  prompt_by_brand?: Record<string, string>;         // พรอมต์ต่อแบรนด์
  hashtags_by_platform?: Record<string, string>;    // แฮชแท็กเริ่มต้นต่อแพลตฟอร์ม
  hashtags_by_brand?: Record<string, string>;       // แฮชแท็กเริ่มต้นต่อแบรนด์
};
export async function getCaptionConfig(): Promise<CaptionConfig> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-caption-config"));
  return (j.config as CaptionConfig) ?? {};
}
export async function saveCaptionConfig(config: CaptionConfig): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-caption-config", { method: "PUT", body: JSON.stringify({ config }) }));
}
// แฮชแท็กเริ่มต้น = ของแบรนด์ + ของแพลตฟอร์ม (ตัดซ้ำ) · พรอมต์ = ของแบรนด์ ไม่งั้นตัวรวม
export { defaultHashtags } from "@/lib/content-caption-core";   // ตัวเดียวกับที่เซิร์ฟเวอร์ใช้ตอนประกอบโพสต์
export function resolvePrompt(cfg: CaptionConfig, brandId: string | null): string {
  return (brandId && cfg.prompt_by_brand?.[brandId]) || cfg.prompt || "";
}

// ---- ตั้งค่าตัวช่วยเผยแพร่: เลือกฟิลด์ Parent SKU ที่จะโชว์ ----
export type PublishConfig = { parent_fields?: string[] };
export async function getPublishConfig(): Promise<PublishConfig> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-publish-config"));
  return (j.config as PublishConfig) ?? {};
}
export async function savePublishConfig(config: PublishConfig): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-publish-config", { method: "PUT", body: JSON.stringify({ config }) }));
}

// ---- ทีม Creative (เลือกผู้รับผิดชอบเป็นทีม) ----
export type Team = { id: string; name: string; sort_order?: number; member_ids: string[]; members: { id: string; name: string }[] };
export async function listTeams(): Promise<Team[]> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-teams"));
  return (j.teams as Team[]) ?? [];
}
export async function createTeam(body: { name: string; member_ids?: string[] }): Promise<Team> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-teams", { method: "POST", body: JSON.stringify(body) }));
  return j.data as Team;
}
export async function updateTeam(id: string, patch: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-teams/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
}
export async function deleteTeam(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-teams/${id}`, { method: "DELETE" }));
}

// ---- พรีวิวลิงก์ (ดึง OG/meta) ----
export type LinkPreview = { url: string; title: string | null; description: string | null; image: string | null; site: string | null };
export async function getLinkPreview(url: string): Promise<LinkPreview> {
  // ไม่ throw เมื่อ error เป็น soft (เช่น timeout) — API ยังคืน data fallback (hostname) มาให้
  const res = await apiFetch(`/api/link-preview?url=${encodeURIComponent(url)}`);
  const j = await res.json().catch(() => ({}));
  if (j?.data) return j.data as LinkPreview;
  throw new Error((j?.error as string) || tr("ดึงข้อมูลลิงก์ไม่สำเร็จ", "Couldn't fetch link info"));
}

// ---- เทมเพลตบรีฟ (โน้ต + Ref ของ "รายการงานที่ต้องการ") — กติกา/ตรวจข้อมูลอยู่ที่ lib/brief-templates ----
export type { BriefTemplate } from "@/lib/brief-templates";
export const BRIEF_TEMPLATES_SWR_KEY = "creative:brief-templates";
export async function listBriefTemplates(all = false): Promise<BriefTemplate[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-brief-templates${all ? "?all=1" : ""}`));
  return (j.data as BriefTemplate[]) ?? [];
}
export async function createBriefTemplate(body: Partial<BriefTemplate>): Promise<BriefTemplate> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-brief-templates", { method: "POST", body: JSON.stringify(body) }));
  return j.data as BriefTemplate;
}
export async function updateBriefTemplate(id: string, patch: Partial<BriefTemplate>): Promise<BriefTemplate> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-brief-templates/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
  return j.data as BriefTemplate;
}
export async function deleteBriefTemplate(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-brief-templates/${id}`, { method: "DELETE" }));
}
export async function reorderBriefTemplates(ids: string[]): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/creative-brief-templates", { method: "PUT", body: JSON.stringify({ ids }) }));
}

// ============================================================
// Templates + Recurring
// ============================================================
// ชนิดงานย่อย (registry กลาง) — จาก /api/subtask-types
export type SubtaskType = {
  key: string; label_th: string; label_en?: string | null; icon?: string | null; icon_key?: string | null; color?: string | null;
  sort_order: number; is_active: boolean; is_builtin: boolean;
  accepts_text: boolean; accepts_image: boolean; accepts_multi_image: boolean; accepts_link: boolean; accepts_file: boolean;
  requires_approval: boolean; approve_target: string; has_copy_prompt: boolean;
  applies_to: string[]; default_required: boolean; default_due_offset_days: number | null;
  default_assignee_id: string | null; prompt_template: string | null;
};
// ค่าตั้งของงานย่อย 1 ชิ้นในเทมเพลต (snapshot ลง subtask ตอนสร้างงาน)
export type SubtaskStepConfig = {
  required?: boolean;
  due_offset_days?: number | null;
  requires_approval?: boolean;
  accepts_text?: boolean; accepts_image?: boolean; accepts_multi_image?: boolean; accepts_link?: boolean; accepts_file?: boolean;
  applies_to?: ("parent" | "sku")[];
  approve_target?: string;        // none | sku_media | sku_description | description_media | cover
  description_field?: string;     // เฉพาะ description_text: description | english_description | platform_description
  desc_mode?: "append" | "replace";
  has_copy_prompt?: boolean;
  prompt_template?: string | null;
  content_id?: string;             // งานย่อยชนิด content: คอนเทนต์ที่ผูก (erp_creative_content.id)
  content_template_id?: string;    // แม่แบบคอนเทนต์ที่ใช้ตอนสร้าง
  post_type?: string;              // ประเภทคอนเทนต์
  platform_notes?: Record<string, string>;   // หมายเหตุ/รายละเอียดงาน ต่อแพลตฟอร์ม (เฉพาะคอนเทนต์นี้)
  arrange_print?: ArrangePrintSpec;   // งานเรียงพิมพ์: รูป Artwork + ขนาด+จำนวนต่อรูป
  edit_mode?: "direct";            // 🔁 โหมดใหม่: แก้ที่สินค้าในงานเลย (อนุมัติแล้วไม่ส่งเข้าสินค้าซ้ำ — lib/subtask-sync)
};

// งานเรียงพิมพ์ (Arrange Print) — เก็บใน subtask.config.arrange_print
// 1 ขนาด + จำนวน · qty_unit = นับเป็น "ชิ้น" (default, เข้ากันได้กับของเดิม) หรือ "แผ่น" (วางเต็มแผ่น ไม่ต้องนับชิ้น)
export type ArrangeQtyUnit = "pcs" | "sheet";
export type ArrangeOrderLine = { label: string; w: number | null; h: number | null; unit: string; qty: number; qty_unit?: ArrangeQtyUnit };
export type ArrangePrintItem = { asset_id: string; r2_key: string; title: string; orders: ArrangeOrderLine[] };     // 1 รูป + หลายขนาด
// รูปฐาน (จากอัลบั้ม "งานพิมพ์ DFT UV (Printed)") + รายละเอียด "เพิ่ม/ลบ" อะไรจากรูปฐานนี้ (ต่อรูป)
export type ArrangeBaseItem = { asset_id: string; r2_key: string; title: string; add: string; remove: string };
// ประเภทแผ่นพิมพ์ที่เลือกให้งานนี้ (snapshot จาก erp_print_types — เก็บค่าไว้แม้ประเภทถูกแก้/ลบ)
export type ArrangePrintType = { id?: string | null; code: string; name: string; w: number | null; h: number | null; unit: string };
export type ArrangePrintSpec = { items: ArrangePrintItem[]; bases?: ArrangeBaseItem[]; print_type?: ArrangePrintType | null };

// ประเภทแผ่นพิมพ์ (DTF/UV) — ใช้ร่วมกับหน้าคลัง (ตาราง erp_print_types ผ่าน /api/print-types)
export type PrintTypeRow = { id: string; code: string; name: string; default_w: number | null; default_h: number | null; unit: string; drive_subpath: string | null; sort_order: number };
export async function listPrintTypes(): Promise<PrintTypeRow[]> {
  const j = await apiFetch("/api/print-types").then((r) => r.json());
  if (j.error) throw new Error(j.error);
  return (j.data as PrintTypeRow[]) ?? [];
}
export async function createPrintType(b: { code: string; name: string; default_w: number | null; default_h: number | null; unit: string }): Promise<PrintTypeRow> {
  const j = await apiFetch("/api/print-types", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  if (j.error) throw new Error(j.error);
  return j.data as PrintTypeRow;
}
export async function updatePrintType(id: string, patch: Partial<{ code: string; name: string; default_w: number | null; default_h: number | null; unit: string }>): Promise<void> {
  const j = await apiFetch(`/api/print-types/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).then((r) => r.json());
  if (j.error) throw new Error(j.error);
}
export async function deletePrintType(id: string): Promise<void> {
  const j = await apiFetch(`/api/print-types/${id}`, { method: "DELETE" }).then((r) => r.json());
  if (j.error) throw new Error(j.error);
}
export type TemplateStep = { type?: string; title: string; description?: string | null; required_before_next?: boolean; assignee_ids?: string[]; assignee_labels?: string[]; config?: SubtaskStepConfig };

export async function listSubtaskTypes(all = false): Promise<SubtaskType[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/subtask-types${all ? "?all=1" : ""}`));
  return (j.data as SubtaskType[]) ?? [];
}
export async function updateSubtaskType(key: string, patch: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/subtask-types", { method: "PATCH", body: JSON.stringify({ key, patch }) }));
}
export async function createSubtaskType(key: string, label_th: string, patch?: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/subtask-types", { method: "POST", body: JSON.stringify({ key, label_th, patch }) }));
}

// สรุป "logic" ของชนิดงานย่อยแบบอ่านง่าย (สร้างอัตโนมัติจากความสามารถ) — ใช้เป็น tooltip/คำอธิบาย
const SUBTASK_APPROVE_TEXT: Record<string, () => string> = {
  sku_media: () => tr("อนุมัติแล้ว → เข้าแกลเลอรีรูปสินค้า", "approved → product gallery"),
  cover: () => tr("อนุมัติแล้ว → ตั้งเป็นรูปปก", "approved → cover image"),
  sku_description: () => tr("อนุมัติแล้ว → เข้า description สินค้า", "approved → product description"),
  description_media: () => tr("อนุมัติแล้ว → เข้า media คำอธิบาย", "approved → description media"),
};
export function subtaskTypeHint(ty: SubtaskType): string {
  const parts: string[] = [];
  const accepts: string[] = [];
  if (ty.accepts_multi_image) accepts.push(tr("รูปหลายรูป", "multiple images"));
  else if (ty.accepts_image) accepts.push(tr("รูป", "image"));
  if (ty.accepts_text) accepts.push(tr("ข้อความ", "text"));
  if (ty.accepts_link) accepts.push(tr("ลิงก์", "link"));
  if (ty.accepts_file) accepts.push(tr("ไฟล์", "file"));
  if (accepts.length) parts.push(`${tr("รับ", "Accepts")}: ${accepts.join(", ")}`);
  if (ty.has_copy_prompt) parts.push(tr("มีปุ่ม copy prompt", "copy-prompt button"));
  if (ty.requires_approval) parts.push(tr("ต้องอนุมัติ", "needs approval"));
  const tgt = SUBTASK_APPROVE_TEXT[ty.approve_target]; if (tgt) parts.push(tgt());
  return parts.join(" · ") || tr("งานย่อยทั่วไป", "general subtask");
}

// prompt ต่อแบรนด์ (override)
export type BrandPrompt = { brand_id: string; subtask_type: string; prompt_template: string | null };
export async function listBrandPrompts(brandId: string): Promise<BrandPrompt[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/brand-prompts?brand_id=${encodeURIComponent(brandId)}`));
  return (j.data as BrandPrompt[]) ?? [];
}
export async function saveBrandPrompt(brand_id: string, subtask_type: string, prompt_template: string | null): Promise<void> {
  await jsonOrThrow(await apiFetch("/api/brand-prompts", { method: "PATCH", body: JSON.stringify({ brand_id, subtask_type, prompt_template }) }));
}
export type TemplateContentItem = { title: string; post_type?: string | null; platforms?: string[]; assignee_id?: string | null; assignee_label?: string | null; assignee_ids?: string[]; assignee_labels?: string[] };
export type TaskTemplate = {
  id: string; name: string; task_type: string | null; default_priority: string;
  brand_id: string | null; brand_label?: string | null; brand_color?: string | null; description: string | null;
  default_reviewer_id?: string | null; default_reviewer_label?: string | null; due_offset_days?: number | null;
  default_reviewer_ids?: string[]; default_reviewers?: { id: string; label: string }[];   // ผู้ตรวจหลายคน
  platforms: string[] | null; steps: TemplateStep[]; content_items?: TemplateContentItem[];
  require_parent_sku?: boolean;   // บังคับระบุ Parent SKU ตอนสร้างงาน (เช่น เพิ่มสี/แก้สี)
  icon?: string | null;           // อีโมจิโชว์บนการ์ดเทมเพลต (ตั้งที่หน้าเทมเพลต)
  no_brand_only?: boolean;        // (ช่องเก่า) งานที่ไม่เกี่ยวกับแบรนด์ → ใช้ wizard_visibility แทน
  wizard_visibility?: string | null; // โชว์ในหน้าสร้างงาน: all / brand / nobrand / hidden (lib/task-template-visibility)
};
export type RecurringRule = {
  id: string; name: string; template_id: string | null; template_label?: string | null;
  frequency: string; interval_n: number; assignee_id: string | null; assignee_label?: string | null;
  brand_id: string | null; brand_label?: string | null; campaign_id: string | null;
  start_date: string; end_date: string | null; next_run: string | null; last_run: string | null; is_active: boolean;
  // section งาน — ค่าที่ติดไปกับงานที่ระบบสร้าง (ตั้งบนกฎได้โดยตรง)
  description?: string | null; task_type?: string | null; priority?: string | null; platforms?: string[] | null; due_day?: number | null;
};

export async function listTemplates(search?: string): Promise<TaskTemplate[]> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-templates${search ? `?search=${encodeURIComponent(search)}` : ""}`));
  return (j.data as TaskTemplate[]) ?? [];
}
export async function createTemplate(body: Record<string, unknown>): Promise<{ id: string }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-templates", { method: "POST", body: JSON.stringify(body) }));
  return { id: j.id as string };
}
export async function updateTemplate(id: string, patch: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-templates/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
}
export async function deleteTemplate(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-templates/${id}`, { method: "DELETE" }));
}

export async function listRecurring(run = false): Promise<{ data: RecurringRule[]; generated: number }> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-recurring${run ? "?run=1" : ""}`));
  return { data: (j.data as RecurringRule[]) ?? [], generated: (j.generated as number) ?? 0 };
}
export async function createRecurring(body: Record<string, unknown>): Promise<{ id: string }> {
  const j = await jsonOrThrow(await apiFetch("/api/creative-recurring", { method: "POST", body: JSON.stringify(body) }));
  return { id: j.id as string };
}
export async function updateRecurring(id: string, patch: Record<string, unknown>): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-recurring/${id}`, { method: "PATCH", body: JSON.stringify(patch) }));
}
export async function deleteRecurring(id: string): Promise<void> {
  await jsonOrThrow(await apiFetch(`/api/creative-recurring/${id}`, { method: "DELETE" }));
}
export async function runRecurringNow(id: string): Promise<number> {
  const j = await jsonOrThrow(await apiFetch(`/api/creative-recurring/${id}`, { method: "POST", body: JSON.stringify({ action: "run" }) }));
  return (j.created as number) ?? 0;
}
