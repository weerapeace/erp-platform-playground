/**
 * ป้ายสถานะใบเสนอราคา (ของกลาง · เจ้าของเลือก 2026-12-09 สเปกข้อ 1)
 *   ค่าในฐานข้อมูลไม่เปลี่ยน — เปลี่ยนแค่ชื่อที่โชว์: ส่งแล้ว (sent) = "รออนุมัติ" (รอลูกค้าอนุมัติ) · ตอบรับแล้ว (accepted) = "อนุมัติแล้ว"
 *   หน้ารายการเปิดมาเห็น "กำลังดำเนินการ" = ร่าง + รออนุมัติ · ยกเลิก ซ่อนไว้ในแท็บของตัวเอง (ไม่ลบ)
 *   ใช้ที่: /quotations · หน้าอื่นที่ยังมีป้ายของตัวเอง (design sheet / source-doc-picker) ย้ายมาใช้ตัวนี้ได้
 */
export const QUOTE_STATUS_LABEL: Record<string, string> = {
  draft: "ร่าง", sent: "รออนุมัติ", accepted: "อนุมัติแล้ว", converted: "แปลงเป็นใบสั่งขายแล้ว",
  rejected: "ปฏิเสธ", expired: "หมดอายุ", cancelled: "ยกเลิก",
};
/** สถานะที่ยัง "กำลังดำเนินการ" (มุมมองเริ่มต้นของหน้ารายการ) */
export const QUOTE_ACTIVE_STATUSES = ["draft", "sent"] as const;
export const quoteStatusLabel = (s: string | null | undefined) => QUOTE_STATUS_LABEL[s ?? ""] ?? (s ?? "");
