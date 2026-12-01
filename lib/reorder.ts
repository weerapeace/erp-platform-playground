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
 */

export const REORDER_PATH = "/master/reorder";
export const REORDER_RULES_KEY = "reorder_rules";
export const DAYS_MAX = 365;
export const MOQ_MAX = 100_000;

export type SupplyMode = "make" | "buy";
export const MODE_LABEL: Record<SupplyMode, string> = { make: "ผลิต", buy: "ซื้อ" };

export type ReorderDefaults = { lead: number; safety: number; cover: number };
export type ParentRule = { lead?: number; safety?: number; moq?: number; mode?: SupplyMode };
export type ReorderRules = { default: ReorderDefaults; parents: Record<string, ParentRule> };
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
  return { default: def, parents };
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
  return { default: { ...rules.default }, parents };
}

export function setDefaults(rules: ReorderRules, d: Partial<ReorderDefaults>): ReorderRules {
  return normalizeReorderRules({ default: { ...rules.default, ...d }, parents: rules.parents });
}

/** ผลิตเอง/ซื้อ: ตั้งเองรายรุ่น → มีสูตรผลิต = ผลิต → มีร้านที่ซื้อ = ซื้อ → ไม่รู้ (null) */
export function supplyModeOf(x: { ruleMode?: SupplyMode; hasBom: boolean; hasSupplier: boolean }): { mode: SupplyMode | null; from: "rule" | "bom" | "supplier" | null } {
  if (x.ruleMode) return { mode: x.ruleMode, from: "rule" };
  if (x.hasBom) return { mode: "make", from: "bom" };
  if (x.hasSupplier) return { mode: "buy", from: "supplier" };
  return { mode: null, from: null };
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
}): ReorderCalc {
  const perDay = x.windowDays > 0 ? Math.max(0, x.sold) / x.windowDays : 0;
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
};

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
  const m = supplyModeOf({ ruleMode: pr?.mode, hasBom: r.has_bom, hasSupplier: r.has_supplier });
  const ld = leadFor(rules, r, m.mode);
  const incoming = r.incoming_pr + r.incoming_mo + (opts.countDraftMo ? r.incoming_mo_draft : 0);
  const c = calcReorder({
    sold: r.sold, windowDays: opts.windowDays, stockRef: r.stock_ref, pending: r.pending, incoming,
    lead: ld.lead, safety: pr?.safety ?? rules.default.safety, cover: rules.default.cover, moq: pr?.moq ?? null,
  });
  return { ...c, mode: m.mode, modeFrom: m.from, leadFrom: ld.from, custom: !!pr };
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
