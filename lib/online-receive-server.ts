/**
 * รับ + ผ่าน QC → เข้าคลังออนไลน์ — ขั้นกลางที่ใช้ร่วม (เจ้าของสั่ง 2026-12-19)
 *   ใช้โดย: หน้ารับสินค้าเข้า (ออนไลน์) POST /api/online-stock/receive · บอทไลน์รับของ (ขั้นยืนยันครั้งที่ 1 + 2)
 *   ไม่มีกติกาสต็อกใหม่ — เรียกของเดิมทั้งหมดตามลำดับ:
 *     1) รับเข้าโกดัง QC ต่อใบจ่ายงาน (qcReceive: ดี → WH-FG · เสีย → WH-SCRAP + แจ้งเตือนของเสีย)
 *     2) ของดีออกจากชั้นโกดัง QC (qcShip ปลายทาง = คลังออนไลน์ · ไม่แตะสต็อก) — ไม่ค้างโชว์ในหน้าโกดัง QC
 *     3) โอน WH-FG → WH-ONLINE (transferStock · note = เลขใบสั่งงาน)
 *   ใบรับ = audit "online_receive.qc" (จดทุกอย่างที่ต้องใช้ย้อน) · ย้อน = undoQcReceive (ย้อนกลับทีละขั้นจากท้าย)
 *
 * เปิดขายก่อน ตรวจ QC ทีหลัง (เจ้าของเลือก 2026-12-19 · ขายเต็มจำนวน · ข้อเสนอ 1,2,3,4,6):
 *   presale = รับเข้า QC เป็นของดีทั้งหมด → เข้าออนไลน์ → ออกจากชั้น QC (ขั้นเดียวกับด้านบน) แต่ใบรับติดป้าย "ยังไม่ตรวจ"
 *   ตรวจทีหลัง = presaleCheck: ดีไม่ต้องย้าย · เสีย → โอน WH-ONLINE → WH-SCRAP + แจ้งเตือนของเสียแบบ QC
 *     ขายไปแล้วจนออนไลน์ไม่พอ = ย้ายเท่าที่มี + กระดิ่ง "ขายเกิน" (online_receive.oversold)
 *   ค้างไม่ตรวจเกิน 3 วัน = กระดิ่ง QC (online_receive.qc_overdue · เรียกจาก cron stock-daily)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, writeAuditId } from "@/lib/audit";
import { transferStock } from "@/lib/stock-adjust-server";
import { qcReceive, qcShip, qcUnship, qcReturnQueue, logDefect, logParentIssue } from "@/lib/qc-warehouse-actions";
import { ruleRecipients } from "@/lib/notify-recipients";
import { allocateQcSlips, type QcBad } from "@/lib/online-receive";

type Admin = ReturnType<typeof supabaseAdmin>;
export type ReceiveActor = { id: string | null; name: string | null };

export const QC_RECEIPT_ACTION = "online_receive.qc";
export const QC_RECEIPT_UNDO = "online_receive.qc_undo";
export const PRESALE_CHECK = "online_receive.presale_check";
export const PRESALE_CHECK_UNDO = "online_receive.presale_check_undo";
export const PRESALE_OVERDUE_DAYS = 3;

/** ผลตรวจ QC ของใบที่เปิดขายก่อน (จดลงใบรับ) */
export type PresaleCheck = { good: number; bad: QcBad[]; scrap_batch: string | null; scrap_moved: number; shortfall: number; at: string; by: string | null; audit_id: string | null };

export type QcReceiptMeta = {
  mo_id: string; mo_no: string; sku_id: string; sku: string; name: string;
  good: number; bad: QcBad[]; to_online: boolean; source: "web" | "line";
  slips: { wo_id: string; good: number; bad: QcBad[] }[];
  good_items: string[]; defect_items: string[]; ship_audits: string[];
  transfer_batch: string | null; online_moved: number; problems: string[];
  attachments?: string[];
  /** เปิดขายก่อน ตรวจ QC ทีหลัง */
  presale?: boolean;
  check?: PresaleCheck | null;
  overdue_notified_at?: string | null;
  /** แก้หลังบันทึก (เพิ่ม/ลด/ย้ายรหัส · lib/online-receive-edit) */
  edits?: ReceiptEdit[];
  moved_to?: string | null;
  moved_from?: string | null;
};
export type ReceiptEdit = { kind: "add" | "reduce" | "move"; qty: number; from: number; to: number; at: string; by: string | null; to_code?: string; to_receipt?: string | null; problems?: string[] };

