/**
 * แนะนำสั่งซื้อ / สั่งผลิตจากยอดขาย (/master/reorder) — กติกาล้วน ๆ (ใช้ทั้ง server/หน้าเว็บ · เทสต์ lib/__tests__/reorder.test.ts)
 * เจ้าของเลือก 2026-12-01 (widget ข้อ D เทียบ BigSeller): แบบ A หน้าใหม่ + ข้อ 1 ตั้งระยะรอของ/กันเหลือรายรุ่น
 *   · 2 จำว่ารุ่นไหนผลิตเอง/ซื้อ · 3 ติ๊กหลายตัว → ใบขอซื้อ/ใบสั่งผลิต (ป๊อปกลาง) · 4 นับใบสั่งผลิตร่างเป็นของกำลังมา · 6 ปัดจำนวนขั้นต่ำ
 *
 * สูตร (ขาย 30 วัน + รอส่ง มาจากหน้าสต็อกขายออนไลน์ · ยอดคงเหลือ = กติกาเดียวกับหน้าสินค้าจมทุน shopStockQty):
 *   ขาย/วัน      = ขาย 30 วัน ÷ 30
 *   เหลือใช้ได้   = ยอดบนร้าน (Shopee → TikTok → LINE → Lazada) − รอส่ง
 *                  ⚠️ ไม่ใช้ "ค่ามากสุดของทุกร้าน" — ร้านโชว์ไม่ตรงกันมาก (เช่น Shopee 0 แต่ LINE 458) ค่ามากสุดจะซ่อนของที่หมดบนร้านหลัก
 *   พอขายอีก     = เหลือใช้ได้ ÷ ขาย/วัน
 *   ต้องสั่งเมื่อ   (เหลือใช้ได้ + กำลังมา) ≤ ขาย/วัน × (รอของ + กันเหลือ)
 *   ควรสั่ง      = ขาย/วัน × (รอของ + สั่งให้พอขาย) − (เหลือใช้ได้ + กำลังมา) → ปัดขึ้น → ปัดเป็นทวีคูณของจำนวนขั้นต่ำ (ถ้าตั้ง)
 *
 * ➕ 2026-12-05 (สเปกช่องทางขาย ข้อ 1.1 · เจ้าของเลือกข้อเสนอ 2, 3, 4) — demandRate / fillQty:
 *   ขาย/วัน ตอนมีของ = ขาย ÷ (วันในช่วง − วันที่ของหมด) เมื่อมีประวัติสต๊อกรายวันพอ (≥ 7 วัน) · ไม่พอ = ÷ วันในช่วงเหมือนเดิม
 *   ขายเร่งขึ้น: 14 วันล่าสุดขาย/วัน ≥ 1.2 เท่าของทั้งช่วง → ถ่วง 14 วันล่าสุดครึ่งหนึ่ง (ขายตกไม่ลด — กันของขาด)
 *   ข้อมูลน้อย (ขายรวม < 3 ชิ้น) → ไม่แนะนำจำนวน · ตัวคูณเทศกาลใส่ตอนกดสั่ง (fillQty)
 *
 * ➕ 2026-12-05 (แดชบอร์ด v2 · เจ้าของเลือกข้อเสนอ 1, 2): ผลิตเอง/ซื้อ "เดาจากแบรนด์" (rules.brands) — ใช้เมื่อรุ่นนั้นไม่ได้ตั้งเอง ไม่มีสูตรผลิต ไม่มีร้านที่ซื้อ
 *   · ใบสั่งซื้อตรง (PO ที่ไม่ได้มาจากใบขอซื้อ) ที่ยังไม่รับครบ = ของกำลังมา (incoming_po) · ใบ PO/PR ที่เปิดอยู่ส่งไปโชว์ป้าย "สั่งซื้ออยู่"
 */

export const REORDER_PATH = "/master/reorder";
export const REORDER_RULES_KEY = "reorder_rules";
export const DAYS_MAX = 365;
export const MOQ_MAX = 100_000;

