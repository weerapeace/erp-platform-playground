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
 * ไม่ตัด: ออเดอร์ส่งจากคลัง Shopee (wh_flag) — ตัดที่คลัง Shopee แล้ว (lib/platform-warehouse-server) · 2026-12-17
 */
import { shipsFromPlatformWh } from "@/lib/platform-warehouse";
import { reconcileOut, type SwapMove } from "@/lib/order-swap";

export const LEDGER_SETTINGS_KEY = "online_stock_ledger";
export const REF_SHIP = "online_ship";        // ตัดตอนส่ง (reference_id = platform_orders.id)
export const REF_RETURN = "online_return";    // คืนตอนรับคืน (reference_id = after_sales_cases.id)
export const REF_LEGACY = "platform_order";   // ทางเดิม (ยืนยันในศูนย์ออเดอร์)
export const REF_SWAP = "online_swap";        // ส่งสินค้าตัวใหม่ให้หลังการขาย (reference_id = after_sales_cases.id · lib/order-swap)

export type LedgerSettings = { enabled: boolean; from: string | null; returns: boolean; inflight: string[]; updated_at: string | null; updated_by: string | null };
export function normalizeLedgerSettings(raw: unknown): LedgerSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const from = typeof o.from === "string" && !Number.isNaN(Date.parse(o.from)) ? o.from : null;
  const inflight = Array.isArray(o.inflight) ? o.inflight.filter((x): x is string => typeof x === "string") : [];
  return { enabled: o.enabled === true && !!from, from, returns: o.returns !== false, inflight, updated_at: typeof o.updated_at === "string" ? o.updated_at : null, updated_by: typeof o.updated_by === "string" ? o.updated_by : null };
}

export type ShipOrder = { id: string; order_no: string | null; status: string; source: string | null; stock_deducted: boolean | null; ordered_at: string | null; packed_at: string | null;
  /** ใครส่ง (Shopee fulfillment_flag) — ส่งจากคลัง Shopee = ของออกจากคลัง Shopee (ตัดที่คลัง Shopee แล้ว · lib/platform-warehouse) ไม่ตัดคลังออนไลน์ซ้ำ */
  wh_flag?: string | null };

/** ของของออเดอร์นี้ยังอยู่บนชั้นตอนเปิดตัดอัตโนมัติไหม (= ต้องตัดตอนส่ง) */
export function leftShelfAfter(o: Pick<ShipOrder, "id" | "ordered_at" | "packed_at">, fromMs: number, inflight: Set<string>): boolean {
  if (inflight.has(o.id)) return true;
  const ord = Date.parse(o.ordered_at ?? ""); if (Number.isFinite(ord) && ord >= fromMs) return true;
  const pk = Date.parse(o.packed_at ?? ""); return Number.isFinite(pk) && pk >= fromMs;
}
/**
 * ออเดอร์ค้างตอนเปิด (ยังไม่ส่ง · ไม่ใช่จากเมล) — จดไว้ให้ตัดตอนส่งภายหลัง
 * รวม "แพ็กแล้ว" ด้วย (แก้ 2026-12-16): สต๊อกกลาง = คลังออนไลน์ − รอส่ง (นับแพ็กแล้ว) และยอดตั้งต้น = ยอดร้าน + รอส่ง
 *   → ของที่แพ็กไว้ยังอยู่ในยอดคลัง ต้องตัดตอนส่ง ไม่งั้นส่งแล้วสต๊อกกลางเด้งขึ้นเท่าจำนวนนั้น
 */
export const INFLIGHT_STATUSES = ["new", "confirmed", "packed"];
export const isInflightAtEnable = (o: Pick<ShipOrder, "status" | "source" | "packed_at">) =>
  INFLIGHT_STATUSES.includes(o.status) && (o.source ?? "") !== "email";
export type ShipItem = { order_id: string; sku_id: string | null; qty: number; code: string | null };

export type ShipPlanLine = { order_id: string; order_no: string | null; sku_id: string; qty: number; code: string | null };
export type ShipPlan = { lines: ShipPlanLine[]; orders: number; skipped: { reason: string; order_no: string | null; code: string | null }[] };

/**
 * ออเดอร์ไหน/รายการไหนต้องตัด
 * @param done    ออเดอร์ที่ตัดครบแล้วทั้งใบ (ทางเดิม REF_LEGACY · หรือผู้เรียกที่ไม่ส่ง doneLines)
 * @param counted SKU ที่มีแถวยอดในคลังออนไลน์แล้ว (นับแล้ว) — ยังไม่นับ = ข้าม (บอกว่าข้าม)
 * @param doneLines ออเดอร์ → SKU ที่ตัดไปแล้ว (REF_SHIP) · ตัดต่อเฉพาะ SKU ที่ยังไม่ตัด (รอบก่อนพังกลางใบ = ไม่ค้างตลอดไป)
 *   SKU ที่ตัดไปแล้วไม่อยู่ในใบตอนนี้ (จับคู่ใหม่หลังตัด) = ข้ามทั้งใบให้ตรวจเอง (กันตัดซ้ำคนละ SKU)
 * รายการ SKU เดียวกันในใบเดียวกันรวมเป็นบรรทัดเดียว
 */
