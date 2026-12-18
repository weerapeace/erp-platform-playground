/**
 * สต็อกขายออนไลน์ (/master/online-stock) — กติกาล้วน (ใช้ทั้ง server/หน้าเว็บ/เทสต์ · เทสต์ lib/__tests__/online-stock.test.ts)
 * เจ้าของเลือก 2026-11-30 (widget): แบบ A ราย SKU + ข้อเสนอ 1 ลิ้นชักประวัติ · 2 พอขายกี่วัน + ส่งไปขอซื้อ
 *   · 3 จุดเตือนใกล้หมดรายรุ่น · 4 ปุ่มดึงยอดจากร้าน · 6 ส่งออก Excel / พิมพ์
 *
 * หลักคิด: ตอนนี้ BigSeller เป็นคนส่งยอดขึ้นร้าน → หน้านี้ "อ่านยอดที่แต่ละร้านแสดงอยู่" (ดูอย่างเดียว ไม่ส่งอะไรขึ้นร้าน)
 *   ยอดบนร้าน = ตัวเลือกของรายการบนร้าน (lib/platform-variant-match shopVariantsOf — ตัวเดียวกับเช็กข้ามร้าน)
 *   จับ SKU ด้วยรหัสตรงตัวเท่านั้น (ไม่ใช้รหัสสีฐาน — ไซซ์คนละตัวจะถูกรวมเป็นยอดเดียวผิด)
 *   ยอด "ในระบบ" = คลังออนไลน์ WH-ONLINE ใน ledger กลาง (ตอนนี้ยังว่าง)
 *   ออเดอร์จากเมล = นับเป็นยอดขาย แต่ไม่นับเป็น "รอส่ง" (ร้านส่งไปแล้ว · ห้ามตัดสต็อก)
 */
import { tr } from "@/lib/lang";

export const ONLINE_STOCK_SHOPS = ["shopee", "lazada", "tiktok", "line_shopping"] as const;
export type StockShop = (typeof ONLINE_STOCK_SHOPS)[number];
export const STOCK_SHOP_LABEL: Record<StockShop, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE" };
export const isStockShop = (c: unknown): c is StockShop => (ONLINE_STOCK_SHOPS as readonly string[]).includes(String(c));

/** จุดเตือนใกล้หมดเริ่มต้น (ชิ้น) — ตั้งเองรายรุ่นได้ */
export const DEFAULT_LOW_AT = 3;
export const LOW_AT_MAX = 9999;
/** ยอดร้านต่างกันเกินนี้ = "ร้านไม่ตรงกัน" (ต่างนิดหน่อยเกิดได้จากจังหวะออเดอร์เข้า) */
export const MISMATCH_TOLERANCE = 5;
/** ช่วงยอดขายที่ใช้คิดขายเฉลี่ย/วัน */
export const SALES_WINDOW_DAYS = 30;
/** เหลือขายได้น้อยกว่านี้ (วัน) = ควรเติม */
export const COVER_WARN_DAYS = 14;
/** ยอด 100 พอดี = มักเป็นยอดตั้งลอยของเก่า (เจ้าของยืนยัน 2026-10-26) — ติดป้ายเตือน ไม่ใช้คิดอะไร */
export const PLACEHOLDER_QTY = 100;
/** ออเดอร์รอส่งเก่ากว่านี้ไม่นับจอง (ค้างผิดปกติ) */
export const PENDING_MAX_DAYS = 60;

export type ShopCell = {
  /** ยอดพร้อมขายที่ร้านแสดง (ลงหลายรายการ = ค่ามากสุด) · null = ร้านไม่ส่งตัวเลขมา */
  stock: number | null;
  /** จำนวนรายการบนร้านที่มีตัวเลือกนี้ */
  listings: number;
};

