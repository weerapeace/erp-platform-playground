/**
 * 📝 ร่างข้อความจาก AI (ของกลาง · ตาราง ai_drafts) — ใช้เมื่อบัญชีถูกตั้งเป็น "ร่าง" (เช่นพนักงาน) ในประตู Claude/Codex
 *   สร้างร่าง (แทนร่างเก่าของคนเดียวกันในสินค้าเดียวกัน) → แจ้งกระดิ่งหัวหน้า (กฎ ai_draft.submitted)
 *   หัวหน้า: ใช้ร่าง (เลือกช่อง/แก้ก่อนใช้ได้ → บันทึกตามทางกลาง lib/product-text-save-server) · ส่งกลับให้แก้ (แจ้งคนร่าง) · ทิ้ง (กู้คืนได้ 30 วัน)
 * ทุกการกระทำลง audit · เอกสาร docs/ai-connect.md
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { saveProductFields } from "@/lib/product-text-save-server";
import {
  DRAFT_RESTORE_DAYS, AI_SKU_COLS, aiFieldLabel, cleanDraftValues, isParentKey, parseSkuKey,
  type AiConnectLang, type DraftStatus,
} from "@/lib/ai-connect";

type Admin = ReturnType<typeof supabaseAdmin>;
const ENTITY = "parent_skus_v2";

export type DraftRow = {
  id: string; entity_type: string; entity_id: string;
  fields: Record<string, string>; base: Record<string, string | null>; meanings: Record<string, string>;
  note: string | null; lang: AiConnectLang; source: string; token_id: string | null;
  created_by: string | null; created_by_name: string | null; status: DraftStatus; review_note: string | null;
  applied_fields: string[] | null; reviewed_by: string | null; reviewed_by_name: string | null; reviewed_at: string | null;
  created_at: string; updated_at: string;
};
export const DRAFT_COLS = "id, entity_type, entity_id, fields, base, meanings, note, lang, source, token_id, created_by, created_by_name, status, review_note, applied_fields, reviewed_by, reviewed_by_name, reviewed_at, created_at, updated_at";

type Person = { id: string; name: string; role: string };

/** สร้างร่างใหม่ — ร่างที่ยังค้าง (รอตรวจ/ส่งกลับ) ของคนเดียวกันในสินค้าเดียวกัน = ถูกแทน (superseded) */
export async function createDraft(admin: Admin, args: {
  /** คีย์ช่อง Parent (ข้อความ/หมวด/รับประกัน/ขนาด/น้ำหนัก) หรือ "sku:<id>:color_th|color" (lib/ai-connect) */
  parentId: string; patch: Record<string, string>; meanings: Record<string, string>;
  note?: string | null; lang: AiConnectLang; source: string; via: string; tokenId: string | null; user: Person;
}): Promise<{ ok: true; draft: DraftRow; replaced: number; code: string | null } | { ok: false; status: number; error: string }> {
  const keys = Object.keys(args.patch);
  if (!keys.length) return { ok: false, status: 400, error: "ไม่มีข้อความให้บันทึกเป็นร่าง" };
  const pKeys = keys.filter(isParentKey);
  const skuIds = [...new Set(keys.map((k) => parseSkuKey(k)?.skuId).filter((x): x is string => !!x))];
  const [{ data: cur }, { data: skuRows }] = await Promise.all([
    admin.from(ENTITY).select(["id", "code", "name_th", "is_active", ...pKeys].join(",")).eq("id", args.parentId).maybeSingle(),
    skuIds.length ? admin.from("skus_v2").select(`id, parent_sku_id, ${AI_SKU_COLS}`).in("id", skuIds) : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const c = cur as unknown as (Record<string, unknown> & { code?: string | null; name_th?: string | null; is_active?: boolean | null }) | null;
  if (!c) return { ok: false, status: 404, error: "ไม่พบสินค้านี้" };
  if (c.is_active === false) return { ok: false, status: 409, error: "สินค้านี้ถูกลบ/เก็บเข้าคลังแล้ว" };
  const skuById = new Map(((skuRows ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), r]));
  if (skuIds.some((id) => skuById.get(id)?.parent_sku_id !== args.parentId)) return { ok: false, status: 400, error: "มี SKU ที่ไม่ใช่ของสินค้านี้" };
  const base = Object.fromEntries(keys.map((k) => {
    const s = parseSkuKey(k);
    const v = s ? skuById.get(s.skuId)?.[s.col] : c[k];
    return [k, v == null ? null : String(v)];
  }));

  const { data: old } = await admin.from("ai_drafts").select("id").eq("entity_type", ENTITY).eq("entity_id", args.parentId)
    .eq("created_by", args.user.id).in("status", ["pending", "returned"]);
  const oldIds = ((old ?? []) as { id: string }[]).map((r) => r.id);
  const now = new Date().toISOString();
  if (oldIds.length) await admin.from("ai_drafts").update({ status: "superseded", updated_at: now }).in("id", oldIds);

  const { data, error } = await admin.from("ai_drafts").insert({
    entity_type: ENTITY, entity_id: args.parentId, fields: args.patch, base, meanings: args.meanings,
    note: args.note?.trim().slice(0, 1000) || null, lang: args.lang, source: args.source, token_id: args.tokenId,
    created_by: args.user.id, created_by_name: args.user.name, status: "pending",
  }).select(DRAFT_COLS).single();
  if (error || !data) return { ok: false, status: 500, error: "บันทึกร่างไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const draft = data as unknown as DraftRow;

  await writeAudit(admin, {
    action: "ai_draft.create", entityType: ENTITY, entityId: args.parentId, actorId: args.user.id, actorName: args.user.name,
    metadata: { draft_id: draft.id, via: args.via, fields: keys, replaced: oldIds, code: c.code ?? undefined },
  });
  // กระดิ่งหัวหน้า (กฎ ai_draft.submitted — แก้คนรับได้ที่หน้ากฎแจ้งเตือน) · พลาดไม่ขวาง
  try {
    await admin.rpc("erp_notify_for_event", {
      p_event_type: "ai_draft.submitted", p_entity_type: ENTITY, p_entity_id: args.parentId, p_actor_id: args.user.id,
      p_ctx: { label: [c.code, c.name_th].filter(Boolean).join(" "), actor: args.user.name, via: args.via, fields: keys.map((k) => aiFieldLabel(k)).join(", ") },
    });
  } catch { /* best-effort */ }
  return { ok: true, draft, replaced: oldIds.length, code: c.code ?? null };
}

export async function getDraft(admin: Admin, id: string): Promise<DraftRow | null> {
  const { data } = await admin.from("ai_drafts").select(DRAFT_COLS).eq("id", id).maybeSingle();
  return (data as unknown as DraftRow | null) ?? null;
}

export async function listDrafts(admin: Admin, opts: { entityId?: string; createdBy?: string; statuses?: DraftStatus[]; limit?: number }): Promise<DraftRow[]> {
  let q = admin.from("ai_drafts").select(DRAFT_COLS).eq("entity_type", ENTITY).order("created_at", { ascending: false })
    .limit(Math.min(Math.max(opts.limit ?? 50, 1), 200));
  if (opts.entityId) q = q.eq("entity_id", opts.entityId);
  if (opts.createdBy) q = q.eq("created_by", opts.createdBy);
  if (opts.statuses?.length) q = q.in("status", opts.statuses);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as DraftRow[];
}

/** รหัส + ชื่อสินค้าของร่างหลายใบ (โชว์ในรายการ) */
export async function draftProductLabels(admin: Admin, ids: string[]): Promise<Record<string, { code: string | null; name: string | null }>> {
  const uniq = [...new Set(ids)].slice(0, 200);
  if (!uniq.length) return {};
  const { data } = await admin.from(ENTITY).select("id, code, name_th").in("id", uniq);
  return Object.fromEntries(((data ?? []) as { id: string; code: string | null; name_th: string | null }[]).map((r) => [r.id, { code: r.code, name: r.name_th }]));
}

type ActResult = { ok: true; draft: DraftRow; saved?: string[]; round?: string } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): ActResult => ({ ok: false, status, error });

/**
 * ใช้ร่าง — fields = ช่องที่ติ๊ก (ไม่ส่ง = ทุกช่อง) · edits = ข้อความที่หัวหน้าแก้ก่อนใช้
 * บันทึกผ่านทางกลาง (สิทธิ์ระดับฟิลด์ · เวอร์ชันเก่า · audit · Platform Description ตามสูตร)
 */
export async function applyDraft(admin: Admin, id: string, reviewer: Person, opt: { fields?: string[]; edits?: Record<string, unknown> }): Promise<ActResult> {
  const d = await getDraft(admin, id);
  if (!d) return fail(404, "ไม่พบร่างนี้");
  if (d.status !== "pending" && d.status !== "returned") return fail(409, "ร่างนี้ถูกใช้/ทิ้ง/แทนที่ไปแล้ว");
  const want = (opt.fields?.length ? opt.fields : Object.keys(d.fields)).filter((k) => k in d.fields && (isParentKey(k) || !!parseSkuKey(k)));
  if (!want.length) return fail(400, "ยังไม่ได้เลือกช่องที่จะใช้");
  const merged: Record<string, unknown> = {};
  for (const k of want) merged[k] = typeof opt.edits?.[k] === "string" ? opt.edits[k] : d.fields[k];
  const patch = cleanDraftValues(merged);
  if (!Object.keys(patch).length) return fail(400, "ค่าที่จะใช้ว่าง/ไม่ถูกต้องทั้งหมด");

  const res = await saveProductFields(admin, {
    parentId: d.entity_id, patch, actor: reviewer, source: "ai_draft", via: `ร่าง AI · ${d.created_by_name ?? "ไม่ทราบชื่อ"}`,
    auditMeta: { draft_id: d.id, drafted_by: d.created_by_name },
  });
  if (!res.ok) return fail(res.status, res.error);
  const now = new Date().toISOString();
  const edited = want.filter((k) => typeof opt.edits?.[k] === "string" && opt.edits[k] !== d.fields[k]);
  const { data, error } = await admin.from("ai_drafts").update({
    status: "applied", applied_fields: Object.keys(patch), reviewed_by: reviewer.id, reviewed_by_name: reviewer.name, reviewed_at: now, updated_at: now,
  }).eq("id", d.id).select(DRAFT_COLS).single();
  if (error) return fail(500, "บันทึกลงสินค้าแล้ว แต่ปรับสถานะร่างไม่สำเร็จ");
  await writeAudit(admin, {
    action: "ai_draft.apply", entityType: "ai_drafts", entityId: d.id, actorId: reviewer.id, actorName: reviewer.name,
    metadata: { parent_id: d.entity_id, fields: Object.keys(patch), edited, drafted_by: d.created_by_name, round: res.round },
  });
  return { ok: true, draft: data as unknown as DraftRow, saved: res.saved, round: res.round };
}

/** ส่งกลับให้แก้ — note บอกว่าแก้อะไร (AI ของคนร่างจะแปลให้เองถ้าเขาใช้ภาษาอังกฤษ) · แจ้งกระดิ่งคนร่าง */
export async function returnDraft(admin: Admin, id: string, reviewer: Person, note: string): Promise<ActResult> {
  const msg = note.trim().slice(0, 1000);
  if (!msg) return fail(400, "เขียนบอกด้วยว่าให้แก้อะไร");
  const d = await getDraft(admin, id);
  if (!d) return fail(404, "ไม่พบร่างนี้");
  if (d.status !== "pending") return fail(409, "ส่งกลับได้เฉพาะร่างที่รอตรวจ");
  const now = new Date().toISOString();
  const { data, error } = await admin.from("ai_drafts").update({
    status: "returned", review_note: msg, reviewed_by: reviewer.id, reviewed_by_name: reviewer.name, reviewed_at: now, updated_at: now,
  }).eq("id", id).select(DRAFT_COLS).single();
  if (error) return fail(500, "ส่งกลับไม่สำเร็จ ลองใหม่อีกครั้ง");
  await writeAudit(admin, {
    action: "ai_draft.return", entityType: "ai_drafts", entityId: id, actorId: reviewer.id, actorName: reviewer.name,
    metadata: { parent_id: d.entity_id, note: msg, drafted_by: d.created_by_name },
  });
  if (d.created_by && d.created_by !== reviewer.id) {
    const { data: p } = await admin.from(ENTITY).select("code").eq("id", d.entity_id).maybeSingle();
    const code = (p as { code?: string } | null)?.code ?? "";
    const en = d.lang !== "th";   // พม่า/อังกฤษ → ข้อความกระดิ่งเป็นอังกฤษ (AI ของคนร่างแปลข้อความหัวหน้าให้เอง)
    try {
      await admin.rpc("erp_notify", {
        p_user_ids: [d.created_by], p_event_type: "ai_draft.returned",
        p_title: en ? `Draft sent back · ${code}` : `ร่างถูกส่งกลับให้แก้ · ${code}`,
        p_body: `${reviewer.name}: ${msg}`.slice(0, 500), p_link_url: "/account/ai-connect",
        p_entity_type: "ai_drafts", p_entity_id: id, p_priority: "normal",
      });
    } catch { /* best-effort */ }
  }
  return { ok: true, draft: data as unknown as DraftRow };
}

/** ทิ้งร่าง (ไม่ลบจริง — กู้คืนได้ DRAFT_RESTORE_DAYS วัน) · คนร่างทิ้งของตัวเองได้ */
export async function discardDraft(admin: Admin, id: string, actor: Person): Promise<ActResult> {
  const d = await getDraft(admin, id);
  if (!d) return fail(404, "ไม่พบร่างนี้");
  if (d.status !== "pending" && d.status !== "returned") return fail(409, "ร่างนี้ถูกใช้/ทิ้งไปแล้ว");
  const now = new Date().toISOString();
  const { data, error } = await admin.from("ai_drafts").update({
    status: "discarded", reviewed_by: actor.id, reviewed_by_name: actor.name, reviewed_at: now, updated_at: now,
  }).eq("id", id).select(DRAFT_COLS).single();
  if (error) return fail(500, "ทิ้งร่างไม่สำเร็จ ลองใหม่อีกครั้ง");
  await writeAudit(admin, {
    action: "ai_draft.discard", entityType: "ai_drafts", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { parent_id: d.entity_id, previous_status: d.status, drafted_by: d.created_by_name },
  });
  return { ok: true, draft: data as unknown as DraftRow };
}

/** กู้ร่างที่ทิ้งกลับมาเป็น "รอตรวจ" (ภายใน DRAFT_RESTORE_DAYS วัน) */
export async function restoreDraft(admin: Admin, id: string, actor: Person): Promise<ActResult> {
  const d = await getDraft(admin, id);
  if (!d) return fail(404, "ไม่พบร่างนี้");
  if (d.status !== "discarded") return fail(409, "กู้คืนได้เฉพาะร่างที่ทิ้งไปแล้ว");
  if (Date.now() - Date.parse(d.updated_at) > DRAFT_RESTORE_DAYS * 86_400_000) return fail(410, `ทิ้งไปเกิน ${DRAFT_RESTORE_DAYS} วันแล้ว กู้คืนไม่ได้`);
  const now = new Date().toISOString();
  const { data, error } = await admin.from("ai_drafts").update({ status: "pending", updated_at: now }).eq("id", id).select(DRAFT_COLS).single();
  if (error) return fail(500, "กู้คืนไม่สำเร็จ ลองใหม่อีกครั้ง");
  await writeAudit(admin, {
    action: "ai_draft.restore", entityType: "ai_drafts", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { parent_id: d.entity_id },
  });
  return { ok: true, draft: data as unknown as DraftRow };
}
