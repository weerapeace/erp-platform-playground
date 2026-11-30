/**
 * ช่องที่ "บังคับตอนสร้างใหม่เท่านั้น" (แก้รายการเก่าที่ยังว่างยังบันทึกได้) — ของกลาง ใช้ทั้ง API กลาง /api/master-v2 และทางสร้างอัตโนมัติ
 * ต่างจาก erp_module_fields.is_required (บังคับทั้งตอนสร้าง+แก้ และฟอร์มเก่าบล็อกบันทึก)
 * • parent_skus_v2.platform_category_id — หมวดกลางสำหรับลงขาย ใช้เลือกเช็กลิสต์รูปถ่าย + หมวดตอนลงร้าน (เจ้าของเลือก 2026-11-30 ข้อ 6 + 9)
 */
export const CREATE_REQUIRED: Record<string, { col: string; label: string; label_en: string }[]> = {
  parent_skus_v2: [{ col: "platform_category_id", label: "หมวดกลางสำหรับลงขาย", label_en: "Central listing category" }],
};

const blank = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());

/** ข้อความแจ้งเมื่อช่องบังคับตอนสร้างยังว่าง · null = ครบ */
export function missingOnCreate(table: string, payload: Record<string, unknown>): string | null {
  const miss = (CREATE_REQUIRED[table] ?? []).filter((f) => blank(payload[f.col]));
  return miss.length ? `กรุณาเลือก${miss.map((f) => f.label).join(" และ ")}ก่อนสร้าง` : null;
}
