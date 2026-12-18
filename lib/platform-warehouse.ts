/**
 * คลังของแพลตฟอร์ม (Shopee ก่อน · Lazada/TikTok ใช้โครงเดียวกัน) — กติกา pure (มีเทสต์ lib/__tests__/platform-warehouse.test.ts)
 *   เจ้าของเลือก 2026-12-17 รอบ 1: แท็บ "คลัง Shopee" ในหน้าสต็อกขายออนไลน์ · ใบส่งของไปฝากคลังแพลตฟอร์ม
 *   ของที่ฝากคลังแพลตฟอร์มขายได้เฉพาะทางแพลตฟอร์มนั้น · แพลตฟอร์มเป็นคนแพ็คส่ง
 *   ใบส่งของ: ร่าง → ส่งแล้ว (คลังต้นทาง → ระหว่างทาง) → รับแล้ว (ระหว่างทาง → คลังแพลตฟอร์ม · ส่วนที่ขาดตัดออก)
 *   server: lib/platform-warehouse-server · API /api/online-stock/platform-wh · หน้าตา components/online-stock/platform-wh-view
 *   คู่มือ docs/platform-warehouse.md
 */
import { tr } from "@/lib/lang";

export type PlatformWhCode = "shopee" | "lazada" | "tiktok";
export type PlatformWhDef = {
  code: PlatformWhCode; label: string; label_en: string;
  /** รหัสคลังของที่ฝากอยู่ / ระหว่างทาง (แถวใน erp_playground_warehouses) */
  stock: string; transit: string;
  /** เปิดใช้แล้ว (มีคลังในฐานข้อมูลแล้ว) — เพิ่มร้านใหม่ = สร้างคลัง 2 แถว + เปิดตรงนี้ */
  enabled: boolean;
  /** ค่าในออเดอร์ที่แปลว่า "แพลตฟอร์มส่งจากคลังของตัวเอง" (เก็บตั้งแต่รอบ 1 · รอบ 2 ใช้ตัดคลังอัตโนมัติ) */
  fulfilledFlags: string[];
};

export const PLATFORM_WAREHOUSES: PlatformWhDef[] = [
  { code: "shopee", label: "Shopee", label_en: "Shopee", stock: "WH-SHOPEE", transit: "WH-SHOPEE-TRANSIT", enabled: true, fulfilledFlags: ["fulfilled_by_shopee"] },
  { code: "lazada", label: "Lazada", label_en: "Lazada", stock: "WH-LAZADA", transit: "WH-LAZADA-TRANSIT", enabled: false, fulfilledFlags: [] },
  { code: "tiktok", label: "TikTok", label_en: "TikTok", stock: "WH-TIKTOK", transit: "WH-TIKTOK-TRANSIT", enabled: false, fulfilledFlags: [] },
];
export const enabledPlatformWarehouses = () => PLATFORM_WAREHOUSES.filter((p) => p.enabled);
export const platformWhOf = (code: string | null | undefined): PlatformWhDef | null =>
  PLATFORM_WAREHOUSES.find((p) => p.code === code && p.enabled) ?? null;

/** คลังที่ส่งของออกไปฝากได้ (ของเราเอง) */
export const SHIP_FROM_WAREHOUSES = [
  { code: "WH-ONLINE", label: "คลังออนไลน์", label_en: "Online warehouse" },
  { code: "WH-FG", label: "คลังสินค้าสำเร็จ", label_en: "Finished goods warehouse" },
] as const;
export const isShipFrom = (code: unknown): code is string => SHIP_FROM_WAREHOUSES.some((w) => w.code === code);

export type ShipmentStatus = "draft" | "shipped" | "received" | "cancelled";
export const SHIPMENT_STATUSES: ShipmentStatus[] = ["draft", "shipped", "received", "cancelled"];
export const shipmentStatusLabel = (s: ShipmentStatus): string => ({
  draft: tr("กำลังเตรียม", "Preparing"),
  shipped: tr("ระหว่างทาง", "In transit"),
  received: tr("รับแล้ว", "Received"),
  cancelled: tr("ยกเลิก", "Cancelled"),
})[s];
/** โทนสีกลาง (lib/tone): ร่าง = ทั่วไป · ระหว่างทาง = ข้อมูล · รับแล้ว = เรียบร้อย · ยกเลิก = ด่วน */
export const SHIPMENT_STATUS_TONE: Record<ShipmentStatus, "neutral" | "info" | "success" | "danger"> = { draft: "neutral", shipped: "info", received: "success", cancelled: "danger" };

