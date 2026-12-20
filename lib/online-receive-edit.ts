/**
 * แก้ใบรับของเข้า (ออนไลน์) หลังบันทึก — ตัวกลางที่เดียว (เจ้าของเลือก 2026-12-20 · ข้อเสนอ 1-7)
 *   ใช้โดย: หน้าเล็กในไลน์ (/a?orl=) · หน้าเว็บแท็บ "รับแล้ว" (หัวหน้า) · คำพิมพ์ในกลุ่ม "แก้ WK44 25" / "ย้าย WK44 WK45"
 *   ไม่มีกติกาสต็อกใหม่ — เรียกขั้นเดิมของ lib/online-receive-server + lib/qc-warehouse-actions:
 *     เพิ่ม (ใส่ขาด) = รับเพิ่มด้วยขั้นเดิม (runQcReceive) แล้วรวมเข้าใบเดิม → ย้อนทั้งใบทีหลังได้ครบ
 *     ลด (ใส่เกิน)  = โอนออนไลน์ → FG เท่าที่ลด · ของกลับขึ้นชั้น QC (qcUnship บางส่วน) · ดึงกลับไปรอ QC (qcReturnQueue)
 *                    กันติดลบ: ลดได้ไม่เกินที่คลังออนไลน์เหลือ (ขายไปแล้ว = บอกว่าลดได้สูงสุดกี่ชิ้น)
 *     ย้ายรหัส       = เช็กก่อนว่าทำได้ครบ (รหัสใหม่มีของรอ QC พอ · ออนไลน์ยังมีครบ) → ย้อนใบเดิม → รับเข้ารหัสใหม่ (ใบใหม่ moved_from)
 *   ใบทดลอง = แก้ตัวเลขในใบอย่างเดียว ไม่แตะสต็อก
 *   ทุกครั้ง: ต่อท้าย meta.edits + audit "online_receive.qc_edit" (changes เดิม→ใหม่)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, writeAuditId } from "@/lib/audit";
import { transferStock } from "@/lib/stock-adjust-server";
import { qcUnship, qcReturnQueue } from "@/lib/qc-warehouse-actions";
import {
  QC_RECEIPT_ACTION, QC_RECEIPT_UNDO, TRIAL_RECEIPT, loadReceipt, saveReceiptMeta, onlineQtyOf, runQcReceive, undoQcReceive, qcPendingSlips, saveTrial, moBrief,
  type QcReceiptMeta, type TrialMeta, type ReceiveActor, type ReceiptEdit,
} from "@/lib/online-receive-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export const QC_RECEIPT_EDIT = "online_receive.qc_edit";
export type EditTarget = { mo_id: string; mo_no: string; code: string; name: string; sample?: boolean };
export type ReceiptInfo = { id: string; trial: boolean; at: string; actor_id: string | null; undone: boolean; meta: QcReceiptMeta | TrialMeta };
export type EditResult = { receipt_id: string; meta: QcReceiptMeta | TrialMeta; from: number; to: number; code: string; from_code?: string; problems: string[] };

const json = async (res: Response) => (await res.json().catch(() => ({}))) as { error?: string | null; item_id?: string };
const qtyOf = (m: QcReceiptMeta) => (m.online_moved || m.good);

/** อ่านใบรับ (จริงหรือทดลอง) + ย้อนไปแล้วหรือยัง */
export async function loadReceiptInfo(admin: Admin, id: string): Promise<ReceiptInfo> {
  const { data: a, error } = await admin.from("audit_logs").select("id, action, created_at, actor_user_id, metadata").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!a || (a.action !== QC_RECEIPT_ACTION && a.action !== TRIAL_RECEIPT)) throw new Error("ไม่พบใบรับนี้");
  const trial = a.action === TRIAL_RECEIPT;
  const meta = a.metadata as QcReceiptMeta | TrialMeta;
  let undone = trial ? !!(meta as TrialMeta).cleared_at : false;
  if (!trial) {
    const { data: u } = await admin.from("audit_logs").select("id").eq("action", QC_RECEIPT_UNDO).eq("metadata->>receipt_id", id).limit(1);
    undone = (u ?? []).length > 0;
  }
  return { id, trial, at: String(a.created_at), actor_id: (a.actor_user_id as string | null) ?? null, undone, meta };
}

