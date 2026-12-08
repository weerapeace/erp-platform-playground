/**
 * กลุ่มเครดิตลูกค้า = "กลุ่มแบรนด์" (ของกลาง ฝั่งเซิร์ฟเวอร์) — สเปกการเงิน ข้อ 4
 *
 * ไม่มีตารางกลุ่มใหม่: ใช้ของเดิม brands.default_customer_ids (ลูกค้าประจำของแบรนด์ = สาขาของลูกค้ารายเดียวกัน
 * เช่น Good Goods = เซ็นทรัลทำ 3 สาขา) + เครดิตกลุ่มที่ brands.sales_credit_term
 *
 * เครดิตที่ใช้จริงของสาขา = resolveSalesCreditTerm (lib/credit-term): ตั้งทับที่สาขา > ตามกลุ่ม > ค่าเก่าจำนวนวัน
 * ใช้ที่: lib/cashflow-server (กระแสเงินสด) · lib/partner-insights-server (ครบกำหนด/เลยกำหนด) ·
 *        /api/billing-notes/customer-terms (ใบวางบิล) · /api/partners/credit-terms (หน้าตั้งเครดิตเทอม)
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type CreditGroup = {
  /** brands.id */
  id: string;
  name: string;
  /** เครดิตของทั้งกลุ่ม (null = ยังไม่ตั้ง) */
  term: string | null;
  memberIds: string[];
};

export type CreditGroups = { groups: CreditGroup[]; byPartner: Map<string, CreditGroup> };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadCreditGroups(db: SupabaseClient<any, any, any>): Promise<CreditGroups> {
  const { data, error } = await db.from("brands")
    .select("id, name, sales_credit_term, default_customer_ids")
    .not("default_customer_ids", "is", null)
    .limit(1000);
  if (error) console.error("[credit-groups] โหลดกลุ่มแบรนด์ไม่สำเร็จ:", error.message);
  const groups: CreditGroup[] = [];
  const byPartner = new Map<string, CreditGroup>();
  for (const b of (data ?? []) as { id: string; name: string | null; sales_credit_term: string | null; default_customer_ids: string[] | null }[]) {
    const memberIds = [...new Set((b.default_customer_ids ?? []).map(String))];
    if (!memberIds.length) continue;
    const g: CreditGroup = { id: String(b.id), name: String(b.name ?? "แบรนด์"), term: b.sales_credit_term || null, memberIds };
    groups.push(g);
    // ลูกค้าอยู่ได้กลุ่มเดียว (ตรวจข้อมูลจริง 2026-12-08: ไม่มีซ้ำ) — ถ้าซ้ำ ใช้กลุ่มแรกที่เจอ
    for (const id of memberIds) if (!byPartner.has(id)) byPartner.set(id, g);
  }
  return { groups, byPartner };
}
