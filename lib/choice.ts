/**
 * 🎛️ กติกาของกลาง "ตัวเลือก" (pure · ทดสอบได้) — หน้าตาอยู่ที่ components/choice · คู่มือ docs/choice.md
 *   หน้าที่ → หน้าตา · และเมื่อไหร่ยุบเป็นดรอปดาวน์ค้นได้
 */
export type ChoiceUse = "section" | "one" | "action" | "switches" | "few" | "many";

export const CHOICE_USES: Record<ChoiceUse, { th: string; en: string; look_th: string; look_en: string; multi: boolean }> = {
  section: { th: "เลือกหมวด (เปลี่ยนเนื้อหาข้างล่าง)", en: "Pick a section (changes the content below)", look_th: "แท็บขีดเส้นใต้", look_en: "Underline tabs", multi: false },
  one: { th: "เลือก 1 จากไม่กี่อย่าง", en: "Pick one of a few", look_th: "สวิตช์กลุ่ม", look_en: "Segmented control", multi: false },
  action: { th: "การกระทำ / เหตุการณ์", en: "Action / event", look_th: "ไทล์ไอคอน", look_en: "Icon tiles", multi: false },
  switches: { th: "เปิดหลายอย่างพร้อมกัน", en: "Turn several on at once", look_th: "การ์ดเปิด/ปิด", look_en: "On/off cards", multi: true },
  few: { th: "เลือกหลายอันจากน้อย ๆ", en: "Pick several of a few", look_th: "ติ๊กเล็กเรียงแถว", look_en: "Inline checkboxes", multi: true },
  many: { th: "รายการยาว", en: "Long list", look_th: "ดรอปดาวน์ค้นได้", look_en: "Searchable dropdown", multi: true },
};

/** ค่าเริ่ม: เกินกี่ตัวยุบเป็นดรอปดาวน์ (PC / มือถือ) · null = ไม่ยุบ */
export const CHOICE_COLLAPSE: Record<ChoiceUse, { pc: number | null; mobile: number | null }> = {
  section: { pc: null, mobile: null },
  one: { pc: 6, mobile: 4 },
  action: { pc: 6, mobile: 4 },
  switches: { pc: null, mobile: null },
  few: { pc: 6, mobile: 4 },
  many: { pc: 0, mobile: 0 },
};

/** ตัวเลือกนี้ควรโชว์เป็นดรอปดาวน์ไหม — collapseAt/collapseAtMobile: undefined = ค่าเริ่ม · false = ไม่ยุบ */
export function choiceCollapses(use: ChoiceUse, count: number, mobile: boolean, collapseAt?: number | false, collapseAtMobile?: number | false): boolean {
  if (use === "many") return true;
  if (use === "section") return false;
  const def = CHOICE_COLLAPSE[use];
  let limit: number | null;
  if (!mobile) limit = collapseAt === undefined ? def.pc : collapseAt === false ? null : collapseAt;
  else if (collapseAtMobile !== undefined) limit = collapseAtMobile === false ? null : collapseAtMobile;
  else if (collapseAt === false) limit = null; // ปิดยุบที่ PC = ปิดมือถือด้วย (ถ้าไม่ได้ตั้งมือถือแยก)
  else if (collapseAt !== undefined) limit = def.mobile == null ? collapseAt : Math.min(collapseAt, def.mobile);
  else limit = def.mobile;
  return limit != null && count > limit;
}