/** ลดได้สูงสุดกี่ชิ้น (กันติดลบ) · เหตุผลถ้าลดไม่ได้เลย */
export async function reduceLimit(admin: Admin, r: ReceiptInfo): Promise<{ max: number; why: string | null }> {
  const m = r.meta;
  if (r.undone) return { max: 0, why: "ใบนี้ย้อนไปแล้ว" };
  if (m.check) return { max: 0, why: "ใบนี้ตรวจ QC แล้ว — ย้อนผลตรวจก่อน" };
  if (r.trial) return { max: Math.max(0, m.good - 1), why: null };
  if (!m.online_moved) return { max: 0, why: "ใบนี้รับเข้า QC อย่างเดียว — ลดบางส่วนไม่ได้ ให้ย้อนทั้งใบแล้วรับใหม่" };
  const avail = await onlineQtyOf(admin, m.sku_id);
  const max = Math.max(0, Math.min(m.online_moved - 1, avail));
  return { max, why: max ? null : avail <= 0 ? "คลังออนไลน์ไม่เหลือแล้ว (ขายออกไปหมด) — ลดไม่ได้" : "ลดเท่าทั้งใบ = กด \"ย้อนทั้งใบ\"" };
}

async function logEdit(admin: Admin, actor: ReceiveActor, receiptId: string, meta: QcReceiptMeta, e: ReceiptEdit, trial = false) {
  const label = e.kind === "add" ? "เพิ่มจำนวน" : e.kind === "reduce" ? "ลดจำนวน" : `ย้ายไป ${e.to_code ?? ""}`;
  await writeAudit(admin, { action: QC_RECEIPT_EDIT, entityType: trial ? "online_receive_trial" : "manufacturing_orders", entityId: trial ? null : meta.mo_id, actorId: actor.id, actorName: actor.name,
    metadata: { receipt_id: receiptId, kind: e.kind, qty: e.qty, mo_no: meta.mo_no, sku: meta.sku, ...(e.to_receipt ? { to_receipt: e.to_receipt } : {}), problems: e.problems ?? [],
      changes: [{ field: `${meta.sku} (${label})`, old: e.from, new: e.to }] } });
}

/** เพิ่มจำนวน (ใส่ขาด) — รับเพิ่มเข้าใบเดิม */
export async function editAdd(admin: Admin, actor: ReceiveActor, id: string, n0: number): Promise<EditResult> {
  const n = Math.floor(Number(n0) || 0);
  if (n < 1) throw new Error("ใส่จำนวนที่จะเพิ่มอย่างน้อย 1 ชิ้น");
  const r = await loadReceiptInfo(admin, id);
  if (r.undone) throw new Error("ใบนี้ย้อนไปแล้ว");
  const m = r.meta;
  if (m.check) throw new Error("ใบนี้ตรวจ QC แล้ว — ย้อนผลตรวจก่อน หรือพิมพ์รับใหม่เป็นอีกใบ");
  const from = qtyOf(m);
  const now = new Date().toISOString();
  if (r.trial) {
    const t = m as TrialMeta;
    t.good += n; if (t.online_moved) t.online_moved += n;
    const e: ReceiptEdit = { kind: "add", qty: n, from, to: qtyOf(t), at: now, by: actor.name };
    t.edits = [...(t.edits ?? []), e];
    await saveTrial(admin, id, t);
    await logEdit(admin, actor, id, t, e, true);
    return { receipt_id: id, meta: t, from, to: e.to, code: t.sku, problems: [] };
  }
  const add = await runQcReceive(admin, actor, { mo_id: m.mo_id, good: n, bad: [], to_online: m.to_online, presale: m.presale, source: m.source });
  m.slips = [...m.slips, ...add.slips];
  m.good_items = [...m.good_items, ...add.good_items];
  m.defect_items = [...m.defect_items, ...add.defect_items];
  m.ship_audits = [...m.ship_audits, ...add.ship_audits];
  m.good += add.good;
  m.online_moved += add.online_moved;
  if (!m.transfer_batch && add.transfer_batch) m.transfer_batch = add.transfer_batch;
  const e: ReceiptEdit = { kind: "add", qty: add.good, from, to: qtyOf(m), at: now, by: actor.name, ...(add.problems.length ? { problems: add.problems } : {}) };
  m.edits = [...(m.edits ?? []), e];
  await saveReceiptMeta(admin, id, m);
  await logEdit(admin, actor, id, m, e);
  return { receipt_id: id, meta: m, from, to: e.to, code: m.sku, problems: add.problems };
}