export type OnlineStockRow = {
  sku_id: string;
  code: string;
  name: string | null;
  color: string | null;
  parent_id: string | null;
  parent_code: string | null;
  brand_id: string | null;
  image_key: string | null;
  shops: Partial<Record<StockShop, ShopCell>>;
  /** ขายใน SALES_WINDOW_DAYS วัน (ไม่นับยกเลิก · รวมออเดอร์จากเมล) */
  sold: number;
  /** ขายใน 14 วันล่าสุด (ไม่นับยกเลิก) — ใช้ดูว่าขายเร่งขึ้นไหม (lib/reorder demandRate) */
  sold14?: number;
  /** ชิ้นที่รอส่ง (ออเดอร์ใหม่/ยืนยัน/แพ็กแล้ว · ไม่นับออเดอร์จากเมล) */
  pending: number;
  pending_orders: number;
  /** คลังออนไลน์ในระบบ (WH-ONLINE) · null = ไม่มีแถว */
  erp: number | null;
  /** จุดเตือนใกล้หมดของรุ่นนี้ (ตั้งเองหรือค่าเริ่ม) */
  low_at: number;
  low_at_custom: boolean;
  /** ยอดลอยของรุ่น (สินค้าสั่งผลิต — ตอนส่งขึ้นร้านใช้ยอดนี้แทนยอดจริง) · null = ไม่ได้ตั้ง */
  float_qty?: number | null;
  /** สต๊อกรวม (2026-12-03): คลังสินค้าสำเร็จ (WH-FG) · ช่องหลักในคลังออนไลน์ (location_code) */
  fg?: number | null;
  bin?: string | null;
  /** ชื่อรุ่น (แถวที่ SKU มีแค่สี ให้โชว์ชื่อรุ่นเสมอ · สเปก 6 ธ.ค. ข้อ 3) */
  parent_name?: string | null;
  /** ชุดสินค้า (lib/sku-set) — ไม่เติมคลังจากยอดร้าน (lib/online-stock-fill) · มีเฉพาะตัวที่เป็นชุด */
  is_set?: boolean;
  /** ยอดในคลัง Shopee ของเรา (WH-SHOPEE) — ใช้หักยอดที่ Shopee โชว์ · มีเฉพาะตัวที่ไม่เป็น 0 */
  pwh?: number;
  /** ร้านที่รายการนี้ลงจาก ERP (บันทึกการลงสินค้าใน audit log) · มีเฉพาะตัวที่มี */
  erp_listed?: StockShop[];
};

/**
 * สต๊อกกลาง (สเปก 6 ธ.ค. ข้อ 1 · เจ้าของเลือกแบบ A) = ของจริงที่ขายได้ตอนนี้ = คลังออนไลน์ (WH-ONLINE) − จองให้ออเดอร์รอส่ง
 *   null = ยังไม่ตั้งยอด (ไม่มีแถวในคลังออนไลน์) → หน้าจอขึ้น "ยังไม่ตั้งยอด" + ปุ่มตั้งจากไฟล์ Zort/BigSeller · ห้ามยืมยอดร้านมาแทน
 *   ตัวเลขนี้ตัวเดียวใช้ทั้งหน้าสต๊อกรวม หน้าเทียบสต๊อก และตอนส่งยอดขึ้นร้าน
 */
export function centralStock(r: Pick<OnlineStockRow, "erp" | "pending">): number | null {
  return r.erp == null ? null : r.erp - r.pending;
}

/** สูตรเทียบเดียวของทั้งระบบ (หน้าสต๊อกรวม + หน้าซิงค์สต๊อก) — ร้านโชว์ − ยอดที่ควรโชว์ (สต๊อกกลาง − กันไว้ ไม่ต่ำกว่า 0)
 *  + = ร้านโชว์สูงกว่า (เสี่ยงขายเกินของจริง) · − = ร้านโชว์ต่ำกว่า (เสียยอดขาย) · ไม่มีสต๊อกกลาง/ไม่มียอดร้าน = null (ไม่เทียบ) */
export function gapVsCentral(central: number | null, shop: number | null | undefined, buffer = 0): number | null {
  if (central == null || typeof shop !== "number" || !Number.isFinite(shop)) return null;
  return shop - Math.max(0, central - Math.max(0, buffer));
}
/** ต่างกันเกินเกณฑ์ไหม (เกณฑ์เดียวกันทั้งระบบ = MISMATCH_TOLERANCE ชิ้น) */
export const isRealGap = (gap: number | null): boolean => gap != null && Math.abs(gap) > MISMATCH_TOLERANCE;

