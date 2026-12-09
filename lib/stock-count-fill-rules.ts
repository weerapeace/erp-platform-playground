/**
 * ตั้งค่าช่อง "ต้องมี / ควรมี / ไม่บังคับ" ของหน้านับสต๊อก (สเปก A5 · 2026-12-09) — pure ใช้ได้ทั้งหน้าจอ API และเทสต์
 *   ต้องมี = กรอบแดง · ควรมี = กรอบเหลือง · กรอกแล้วกรอบหาย
 *   ช่องที่ตั้งได้: รูป · ร้านค้า · ราคาซื้อ · หน่วย · Parent SKU · หมายเหตุ
 *   เก็บที่: china_app_settings skey = FILL_RULES_KEY (ที่เก็บค่าตั้งกลางเดิม · ไม่สร้างตารางใหม่) · ตั้งค่าใช้ร่วมทั้งบริษัท
 *   API: GET/PUT /api/inventory/count/fill-rules
 */

export const FILL_RULES_KEY = "stock_count_fill_rules";

export type FillField = "photo" | "supplier" | "buy_price" | "uom" | "parent" | "note";
export type FillLevel = "required" | "recommended" | "optional";
export type FillRules = Record<FillField, FillLevel>;

export const FILL_FIELDS: FillField[] = ["photo", "supplier", "buy_price", "uom", "parent", "note"];
export const FILL_FIELD_LABEL: Record<FillField, string> = {
  photo: "รูป", supplier: "ร้านค้า", buy_price: "ราคาซื้อ", uom: "หน่วย", parent: "Parent SKU", note: "หมายเหตุ",
};
export const FILL_LEVEL_LABEL: Record<FillLevel, string> = { required: "ต้องมี", recommended: "ควรมี", optional: "ไม่บังคับ" };

/** ค่าเริ่ม = ตรงกับรายการ "ต้องเติม" เดิม (รูป/ร้าน/ราคาซื้อ) + หน่วย/Parent ควรมี */
export const FILL_RULES_DEFAULT: FillRules = {
  photo: "required", supplier: "required", buy_price: "required", uom: "recommended", parent: "recommended", note: "optional",
};

const LEVELS: FillLevel[] = ["required", "recommended", "optional"];

/** ค่าที่อ่าน/รับมา → ครบทุกช่อง (ค่าแปลก/หาย = ค่าเริ่ม) */
export function cleanFillRules(v: unknown): FillRules {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...FILL_RULES_DEFAULT };
  for (const f of FILL_FIELDS) if (LEVELS.includes(src[f] as FillLevel)) out[f] = src[f] as FillLevel;
  return out;
}

/** มีค่าแล้วไหม ต่อช่อง (ผู้เรียกคิดเองจากข้อมูลของตัวเอง — SKU เดิม/ร่าง/สินค้าใหม่ เก็บคนละที่) */
export type FillPresence = Partial<Record<FillField, boolean>>;

/** ช่องที่ยังขาด แยกตามระดับ · ช่องที่ไม่ส่งค่ามา = ไม่ตัดสิน (ไม่นับว่าขาด) */
export function fillGaps(has: FillPresence, rules: FillRules): { required: FillField[]; recommended: FillField[] } {
  const required: FillField[] = [], recommended: FillField[] = [];
  for (const f of FILL_FIELDS) {
    if (has[f] !== false) continue;
    if (rules[f] === "required") required.push(f);
    else if (rules[f] === "recommended") recommended.push(f);
  }
  return { required, recommended };
}

/** สีกรอบของช่อง: แดง = ต้องมีแต่ว่าง · เหลือง = ควรมีแต่ว่าง · null = ไม่ต้องมีกรอบ */
export function fillTone(field: FillField, filled: boolean, rules: FillRules): "red" | "amber" | null {
  if (filled) return null;
  return rules[field] === "required" ? "red" : rules[field] === "recommended" ? "amber" : null;
}
