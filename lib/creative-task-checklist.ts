/**
 * เช็กลิสต์ในรายละเอียดงาน (โมดูลงาน /tasks) — เจ้าของเลือก 2026-11-30 แบบ A
 * แท็บ "รายละเอียดงาน" ในลิ้นชักงานสลับ ข้อความ | เช็กลิสต์ · ใช้เช็กลิสต์กลาง (components/record-tasks · erp_record_tasks)
 *  • ติ๊กแล้วจำใคร/เมื่อไหร่ · ลงประวัติ · แม่แบบหลายข้อ (erp_lookups ชนิด templateType) · วางหลายบรรทัด = หลายข้อ
 *  • สรุป "เสร็จ x/y" บนการ์ดบอร์ดงาน = API รายการงาน (loadChecklistSummaries ยิงครั้งเดียวทุกใบ)
 * ⚠️ ไม่ใช่เช็กลิสต์รูปถ่าย (lib/photo-shots · module creative_task_shots) — คนละชุดข้อมูล
 */
export const CREATIVE_TASK_CHECK = {
  moduleKey: "creative_task_check",
  recordType: "creative_task",
  presetType: "creative_task_check",
  templateType: "creative_task_check_tpl",
} as const;