const json = async (res: Response) => (await res.json().catch(() => ({}))) as { error?: string | null; items?: { id: string; status: string; qty: number }[]; audit_id?: string; item_id?: string };

/** ใบจ่ายงานของใบสั่งงานที่ช่างส่งคืนแล้วแต่ QC ยังไม่รับ (ใบเก่าก่อน) */
export async function qcPendingSlips(admin: Admin, moNo: string) {
  const { data, error } = await admin.from("mo_work_orders")
    .select("id, received_qty, qc_pulled_qty, status, is_active, created_at").eq("mo_no", moNo).order("created_at", { ascending: true });
  if (error) throw new Error(`mo_work_orders: ${error.message}`);
  return ((data ?? []) as { id: string; received_qty: number | null; qc_pulled_qty: number | null; status: string | null; is_active: boolean | null }[])
    .filter((w) => w.is_active !== false && w.status !== "cancelled")
    .map((w) => ({ wo_id: w.id, remaining: Math.max(0, Number(w.received_qty ?? 0) - Number(w.qc_pulled_qty ?? 0)) }))
    .filter((w) => w.remaining > 0);
}

async function defaultShelf(admin: Admin): Promise<string | null> {
  const { data } = await admin.from("qc_shelves").select("id").eq("is_active", true).neq("kind", "defect").order("sort_order", { ascending: true }).limit(1).maybeSingle();
  return (data?.id as string) ?? null;
}

/**
 * รับ + ผ่าน QC ใบสั่งงานเดียว · to_online = ย้ายของดีเข้าคลังออนไลน์ต่อเลย
 * คืน receipt_id (ใช้ย้อน) · problems = ขั้นที่ไม่สำเร็จ (ขั้น QC ทำแล้วจะไม่ถูกย้อนเอง — คนกดย้อนได้จากแท็บ "รับแล้ว")
 */
export async function qcReceiveToOnline(admin: Admin, actor: ReceiveActor, opts: QcReceiveOpts): Promise<{ receipt_id: string | null; meta: QcReceiptMeta }> {
  const meta = await runQcReceive(admin, actor, opts);
  const receipt_id = await writeAuditId(admin, {
    action: QC_RECEIPT_ACTION, entityType: "manufacturing_orders", entityId: meta.mo_id, actorId: actor.id, actorName: actor.name,
    metadata: { ...meta, changes: [{ field: meta.mo_no, old: null, new: `${meta.presale ? "เปิดขายก่อนตรวจ " : ""}QC ดี ${meta.good} เสีย ${meta.bad.reduce((s, b) => s + b.qty, 0)}${meta.online_moved ? ` · ออนไลน์ +${meta.online_moved}` : ""}` }] },
  });
  return { receipt_id, meta };
}

export type QcReceiveOpts = { mo_id: string; good: number; bad: QcBad[]; to_online: boolean; source: "web" | "line"; attachments?: string[]; presale?: boolean; extra?: Partial<QcReceiptMeta> };

