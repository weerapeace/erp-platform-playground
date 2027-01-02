/**
 * 🎨 Creative Studio รอบ 6 — ตรวจก่อนส่ง + ส่งตรวจในคิวใบงาน Creative (ฝั่งเซิร์ฟเวอร์)
 *   loadCheckContext   = ข้อมูลที่หน้าใช้ตรวจ (โลโก้แบรนด์ · ราคาปัจจุบันของสินค้าที่ผูก · ทะเบียนฟอนต์)
 *   submitDraftReview  = ส่งตรวจ → งานย่อย "รออนุมัติ" ในใบงานที่ผูก (สร้างใหม่ หรือใช้ตัวเดิมของแบบร่างนี้) + แนบรูปทุกขนาด
 *                        เปลี่ยนสถานะผ่านตัวแก้งานย่อยกลาง (updateCreativeSubtask) → แจ้งผู้ตรวจ/กลุ่มไลน์ เหมือนส่งงานปกติ
 *   syncSubtaskFromDraft = อนุมัติ/ส่งกลับแก้/ถอนกลับในหน้า Studio → งานย่อยเปลี่ยนตาม (สิทธิ์ตามกติกางานย่อยเดิม)
 *   ฝั่งคิว → แบบร่าง อยู่ lib/creative-studio-review-sync-server.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { setSubtaskAssignees } from "@/lib/creative-tasks-server";
import { updateCreativeSubtask } from "@/lib/creative-subtask-update-server";
import { loadBrandFonts } from "@/lib/brand-fonts-server";
import { STUDIO_TABLE } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE, type DraftStatus } from "@/lib/creative-studio-drafts";
import type { CheckContext } from "@/lib/creative-studio-check";
import { STUDIO_SUBTASK_SOURCE } from "@/lib/creative-studio-review-sync-server";
import { langT, reqLang } from "@/lib/lang-server";
import type { Lang } from "@/lib/lang";

export type ReviewActor = { id: string | null; email: string | null; role: string; /** ภาษาของข้อความเตือนที่ตอบกลับ */ lang?: Lang };
export type ReviewImage = { r2_key: string; file_name: string; label: string };
type Can = (perm: string) => Promise<boolean>;
type Fail = { ok: false; status: number; error: string };

export type CheckContextResponse = { ctx: CheckContext; task: { id: string; task_no: string | null; title: string } | null; subtask: { id: string; status: string } | null;
  /** รอบ 7: แม่แบบที่เก็บจากแบบร่างนี้แล้ว (null = ยังไม่เก็บ → โชว์แถบ "เก็บเป็นแม่แบบ" เมื่ออนุมัติ) */
  template_id: string | null };

/** งานย่อยของแบบร่างนี้ (ถ้าเคยส่งตรวจแล้ว) */
export async function findStudioSubtask(admin: SupabaseClient, draftId: string): Promise<{ id: string; task_id: string; status: string; title: string } | null> {
  const { data } = await admin.from("erp_creative_subtasks").select("id, task_id, status, title, config").eq("config->>studio_draft_id", draftId).order("created_at", { ascending: false }).limit(1);
  const r = (data ?? [])[0] as { id: string; task_id: string; status: string | null; title: string } | undefined;
  return r ? { id: r.id, task_id: r.task_id, status: r.status ?? "todo", title: r.title } : null;
}

export async function loadCheckContext(admin: SupabaseClient, projectId: string, draftId?: string | null): Promise<CheckContextResponse | null> {
  const { data: p } = await admin.from(STUDIO_TABLE).select("id, brand_id, parent_sku_ids, creative_task_id").eq("id", projectId).maybeSingle();
  const proj = p as { brand_id: string | null; parent_sku_ids: string[] | null; creative_task_id: string | null } | null;
  if (!proj) return null;
  const parents = (proj.parent_sku_ids ?? []).filter(Boolean);
  const [{ data: brand }, { data: skus }, fonts, { data: task }, subtask, { data: tpls }] = await Promise.all([
    proj.brand_id ? admin.from("brands").select("name, logo_url").eq("id", proj.brand_id).maybeSingle() : Promise.resolve({ data: null }),
    parents.length ? admin.from("skus_v2").select("code, list_price, fake_price").in("parent_sku_id", parents).not("is_active", "is", false).limit(500) : Promise.resolve({ data: [] }),
    loadBrandFonts(admin),
    proj.creative_task_id ? admin.from("erp_creative_tasks").select("id, task_no, title").eq("id", proj.creative_task_id).maybeSingle() : Promise.resolve({ data: null }),
    draftId ? findStudioSubtask(admin, draftId) : Promise.resolve(null),
    draftId ? admin.from(STUDIO_DRAFTS_TABLE).select("id").eq("kind", "template").eq("parent_id", draftId).eq("is_active", true).limit(1) : Promise.resolve({ data: [] }),
  ]);
  const b = brand as { name?: string; logo_url?: string | null } | null;
  const logo = (b?.logo_url ?? "").trim();
  const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));
  const t = task as { id: string; task_no: string | null; title: string | null } | null;
  return {
    ctx: {
      brandName: b?.name ?? null,
      // โลโก้แบรนด์เก็บเป็น R2 key · ลิงก์ภายนอก (http) ใส่ผืนผ้าใบไม่ได้ → ถือว่าไม่มี
      logoKey: logo && !/^https?:/i.test(logo) ? logo : null,
      prices: ((skus ?? []) as { code: string; list_price: unknown; fake_price: unknown }[]).map((s) => ({ code: s.code, list: num(s.list_price), fake: num(s.fake_price) })).filter((s) => s.list || s.fake),
      fonts: fonts.map((f) => ({ id: f.id, name: f.name, license: f.license })),
    },
    task: t ? { id: t.id, task_no: t.task_no, title: t.title ?? "" } : null,
    subtask: subtask ? { id: subtask.id, status: subtask.status } : null,
    template_id: ((tpls ?? []) as { id: string }[])[0]?.id ?? null,
  };
}