export type SupplyMode = "make" | "buy";
export const MODE_LABEL: Record<SupplyMode, string> = { make: "ผลิต", buy: "ซื้อ" };

export type ReorderDefaults = { lead: number; safety: number; cover: number };
export type ParentRule = { lead?: number; safety?: number; moq?: number; mode?: SupplyMode };
/** brands = ผลิตเอง/ซื้อ เดาจากแบรนด์ (brand_id → mode) · ตั้งรายรุ่นชนะเสมอ */
export type ReorderRules = { default: ReorderDefaults; parents: Record<string, ParentRule>; brands: Record<string, SupplyMode> };
export const DEFAULT_RULES: ReorderDefaults = { lead: 14, safety: 7, cover: 30 };

const int = (v: unknown, lo: number, hi: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

/** ค่าที่อ่านจาก ui_config → กติกาที่ใช้ได้ (ผิดรูป = ค่าเริ่ม · ค่าแปลกตัดทิ้ง) */
export function normalizeReorderRules(raw: unknown): ReorderRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const d = o.default && typeof o.default === "object" ? o.default as Record<string, unknown> : {};
  const def: ReorderDefaults = {
    lead: int(d.lead, 1, DAYS_MAX) ?? DEFAULT_RULES.lead,
    safety: int(d.safety, 0, DAYS_MAX) ?? DEFAULT_RULES.safety,
    cover: int(d.cover, 1, DAYS_MAX) ?? DEFAULT_RULES.cover,
  };
  const parents: Record<string, ParentRule> = {};
  const p = o.parents && typeof o.parents === "object" && !Array.isArray(o.parents) ? o.parents as Record<string, unknown> : {};
  for (const [k, v] of Object.entries(p)) {
    const r = cleanParentRule(v);
    if (k && r) parents[k] = r;
  }
  const brands: Record<string, SupplyMode> = {};
  const b = o.brands && typeof o.brands === "object" && !Array.isArray(o.brands) ? o.brands as Record<string, unknown> : {};
  for (const [k, v] of Object.entries(b)) if (k && (v === "make" || v === "buy")) brands[k] = v;
  return { default: def, parents, brands };
}

/** ค่ารายรุ่นที่ใช้ได้ (ไม่มีอะไรเลย = null) */
export function cleanParentRule(v: unknown): ParentRule | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const r: ParentRule = {};
  const lead = int(o.lead, 1, DAYS_MAX); if (lead != null) r.lead = lead;
  const safety = int(o.safety, 0, DAYS_MAX); if (safety != null) r.safety = safety;
  const moq = int(o.moq, 1, MOQ_MAX); if (moq != null && moq > 1) r.moq = moq;
  if (o.mode === "make" || o.mode === "buy") r.mode = o.mode;
  return Object.keys(r).length ? r : null;
}

/** ตั้งค่ารายรุ่น (null = ลบกลับไปใช้ค่าเริ่ม) — คืนกติกาใหม่ ไม่แก้ของเดิม */
export function setParentRule(rules: ReorderRules, parentId: string, rule: ParentRule | null): ReorderRules {
  const parents = { ...rules.parents };
  const r = rule ? cleanParentRule(rule) : null;
  if (r) parents[parentId] = r; else delete parents[parentId];
  return { default: { ...rules.default }, parents, brands: { ...rules.brands } };
}

/** ตั้งผลิตเอง/ซื้อ ของทั้งแบรนด์ (null = ลบ ไม่เดา) — คืนกติกาใหม่ ไม่แก้ของเดิม */
export function setBrandMode(rules: ReorderRules, brandId: string, mode: SupplyMode | null): ReorderRules {
  const brands = { ...rules.brands };
  if (mode === "make" || mode === "buy") brands[brandId] = mode; else delete brands[brandId];
  return { default: { ...rules.default }, parents: { ...rules.parents }, brands };
}

export function setDefaults(rules: ReorderRules, d: Partial<ReorderDefaults>): ReorderRules {
  return normalizeReorderRules({ default: { ...rules.default, ...d }, parents: rules.parents, brands: rules.brands });
}