/** ขั้นรับจริง (QC → ออกจากชั้น → เข้าออนไลน์) ไม่จดใบรับ — ใช้ร่วมกับ "เพิ่มจำนวน" ที่รวมเข้าใบเดิม */
export async function runQcReceive(admin: Admin, actor: ReceiveActor, opts: QcReceiveOpts): Promise<QcReceiptMeta> {
  const { data: mo, error: moErr } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku").eq("id", opts.mo_id).maybeSingle();
  if (moErr) throw new Error(moErr.message);
  if (!mo?.mo_no || !mo.product_sku) throw new Error("ไม่พบใบสั่งงาน");
  const { data: sku } = await admin.from("skus_v2").select("id, code, name_th").eq("code", mo.product_sku).maybeSingle();
  if (!sku?.id) throw new Error(`ไม่พบสินค้า ${mo.product_sku}`);

  if (opts.presale) { opts = { ...opts, bad: [], to_online: true }; }
  const slips = await qcPendingSlips(admin, mo.mo_no);
  const plan = allocateQcSlips(slips, opts.good, opts.bad);
  const waiting = slips.reduce((s, x) => s + x.remaining, 0);
  if (!plan) throw new Error(`รวมเกินที่ช่างส่งคืนรอ QC (${waiting} ชิ้น)`);
  if (!plan.length) throw new Error("กรอกจำนวนอย่างน้อย 1 ชิ้น");
  const shelf = await defaultShelf(admin);
  if (!shelf) throw new Error("ยังไม่มีชั้นโกดัง QC");

  const qa = { actorId: actor.id, actorName: actor.name };
  const meta: QcReceiptMeta = {
    mo_id: mo.id, mo_no: mo.mo_no, sku_id: sku.id, sku: sku.code, name: sku.name_th ?? sku.code,
    good: plan.reduce((s, p) => s + p.good, 0), bad: opts.bad.filter((b) => b.qty > 0), to_online: opts.to_online, source: opts.source,
    slips: [], good_items: [], defect_items: [], ship_audits: [], transfer_batch: null, online_moved: 0, problems: [],
    ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    ...(opts.presale ? { presale: true, check: null } : {}),
    ...(opts.extra ?? {}),
  };

  // 1) รับเข้าโกดัง QC ต่อใบจ่ายงาน
  for (const p of plan) {
    const j = await json(await qcReceive(admin, qa, { wo_id: p.wo_id, shelf_id: shelf, good: p.good, bad: p.bad }));
    if (j.error) { meta.problems.push(`QC: ${j.error}`); continue; }
    meta.slips.push(p);
    for (const it of j.items ?? []) (it.status === "good" ? meta.good_items : meta.defect_items).push(it.id);
  }
  if (!meta.slips.length) throw new Error(meta.problems[0] ?? "รับเข้า QC ไม่สำเร็จ");
  const goodIn = meta.slips.reduce((s, p) => s + p.good, 0);
  meta.good = goodIn;

  // 2) + 3) ของดีออกจากชั้น QC → โอนเข้าคลังออนไลน์
  if (opts.to_online && goodIn > 0) {
    const { data: wh } = await admin.from("erp_playground_warehouses").select("name").eq("code", "WH-ONLINE").maybeSingle();
    const tr = await transferStock(admin, { lines: [{ sku_id: sku.id, qty: goodIn, note: mo.mo_no }], from: "WH-FG", to: "WH-ONLINE", actor });
    if (tr.moved > 0) {
      meta.transfer_batch = tr.batch; meta.online_moved = goodIn;
      for (const id of meta.good_items) {
        const j = await json(await qcShip(admin, qa, { item_id: id, mode: "sales_wh", wh: wh?.name ?? "WH-ONLINE" }));
        if (j.error || !j.audit_id) meta.problems.push(`ออกจากชั้น QC: ${j.error ?? "ไม่ได้เลขประวัติ"}`); else meta.ship_audits.push(j.audit_id);
      }
    } else meta.problems.push(`เข้าออนไลน์: ${tr.skipped[0]?.error ?? "ไม่สำเร็จ"} — ของดียังอยู่บนชั้นโกดัง QC`);
  }
  return meta;
}

