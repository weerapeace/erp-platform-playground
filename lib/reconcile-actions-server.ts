/**
 * ตรวจตามสเตทเมนต์ — ปุ่ม "แก้ให้ตรง" ฝั่งเซิร์ฟเวอร์ (เรียกจาก POST /api/reconcile/action)
 *   ตัดยอด/ยกเลิก/รายจ่ายใหม่ ใช้ตัวเดียวกับ PayConfirm (lib/payconfirm-actions-server doConfirm · lib/payconfirm-server executeUndo/callInternal)
 *   บรรทัดสเตทเมนต์ที่ทำรายการ = สร้างหลักฐาน 1 แถวใน payment_matches (evidence_kind statement_line · channel statement · statement_line_id)
 *   → เห็นในประวัติ PayConfirm ด้วย และยกเลิกการตัดยอดได้ทางเดียวกัน
 * ⚠️ ฝั่ง server เท่านั้น
 */

import type { CashflowEvent } from "@/lib/cashflow";
import { loadPayables, callInternal, executeUndo, type CutResult, type CompanyBankAccount } from "@/lib/payconfirm-server";
import { doConfirm, getRow, type Admin } from "@/lib/payconfirm-actions-server";
import type { StatementLine } from "@/lib/reconcile";



/** สร้างหลักฐานจากบรรทัดสเตทเมนต์ (ยังไม่ตัด) */
export async function createLineEvidence(admin: Admin, line: StatementLine, account: CompanyBankAccount, actor: string | null): Promise<{ id: string } | { error: string }> {
  const out = line.money_out > 0;
  const { data, error } = await admin.from("payment_matches").insert({
    evidence_kind: "statement_line", channel: "statement", file_name: `สเตทเมนต์ ${account.label}`.slice(0, 200),
    amount: out ? line.money_out : line.money_in, paid_at: `${line.date}T12:00:00+07:00`, to_name: line.description.slice(0, 200),
    from_account_id: account.id, statement_line_id: line.id, status: "waiting", direction: out ? "out" : "in",
    match_reason: "สร้างจากหน้าตรวจตามสเตทเมนต์", created_by: actor, updated_by: actor,
  }).select("id").single();
  if (error || !data) return { error: "สร้างหลักฐานการจ่ายไม่สำเร็จ" };
  return { id: String(data.id) };
}

/** ทิ้งหลักฐานที่สร้างแล้วแต่ทำรายการไม่สำเร็จ (ซ่อน ไม่ลบ) */
export async function hideEvidence(admin: Admin, id: string, reason: string) {
  await admin.from("payment_matches").update({ status: "hidden", error: reason.slice(0, 300), updated_at: new Date().toISOString() }).eq("id", id).in("status", ["waiting", "failed", "not_found"]);
}

/** บันทึกเป็นรายจ่ายใหม่ / ค่าธรรมเนียม (รายการประจำแบบครั้งเดียว) แล้วติ๊กจ่ายแล้ว — แบบเดียวกับ PayConfirm new_expense */
export async function lineAsNewExpense(
  request: Request, admin: Admin, line: StatementLine, account: CompanyBankAccount, actor: string | null,
  opt: { label: string; category: string },
): Promise<{ ok: true; matchId: string } | { ok: false; error: string }> {
  if (!(line.money_out > 0)) return { ok: false, error: "บรรทัดนี้เป็นเงินเข้า — บันทึกเป็นรายจ่ายไม่ได้" };
  const ev = await createLineEvidence(admin, line, account, actor);
  if ("error" in ev) return { ok: false, error: ev.error };
  const created = await callInternal(request, "/api/cashflow/manual-items", {
    label: opt.label, amount: line.money_out, direction: "out", repeat_kind: "once", once_date: line.date,
    category: opt.category, note: `สร้างจากหน้าตรวจตามสเตทเมนต์ (${account.label} · ${line.date})`, company_id: account.company_id,
  });
  const itemId = String((created.data.data as { id?: string } | undefined)?.id ?? "");
  if (!created.ok || !itemId) { await hideEvidence(admin, ev.id, created.error || "สร้างรายจ่ายไม่สำเร็จ"); return { ok: false, error: created.error || "สร้างรายจ่ายใหม่ไม่สำเร็จ" }; }
  const event: CashflowEvent = { id: `manual:${itemId}:once`, source: "manual", direction: "out", certainty: "actual", ref: opt.category, party: opt.label, amount: line.money_out, date: line.date, dateConfident: true };
  const row = await getRow(admin, ev.id);
  if (!row) return { ok: false, error: "ไม่พบหลักฐานที่สร้าง" };
  const r = await doConfirm(request, admin, row, event.id, [event], actor, "manual");
  if (!r.ok) return { ok: false, error: `สร้างรายจ่ายแล้ว แต่ติ๊กจ่ายไม่สำเร็จ: ${r.error}` };
  return { ok: true, matchId: ev.id };
}