export type ShipmentAction = "edit" | "ship" | "receive" | "unreceive" | "cancel" | "delete" | "restore";
/** ทำอะไรได้บ้างในสถานะนี้ (ลบ = ลงถังขยะ เฉพาะร่าง/ยกเลิก) */
export function allowedActions(status: ShipmentStatus, deleted: boolean): ShipmentAction[] {
  if (deleted) return ["restore"];
  switch (status) {
    case "draft": return ["edit", "ship", "cancel", "delete"];
    case "shipped": return ["edit", "receive", "cancel"];
    case "received": return ["edit", "unreceive"];
    case "cancelled": return ["delete"];
  }
}
export const canDo = (status: ShipmentStatus, deleted: boolean, a: ShipmentAction) => allowedActions(status, deleted).includes(a);
/** ร่าง = แก้รายการได้ทั้งหมด · หลังส่งแล้ว = แก้ได้แค่เลขอ้างอิง/หมายเหตุ (ยอดสต็อกเดินไปแล้ว) */
export const linesEditable = (status: ShipmentStatus) => status === "draft";

export type ShipLineInput = { sku_id: string; qty: number; note?: string | null };
/** ตรวจรายการก่อนบันทึก: ต้องมี SKU · จำนวนเต็ม > 0 · SKU ซ้ำรวมเป็นบรรทัดเดียว */
export function cleanShipLines(raw: unknown): { lines: ShipLineInput[]; error: string | null } {
  if (!Array.isArray(raw)) return { lines: [], error: tr("ยังไม่มีรายการ", "No items yet") };
  const m = new Map<string, ShipLineInput>();
  for (const r of raw.slice(0, 2000)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const sku = typeof o.sku_id === "string" ? o.sku_id.trim() : "";
    const qty = Number(o.qty);
    if (!sku) continue;
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) return { lines: [], error: tr("จำนวนต้องเป็นเลขเต็มมากกว่า 0", "Quantity must be a whole number above 0") };
    const note = typeof o.note === "string" && o.note.trim() ? o.note.trim().slice(0, 300) : null;
    const cur = m.get(sku);
    if (cur) cur.qty += qty; else m.set(sku, { sku_id: sku, qty, note });
  }
  const lines = [...m.values()];
  return { lines, error: lines.length ? null : tr("ยังไม่มีรายการ", "No items yet") };
}

export type ReceiveLine = { id: string; qty: number; received: number };
/** ตรวจยอดที่แพลตฟอร์มรับ: 0..ที่ส่ง (รับเกินไม่ได้ — ถ้าเกินจริงให้ปรับยอดคลังแยก) · ไม่กรอก = รับครบ */
export function resolveReceive(lines: { id: string; qty: number }[], input: Record<string, unknown> | null | undefined): { lines: ReceiveLine[]; error: string | null } {
  const out: ReceiveLine[] = [];
  for (const l of lines) {
    const raw = input?.[l.id];
    const v = raw === undefined || raw === null || raw === "" ? l.qty : Number(raw);
    if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) return { lines: [], error: tr("ยอดรับต้องเป็นเลขเต็ม 0 ขึ้นไป", "Received quantity must be a whole number, 0 or more") };
    if (v > l.qty) return { lines: [], error: tr("ยอดรับเกินที่ส่งไม่ได้ — ถ้ามีของเกินจริงให้ปรับยอดคลังแยก", "Received can't exceed what was sent — adjust the warehouse separately for extra stock") };
    out.push({ id: l.id, qty: l.qty, received: v });
  }
  return { lines: out, error: null };
}
/** สรุปผลรับ: รับ X จาก Y · ขาด Z */
export function receiveSummary(lines: { qty: number; received_qty: number | null }[]) {
  const sent = lines.reduce((s, l) => s + l.qty, 0);
  const got = lines.reduce((s, l) => s + (l.received_qty ?? 0), 0);
  return { sent, got, short: Math.max(0, sent - got) };
}

