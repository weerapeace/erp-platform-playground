/**
 * กติกาลูกศร ↑↓ ของ ListDetailLayout (components/list-detail-layout) — แยกไฟล์ให้เทสต์ได้โดยไม่โหลดหน้าจอ
 */
/** ทางลัด ↑↓ ทำงานได้ไหม — กำลังพิมพ์ในช่องกรอก / กด Ctrl-Alt / มีป๊อปหรือลิ้นชักเปิดอยู่ = ไม่เลื่อน (กันส่งคำตอบผิดรายการ) */
export function canListArrowNav(e: Pick<KeyboardEvent, "altKey" | "ctrlKey" | "metaKey" | "defaultPrevented" | "target">, modalOpen: boolean): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || modalOpen) return false;
  const t = e.target as HTMLElement | null;
  if (t && typeof t.closest === "function" && t.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")) return false;
  return true;
}

/** รายการก่อนหน้า/ถัดไปของ id (ไม่มี = null) */
export function listSibling(ids: readonly string[], id: string | null, dir: 1 | -1): string | null {
  if (!ids.length) return null;
  const i = id ? ids.indexOf(id) : -1;
  if (i < 0) return dir === 1 ? ids[0] : null;
  return ids[i + dir] ?? null;
}