/** ย้อนใบรับ: โอนออนไลน์ → FG · ของกลับขึ้นชั้น QC · ดึงกลับไปรอ QC (คืนยอดสต็อก/ยอดรับเข้า QC ตามเดิม) */
export async function undoQcReceive(admin: Admin, actor: ReceiveActor, receiptId: string): Promise<{ ok: boolean; problems: string[]; meta: QcReceiptMeta }> {
  const { data: a, error } = await admin.from("audit_logs").select("id, action, metadata").eq("id", receiptId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!a || a.action !== QC_RECEIPT_ACTION) throw new Error("ไม่พบใบรับนี้");
  const { data: prev } = await admin.from("audit_logs").select("id").eq("action", QC_RECEIPT_UNDO).eq("metadata->>receipt_id", receiptId).limit(1);
  if ((prev ?? []).length) throw new Error("ใบรับนี้ย้อนไปแล้ว");
  const meta = a.metadata as QcReceiptMeta;
  if (meta.check) throw new Error("ใบนี้ตรวจ QC แล้ว — ย้อนผลตรวจก่อน แล้วค่อยย้อนใบรับ");
  const qa = { actorId: actor.id, actorName: actor.name };
  const problems: string[] = [];

  if (meta.transfer_batch && meta.online_moved > 0) {
    const tr = await transferStock(admin, { lines: [{ sku_id: meta.sku_id, qty: meta.online_moved, note: meta.mo_no }], from: "WH-ONLINE", to: "WH-FG", actor, undoOf: meta.transfer_batch });
    if (!tr.moved) throw new Error(`ย้อนไม่ได้: ${tr.skipped[0]?.error ?? "คลังออนไลน์มีไม่พอ"} (อาจขายออกไปแล้ว)`);
  }
  const backOnShelf: string[] = [];
  for (const sid of meta.ship_audits) {
    const j = await json(await qcUnship(admin, qa, { ship_audit_id: sid }));
    if (j.error || !j.item_id) problems.push(`กลับขึ้นชั้น QC: ${j.error ?? "?"}`); else backOnShelf.push(String(j.item_id));
  }
  const stillOnShelf = meta.ship_audits.length ? [] : meta.good_items;
  for (const id of [...backOnShelf, ...stillOnShelf, ...meta.defect_items]) {
    const j = await json(await qcReturnQueue(admin, qa, { item_id: id, via: "online_receive_undo" }));
    if (j.error) problems.push(`กลับไปรอ QC: ${j.error}`);
  }
  await writeAudit(admin, { action: QC_RECEIPT_UNDO, entityType: "manufacturing_orders", entityId: meta.mo_id, actorId: actor.id, actorName: actor.name,
    metadata: { receipt_id: receiptId, mo_no: meta.mo_no, problems, changes: [{ field: meta.mo_no, old: `QC ดี ${meta.good}`, new: "ย้อนกลับ" }] } });
  return { ok: problems.length === 0, problems, meta };
}

// ───────────────────────── เปิดขายก่อน ตรวจ QC ทีหลัง ─────────────────────────

export async function loadReceipt(admin: Admin, receiptId: string): Promise<QcReceiptMeta> {
  const { data: a, error } = await admin.from("audit_logs").select("id, action, metadata").eq("id", receiptId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!a || a.action !== QC_RECEIPT_ACTION) throw new Error("ไม่พบใบรับนี้");
  const { data: prev } = await admin.from("audit_logs").select("id").eq("action", QC_RECEIPT_UNDO).eq("metadata->>receipt_id", receiptId).limit(1);
  if ((prev ?? []).length) throw new Error("ใบรับนี้ย้อนไปแล้ว");
  return a.metadata as QcReceiptMeta;
}
export const saveReceiptMeta = async (admin: Admin, receiptId: string, meta: QcReceiptMeta) => {
  const { error } = await admin.from("audit_logs").update({ metadata: meta }).eq("id", receiptId);
  if (error) throw new Error(error.message);
};
export async function onlineQtyOf(admin: Admin, skuId: string): Promise<number> {
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", "WH-ONLINE").maybeSingle();
  if (!wh?.id) return 0;
  const { data } = await admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("warehouse_id", wh.id).eq("product_id", skuId).maybeSingle();
  return Math.max(0, Number((data as { qty_on_hand?: number } | null)?.qty_on_hand ?? 0));
}

