/**
 * 🤝 ตัวแทนจำหน่าย + 🧾 POS — กติกาล้วน (pure · ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์ · เทสต์ lib/__tests__/dealer-portal.test.ts)
 * ตัวดึงข้อมูล: lib/dealer-portal-server.ts · คู่มือ docs/dealer-portal-pos.md
 *
 * เจ้าของเลือก 2026-11-30 (ข้อ 1,2,3,4,6):
 *   - ราคาตัวแทน = ราคาพิเศษรายสินค้าของระดับนั้น (ถ้าตั้ง) ไม่งั้น = ราคากลาง (skus_v2.list_price) ลดตาม % ของระดับ
 *   - สต็อกโชว์ตัวแทนเป็นป้าย พร้อมส่ง / เหลือน้อย / หมด (ไม่บอกเลข) · พร้อมขาย = คงเหลือ − จองแล้ว ในคลังที่ตั้งไว้
 *   - สั่งแล้ว = รอยืนยัน → แอดมินยืนยัน = ใบขาย + จองสต็อก
 *   - ราคาขายทุกตัว (ราคากลาง/ราคาตัวแทน/POS) ถือว่า "รวม VAT แล้ว" → ใบขายตั้ง vat_included = true
 */

export const BILL_VAT_INCLUDED = true;
export const MAX_ORDER_LINES = 200;
export const MAX_LINE_QTY = 9999;

const round2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** ราคาตัวแทนต่อชิ้น — null = ยังขายไม่ได้ (ไม่มีราคากลางและไม่ได้ตั้งราคาพิเศษ) */
export function dealerUnitPrice(listPrice: unknown, discountPct: unknown, override?: unknown): number | null {
  const o = num(override);
  if (o !== null && o >= 0) return round2(o);
  const lp = num(listPrice);
  if (lp === null || lp <= 0) return null;
  const pct = Math.min(99.99, Math.max(0, num(discountPct) ?? 0));
  return round2(lp * (1 - pct / 100));
}

export type StockBadge = "ok" | "low" | "out" | "unknown";
export const STOCK_BADGE_TEXT: Record<StockBadge, string> = { ok: "พร้อมส่ง", low: "เหลือน้อย", out: "หมด", unknown: "สอบถาม" };

/** ป้ายสต็อก — available undefined = ยังไม่มีข้อมูลสต็อกในคลังนี้ (ไม่ตีความว่าหมด) */
export function stockBadge(available: number | null | undefined, lowQty: number): StockBadge {
  if (available === null || available === undefined) return "unknown";
  if (available <= 0) return "out";
  return available < Math.max(1, lowQty) ? "low" : "ok";
}

export type DealerOrderStatus = "pending" | "confirmed" | "rejected" | "cancelled";
export const DEALER_ORDER_STATUS_TEXT: Record<DealerOrderStatus, string> = {
  pending: "รอยืนยัน", confirmed: "ยืนยันแล้ว", rejected: "ไม่รับคำสั่งซื้อ", cancelled: "ยกเลิกแล้ว",
};

export type OrderLineInput = { sku_id: string; qty: number };

/** ล้างรายการที่ตัวแทนส่งมา: รวมตัวซ้ำ · จำนวนเต็ม 1–9999 · ไม่เกิน 200 รายการ · คืน error เป็นภาษาคน */
export function cleanOrderLines(raw: unknown): { lines: OrderLineInput[]; error: string | null } {
  if (!Array.isArray(raw) || raw.length === 0) return { lines: [], error: "ยังไม่มีสินค้าในตะกร้า" };
  const merged = new Map<string, number>();
  for (const r of raw) {
    const row = (r ?? {}) as Record<string, unknown>;
    const id = String(row.sku_id ?? "").trim();
    const q = Math.floor(Number(row.qty));
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { lines: [], error: "มีสินค้าที่ระบบไม่รู้จัก ลองโหลดหน้าใหม่" };
    if (!Number.isFinite(q) || q < 1) return { lines: [], error: "จำนวนต้องเป็นตัวเลขตั้งแต่ 1 ขึ้นไป" };
    merged.set(id, (merged.get(id) ?? 0) + q);
  }
  if (merged.size > MAX_ORDER_LINES) return { lines: [], error: `สั่งได้ครั้งละไม่เกิน ${MAX_ORDER_LINES} รายการ` };
  const lines = [...merged].map(([sku_id, qty]) => ({ sku_id, qty }));
  if (lines.some((l) => l.qty > MAX_LINE_QTY)) return { lines: [], error: `จำนวนต่อรายการไม่เกิน ${MAX_LINE_QTY.toLocaleString()} ชิ้น` };
  return { lines, error: null };
}