/** จับคู่บรรทัดกับรายการค้างจ่ายที่มีอยู่ → ตัดยอดรายการนั้น (เรียก API จ่ายแล้วของแหล่งนั้น) */
export async function lineCutPayable(
  request: Request, admin: Admin, line: StatementLine, account: CompanyBankAccount, actor: string | null, targetId: string,
): Promise<{ ok: true; matchId: string; label: string } | { ok: false; error: string }> {
  if (!(line.money_out > 0)) return { ok: false, error: "บรรทัดนี้เป็นเงินเข้า — ตัดรายการค้างจ่ายไม่ได้" };
  const events = await loadPayables(admin);
  const target = events.find((e) => e.id === targetId);
  if (!target) return { ok: false, error: "รายการนี้ไม่อยู่ในรายการต้องจ่ายแล้ว (อาจจ่ายไปแล้ว) — โหลดหน้าใหม่" };
  const ev = await createLineEvidence(admin, line, account, actor);
  if ("error" in ev) return { ok: false, error: ev.error };
  const row = await getRow(admin, ev.id);
  if (!row) return { ok: false, error: "ไม่พบหลักฐานที่สร้าง" };
  const r = await doConfirm(request, admin, row, targetId, events, actor, "manual");
  if (!r.ok) { await hideEvidence(admin, ev.id, r.error); return { ok: false, error: r.error }; }
  return { ok: true, matchId: ev.id, label: `${target.ref} · ${target.party}` };
}

/**
 * ยกเลิกการตัดยอด (กลับเป็นค้างจ่าย) ของรายการในระบบ
 *   pm:<id>  สลิป/บรรทัดที่ PayConfirm ตัด → ทางยกเลิกเดียวกับ PayConfirm (คืนยอดที่แหล่งต้นทาง)
 *   po:<id>  ใบสั่งซื้อ → ติ๊กกลับเป็นยังไม่จ่าย · lp:<id> จ่ายเงินกู้ → ยกเลิกการจ่าย (ระบบตัดงวดใหม่)
 *   manual:<id>:<period> รายการประจำ → เอาติ๊กจ่ายแล้วออก
 */
export async function undoSystemRecord(request: Request, admin: Admin, ref: string, reason: string, actor: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const [kind, id, ...rest] = ref.split(":");
  if (kind === "pm") {
    const row = await getRow(admin, id);
    if (!row) return { ok: false, error: "ไม่พบหลักฐานการจ่ายนี้" };
    if (!["auto_done", "confirmed", "handoff"].includes(row.status)) return { ok: false, error: "รายการนี้ไม่ได้ตัดยอดอยู่แล้ว" };
    const cut = row.cut_result as CutResult | null;
    if (!cut) return { ok: false, error: "ไม่พบข้อมูลการตัดยอด — ยกเลิกเองที่หน้าต้นทาง" };
    const r = await executeUndo(request, cut, reason);
    if (!r.ok) return r;
    const now = new Date().toISOString();
    await admin.from("payment_matches").update({ status: "undone", cut_at: null, cut_by: null, undone_at: now, undone_by: actor, error: "", updated_by: actor, updated_at: now }).eq("id", id);
    return { ok: true };
  }
  let cut: CutResult | null = null;
  if (kind === "po") cut = { kind: "po", id, before: { payment_status: null, paid_date: null } };
  else if (kind === "lp") cut = { kind: "loan", payment_id: id, contract_id: "" };
  else if (kind === "manual" && rest.length) cut = { kind: "manual", itemId: id, period: rest.join(":") };
  if (!cut) return { ok: false, error: "รายการประเภทนี้ยกเลิกจากหน้านี้ไม่ได้ — เปิดรายการต้นทางแล้วยกเลิกที่นั่น" };
  return executeUndo(request, cut, reason);
}

/** แก้ยอดในระบบ — ใบสั่งซื้อแก้ยอดที่จ่ายจริงที่ใบเลย · แหล่งอื่นเก็บยอดที่ถูกไว้ในผลตรวจ (บอกให้ไปแก้ที่ต้นทาง) */
export async function fixSystemAmount(request: Request, admin: Admin, ref: string, amount: number): Promise<{ ok: true; changedSource: boolean; note: string } | { ok: false; error: string }> {
  const [kind, id] = ref.split(":");
  let poId: string | null = kind === "po" ? id : null;
  if (kind === "pm") {
    const row = await getRow(admin, id);
    const t = String(row?.target_id ?? "");
    if (t.startsWith("po:")) poId = t.slice(3);
  }
  if (poId) {
    const { data: po } = await admin.from("purchase_orders_v2").select("id, payment_status, paid_date").eq("id", poId).maybeSingle();
    if (!po) return { ok: false, error: "ไม่พบใบสั่งซื้อต้นทาง" };
    const r = await callInternal(request, "/api/purchasing/mark-paid", { id: poId, paid: true, paid_date: po.paid_date, paid_amount_thb: amount });
    if (!r.ok) return { ok: false, error: r.error };
    if (kind === "pm") await admin.from("payment_matches").update({ amount, updated_at: new Date().toISOString() }).eq("id", id);
    return { ok: true, changedSource: true, note: "แก้ยอดที่จ่ายจริงในใบสั่งซื้อแล้ว" };
  }
  return { ok: true, changedSource: false, note: "เก็บยอดที่ถูกไว้ในผลตรวจแล้ว — รายการประเภทนี้ต้องไปแก้ยอดที่หน้าต้นทางเองด้วย" };
}