/**
 * ตรวจ QC ใบที่เปิดขายไปก่อน: ดี + เสีย ต้องเท่ากับที่เปิดขาย · ของเสียออกจากออนไลน์ไปคลังของเสีย
 * ออนไลน์เหลือไม่พอ (ขายไปแล้ว) = ย้ายเท่าที่มี + แจ้งกระดิ่งว่าขายเกิน
 */
export async function presaleCheck(admin: Admin, actor: ReceiveActor, receiptId: string, input: { good: number; bad: QcBad[] }): Promise<{ meta: QcReceiptMeta; check: PresaleCheck }> {
  const meta = await loadReceipt(admin, receiptId);
  if (!meta.presale) throw new Error("ใบนี้ไม่ได้เปิดขายก่อนตรวจ");
  if (meta.check) throw new Error("ใบนี้ตรวจ QC แล้ว");
  const opened = meta.online_moved || meta.good;
  const good = Math.max(0, Math.floor(input.good));
  const bad = input.bad.map((b) => ({ reason: String(b.reason || "ไม่ระบุ").slice(0, 80), qty: Math.max(0, Math.floor(b.qty)) })).filter((b) => b.qty > 0);
  const badTotal = bad.reduce((x, b) => x + b.qty, 0);
  if (good + badTotal !== opened) throw new Error(`ดี + เสีย ต้องเท่ากับที่เปิดขาย (${opened} ชิ้น)`);

  let scrap_batch: string | null = null, scrap_moved = 0;
  const avail = badTotal ? await onlineQtyOf(admin, meta.sku_id) : 0;
  const move = Math.min(badTotal, avail);
  if (move > 0) {
    const tr = await transferStock(admin, { lines: [{ sku_id: meta.sku_id, qty: move, note: meta.mo_no }], from: "WH-ONLINE", to: "WH-SCRAP", actor });
    if (tr.moved > 0) { scrap_batch = tr.batch; scrap_moved = move; }
  }
  const shortfall = badTotal - scrap_moved;
  const qa = { actorId: actor.id, actorName: actor.name };
  for (const b of bad) {   // แจ้งเตือนของเสียแบบเดียวกับโกดัง QC
    await logDefect(admin, { sku: meta.sku, worker: null, qty: b.qty, reason: b.reason, kind: "defect", mo_no: meta.mo_no });
    await logParentIssue(admin, qa, { sku: meta.sku, reason: b.reason });
  }
  const audit_id = await writeAuditId(admin, {
    action: PRESALE_CHECK, entityType: "manufacturing_orders", entityId: meta.mo_id, actorId: actor.id, actorName: actor.name,
    metadata: { receipt_id: receiptId, mo_no: meta.mo_no, sku: meta.sku, good, bad, scrap_batch, scrap_moved, shortfall,
      changes: [{ field: meta.mo_no, old: "เปิดขายแล้ว รอตรวจ", new: `ตรวจแล้ว ดี ${good} เสีย ${badTotal}${shortfall ? ` (ขายเกิน ${shortfall})` : ""}` }] },
  });
  const check: PresaleCheck = { good, bad, scrap_batch, scrap_moved, shortfall, at: new Date().toISOString(), by: actor.name, audit_id };
  meta.check = check;
  await saveReceiptMeta(admin, receiptId, meta);
  if (shortfall > 0) {
    try {
      const { ids } = await ruleRecipients(admin, "online_receive.oversold");
      if (ids.length) await admin.rpc("erp_notify", {
        p_user_ids: ids, p_event_type: "online_receive.oversold",
        p_title: `ขายเกิน ${shortfall} ชิ้น · ${meta.sku}`,
        p_body: `${meta.mo_no} ตรวจ QC พบของเสีย ${badTotal} แต่คลังออนไลน์เหลือ ${avail} — ต้องเลื่อน/ยกเลิกออเดอร์ ${shortfall} ชิ้น`,
        p_link_url: "/master/online-receive", p_entity_type: "manufacturing_orders", p_entity_id: meta.mo_id, p_priority: "high",
      });
    } catch (e) { console.error("[online-receive] oversold notify", e); }
  }
  return { meta, check };
}

