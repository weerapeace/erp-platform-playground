/**
 * ชื่อลูกค้าบนใบขาย / ใบกำกับภาษี (ของกลางฝั่งเซิร์ฟเวอร์) — กติกาเดียวทุกที่ที่อ่านใบขาย
 *
 * ใบขายจำชื่อลูกค้าไว้ตอนสร้าง · ถ้าแก้ชื่อในทะเบียนลูกค้าทีหลัง:
 *   - ใบร่าง (draft)      → ใช้ชื่อล่าสุดจากทะเบียนเสมอ (หน้ารายการ · รายละเอียด · ฟอร์มแก้ · ใบพิมพ์ · รายงาน)
 *   - ยืนยันแล้ว / ยกเลิก → คงชื่อ ณ ตอนออกใบ (เอกสารที่ออกให้ลูกค้าไปแล้วห้ามเปลี่ยนเอง)
 *   - พิมพ์ชื่อเอง (ไม่มี customer_id) → ใช้ชื่อที่พิมพ์
 * ตอนยืนยันใบ เรียก stampSoCustomerName เพื่อเก็บชื่อที่เห็นอยู่ลงใบ
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAudit } from "@/lib/audit";

type SoNameRow = { status?: unknown; customer_id?: unknown; customer_name?: unknown };
type PartnerName = { id?: unknown; name_th?: unknown; name_en?: unknown; display_name?: unknown };

const text = (v: unknown) => String(v ?? "").trim();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const partnerDocName = (p: PartnerName): string => text(p.name_th) || text(p.name_en) || text(p.display_name);

/** ใบนี้ต้องตามชื่อล่าสุดไหม */
export const followsCurrentName = (r: SoNameRow): boolean => text(r.status) === "draft" && UUID_RE.test(text(r.customer_id));

/** ใส่ชื่อล่าสุดให้เฉพาะใบร่าง (ไม่เจอในทะเบียน = ใช้ชื่อเดิม) */
export function applyCurrentNames<T extends SoNameRow>(rows: T[], names: Map<string, string>): T[] {
  return rows.map((r) => {
    const name = followsCurrentName(r) ? names.get(text(r.customer_id)) : "";
    return name && name !== r.customer_name ? { ...r, customer_name: name } : r;
  });
}

/** อ่านชื่อล่าสุดจากทะเบียน แล้วใส่ให้ใบร่าง · อ่านไม่ได้ = คืนชื่อเดิม (หน้าไม่ล้ม) */
export async function withCurrentCustomerNames<T extends SoNameRow>(admin: SupabaseClient, rows: T[]): Promise<T[]> {
  const ids = [...new Set(rows.filter(followsCurrentName).map((r) => text(r.customer_id)))];
  const names = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await admin.from("partners_v2").select("id, name_th, name_en, display_name").in("id", ids.slice(i, i + 150));
    for (const p of (data ?? []) as PartnerName[]) names.set(text(p.id), partnerDocName(p));
  }
  return applyCurrentNames(rows, names);
}

/**
 * เรียกหลัง "ยืนยัน" ใบขายสำเร็จ — เก็บชื่อล่าสุดลงใบ ให้ตรงกับที่เห็นตอนเป็นใบร่าง
 * ล้มเงียบ: ใบยืนยันไปแล้ว ไม่ควรแจ้งว่าไม่สำเร็จเพราะเรื่องชื่อ
 */
export async function stampSoCustomerName(admin: SupabaseClient, soId: string, actor?: string | null): Promise<void> {
  try {
    const { data } = await admin.from("erp_playground_sales_orders").select("id, so_number, customer_id, customer_name").eq("id", soId).maybeSingle();
    if (!data) return;
    const before = data as { id: string; so_number: string | null; customer_id: string | null; customer_name: string | null };
    const [now] = await withCurrentCustomerNames(admin, [{ ...before, status: "draft" }]);
    if (now.customer_name === before.customer_name) return;
    const { error } = await admin.from("erp_playground_sales_orders").update({ customer_name: now.customer_name }).eq("id", soId);
    if (error) return;
    await writeAudit(admin, {
      action: "update", entityType: "erp_playground_so", entityId: soId, actorName: actor ?? null,
      metadata: { code: before.so_number, reason: "ใช้ชื่อลูกค้าล่าสุดตอนยืนยันใบ", changes: auditDiff({ customer_name: before.customer_name }, { customer_name: now.customer_name }) },
    });
  } catch { /* ใบยืนยันแล้ว — ไม่ขวาง */ }
}
