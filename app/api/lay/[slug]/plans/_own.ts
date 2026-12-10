/** ของใช้ร่วม: กันลูกค้าแก้ช่องของพนักงาน + เช็กว่าแบบกระเป๋า/ผ้าเป็นของลิงก์นี้ */
import type { LinkRow } from "@/lib/fabric-lay-customer-server";

/** ช่องที่ลูกค้าส่งได้ (ไม่มี cut_done / cut_area_cm2) */
export function pickCustomerPlan(body: Record<string, unknown>, create: boolean): Record<string, unknown> {
  const keys = ["name", "note", "bags", "items", "settings", ...(create ? ["fabric_id"] : [])];
  return Object.fromEntries(Object.entries(body).filter(([k]) => keys.includes(k)));
}
export function patternsAllowed(link: LinkRow, bags: unknown): boolean {
  if (!Array.isArray(bags)) return true;
  const allow = new Set(link.pattern_ids);
  return bags.every((b) => allow.has(String((b as { pattern_id?: unknown })?.pattern_id ?? "")));
}