/** ย้อนผลตรวจ: ของเสียกลับเข้าออนไลน์ · ใบกลับไป "เปิดขายแล้ว รอตรวจ" (แจ้งเตือนของเสียที่จดไปแล้วไม่ลบ) */
export async function undoPresaleCheck(admin: Admin, actor: ReceiveActor, receiptId: string): Promise<{ meta: QcReceiptMeta }> {
  const meta = await loadReceipt(admin, receiptId);
  const c = meta.check;
  if (!c) throw new Error("ใบนี้ยังไม่ได้ตรวจ");
  if (c.scrap_batch && c.scrap_moved > 0) {
    const tr = await transferStock(admin, { lines: [{ sku_id: meta.sku_id, qty: c.scrap_moved, note: meta.mo_no }], from: "WH-SCRAP", to: "WH-ONLINE", actor, undoOf: c.scrap_batch });
    if (!tr.moved) throw new Error(`ย้อนไม่ได้: ${tr.skipped[0]?.error ?? "คลังของเสียมีไม่พอ"}`);
  }
  meta.check = null;
  await saveReceiptMeta(admin, receiptId, meta);
  await writeAudit(admin, { action: PRESALE_CHECK_UNDO, entityType: "manufacturing_orders", entityId: meta.mo_id, actorId: actor.id, actorName: actor.name,
    metadata: { receipt_id: receiptId, mo_no: meta.mo_no, changes: [{ field: meta.mo_no, old: `ตรวจแล้ว ดี ${c.good}`, new: "ย้อนผลตรวจ" }] } });
  return { meta };
}

/** ใบที่เปิดขายแล้วยังไม่ตรวจ (ไม่นับที่ย้อนไปแล้ว) — ใช้หน้ารับสินค้า / หน้าโกดัง QC / ตัวเตือน */
export async function presalePending(admin: Admin, sinceDays = 60): Promise<{ receipt_id: string; at: string; meta: QcReceiptMeta }[]> {
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString();
  const { data, error } = await admin.from("audit_logs").select("id, created_at, metadata").eq("action", QC_RECEIPT_ACTION).eq("metadata->>presale", "true").gte("created_at", since).order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(`presale: ${error.message}`);
  const recs = (data ?? []) as { id: string; created_at: string; metadata: QcReceiptMeta }[];
  if (!recs.length) return [];
  const { data: u, error: ue } = await admin.from("audit_logs").select("metadata").eq("action", QC_RECEIPT_UNDO).gte("created_at", since).limit(1000);
  if (ue) throw new Error(`presale undo: ${ue.message}`);
  const undone = new Set(((u ?? []) as { metadata: { receipt_id?: string } | null }[]).map((x) => x.metadata?.receipt_id));
  return recs.filter((r) => !r.metadata?.check && !undone.has(r.id) && (r.metadata?.online_moved ?? 0) > 0).map((r) => ({ receipt_id: r.id, at: r.created_at, meta: r.metadata }));
}

/** ค้างไม่ตรวจเกิน 3 วัน → กระดิ่ง QC (วันละไม่เกิน 1 ครั้งต่อใบ) · เรียกจาก cron stock-daily */
export async function notifyPresaleOverdue(admin: Admin, now = Date.now()): Promise<{ overdue: number; sent: number }> {
  const list = (await presalePending(admin)).filter((r) => now - Date.parse(r.at) > PRESALE_OVERDUE_DAYS * 86400_000
    && (!r.meta.overdue_notified_at || now - Date.parse(r.meta.overdue_notified_at) > 20 * 3600_000));
  if (!list.length) return { overdue: 0, sent: 0 };
  const { ids } = await ruleRecipients(admin, "online_receive.qc_overdue");
  if (!ids.length) return { overdue: list.length, sent: 0 };
  const pcs = list.reduce((x, r) => x + (r.meta.online_moved || r.meta.good), 0);
  const { error } = await admin.rpc("erp_notify", {
    p_user_ids: ids, p_event_type: "online_receive.qc_overdue",
    p_title: `เปิดขายแล้วยังไม่ตรวจ QC ${list.length} ใบ (${pcs} ชิ้น)`,
    p_body: `ค้างเกิน ${PRESALE_OVERDUE_DAYS} วัน: ${list.slice(0, 5).map((r) => `${r.meta.mo_no} ${r.meta.sku}`).join(" · ")}${list.length > 5 ? " …" : ""}`,
    p_link_url: "/master/online-receive?state=presale", p_entity_type: "manufacturing_orders", p_entity_id: list[0].meta.mo_id, p_priority: "normal",
  });
  if (error) { console.error("[online-receive] overdue notify", error.message); return { overdue: list.length, sent: 0 }; }
  const at = new Date(now).toISOString();
  for (const r of list) await saveReceiptMeta(admin, r.receipt_id, { ...r.meta, overdue_notified_at: at }).catch(() => undefined);
  return { overdue: list.length, sent: ids.length };
}

