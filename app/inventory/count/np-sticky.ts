/**
 * จำค่าล่าสุดของฟอร์มสินค้าใหม่ (ภาคผนวก C) — แยกไฟล์เล็กไว้ให้หน้านับ import ได้โดยไม่ลากฟอร์มทั้งก้อนเข้ามา
 * (ฟอร์มสินค้า new-product-form.tsx โหลดตอนกดเปิดเท่านั้น)
 */
import { stickyFrom, type NpDraft } from "@/lib/count-new-product";

const STICKY_STORE = "stock_count_np_sticky";
export function loadSticky(): Partial<NpDraft> {
  try { const v = JSON.parse(localStorage.getItem(STICKY_STORE) ?? "null"); return v && typeof v === "object" ? (v as Partial<NpDraft>) : {}; } catch { return {}; }
}
export function saveSticky(d: NpDraft) { try { localStorage.setItem(STICKY_STORE, JSON.stringify(stickyFrom(d))); } catch { /* */ } }
export function clearSticky() { try { localStorage.removeItem(STICKY_STORE); } catch { /* */ } }

/** ฟอร์มสินค้าใหม่ชิ้นล่าสุดทั้งชุด — ปุ่ม "คัดลอกจาก SKU ก่อนหน้า" ที่แถบล่าง (เจ้าของสั่ง 2026-12-18) · ไม่เก็บรหัส/รูป */
const LAST_STORE = "stock_count_np_last";
export type LastNp = { draft: NpDraft; name: string; label: string };
export function loadLastDraft(): LastNp | null {
  try { const v = JSON.parse(localStorage.getItem(LAST_STORE) ?? "null"); return v && typeof v === "object" && v.draft ? (v as LastNp) : null; } catch { return null; }
}
export function saveLastDraft(d: NpDraft, name: string) {
  try { localStorage.setItem(LAST_STORE, JSON.stringify({ draft: { ...d, sku_code: "" }, name, label: d.sku_code || name } satisfies LastNp)); } catch { /* */ }
}