export function planShipDeductions(orders: ShipOrder[], items: ShipItem[], done: Set<string>, counted: Set<string>, from: string, inflight: Set<string> = new Set(), doneLines: Map<string, Set<string>> = new Map()): ShipPlan {
  const fromMs = Date.parse(from);
  const byOrder = new Map<string, ShipItem[]>();
  for (const it of items) (byOrder.get(it.order_id) ?? byOrder.set(it.order_id, []).get(it.order_id)!).push(it);
  const lines: ShipPlanLine[] = []; const skipped: ShipPlan["skipped"] = []; let n = 0;
  for (const o of orders) {
    if (o.status !== "shipped") continue;
    if ((o.source ?? "") === "email") continue;
    if (shipsFromPlatformWh(o.wh_flag)) continue;   // ส่งจากคลัง Shopee = ไม่ตัดคลังออนไลน์ (กันตัดซ้ำ · เจ้าของสั่ง 2026-12-17)
    if (o.stock_deducted) continue;
    if (done.has(o.id)) continue;
    if (!leftShelfAfter(o, fromMs, inflight)) continue;
    const its = byOrder.get(o.id) ?? [];
    const posted = doneLines.get(o.id);
    if (posted?.size) {
      const inOrder = new Set(its.map((it) => it.sku_id).filter(Boolean));
      if ([...posted].some((sid) => !inOrder.has(sid))) { skipped.push({ reason: "จับคู่ SKU เปลี่ยนหลังตัดไปแล้ว — ตรวจเอง", order_no: o.order_no, code: null }); continue; }
    }
    const agg = new Map<string, ShipPlanLine>();
    for (const it of its) {
      if (!it.sku_id) { skipped.push({ reason: "จับคู่ SKU ไม่ได้", order_no: o.order_no, code: it.code }); continue; }
      if (posted?.has(it.sku_id)) continue;
      if (!counted.has(it.sku_id)) { skipped.push({ reason: "SKU นี้ยังไม่ได้นับในคลังออนไลน์", order_no: o.order_no, code: it.code }); continue; }
      if (!(it.qty > 0)) continue;
      const cur = agg.get(it.sku_id);
      if (cur) cur.qty += it.qty; else agg.set(it.sku_id, { order_id: o.id, order_no: o.order_no, sku_id: it.sku_id, qty: it.qty, code: it.code });
    }
    if (agg.size) { lines.push(...agg.values()); n++; }
  }
  return { lines, orders: n, skipped };
}

/** ใบงานที่ส่งสินค้าตัวใหม่ให้ลูกค้าหลังการขาย · want = ของที่ควรออกจากคลังตอนนี้ (ยังไม่ส่ง = ว่าง) · hold = ข้อมูลขัดกัน/ยังไม่ครบ อย่าแตะ */
export type SwapCase = { case_id: string; order_no: string | null; shipped_at: string | null; hold: boolean; want: SwapMove[] };
export type SwapPlanLine = { case_id: string; order_no: string | null; sku_id: string; /** + = ตัดเพิ่ม · − = คืนที่ตัดเกิน */ delta: number };
/**
 * แผนตัดสต๊อกของที่ส่งแทนหลังการขาย — เทียบ "ควรออก" กับ "ลงสมุดไปแล้ว" ต่อใบงาน → รันซ้ำไม่ตัดซ้ำ · แก้ตัว/ย้อนสถานะ = ปรับส่วนต่าง
 * ยังไม่เคยลงสมุด + ส่งก่อนเปิดระบบ = ไม่ย้อนตัด · SKU ยังไม่นับในคลังออนไลน์ = ข้ามทั้งใบ (บอกเหตุผล)
 */
export function planSwapMoves(cases: SwapCase[], posted: Map<string, Map<string, number>>, counted: Set<string>, from: string): { lines: SwapPlanLine[]; skipped: ShipPlan["skipped"] } {
  const fromMs = Date.parse(from), lines: SwapPlanLine[] = [], skipped: ShipPlan["skipped"] = [];
  for (const c of cases) {
    const done = posted.get(c.case_id) ?? new Map<string, number>();
    if (!done.size && !(Date.parse(c.shipped_at ?? "") >= fromMs)) continue;
    if (c.hold) { skipped.push({ reason: "เปลี่ยนสินค้า: ข้อมูลไม่ตรงกันหรือยังไม่ครบ — ตรวจในศูนย์ออเดอร์", order_no: c.order_no, code: null }); continue; }
    const moves = reconcileOut(c.want, done);
    if (moves.some((m) => m.delta > 0 && !counted.has(m.sku_id))) { skipped.push({ reason: "เปลี่ยนสินค้า: SKU ตัวใหม่ยังไม่ได้นับในคลังออนไลน์", order_no: c.order_no, code: null }); continue; }
    lines.push(...moves.map((m) => ({ case_id: c.case_id, order_no: c.order_no, ...m })));
  }
  return { lines, skipped };
}

export type ReturnCase = { id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; /** คืนเพื่อเปลี่ยนสินค้า = เข้าสต๊อกเฉพาะตอนกด "รับเข้าสต๊อก" เท่านั้น (เจ้าของเลือก 2026-12-25) */ manual_only?: boolean; items: { sku_id: string | null; sku_code: string | null; ok: number }[] };
export type ReturnPlanLine = { case_id: string; order_no: string | null; sku_id: string; qty: number; code: string | null };

/** เรื่องรับคืนที่รับของแล้ว → คืนเฉพาะชิ้นดี · skuOf = หา SKU จากรหัส (กรณีรายการไม่มี sku_id) */
export function planReturns(cases: ReturnCase[], done: Set<string>, from: string, skuOf: (code: string | null) => string | null): ReturnPlanLine[] {
  const fromMs = Date.parse(from);
  const out: ReturnPlanLine[] = [];
  for (const c of cases) {
    if (c.deleted_at || !c.received_at || c.manual_only || done.has(c.id)) continue;
    if (Date.parse(c.received_at) < fromMs) continue;
    for (const it of c.items) {
      const sku = it.sku_id ?? skuOf(it.sku_code);
      if (sku && it.ok > 0) out.push({ case_id: c.id, order_no: c.order_no, sku_id: sku, qty: it.ok, code: it.sku_code });
    }
  }
  return out;
}
