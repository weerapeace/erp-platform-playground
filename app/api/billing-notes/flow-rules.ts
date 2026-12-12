import { supabaseAdmin } from "@/lib/supabase-admin";
import { fireFlowRules } from "@/lib/flow-steps-server";

/** กฎเส้นทางงาน: ออกใบวางบิล (ใช้ร่วมกับ ./batch) — ล้มเงียบ ไม่ขวางงานหลัก */
export async function fireBnCreated(ids: string[]): Promise<void> {
  try {
    if (!ids.length) return;
    const admin = supabaseAdmin();
    const { data } = await admin.from("erp_playground_billing_notes").select("id, bill_number, customer_name, amount_due").in("id", ids.slice(0, 50));
    const rows = (data ?? []) as { id: string; bill_number: string | null; customer_name: string | null; amount_due: number | null }[];
    if (!rows.length) return;
    const amount = rows.reduce((s, r) => s + (Number(r.amount_due) || 0), 0), first = rows[0];
    await fireFlowRules(admin, "bn_created", { title: rows.length === 1 ? `ออกใบวางบิล ${first.bill_number ?? ""}` : `ออกใบวางบิล ${rows.length} ใบ`, body: rows.slice(0, 8).map((r) => `${r.bill_number ?? ""} ${r.customer_name ?? ""}`.trim()).join("\n"),
      link: rows.length === 1 ? `/billing-notes?open=${first.id}` : "/billing-notes", data: { count: rows.length, amount, customer: rows.length === 1 ? String(first.customer_name ?? "") : "", doc_no: String(first.bill_number ?? ""),
        source: { kind: "bn", id: first.id, no: String(first.bill_number ?? first.id), ids: rows.map((r) => r.id) } } });
  } catch { /* ไม่ขวางงานหลัก */ }
}
