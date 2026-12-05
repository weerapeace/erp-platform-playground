/**
 * ศูนย์โปรโมชันทุกร้าน — กติกากลาง (pure · ใช้ได้ทั้งหน้าเว็บและหลังบ้าน · เทสต์ lib/__tests__/promo-center.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-01 แบบ A (ปฏิทินบน + รายการล่าง) + ข้อ 1 อ่านโปรทุกร้าน · 2 ผูกกับเปลี่ยนปกโปร · 3 เตือนโปรทับกัน/ต่ำกว่าทุน
 *   · 5 กรอกโปรครั้งเดียวส่งหลายร้าน (รอบ 2) · 6 ใช้ซ้ำจากโปรเก่า (รอบ 2) + แจ้งเตือนก่อนเริ่ม/จบ/คูปองใกล้หมด
 * ที่เก็บ: marketing_promotions (ตัวโปร) + marketing_promotion_items (สินค้า+ราคาโปร) · ตัวดึง lib/promo-center-server · หน้า /master/promotions
 *
 * ชื่อช่องจากเอกสารทางการ (เปิดดู 2026-12-01):
 *   Lazada GET /promotion/vouchers/get (voucher_type COLLECTIBLE_VOUCHER|CODE_VOUCHER, cur_page, page_size, status NOT_START|ONGOING|SUSPEND|FINISH)
 *     → data.data_list[{ id, voucher_name, voucher_code, voucher_type, voucher_discount_type MONEY_VALUE_OFF|PERCENTAGE_DISCOUNT_OFF, offering_money_value_off,
 *        offering_percentage_discount_off, max_discount_offering_money_value, criteria_over_money, period_start_time/period_end_time (ms), issued, limit, apply, status }] + total
 *   Lazada GET /promotion/flexicombo/list (cur_page, page_size) → data.data_list[{ id, name, start_time/end_time (ms), status, discount_type, criteria_type QUANTITY|AMOUNT,
 *        criteria_value[], discount_value[], order_numbers, order_used_numbers, apply }] + total
 *   Lazada GET /promotion/storeflashsale/list (cur_page, page_size) → data.data_list[{ id, period_start_time/period_end_time ("YYYY-MM-DD HH:mm:ss" เวลาร้าน = ไทย), status,
 *        sku_model_list[{ item_id, sku_id, price, sku_quantity }] }] + total
 *   TikTok = lib/tiktok-promotions (ttsPromosOf) · คูปอง TikTok สร้างผ่าน API ไม่ได้ (เอกสารเขียนเอง) · LINE SHOPPING ไม่มี API โปร (ส่วนลดทันทีรายสินค้าเท่านั้น)
 */
import type { PromoItemRow, PromoKind, PromoRow } from "@/lib/shopee-promos";
import type { TtsPromo } from "@/lib/tiktok-promotions";

export type PromoPlatform = "shopee" | "lazada" | "tiktok" | "line_shopping";
export const PROMO_PLATFORMS: PromoPlatform[] = ["shopee", "lazada", "tiktok", "line_shopping"];
export const PROMO_PLATFORM_LABEL: Record<PromoPlatform, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };

export const PROMO_KINDS: PromoKind[] = ["voucher", "flash_sale", "discount", "bundle", "add_on", "shipping"];
export const PROMO_KIND_META: Record<PromoKind, { label: string; short: string; tone: "violet" | "orange" | "sky" | "emerald" | "pink" | "slate" }> = {
  voucher: { label: "คูปอง / โค้ดส่วนลด", short: "คูปอง", tone: "violet" },
  flash_sale: { label: "Flash Sale ของร้าน", short: "Flash Sale", tone: "orange" },
  discount: { label: "ลดราคาสินค้า", short: "ลดราคาสินค้า", tone: "sky" },
  bundle: { label: "ซื้อหลายชิ้นลด (Bundle)", short: "Bundle", tone: "emerald" },
  add_on: { label: "ซื้อเพิ่ม / ของแถม (Add-on)", short: "Add-on", tone: "pink" },
  shipping: { label: "ลดค่าส่ง", short: "ลดค่าส่ง", tone: "slate" },
};
/** ชนิดที่ "ตั้งราคาโปรรายสินค้า" → ใช้เช็กโปรทับกัน + ต่ำกว่าทุน */
export const PRICE_KINDS = new Set<PromoKind>(["discount", "flash_sale"]);

