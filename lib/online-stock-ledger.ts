/**
 * ตัด/คืนคลังออนไลน์อัตโนมัติ (ข้อ 3 รอบซิงก์ · เจ้าของเลือก 2026-11-30) — กติกาล้วน (เทสต์ lib/__tests__/online-stock-ledger.test.ts)
 *
 * ตัดตอน "ร้านบอกส่งแล้ว" (status shipped) — ไม่ตัดตอนแพ็ก (เจ้าของเคยตัดสินไว้ 2026-11-22: ไม่เอาออนไลน์ตัดตอนแพ็ก)
 * คืนตอน "รับของคืนแล้ว" เฉพาะชิ้นดี (ok) — ชิ้นเสียไม่คืนเข้าคลังขาย
 * ⚠️ ปิดไว้เป็นค่าเริ่ม: เปิดหลังนับตั้งยอดคลังออนไลน์เสร็จ · ไม่ย้อนตัดของเก่า — ตัดเฉพาะออเดอร์ที่ของยังอยู่บนชั้นตอนเปิด:
 *   สั่งหลังเวลาเปิด · หรือแพ็กหลังเวลาเปิด · หรือยังไม่แพ็ก/ยังไม่ส่งตอนเปิด (จดรายการไว้ใน inflight ตอนเปิด)
 *   (ตาราง platform_orders ไม่มีเวลาส่ง → ใช้เวลาสั่ง/แพ็ก + รายการค้างตอนเปิดแทน)
 * ไม่ตัด: ออเดอร์จากเมล (ร้านส่งไปแล้ว · ห้ามตัดสต๊อก) · ออเดอร์ที่ทางเดิม (ปุ่มยืนยันในศูนย์ออเดอร์) ตัดไปแล้ว (stock_deducted)
 * ไม่ตัดซ้ำ: ทุกการตัด/คืนจดใน ledger กลางด้วย reference ของออเดอร์/เรื่องรับคืน → ก่อนตัดดูว่ามีแล้วหรือยัง
 *   ไม่แตะช่อง platform_orders.stock_deducted (ตัวดึงออเดอร์ Shopee/Lazada/LINE ใช้ช่องนี้ "แช่สถานะ" ใบที่ตัดแล้ว)
 */
export const LEDGER_SETTINGS_KEY = "online_stock_ledger";
export const REF_SHIP = "online_ship";        // ตัดตอนส่ง (reference_id = platform_orders.id)
export const REF_RETURN = "online_return";    // คืนตอนรับคืน (reference_id = after_sales_cases.id)
export const REF_LEGACY = "platform_order";   // ทางเดิม (ยืนยันในศูนย์ออเดอร์)

export type LedgerSettings = { enabled: boolean; from: string | null; returns: boolean; inflight: string[]; updated_at: string | null; updated_by: string | null };
export function normalizeLedgerSettings(raw: unknown): LedgerSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const from = typeof o.from === "string" && !Number.isNaN(Date.parse(o.from)) ? o.from : null;
  const inflight = Array.isArray(o.inflight) ? o.inflight.filter((x): x is string => typeof x === "string") : [];
  return { enabled: o.enabled === true && !!from, from, returns: o.returns !== false, inflight, updated_at: typeof o.updated_at === "string" ? o.updated_at : null, updated_by: typeof o.updated_by === "string" ? o.updated_by : null };
}

export type ShipOrder = { id: string; order_no: string | null; status: string; source: string | null; stock_deducted: boolean | null; ordered_at: string | null; packed_at: string | null };