/** ลดจำนวน (ใส่เกิน) — ย้อนเฉพาะส่วนที่ลด · ห้ามเกินที่คลังออนไลน์เหลือ */
export async function editReduce(admin: Admin, actor: ReceiveActor, id: string, n0: number): Promise<EditResult> {
  const n = Math.floor(Number(n0) || 0);
  if (n < 1) throw new Error("ใส่จำนวนที่จะลดอย่างน้อย 1 ชิ้น");
  const r = await loadReceiptInfo(admin, id);
  const lim = await reduceLimit(admin, r);
  if (!lim.max) throw new Error(lim.why ?? "ลดไม่ได้");
  if (n > lim.max) throw new Error(`ลดได้สูงสุด ${lim.max} ชิ้น${r.trial ? "" : " (ที่เหลือขายออกไปแล้ว หรือเท่าทั้งใบ — ทั้งใบให้กด \"ย้อนทั้งใบ\")"}`);
  const m = r.meta;
  const from = qtyOf(m);
  const now = new Date().toISOString();
  if (r.trial) {
    m.good -= n; if (m.online_moved) m.online_moved -= n;
    const e: ReceiptEdit = { kind: "reduce", qty: n, from, to: qtyOf(m), at: now, by: actor.name };
    m.edits = [...(m.edits ?? []), e];
    await saveTrial(admin, id, m as TrialMeta);
    await logEdit(admin, actor, id, m, e, true);
    return { receipt_id: id, meta: m, from, to: e.to, code: m.sku, problems: [] };
  }
  // 1) ออนไลน์ → FG เท่าที่ลด
  const tr = await transferStock(admin, { lines: [{ sku_id: m.sku_id, qty: n, note: m.mo_no }], from: "WH-ONLINE", to: "WH-FG", actor, undoOf: m.transfer_batch });
  if (!tr.moved) throw new Error(`ลดไม่ได้: ${tr.skipped[0]?.error ?? "คลังออนไลน์มีไม่พอ"}`);
  // 2) ของกลับขึ้นชั้น QC (บางส่วน ไล่จากรอบท้าย) → 3) ดึงกลับไปรอ QC
  const problems: string[] = [];
  const left = await shipLeft(admin, m.ship_audits);
  let need = n;
  for (const sid of [...m.ship_audits].reverse()) {
    if (need <= 0) break;
    const k = Math.min(need, left.get(sid) ?? 0);
    if (k <= 0) continue;
    const qa = { actorId: actor.id, actorName: actor.name };
    const j = await json(await qcUnship(admin, qa, { ship_audit_id: sid, qty: k, via: "online_receive_edit" }));
    if (j.error || !j.item_id) { problems.push(`กลับขึ้นชั้น QC: ${j.error ?? "?"}`); continue; }
    const q = await json(await qcReturnQueue(admin, qa, { item_id: String(j.item_id), via: "online_receive_edit" }));
    if (q.error) problems.push(`กลับไปรอ QC: ${q.error}`);
    need -= k;
  }
  if (need > 0 && m.ship_audits.length) problems.push(`ของบนชั้น QC ไม่ครบ ${need} ชิ้น — ให้ QC เช็กชั้น`);
  m.good -= n; m.online_moved -= n;
  const e: ReceiptEdit = { kind: "reduce", qty: n, from, to: qtyOf(m), at: now, by: actor.name, ...(problems.length ? { problems } : {}) };
  m.edits = [...(m.edits ?? []), e];
  await saveReceiptMeta(admin, id, m);
  await logEdit(admin, actor, id, m, e);
  return { receipt_id: id, meta: m, from, to: e.to, code: m.sku, problems };
}

