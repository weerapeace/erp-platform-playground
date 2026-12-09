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
