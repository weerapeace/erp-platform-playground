/**
 * สินค้าใหม่จากรอบนับ → ส่งฝ่ายถ่ายรูป (งาน /tasks) — 2026-12-16 · เจ้าของตอบข้อ 2.2
 *   แต่ละชิ้น (NEW-xxxx) เลือกได้: ส่ง (งานใหม่ / เพิ่มเข้างานที่มีอยู่ เช่น ทำเป็นชุดเดียวกัน) หรือ ไม่ส่ง (ทำสต๊อกอย่างเดียว ไม่ขาย)
 *   1 ชิ้น = 1 งานย่อยในงาน (config.source = "stock_count_new_item") · ผู้รับผิดชอบว่าง (ฝ่ายรูปรับเอง)
 *   ได้รูปสินค้าแล้ว → ติ๊กงานย่อยของชิ้นนั้นผ่านเอง → งานหลักเลื่อนตามกฎกลาง (recomputeTaskStatusFromSubtasks)
 *     งานเดิมที่มีของอื่นด้วย = ติ๊กแค่ส่วนของ NEW ไม่ปิดทั้งงาน (กฎกลางรอให้งานย่อยครบทุกตัวเอง)
 *   เปลี่ยนใจ (ส่ง ↔ ไม่ส่ง / ย้ายงาน) = ยกเลิกงานย่อยเดิม แล้วทำใหม่ · ทุกครั้งลง audit
 *   เก็บสถานะที่ erp_stock_count_new_items.data.photo (ไม่เพิ่มคอลัมน์)
 *   ไม่ใช้งานย่อยชนิด "images" — ชนิดนั้นอนุมัติแล้วส่งรูปเข้า SKU แต่ของใหม่ยังไม่มี SKU
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import { createCreativeTask } from "@/lib/creative-task-create-server";
import { recomputeTaskStatusFromSubtasks } from "@/lib/creative-tasks-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type PhotoSend = { send: boolean; task_id?: string | null; task_no?: string | null; subtask_id?: string | null; at?: string; by?: string | null };
export type PhotoSendMode = "new" | "existing" | "none" | "undecided";
type Item = { id: string; temp_code: string; name: string | null; data: Record<string, unknown> | null; images: { key: string; slot?: string }[] | null; count_id: string | null; status: string };
type Actor = { id: string | null; name: string | null };

export const PHOTO_SUBTASK_SOURCE = "stock_count_new_item";
export const newItemLink = (id: string) => `/inventory/count/new-items?id=${id}`;
export const photoOf = (it: { data: Record<string, unknown> | null }): PhotoSend | null => {
  const p = (it.data ?? {}).photo;
  return p && typeof p === "object" ? (p as PhotoSend) : null;
};
/** มีรูปสินค้าแล้วไหม (รูปที่ไม่ได้ระบุแบบ = รูปสินค้า) */
export const hasProductPhoto = (it: { images: { slot?: string }[] | null }) => (it.images ?? []).some((x) => (x.slot ?? "product") === "product");

const OPEN = ["todo", "in_progress", "submitted", "revision_requested"];

async function cancelSubtask(admin: Admin, p: PhotoSend | null) {
  if (!p?.subtask_id) return;
  const { data: sub } = await admin.from("erp_creative_subtasks").select("id, task_id, status").eq("id", p.subtask_id).maybeSingle();
  if (!sub || !OPEN.includes(String(sub.status))) return;
  await admin.from("erp_creative_subtasks").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("id", sub.id);
  try { await recomputeTaskStatusFromSubtasks(admin, String(sub.task_id)); } catch { /* best-effort */ }
}

function subtaskRow(it: Item) {
  const nm = (it.name ?? "").trim();
  return {
    title: `รูป ${it.temp_code}${nm ? ` · ${nm}` : ""}`,
    title_en: `Photos ${it.temp_code}${nm ? ` · ${nm}` : ""}`,
    description: `สินค้าใหม่จากรอบนับ (ยังไม่มี SKU) — ใส่รูป 3 แบบ: รูปสินค้า · รายละเอียด · ขนาด ที่ ${newItemLink(it.id)}\nได้รูปสินค้าแล้ว ระบบติ๊กงานย่อยนี้ให้เอง`,
    config: { source: PHOTO_SUBTASK_SOURCE, new_item_id: it.id, temp_code: it.temp_code, link: newItemLink(it.id) },
  };
}

