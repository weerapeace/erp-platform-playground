/**
 * ป้ายภาษาอังกฤษของตารางวัตถุดิบ (BOM) — ชนิดวัตถุดิบ · หน่วย · ช่องวัตถุดิบ
 * เจ้าของขอ 2026-12-03 "ขอโหมดภาษาอังกฤษด้วย" — ตารางสลับตามปุ่ม TH/EN กลางของบัญชี (components/i18n useT)
 * ค่าที่ "เก็บ" ในฐานข้อมูลยังเป็นชื่อไทยเหมือนเดิม — ไฟล์นี้แปลแค่ตอน "แสดง" · pure (เทสต์ lib/__tests__/bom-i18n.test.ts)
 */
export type BomLang = "th" | "en";

/** ชนิดวัตถุดิบ (material_groups.name) → อังกฤษ */
const TYPE_EN: Record<string, string> = {
  "ผ้า": "Fabric", "ผ้า (ชิ้น)": "Fabric (piece)", "หนัง": "Leather", "PU": "PU", "ลายพิมพ์": "Print",
  "ตัวเสริม": "Reinforcement", "ซิป": "Zipper", "สาย/เทป": "Strap/Tape", "สาย-เทป": "Strap/Tape", "อะไหล่": "Hardware",
};
/** หน่วยที่ใช้บ่อย (uoms.name) → อังกฤษ — หน่วยอื่นใช้ display_name ส่วนหลัง " · " */
const UOM_EN: Record<string, string> = {
  "หลา": "yd", "ชิ้น": "pcs", "ผืน": "panel", "แผ่น": "sheet", "ม้วน": "roll", "ชุด": "set", "คู่": "pair", "ด้าม": "stick", "ขีด": "100 g", "เส้น": "pcs",
};

export function bomTypeLabel(name: string | null | undefined, lang: BomLang): string {
  const n = (name ?? "").trim();
  if (lang !== "en" || !n) return n;
  return TYPE_EN[n] ?? n;
}

/** disp = display_name ของหน่วย เช่น "หลา · Yard" (มี = เอาส่วนอังกฤษ) */
export function bomUomLabel(name: string | null | undefined, lang: BomLang, disp?: string | null): string {
  const n = (name ?? "").trim();
  if (lang !== "en" || !n) return n;
  if (UOM_EN[n]) return UOM_EN[n];
  const en = disp?.split(" · ")[1]?.trim();
  return en || n;
}

/** ช่องวัตถุดิบ (bom_lines.slot_code) → อังกฤษ */
export const SLOT_EN: Record<string, string> = {
  MATERIALS: "Main material", LINING: "Lining", ZIPPER: "Zipper", LOGO: "Logo/print", STRAP: "Strap", THREAD: "Thread", HARDWARE: "Hardware", OTHER: "Other",
};
/** ค่าที่ผันตามไซส์ → อังกฤษ */
export const SIZE_DIM_EN: Record<string, string> = { cut_length: "Length", cut_width: "Width", pieces: "Pieces", qty: "Qty" };