export type ModeFrom = "rule" | "bom" | "supplier" | "brand";
export const MODE_FROM_LABEL: Record<ModeFrom, string> = { rule: "ตั้งเองรายรุ่น", bom: "มีสูตรผลิต", supplier: "มีร้านที่ซื้อ", brand: "เดาจากแบรนด์" };

/** ผลิตเอง/ซื้อ: ตั้งเองรายรุ่น → มีสูตรผลิต = ผลิต → มีร้านที่ซื้อ = ซื้อ → เดาจากแบรนด์ → ไม่รู้ (null) */
export function supplyModeOf(x: { ruleMode?: SupplyMode; hasBom: boolean; hasSupplier: boolean; brandMode?: SupplyMode | null }): { mode: SupplyMode | null; from: ModeFrom | null } {
  if (x.ruleMode) return { mode: x.ruleMode, from: "rule" };
  if (x.hasBom) return { mode: "make", from: "bom" };
  if (x.hasSupplier) return { mode: "buy", from: "supplier" };
  if (x.brandMode === "make" || x.brandMode === "buy") return { mode: x.brandMode, from: "brand" };
  return { mode: null, from: null };
}

/** ขายรวมต่ำกว่านี้ = ข้อมูลน้อย แนะนำไม่ได้ */
export const MIN_SOLD_FOR_SUGGEST = 3;
/** ช่วงล่าสุดที่ใช้ดูว่าขายเร่งขึ้นไหม */
export const RECENT_DAYS = 14;
/** ล่าสุดขายเร็วกว่าทั้งช่วงตั้งแต่กี่เท่า ถึงนับว่าเร่งขึ้น */
export const ACCEL_RATIO = 1.2;
/** ต้องมีประวัติสต๊อกรายวันอย่างน้อยกี่วัน ถึงหักวันของหมด */
export const MIN_SNAP_DAYS = 7;
/** ตัวคูณเทศกาลที่ยอมให้ใส่ */
export const FESTIVAL_MAX = 5;

export type DemandInput = {
  sold: number; windowDays: number;
  /** ขายใน RECENT_DAYS วันล่าสุด (ไม่รู้ = ไม่ดูเร่งขึ้น) */
  soldRecent?: number | null;
  /** จำนวนวันในช่วงที่มีประวัติสต๊อก + วันที่ของหมด (sku_stock_daily) */
  snapDays?: number | null; outDays?: number | null;
};
export type Demand = {
  perDay: number; basePerDay: number; recentPerDay: number | null; accel: boolean;
  /** วันที่ใช้หาร (หักวันของหมดแล้ว) · null = ยังไม่หัก (ประวัติสต๊อกยังไม่พอ) */
  inStockDays: number | null; outDays: number | null; lowData: boolean;
};

/** ขายต่อวันที่ใช้แนะนำ — กติกาเดียวทั้งหน้าแนะนำสั่ง / การ์ดแดชบอร์ด / ปุ่มสั่งผลิต */
export function demandRate(x: DemandInput): Demand {
  const sold = Math.max(0, Number(x.sold) || 0);
  const win = Math.max(1, x.windowDays);
  const snap = x.snapDays ?? 0;
  const out = x.outDays != null && snap >= MIN_SNAP_DAYS ? Math.min(Math.max(0, Math.round(x.outDays)), win - 1) : null;
  const inStockDays = out != null ? win - out : null;
  const basePerDay = sold / (inStockDays ?? win);
  const recentPerDay = x.soldRecent != null ? Math.max(0, x.soldRecent) / RECENT_DAYS : null;
  const accel = recentPerDay != null && basePerDay > 0 && recentPerDay >= basePerDay * ACCEL_RATIO;
  const perDay = accel ? (basePerDay + (recentPerDay as number)) / 2 : basePerDay;
  return { perDay, basePerDay, recentPerDay, accel, inStockDays, outDays: out, lowData: sold < MIN_SOLD_FOR_SUGGEST };
}

