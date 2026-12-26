/**
 * 🛠 แท็บ "ซ่อม" รวม 2 ประเภทงาน (เจ้าของเลือก 2026-12-25): งานซ่อม (kind repair) + ส่งของเพิ่ม (kind followup · เดิมคือแท็บ "ส่งของตามไป")
 * ไฟล์นี้บอกแค่ว่าสถานะไหนอยู่การ์ดไหน — เส้นทางสถานะยังอยู่ที่เดิม (lib/order-ops · lib/order-followup) ไม่แตะฐานข้อมูล
 */
import { canMoveCase, hasShipProof, isCaseOpen } from "./order-ops";
import { FOLLOWUP_KIND } from "./order-followup";

export type RepairTabType = "all" | "repair" | "followup";
export const REPAIR_TAB_TYPES: { key: RepairTabType; label: string; label_en: string }[] = [
  { key: "all", label: "ทั้งหมด", label_en: "All" },
  { key: "repair", label: "ซ่อม", label_en: "Repair" },
  { key: "followup", label: "ส่งของเพิ่ม", label_en: "Follow-up" },
];
export const isRepairTabType = (v: unknown): v is RepairTabType => REPAIR_TAB_TYPES.some((x) => x.key === v);
export const repairTabKinds = (type: RepairTabType): string[] => (type === "all" ? ["repair", FOLLOWUP_KIND] : [type]);

export type RepairTabGroup = "open" | "ready" | "tracking" | "done";
/** สถานะของแต่ละการ์ด (ชื่อสถานะของ 2 ประเภทไม่ซ้ำกัน ยกเว้น cancelled ซึ่งอยู่ใน "ทั้งหมด" อย่างเดียว) */
export const REPAIR_TAB_GROUPS: Record<RepairTabGroup, string[]> = {
  open: ["waiting_customer", "repairing", "remake", "open"],
  ready: ["ready_to_ship", "waiting_pack"],
  tracking: ["packed"],
  done: ["shipped_back", "shipped", "closed"],
};
/** งานค้าง = ตัวเลขบนแท็บ */
export const REPAIR_TAB_ACTIVE = [...REPAIR_TAB_GROUPS.open, ...REPAIR_TAB_GROUPS.ready, ...REPAIR_TAB_GROUPS.tracking];
/** ตัวกรองของการ์ด → รายการสถานะ · null = ไม่กรอง */
export function repairTabStatuses(filter: string): string[] | null {
  if (filter === "all") return null;
  if (filter === "today") return REPAIR_TAB_GROUPS.done;   // ส่งคืนวันนี้ = งานที่ส่งแล้ว + ?shipped_today=1
  return filter in REPAIR_TAB_GROUPS ? REPAIR_TAB_GROUPS[filter as RepairTabGroup] : REPAIR_TAB_ACTIVE;
}

/** งานซ่อมที่ลงวันส่ง/เลขพัสดุไว้แล้ว แต่ยังไม่ได้กด "ส่งแล้ว" → ป้ายเตือน (today = YYYY-MM-DD เวลาไทย · วันส่งในอนาคตไม่เตือน) */
export function shipNotClosed(r: { kind: string; status: string; return_date?: string | null; reship_tracking_no?: string | null; ship_back_method?: string | null }, today: string): "date" | "tracking" | null {
  if (r.kind !== "repair" || !isCaseOpen("repair", r.status)) return null;
  if (r.return_date && r.return_date <= today) return "date";
  return hasShipProof(r) ? "tracking" : null;
}

/** ใส่เลขพัสดุ + ส่งจากตารางได้ไหม (งานซ่อม = ทุกขั้นที่ยังไม่จบ · งานส่งของเพิ่ม = เข้าคิวแพ็กแล้ว) */
export function canShipFromTab(kind: string, status: string): boolean {
  if (kind === FOLLOWUP_KIND) return status === "waiting_pack" || status === "packed";
  return status !== "shipped_back" && canMoveCase("repair", status, "shipped_back");
}