/** ร้านไหนโชว์ต่างจากสต๊อกกลางเกิน MISMATCH_TOLERANCE ชิ้น (+ = ร้านโชว์สูงกว่า เสี่ยงขายเกิน · − = ต่ำกว่า เสียยอด) */
export function shopGaps(r: Pick<OnlineStockRow, "erp" | "pending" | "shops">): { shop: StockShop; diff: number }[] {
  const c = centralStock(r);
  if (c == null) return [];
  const out: { shop: StockShop; diff: number }[] = [];
  for (const s of ONLINE_STOCK_SHOPS) {
    const diff = gapVsCentral(c, r.shops[s]?.stock);
    if (diff != null && isRealGap(diff)) out.push({ shop: s, diff });
  }
  return out.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}

/** ชื่อที่โชว์ใต้รหัส: ชื่อ SKU (ถ้าเป็นชื่อจริง) ไม่งั้นชื่อรุ่น · ต่อด้วยสี */
export function displayName(r: Pick<OnlineStockRow, "name" | "color" | "parent_name" | "parent_code">): string {
  const name = r.name || r.parent_name || r.parent_code || "";
  return [name, r.color && !name.includes(r.color) ? r.color : null].filter(Boolean).join(" · ");
}

export type StockFlag = "out_all" | "out_some" | "mismatch" | "low" | "refill" | "sold_out" | "not_listed" | "placeholder";
/** ป้ายเตือน · label_en = ภาษาอังกฤษ (แสดงด้วย t(label, label_en) หรือ flagLabel()) */
export const FLAG_META: Record<StockFlag, { label: string; label_en: string; tone: "danger" | "warning" | "muted" }> = {
  out_all: { label: "หมดทุกร้าน", label_en: "Out in all shops", tone: "danger" },
  out_some: { label: "หมดบางร้าน", label_en: "Out in some shops", tone: "danger" },
  sold_out: { label: "ขายได้แต่หมด", label_en: "Selling but out", tone: "danger" },
  mismatch: { label: "ร้านไม่ตรงกัน", label_en: "Shops differ", tone: "warning" },
  low: { label: "ใกล้หมด", label_en: "Low stock", tone: "warning" },
  refill: { label: "ควรเติม", label_en: "Refill", tone: "warning" },
  not_listed: { label: "ไม่อยู่บนร้าน", label_en: "Not listed", tone: "muted" },
  placeholder: { label: "ยอด 100 พอดี (ยอดลอย?)", label_en: "Exactly 100 (placeholder?)", tone: "muted" },
};

export type StockDerived = {
  /** ยอดอ้างอิง = มากสุดในบรรดาร้านที่ลงไว้ (ของน่าจะมีอยู่อย่างมาก) · null = ไม่อยู่บนร้าน/ร้านไม่ส่งตัวเลข */
  ref: number | null;
  /** น้อยสุดในบรรดาร้าน */
  min: number | null;
  perDay: number;
  /** พอขายอีกกี่วัน (ตามยอดอ้างอิง − รอส่ง) · null = ไม่มียอดขาย/ไม่รู้ยอด */
  coverDays: number | null;
  flags: StockFlag[];
};

const shopValues = (r: Pick<OnlineStockRow, "shops">): number[] =>
  ONLINE_STOCK_SHOPS.map((s) => r.shops[s]?.stock).filter((n): n is number => typeof n === "number" && Number.isFinite(n));

export function deriveStock(r: OnlineStockRow, windowDays = SALES_WINDOW_DAYS): StockDerived {
  const vals = shopValues(r);
  const ref = vals.length ? Math.max(...vals) : null;
  const min = vals.length ? Math.min(...vals) : null;
  const perDay = r.sold > 0 ? r.sold / windowDays : 0;
  const left = ref == null ? null : Math.max(0, ref - r.pending);
  const coverDays = perDay > 0 && left != null ? left / perDay : null;
  const flags: StockFlag[] = [];
  const listed = ONLINE_STOCK_SHOPS.some((s) => r.shops[s]);
  if (!listed) { if (r.sold > 0 || r.pending > 0) flags.push("not_listed"); return { ref, min, perDay, coverDays, flags }; }
  if (vals.length && vals.every((n) => n <= 0)) flags.push("out_all");
  else if (vals.some((n) => n <= 0)) flags.push("out_some");
  if (r.sold > 0 && vals.some((n) => n <= 0)) flags.push("sold_out");
  // มีสต๊อกกลางแล้ว = เทียบร้านกับสต๊อกกลาง · ยังไม่ตั้งยอด = เทียบร้านกันเอง (แบบเดิม)
  if (centralStock(r) != null ? shopGaps(r).length > 0 : ref != null && min != null && ref - min > MISMATCH_TOLERANCE) flags.push("mismatch");
  if (ref != null && ref > 0 && ref <= r.low_at) flags.push("low");
  if (coverDays != null && coverDays < COVER_WARN_DAYS && !flags.includes("out_all")) flags.push("refill");
  if (vals.includes(PLACEHOLDER_QTY)) flags.push("placeholder");
  return { ref, min, perDay, coverDays, flags };
}