async function saveState(admin: Admin, it: Item, next: PhotoSend | null, actor: Actor, extra: Record<string, unknown>) {
  const before = photoOf(it);
  const data = { ...(it.data ?? {}) } as Record<string, unknown>;
  if (next) data.photo = next; else delete data.photo;
  await admin.from("erp_stock_count_new_items").update({ data, updated_at: new Date().toISOString() }).eq("id", it.id);
  await writeAudit(admin, {
    action: "update", entityType: "erp_stock_count_new_items", entityId: it.id, actorId: actor.id, actorName: actor.name,
    metadata: { temp_code: it.temp_code, what: "photo_send", ...extra, changes: auditDiff({ photo: before ?? null }, { photo: next ?? null }) },
  });
}

/** ส่ง / ไม่ส่ง / ย้ายงาน / กลับเป็นยังไม่ตัดสิน — หลายชิ้นทีเดียวได้ */
export async function setNewItemsPhotoSend(
  admin: Admin, items: Item[], mode: PhotoSendMode, taskId: string | null, actor: Actor,
  countNos: string[],
): Promise<{ ok: true; task: { id: string; task_no: string } | null; changed: number } | { ok: false; error: string; status: number }> {
  const at = new Date().toISOString();
  const list = items.filter((x) => x.status === "pending");
  if (!list.length) return { ok: false, error: "ไม่มีสินค้าใหม่ที่ยังรอตรวจ", status: 400 };

  if (mode === "none" || mode === "undecided") {
    for (const it of list) {
      await cancelSubtask(admin, photoOf(it));
      await saveState(admin, it, mode === "none" ? { send: false, at, by: actor.name } : null, actor, { mode });
    }
    return { ok: true, task: null, changed: list.length };
  }

  // ส่ง: ชิ้นที่อยู่ในงานเดียวกันอยู่แล้วไม่ทำซ้ำ
  let task: { id: string; task_no: string } | null = null;
  let todo = list;
  if (mode === "existing") {
    if (!taskId) return { ok: false, error: "เลือกงานที่จะเพิ่มเข้าก่อน", status: 400 };
    const { data: tk } = await admin.from("erp_creative_tasks").select("id, task_no, is_active, status").eq("id", taskId).maybeSingle();
    if (!tk || !tk.is_active) return { ok: false, error: "ไม่พบงานนี้ (อาจถูกลบไปแล้ว)", status: 404 };
    const { data: term } = await admin.from("erp_creative_statuses").select("key").eq("is_terminal", true);
    if (((term ?? []) as { key: string }[]).some((s) => s.key === tk.status)) return { ok: false, error: `งาน ${tk.task_no ?? ""} ปิดไปแล้ว — เลือกงานอื่นหรือสร้างงานใหม่`, status: 400 };
    task = { id: String(tk.id), task_no: String(tk.task_no ?? "") };
    todo = list.filter((it) => { const p = photoOf(it); return !(p?.send && p.task_id === task!.id && p.subtask_id); });
    const { data: maxRow } = await admin.from("erp_creative_subtasks").select("sort_order").eq("task_id", task.id).order("sort_order", { ascending: false }).limit(1);
    let sort = ((maxRow?.[0]?.sort_order as number) ?? -1) + 1;
    for (const it of todo) {
      await cancelSubtask(admin, photoOf(it));
      const r = subtaskRow(it);
      const { data: sub, error } = await admin.from("erp_creative_subtasks").insert({ task_id: task.id, ...r, sort_order: sort++, required_before_next: false, subtask_type: null }).select("id").single();
      if (error || !sub) return { ok: false, error: "เพิ่มงานย่อยไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
      await saveState(admin, it, { send: true, task_id: task.id, task_no: task.task_no, subtask_id: String(sub.id), at, by: actor.name }, actor, { mode });
    }
    await writeAudit(admin, { action: "subtask:create", entityType: "creative_task", entityId: task.id, actorId: actor.id, actorName: actor.name, metadata: { from: "stock_count_new_items", codes: todo.map((x) => x.temp_code) } });
  } else {
    for (const it of todo) await cancelSubtask(admin, photoOf(it));
    const codes = todo.map((x) => x.temp_code);
    const r = await createCreativeTask(admin, {
      title: `รอรูป · สินค้าใหม่จากรอบนับ${countNos.length ? ` ${countNos.join(", ")}` : ""} (${codes.length} ชิ้น)`,
      description: `สินค้าใหม่ที่เจอตอนนับสต๊อก ยังไม่มี SKU — ใส่รูป 3 แบบ (รูปสินค้า · รายละเอียด · ขนาด) ที่หน้า /inventory/count/new-items\n${codes.join(", ")}\nได้รูปสินค้าครบทุกชิ้น ระบบติ๊กงานย่อยให้เอง`,
      task_type: "opt", priority: "normal",
      subtasks: todo.map((it) => { const s = subtaskRow(it); return { title: s.title, title_en: s.title_en, description: s.description, config: s.config, required_before_next: false }; }),
    }, actor);
    if (!r.ok) return r;
    task = { id: r.id, task_no: r.task_no };
    const { data: subs } = await admin.from("erp_creative_subtasks").select("id, config").eq("task_id", r.id);
    const byItem = new Map(((subs ?? []) as { id: string; config: Record<string, unknown> | null }[]).map((s) => [String(s.config?.new_item_id ?? ""), String(s.id)]));
    for (const it of todo) await saveState(admin, it, { send: true, task_id: r.id, task_no: r.task_no, subtask_id: byItem.get(it.id) ?? null, at, by: actor.name }, actor, { mode });
  }
  // ชิ้นที่มีรูปสินค้าอยู่แล้ว → ติ๊กเลย
  for (const it of todo) {
    const fresh = await admin.from("erp_stock_count_new_items").select("id, data, images").eq("id", it.id).maybeSingle();
    if (fresh.data) await syncNewItemPhotoSubtask(admin, fresh.data as Pick<Item, "id" | "data" | "images">);
  }
  return { ok: true, task, changed: todo.length };
}

/** รูปเปลี่ยน / อนุมัติแล้ว → ติ๊กงานย่อยของชิ้นนั้น (มีรูปสินค้า = ผ่าน · เอารูปสินค้าออกหมด = กลับไปรอ) · best-effort ไม่ทำให้การบันทึกรูปพัง */
export async function syncNewItemPhotoSubtask(admin: Admin, it: Pick<Item, "id" | "data" | "images">, opts: { done?: boolean } = {}): Promise<void> {
  try {
    const p = photoOf(it);
    if (!p?.send || !p.subtask_id) return;
    const { data: sub } = await admin.from("erp_creative_subtasks").select("id, task_id, status").eq("id", p.subtask_id).maybeSingle();
    if (!sub) return;
    const ok = opts.done || hasProductPhoto(it);
    const cur = String(sub.status);
    const next = ok && OPEN.includes(cur) ? "approved" : !ok && cur === "approved" ? "todo" : null;
    if (!next) return;
    await admin.from("erp_creative_subtasks").update({ status: next, updated_at: new Date().toISOString() }).eq("id", sub.id);
    await writeAudit(admin, { action: "subtask:auto_status", entityType: "creative_task", entityId: String(sub.task_id), actorId: null, actorName: "ระบบ (สินค้าใหม่จากรอบนับ)", metadata: { subtask_id: sub.id, new_item_id: it.id, changes: auditDiff({ status: cur }, { status: next }) } });
    await recomputeTaskStatusFromSubtasks(admin, String(sub.task_id));
  } catch { /* best-effort */ }
}

/** ลบสินค้าใหม่ → ยกเลิกงานย่อย · คืนกลับ → เปิดงานย่อยใหม่ (สถานะรอ) */
export async function onNewItemDeleted(admin: Admin, it: Pick<Item, "data">, restored: boolean): Promise<void> {
  try {
    const p = photoOf(it);
    if (!p?.send || !p.subtask_id) return;
    if (!restored) { await cancelSubtask(admin, p); return; }
    const { data: sub } = await admin.from("erp_creative_subtasks").select("id, task_id, status").eq("id", p.subtask_id).maybeSingle();
    if (!sub || sub.status !== "canceled") return;
    await admin.from("erp_creative_subtasks").update({ status: "todo", updated_at: new Date().toISOString() }).eq("id", sub.id);
    await recomputeTaskStatusFromSubtasks(admin, String(sub.task_id));
  } catch { /* best-effort */ }
}
