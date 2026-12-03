/**
 * พอร์ทัลลูกค้า — ส่วน "ยอดค้างชำระ (ใบวางบิล)" (หลังบ้าน) · หน้า app/a/portal/bills.tsx · กติกา lib/customer-portal/bills-shared.ts
 * อ่านอย่างเดียว:
 *   list       → ใบที่วางบิลแล้ว (issued) ของร้านนี้ + ใบที่ชำระแล้ว 90 วันล่าสุด
 *   get_lines  → รายการในใบวางบิล (เลขใบกำกับ + ยอด) — เช็กว่าใบนี้เป็นของร้านนี้ก่อนเสมอ
 * ไม่ส่ง: หมายเหตุ (note) · เหตุผลปฏิเสธ · ชื่อพนักงาน · ใบร่าง/ยกเลิก
 */
import { PortalUserError } from "@/lib/customer-portal";
import { loadLineConfig } from "@/lib/line-send";
import { companyBot } from "@/lib/line-company-server";
import type { PortalAdmin, PortalHandler } from "./types";
import {
  PORTAL_BILL_OPEN_STATUSES, PORTAL_BILL_PAID_DAYS, billState, chatBaseFor, daysBetween, round2, sortBills, summarize, thaiToday,
  type PortalBill, type PortalBillLine, type PortalBillsData,
} from "./bills-shared";

type Row = Record<string, unknown>;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const HEAD_COLS = "id,bill_number,status,bill_date,due_date,grand_total,total_wht,amount_due,paid_at";
const VISIBLE_STATUSES = [...PORTAL_BILL_OPEN_STATUSES, "paid"];

export function toPortalBill(r: Row, today: string): PortalBill {
  const paid = r.status === "paid";
  const due = str(r.due_date);
  const days = paid ? null : daysBetween(today, due);
  const paidAt = str(r.paid_at);
  return {
    id: String(r.id),
    bill_number: String(r.bill_number ?? ""),
    bill_date: str(r.bill_date),
    due_date: due,
    amount_due: paid ? 0 : round2(num(r.amount_due)),
    grand_total: round2(num(r.grand_total)),
    wht_amount: round2(num(r.total_wht)),
    state: billState(days, paid),
    days_left: days,
    paid_date: paidAt ? thaiToday(new Date(paidAt)) : null,
  };
}

async function chatBase(admin: PortalAdmin): Promise<string | null> {
  try { return chatBaseFor(companyBot(await loadLineConfig(admin))?.basic_id); } catch { return null; }
}

async function listBills(admin: PortalAdmin, partnerId: string): Promise<PortalBillsData> {
  const today = thaiToday();
  const since = new Date(Date.now() - PORTAL_BILL_PAID_DAYS * 86400000).toISOString();
  const [openRes, paidRes, chat] = await Promise.all([
    admin.from("erp_playground_billing_notes").select(HEAD_COLS)
      .eq("customer_id", partnerId).in("status", [...PORTAL_BILL_OPEN_STATUSES]).limit(500),
    admin.from("erp_playground_billing_notes").select(HEAD_COLS)
      .eq("customer_id", partnerId).eq("status", "paid").gte("paid_at", since).order("paid_at", { ascending: false }).limit(200),
    chatBase(admin),
  ]);
  if (openRes.error || paidRes.error) throw new PortalUserError("โหลดยอดค้างไม่สำเร็จ ลองใหม่อีกครั้ง");
  const open = sortBills(((openRes.data ?? []) as Row[]).map((r) => toPortalBill(r, today)).filter((b) => b.amount_due > 0.005));
  const paid = ((paidRes.data ?? []) as Row[]).map((r) => toPortalBill(r, today));
  return { ready: true, today, open, paid, ...summarize(open), chat_base: chat };
}

async function billLines(admin: PortalAdmin, partnerId: string, billId: unknown): Promise<{ lines: PortalBillLine[] }> {
  const id = typeof billId === "string" ? billId : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PortalUserError("ไม่พบใบวางบิลนี้");
  // ใบต้องเป็นของร้านนี้ + ลูกค้าเห็นได้ (วางบิลแล้ว/ชำระแล้ว) — ไม่เชื่อรหัสจากหน้าเว็บ
  const { data: head } = await admin.from("erp_playground_billing_notes").select("id")
    .eq("id", id).eq("customer_id", partnerId).in("status", VISIBLE_STATUSES).maybeSingle();
  if (!head) throw new PortalUserError("ไม่พบใบวางบิลนี้");
  const { data, error } = await admin.from("erp_playground_billing_note_lines")
    .select("so_number,bill_date,amount,vat_amount,wht_amount,total_amount,sort_order")
    .eq("billing_note_id", id).order("sort_order", { ascending: true });
  if (error) throw new PortalUserError("โหลดรายการในบิลไม่สำเร็จ ลองใหม่อีกครั้ง");
  return {
    lines: ((data ?? []) as Row[]).map((r) => ({
      doc_no: String(r.so_number ?? "-"),
      bill_date: str(r.bill_date),
      amount: round2(num(r.amount)),
      vat_amount: round2(num(r.vat_amount)),
      wht_amount: round2(num(r.wht_amount)),
      total_amount: round2(num(r.total_amount)),
    })),
  };
}

export const billsHandler: PortalHandler = async (admin, ctx, op, body) => {
  if (op === "list") return listBills(admin, ctx.partnerId);
  if (op === "get_lines") return billLines(admin, ctx.partnerId, body.bill_id);
  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