/** กลุ่มที่กดการ์ดตัวเลขด้านบนเพื่อกรอง */
export type StockView = "all" | "attention" | "urgent" | "review" | "later" | "mismatch" | "sold_out" | "low" | "not_listed" | "pending";
/** "ต้องดู" แบ่ง 3 ระดับ (สเปก 6 ธ.ค. ข้อ 3 · เจ้าของเลือกข้อเสนอ 1) — แต่ละ SKU อยู่ระดับเดียว (ระดับสูงสุดที่เข้าเงื่อนไข) */
export type StockTier = "urgent" | "review" | "later";
export function stockTier(r: OnlineStockRow, d: StockDerived = deriveStock(r)): StockTier | null {
  const c = centralStock(r);
  if (d.flags.includes("sold_out") || (r.pending > 0 && c != null && c < 0)) return "urgent";
  if (d.flags.some((f) => f === "mismatch" || f === "low" || f === "refill" || f === "out_all" || f === "out_some")) return r.sold > 0 || r.pending > 0 ? "review" : "later";
  if (d.flags.includes("not_listed")) return "later";
  return null;
}
export const STOCK_VIEWS: { key: StockView; label: string; label_en: string; hint: string; hint_en: string }[] = [
  { key: "all", label: "SKU ทั้งหมด", label_en: "All SKUs", hint: "ทุกตัวที่อยู่บนร้าน หรือขาย/รอส่งใน 30 วัน", hint_en: "Everything listed on a shop, or sold / waiting to ship in 30 days" },
  { key: "urgent", label: "ด่วน", label_en: "Urgent", hint: "ขายได้แต่บางร้านหมด หรือออเดอร์รอส่งมากกว่าของที่มี — ทำวันนี้", hint_en: "Selling but out in some shops, or more to ship than in stock — do today" },
  { key: "review", label: "ควรดู", label_en: "Review", hint: "มียอดขาย/รอส่ง แต่ร้านโชว์ไม่ตรง ใกล้หมด หรือควรเติม", hint_en: "Has sales / orders but shops differ, low, or needs refill" },
  { key: "later", label: "ไว้ทีหลัง", label_en: "Later", hint: "ไม่มียอดขาย 30 วัน หรือขายแต่ไม่อยู่บนร้าน", hint_en: "No sales in 30 days, or sold but not listed" },
  { key: "mismatch", label: "ร้านโชว์ไม่ตรงกัน", label_en: "Shops differ", hint: `ยอดต่างกันเกิน ${MISMATCH_TOLERANCE} ชิ้น — เสี่ยงขายเกิน/เสียยอด`, hint_en: `Off by more than ${MISMATCH_TOLERANCE} — risk of overselling / lost sales` },
  { key: "sold_out", label: "ขายได้แต่หมด", label_en: "Selling but out", hint: "ขายใน 30 วัน แต่บางร้าน/ทุกร้านขึ้น 0", hint_en: "Sold in 30 days but some / all shops show 0" },
  { key: "low", label: "ใกล้หมด / ควรเติม", label_en: "Low / refill", hint: `เหลือ ≤ จุดเตือน หรือพอขาย < ${COVER_WARN_DAYS} วัน`, hint_en: `At or below the alert level, or less than ${COVER_WARN_DAYS} days left` },
  { key: "not_listed", label: "ขายแต่ไม่อยู่บนร้าน", label_en: "Sold, not listed", hint: "มีออเดอร์ แต่หารายการบนร้านด้วยรหัสนี้ไม่เจอ", hint_en: "Has orders but no shop listing with this code" },
  { key: "pending", label: "มีออเดอร์รอส่ง", label_en: "Waiting to ship", hint: "ออเดอร์ใหม่/ยืนยัน/แพ็กแล้ว ยังไม่ส่ง", hint_en: "New / confirmed / packed orders not shipped yet" },
];