/** แต่ละรอบส่งออกจากชั้น QC ยังย้อนได้อีกกี่ชิ้น */
async function shipLeft(admin: Admin, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const [{ data: ships }, { data: backs }] = await Promise.all([
    admin.from("audit_logs").select("id, metadata").in("id", ids),
    admin.from("audit_logs").select("metadata").eq("action", "qc.unship").in("metadata->>ship_audit_id", ids),
  ]);
  for (const s of (ships ?? []) as { id: string; metadata: { qty?: number } | null }[]) out.set(s.id, Number(s.metadata?.qty) || 0);
  for (const b of (backs ?? []) as { metadata: { ship_audit_id?: string; qty?: number } | null }[]) {
    const k = String(b.metadata?.ship_audit_id ?? "");
    if (out.has(k)) out.set(k, (out.get(k) ?? 0) - (Number(b.metadata?.qty) || 0));
  }
  return out;
}

/** ตั้งจำนวนรวมใหม่ (ใช้กับคำพิมพ์ "แก้ WK44 25") → เพิ่มหรือลดให้เอง */
export async function editSetTotal(admin: Admin, actor: ReceiveActor, id: string, total0: number): Promise<EditResult> {
  const total = Math.floor(Number(total0) || 0);
  const r = await loadReceiptInfo(admin, id);
  const cur = qtyOf(r.meta);
  if (total < 1) throw new Error("จำนวนต้องอย่างน้อย 1 — ถ้าจะยกเลิกทั้งใบ พิมพ์ \"ยกเลิก\"");
  if (total === cur) throw new Error(`ใบนี้เป็น ${cur} ชิ้นอยู่แล้ว`);
  return total > cur ? editAdd(admin, actor, id, total - cur) : editReduce(admin, actor, id, cur - total);
}

/** เช็กว่าย้ายรหัสได้ไหม (ก่อนลงมือ — กันค้างครึ่งทาง) */
export async function movePreview(admin: Admin, r: ReceiptInfo, to: EditTarget, qty0?: number): Promise<{ ok: boolean; qty: number; why: string | null }> {
  const m = r.meta;
  const qty = Math.floor(Number(qty0 ?? m.good) || 0);
  const bad = m.bad.reduce((s, b) => s + b.qty, 0);
  if (r.undone) return { ok: false, qty, why: "ใบนี้ย้อนไปแล้ว" };
  if (m.check) return { ok: false, qty, why: "ใบนี้ตรวจ QC แล้ว — ย้อนผลตรวจก่อน" };
  if (to.mo_id === m.mo_id) return { ok: false, qty, why: "เป็นใบสั่งงานเดิม — เลือกตัวอื่น" };
  if (qty + bad < 1) return { ok: false, qty, why: "ใส่จำนวนอย่างน้อย 1 ชิ้น" };
  if (r.trial) return { ok: true, qty, why: null };
  const [slips, avail] = await Promise.all([qcPendingSlips(admin, to.mo_no), m.online_moved ? onlineQtyOf(admin, m.sku_id) : Promise.resolve(0)]);
  const waiting = slips.reduce((s, x) => s + x.remaining, 0);
  if (waiting < qty + bad) return { ok: false, qty, why: `${to.code} มีของรอ QC แค่ ${waiting} ชิ้น (ต้องใช้ ${qty + bad})` };
  if (m.online_moved && avail < m.online_moved) return { ok: false, qty, why: `${m.sku} ขายออกไปแล้ว ${m.online_moved - avail} ชิ้น — ย้ายทั้งใบไม่ได้ ให้ "ลดจำนวน" ส่วนที่เหลือ แล้วรับรหัสที่ถูกเป็นใบใหม่` };
  return { ok: true, qty, why: null };
}

