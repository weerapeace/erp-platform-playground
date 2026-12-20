/**
 * 📦 ของของฉัน — ตัวอ่าน/เขียนฝั่งเซิร์ฟเวอร์ที่เดียว (หน้าเว็บ /api/stuff/* กับเครื่องมือแชต stuff_* ใช้ตัวเดียวกัน)
 *   - ทุกคำสั่งกรองด้วย owner_id = ผู้ใช้ (ของส่วนตัว เห็น/แก้ได้แค่ของตัวเอง)
 *   - ทุกการเขียนคืน "ขั้นย้อนกลับ" (undo steps = ค่าก่อนแก้ของทุกแถวที่โดน) → เก็บใน audit metadata.undo
 *     ย้อน = undoStuffSteps (หน้าเว็บ: ปุ่มย้อนกลับในแจ้งเตือน · แชต: undo_last "ย้อนเมื่อกี้")
 *   - ลบ = ลบแบบเก็บไว้ก่อน (ถังขยะ) · ลบกล่อง/สถานะที่ยังมีของ = ต้องบอกว่าย้ายของไปไหน (move_to) ไม่งั้นตอบ in_use
 *   - ลบถาวร (purgeStuff) ได้เฉพาะของในถังขยะ · ย้อนไม่ได้ (หน้าเว็บถามยืนยันก่อน · แชตทำไม่ได้)
 * กติกาค่า = lib/stuff.ts · ตาราง migration 202702191800
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditChangeMeta } from "@/lib/audit";
import {
  DEFAULT_STATUSES, STUFF_FIELDS, STUFF_TABLE, cleanStuffBody, countBy, isUuid,
  type StuffData, type StuffItem, type StuffKind,
} from "@/lib/stuff";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;

/** ค่าก่อนแก้ของแถวที่โดน (before = null → แถวนี้เพิ่งสร้าง ย้อน = ย้ายเข้าถังขยะ) */
export type StuffUndoStep = { kind: StuffKind; id: string; before: Row | null };

export type StuffOp =
  | { op: "add"; kind: StuffKind; body: Row }
  | { op: "update"; kind: StuffKind; id: string; body: Row }
  /** move_to: กล่อง/สถานะปลายทางของของที่ค้างอยู่ (null = ไม่มีกล่อง/ไม่มีสถานะ · ไม่ส่ง = ถ้ามีของค้างจะตอบ in_use) */
  | { op: "delete"; kind: StuffKind; id: string; move_to?: string | null }
  | { op: "restore"; kind: StuffKind; id: string };

export type StuffOpOk = {
  ok: true; row: Row; action: "create" | "update" | "archive" | "restore";
  undo: StuffUndoStep[]; meta: Record<string, unknown>; moved: number;
};
export type StuffOpErr = { ok: false; error: string; code?: "not_found" | "in_use" | "bad"; in_use?: number };
export type StuffOpResult = StuffOpOk | StuffOpErr;

const fail = (error: string, code: StuffOpErr["code"] = "bad", extra: Partial<StuffOpErr> = {}): StuffOpErr => ({ ok: false, error, code, ...extra });
const nowIso = () => new Date().toISOString();

/** ช่องที่ย้อนค่าได้ (ช่องที่ผู้ใช้แก้ได้ + สถานะถังขยะ) */
const restorable = (kind: StuffKind) => [...Object.keys(STUFF_FIELDS[kind]), "is_active", "deleted_at"];

/** ครั้งแรกที่ผู้ใช้เปิดแอป (ยังไม่เคยมีสถานะเลย แม้ในถังขยะ) → สร้างสถานะเริ่มต้น 4 ตัว */
export async function ensureDefaultStatuses(admin: Admin, ownerId: string): Promise<void> {
  const { count } = await admin.from(STUFF_TABLE.statuses).select("id", { count: "exact", head: true }).eq("owner_id", ownerId);
  if ((count ?? 0) > 0) return;
  await admin.from(STUFF_TABLE.statuses).insert(DEFAULT_STATUSES.map((s, i) => ({ ...s, owner_id: ownerId, sort_order: i })));
}

/** ข้อมูลทั้งชุดของผู้ใช้ (รวมถังขยะ — หน้าเว็บแยกเอง) · activeOnly = เฉพาะที่ยังใช้งาน (แชต) */
export async function loadStuff(admin: Admin, ownerId: string, opts: { activeOnly?: boolean } = {}): Promise<{ data: StuffData | null; error: string | null }> {
  await ensureDefaultStatuses(admin, ownerId);
  const q = (k: StuffKind, order: string) => {
    let s = admin.from(STUFF_TABLE[k]).select("*").eq("owner_id", ownerId).limit(5000);
    if (opts.activeOnly) s = s.eq("is_active", true);
    return s.order(order, { ascending: true });
  };
  const [items, boxes, statuses] = await Promise.all([q("items", "created_at"), q("boxes", "sort_order"), q("statuses", "sort_order")]);
  const bad = [items, boxes, statuses].find((r) => r.error);
  if (bad?.error) return { data: null, error: bad.error.message };
  return {
    data: { items: (items.data ?? []) as StuffData["items"], boxes: (boxes.data ?? []) as StuffData["boxes"], statuses: (statuses.data ?? []) as StuffData["statuses"] },
    error: null,
  };
}