/** แถวในแท็บคลังแพลตฟอร์ม (ต่อ SKU) */
export type PlatformWhRow = {
  sku_id: string; code: string; name: string | null; color: string | null; image_key: string | null; brand_id: string | null;
  /** คลังออนไลน์ของเรา */ online: number;
  /** คลังแพลตฟอร์ม */ stock: number;
  /** ระหว่างทาง */ transit: number;
  /** ขายที่แพลตฟอร์มส่งเอง (ช่วง window_days · นับจากป้ายในออเดอร์ — เริ่มนับตั้งแต่รอบ 1) */ sold: number;
};
export type PlatformWhView = "all" | "low" | "transit" | "empty";
export const platformWhViews = (): { key: PlatformWhView; label: string }[] => [
  { key: "all", label: tr("ทั้งหมด", "All") },
  { key: "low", label: tr("ใกล้หมด", "Running low") },
  { key: "transit", label: tr("มีของระหว่างทาง", "In transit") },
  { key: "empty", label: tr("หมดในคลัง", "Out in warehouse") },
];
/** พอขายกี่วัน (null = ยังไม่มียอดขายให้คิด) */
export function coverDays(r: Pick<PlatformWhRow, "stock" | "sold">, windowDays: number): number | null {
  const perDay = windowDays > 0 ? r.sold / windowDays : 0;
  if (perDay <= 0) return null;
  return Math.floor(r.stock / perDay);
}
export const PLATFORM_WH_LOW_DAYS = 14;
export function inPlatformWhView(v: PlatformWhView, r: PlatformWhRow, windowDays: number): boolean {
  if (v === "transit") return r.transit > 0;
  if (v === "empty") return r.stock <= 0;
  if (v === "low") { const c = coverDays(r, windowDays); return r.stock > 0 && c !== null && c < PLATFORM_WH_LOW_DAYS; }
  return true;
}

/** ป้ายผู้ส่งจากออเดอร์ (ช่อง fulfillment_flag ของ Shopee) → แพลตฟอร์มส่งเองไหม */
export function isPlatformFulfilled(platform: PlatformWhCode, flag: string | null | undefined): boolean {
  const def = PLATFORM_WAREHOUSES.find((p) => p.code === platform);
  return !!flag && !!def && def.fulfilledFlags.includes(flag.trim().toLowerCase());
}

/** ออร์เดอร์ "ส่งจากคลังแพลตฟอร์ม" (เช่น คลัง Shopee) = เราไม่ต้องแพ็ค/ส่ง (เจ้าของสั่ง 2026-12-17 แบบ A)
 *  ใช้กับ: คิวแพ็ค (ซ่อน + ปุ่ม "ส่งจากคลัง") · เตือนตอนยิง · ไม่นับเลยกำหนดส่ง · ไม่นับงานค้างงานพิเศษ · ไม่นับ "รอส่ง" คลังออนไลน์
 *  ตอนนี้มีแค่ Shopee ที่บอกค่า → ใน select พิมพ์ "wh_flag:raw->shopee->>fulfillment_flag" ตรง ๆ (ต่อสตริงแล้ว type ของ supabase พัง) แล้วส่งค่าเข้าตัวนี้ */
export const WH_FLAG_SELECT = "wh_flag:raw->shopee->>fulfillment_flag";
export function shipsFromPlatformWh(flag: string | null | undefined): boolean {
  if (!flag) return false;
  const f = flag.trim().toLowerCase();
  return PLATFORM_WAREHOUSES.some((p) => p.fulfilledFlags.includes(f));
}
/** ตัวกรอง PostgREST (.or) "ไม่ใช่ใบส่งจากคลังแพลตฟอร์ม" — ใช้กับนับเลยกำหนดส่ง/ต้องส่งวันนี้ในฐานข้อมูล */
export const NOT_PLATFORM_WH_OR = (() => {
  const flags = PLATFORM_WAREHOUSES.flatMap((p) => p.fulfilledFlags);
  return `raw->shopee->>fulfillment_flag.is.null,raw->shopee->>fulfillment_flag.not.in.(${flags.join(",")})`;
})();
/** ป้ายบนการ์ด: "ส่งจากคลัง Shopee" */
export function platformWhShipLabel(flag: string | null | undefined): { th: string; en: string } | null {
  if (!flag) return null;
  const f = flag.trim().toLowerCase();
  const def = PLATFORM_WAREHOUSES.find((p) => p.fulfilledFlags.includes(f));
  return def ? { th: `ส่งจากคลัง ${def.label}`, en: `Ships from ${def.label_en} warehouse` } : null;
}
/** ตัวกรอง PostgREST (ใส่ใน .or คู่กับเงื่อนไขอื่น) "เป็นใบส่งจากคลังแพลตฟอร์ม" — แท็บรอโอนในศูนย์ออเดอร์ (2026-12-18) */
export const PLATFORM_WH_FLAG_IN = `raw->shopee->>fulfillment_flag.in.(${PLATFORM_WAREHOUSES.flatMap((p) => p.fulfilledFlags).join(",")})`;
/** ป้ายช่องทางของใบที่คลังแพลตฟอร์มส่งเอง: "Shopee Warehouse" (ชื่อเดียวทั้งไทย/อังกฤษ · เจ้าของเลือก 2026-12-18 แบบ Zort) · ไม่ใช่ = null (ใช้ชื่อแพลตฟอร์มเดิม) */
export function platformWhChannelLabel(flag: string | null | undefined): string | null {
  if (!flag) return null;
  const f = flag.trim().toLowerCase();
  const def = PLATFORM_WAREHOUSES.find((p) => p.fulfilledFlags.includes(f));
  return def ? `${def.label_en} Warehouse` : null;
}