/** ย้ายรหัส (ใส่รหัสผิด) — ย้อนใบเดิม + รับเข้ารหัสใหม่ · คืนเลขใบใหม่ */
export async function editMove(admin: Admin, actor: ReceiveActor, id: string, to0: EditTarget | string, qty0?: number): Promise<EditResult> {
  const r = await loadReceiptInfo(admin, id);
  const to: EditTarget = typeof to0 === "string" ? await moBrief(admin, to0) : to0;
  const pre = await movePreview(admin, r, to, qty0);
  if (!pre.ok) throw new Error(pre.why ?? "ย้ายไม่ได้");
  const m = r.meta;
  const from = qtyOf(m);
  const now = new Date().toISOString();
  if (r.trial) {
    const t = m as TrialMeta;
    const old = t.sku;
    const { data: sku } = await admin.from("skus_v2").select("id").eq("code", to.code).maybeSingle();
    Object.assign(t, { mo_id: to.mo_id, mo_no: to.mo_no, sku: to.code, name: to.name, sku_id: (sku?.id as string) ?? "", good: pre.qty, ...(t.online_moved ? { online_moved: pre.qty } : {}) });
    if (to.sample) t.sample = true;
    const e: ReceiptEdit = { kind: "move", qty: pre.qty, from, to: qtyOf(t), at: now, by: actor.name, to_code: to.code };
    t.edits = [...(t.edits ?? []), e];
    await saveTrial(admin, id, t);
    await logEdit(admin, actor, id, { ...t, sku: old }, e, true);
    return { receipt_id: id, meta: t, from, to: e.to, code: to.code, from_code: old, problems: [] };
  }
  const u = await undoQcReceive(admin, actor, id);
  const problems = [...u.problems];
  let created: { id: string; meta: QcReceiptMeta };
  try {
    const meta = await runQcReceive(admin, actor, { mo_id: to.mo_id, good: pre.qty, bad: m.bad, to_online: m.to_online, presale: m.presale, source: m.source, attachments: m.attachments, extra: { moved_from: id } });
    const nid = await writeAuditId(admin, {
      action: QC_RECEIPT_ACTION, entityType: "manufacturing_orders", entityId: meta.mo_id, actorId: actor.id, actorName: actor.name,
      metadata: { ...meta, changes: [{ field: meta.mo_no, old: `${m.sku} (ใส่รหัสผิด)`, new: `ย้ายมา ${meta.sku} · ดี ${meta.good}` }] },
    });
    if (!nid) throw new Error("จดใบรับใหม่ไม่สำเร็จ");
    created = { id: nid, meta };
    problems.push(...meta.problems);
  } catch (e) {
    throw new Error(`ย้อน ${m.sku} แล้ว แต่รับเข้า ${to.code} ไม่สำเร็จ: ${(e as Error).message} — รับ ${to.code} ใหม่ได้เลย`);
  }
  const e: ReceiptEdit = { kind: "move", qty: pre.qty, from, to: qtyOf(created.meta), at: now, by: actor.name, to_code: to.code, to_receipt: created.id, ...(problems.length ? { problems } : {}) };
  m.edits = [...(m.edits ?? []), e];
  m.moved_to = created.id;
  await saveReceiptMeta(admin, id, m).catch(() => undefined);
  await logEdit(admin, actor, id, m, e);
  return { receipt_id: created.id, meta: created.meta, from, to: e.to, code: to.code, from_code: m.sku, problems };
}
