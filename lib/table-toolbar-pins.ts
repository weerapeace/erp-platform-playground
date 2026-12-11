/**
 * ปุ่มที่โชว์ตอน "พับ" แถบเครื่องมือตารางกลาง (DataTable toolbarMore) — ของกลาง · เจ้าของเลือก 2026-12-11 (แบบ A)
 *
 * - ปุ่ม ⋯ = กางทุกปุ่มในแถวเดียวกันแบบเดิม
 * - ปุ่มหมุด (ข้าง ⋯) = รายการติ๊ก ว่าตอนพับจะโชว์ปุ่มไหนไว้ข้างนอก · แต่ละคนเลือกเอง · ใช้กับทุกตาราง (จำในเครื่อง)
 * - ค่าเริ่มต้น = ตาราง/การ์ด + จัดกลุ่ม · "คืนค่าเริ่มต้น" ล้างค่าที่ตั้ง
 * คู่มือ: docs/table-height.md (หัวข้อแถบเครื่องมือพับ)
 */
import { tr } from "@/lib/lang";

export type ToolbarPinKey = "pin" | "sum" | "cols" | "fields" | "view" | "density" | "height" | "group" | "export" | "saveView";

export const TOOLBAR_PIN_KEYS: ToolbarPinKey[] = ["view", "group", "cols", "pin", "sum", "fields", "density", "height", "export", "saveView"];
export const DEFAULT_TOOLBAR_PINS: ToolbarPinKey[] = ["view", "group"];

/** ป้ายในรายการติ๊ก — เรียกตอน render (สลับภาษาได้) */
export function toolbarPinLabel(k: ToolbarPinKey): string {
  switch (k) {
    case "view": return tr("ตาราง / การ์ด", "Table / cards");
    case "group": return tr("จัดกลุ่ม", "Group");
    case "cols": return tr("คอลัมน์ (Columns)", "Columns");
    case "pin": return tr("ตรึงคอลัมน์", "Freeze column");
    case "sum": return tr("แถวรวม Σ", "Totals Σ");
    case "fields": return tr("ตั้งค่าฟิลด์", "Field settings");
    case "density": return tr("ความหนาแน่น", "Density");
    case "height": return tr("ความสูงตาราง", "Table height");
    case "export": return "Export";
    case "saveView": return tr("บันทึกมุมมอง (+)", "Save view (+)");
  }
}

const KEY = "erp-dt-toolbar-pins";
const EVENT = "erp-dt-toolbar-pins";

export function readToolbarPins(): ToolbarPinKey[] {
  if (typeof window === "undefined") return DEFAULT_TOOLBAR_PINS;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(raw)) return DEFAULT_TOOLBAR_PINS;
    return raw.filter((k): k is ToolbarPinKey => TOOLBAR_PIN_KEYS.includes(k as ToolbarPinKey));
  } catch { return DEFAULT_TOOLBAR_PINS; }
}

/** null = คืนค่าเริ่มต้น · แจ้งตารางอื่นในหน้าเดียวกันให้เปลี่ยนตาม */
export function writeToolbarPins(pins: ToolbarPinKey[] | null): ToolbarPinKey[] {
  const next = pins ?? DEFAULT_TOOLBAR_PINS;
  try {
    if (pins) localStorage.setItem(KEY, JSON.stringify(pins)); else localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(EVENT));
  } catch { /* storage ถูกบล็อก — ใช้ได้แค่ไม่จำ */ }
  return next;
}

export function onToolbarPinsChange(cb: () => void): () => void {
  const h = (e: Event) => { if (e.type === EVENT || (e as StorageEvent).key === KEY) cb(); };
  window.addEventListener(EVENT, h);
  window.addEventListener("storage", h);
  return () => { window.removeEventListener(EVENT, h); window.removeEventListener("storage", h); };
}