// ───────── รอบ 2: ตัดคลังแพลตฟอร์มตามออเดอร์ที่แพลตฟอร์มส่งเอง (เจ้าของสั่ง 2026-12-17 "เริ่มรอบ 2") ─────────
/** อ้างอิงในประวัติสต๊อก — reference_id = platform_orders.id · ตัด = out จากคลังแพลตฟอร์ม · คืน (ยกเลิก) = in */
export const REF_PLATFORM_SALE = "platform_wh_sale";
export type SaleOrder = { platform_status: string | null; flag: string | null; ordered_at: string | null };
/**
 * ออเดอร์นี้ควรตัดคลังแพลตฟอร์มไหม → "deduct" ตัดตามรายการ · "zero" คืนให้หมด (ยกเลิก) · "keep" ไม่แตะ (คงที่เคยตัดไว้)
 *   ปิดอยู่ (from ว่าง) = keep ทุกใบ (ปิดแล้วไม่ย้อนของเก่า) · ยกเลิก = zero (เฉพาะใบที่เคยตัด ใบอื่นไม่มีอะไรให้คืน)
 *   ตัดเมื่อ: ป้าย = แพลตฟอร์มส่งเอง + สั่งตั้งแต่วันเริ่มตัด + จ่ายเงินแล้ว (ไม่ใช่ UNPAID) · ย้ายวันเริ่มตัดไปข้างหน้า = ไม่ย้อนใบที่ตัดไปแล้ว
 */
export function saleIntent(def: PlatformWhDef, o: SaleOrder, from: string | null): "deduct" | "zero" | "keep" {
  if (!from) return "keep";
  const st = String(o.platform_status ?? "").toUpperCase();
  if (st === "CANCELLED") return "zero";
  if (!o.flag || !def.fulfilledFlags.includes(o.flag)) return "keep";
  if (!o.ordered_at || new Date(o.ordered_at).getTime() < new Date(from).getTime()) return "keep";
  if (st === "UNPAID" || st === "") return "keep";
  return "deduct";
}
/** ยอดที่ควรตัด vs ที่ตัดไปแล้ว (ต่อ SKU) → ต้องลงเพิ่ม: delta > 0 = ตัดเพิ่ม · < 0 = คืน */
export function saleMoves(intent: "deduct" | "zero" | "keep", want: Map<string, number>, posted: Map<string, number>): { sku_id: string; delta: number }[] {
  if (intent === "keep") return [];
  const target = intent === "zero" ? new Map<string, number>() : want;
  const ids = new Set([...target.keys(), ...posted.keys()]);
  const out: { sku_id: string; delta: number }[] = [];
  for (const id of ids) { const d = (target.get(id) ?? 0) - (posted.get(id) ?? 0); if (d) out.push({ sku_id: id, delta: d }); }
  return out;
}