/** ส่งตรวจในคิวใบงาน Creative (ข้อ 3) */
export async function submitDraftReview(admin: SupabaseClient, p: {
  draft: { id: string; name: string; version_no: number };
  project: { id: string; name: string; creative_task_id: string };
  images: ReviewImage[]; actor: ReviewActor; can: Can;
}): Promise<{ ok: true; subtaskId: string; created: boolean } | Fail> {
  const taskId = p.project.creative_task_id, t = langT(p.actor.lang ?? "th");
  const title = `Studio: ${p.project.name} · ${p.draft.name}`.slice(0, 200);
  const description = `แบบร่างจาก Creative Studio ${p.images.length} ขนาด (${p.images.map((i) => i.label).join(", ")}) — เปิดแก้: /tasks/studio?p=${p.project.id}`;
  let sub = await findStudioSubtask(admin, p.draft.id);
  if (sub && sub.task_id !== taskId) sub = null;   // เปลี่ยนใบงานที่ผูกแล้ว → งานย่อยใหม่ในใบงานใหม่
  if (sub?.status === "approved") return { ok: false, status: 409, error: t("แบบร่างนี้อนุมัติในใบงานแล้ว — กด \"เวอร์ชันใหม่\" ก่อนส่งตรวจอีกรอบ", "This draft is already approved in the task — press \"New version\" before sending it for review again") };
  if (sub?.status === "submitted") return { ok: false, status: 409, error: t("แบบร่างนี้รอตรวจอยู่แล้ว", "This draft is already waiting for review") };
  let created = false;
  if (!sub) {
    const { data: maxRow } = await admin.from("erp_creative_subtasks").select("sort_order").eq("task_id", taskId).order("sort_order", { ascending: false }).limit(1);
    const sort = (((maxRow ?? [])[0] as { sort_order?: number } | undefined)?.sort_order ?? -1) + 1;
    const { data: row, error } = await admin.from("erp_creative_subtasks").insert({
      task_id: taskId, title, description, assignee_id: p.actor.id, status: "todo", sort_order: sort,
      config: { source: STUDIO_SUBTASK_SOURCE, studio_draft_id: p.draft.id, studio_project_id: p.project.id },
    }).select("id").single();
    if (error || !row) return { ok: false, status: 400, error: friendlyDbError(error?.message ?? t("สร้างงานย่อยไม่สำเร็จ", "Could not create the subtask"), p.actor.lang) };
    sub = { id: String((row as { id: string }).id), task_id: taskId, status: "todo", title };
    created = true;
    if (p.actor.id) await setSubtaskAssignees(admin, sub.id, [p.actor.id]);
    await writeAudit(admin, { action: "subtask:create", entityType: "creative_task", entityId: taskId, actorId: p.actor.id, actorName: p.actor.email, metadata: { title, source: "studio", studio_draft_id: p.draft.id } });
  } else {
    // ส่งซ้ำ (หลังขอแก้/ถอนกลับ): ชื่อ/คำอธิบายใหม่ · ยกเลิกไว้ → กลับเป็นยังไม่เริ่มก่อน (เส้นทางสถานะงานย่อยเดิม)
    await admin.from("erp_creative_subtasks").update({ title, description, ...(sub.status === "canceled" ? { status: "todo" } : {}) }).eq("id", sub.id);
  }
  // รูปชุดใหม่แทนชุดเดิม (ไฟล์เก่ายังอยู่ใน R2 · ประวัติเก็บ key เดิมใน audit)
  const { data: oldAtt } = await admin.from("erp_creative_attachments").select("id, r2_key").eq("subtask_id", sub.id).eq("kind", "image");
  if ((oldAtt ?? []).length) await admin.from("erp_creative_attachments").delete().in("id", (oldAtt as { id: string }[]).map((a) => a.id));
  const { error: attErr } = await admin.from("erp_creative_attachments").insert(p.images.map((im) => ({
    task_id: taskId, subtask_id: sub!.id, kind: "image", label: im.label, r2_key: im.r2_key, file_name: im.file_name, content_type: "image/jpeg", uploaded_by: p.actor.id,
  })));
  if (attErr) return { ok: false, status: 400, error: friendlyDbError(attErr.message, p.actor.lang) };

  const r = await updateCreativeSubtask(admin as never, taskId, { subtask_id: sub.id, status: "submitted", from_studio: true }, p.actor, p.can);
  if (r.status >= 400) {
    if (created) await admin.from("erp_creative_subtasks").delete().eq("id", sub.id);   // ส่งไม่ผ่าน (เช่น ใบงานปิดแล้ว) → ไม่ทิ้งงานย่อยค้าง
    return { ok: false, status: r.status, error: String(r.body.error ?? t("ส่งตรวจไม่สำเร็จ", "Could not send for review")) };
  }
  await writeAudit(admin, {
    action: "studio:submit_review", entityType: "studio_drafts", entityId: p.draft.id, actorId: p.actor.id, actorName: p.actor.email,
    metadata: { project_id: p.project.id, task_id: taskId, subtask_id: sub.id, images: p.images.map((i) => i.r2_key), replaced: (oldAtt ?? []).map((a) => (a as { r2_key: string }).r2_key) },
  });
  return { ok: true, subtaskId: sub.id, created };
}

