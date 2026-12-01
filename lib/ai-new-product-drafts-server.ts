/**
 * 🆕 ร่างสินค้าใหม่ (Parent SKU + SKU ลูกสี) จาก Claude — ให้คนตรวจก่อนสร้างจริง (เจ้าของเลือก 2026-11-30 แบบ A + ข้อ 1-5)
 *   เก็บในที่เก็บร่างกลาง ai_drafts: entity_type = "parent_skus_v2:new" · entity_id = id ของร่างเอง (ยังไม่มีสินค้า)
 *   fields = { code, name_th, name_en, brand_id, platform_category_id, skus: [{code, color_th, color}], task_id }
 *   คนตรวจ: กระดิ่ง (กฎ ai_draft.new_product) → ฟอร์ม "เพิ่ม Parent SKU" เดิม เติมค่าจากร่าง (?new=1&ai_draft=<id> · components/master-crud)
 *     → กดบันทึก = สร้าง Parent ทางกลางเดิม → applyNewParentDraft: สร้าง SKU ลูก + ผูกเข้างาน + ปิดร่าง + แจ้งคนร่าง
 *   ส่งกลับ/ทิ้ง/กู้ = ของเดิม returnDraft/discardDraft/restoreDraft (lib/ai-drafts-server)
 * สร้างตรง (ไม่ผ่านร่าง) สำหรับคนมีสิทธิ์สร้างสินค้า = createNewParentDirect (ล่างสุด)
 * ใช้ที่: ประตู Claude create_product_draft · /api/ai-drafts/[id]/new-product · docs/ai-connect.md
 */
import { randomUUID } from "node:crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { DRAFT_COLS, type DraftRow } from "@/lib/ai-drafts-server";
import { nearestCodes } from "@/lib/voice-code";
import { updateCreativeTask } from "@/lib/creative-task-update-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export const NEW_PARENT_ENTITY = "parent_skus_v2:new";

export type NewSku = { code: string; color_th: string | null; color: string | null };
export type NewParentFields = {
  code: string; name_th: string; name_en: string | null; brand_id: string | null; platform_category_id: string | null;
  skus: NewSku[]; task_id: string | null;
};

const s = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,39}$/;