// ───────── รอบ 3: เทียบยอดกับแพลตฟอร์ม + แนะนำส่งเติม (เจ้าของเลือก 2026-12-17: แหล่งยอด C + ข้อเสนอ 1-4) ─────────
/** ยอดที่แพลตฟอร์มบอก (ภาพถ่ายล่าสุด) — source api = ดึงตรง · file = อัปโหลดไฟล์ Seller Center */
export type PlatformSnapshot = {
  at: string; source: "api" | "file"; file_name?: string | null; actor?: string | null;
  rows: { sku_id: string; code: string; qty: number }[];
  /** SKU ที่อยากรู้แต่หาในร้านไม่เจอ / รหัสในไฟล์ที่ไม่รู้จัก */ missing: string[];
  errors: string[];
  /** วันที่ (เวลาไทย) ที่ส่งแจ้งเตือนยอดไม่ตรงไปแล้ว — กันเตือนซ้ำวันละ 2 รอบ */ notified_date?: string | null;
};
export type ReconcileRow = { sku_id: string; code: string; ours: number; platform: number | null; diff: number | null };
/** เทียบยอดในระบบ (คลังแพลตฟอร์ม) กับภาพถ่ายของแพลตฟอร์ม · diff = แพลตฟอร์ม − ระบบ · SKU ที่ไม่อยู่ในภาพถ่าย = platform null (ไม่รู้ ไม่นับว่าต่าง) */
export function reconcileRows(ours: { sku_id: string; code: string; stock: number }[], snap: PlatformSnapshot | null): ReconcileRow[] {
  const plat = new Map((snap?.rows ?? []).map((r) => [r.sku_id, r]));
  const out = new Map<string, ReconcileRow>();
  for (const o of ours) { const p = plat.get(o.sku_id); out.set(o.sku_id, { sku_id: o.sku_id, code: o.code, ours: o.stock, platform: p ? p.qty : null, diff: p ? p.qty - o.stock : null }); }
  for (const p of plat.values()) if (!out.has(p.sku_id)) out.set(p.sku_id, { sku_id: p.sku_id, code: p.code, ours: 0, platform: p.qty, diff: p.qty });
  return [...out.values()].sort((a, b) => Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0) || a.code.localeCompare(b.code));
}
export const mismatchCount = (rows: ReconcileRow[]) => rows.filter((r) => r.diff !== null && r.diff !== 0).length;

export const REFILL_DEFAULT_DAYS = 30;
/**
 * แนะนำส่งเติม: ขาย/วัน × วันที่อยากให้พอ − (คลังแพลตฟอร์ม + ระหว่างทาง) ปัดขึ้น · ไม่ติดลบ
 *   can = ส่งได้จริงเท่าที่คลังเรา (ออนไลน์) มี · short = ขาดอีกเท่าไร
 */
export function refillSuggest(r: { sold: number; stock: number; transit: number; online: number }, targetDays: number, windowDays: number): { rate: number; need: number; can: number; short: number } {
  const rate = windowDays > 0 ? r.sold / windowDays : 0;
  const need = Math.max(0, Math.ceil(rate * Math.max(0, targetDays) - (Math.max(0, r.stock) + Math.max(0, r.transit)) - 1e-9));
  const can = Math.min(need, Math.max(0, Math.floor(r.online)));
  return { rate, need, can, short: need - can };
}

/** เดาคอลัมน์ในไฟล์ Seller Center: รหัส SKU (ตัวเลือก ก่อน ตัวหลัก) + จำนวนที่อยู่คลัง Shopee */
export function guessFileColumns(headers: string[]): { sku: string | null; qty: string | null } {
  const h = headers.map((x) => ({ x, l: x.toLowerCase() }));
  const sku = h.find((c) => /sku/.test(c.l) && /(ตัวเลือก|model|variation|seller sku|รหัสสินค้าย่อย)/.test(c.l))
    ?? h.find((c) => /sku/.test(c.l) && !/(parent|หลัก|main)/.test(c.l)) ?? h.find((c) => /(รหัสสินค้า|product code)/.test(c.l));
  const qty = h.find((c) => /(พร้อมขาย|sellable|available)/.test(c.l))
    ?? h.find((c) => /(คงเหลือ|คงคลัง|on.?hand|stock|สต็อก|สต๊อก)/.test(c.l)) ?? h.find((c) => /(จำนวน|qty|quantity)/.test(c.l));
  return { sku: sku?.x ?? null, qty: qty?.x ?? null };
}
/** แถวในไฟล์ → [{code, qty}] (รหัสซ้ำ = รวม · จำนวนไม่ใช่ตัวเลข = ข้าม) */
export function fileStockRows(rows: Record<string, string>[], skuCol: string, qtyCol: string): { code: string; qty: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const code = String(r[skuCol] ?? "").trim(); const q = Number(String(r[qtyCol] ?? "").replace(/,/g, "").trim());
    if (!code || !Number.isFinite(q)) continue;
    m.set(code, (m.get(code) ?? 0) + Math.max(0, Math.round(q)));
  }
  return [...m].map(([code, qty]) => ({ code, qty }));
}
