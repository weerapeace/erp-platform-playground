/** สร้างฟอนต์เอง — หน้าตาข้อมูลที่ API ส่งให้หน้าเว็บ (pure) */
import type { GlyphStatus, SetKey } from "@/lib/font-creator/glyphs";

export type FontProject = {
  id: string; name: string; style_desc: string | null; style_prompt: string | null; style_tags: string[];
  weight: number; ref_glyph: string | null; sets: SetKey[]; test_text: string | null; note: string | null;
  created_by_name: string | null; updated_by_name: string | null; created_at: string; updated_at: string;
  deleted_at: string | null; deleted_by_name: string | null;
  /** เฉพาะรายการ: นับตัว */
  counts?: { approved: number; drawn: number; total: number };
};
export type GlyphHistory = { at: string; by: string | null; status: GlyphStatus; path: string | null; advance: number | null; source: string | null; why: string | null };
export type FontGlyph = {
  ch: string; status: GlyphStatus; path: string | null; advance: number | null; source: string | null;
  ai_options: string[]; history_count: number; last_why: string | null; updated_at: string | null; updated_by_name: string | null;
};
export type GlyphWrite = { ch: string; status: GlyphStatus; path: string | null; advance: number | null; source?: string | null };

/** เหตุผลที่บันทึก (โชว์ในปุ่มย้อนกลับ/ประวัติ) */
export const WHY_LABEL: Record<string, string> = {
  sheet: "ลงจากแผ่น ChatGPT", upload: "อัปรูปเอง", ai: "เลือกแบบจาก AI", adjust: "จัดตำแหน่ง", approve: "อนุมัติ",
  unapprove: "ยกเลิกอนุมัติ", clear: "ล้างตัวนี้", undo: "ย้อนกลับ", editor: "แก้เส้นใน Editor",
};
