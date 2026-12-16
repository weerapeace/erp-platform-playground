/**
 * ปรับสต๊อก (หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 2-3) — กติกาล้วน · เทสต์ lib/__tests__/stock-adjust.test.ts
 *   เพิ่ม / ลด / ตั้งยอด + เหตุผล (บังคับ) · "ตั้งยอด" จดเป็นส่วนต่าง (เข้า/ออก) → ย้อนกลับได้เสมอ
 *   ไม่ให้ยอดติดลบ · นำเข้า Excel: SKU · คลัง · จำนวน · แบบ (ตั้งยอด/บวก/ลด) · ข้อความ error 2 ภาษา (tr)
 */
import { tr } from "@/lib/lang";
export const ADJUST_MODES = ["add", "sub", "set"] as const;
export type AdjustMode = (typeof ADJUST_MODES)[number];
export const ADJUST_MODE_LABEL: Record<AdjustMode, string> = { add: "เพิ่ม", sub: "ลด", set: "ตั้งยอดเป็น" };
export const ADJUST_MODE_LABEL_EN: Record<AdjustMode, string> = { add: "Add", sub: "Remove", set: "Set to" };

export const ADJUST_REASONS = ["count", "damaged", "lost", "opening", "found", "other"] as const;
export type AdjustReason = (typeof ADJUST_REASONS)[number];
export const ADJUST_REASON_LABEL: Record<AdjustReason, string> = {
  count: "นับจริงแล้วไม่ตรง", damaged: "ของชำรุด", lost: "ของหาย", opening: "ยอดตั้งต้น (ย้ายระบบ)", found: "เจอของเพิ่ม", other: "อื่น ๆ",
};
export const ADJUST_REASON_LABEL_EN: Record<AdjustReason, string> = {
  count: "Count didn't match", damaged: "Damaged", lost: "Lost", opening: "Opening stock (migration)", found: "Found extra", other: "Other",
};
export const isReason = (v: unknown): v is AdjustReason => (ADJUST_REASONS as readonly string[]).includes(String(v));

/** ส่วนต่างที่ต้องลง ledger (+ เข้า / − ออก) · error = ทำไม่ได้ */
export function adjustDelta(mode: AdjustMode, qty: number, before: number): { delta: number; after: number; error: string | null } {
  if (!Number.isFinite(qty) || qty < 0) return { delta: 0, after: before, error: tr("จำนวนต้องเป็นเลข 0 ขึ้นไป", "Quantity must be 0 or more") };
  if (mode !== "set" && qty === 0) return { delta: 0, after: before, error: tr("จำนวนต้องมากกว่า 0", "Quantity must be more than 0") };
  if (!Number.isInteger(qty)) return { delta: 0, after: before, error: tr("จำนวนต้องเป็นจำนวนเต็ม", "Quantity must be a whole number") };
  const after = mode === "add" ? before + qty : mode === "sub" ? before - qty : qty;
  if (after < 0) return { delta: 0, after: before, error: tr(`ยอดจะติดลบ (มี ${before})`, `Stock would go negative (have ${before})`) };
  return { delta: after - before, after, error: null };
}

const pick = (row: Record<string, string>, names: RegExp): string | undefined => {
  const k = Object.keys(row).find((h) => names.test(h.trim()));
  return k ? row[k] : undefined;
};
/** แบบ จากไฟล์: ตั้ง/set/= → set · บวก/เพิ่ม/+ → add · ลบ/ลด/- → sub · ว่าง = ค่าเริ่ม */
export function parseMode(v: string | undefined, fallback: AdjustMode): AdjustMode {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return fallback;
  if (/^(set|=|ตั้ง)/.test(s)) return "set";
  if (/^(add|\+|บวก|เพิ่ม)/.test(s)) return "add";
  if (/^(sub|-|ลบ|ลด)/.test(s)) return "sub";
  return fallback;
}

export type ImportLine = { row: number; code: string; warehouse: string | null; qty: number; mode: AdjustMode; error: string | null };
/** แถวจากไฟล์ (parseImportFile) → รายการปรับ · หัวคอลัมน์ยืดหยุ่น (SKU/รหัส · คลัง · จำนวน/ยอด/qty · แบบ) */
export function parseImportRows(rows: Record<string, string>[], fallbackMode: AdjustMode): ImportLine[] {
  return rows.map((r, i) => {
    const code = (pick(r, /^(sku|รหัส|รหัสสินค้า|code|รหัส sku)$/i) ?? "").trim();
    const wh = (pick(r, /^(คลัง|warehouse|wh)$/i) ?? "").trim() || null;
    const raw = (pick(r, /^(จำนวน|ยอด|qty|quantity|stock|สต็อก|สต๊อก|พร้อมขาย|available)$/i) ?? "").replace(/,/g, "").trim();
    const qty = raw === "" ? NaN : Number(raw);
    const mode = parseMode(pick(r, /^(แบบ|mode|ประเภท)$/i), fallbackMode);
    const error = !code ? tr("ไม่มีรหัส SKU", "No SKU code") : !Number.isFinite(qty) ? tr("จำนวนไม่ใช่ตัวเลข", "Quantity is not a number") : null;
    return { row: i + 2, code, warehouse: wh, qty: Number.isFinite(qty) ? qty : 0, mode, error };
  }).filter((l) => l.code || Object.values(rows[l.row - 2] ?? {}).some((v) => String(v).trim()));
}