async function getRow(admin: Admin, ownerId: string, kind: StuffKind, id: string): Promise<Row | null> {
  if (!isUuid(id)) return null;
  const { data } = await admin.from(STUFF_TABLE[kind]).select("*").eq("owner_id", ownerId).eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

/** กล่อง/สถานะที่อ้างถึงต้องเป็นของผู้ใช้ และยังไม่อยู่ในถังขยะ */
async function checkRefs(admin: Admin, ownerId: string, patch: Row): Promise<string | null> {
  for (const [field, kind, label] of [["box_id", "boxes", "ที่เก็บ"], ["status_id", "statuses", "สถานะ"]] as const) {
    const v = patch[field];
    if (v == null) continue;
    const r = await getRow(admin, ownerId, kind, String(v));
    if (!r) return `ไม่พบ${label}นี้`;
    if (r.is_active === false) return `${label}นี้อยู่ในถังขยะ — กู้คืนก่อน`;
  }
  return null;
}

const nameOf = (r: Row | null | undefined) => String(r?.name ?? "");

/** ทำคำสั่งเดียว (เพิ่ม / แก้ / ลบเข้าถังขยะ / กู้คืน) */
export async function runStuffOp(admin: Admin, ownerId: string, op: StuffOp): Promise<StuffOpResult> {
  const table = STUFF_TABLE[op.kind];
  const now = nowIso();

  if (op.op === "add") {
    const v = cleanStuffBody(op.kind, op.body, false);
    if (!v.ok) return fail(v.error);
    const refErr = await checkRefs(admin, ownerId, v.patch);
    if (refErr) return fail(refErr);
    const insert: Row = { ...v.patch, owner_id: ownerId, is_active: true };
    if (op.kind !== "items" && insert.sort_order == null) {
      const { data: last } = await admin.from(table).select("sort_order").eq("owner_id", ownerId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
      insert.sort_order = Number((last as Row | null)?.sort_order ?? -1) + 1;
    }
    const { data, error } = await admin.from(table).insert(insert).select("*").single();
    if (error) return fail(error.message);
    const row = data as Row;
    return { ok: true, row, action: "create", undo: [{ kind: op.kind, id: String(row.id), before: null }], meta: { name: nameOf(row) }, moved: 0 };
  }

  const before = await getRow(admin, ownerId, op.kind, op.id);
  if (!before) return fail("ไม่พบรายการนี้", "not_found");

  if (op.op === "update") {
    const v = cleanStuffBody(op.kind, op.body, true);
    if (!v.ok) return fail(v.error);
    delete v.patch.is_active;   // ลบ/กู้คืนใช้คำสั่งของมันเอง
    if (!Object.keys(v.patch).length) return fail("ไม่มีช่องที่แก้");
    const refErr = await checkRefs(admin, ownerId, v.patch);
    if (refErr) return fail(refErr);
    const { data, error } = await admin.from(table).update({ ...v.patch, updated_at: now }).eq("owner_id", ownerId).eq("id", op.id).select("*").single();
    if (error) return fail(error.message);
    return { ok: true, row: data as Row, action: "update", undo: [{ kind: op.kind, id: op.id, before }], meta: { name: nameOf(data as Row), ...auditChangeMeta(before, v.patch) }, moved: 0 };
  }

  if (op.op === "restore") {
    if (before.is_active) return fail("รายการนี้ไม่ได้อยู่ในถังขยะ");
    const { data, error } = await admin.from(table).update({ is_active: true, deleted_at: null, updated_at: now }).eq("owner_id", ownerId).eq("id", op.id).select("*").single();
    if (error) return fail(error.message);
    return { ok: true, row: data as Row, action: "restore", undo: [{ kind: op.kind, id: op.id, before }], meta: { name: nameOf(before) }, moved: 0 };
  }

  // ── delete (ลบแบบเก็บไว้ก่อน) ──
  if (!before.is_active) return fail("รายการนี้อยู่ในถังขยะแล้ว");
  const undo: StuffUndoStep[] = [];
  let moved = 0;
  let movedTo: string | null = null;
  if (op.kind === "boxes" || op.kind === "statuses") {
    const field = op.kind === "boxes" ? "box_id" : "status_id";
    const { data: holders } = await admin.from(STUFF_TABLE.items).select("*").eq("owner_id", ownerId).eq(field, op.id).eq("is_active", true);
    const list = (holders ?? []) as Row[];
    if (list.length) {
      if (op.move_to === undefined) {
        return fail(op.kind === "boxes" ? `ยังมีของ ${list.length} ชิ้นในที่เก็บนี้ — บอกก่อนว่าจะย้ายไปไว้ที่ไหน` : `ยังมีของ ${list.length} ชิ้นใช้สถานะนี้ — บอกก่อนว่าจะเปลี่ยนเป็นสถานะไหน`, "in_use", { in_use: list.length });
      }
      if (op.move_to !== null) {
        if (op.move_to === op.id) return fail("ย้ายไปที่เดิมไม่ได้");
        const refErr = await checkRefs(admin, ownerId, { [field]: op.move_to });
        if (refErr) return fail(refErr);
      }
      const ids = list.map((r) => String(r.id));
      const { error } = await admin.from(STUFF_TABLE.items).update({ [field]: op.move_to, updated_at: now }).eq("owner_id", ownerId).in("id", ids);
      if (error) return fail(error.message);
      for (const r of list) undo.push({ kind: "items", id: String(r.id), before: r });
      moved = list.length; movedTo = op.move_to;
    }
  }
  const { data, error } = await admin.from(table).update({ is_active: false, deleted_at: now, updated_at: now }).eq("owner_id", ownerId).eq("id", op.id).select("*").single();
  if (error) return fail(error.message);
  undo.push({ kind: op.kind, id: op.id, before });
  return { ok: true, row: data as Row, action: "archive", undo, meta: { name: nameOf(before), ...(moved ? { moved, moved_to: movedTo } : {}) }, moved };
}

/** ย้อนทุกขั้น (ย้อนจากขั้นสุดท้ายกลับไป) — กรองด้วย owner_id เสมอ */
export async function undoStuffSteps(admin: Admin, ownerId: string, steps: StuffUndoStep[]): Promise<{ ok: boolean; error?: string }> {
  const now = nowIso();
  for (const s of [...steps].reverse()) {
    if (!STUFF_TABLE[s.kind] || !isUuid(s.id)) continue;
    const patch: Row = { updated_at: now };
    if (s.before === null) { patch.is_active = false; patch.deleted_at = now; }
    else for (const k of restorable(s.kind)) if (k in s.before) patch[k] = s.before[k];
    const { error } = await admin.from(STUFF_TABLE[s.kind]).update(patch).eq("owner_id", ownerId).eq("id", s.id);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** อ่านขั้นย้อนกลับจาก audit metadata (กันข้อมูลแปลก) */
export function parseUndoSteps(raw: unknown): StuffUndoStep[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const o = (x && typeof x === "object" ? x : null) as Row | null;
    if (!o || typeof o.kind !== "string" || !(o.kind in STUFF_TABLE) || !isUuid(o.id)) return [];
    const before = o.before && typeof o.before === "object" ? (o.before as Row) : null;
    return [{ kind: o.kind as StuffKind, id: String(o.id), before }];
  });
}

/** ลบถาวร — เฉพาะของในถังขยะ (ย้อนไม่ได้ · ของที่อ้างกล่อง/สถานะนี้ จะกลายเป็น "ไม่มีกล่อง/ไม่มีสถานะ") */
export async function purgeStuff(admin: Admin, ownerId: string, kind: StuffKind, id: string): Promise<{ ok: true; before: Row } | StuffOpErr> {
  const before = await getRow(admin, ownerId, kind, id);
  if (!before) return fail("ไม่พบรายการนี้", "not_found");
  if (before.is_active) return fail("ลบถาวรได้เฉพาะรายการในถังขยะ — ย้ายเข้าถังขยะก่อน");
  const { error } = await admin.from(STUFF_TABLE[kind]).delete().eq("owner_id", ownerId).eq("id", id);
  if (error) return fail(error.message);
  return { ok: true, before };
}

/** สรุปของในแต่ละกล่อง (แชต / หน้าเว็บใช้ร่วม) */
export function boxSummary(data: StuffData): { id: string; name: string; name_en: string | null; items: number }[] {
  const active = data.items.filter((i) => i.is_active);
  const n = countBy(active as StuffItem[], "box_id");
  return data.boxes.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name, name_en: b.name_en, items: n.get(b.id) ?? 0 }));
}