/** แบบร่างเปลี่ยนสถานะในหน้า Studio → งานย่อยที่ผูก (ถ้ามี) เปลี่ยนตาม · ไม่มีงานย่อย = ผ่าน */
export async function syncSubtaskFromDraft(admin: SupabaseClient, draftId: string, to: DraftStatus, actor: ReviewActor, can: Can, comment?: string | null): Promise<{ ok: true; synced: boolean } | Fail> {
  const sub = await findStudioSubtask(admin, draftId);
  if (!sub) return { ok: true, synced: false };
  const target = to === "approved" ? "approved" : to === "changes" ? "revision_requested" : to === "draft" ? "canceled" : "submitted";
  if (sub.status === target) return { ok: true, synced: false };
  if (target === "canceled") {
    // ถอนกลับเป็นร่าง = ยกเลิกงานย่อยที่ยังรอตรวจ (ระบบทำแทน · ส่งตรวจใหม่จะกลับมาใช้งานย่อยเดิม)
    if (sub.status !== "submitted") return { ok: true, synced: false };
    const { error } = await admin.from("erp_creative_subtasks").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("id", sub.id);
    if (error) return { ok: false, status: 400, error: friendlyDbError(error.message, actor.lang) };
    await writeAudit(admin, { action: "subtask:cancel", entityType: "creative_subtask", entityId: sub.id, actorId: actor.id, actorName: actor.email, metadata: { task_id: sub.task_id, via: "studio_withdraw", changes: [{ field: "status", old: sub.status, new: "canceled" }] } });
    return { ok: true, synced: true };
  }
  // กลับเป็น "ส่งตรวจ" (เช่น ย้อนการอนุมัติ/ขอแก้) → งานย่อยกลับเป็นรออนุมัติ · ส่งตรวจครั้งใหม่ใช้ submitDraftReview (แนบรูปใหม่)
  if (target === "submitted" && sub.status !== "approved" && sub.status !== "revision_requested") return { ok: true, synced: false };
  const r = await updateCreativeSubtask(admin as never, sub.task_id, { subtask_id: sub.id, status: target, from_studio: true, ...(comment ? { comment } : {}) }, actor, can);
  if (r.status >= 400) return { ok: false, status: r.status, error: langT(actor.lang ?? "th")(`เปลี่ยนงานย่อยในใบงานไม่ได้: ${String(r.body.error ?? "")}`, `Could not change the subtask in the task: ${String(r.body.error ?? "")}`) };
  return { ok: true, synced: true };
}

/** ผู้ทำ + ตัวเช็กสิทธิ์รายตัว จาก request (ใช้กับกติกางานย่อยเดิม) */
export async function reviewActorFrom(request: Request): Promise<{ actor: ReviewActor; can: Can }> {

  const sb = supabaseFromRequest(request);
  let id: string | null = null, email: string | null = null, role = "viewer";
  try { const u = (await sb.auth.getUser()).data.user; id = u?.id ?? null; email = u?.email ?? null; } catch { /* */ }
  try { const { data } = await sb.rpc("erp_current_user"); role = ((data as { role?: string | null } | null)?.role) ?? "viewer"; } catch { /* */ }
  const can: Can = async (perm) => { try { const { data } = await sb.rpc("erp_can", { p_permission: perm }); return data === true; } catch { return false; } };
  return { actor: { id, email, role, lang: reqLang(request) }, can };
}