/** ตรวจร่าง: รหัสห้ามซ้ำ (Parent + SKU) · หมวดกลางต้องมีจริง · คืนรหัสใกล้เคียงไว้เตือน */
export async function checkNewParent(admin: Admin, f: NewParentFields): Promise<{ errors: string[]; near: string[] }> {
  const errors: string[] = [];
  if (!CODE_RE.test(f.code)) errors.push("รหัสสินค้าใช้ได้แค่ตัวอักษรอังกฤษ ตัวเลข และ - _ .");
  if (!f.name_th) errors.push("ต้องมีชื่อสินค้า (ไทย)");
  const skuCodes = f.skus.map((k) => k.code);
  const dupInList = skuCodes.find((c, i) => skuCodes.indexOf(c) !== i);
  if (dupInList) errors.push(`รหัส SKU "${dupInList}" ซ้ำกันในรายการ`);
  const bad = skuCodes.filter((c) => !CODE_RE.test(c));
  if (bad.length) errors.push(`รหัส SKU ไม่ถูกต้อง: ${bad.join(", ")}`);
  const [{ data: p }, { data: k }, cat] = await Promise.all([
    admin.from("parent_skus_v2").select("code").ilike("code", f.code).limit(1),
    skuCodes.length || f.code ? admin.from("skus_v2").select("code").in("code", [...skuCodes, f.code]) : Promise.resolve({ data: [] as unknown[] }),
    f.platform_category_id ? admin.from("platform_central_categories").select("id").eq("id", f.platform_category_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if ((p ?? []).length) errors.push(`รหัส ${f.code} มีสินค้าแม่อยู่แล้ว`);
  const clash = ((k ?? []) as { code: string }[]).map((r) => r.code);
  if (clash.length) errors.push(`รหัส SKU มีอยู่แล้ว: ${clash.join(", ")}`);
  if (!f.platform_category_id) errors.push("ต้องเลือกหมวดกลางสำหรับลงขาย");
  else if (!cat.data) errors.push("ไม่พบหมวดกลางสำหรับลงขายที่เลือก");
  // รหัสใกล้เคียง (เตือน ไม่บล็อก)
  const letters = (/^[A-Za-z]+/.exec(f.code)?.[0] ?? "").slice(0, 1);
  let near: string[] = [];
  if (letters) {
    const { data: all } = await admin.from("parent_skus_v2").select("code").ilike("code", `${letters}%`).limit(3000);
    near = nearestCodes(f.code, ((all ?? []) as { code: string | null }[]).map((r) => r.code ?? "").filter((c) => c && c.toUpperCase() !== f.code.toUpperCase()), 3, 1);
  }
  return { errors, near };
}

export function cleanNewParent(raw: Record<string, unknown>): NewParentFields {
  const code = s(raw.code, 40).toUpperCase();
  const skus = (Array.isArray(raw.skus) ? raw.skus : []).slice(0, 30).map((x, i) => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    return { code: (s(r.code, 40) || `${code}-${String(i + 1).padStart(2, "0")}`).toUpperCase(), color_th: s(r.color_th, 80) || null, color: s(r.color, 80) || null };
  });
  return {
    code, name_th: s(raw.name_th, 300), name_en: s(raw.name_en, 300) || null,
    brand_id: s(raw.brand_id, 40) || null, platform_category_id: s(raw.platform_category_id, 40) || null,
    skus, task_id: s(raw.task_id, 40) || null,
  };
}

export async function createNewParentDraft(admin: Admin, args: {
  fields: NewParentFields; note: string | null; lang: string; source: string; via: string; tokenId: string | null;
  user: { id: string; name: string };
}): Promise<{ ok: true; draft: DraftRow } | { ok: false; error: string }> {
  // ร่างเดิมของคนเดียวกัน รหัสเดียวกัน ที่ยังค้าง = ถูกแทน (แก้ตามที่ส่งกลับ)
  const { data: old } = await admin.from("ai_drafts").select("id, fields").eq("entity_type", NEW_PARENT_ENTITY).eq("created_by", args.user.id).in("status", ["pending", "returned"]);
  const oldIds = ((old ?? []) as { id: string; fields: { code?: string } }[]).filter((r) => (r.fields?.code ?? "").toUpperCase() === args.fields.code).map((r) => r.id);
  if (oldIds.length) await admin.from("ai_drafts").update({ status: "superseded", updated_at: new Date().toISOString() }).in("id", oldIds);
  const id = randomUUID();
  const { data, error } = await admin.from("ai_drafts").insert({
    id, entity_type: NEW_PARENT_ENTITY, entity_id: id, fields: args.fields, base: {}, meanings: {},
    note: args.note?.slice(0, 1000) || null, lang: args.lang, source: args.source, token_id: args.tokenId,
    created_by: args.user.id, created_by_name: args.user.name, status: "pending",
  }).select(DRAFT_COLS).single();
  if (error || !data) return { ok: false, error: "บันทึกร่างไม่สำเร็จ ลองใหม่อีกครั้ง" };
  await writeAudit(admin, {
    action: "ai_draft.create", entityType: "ai_drafts", entityId: id, actorId: args.user.id, actorName: args.user.name,
    metadata: { draft_id: id, new_product: true, code: args.fields.code, via: args.via, skus: args.fields.skus.map((k) => k.code), changes: { new_product: { old: null, new: args.fields.code } } },
  });
  try {
    await admin.rpc("erp_notify_for_event", {
      p_event_type: "ai_draft.new_product", p_entity_type: "ai_drafts", p_entity_id: id, p_actor_id: args.user.id,
      p_ctx: { label: `${args.fields.code} ${args.fields.name_th}`, actor: args.user.name, via: args.via, skus: String(args.fields.skus.length) },
    });
  } catch { /* best-effort */ }
  return { ok: true, draft: data as unknown as DraftRow };
}

export async function getNewParentDraft(admin: Admin, id: string): Promise<(DraftRow & { f: NewParentFields }) | null> {
  const { data } = await admin.from("ai_drafts").select(DRAFT_COLS).eq("id", id).eq("entity_type", NEW_PARENT_ENTITY).maybeSingle();
  if (!data) return null;
  const d = data as unknown as DraftRow;
  return { ...d, f: cleanNewParent(d.fields as unknown as Record<string, unknown>) };
}

/**
 * คนตรวจกดบันทึกฟอร์มแล้ว (Parent ถูกสร้างทางกลางเดิม) → สร้าง SKU ลูก + ผูกงาน + ปิดร่าง + แจ้งคนร่าง
 * SKU ที่รหัสมีอยู่แล้วตอนนี้ = ข้าม (บอกในผล) · ผูกงานพลาด = ไม่ขวาง (บอกในผล)
 */
export async function applyNewParentDraft(admin: Admin, id: string, parentId: string, reviewer: { id: string; name: string }, can: (p: string) => boolean | Promise<boolean>):
  Promise<{ ok: true; created_skus: string[]; skipped_skus: string[]; linked_task: string | null } | { ok: false; status: number; error: string }> {
  const d = await getNewParentDraft(admin, id);
  if (!d) return { ok: false, status: 404, error: "ไม่พบร่างนี้" };
  if (d.status !== "pending" && d.status !== "returned") return { ok: false, status: 409, error: "ร่างนี้ปิดไปแล้ว" };
  const { data: par } = await admin.from("parent_skus_v2").select("id, code, name_th, brand_id").eq("id", parentId).maybeSingle();
  const p = par as { id: string; code: string; name_th: string | null; brand_id: string | null } | null;
  if (!p) return { ok: false, status: 404, error: "ไม่พบสินค้าที่เพิ่งสร้าง" };

  const kids = await createChildSkusAndLink(admin, d.f, p, reviewer, can);
  if (!kids.ok) return { ok: false, status: 400, error: `สร้างสินค้าแม่แล้ว แต่สร้าง SKU ลูกไม่สำเร็จ: ${kids.error} — เพิ่ม SKU เองในหน้าสินค้า` };
  const { created, taken, linked } = kids;

  const now = new Date().toISOString();
  await admin.from("ai_drafts").update({
    status: "applied", applied_fields: ["parent", ...created.map((c) => `sku:${c}`)], reviewed_by: reviewer.id, reviewed_by_name: reviewer.name, reviewed_at: now, updated_at: now,
    base: { parent_id: p.id },
  }).eq("id", id);
  await writeAudit(admin, {
    action: "ai_draft.apply", entityType: "ai_drafts", entityId: id, actorId: reviewer.id, actorName: reviewer.name,
    metadata: { new_product: true, parent_id: p.id, code: p.code, created_skus: created, skipped_skus: [...taken], linked_task: linked, changes: { status: { old: d.status, new: "applied" } } },
  });
  if (d.created_by) {
    await admin.from("erp_notifications").insert({
      user_id: d.created_by, event_type: "ai_draft.applied", title: `สินค้าใหม่ ${p.code} อนุมัติแล้ว`,
      body: `${reviewer.name} สร้างสินค้าจากร่างของคุณแล้ว${created.length ? ` · SKU ${created.length} ตัว` : ""}${linked ? ` · ผูกงาน ${linked}` : ""}`,
      link_url: `/master/parent-skus?open=${p.id}`, entity_type: "parent_skus_v2", entity_id: p.id, priority: "normal",
    }).then(() => undefined, () => undefined);
  }
  return { ok: true, created_skus: created, skipped_skus: [...taken], linked_task: linked };
}

/** สร้าง SKU ลูก (ข้ามรหัสที่มีแล้ว) + ผูก Parent เข้างาน — ใช้ทั้งตอนอนุมัติร่าง และตอนสร้างตรง */
async function createChildSkusAndLink(admin: Admin, f: NewParentFields, p: { id: string; code: string; name_th: string | null }, actor: { id: string; name: string }, can: (p: string) => boolean | Promise<boolean>):
  Promise<{ ok: true; created: string[]; createdIds: string[]; taken: Set<string>; linked: string | null } | { ok: false; error: string }> {
  const codes = f.skus.map((k) => k.code);
  const { data: exist } = codes.length ? await admin.from("skus_v2").select("code").in("code", codes) : { data: [] as unknown[] };
  const taken = new Set(((exist ?? []) as { code: string }[]).map((r) => r.code));
  const rows = f.skus.filter((k) => !taken.has(k.code)).map((k) => ({
    code: k.code, name_th: [p.name_th ?? p.code, k.color_th].filter(Boolean).join(" "), parent_sku_id: p.id,
    color: k.color, color_th: k.color_th, is_active: true, sale_ok: true, purchase_ok: true,
  }));
  let created: string[] = []; let createdIds: string[] = [];
  if (rows.length) {
    const { data: ins, error } = await admin.from("skus_v2").insert(rows).select("id, code");
    if (error) return { ok: false, error: error.message };
    created = ((ins ?? []) as { code: string }[]).map((r) => r.code);
    createdIds = ((ins ?? []) as { id: string }[]).map((r) => r.id);
  }
  let linked: string | null = null;
  if (f.task_id) {
    const { data: links } = await admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", f.task_id);
    const cur = ((links ?? []) as { parent_sku_id: string }[]).map((l) => l.parent_sku_id);
    const r = await updateCreativeTask(admin, f.task_id, { parent_sku_ids: [...new Set([...cur, p.id])] }, { id: actor.id, email: actor.name }, can);
    if (r.ok) linked = String((r.data as { task_no?: string }).task_no ?? f.task_id);
  }
  return { ok: true, created, createdIds, taken, linked };
}

/**
 * 🆕 สร้างสินค้าใหม่ทันที (ไม่ผ่านร่าง) — เจ้าของสั่ง 2026-12-01: คนที่มีสิทธิ์สร้างสินค้า (products.create) + การเชื่อมต่อแบบบันทึกตรง
 *   Claude สรุปให้ยืนยันก่อน แล้วสร้าง Parent + SKU ลูก + ผูกงาน · audit "create" + "ai_connect.product_create" (ใช้ย้อน)
 *   SKU ลูกพลาด = ลบ Parent ที่เพิ่งสร้างคืน (กันของค้างครึ่ง ๆ เหมือนตัวช่วยสร้าง SKU จากใบงานออกแบบ)
 *   ย้อน = undoNewParentDirect: เอาออกจากงาน + ปิดใช้งาน (เก็บเข้าคลัง · กู้คืนได้ในหน้า Parent SKU)
 */
export async function createNewParentDirect(admin: Admin, f: NewParentFields, actor: { id: string; name: string }, can: (p: string) => boolean | Promise<boolean>, meta: { via: string; tokenId: string | null; note: string | null }):
  Promise<{ ok: true; parent_id: string; created_skus: string[]; skipped_skus: string[]; linked_task: string | null } | { ok: false; error: string }> {
  const check = await checkNewParent(admin, f);
  if (check.errors.length) return { ok: false, error: check.errors.join(" · ") };
  const { data: par, error } = await admin.from("parent_skus_v2").insert({
    code: f.code, name_th: f.name_th, name_en: f.name_en, brand_id: f.brand_id, platform_category_id: f.platform_category_id,
    product_family: "general", is_active: true,
  }).select("id, code, name_th").single();
  if (error || !par) return { ok: false, error: error?.message?.includes("duplicate") ? `รหัส ${f.code} มีอยู่แล้ว` : "สร้างสินค้าแม่ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const p = par as { id: string; code: string; name_th: string | null };
  const kids = await createChildSkusAndLink(admin, f, p, actor, can);
  if (!kids.ok) {
    await admin.from("parent_skus_v2").delete().eq("id", p.id);
    return { ok: false, error: `สร้าง SKU ลูกไม่สำเร็จ (${kids.error}) — ยังไม่ได้สร้างอะไร` };
  }
  await writeAudit(admin, { action: "create", entityType: "parent_skus_v2", entityId: p.id, actorId: actor.id, actorName: actor.name, metadata: { entity: "parent-skus", source: "ai_connect", via: meta.via } });
  await writeAudit(admin, {
    action: "ai_connect.product_create", entityType: "parent_skus_v2", entityId: p.id, actorId: actor.id, actorName: actor.name,
    metadata: {
      code: p.code, parent_id: p.id, sku_ids: kids.createdIds, created_skus: kids.created, skipped_skus: [...kids.taken],
      task_id: kids.linked ? f.task_id : null, linked_task: kids.linked, via: meta.via, token_id: meta.tokenId, note: meta.note,
      changes: { new_product: { old: null, new: p.code } },
    },
  });
  return { ok: true, parent_id: p.id, created_skus: kids.created, skipped_skus: [...kids.taken], linked_task: kids.linked };
}

/** ย้อนการสร้างตรง: เอาออกจากงาน + ปิดใช้งาน Parent และ SKU ลูกที่สร้างรอบนั้น (ไม่ลบ · กู้ได้) */
export async function undoNewParentDirect(admin: Admin, m: Record<string, unknown>, actor: { id: string; name: string }, can: (p: string) => boolean | Promise<boolean>): Promise<{ ok: boolean; note: string }> {
  const parentId = String(m.parent_id ?? "");
  if (!parentId) return { ok: false, note: "missing product id" };
  const taskId = typeof m.task_id === "string" ? m.task_id : null;
  if (taskId) {
    const { data: links } = await admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", taskId);
    const cur = ((links ?? []) as { parent_sku_id: string }[]).map((l) => l.parent_sku_id);
    if (cur.includes(parentId)) await updateCreativeTask(admin, taskId, { parent_sku_ids: cur.filter((x) => x !== parentId) }, { id: actor.id, email: actor.name }, can);
  }
  const skuIds = (Array.isArray(m.sku_ids) ? m.sku_ids : []).map(String).filter(Boolean);
  const now = new Date().toISOString();
  if (skuIds.length) await admin.from("skus_v2").update({ is_active: false, updated_at: now }).in("id", skuIds);
  const { error } = await admin.from("parent_skus_v2").update({ is_active: false, updated_at: now }).eq("id", parentId);
  if (error) return { ok: false, note: "couldn't archive the product" };
  await writeAudit(admin, {
    action: "update", entityType: "parent_skus_v2", entityId: parentId, actorId: actor.id, actorName: actor.name,
    metadata: { source: "ai_connect undo", changes: { is_active: { old: true, new: false } }, skus_archived: skuIds.length },
  });
  return { ok: true, note: `product ${String(m.code ?? "")} archived${skuIds.length ? ` with ${skuIds.length} SKU(s)` : ""}${taskId ? " and removed from the task" : ""} — restorable on the Parent SKU page (show inactive)` };
}