/** จำนวนที่ควรผลิต/สั่งตอนกดเอง (ไม่ต้องรอถึงจุดสั่ง) = ขาย/วัน × ตัวคูณเทศกาล × (รอของ + พอขาย) − เหลือ − กำลังมา → ปัดขึ้น → ทวีคูณขั้นต่ำ */
export function fillQty(x: { perDay: number; festival?: number | null; lead: number; cover: number; available: number | null; incoming: number; moq?: number | null }): number {
  const f = x.festival && x.festival > 0 ? Math.min(x.festival, FESTIVAL_MAX) : 1;
  let q = Math.max(0, Math.ceil(x.perDay * f * (x.lead + x.cover) - Math.max(0, x.available ?? 0) - Math.max(0, x.incoming) - 1e-9));
  const moq = x.moq && x.moq > 1 ? x.moq : null;
  if (moq && q > 0) q = Math.ceil(q / moq) * moq;
  return q;
}

export type ReorderStatus = "out" | "before_arrival" | "order_now" | "ok" | "unknown";
export const STATUS_META: Record<ReorderStatus, { label: string; tone: "danger" | "warning" | "success" | "muted"; hint: string }> = {
  out: { label: "หมดแล้ว", tone: "danger", hint: "ขายอยู่แต่ของบนร้านหมด" },
  before_arrival: { label: "หมดก่อนของมา", tone: "danger", hint: "ของที่เหลือหมดก่อนระยะรอของ — สั่งตอนนี้ก็ขาดช่วง" },
  order_now: { label: "ควรสั่งวันนี้", tone: "warning", hint: "ถึงจุดสั่ง (รอของ + กันเหลือ) แล้ว" },
  ok: { label: "ยังพอ", tone: "success", hint: "ของที่มี + กำลังมา พอขายเกินจุดสั่ง" },
  unknown: { label: "ไม่รู้สต๊อก", tone: "muted", hint: "ร้านไม่ส่งตัวเลขคงเหลือ หรือไม่อยู่บนร้าน" },
};

export type ReorderCalc = {
  perDay: number; available: number | null; incoming: number; coverDays: number | null;
  reorderPoint: number; suggest: number; status: ReorderStatus; lead: number; safety: number; cover: number; moq: number | null;
};

/** คิดของ 1 SKU */
export function calcReorder(x: {
  sold: number; windowDays: number; stockRef: number | null; pending: number; incoming: number;
  lead: number; safety: number; cover: number; moq?: number | null;
  /** ขาย/วันที่คิดแล้ว (demandRate) · ไม่ส่ง = ขาย ÷ วัน */
  perDay?: number;
}): ReorderCalc {
  const perDay = x.perDay != null ? Math.max(0, x.perDay) : x.windowDays > 0 ? Math.max(0, x.sold) / x.windowDays : 0;
  const available = x.stockRef == null ? null : Math.max(0, x.stockRef - x.pending);
  const have = (available ?? 0) + Math.max(0, x.incoming);
  const reorderPoint = perDay * (x.lead + x.safety);
  const coverDays = available != null && perDay > 0 ? available / perDay : null;
  let suggest = 0;
  if (perDay > 0 && have <= reorderPoint) {
    suggest = Math.max(0, Math.ceil(perDay * (x.lead + x.cover) - have - 1e-9));
    const moq = x.moq && x.moq > 1 ? x.moq : null;
    if (moq && suggest > 0) suggest = Math.ceil(suggest / moq) * moq;
  }
  let status: ReorderStatus;
  if (available == null) status = "unknown";
  else if (available <= 0) status = "out";
  else if (perDay > 0 && coverDays != null && coverDays <= x.lead && have <= reorderPoint) status = "before_arrival";
  else if (perDay > 0 && have <= reorderPoint) status = "order_now";
  else status = "ok";
  return { perDay, available, incoming: Math.max(0, x.incoming), coverDays, reorderPoint, suggest, status, lead: x.lead, safety: x.safety, cover: x.cover, moq: x.moq && x.moq > 1 ? x.moq : null };
}