export const lineSum = (lines: { qty: number; unit_price: number }[]) => round2(lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0));

/* ── POS ─────────────────────────────────────────────── */

export type PosPayment = "cash" | "promptpay" | "transfer" | "card";
export const POS_PAYMENTS: { key: PosPayment; label: string }[] = [
  { key: "cash", label: "เงินสด" }, { key: "promptpay", label: "พร้อมเพย์ QR" }, { key: "transfer", label: "โอน" }, { key: "card", label: "บัตร" },
];
export const isPosPayment = (v: unknown): v is PosPayment => POS_PAYMENTS.some((p) => p.key === v);

export type PosLine = { sku_id: string; code: string; name: string; qty: number; unit_price: number };

/** ยอดบิล POS: ยอดรายการ − ส่วนลดท้ายบิล (บาท) · ไม่ติดลบ */
export function posTotal(lines: PosLine[], billDiscount = 0): { gross: number; discount: number; total: number; items: number } {
  const gross = lineSum(lines);
  const discount = round2(Math.min(gross, Math.max(0, Number(billDiscount) || 0)));
  return { gross, discount, total: round2(gross - discount), items: lines.reduce((a, l) => a + (Number(l.qty) || 0), 0) };
}

/** เงินทอน (เงินสดเท่านั้น) — null = รับเงินไม่พอ */
export function cashChange(total: number, received: unknown): number | null {
  const r = num(received);
  if (r === null || r + 0.001 < total) return null;
  return round2(r - total);
}

/** เพิ่มสินค้าเข้าบิล POS (ยิงซ้ำ = +1 บรรทัดเดิม) */
export function addPosLine(lines: PosLine[], item: Omit<PosLine, "qty">, qty = 1): PosLine[] {
  const i = lines.findIndex((l) => l.sku_id === item.sku_id && l.unit_price === item.unit_price);
  if (i < 0) return [...lines, { ...item, qty }];
  return lines.map((l, k) => (k === i ? { ...l, qty: l.qty + qty } : l));
}

/** ตรวจบิล POS ก่อนปิด — คืนข้อความภาษาคน หรือ null = ผ่าน */
export function validatePosSale(input: { lines: PosLine[]; payment: unknown; total: number; received?: unknown; warehouseId?: string | null; companyId?: string | null }): string | null {
  if (!input.companyId) return "เลือกบริษัทที่ออกบิลก่อน";
  if (!input.warehouseId) return "เลือกคลังที่จะตัดสต็อกก่อน";
  if (!input.lines.length) return "ยังไม่มีสินค้าในบิล";
  if (input.lines.some((l) => !(l.qty > 0) || l.qty > MAX_LINE_QTY)) return "จำนวนสินค้าไม่ถูกต้อง";
  if (input.lines.some((l) => !(l.unit_price >= 0))) return "ราคาสินค้าไม่ถูกต้อง";
  if (!isPosPayment(input.payment)) return "เลือกวิธีรับเงินก่อน";
  if (input.payment === "cash" && cashChange(input.total, input.received) === null) return "รับเงินสดยังไม่พอ";
  return null;
}
