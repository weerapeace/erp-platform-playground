/**
 * ความสูงกรอบตารางกลาง (DataTable) — ตัวช่วยคำนวณ + อ่าน/เขียนค่า (ของกลาง)
 *
 * ผู้ใช้ตั้งได้ 4 แบบ:
 *  - fit  = พอดีจอ (ค่าเดิม) — ยาวถึงล่างจอ หัวตารางค้าง
 *  - all  = สูงตามจำนวนแถว — ไม่เลื่อนในกรอบ เลื่อนทั้งหน้าแทน
 *  - rows = กำหนดเองเป็นจำนวนแถว (value = จำนวนแถว)
 *  - px   = ลากขอบล่างเอง (value = พิกเซล)
 *
 * ลำดับความสำคัญ: ค่าที่ผู้ใช้ตั้ง (จำในเครื่อง ต่อตาราง) > ค่าเริ่มต้นที่ผู้ดูแลตั้ง (table layout settings) > พอดีจอ
 * คู่มือ: docs/table-height.md
 */

export type TableHeightMode = "fit" | "all" | "rows" | "px";
export type TableHeight = { mode: TableHeightMode; value?: number };

export const TABLE_HEIGHT_MIN_PX = 160;
export const TABLE_HEIGHT_MAX_PX = 4000;
export const TABLE_HEIGHT_ROW_CHOICES = [5, 10, 15, 20, 30, 50] as const;

/** กันค่าเพี้ยน (จาก localStorage / DB / มุมมองเก่า) → คืน null ถ้าใช้ไม่ได้ */
export function normalizeTableHeight(raw: unknown): TableHeight | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { mode?: unknown; value?: unknown };
  const v = Number(r.value);
  switch (r.mode) {
    case "fit": return { mode: "fit" };
    case "all": return { mode: "all" };
    case "rows":
      return Number.isFinite(v) && v >= 1 ? { mode: "rows", value: Math.min(500, Math.round(v)) } : null;
    case "px":
      return Number.isFinite(v) && v > 0 ? { mode: "px", value: clampPx(v) } : null;
    default: return null;
  }
}

export function clampPx(px: number): number {
  return Math.round(Math.min(TABLE_HEIGHT_MAX_PX, Math.max(TABLE_HEIGHT_MIN_PX, px)));
}

/**
 * "พอดีจอ" — พื้นที่ตั้งแต่หัวตารางถึงล่างจอ
 * แก้บั๊ก: หน้าที่มีการ์ด/แถบเตือนอยู่เหนือตาราง หัวตารางอยู่ลึกเกือบล่างจอ → เดิมเหลือ 280px (~4 แถว)
 * ตอนนี้: ถ้าพื้นที่ที่เหลือน้อยกว่าครึ่งจอ ใช้ "เกือบเต็มจอ" แทน (ผู้ใช้เลื่อนหน้าลงมาแล้วเห็นตารางเต็ม ๆ)
 * หน้าที่พอดีอยู่แล้ว (เหลือ ≥ ครึ่งจอ) ได้ค่าเท่าเดิม
 */
export function fitTableHeight(viewportH: number, tableTop: number): number {
  const remaining = Math.round(viewportH - tableTop - 12);
  if (remaining >= viewportH * 0.5) return Math.max(280, remaining);
  return Math.max(280, Math.round(viewportH - 160));
}

/**
 * แปลงค่าตั้ง → maxHeight ของกรอบตาราง (null = ไม่จำกัด / สูงตามจำนวนแถว)
 * rowH/headH = ความสูงแถว/หัวตารางที่วัดได้จริง
 */
export function resolveTableMaxHeight(
  pref: TableHeight | null | undefined,
  m: { viewportH: number; tableTop: number; rowH: number; headH: number },
): number | null {
  const p = pref ?? { mode: "fit" };
  if (p.mode === "all") return null;
  if (p.mode === "px" && p.value) return clampPx(p.value);
  if (p.mode === "rows" && p.value) return clampPx(m.headH + p.value * m.rowH + 2);
  return fitTableHeight(m.viewportH, m.tableTop);
}

/** ข้อความสั้นบนปุ่ม */
export function tableHeightLabel(pref: TableHeight | null | undefined): string {
  const p = pref ?? { mode: "fit" };
  if (p.mode === "all") return "ตามจำนวนแถว";
  if (p.mode === "rows") return `${p.value} แถว`;
  if (p.mode === "px") return "กำหนดเอง";
  return "พอดีจอ";
}

/** key ใน localStorage — ขึ้นต้น erp-dt-<table> → ปุ่ม "รีเซ็ตเป็นค่าเริ่มต้น" ล้างให้ด้วย */
export function tableHeightStorageKey(tableId: string): string {
  return `erp-dt-${tableId}-height`;
}

export function readStoredTableHeight(tableId: string | undefined): TableHeight | null {
  if (!tableId || typeof window === "undefined") return null;
  try { return normalizeTableHeight(JSON.parse(localStorage.getItem(tableHeightStorageKey(tableId)) ?? "null")); }
  catch { return null; }
}

export function writeStoredTableHeight(tableId: string | undefined, pref: TableHeight | null): void {
  if (!tableId || typeof window === "undefined") return;
  try {
    if (pref) localStorage.setItem(tableHeightStorageKey(tableId), JSON.stringify(pref));
    else localStorage.removeItem(tableHeightStorageKey(tableId));
  } catch { /* ignore — โหมดส่วนตัว/บล็อก storage: ยังใช้ได้แค่ไม่จำ */ }
}