/** แถวของหน้า */
export type ReorderRow = {
  sku_id: string; code: string; name: string | null; color: string | null;
  parent_id: string | null; parent_code: string | null; brand_id: string | null; image_key: string | null;
  sold: number; pending: number; stock_ref: number | null;
  incoming_pr: number; incoming_mo: number; incoming_mo_draft: number;
  has_bom: boolean; has_supplier: boolean; supplier_lead: number | null;
  placeholder: boolean;
  /** ยอดแต่ละร้าน "Shopee 0 · TikTok 139 · …" (ร้านโชว์ไม่ตรงกันบ่อย) */
  shops_text: string;
  /** ร้านโชว์ต่างกันเกินเกณฑ์ (ป้ายเดียวกับหน้าสต็อกขายออนไลน์) */
  mismatch: boolean;
  /** ➕ 2026-12-05: ขาย 14 วันล่าสุด · ประวัติสต๊อกรายวัน (วันที่มีข้อมูล / วันที่ของหมด) · ใบสั่งผลิตที่ยังไม่ปิด */
  sold_recent?: number | null;
  snap_days?: number | null;
  out_days?: number | null;
  open_mos?: OpenMo[];
  /** ➕ แดชบอร์ด v2: ใบสั่งซื้อตรงที่ยังไม่รับครบ (นับเป็นของกำลังมา) · ใบ PO/PR ที่เปิดอยู่ (ป้าย "สั่งซื้ออยู่") · ร้านหลัก ★ */
  incoming_po?: number;
  open_pos?: OpenDoc[];
  open_prs?: OpenDoc[];
  main_supplier?: MainSupplier | null;
};
export type OpenMo = { id: string; mo_no: string; status: string | null; qty: number };
/** ใบสั่งซื้อ/ขอซื้อที่เปิดอยู่ (qty = ยังไม่ได้รับ) */
export type OpenDoc = { id: string; no: string; status: string | null; qty: number };
export type MainSupplier = { id: string; name: string; price: number | null; currency: string | null; uom: string | null };

/** ระยะรอของที่ใช้: ตั้งรายรุ่น → (ซื้อ) ระยะรอของของร้านหลัก → ค่าเริ่ม */
export function leadFor(rules: ReorderRules, r: Pick<ReorderRow, "parent_id" | "supplier_lead">, mode: SupplyMode | null): { lead: number; from: "rule" | "shop" | "default" } {
  const pr = r.parent_id ? rules.parents[r.parent_id] : undefined;
  if (pr?.lead != null) return { lead: pr.lead, from: "rule" };
  if (mode !== "make" && r.supplier_lead != null && r.supplier_lead > 0) return { lead: r.supplier_lead, from: "shop" };
  return { lead: rules.default.lead, from: "default" };
}

/** ประกอบผลคิดของแถว (กติกา + ตัวเลือกนับใบสั่งผลิตร่าง) */
export function evaluateRow(r: ReorderRow, rules: ReorderRules, opts: { windowDays: number; countDraftMo: boolean }) {
  const pr = r.parent_id ? rules.parents[r.parent_id] : undefined;
  const m = supplyModeOf({ ruleMode: pr?.mode, hasBom: r.has_bom, hasSupplier: r.has_supplier, brandMode: r.brand_id ? rules.brands?.[r.brand_id] : null });
  const ld = leadFor(rules, r, m.mode);
  const incoming = r.incoming_pr + (r.incoming_po ?? 0) + r.incoming_mo + (opts.countDraftMo ? r.incoming_mo_draft : 0);
  const demand = demandRate({ sold: r.sold, windowDays: opts.windowDays, soldRecent: r.sold_recent, snapDays: r.snap_days, outDays: r.out_days });
  const c = calcReorder({
    sold: r.sold, windowDays: opts.windowDays, stockRef: r.stock_ref, pending: r.pending, incoming,
    lead: ld.lead, safety: pr?.safety ?? rules.default.safety, cover: rules.default.cover, moq: pr?.moq ?? null, perDay: demand.perDay,
  });
  return { ...c, demand, incomingUsed: incoming, mode: m.mode, modeFrom: m.from, leadFrom: ld.from, custom: !!pr };
}