/** การเขียนจากหน้าเว็บที่ปุ่ม "ย้อนกลับ" ย้อนได้ (ภายใน 3 ชม. · เฉพาะของคนที่ทำเอง · ย้อนซ้ำไม่ได้) */
const UNDO_WINDOW_MS = 3 * 3600_000;
export const STUFF_WEB_UNDO_ACTION = "stuff.undo";

export async function undoStuffAudit(admin: Admin, actorId: string, auditId: string): Promise<{ ok: true; entityType: string; entityId: string | null; name: string } | StuffOpErr> {
  if (!isUuid(auditId)) return fail("ไม่พบรายการที่จะย้อน", "not_found");
  const { data } = await admin.from("audit_logs").select("id, action, entity_type, entity_id, metadata, created_at, actor_user_id").eq("id", auditId).maybeSingle();
  const row = data as { id: string; entity_type: string; entity_id: string | null; metadata: Row | null; created_at: string; actor_user_id: string | null } | null;
  if (!row || row.actor_user_id !== actorId || !Object.values(STUFF_TABLE).includes(row.entity_type)) return fail("ไม่พบรายการที่จะย้อน", "not_found");
  if (Date.now() - new Date(row.created_at).getTime() > UNDO_WINDOW_MS) return fail("เกิน 3 ชั่วโมงแล้ว ย้อนจากปุ่มนี้ไม่ได้ — แก้กลับเองได้ในหน้าแอป");
  const { count } = await admin.from("audit_logs").select("id", { count: "exact", head: true })
    .in("action", [STUFF_WEB_UNDO_ACTION, "ai_connect.undo"]).eq("metadata->>undo_of", auditId);
  if ((count ?? 0) > 0) return fail("ย้อนรายการนี้ไปแล้ว");
  const steps = parseUndoSteps(row.metadata?.undo);
  if (!steps.length) return fail("รายการนี้ย้อนไม่ได้");
  const r = await undoStuffSteps(admin, actorId, steps);
  if (!r.ok) return fail(r.error ?? "ย้อนไม่สำเร็จ");
  return { ok: true, entityType: row.entity_type, entityId: row.entity_id, name: String(row.metadata?.name ?? "") };
}

