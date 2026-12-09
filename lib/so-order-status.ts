/**
 * ใบสั่งขาย (so_orders · หน้า /sales/orders) — กติกาสถานะกลาง (ข้อเสนอ A ที่เจ้าของเลือก 2026-12-09)
 *   ป้าย/สี + "จากสถานะไหน ทำอะไรได้" อยู่ที่นี่ที่เดียว · API /api/so-orders/[id] เรียกก่อนเปลี่ยนสถานะ
 *   (คนละตัวกับ lib/so-status.ts = ใบขาย erp_playground_sales_orders)
 *
 *   ยืนยันแล้ว (confirmed) → ส่งแล้ว (ship) · ยกเลิก (cancel)
 *   ส่งแล้ว (shipped)      → ยกเลิก · เปิดใบกลับ (reopen = กลับเป็นยืนยันแล้ว)
 *   ยกเลิก (cancelled)     → เปิดใบกลับ
 *   แก้เนื้อหาใบ (save) ได้เมื่อยังไม่ยกเลิก — และต้องไม่ "พิมพ์แล้วล็อก" (lib/doc-print-lock · doc_type so_doc)
 */
export const SO_ORDER_STATUS: Record<string, { label: string; color: string }> = {
  confirmed: { label: "ยืนยันแล้ว", color: "#378ADD" },
  shipped:   { label: "ส่งแล้ว",    color: "#1D9E75" },
  cancelled: { label: "ยกเลิก",     color: "#DC2626" },
};

export type SoOrderAction = "ship" | "cancel" | "reopen" | "save";

const ALLOWED: Record<SoOrderAction, readonly string[]> = {
  ship: ["confirmed", "shipped"],          // ส่งซ้ำ = ออกใบขายส่วนที่ค้าง (เหมือนเดิม)
  cancel: ["confirmed", "shipped", "cancelled"],
  reopen: ["shipped", "cancelled", "confirmed"],
  save: ["confirmed", "shipped"],
};

const WHY: Record<SoOrderAction, string> = {
  ship: "ใบที่ยกเลิกแล้ว ส่งไม่ได้",
  cancel: "ยกเลิกใบนี้ไม่ได้",
  reopen: "เปิดใบนี้กลับไม่ได้",
  save: "ใบที่ยกเลิกแล้ว แก้ไม่ได้",
};

/** null = ทำได้ · ข้อความ = เหตุผลภาษาคน (สถานะว่าง/ไม่รู้จัก = ถือว่ายืนยันแล้ว เหมือนข้อมูลเก่า) */
export function soOrderActionError(status: string | null | undefined, action: SoOrderAction): string | null {
  const s = status && SO_ORDER_STATUS[status] ? status : "confirmed";
  return ALLOWED[action].includes(s) ? null : WHY[action];
}

export const soOrderStatusLabel = (s: string | null | undefined) => SO_ORDER_STATUS[s ?? ""]?.label ?? (s ?? "");
