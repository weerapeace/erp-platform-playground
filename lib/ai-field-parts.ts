// ช่องที่มีปุ่ม "✨ AI คิด" รายช่อง — แยกไฟล์ให้เบา เพราะตารางกลาง (master-crud) ทุกหน้าโหลดไฟล์นี้
export type AiFieldPart = "name" | "intro" | "desc";
/** ช่องในฟอร์ม → ส่วนที่ให้ AI เขียน + คู่อังกฤษ */
export const AI_FIELD_PARTS: Record<string, { part: AiFieldPart; en: string }> = {
  name_th: { part: "name", en: "name_en" },
  introduction: { part: "intro", en: "introduction_en" },
  description: { part: "desc", en: "english_description" },
};