// ───────────────────────── โหมดทดลอง (ไม่แตะสต็อก) ─────────────────────────
// เจ้าของเลือก 2026-12-19 แบบ A + ข้อเสนอ 1-5: บอทไลน์พิมพ์ "ทดลอง" นำหน้า / หน้าเว็บสวิตช์ "โหมดทดลอง"
// ใบทดลอง = audit "online_receive.trial" (ไม่เรียก QC/โอนสต็อก/แจ้งเตือนของเสีย) · ล้าง = จด cleared_at ในใบ (กู้คืนได้)
export const TRIAL_RECEIPT = "online_receive.trial";
export type TrialMeta = QcReceiptMeta & { trial: true; cleared_at?: string | null; sample?: boolean };

/** ใบรับทดลอง · mo = ใบสั่งงานจริง หรือใบตัวอย่าง (sample) ที่บอทสร้างขึ้นเอง */
export async function trialReceive(admin: Admin, actor: ReceiveActor, opts: {
  mo: { mo_id: string; mo_no: string; code: string; name: string; sample?: boolean };
  good: number; bad: QcBad[]; to_online: boolean; presale?: boolean; source: "web" | "line"; attachments?: string[];
}): Promise<{ receipt_id: string | null; meta: TrialMeta }> {
  const good = Math.max(0, Math.floor(opts.good));
  const bad = opts.presale ? [] : opts.bad.filter((b) => b.qty > 0);
  if (good + bad.reduce((s, b) => s + b.qty, 0) < 1) throw new Error("กรอกจำนวนอย่างน้อย 1 ชิ้น");
  const { data: sku } = await admin.from("skus_v2").select("id").eq("code", opts.mo.code).maybeSingle();
  const meta: TrialMeta = {
    trial: true, ...(opts.mo.sample ? { sample: true } : {}),
    mo_id: opts.mo.mo_id, mo_no: opts.mo.mo_no, sku_id: (sku?.id as string) ?? "", sku: opts.mo.code, name: opts.mo.name,
    good, bad, to_online: opts.presale ? true : opts.to_online, source: opts.source,
    slips: [], good_items: [], defect_items: [], ship_audits: [], transfer_batch: null,
    online_moved: opts.presale || opts.to_online ? good : 0, problems: [],
    ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    ...(opts.presale ? { presale: true, check: null } : {}),
  };
  const receipt_id = await writeAuditId(admin, {
    action: TRIAL_RECEIPT, entityType: "online_receive_trial", entityId: null, actorId: actor.id, actorName: actor.name,
    metadata: { ...meta, changes: [{ field: meta.mo_no, old: null, new: `ทดลอง ${meta.presale ? "เปิดขาย " : ""}ดี ${good} เสีย ${bad.reduce((s, b) => s + b.qty, 0)}` }] },
  });
  return { receipt_id, meta };
}