/** แต่ละร้านทำอะไรได้ (จากเอกสาร API ทางการ 2026-12-01) — โชว์ในหน้าให้เจ้าของเห็นตรง ๆ */
export const PLATFORM_CAPS: Record<PromoPlatform, { read: string; write: string; limit: string }> = {
  shopee: { read: "คูปอง · Flash Sale · ลดราคาสินค้า · Bundle · Add-on", write: "สร้าง/แก้/ปิดได้ครบ 5 ชนิด (รอบ 2)", limit: "ต่อ API ได้เฉพาะร้าน Louis Montini (ร้าน IG ถูก Shopee ปฏิเสธ)" },
  lazada: { read: "คูปอง · Flash Sale ของร้าน · Flexi Combo", write: "คูปอง · Flexi Combo · Flash Sale · ส่งฟรี (รอบ 2)", limit: "ไม่มี Add-on · ราคาพิเศษรายสินค้าแก้ที่หน้าราคาเดิม" },
  tiktok: { read: "ลดราคา · Flash Sale · ซื้อมากลดมาก · ของแถม · ลดค่าส่ง", write: "สร้างได้ทุกชนิดยกเว้นคูปอง (รอบ 2)", limit: "ต้องเปิดสิทธิ์ Promotion ในแอปก่อน · คูปองสร้างผ่านระบบไม่ได้" },
  line_shopping: { read: "—", write: "ส่วนลดทันทีรายสินค้า (ใช้หน้าราคาเดิม)", limit: "ไม่มีช่องทางให้ทำคูปอง/Flash/Bundle" },
};