const ATTENTION: StockFlag[] = ["out_all", "out_some", "sold_out", "mismatch", "low", "refill", "not_listed"];
export function inView(view: StockView, r: OnlineStockRow, d: StockDerived = deriveStock(r)): boolean {
  switch (view) {
    case "all": return true;
    case "attention": return d.flags.some((f) => ATTENTION.includes(f));
    case "urgent": case "review": case "later": return stockTier(r, d) === view;
    case "mismatch": return d.flags.includes("mismatch");
    case "sold_out": return d.flags.includes("sold_out");
    case "low": return d.flags.includes("low") || d.flags.includes("refill");
    case "not_listed": return d.flags.includes("not_listed");
    case "pending": return r.pending > 0;
  }
}

export function countViews(rows: OnlineStockRow[]): Record<StockView, number> {
  const keys: StockView[] = ["attention", ...STOCK_VIEWS.map((v) => v.key)];   // "ต้องดู" รวมไม่มีการ์ดแล้ว แต่ลิงก์ ?view=attention ยังใช้ได้
  const out = Object.fromEntries(keys.map((k) => [k, 0])) as Record<StockView, number>;
  for (const r of rows) { const d = deriveStock(r); for (const k of keys) if (inView(k, r, d)) out[k]++; }
  return out;
}

/** ค้นด้วยรหัส/ชื่อ/รหัสรุ่น (ไม่สนตัวพิมพ์) */
export function matchesSearch(r: Pick<OnlineStockRow, "code" | "name" | "parent_code" | "color">, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [r.code, r.name, r.parent_code, r.color].some((v) => (v ?? "").toLowerCase().includes(s));
}

/** "พอขายอีก" เป็นข้อความ */
export function coverLabel(days: number | null): string {
  if (days == null) return "—";
  if (days < 1) return tr("< 1 วัน", "< 1 day");
  if (days >= 365) return tr("> 1 ปี", "> 1 year");
  return tr(`${Math.floor(days)} วัน`, `${Math.floor(days)} days`);
}

/** จำนวนที่แนะนำให้เติม = พอขาย COVER_WARN_DAYS×2 วัน (ปัดขึ้น) − ของที่เหลือ · อย่างน้อย 1 */
export function suggestRefillQty(r: OnlineStockRow, d: StockDerived = deriveStock(r)): number {
  const target = Math.ceil(d.perDay * COVER_WARN_DAYS * 2);
  // ของที่เหลือ: ตั้งยอดคลังออนไลน์แล้ว = สต๊อกกลาง (ของจริง − จอง) · ยังไม่ตั้ง = ยอดร้านสูงสุด − รอส่ง (เดิม)
  //   (ที่สั่งค้างรับ หักต่อในป๊อปสร้างใบขอซื้อ — PrCreateModal subtractOpen · เจ้าของเลือก 2026-12-17 ข้อ 3)
  const central = centralStock(r);
  const left = central != null ? Math.max(0, central) : Math.max(0, (d.ref ?? 0) - r.pending);
  return Math.max(1, target - left);
}

/** แถวในแท็บ "สั่งซื้อเติม" (components/online-stock/refill-view) */
export type RefillCandidate = {
  sku_id: string; code: string; name_text: string; row: OnlineStockRow;
  /** เหลือขายได้ (สต๊อกกลาง หรือ ยอดร้าน − รอส่ง ถ้ายังไม่ตั้งยอดคลัง) */
  left: number;
  /** true = ยังไม่ตั้งยอดคลังออนไลน์ ใช้ยอดบนร้านแทน */
  from_shop: boolean;
  sold: number; cover_days: number | null; suggest: number;
};
/**
 * ตัวที่ควรสั่งซื้อเติมคลังออนไลน์ (เจ้าของเลือก 2026-12-17) = มียอดขาย และ (เหลือ ≤ จุดเตือน หรือ พอขายไม่ถึง COVER_WARN_DAYS วัน)
 *   ไม่รู้ยอดเลย (ไม่ตั้งยอดคลัง + ร้านไม่ส่งตัวเลข) = ไม่เดา ข้ามไป · เรียงพอขายน้อยสุดก่อน
 */