export async function loadTrial(admin: Admin, id: string): Promise<TrialMeta> {
  const { data, error } = await admin.from("audit_logs").select("action, metadata").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.action !== TRIAL_RECEIPT) throw new Error("ไม่พบใบทดลองนี้");
  return data.metadata as TrialMeta;
}
export const saveTrial = async (admin: Admin, id: string, meta: TrialMeta) => {
  const { error } = await admin.from("audit_logs").update({ metadata: meta }).eq("id", id);
  if (error) throw new Error(error.message);
};

/** ตรวจ QC ใบทดลองที่เปิดขายไว้ (จดผลอย่างเดียว) */
export async function trialCheck(admin: Admin, actor: ReceiveActor, id: string, input: { good: number; bad: QcBad[] }): Promise<{ meta: TrialMeta; check: PresaleCheck }> {
  const meta = await loadTrial(admin, id);
  if (!meta.presale) throw new Error("ใบนี้ไม่ได้เปิดขายก่อนตรวจ");
  if (meta.check) throw new Error("ใบนี้ตรวจแล้ว");
  const good = Math.max(0, Math.floor(input.good));
  const bad = input.bad.filter((b) => b.qty > 0);
  const badTotal = bad.reduce((s, b) => s + b.qty, 0);
  if (good + badTotal !== meta.good) throw new Error(`ดี + เสีย ต้องเท่ากับที่เปิดขาย (${meta.good} ชิ้น)`);
  const check: PresaleCheck = { good, bad, scrap_batch: null, scrap_moved: 0, shortfall: 0, at: new Date().toISOString(), by: actor.name, audit_id: null };
  meta.check = check;
  await saveTrial(admin, id, meta);
  return { meta, check };
}
export async function trialUndoCheck(admin: Admin, id: string): Promise<{ meta: TrialMeta }> {
  const meta = await loadTrial(admin, id);
  meta.check = null;
  await saveTrial(admin, id, meta);
  return { meta };
}

/** ล้างใบทดลอง (ids = ระบุ · "all" = ทั้งหมดที่ยังไม่ล้าง) · restore = กู้คืน */
export async function trialClear(admin: Admin, ids: string[] | "all", restore = false): Promise<{ n: number }> {
  let q = admin.from("audit_logs").select("id, metadata").eq("action", TRIAL_RECEIPT);
  if (ids !== "all") q = q.in("id", ids.slice(0, 500)); else q = q.limit(2000);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const at = restore ? null : new Date().toISOString();
  let n = 0;
  for (const r of (data ?? []) as { id: string; metadata: TrialMeta }[]) {
    if (!restore && r.metadata?.cleared_at) continue;
    await saveTrial(admin, r.id, { ...r.metadata, cleared_at: at });
    n++;
  }
  return { n };
}

/** ใบทดลองที่ยังไม่ล้าง (ใหม่ก่อน) */
export async function trialList(admin: Admin, sinceDays = 30): Promise<{ receipt_id: string; at: string; actor: string | null; meta: TrialMeta }[]> {
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString();
  const { data, error } = await admin.from("audit_logs").select("id, created_at, metadata").eq("action", TRIAL_RECEIPT).gte("created_at", since).order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(`trial: ${error.message}`);
  return ((data ?? []) as { id: string; created_at: string; metadata: TrialMeta & { actor?: string | null } }[])
    .filter((r) => !r.metadata?.cleared_at).map((r) => ({ receipt_id: r.id, at: r.created_at, actor: r.metadata?.actor ?? null, meta: r.metadata }));
}

/** ข้อมูลใบสั่งงานสั้น ๆ สำหรับใบทดลองจากหน้าเว็บ */
export async function moBrief(admin: Admin, mo_id: string): Promise<{ mo_id: string; mo_no: string; code: string; name: string }> {
  const { data: mo, error } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku").eq("id", mo_id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!mo?.product_sku) throw new Error("ไม่พบใบสั่งงานนี้");
  const { data: sku } = await admin.from("skus_v2").select("name_th").eq("code", mo.product_sku).maybeSingle();
  return { mo_id: String(mo.id), mo_no: String(mo.mo_no), code: String(mo.product_sku), name: String(sku?.name_th ?? mo.product_sku) };
}
