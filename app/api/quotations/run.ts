/**
 * ตัวสร้าง / แก้ใบเสนอราคา (ย้ายจาก POST ./route.ts + PATCH ./[id]/route.ts · 2026-12-03)
 *   หน้าเว็บกับประตู Claude ใช้ตัวเดียวกัน — เลขใบ · ยอดรวม · VAT · สิทธิ์ (qt.create / qt.edit / qt.edit_sent) คิดในฟังก์ชันฐานข้อมูลเหมือนเดิม
 *   ใช้ที่: POST ./route.ts · PATCH ./[id]/route.ts · lib/mcp/erp-doc-tools-server (save_quotation_draft)
 *   rpc = ตัวเรียกฟังก์ชันฐานข้อมูล "ในนามผู้ใช้":
 *     หน้าเว็บ → quoteRpcFromClient(supabaseFromRequest(request)) (ผู้ใช้ล็อกอินอยู่)
 *     Claude   → rpcAsUser(admin, userId) (lib/rpc-as-user — ผ่าน erp_rpc_as_user ในฐานข้อมูล · สิทธิ์ของคนที่คุยอยู่)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, auditLinesDiff, writeAudit, type AuditChangeRecord } from "@/lib/audit";
import type { QuoteLine } from "./route";
import { docLockError } from "@/lib/doc-print-lock-server";
import { fireFlowRules } from "@/lib/flow-steps-server";

type Admin = ReturnType<typeof supabaseAdmin>;
type RunResult = { status: number; body: Record<string, unknown> };
const J = (body: Record<string, unknown>, init?: { status?: number }): RunResult => ({ status: init?.status ?? 200, body });

export type QuoteRpcName = "erp_playground_quote_create" | "erp_playground_quote_update" | "erp_playground_quote_transition";
export type QuoteRpc = (fn: QuoteRpcName, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
export const quoteRpcFromClient = (client: RpcClient): QuoteRpc => (fn, args) => client.rpc(fn, args);

export type QuoteCreateBody = { header: Record<string, unknown>; lines: QuoteLine[]; actor?: string };
export type QuotePatchBody = { header?: Record<string, unknown>; lines?: QuoteLine[]; actor?: string };

export async function runQuoteCreate(rpc: QuoteRpc, body: QuoteCreateBody): Promise<RunResult> {
  const { data, error } = await rpc("erp_playground_quote_create", {
    p_header: body.header ?? {}, p_lines: body.lines ?? [], p_actor: body.actor ?? null,
  });
  if (error) return J({ error: error.message }, { status: 500 });
  return J({ id: data, error: null });
}

export async function runQuoteUpdate(rpc: QuoteRpc, admin: Admin, id: string, body: QuotePatchBody, user: { id: string; email?: string | null } | null): Promise<RunResult> {
  // สิทธิ์ + สถานะตรวจในฟังก์ชันฐานข้อมูล: ร่าง = qt.edit · ส่งแล้ว/ตอบรับแล้ว = qt.edit_sent (แอดมิน) · อื่น ๆ ห้ามแก้
  // พิมพ์แล้ว = ล็อก (lib/doc-print-lock · ปลดล็อกได้ด้วยสิทธิ์ sales.unlock_printed) — กันทั้งหน้าเว็บและประตู Claude
  const locked = await docLockError(admin, "quotation", id);
  if (locked) return J({ error: locked, locked: true }, { status: 423 });
  const before = await quoteSnapshot(admin, id);
  const { data, error } = await rpc("erp_playground_quote_update", {
    p_id: id, p_header: body.header ?? null, p_lines: body.lines ?? null, p_actor: body.actor ?? null,   // null = ไม่แก้หัวใบ (ส่ง {} ชนบั๊ก v_cust ในฟังก์ชัน)
  });
  if (error) return J({ error: error.message }, { status: error.message.includes("ไม่พบ") ? 404 : error.message.includes("สิทธิ์") || error.message.includes("แก้ไม่ได้") ? 403 : 500 });
  // ประวัติ "แก้อะไร จากอะไรเป็นอะไร" (เจ้าของขอ 2026-12-02 · ข้อเสนอ 3)
  const after = await quoteSnapshot(admin, id);
  const meta = before && after ? quoteChangeMeta(before, after) : {};
  await writeAudit(admin, {
    action: "update", entityType: "erp_playground_quote", entityId: id,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { actor: body.actor ?? null, quote_number: after?.header.quote_number ?? null, status: before?.header.status ?? null,
      ...(before && before.header.status !== "draft" ? { edited_after_send: true } : {}), ...meta },
  });
  // กฎเส้นทางงาน: ลูกค้าตอบรับ (สถานะเปลี่ยนเป็น accepted) — ล้มเงียบ ไม่กระทบการบันทึก
  if (after?.header.status === "accepted" && before?.header.status !== "accepted") {
    const qn = String(after.header.quote_number ?? ""), cust = String(after.header.customer_name ?? "");
    await fireFlowRules(admin, "quote_accepted", { title: `ลูกค้าตอบรับใบเสนอราคา ${qn}`, body: cust, link: `/quotations?open=${id}`,
      data: { amount: Number(after.header.grand_total) || 0, customer: cust, doc_no: qn, source: { kind: "quote", id, no: qn } } });
  }
  return J({ id: data, error: null });
}

type QuoteSnap = { header: Record<string, unknown>; lines: Record<string, unknown>[] };
const QUOTE_AUDIT_COLS = "quote_number, status, customer_name, sale_person_name, quote_date, valid_until, currency, header_discount_type, header_discount_value, shipping_fee, vat_rate, vat_included, wht_rate, note, grand_total";

async function quoteSnapshot(admin: Admin, id: string): Promise<QuoteSnap | null> {
  const [h, l] = await Promise.all([
    admin.from("erp_playground_quotations").select(QUOTE_AUDIT_COLS).eq("id", id).maybeSingle(),
    admin.from("erp_playground_quote_lines").select("sku, product_name, qty, unit, unit_price, discount_type, discount_value, sort_order").eq("quote_id", id).order("sort_order"),
  ]);
  if (h.error || !h.data || l.error) return null;
  return { header: h.data as Record<string, unknown>, lines: (l.data ?? []) as Record<string, unknown>[] };
}

/** หัวใบ (ค่าเก่า→ใหม่) + รายการ (จำนวน · ราคา/หน่วย · ส่วนลด ต่อรหัส) */
function quoteChangeMeta(before: QuoteSnap, after: QuoteSnap) {
  const afterHead = Object.fromEntries(Object.entries(after.header).filter(([k]) => k !== "quote_number" && k !== "status"));
  const head = auditChangeMeta(before.header, afterHead);
  const lines = auditLinesDiff(before.lines, after.lines, { key: "sku", qty: "qty", uom: "unit", name: "product_name", noun: "รายการ" });
  const key = (r: Record<string, unknown>) => String(r.sku ?? "").trim() || String(r.product_name ?? "").trim();
  const price = (r: Record<string, unknown>) => `${Number(r.unit_price) || 0}${Number(r.discount_value) ? ` ลด ${Number(r.discount_value)}${r.discount_type === "percent" ? "%" : ""}` : ""}`;
  const old = new Map(before.lines.map((r) => [key(r), price(r)]));
  const prices: AuditChangeRecord[] = [];
  for (const r of after.lines) {
    const k = key(r), o = old.get(k);
    if (k && o !== undefined && o !== price(r)) prices.push({ field: `price:${k}`, label: `ราคา ${k}`, old: o, new: price(r) });
  }
  const changes = [...(head.changes ?? []), ...lines, ...prices];
  return { ...head, ...(changes.length ? { changes } : {}) };
}