export function refillCandidates(rows: OnlineStockRow[], windowDays = SALES_WINDOW_DAYS): RefillCandidate[] {
  const out: RefillCandidate[] = [];
  for (const r of rows) {
    const d = deriveStock(r, windowDays);
    if (!(d.perDay > 0)) continue;
    const central = centralStock(r);
    if (central == null && d.ref == null) continue;
    const left = central != null ? Math.max(0, central) : Math.max(0, (d.ref ?? 0) - r.pending);
    const cover = left / d.perDay;
    if (!(left <= r.low_at || cover < COVER_WARN_DAYS)) continue;
    out.push({ sku_id: r.sku_id, code: r.code, name_text: displayName(r), row: r, left, from_shop: central == null, sold: r.sold, cover_days: Math.floor(cover), suggest: suggestRefillQty(r, d) });
  }
  return out.sort((a, b) => (a.cover_days ?? 0) - (b.cover_days ?? 0) || b.sold - a.sold);
}

// ───────── จุดเตือนใกล้หมด (ui_config) ─────────

export const LOW_RULES_KEY = "online_stock_low_rules";
export type LowRules = { default: number; parents: Record<string, number> };

const cleanQty = (v: unknown): number | null => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= LOW_AT_MAX ? n : null;
};

/** ค่าที่อ่านจาก ui_config → กติกาที่ใช้ได้ (ผิดรูป = ค่าเริ่ม) */
export function normalizeLowRules(raw: unknown): LowRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const parents: Record<string, number> = {};
  const p = o.parents && typeof o.parents === "object" && !Array.isArray(o.parents) ? o.parents as Record<string, unknown> : {};
  for (const [k, v] of Object.entries(p)) { const n = cleanQty(v); if (k && n != null) parents[k] = n; }
  return { default: cleanQty(o.default) ?? DEFAULT_LOW_AT, parents };
}

export function lowAtFor(rules: LowRules, parentId: string | null): { lowAt: number; custom: boolean } {
  const v = parentId ? rules.parents[parentId] : undefined;
  return v != null ? { lowAt: v, custom: true } : { lowAt: rules.default, custom: false };
}

/** ตั้งจุดเตือนของรุ่น (null = กลับไปใช้ค่าเริ่ม) — คืนกติกาใหม่ ไม่แก้ของเดิม */
export function setParentLowAt(rules: LowRules, parentId: string, value: number | null): LowRules {
  const parents = { ...rules.parents };
  const n = value == null ? null : cleanQty(value);
  if (n == null) delete parents[parentId]; else parents[parentId] = n;
  return { default: rules.default, parents };
}

export function setDefaultLowAt(rules: LowRules, value: number): LowRules {
  return { default: cleanQty(value) ?? rules.default, parents: { ...rules.parents } };
}

// ───────── ประวัติเคลื่อนไหวในลิ้นชัก ─────────

export type StockEventKind = "sale" | "cancel" | "return" | "move";
export const EVENT_META: Record<StockEventKind, { label: string; label_en: string; icon: string }> = {
  sale: { label: "ขายออก", label_en: "Sold", icon: "i:shopping-cart" },
  cancel: { label: "ยกเลิก", label_en: "Cancelled", icon: "i:x" },
  return: { label: "รับคืน", label_en: "Returned", icon: "i:package-import" },
  move: { label: "ปรับ/โอนคลัง", label_en: "Adjust / transfer", icon: "i:arrows-exchange" },
};
export type StockEvent = { at: string; kind: StockEventKind; qty: number; label: string; sub: string | null; href: string | null };

/** เรียงใหม่สุดก่อน · รับคืน/ปรับคลังเก็บไว้ทุกรายการ · ขาย/ยกเลิก เติมจนครบ limit (ของขายดีมีออเดอร์เยอะ ไม่ให้ดันรายการอื่นหาย) */
export function sortEvents(events: StockEvent[], limit = 150): StockEvent[] {
  const byNew = (a: StockEvent, b: StockEvent) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const keep = events.filter((e) => e.kind === "return" || e.kind === "move");
  const sales = events.filter((e) => e.kind === "sale" || e.kind === "cancel").sort(byNew).slice(0, Math.max(0, limit - keep.length));
  return [...keep, ...sales].sort(byNew);
}