export const promoKey = (p: { platform: string; kind: string; promo_id: string }) => `${p.platform}|${p.kind}|${p.promo_id}`;
export const itemKey = (p: { platform: string; item_id: string; model_id: string }) => `${p.platform}|${p.item_id}|${p.model_id}`;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Obj[]) : []);
const num = (v: unknown): number | null => { if (v == null || v === "" || v === "null") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: unknown): string | null => { const t = v == null ? "" : String(v).trim(); return t && t !== "null" ? t : null; };
const baht = (v: number | null) => (v == null ? "" : `฿${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const msIso = (v: unknown) => { const n = num(v); return n && n > 0 ? new Date(n).toISOString() : null; };
/** "2026-05-13 01:00:00" (เวลาร้าน = ไทย) → ISO */
export function bkkDateTimeIso(v: unknown): string | null {
  const s = str(v); if (!s) return null;
  if (/^\d{10,13}$/.test(s)) return msIso(s.length === 10 ? Number(s) * 1000 : Number(s));
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 7, +m[5], +(m[6] ?? 0))).toISOString();
}
const blank: Omit<PromoRow, "kind" | "promo_id" | "start_at" | "end_at"> = {
  name: null, code: null, status: null, usage_quantity: null, current_usage: null, discount_amount: null, percentage: null, reward_type: null, purpose: null,
  item_count: null, remind_count: null, click_count: null, sub_type: null, detail: null,
};
const lazData = (j: unknown): { list: Obj[]; total: number } => {
  const d = obj(obj(j)?.data) ?? {};
  return { list: arr(d.data_list), total: num(d.total) ?? 0 };
};

// ───────── Lazada ─────────
export function parseLazVouchers(j: unknown): { rows: PromoRow[]; total: number } {
  const { list, total } = lazData(j);
  return {
    total,
    rows: list.map((v): PromoRow => {
      const isPct = str(v.voucher_discount_type) === "PERCENTAGE_DISCOUNT_OFF";
      const amt = num(v.offering_money_value_off), pct = num(v.offering_percentage_discount_off), cap = num(v.max_discount_offering_money_value), min = num(v.criteria_over_money);
      const off = isPct ? (pct != null ? `ลด ${pct}%${cap ? ` สูงสุด ${baht(cap)}` : ""}` : null) : amt != null ? `ลด ${baht(amt)}` : null;
      return {
        ...blank, kind: "voucher", promo_id: str(v.id) ?? "", name: str(v.voucher_name), code: str(v.voucher_code), status: str(v.status),
        start_at: msIso(v.period_start_time), end_at: msIso(v.period_end_time), usage_quantity: num(v.issued),
        discount_amount: isPct ? null : amt, percentage: isPct ? pct : null, sub_type: str(v.voucher_type),
        detail: off ? (min && min > 0 ? `ซื้อครบ ${baht(min)} ${off}` : off) + (str(v.apply) === "SPECIFIC_PRODUCTS" ? " (บางสินค้า)" : "") : null,
      };
    }).filter((r) => r.promo_id),
  };
}
const FLEXI_OFF: Record<string, (v: string) => string> = {
  money: (v) => `ลด ${baht(num(v))}`, discount: (v) => `ลด ${v}%`, percentage: (v) => `ลด ${v}%`,
};
export function parseLazFlexi(j: unknown): { rows: PromoRow[]; total: number } {
  const { list, total } = lazData(j);
  return {
    total,
    rows: list.map((f): PromoRow => {
      const dt = str(f.discount_type) ?? "";
      const gift = /gift|sample/i.test(dt);
      const crit = (Array.isArray(f.criteria_value) ? f.criteria_value : []).map((x) => String(x));
      const vals = (Array.isArray(f.discount_value) ? f.discount_value : []).map((x) => String(x));
      const byQty = str(f.criteria_type) === "QUANTITY";
      const tiers = crit.map((c, i) => {
        const head = byQty ? `ซื้อ ${c} ชิ้น` : `ซื้อครบ ${baht(num(c))}`;
        if (gift) return `${head} ได้ของแถม`;
        const fmt = FLEXI_OFF[dt.toLowerCase()];
        return vals[i] != null ? `${head} ${fmt ? fmt(vals[i]) : `${dt} ${vals[i]}`}` : head;
      });
      return {
        ...blank, kind: gift ? "add_on" : "bundle", promo_id: str(f.id) ?? "", name: str(f.name), status: str(f.status),
        start_at: msIso(f.start_time), end_at: msIso(f.end_time), usage_quantity: num(f.order_numbers), current_usage: num(f.order_used_numbers),
        sub_type: `FLEXI_${dt.toUpperCase() || "COMBO"}`, detail: tiers.length ? tiers.join(" · ") : gift ? "ซื้อตามเงื่อนไขได้ของแถม" : null,
      };
    }).filter((r) => r.promo_id),
  };
}
export function parseLazFlash(j: unknown): { rows: PromoRow[]; items: Map<string, PromoItemRow[]>; total: number } {
  const { list, total } = lazData(j);
  const items = new Map<string, PromoItemRow[]>();
  const rows = list.map((f): PromoRow => {
    const id = str(f.id) ?? "";
    const skus = arr(f.sku_model_list);
    items.set(id, skus.map((s) => ({
      item_id: str(s.item_id) ?? "", model_id: str(s.sku_id) ?? "", item_name: null, model_name: null,
      original_price: null, promo_price: num(s.price), discount_pct: null, promo_stock: num(s.sku_quantity), status: null,
    })).filter((s) => s.item_id));
    return {
      ...blank, kind: "flash_sale", promo_id: id, name: null, status: str(f.status),
      start_at: bkkDateTimeIso(f.period_start_time), end_at: bkkDateTimeIso(f.period_end_time), item_count: skus.length || null, sub_type: "STORE_FLASH_SALE",
    };
  }).filter((r) => r.promo_id);
  return { rows, items, total };
}

// ───────── TikTok ─────────
const TTS_KIND: Record<string, PromoKind> = {
  FIXED_PRICE: "discount", DIRECT_DISCOUNT: "discount", FLASHSALE: "flash_sale", SHIPPING_DISCOUNT: "shipping",
  BUY_MORE_SAVE_MORE: "bundle", BUY_X_GET_Y: "bundle", GIFT_WITH_PURCHASE: "add_on",
};
const secIso = (s: number | null) => (s && s > 0 ? new Date(s * 1000).toISOString() : null);
export function ttsPromoToRow(p: TtsPromo): PromoRow {
  return {
    ...blank, kind: TTS_KIND[p.type] ?? "discount", promo_id: p.id, name: p.title, status: p.status || null,
    start_at: secIso(p.begin), end_at: secIso(p.end), sub_type: p.type || null,
    detail: p.detail ?? (p.productLevel === "SHOP" ? "ทั้งร้าน" : null), item_count: p.products ? p.products.length : null,
  };
}
export function ttsPromoItems(p: TtsPromo): PromoItemRow[] {
  const out: PromoItemRow[] = [];
  for (const pr of p.products ?? []) {
    const skus = pr.skus.length ? pr.skus : [{ skuId: "", price: pr.price, discount: pr.discount }];
    for (const s of skus) {
      const price = s.price ?? pr.price; const disc = s.discount ?? pr.discount;
      out.push({
        item_id: pr.productId, model_id: s.skuId, item_name: null, model_name: null, original_price: null,
        promo_price: p.type === "DIRECT_DISCOUNT" ? null : price, discount_pct: p.type === "DIRECT_DISCOUNT" ? disc : null, promo_stock: null, status: null,
      });
    }
  }
  return out;
}

// ───────── สถานะ (ช่วงเวลา) ─────────
export type PromoPhase = "upcoming" | "ongoing" | "ended" | "off";
export const PHASE_META: Record<PromoPhase, { label: string; tone: "muted" | "ok" | "warn" | "off" }> = {
  upcoming: { label: "ยังไม่เริ่ม", tone: "warn" }, ongoing: { label: "กำลังใช้", tone: "ok" }, ended: { label: "จบแล้ว", tone: "muted" }, off: { label: "ปิด/ระงับ", tone: "off" },
};
/** สถานะจากร้านที่แปลว่า "ปิดก่อนเวลา/ระงับ/ลบ" (ไม่ใช่จบตามเวลา) */
const OFF_STATUS = new Set(["disabled", "deleted", "suspend", "deactivated", "not_effective", "system_rejected", "manual_rejected", "draft"]);
const ENDED_STATUS = new Set(["expired", "finish", "finished", "ended"]);
export function promoPhase(p: { status: string | null; start_at: string | null; end_at: string | null }, now = Date.now()): PromoPhase {
  const st = (p.status ?? "").toLowerCase();
  if (OFF_STATUS.has(st)) return "off";
  const s = p.start_at ? Date.parse(p.start_at) : null, e = p.end_at ? Date.parse(p.end_at) : null;
  if (ENDED_STATUS.has(st) || (e != null && e <= now)) return "ended";
  if (s != null && s > now) return "upcoming";
  return "ongoing";
}

// ───────── โปรทับกัน (สินค้าเดียวกันอยู่ใน 2 โปรตั้งราคาที่เวลาซ้อนกัน) ─────────
export type PromoLite = { platform: string; kind: string; promo_id: string; status: string | null; start_at: string | null; end_at: string | null };
export type ItemLite = { platform: string; kind: string; promo_id: string; item_id: string; model_id: string };
const timesOverlap = (a: PromoLite, b: PromoLite) => {
  const as = a.start_at ? Date.parse(a.start_at) : -Infinity, ae = a.end_at ? Date.parse(a.end_at) : Infinity;
  const bs = b.start_at ? Date.parse(b.start_at) : -Infinity, be = b.end_at ? Date.parse(b.end_at) : Infinity;
  return as < be && bs < ae;
};
/**
 * คืน promoKey → { with: promoKey อื่นที่ทับ, items: จำนวนตัวเลือกที่ทับ, itemKeys }
 * นับเฉพาะโปรตั้งราคา (ลดราคาสินค้า · Flash Sale) ที่ยังไม่จบ/ไม่ปิด · ร้านเดียวกัน · ตัวเลือกเดียวกัน (model "" = ทั้งสินค้า ทับทุกตัวเลือก)
 * ร้านจะใช้ราคาที่ต่ำกว่า/ตามลำดับของร้าน — ระบบแค่เตือนให้ตั้งใจ
 */
export function promoOverlaps(promos: readonly PromoLite[], items: readonly ItemLite[], now = Date.now()): Map<string, { with: Set<string>; items: number; itemKeys: Set<string> }> {
  const live = new Map(promos.filter((p) => PRICE_KINDS.has(p.kind as PromoKind) && ["ongoing", "upcoming"].includes(promoPhase(p, now))).map((p) => [promoKey(p), p]));
  const byItem = new Map<string, ItemLite[]>();
  for (const it of items) {
    if (!live.has(promoKey(it))) continue;
    const k = `${it.platform}|${it.item_id}`;
    (byItem.get(k) ?? byItem.set(k, []).get(k)!).push(it);
  }
  const out = new Map<string, { with: Set<string>; items: number; itemKeys: Set<string> }>();
  const hit = (a: ItemLite, b: ItemLite) => {
    const ka = promoKey(a), kb = promoKey(b);
    const ra = out.get(ka) ?? out.set(ka, { with: new Set(), items: 0, itemKeys: new Set() }).get(ka)!;
    ra.with.add(kb);
    const ik = itemKey(a);
    if (!ra.itemKeys.has(ik)) { ra.itemKeys.add(ik); ra.items++; }
  };
  for (const list of byItem.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (promoKey(a) === promoKey(b)) continue;
      if (a.model_id && b.model_id && a.model_id !== b.model_id) continue;
      if (!timesOverlap(live.get(promoKey(a))!, live.get(promoKey(b))!)) continue;
      hit(a, b); hit(b, a);
    }
  }
  return out;
}

// ───────── ราคาหลังลดต่ำกว่าทุน ─────────
/** ราคาโปรจริงของตัวเลือก (ราคาโปรตรง ๆ หรือ ลด % จากราคาตั้ง) */
export function effectivePromoPrice(it: Pick<PromoItemRow, "promo_price" | "discount_pct" | "original_price">): number | null {
  if (it.promo_price != null && it.promo_price > 0) return it.promo_price;
  if (it.discount_pct != null && it.original_price != null) return Math.round(it.original_price * (1 - it.discount_pct / 100) * 100) / 100;
  return null;
}
export type CostFlag = "below_cost" | "thin" | "ok" | "no_cost" | "no_price";
/** เทียบราคาโปรกับต้นทุนต่อชิ้น · บาง = เหลือกำไรขั้นต้นต่ำกว่า thinPct% ของราคาโปร (ยังไม่หักค่าธรรมเนียมร้าน) */
export function costFlag(price: number | null, unitCost: number | null, thinPct = 15): CostFlag {
  if (price == null) return "no_price";
  if (unitCost == null || unitCost <= 0) return "no_cost";
  if (price < unitCost) return "below_cost";
  if ((price - unitCost) / price * 100 < thinPct) return "thin";
  return "ok";
}

// ───────── แจ้งเตือน (ข้อ 6 · ขยาย 2026-12-05 สเปก 4.4) ─────────
export type ReminderKind = "start" | "end" | "quota" | "idle" | "loss" | "ended";
export type Notified = Partial<Record<ReminderKind, string>>;
export const QUOTA_WARN = 0.9;
const HOUR = 3600_000;
export const DAY_MS = 24 * HOUR;
/** เตือนก่อนจบกี่วัน (สเปก 4.4 "โปรจะหมดใน 3 วัน") */
export const END_WARN_DAYS = 3;
/** คูปองเปิดมาแล้วกี่วันโดยไม่มีคนใช้ = เตือน "เปิดนานแต่ไม่มีคนใช้" */
export const IDLE_DAYS = 14;
/**
 * เตือนอะไรได้บ้างตอนนี้ (รอบเช้าวันละครั้ง)
 *   start = เริ่มใน 24 ชม. · end = หมดใน 3 วัน (เฉพาะโปรยาวเกิน 1 วัน) · quota = คูปองใช้ไป ≥ 90% · idle = คูปองเปิดเกิน 14 วันแต่ใช้ 0
 *   (loss = พบโปรขายขาดทุนใหม่ · ended = โปรจบพร้อมสรุปผล → หลังบ้านตัดสินเอง เพราะต้องรู้ทุน/ยอดขาย)
 * กันซ้ำ: notified[kind] = ค่าเวลาที่เคยเตือน (start_at/end_at เดิม) — โปรถูกเลื่อนเวลา = เตือนใหม่ได้
 */
export function remindersDue(
  p: PromoLite & { kind: string; usage_quantity?: number | null; current_usage?: number | null; notified?: Notified | null },
  now = Date.now(), opts: { startAheadMs?: number; endAheadMs?: number } = {},
): ReminderKind[] {
  const startAhead = opts.startAheadMs ?? DAY_MS, endAhead = opts.endAheadMs ?? END_WARN_DAYS * DAY_MS;
  const phase = promoPhase(p, now);
  if (phase === "off" || phase === "ended") return [];
  const n = p.notified ?? {};
  const out: ReminderKind[] = [];
  const s = p.start_at ? Date.parse(p.start_at) : null, e = p.end_at ? Date.parse(p.end_at) : null;
  if (phase === "upcoming" && s != null && s - now <= startAhead && n.start !== p.start_at) out.push("start");
  if (e != null && e > now && e - now <= endAhead && n.end !== p.end_at && (e - (s ?? 0)) > DAY_MS) out.push("end");
  if (p.kind === "voucher" && phase === "ongoing" && (p.usage_quantity ?? 0) > 0 && (p.current_usage ?? 0) / (p.usage_quantity as number) >= QUOTA_WARN && n.quota !== p.end_at) out.push("quota");
  if (isIdleCoupon(p, now) && n.idle !== p.end_at) out.push("idle");
  return out;
}
export const REMINDER_LABEL: Record<ReminderKind, string> = {
  start: "จะเริ่มใน 24 ชม.", end: `จะหมดใน ${END_WARN_DAYS} วัน`, quota: "คูปองใกล้หมด", idle: "เปิดนานแต่ไม่มีคนใช้", loss: "ขายขาดทุน", ended: "จบแล้ว",
};
/**
 * คูปองที่เปิดนานแต่ไม่มีคนใช้ (สเปก 4.5) — ต้องรู้ "ใช้ไป" จริง (= 0) · ร้านที่ไม่ส่งตัวเลขการใช้ (null เช่น คูปอง Lazada) ไม่นับ
 */
export function isIdleCoupon(p: { kind: string; status: string | null; start_at: string | null; end_at: string | null; usage_quantity?: number | null; current_usage?: number | null }, now = Date.now(), days = IDLE_DAYS): boolean {
  if (p.kind !== "voucher" || promoPhase(p, now) !== "ongoing") return false;
  if (!(Number(p.usage_quantity) > 0) || p.current_usage == null || p.current_usage > 0) return false;
  const s = p.start_at ? Date.parse(p.start_at) : null;
  return s != null && now - s >= days * DAY_MS;
}
/** เหลืออีกกี่วัน (ปัดขึ้น · จบแล้ว = 0 · ไม่มีกำหนด = null) */
export function daysLeft(end: string | null, now = Date.now()): number | null {
  if (!end) return null;
  const e = Date.parse(end);
  return e <= now ? 0 : Math.ceil((e - now) / DAY_MS);
}

// ───────── ชื่อเรียกเอง (สเปก 4.2 ข้อ 3) — เก็บ ui_config "promo_center_aliases" = { promoKey: ชื่อ } ไม่เพิ่มตาราง ─────────
export const PROMO_ALIAS_KEY = "promo_center_aliases";
export type PromoAliases = Record<string, string>;
export const ALIAS_MAX = 60;
export function cleanAlias(v: unknown): string | null {
  const t = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, ALIAS_MAX);
  return t || null;
}

// ───────── ผลลัพธ์ต่อโปร (สเปก 4.3) ─────────
/**
 * ออเดอร์จากร้านไม่ได้บอกว่าใช้โปรไหน → ประมาณจาก "สินค้าในโปร" ที่ขายในช่วงเวลาโปร (เฉพาะโปรตั้งราคา: ลดราคาสินค้า · Flash Sale)
 * รหัสสินค้า/ตัวเลือกบนร้านจาก platform_order_items.raw
 *   Shopee item_id + model_id · Lazada shop_sku "<item>_TH-<sku>" · TikTok sku_id (ไม่มีรหัสสินค้าในรายการ → จับด้วยตัวเลือก)
 */
export type OrderItemRef = { item: string | null; model: string | null };
export function orderItemRef(platform: string, raw: { item_id?: unknown; model_id?: unknown; shop_sku?: unknown; sku_id?: unknown; product_id?: unknown } | null | undefined): OrderItemRef {
  if (!raw) return { item: null, model: null };
  if (platform === "shopee") return { item: str(raw.item_id), model: str(raw.model_id) };
  if (platform === "lazada") {
    const m = (str(raw.shop_sku) ?? "").match(/^(\d+)_[A-Z]{2}-(\d+)$/);
    return m ? { item: m[1], model: m[2] } : { item: str(raw.item_id), model: str(raw.sku_id) };
  }
  if (platform === "tiktok") return { item: str(raw.product_id), model: str(raw.sku_id) };
  return { item: null, model: null };
}
/** ตัวจับคู่รายการในออเดอร์ ↔ สินค้าในโปร (model "" = ทั้งสินค้า ทุกตัวเลือก) */
export function promoItemMatcher(items: readonly { item_id: string; model_id: string }[]): (ref: OrderItemRef) => boolean {
  const whole = new Set<string>(), exact = new Set<string>(), models = new Set<string>();
  for (const it of items) {
    if (!it.model_id) whole.add(it.item_id);
    else { exact.add(`${it.item_id}|${it.model_id}`); models.add(it.model_id); }
  }
  return (r) => {
    if (r.item && whole.has(r.item)) return true;
    if (r.item && r.model) return exact.has(`${r.item}|${r.model}`);
    return !r.item && !!r.model && models.has(r.model);
  };
}
/** ช่วงที่วัดผล — ระหว่างโปร (ถึงตอนนี้ · ไม่เกิน 30 วันล่าสุด) เทียบ "ช่วงก่อนโปรที่ยาวเท่ากัน" · โปรยาวเกิน 30 วัน = ไม่มีช่วงก่อนให้เทียบ (before null) */
export const RESULT_MAX_DAYS = 30;
export type ResultWindows = { during: { from: number; to: number }; before: { from: number; to: number } | null; days: number; clipped: boolean };
export function resultWindows(start: string | null, end: string | null, now = Date.now(), maxDays = RESULT_MAX_DAYS): ResultWindows | null {
  const to = Math.min(end ? Date.parse(end) : now, now);
  const realFrom = start ? Date.parse(start) : null;
  if (realFrom == null || !(to > realFrom)) return null;
  const clipped = to - realFrom > maxDays * DAY_MS;
  const from = clipped ? to - maxDays * DAY_MS : realFrom;
  const len = to - from;
  return { during: { from, to }, before: clipped ? null : { from: from - len, to: from }, days: Math.round(len / DAY_MS * 10) / 10, clipped };
}
export type ResultAgg = { orders: number; units: number; sales: number; discount: number; cost: number; costUnits: number; profit: number | null };
export const emptyAgg = (): ResultAgg => ({ orders: 0, units: 0, sales: 0, discount: 0, cost: 0, costUnits: 0, profit: null });
/** % เปลี่ยน (ก่อน 0 = null) */
export function pctChange(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round((now - before) / Math.abs(before) * 1000) / 10;
}
export type Verdict = { tone: "good" | "warn" | "bad" | "muted"; text: string };
/**
 * สรุป "คุ้มไหม" (กำไรขั้นต้น = ยอดขาย − ทุน · ยังไม่หักค่าธรรมเนียมร้าน)
 *   ยังไม่มีขาย → muted · กำไรติดลบ → bad · เทียบช่วงก่อน: กำไรเพิ่ม → good (มีสินค้าขายขาดทุน → warn) · ยอดเพิ่มแต่กำไรลด → warn · ลดทั้งคู่ → bad
 */
export function worthVerdict(during: ResultAgg, before: ResultAgg | null, lossItems = 0): Verdict {
  if (!during.units) return { tone: "muted", text: "ยังไม่มีออเดอร์ของสินค้าในโปรช่วงนี้" };
  const lossNote = lossItems > 0 ? ` แต่มี ${lossItems} สินค้าขายขาดทุน ควรปรับราคา` : "";
  if (during.profit != null && during.profit < 0) return { tone: "bad", text: "ยังไม่คุ้ม: ขายแล้วขาดทุน (ราคาโปรต่ำกว่าทุน) ควรปรับราคาหรือปิดโปรใน Seller Center" };
  if (!before) return { tone: lossItems ? "warn" : "muted", text: `ไม่มีช่วงก่อนโปรให้เทียบ (โปรยาวเกิน ${RESULT_MAX_DAYS} วัน)${lossNote}` };
  const salesCh = pctChange(during.sales, before.sales);
  const profitCh = during.profit != null && before.profit != null ? pctChange(during.profit, before.profit) : null;
  const ch = profitCh ?? salesCh;
  const what = profitCh != null ? "กำไรขั้นต้น" : "ยอดขาย";
  if (ch == null) return { tone: lossItems ? "warn" : "good", text: `ช่วงก่อนโปรไม่มียอดขาย — ตอนนี้ขายได้ ${during.units.toLocaleString("th-TH")} ชิ้น${lossNote}` };
  if (ch >= 0 && (profitCh != null || (salesCh ?? 0) >= 0)) return { tone: lossItems ? "warn" : "good", text: `คุ้ม: ${what}เพิ่ม ${ch}% จากช่วงก่อนโปร${lossNote}` };
  if ((salesCh ?? 0) > 0 && profitCh != null && profitCh < 0) return { tone: "warn", text: `ยอดขายเพิ่ม ${salesCh}% แต่กำไรขั้นต้นลด ${Math.abs(profitCh)}% — ส่วนลดอาจมากไป` };
  return { tone: "bad", text: `ยังไม่คุ้ม: ${what}ลด ${Math.abs(ch)}% จากช่วงก่อนโปร` };
}

/** ลิงก์เปิดหน้าโปรโมชันใน Seller Center (แก้/ปิดโปรที่ร้าน — รอบนี้ระบบยังไม่เขียนโปรขึ้นร้าน) */
export const SELLER_CENTER_PROMO_URL: Partial<Record<PromoPlatform, string>> = {
  shopee: "https://seller.shopee.co.th/portal/marketing",
  lazada: "https://sellercenter.lazada.co.th/",
  tiktok: "https://seller-th.tiktok.com/",
};

/** ชื่อโปรสำหรับโชว์ (ร้านบางชนิดไม่มีชื่อ เช่น Flash Sale) */
export function promoTitle(p: { name: string | null; code?: string | null; kind: string; start_at: string | null }): string {
  if (p.name) return p.name;
  if (p.code) return p.code;
  const meta = PROMO_KIND_META[p.kind as PromoKind];
  const t = p.start_at ? new Date(Date.parse(p.start_at) + 7 * 3600_000) : null;
  return `${meta?.short ?? "โปร"}${t ? ` ${t.getUTCDate()}/${t.getUTCMonth() + 1} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}` : ""}`;
}

/** ลิงก์ชุดปกโปร ↔ โปร (เก็บใน promo_cover_campaigns.note — ไม่เพิ่มคอลัมน์) */
export const coverNoteOf = (p: { platform: string; kind: string; promo_id: string }) => `promo:${promoKey(p)}`;
export function promoKeyFromCoverNote(note: string | null | undefined): string | null {
  const m = (note ?? "").match(/promo:([a-z_]+\|[a-z_]+\|[^\s]+)/);
  return m ? m[1] : null;
}
