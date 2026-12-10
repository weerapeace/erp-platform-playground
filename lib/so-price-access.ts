// ============================================================
// สิทธิ์ดู "ราคา / ยอดเงิน" ใบสั่งขาย (so_orders) — ของกลาง (2026-12-10 · ลิ้นชักใบสั่งขายบนแดชบอร์ดผลิต)
//   คนไม่มีสิทธิ์ so.price.view: API ตัดตัวเลขเงินออก (null) + ส่ง price_hidden:true · หน้าจอซ่อนคอลัมน์ราคา
//   ⚠️ คนไม่เห็นราคา = บันทึกใบ/สร้างใบไม่ได้ (403) — กันฟอร์มที่ราคาว่างไปบันทึกทับราคาจริงเป็น 0 (กับดัก field permissions)
//   ส่วนอื่นที่ไม่แตะราคา (เปิด/ผูกใบสั่งผลิต · วันนัดส่ง) ยังทำได้ตามสิทธิ์เดิม
// ============================================================

export const SO_PRICE_PERM = "so.price.view";

/** คอลัมน์เงินของหัวใบ so_orders */
export const SO_ORDER_MONEY_COLS = [
  "header_discount_value", "shipping_fee", "subtotal", "total_line_discount", "total_header_discount",
  "total_shipping", "taxable", "total_vat", "total_wht", "grand_total",
] as const;
/** คอลัมน์เงินของรายการ so_order_lines */
export const SO_LINE_MONEY_COLS = ["unit_price", "discount_value"] as const;

/** ตัดตัวเลขเงินออก (ตั้งเป็น null) — คืนสำเนาใหม่ ไม่แก้ของเดิม */
export function stripMoney<T extends Record<string, unknown>>(row: T, cols: readonly string[]): T {
  const out: Record<string, unknown> = { ...row };
  for (const c of cols) if (c in out) out[c] = null;
  return out as T;
}

/** ข้อความตอบเมื่อคนไม่เห็นราคาพยายามบันทึก/สร้างใบ */
export const SO_PRICE_SAVE_DENIED = "คุณไม่มีสิทธิ์ดูราคาใบสั่งขาย จึงแก้รายการ/สร้างใบไม่ได้ — ให้หัวหน้าหรือฝ่ายขายทำ";