/** นับตามสถานะ (การ์ดตัวเลข) */
export function countStatus<T extends { status: ReorderStatus }>(rows: readonly T[]): Record<ReorderStatus, number> {
  const out: Record<ReorderStatus, number> = { out: 0, before_arrival: 0, order_now: 0, ok: 0, unknown: 0 };
  for (const r of rows) out[r.status]++;
  return out;
}

/** เรียงความด่วน: หมด → หมดก่อนของมา → ควรสั่ง → ไม่รู้ → พอ · ในกลุ่มเดียวกัน ขายเร็วก่อน */
const RANK: Record<ReorderStatus, number> = { out: 0, before_arrival: 1, order_now: 2, unknown: 3, ok: 4 };
export function urgencyCompare(a: { status: ReorderStatus; perDay: number }, b: { status: ReorderStatus; perDay: number }): number {
  return RANK[a.status] - RANK[b.status] || b.perDay - a.perDay;
}

/** ➕ 2026-12-05 ปุ่มสั่งผลิต (สเปกช่องทางขาย ข้อ 1.1) — ข้อมูลสั่งผลิต 1 ตัว (ใช้ทั้ง API และป๊อป · ตัวเลขเดียวกับหน้าแนะนำสั่ง) */
export type ProduceInfo = {
  /** ผลิตเองได้ (มีสูตรผลิต หรือตั้งว่าผลิตเอง) — ซื้อมา/ไม่รู้ = ไม่โชว์ปุ่ม */
  canMake: boolean; mode: SupplyMode | null;
  perDay: number; demand: Demand; lead: number; cover: number; moq: number | null;
  available: number | null; incoming: number; sold: number; windowDays: number;
  /** จำนวนแนะนำ (ตัวคูณเทศกาลแล้ว) · null = ข้อมูลน้อย แนะนำไม่ได้ */
  suggest: number | null;
  /** เหตุผลสั้น ๆ ใต้ตัวเลขแนะนำ */
  reason: string;
};
const fmt1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString("th-TH");
export function produceInfo(r: ReorderRow, rules: ReorderRules, opts: { windowDays: number; festival?: number | null }): ProduceInfo {
  const e = evaluateRow(r, rules, { windowDays: opts.windowDays, countDraftMo: true });
  const f = opts.festival && opts.festival > 0 ? Math.min(opts.festival, FESTIVAL_MAX) : 1;
  const suggest = e.demand.lowData ? null : fillQty({ perDay: e.perDay, festival: f, lead: e.lead, cover: e.cover, available: e.available, incoming: e.incomingUsed, moq: e.moq });
  const rate = `ขายเฉลี่ย ${fmt1(e.perDay)}/วัน${e.demand.accel ? " (14 วันล่าสุดขายเร่งขึ้น)" : ""}${f !== 1 ? ` × เทศกาล ${fmt1(f)}` : ""}`;
  const reason = e.demand.lowData
    ? `ข้อมูลน้อย แนะนำไม่ได้ (ขาย ${r.sold} ชิ้นใน ${opts.windowDays} วัน)`
    : `${rate} × (ผลิต ${e.lead} + พอขาย ${e.cover} วัน) − เหลือ ${Math.max(0, e.available ?? 0)} − กำลังผลิต/สั่งอยู่ ${e.incomingUsed}${e.moq ? ` · ปัดทีละ ${e.moq}` : ""}`;
  return {
    canMake: e.mode === "make", mode: e.mode, perDay: e.perDay, demand: e.demand, lead: e.lead, cover: e.cover, moq: e.moq,
    available: e.available, incoming: e.incomingUsed, sold: r.sold, windowDays: opts.windowDays, suggest, reason,
  };
}