/** ของของออเดอร์นี้ยังอยู่บนชั้นตอนเปิดตัดอัตโนมัติไหม (= ต้องตัดตอนส่ง) */
export function leftShelfAfter(o: Pick<ShipOrder, "id" | "ordered_at" | "packed_at">, fromMs: number, inflight: Set<string>): boolean {
  if (inflight.has(o.id)) return true;
  const ord = Date.parse(o.ordered_at ?? ""); if (Number.isFinite(ord) && ord >= fromMs) return true;
  const pk = Date.parse(o.packed_at ?? ""); return Number.isFinite(pk) && pk >= fromMs;
}
/** ออเดอร์ค้างตอนเปิด (ยังไม่แพ็ก ยังไม่ส่ง · ไม่ใช่จากเมล) — จดไว้ให้ตัดตอนส่งภายหลัง */
export const isInflightAtEnable = (o: Pick<ShipOrder, "status" | "source" | "packed_at">) =>
  (o.status === "new" || o.status === "confirmed") && !o.packed_at && (o.source ?? "") !== "email";
export type ShipItem = { order_id: string; sku_id: string | null; qty: number; code: string | null };

export type ShipPlanLine = { order_id: string; order_no: string | null; sku_id: string; qty: number; code: string | null };
export type ShipPlan = { lines: ShipPlanLine[]; orders: number; skipped: { reason: string; order_no: string | null; code: string | null }[] };

/**
 * ออเดอร์ไหน/รายการไหนต้องตัด
 * @param done   ออเดอร์ที่มีรายการตัดใน ledger แล้ว (REF_SHIP หรือ REF_LEGACY)
 * @param counted SKU ที่มีแถวยอดในคลังออนไลน์แล้ว (นับแล้ว) — ยังไม่นับ = ข้าม (บอกว่าข้าม)
 */
export function planShipDeductions(orders: ShipOrder[], items: ShipItem[], done: Set<string>, counted: Set<string>, from: string, inflight: Set<string> = new Set()): ShipPlan {
  const fromMs = Date.parse(from);
  const byOrder = new Map<string, ShipItem[]>();
  for (const it of items) (byOrder.get(it.order_id) ?? byOrder.set(it.order_id, []).get(it.order_id)!).push(it);
  const lines: ShipPlanLine[] = []; const skipped: ShipPlan["skipped"] = []; let n = 0;
  for (const o of orders) {
    if (o.status !== "shipped") continue;
    if ((o.source ?? "") === "email") continue;
    if (o.stock_deducted) continue;
    if (done.has(o.id)) continue;
    if (!leftShelfAfter(o, fromMs, inflight)) continue;
    let any = false;
    for (const it of byOrder.get(o.id) ?? []) {
      if (!it.sku_id) { skipped.push({ reason: "จับคู่ SKU ไม่ได้", order_no: o.order_no, code: it.code }); continue; }
      if (!counted.has(it.sku_id)) { skipped.push({ reason: "SKU นี้ยังไม่ได้นับในคลังออนไลน์", order_no: o.order_no, code: it.code }); continue; }
      if (!(it.qty > 0)) continue;
      lines.push({ order_id: o.id, order_no: o.order_no, sku_id: it.sku_id, qty: it.qty, code: it.code });
      any = true;
    }
    if (any) n++;
  }
  return { lines, orders: n, skipped };
}

export type ReturnCase = { id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; items: { sku_id: string | null; sku_code: string | null; ok: number }[] };
export type ReturnPlanLine = { case_id: string; order_no: string | null; sku_id: string; qty: number; code: string | null };

/** เรื่องรับคืนที่รับของแล้ว → คืนเฉพาะชิ้นดี · skuOf = หา SKU จากรหัส (กรณีรายการไม่มี sku_id) */
export function planReturns(cases: ReturnCase[], done: Set<string>, from: string, skuOf: (code: string | null) => string | null): ReturnPlanLine[] {
  const fromMs = Date.parse(from);
  const out: ReturnPlanLine[] = [];
  for (const c of cases) {
    if (c.deleted_at || !c.received_at || done.has(c.id)) continue;
    if (Date.parse(c.received_at) < fromMs) continue;
    for (const it of c.items) {
      const sku = it.sku_id ?? skuOf(it.sku_code);
      if (sku && it.ok > 0) out.push({ case_id: c.id, order_no: c.order_no, sku_id: sku, qty: it.ok, code: it.sku_code });
    }
  }
  return out;
}