/**
 * ย้ายบางส่วน (เจ้าของเลือก 2026-12-20 ข้อ 3): "ย้ายสาย USB-C 2 เส้นไปกล่อง E-02"
 *   qty < จำนวนที่มี → แยกเป็นรายการใหม่ในกล่องปลายทาง (ชื่อ/สถานะ/รูป/หมายเหตุเดิม) + ลดจำนวนรายการเดิม
 *   qty ≥ จำนวนที่มี → ย้ายทั้งรายการ (เหมือนแก้กล่องปกติ)
 *   ย้อน = รายการใหม่เข้าถังขยะ + จำนวนเดิมกลับมา (ขั้นย้อนกลับครบในผลลัพธ์)
 */
export async function runStuffSplitMove(admin: Admin, ownerId: string, id: string, qty: number, boxId: string | null): Promise<(StuffOpOk & { created: Row | null }) | StuffOpErr> {
  const before = await getRow(admin, ownerId, "items", id);
  if (!before || before.is_active === false) return fail("ไม่พบของชิ้นนี้", "not_found");
  if (!Number.isInteger(qty) || qty < 1) return fail("จำนวนที่ย้ายต้องเป็นจำนวนเต็มตั้งแต่ 1");
  if ((before.box_id ?? null) === boxId) return fail("ของอยู่ที่นี่อยู่แล้ว");
  const have = Number(before.qty ?? 1);
  if (qty >= have) {
    const r = await runStuffOp(admin, ownerId, { op: "update", kind: "items", id, body: { box_id: boxId } });
    return r.ok ? { ...r, created: null } : r;
  }
  const refErr = await checkRefs(admin, ownerId, { box_id: boxId });
  if (refErr) return fail(refErr);
  const now = nowIso();
  const copy: Row = { owner_id: ownerId, is_active: true, qty, box_id: boxId };
  for (const k of ["name", "name_en", "status_id", "note", "photo_keys", "ai_guess"]) copy[k] = before[k];
  const { data: created, error: e1 } = await admin.from(STUFF_TABLE.items).insert(copy).select("*").single();
  if (e1) return fail(e1.message);
  const { data, error: e2 } = await admin.from(STUFF_TABLE.items).update({ qty: have - qty, updated_at: now }).eq("owner_id", ownerId).eq("id", id).select("*").single();
  if (e2) {
    await admin.from(STUFF_TABLE.items).update({ is_active: false, deleted_at: now }).eq("owner_id", ownerId).eq("id", String((created as Row).id));
    return fail(e2.message);
  }
  const newId = String((created as Row).id);
  return {
    ok: true, row: data as Row, created: created as Row, action: "update", moved: qty,
    undo: [{ kind: "items", id: newId, before: null }, { kind: "items", id, before }],
    meta: { name: nameOf(before), split: { qty, from_qty: have, to_box: boxId, new_id: newId }, ...auditChangeMeta(before, { qty: have - qty }) },
  };
}
