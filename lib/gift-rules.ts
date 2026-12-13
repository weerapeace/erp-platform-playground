/**
 * 🎁 ของแถมตามยอด (ขั้นบันได) — กติกากลาง (pure · ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์ lib/__tests__/gift-rules.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-13: หน้าตั้งกติกาแบบ A + ข้อเสนอ 1 บังคับยิง/ติ๊กของแถมก่อนจบ · 2 ลองย้อนหลัง 30 วัน
 *   · 3 ป้ายในคิว + ของแถมที่ต้องเตรียม · 4 รายงานของแถมที่แจกไป · 5 ตัดสต๊อกของแถมตอนแพ็คเสร็จ (สวิตช์ ค่าเริ่มปิด)
 * ที่เก็บ: gift_rules (กติกา) · packing_sessions.gifts (ของแถมที่ควรได้/ใส่จริงต่อการแพ็ค) · ui_config gift_rules_settings
 * ตัวดึง/ตัวเขียน lib/gift-rules-server · API /api/gift-rules · หน้า /master/gift-rules · หน้าแพ็ค /packing · คู่มือ docs/gift-rules.md
 *
 * ฐานยอด (เช็กจากข้อมูลจริง 2026-12-13):
 *   items  = ยอดสินค้าหลังส่วนลดร้าน (จำนวน × ราคาในรายการสินค้า · ไม่รวมค่าส่ง) — ครบทุกร้าน
 *   shop   = หลังหักคูปอง/โปรของร้าน (ไม่หักส่วนที่แพลตฟอร์มออกให้) — Shopee ใช้ seller_voucher จากรายได้ (มี ~97% ตอนรอแพ็ค) · Lazada voucher_seller · TikTok sub_total
 *   buyer  = ยอดที่ลูกค้าจ่ายจริง (หักทุกส่วนลด/คูปอง/coins + ค่าส่ง) — Shopee total · Lazada price − voucher + ค่าส่ง · TikTok total_amount
 *   payout = เงินเข้าร้านหลังหักค่าธรรมเนียม — Shopee escrow (ตัวจริง) · ร้านอื่น/ยังไม่รู้ = ประมาณด้วย % (ติดป้าย "ประมาณ")
 * ห้าม import "@/..." (ใช้ในเทสต์ได้ตรง ๆ)
 */

export type GiftBasis = "items" | "shop" | "buyer" | "payout";
export const GIFT_BASES: { key: GiftBasis; th: string; en: string; hintTh: string; hintEn: string }[] = [
  { key: "items", th: "ยอดสินค้า หลังส่วนลดร้าน", en: "Item value after shop discount", hintTh: "ราคาขายในร้าน ไม่รวมค่าส่ง ยังไม่หักคูปอง · ครบทุกร้าน", hintEn: "Shop selling price, no shipping, before coupons · all shops" },
  { key: "shop", th: "หลังหักคูปอง/โปรของร้าน", en: "After the shop's own coupons", hintTh: "ไม่หักส่วนที่แพลตฟอร์มออกให้ · ครบทุกร้าน", hintEn: "Platform-funded discounts not deducted · all shops" },
  { key: "buyer", th: "ยอดที่ลูกค้าจ่ายจริง", en: "What the customer paid", hintTh: "หักทุกส่วนลด/คูปอง/coins + ค่าส่ง · ครบทุกร้าน", hintEn: "After every discount/coupon/coin, incl. shipping · all shops" },
  { key: "payout", th: "เงินเข้าร้าน (หลังหักค่าธรรมเนียม)", en: "Payout (after platform fees)", hintTh: "Shopee ตัวจริง · ร้านอื่นประมาณจาก % ค่าธรรมเนียม", hintEn: "Shopee actual · others estimated from fee %" },
];
export const isGiftBasis = (v: unknown): v is GiftBasis => v === "items" || v === "shop" || v === "buyer" || v === "payout";
export const giftBasisLabel = (b: GiftBasis, lang: "th" | "en" = "th") => { const x = GIFT_BASES.find((g) => g.key === b); return x ? (lang === "en" ? x.en : x.th) : b; };

export type GiftMode = "top" | "stack";
export type GiftOutOfStock = "lower" | "substitute" | "show";
export type GiftItem = { sku_id: string; code: string; name: string; qty: number };
export type GiftTier = { min: number; items: GiftItem[]; choose_one: boolean };
export type GiftNeed = { kind: "sku" | "parent"; id: string; code: string; name: string };
export type GiftConditions = {
  platforms: string[];          // รหัสช่องทาง (ว่าง = ทุกช่องทาง)
  brand_ids: string[];          // ว่าง = ทุกแบรนด์
  need: GiftNeed[];             // ต้องมีสินค้าเหล่านี้ในออเดอร์ (ว่าง = ไม่บังคับ)
  need_qty: number | null;      // อย่างน้อยกี่ชิ้น (ว่าง = 1)
  count_only_matching: boolean; // นับยอดเฉพาะสินค้าที่เข้าเงื่อนไข
  new_customer: boolean;        // เฉพาะลูกค้าใหม่ (เช็กจากชื่อ — ได้เฉพาะร้านที่ไม่ปิดชื่อ เช่น Shopee)
  skip_if_platform_gift: boolean; // ออเดอร์มีของแถมจากโปรร้านค้าแล้ว (บรรทัดราคา 0) = ไม่แถมซ้ำ
  combine: boolean;             // รวมกับกติกาอื่นได้ (ไม่ติ๊ก = กติกาแรกที่เข้าเงื่อนไขเท่านั้น)
};
export type GiftRule = {
  id: string; name: string; name_en: string | null; is_active: boolean;
  starts_at: string | null; ends_at: string | null;
  basis: GiftBasis; mode: GiftMode; tiers: GiftTier[]; conditions: GiftConditions;
  quota: number | null; out_of_stock: GiftOutOfStock; substitutes: GiftItem[]; sort: number; note: string | null;
};

export const emptyConditions = (): GiftConditions => ({ platforms: [], brand_ids: [], need: [], need_qty: null, count_only_matching: false, new_customer: false, skip_if_platform_gift: true, combine: false });

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const num = (v: unknown): number | null => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v: unknown, max = 200): string => (v == null ? "" : String(v)).trim().slice(0, max);
const r0 = (n: number) => Math.round(n * 100) / 100;
const isUuid = (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// ── ยอดของออเดอร์ตามฐานต่าง ๆ ─────────────────────────────────────────────

/** ข้อมูลยอดเงินจากออเดอร์ (ส่วนที่ต้องอ่านจาก platform_orders.raw) */
export type GiftAmountSource = {
  platform: string | null;
  total: number | null;
  items: { qty: number; price: number | null }[];
  shopeeIncome?: unknown;   // raw.shopee_income {escrow, buyer_paid, lines:[{key, amount}]}
  lazada?: unknown;         // raw.lazada {price, voucher, voucher_seller, voucher_platform, shipping_fee}
  lazadaIncome?: unknown;   // raw.lazada_income {escrow, rows, lines}
  tiktokPayment?: unknown;  // raw.tiktok.payment {sub_total, seller_discount, platform_discount, shipping_fee, total_amount}
  lineShopping?: unknown;   // raw.line_shopping {subtotal, discount, shipping}
};
export type GiftAmounts = Record<GiftBasis, number | null> & { estimated: Partial<Record<GiftBasis, boolean>> };

/** ช่องทางขายตรง (ไม่มีค่าธรรมเนียมแพลตฟอร์ม) — ชุดเดียวกับ lib/order-profit-calc NO_FEE_PLATFORMS */
const NO_FEE = new Set(["line_oa", "website", "facebook", "instagram"]);
const linesOf = (inc: unknown): { key: string; amount: number }[] => {
  const l = obj(inc)?.lines;
  return Array.isArray(l) ? l.map((x) => ({ key: str(obj(x)?.key, 80), amount: num(obj(x)?.amount) ?? 0 })) : [];
};

/** ยอดตามฐานทั้ง 4 แบบ · feePct = % ค่าธรรมเนียมประมาณของช่องทางนี้ (ใช้เมื่อยังไม่มีเงินเข้าร้านจริง · ว่าง = ประมาณไม่ได้) */
export function orderGiftAmounts(src: GiftAmountSource, feePct: number | null = null): GiftAmounts {
  const est: Partial<Record<GiftBasis, boolean>> = {};
  const sum = src.items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const total = num(src.total);
  let items: number | null = sum > 0 ? r0(sum) : total;
  let shop: number | null = items;
  let buyer: number | null = total;
  let payout: number | null = null;
  const p = src.platform ?? "";
  const feeEst = (base: number | null) => (base != null && feePct != null && feePct >= 0 && feePct < 100 ? r0(base * (1 - feePct / 100)) : null);

  if (p === "shopee") {
    const inc = obj(src.shopeeIncome);
    if (inc) {
      const sv = linesOf(inc).filter((l) => l.key === "seller_voucher").reduce((a, l) => a + l.amount, 0);   // ติดลบ
      shop = items != null ? r0(items + sv) : null;
      const esc = num(inc.escrow);
      if (esc != null) payout = esc;
    } else est.shop = true;   // ยังไม่รู้คูปองร้าน (Shopee ยังไม่ส่งรายได้) = ใช้ยอดสินค้าแทน
  } else if (p === "lazada") {
    const lz = obj(src.lazada);
    const price = num(lz?.price) ?? items;
    if (items == null) items = price;
    shop = items != null ? r0(items - (num(lz?.voucher_seller) ?? 0)) : null;
    if (price != null) buyer = r0(Math.max(0, price - (num(lz?.voucher) ?? 0)) + (num(lz?.shipping_fee) ?? 0));
    const li = obj(src.lazadaIncome);
    const esc = num(li?.escrow);
    if (li && esc != null && (num(li.rows) ?? 0) > 0) {
      // ตัดรอบมาบางส่วน (Item Price Credit < ยอดสินค้า) = ยังไม่ใช่ตัวจริง (เหมือน lib/order-profit-calc isPartialIncome)
      const credit = linesOf(li).filter((l) => /^item price credit$/i.test(l.key)).reduce((a, l) => a + l.amount, 0);
      if (!(items != null && credit < items - 1)) payout = esc;
    }
  } else if (p === "tiktok") {
    const tp = obj(src.tiktokPayment);
    const sub = num(tp?.sub_total);
    if (items == null) items = sub;
    shop = sub ?? items;
    buyer = num(tp?.total_amount) ?? total;
  } else if (p === "line_shopping") {
    const ls = obj(src.lineShopping);
    const subtotal = num(ls?.subtotal);
    if (items == null) items = subtotal;
    shop = (subtotal ?? items) != null ? r0((subtotal ?? items ?? 0) - (num(ls?.discount) ?? 0)) : null;
    const shipObj = obj(ls?.shipping);
    const ship = num(ls?.shipping) ?? num(shipObj?.fee) ?? num(shipObj?.price) ?? num(shipObj?.amount) ?? 0;
    if (buyer == null && shop != null) buyer = r0(shop + ship);
  }
  if (buyer == null) buyer = shop;
  if (payout == null) {
    if (!p || NO_FEE.has(p)) payout = shop;   // ขายตรง ไม่มีค่าธรรมเนียมแพลตฟอร์ม
    else { payout = feeEst(shop); if (payout != null) est.payout = true; }
  }
  return { items, shop, buyer, payout, estimated: est };
}

/** ยอดตามฐานที่เลือก · ฐานนั้นไม่มีข้อมูล (เช่น เงินเข้าร้านของร้านที่ยังไม่ตั้ง %) = ใช้ "หลังหักคูปองร้าน" แทน + บอกว่าใช้แทน */
export function basisAmount(a: GiftAmounts, basis: GiftBasis): { amount: number | null; estimated: boolean; fallback: GiftBasis | null } {
  const v = a[basis];
  if (v != null) return { amount: v, estimated: !!a.estimated[basis], fallback: null };
  for (const fb of ["shop", "items", "buyer"] as GiftBasis[]) if (fb !== basis && a[fb] != null) return { amount: a[fb], estimated: true, fallback: fb };
  return { amount: null, estimated: false, fallback: null };
}

// ── ตรวจเงื่อนไข + เลือกขั้น ─────────────────────────────────────────────

export type GiftOrderLine = { sku_id: string | null; parent_id: string | null; qty: number; price: number | null };
export type GiftOrderCtx = {
  platform: string | null; brand_id: string | null; ordered_at: string | null;
  amounts: GiftAmounts; lines: GiftOrderLine[];
  /** ออเดอร์มีบรรทัดราคา 0 (ของแถมจากโปรของร้านค้าบนแพลตฟอร์ม) */
  hasPlatformGift: boolean;
  /** ลูกค้าใหม่ไหม (null = เช็กไม่ได้ เช่น ร้านปิดชื่อลูกค้า) — คิดเฉพาะเมื่อมีกติกาที่ต้องใช้ */
  newCustomer: boolean | null;
};

const needMatch = (c: GiftConditions, l: GiftOrderLine) => c.need.some((n) => (n.kind === "sku" ? n.id === l.sku_id : n.id === l.parent_id));

export type RuleCheck = { ok: true } | { ok: false; th: string; en: string };
/** กติกานี้ใช้กับออเดอร์นี้ได้ไหม (ยังไม่ดูยอด) · ignoreActive = ลองกติกาที่ยังไม่เปิด (หน้าทดลอง) */
export function ruleCheck(rule: GiftRule, ctx: GiftOrderCtx, opts: { ignoreActive?: boolean } = {}): RuleCheck {
  const c = rule.conditions;
  if (!rule.is_active && !opts.ignoreActive) return { ok: false, th: "กติกายังไม่เปิดใช้", en: "Rule is not active" };
  if (!rule.tiers.length) return { ok: false, th: "ยังไม่ได้ตั้งขั้นบันได", en: "No tiers set" };
  const at = ctx.ordered_at ? Date.parse(ctx.ordered_at) : NaN;
  if (rule.starts_at && (!Number.isFinite(at) || at < Date.parse(rule.starts_at))) return { ok: false, th: "สั่งก่อนช่วงวันที่ของกติกา", en: "Ordered before the rule's dates" };
  if (rule.ends_at && (!Number.isFinite(at) || at > Date.parse(rule.ends_at))) return { ok: false, th: "สั่งหลังช่วงวันที่ของกติกา", en: "Ordered after the rule's dates" };
  if (c.platforms.length && !c.platforms.includes(ctx.platform ?? "")) return { ok: false, th: "ไม่ใช่ช่องทางที่ร่วมรายการ", en: "Channel not included" };
  if (c.brand_ids.length && !c.brand_ids.includes(ctx.brand_id ?? "")) return { ok: false, th: "ไม่ใช่แบรนด์ที่ร่วมรายการ", en: "Brand not included" };
  if (c.skip_if_platform_gift && ctx.hasPlatformGift) return { ok: false, th: "มีของแถมจากโปรร้านค้าแล้ว (ไม่แถมซ้ำ)", en: "Already has a free gift from a shop promo" };
  if (c.need.length) {
    const q = ctx.lines.filter((l) => needMatch(c, l)).reduce((a, l) => a + (Number(l.qty) || 0), 0);
    if (q < Math.max(1, c.need_qty ?? 1)) return { ok: false, th: `ไม่มีสินค้าที่กำหนด (ต้อง ${Math.max(1, c.need_qty ?? 1)} ชิ้น มี ${q})`, en: `Required products missing (need ${Math.max(1, c.need_qty ?? 1)}, has ${q})` };
  }
  if (c.new_customer) {
    if (ctx.newCustomer == null) return { ok: false, th: "เช็กลูกค้าใหม่ไม่ได้ (ร้านนี้ปิดชื่อลูกค้า)", en: "Can't tell if the customer is new (name hidden by the shop)" };
    if (!ctx.newCustomer) return { ok: false, th: "ไม่ใช่ลูกค้าใหม่", en: "Not a new customer" };
  }
  return { ok: true };
}

/** ยอดที่ใช้เทียบขั้นของกติกานี้ (นับเฉพาะสินค้าที่เข้าเงื่อนไข = ตัดสัดส่วนตามมูลค่าสินค้า) */
export function ruleAmount(rule: GiftRule, ctx: GiftOrderCtx): { amount: number | null; estimated: boolean; fallback: GiftBasis | null } {
  const b = basisAmount(ctx.amounts, rule.basis);
  const c = rule.conditions;
  if (b.amount == null || !c.count_only_matching || !c.need.length) return b;
  const all = ctx.lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  const part = ctx.lines.filter((l) => needMatch(c, l)).reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0);
  if (!(all > 0)) return b;
  return { ...b, amount: r0(b.amount * (part / all)) };
}

/** ขั้นที่ถึง (เรียงน้อย → มาก) · top = ขั้นสูงสุดขั้นเดียว · stack = ทุกขั้นที่ถึง */
export function pickTiers(tiers: readonly GiftTier[], amount: number | null, mode: GiftMode): GiftTier[] {
  if (amount == null) return [];
  const reached = [...tiers].sort((a, b) => a.min - b.min).filter((t) => amount >= t.min);
  if (!reached.length) return [];
  return mode === "stack" ? reached : [reached[reached.length - 1]];
}

/** ของแถม 1 รายการที่ต้องใส่ (choose_one = เลือกได้ 1 จาก options · sku_id ว่าง) */
export type GiftPick = {
  rule_id: string; tier_min: number;
  sku_id: string | null; code: string; name: string; qty: number;
  options: GiftItem[] | null;
  substitute: boolean; out_of_stock: boolean;
};
export type GiftOutcome = {
  rule_id: string; rule_name: string; rule_name_en: string | null;
  basis: GiftBasis; amount: number | null; estimated: boolean; fallback: GiftBasis | null;
  tier_mins: number[]; picks: GiftPick[]; notes: { th: string; en: string }[];
};
export type GiftSkip = { rule_id: string; rule_name: string; th: string; en: string; amount?: number | null };
export type GiftEval = { applied: GiftOutcome[]; skipped: GiftSkip[] };

const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;

/**
 * ของแถมของออเดอร์ 1 ใบ
 *  used  = กติกานี้แจกไปแล้วกี่ออเดอร์ (เทียบโควตา)
 *  stock = จำนวนคงเหลือต่อ SKU (ส่งเมื่อเปิด "เช็กสต๊อกของแถม" เท่านั้น · ไม่ส่ง = ไม่สนสต๊อก)
 */
export function evaluateGifts(rules: readonly GiftRule[], ctx: GiftOrderCtx, opts: { used?: ReadonlyMap<string, number>; stock?: ReadonlyMap<string, number> | null; ignoreActive?: boolean } = {}): GiftEval {
  const applied: GiftOutcome[] = [];
  const skipped: GiftSkip[] = [];
  const stockLeft = opts.stock ? new Map(opts.stock) : null;
  const hasStock = (it: GiftItem) => !stockLeft || (stockLeft.get(it.sku_id) ?? 0) >= it.qty;
  const take = (it: GiftItem) => { if (stockLeft) stockLeft.set(it.sku_id, (stockLeft.get(it.sku_id) ?? 0) - it.qty); };
  const tierOk = (t: GiftTier) => (t.choose_one ? t.items.some(hasStock) : t.items.every(hasStock));
  let exclusiveTaken: string | null = null;
  for (const rule of [...rules].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))) {
    const chk = ruleCheck(rule, ctx, opts);
    if (!chk.ok) { skipped.push({ rule_id: rule.id, rule_name: rule.name, th: chk.th, en: chk.en }); continue; }
    if (!rule.conditions.combine && exclusiveTaken) { skipped.push({ rule_id: rule.id, rule_name: rule.name, th: `ใช้กติกา "${exclusiveTaken}" แล้ว (ไม่รวมกับกติกาอื่น)`, en: `Rule "${exclusiveTaken}" already applied (not combinable)` }); continue; }
    const used = opts.used?.get(rule.id) ?? 0;
    if (rule.quota != null && used >= rule.quota) { skipped.push({ rule_id: rule.id, rule_name: rule.name, th: `ครบโควตา ${rule.quota} ออเดอร์แล้ว`, en: `Quota of ${rule.quota} orders reached` }); continue; }
    const amt = ruleAmount(rule, ctx);
    let tiers = pickTiers(rule.tiers, amt.amount, rule.mode);
    if (!tiers.length) { skipped.push({ rule_id: rule.id, rule_name: rule.name, th: amt.amount == null ? "ไม่รู้ยอดของออเดอร์นี้" : `ยอด ${baht(amt.amount)} ยังไม่ถึงขั้นแรก`, en: amt.amount == null ? "Order amount unknown" : `Amount ${baht(amt.amount)} below the first tier`, amount: amt.amount }); continue; }
    const notes: { th: string; en: string }[] = [];
    if (amt.fallback) notes.push({ th: `ฐานยอดที่ตั้งไม่มีข้อมูล ใช้ "${giftBasisLabel(amt.fallback)}" แทน`, en: `Chosen basis unavailable — used "${giftBasisLabel(amt.fallback, "en")}" instead` });
    // ของแถมหมด (เช็กเฉพาะเมื่อเปิดเช็กสต๊อก)
    if (stockLeft && rule.out_of_stock === "lower") {
      if (rule.mode === "top") {
        const reached = [...rule.tiers].sort((a, b) => b.min - a.min).filter((t) => amt.amount != null && amt.amount >= t.min);
        const ok = reached.find(tierOk);
        if (ok && ok.min !== tiers[0].min) notes.push({ th: `ขั้น ${baht(tiers[0].min)} ของหมด → ลดเป็นขั้น ${baht(ok.min)}`, en: `Tier ${baht(tiers[0].min)} out of stock → lowered to ${baht(ok.min)}` });
        if (!ok) notes.push({ th: "ของแถมหมดทุกขั้น", en: "Gifts out of stock at every tier" });
        tiers = ok ? [ok] : [];
      } else {
        const keep = tiers.filter(tierOk);
        if (keep.length < tiers.length) notes.push({ th: `ของหมด ข้าม ${tiers.length - keep.length} ขั้น`, en: `Out of stock — skipped ${tiers.length - keep.length} tier(s)` });
        tiers = keep;
      }
      if (!tiers.length) { skipped.push({ rule_id: rule.id, rule_name: rule.name, th: "ของแถมหมดสต๊อก", en: "Gifts out of stock", amount: amt.amount }); continue; }
    }
    const picks: GiftPick[] = [];
    for (const t of tiers) {
      if (t.choose_one && t.items.length > 1) {
        const avail = t.items.filter(hasStock);
        const opt = (avail.length ? avail : t.items).map((i) => ({ ...i }));
        const qty = Math.max(1, ...opt.map((o) => o.qty));
        picks.push({ rule_id: rule.id, tier_min: t.min, sku_id: null, code: opt.map((o) => o.code).join(" / "), name: opt.map((o) => o.name).join(" / "), qty, options: opt, substitute: false, out_of_stock: !avail.length });
        continue;
      }
      for (const it of t.items) {
        if (hasStock(it)) { take(it); picks.push({ rule_id: rule.id, tier_min: t.min, sku_id: it.sku_id, code: it.code, name: it.name, qty: it.qty, options: null, substitute: false, out_of_stock: false }); continue; }
        if (rule.out_of_stock === "substitute" && rule.substitutes.length && rule.substitutes.every(hasStock)) {
          notes.push({ th: `${it.name} หมด → ใช้ของแทน`, en: `${it.name} out of stock → substitute used` });
          for (const s of rule.substitutes) { take(s); picks.push({ rule_id: rule.id, tier_min: t.min, sku_id: s.sku_id, code: s.code, name: s.name, qty: s.qty, options: null, substitute: true, out_of_stock: false }); }
          continue;
        }
        notes.push({ th: `${it.name} สต๊อกไม่พอ — แจ้งหัวหน้า`, en: `${it.name} low on stock — tell a lead` });
        picks.push({ rule_id: rule.id, tier_min: t.min, sku_id: it.sku_id, code: it.code, name: it.name, qty: it.qty, options: null, substitute: false, out_of_stock: true });
      }
    }
    applied.push({ rule_id: rule.id, rule_name: rule.name, rule_name_en: rule.name_en, basis: rule.basis, amount: amt.amount, estimated: amt.estimated, fallback: amt.fallback, tier_mins: tiers.map((t) => t.min), picks, notes });
    if (!rule.conditions.combine) exclusiveTaken = rule.name;
  }
  return { applied, skipped };
}

// ── ตรวจข้อมูลที่ส่งมาบันทึก ──────────────────────────────────────────────

const cleanItems = (v: unknown, max = 10): GiftItem[] => (Array.isArray(v) ? v : []).slice(0, max)
  .map((x) => obj(x)).filter((x): x is Obj => !!x && isUuid(x.sku_id))
  .map((x) => ({ sku_id: String(x.sku_id), code: str(x.code, 80), name: str(x.name, 160), qty: Math.min(99, Math.max(1, Math.round(num(x.qty) ?? 1))) }));

export function cleanConditions(v: unknown): GiftConditions {
  const o = obj(v) ?? {};
  const strs = (x: unknown, max: number) => [...new Set((Array.isArray(x) ? x : []).map((s) => str(s, 60)).filter(Boolean))].slice(0, max);
  const need = (Array.isArray(o.need) ? o.need : []).slice(0, 50).map((x) => obj(x)).filter((x): x is Obj => !!x && isUuid(x.id) && (x.kind === "sku" || x.kind === "parent"))
    .map((x) => ({ kind: x.kind as "sku" | "parent", id: String(x.id), code: str(x.code, 80), name: str(x.name, 160) }));
  const nq = num(o.need_qty);
  return {
    platforms: strs(o.platforms, 20), brand_ids: strs(o.brand_ids, 20).filter(isUuid), need,
    need_qty: nq != null && nq >= 1 ? Math.min(999, Math.round(nq)) : null,
    count_only_matching: o.count_only_matching === true, new_customer: o.new_customer === true,
    skip_if_platform_gift: o.skip_if_platform_gift !== false, combine: o.combine === true,
  };
}

export function cleanTiers(v: unknown): GiftTier[] {
  const out = (Array.isArray(v) ? v : []).slice(0, 12).map((x) => obj(x)).filter((x): x is Obj => !!x)
    .map((x) => ({ min: Math.max(0, r0(num(x.min) ?? 0)), items: cleanItems(x.items), choose_one: x.choose_one === true }))
    .filter((t) => t.items.length > 0);
  out.sort((a, b) => a.min - b.min);
  return out;
}

/** รับค่าจากฟอร์ม → แถวที่บันทึกได้ · error = ข้อความภาษาคน (ไทย/อังกฤษ) */
export function cleanRuleInput(raw: unknown): { value: Omit<GiftRule, "id">; error: { th: string; en: string } | null } {
  const o = obj(raw) ?? {};
  const tiers = cleanTiers(o.tiers);
  const iso = (x: unknown) => { const s = str(x, 40); return s && Number.isFinite(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : null; };
  const q = num(o.quota);
  const value: Omit<GiftRule, "id"> = {
    name: str(o.name, 120), name_en: str(o.name_en, 120) || null, is_active: o.is_active === true,
    starts_at: iso(o.starts_at), ends_at: iso(o.ends_at),
    basis: isGiftBasis(o.basis) ? o.basis : "shop", mode: o.mode === "stack" ? "stack" : "top",
    tiers, conditions: cleanConditions(o.conditions),
    quota: q != null && q >= 1 ? Math.min(1_000_000, Math.round(q)) : null,
    out_of_stock: o.out_of_stock === "substitute" || o.out_of_stock === "show" ? o.out_of_stock : "lower",
    substitutes: cleanItems(o.substitutes), sort: Math.round(num(o.sort) ?? 0), note: str(o.note, 500) || null,
  };
  if (!value.name) return { value, error: { th: "ตั้งชื่อกติกาก่อน", en: "Give the rule a name" } };
  const mins = tiers.map((t) => t.min);
  if (new Set(mins).size !== mins.length) return { value, error: { th: "มีขั้นที่ยอดเท่ากัน — แต่ละขั้นต้องยอดไม่ซ้ำ", en: "Two tiers have the same amount — each tier needs its own amount" } };
  if (tiers.some((t) => !(t.min > 0))) return { value, error: { th: "ยอดของแต่ละขั้นต้องมากกว่า 0", en: "Each tier amount must be above 0" } };
  if (value.is_active && !tiers.length) return { value, error: { th: "เปิดใช้ไม่ได้ — ยังไม่มีขั้นที่มีของแถม", en: "Can't activate — no tier has a gift yet" } };
  if (value.starts_at && value.ends_at && value.ends_at < value.starts_at) return { value, error: { th: "วันสิ้นสุดอยู่ก่อนวันเริ่ม", en: "End date is before the start date" } };
  if (value.out_of_stock === "substitute" && !value.substitutes.length) return { value, error: { th: "เลือก \"ใช้ของแทน\" แล้ว — ใส่ของแทนอย่างน้อย 1 อย่าง", en: "\"Use a substitute\" chosen — add at least one substitute" } };
  return { value, error: null };
}

/** แถวจากฐานข้อมูล → GiftRule (ค่าผิดรูป = ค่าเริ่ม) */
export function ruleFromRow(r: Record<string, unknown>): GiftRule {
  const c = cleanRuleInput(r).value;
  return { ...c, id: String(r.id), is_active: r.is_active === true, name: str(r.name, 120) || "—", starts_at: r.starts_at ? String(r.starts_at) : null, ends_at: r.ends_at ? String(r.ends_at) : null };
}

// ── บันทึกของแถมตอนแพ็ค (packing_sessions.gifts) ──────────────────────────

export type PackGiftRow = {
  rule_id: string; rule_name: string; tier_min: number; basis: GiftBasis; amount: number | null; estimated: boolean;
  sku_id: string | null; code: string; name: string; qty: number; given: boolean; reason: string | null;
};
export function cleanPackGifts(v: unknown): PackGiftRow[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.slice(0, 30).map((x) => obj(x)).filter((x): x is Obj => !!x && isUuid(x.rule_id)).map((x) => ({
    rule_id: String(x.rule_id), rule_name: str(x.rule_name, 120), tier_min: r0(num(x.tier_min) ?? 0),
    basis: isGiftBasis(x.basis) ? x.basis : "shop", amount: num(x.amount), estimated: x.estimated === true,
    sku_id: isUuid(x.sku_id) ? String(x.sku_id) : null, code: str(x.code, 120), name: str(x.name, 200),
    qty: Math.min(99, Math.max(1, Math.round(num(x.qty) ?? 1))), given: x.given === true, reason: str(x.reason, 120) || null,
  }));
  return out.length ? out : null;
}

// ── สรุป (ลองย้อนหลัง · ของแถมที่ต้องเตรียม · รายงาน) ─────────────────────

export type GiftItemTotal = { sku_id: string | null; code: string; name: string; qty: number };
const addItem = (m: Map<string, GiftItemTotal>, p: { sku_id: string | null; code: string; name: string; qty: number }) => {
  const k = p.sku_id ?? `choice:${p.code}`;
  const g = m.get(k) ?? { sku_id: p.sku_id, code: p.code, name: p.name, qty: 0 };
  g.qty += p.qty; m.set(k, g);
};

/** รวมของแถมที่ต้องเตรียมจากหลายออเดอร์ (คิวรอแพ็ค) */
export function giftPrepList(outcomes: readonly GiftOutcome[][]): { orders: number; items: GiftItemTotal[] } {
  const m = new Map<string, GiftItemTotal>();
  let orders = 0;
  for (const o of outcomes) { if (!o.length) continue; orders++; for (const a of o) for (const p of a.picks) addItem(m, p); }
  return { orders, items: [...m.values()].sort((a, b) => b.qty - a.qty) };
}

export type GiftSimulation = {
  orders: number; matched: number;
  tiers: { min: number; orders: number }[];
  items: GiftItemTotal[];
  near: number;   // ยอดขาดอีกไม่เกิน 10% ถึงขั้นแรก (ลูกค้าที่ "เกือบได้")
  reasons: { th: string; en: string; orders: number }[];
  estimated: number;
};
/** ลองกติกาเดียวย้อนหลัง: ผลของแต่ละออเดอร์ (evaluateGifts กับกติกานั้นตัวเดียว) → สรุป */
export function summarizeSimulation(rule: GiftRule, evals: readonly GiftEval[]): GiftSimulation {
  const tiers = new Map<number, number>(rule.tiers.map((t) => [t.min, 0]));
  const items = new Map<string, GiftItemTotal>();
  const reasons = new Map<string, { th: string; en: string; orders: number }>();
  const first = rule.tiers.length ? Math.min(...rule.tiers.map((t) => t.min)) : 0;
  let matched = 0, near = 0, estimated = 0;
  for (const e of evals) {
    const a = e.applied.find((x) => x.rule_id === rule.id);
    if (a) {
      matched++; if (a.estimated) estimated++;
      for (const m of a.tier_mins) tiers.set(m, (tiers.get(m) ?? 0) + 1);
      for (const p of a.picks) addItem(items, p);
      continue;
    }
    const s = e.skipped.find((x) => x.rule_id === rule.id);
    if (!s) continue;
    const key = s.amount != null && first > 0 && s.amount < first ? "below" : s.th;
    if (key === "below" && s.amount != null && s.amount >= first * 0.9) near++;
    const lab = key === "below" ? { th: "ยอดยังไม่ถึงขั้นแรก", en: "Below the first tier" } : { th: s.th, en: s.en };
    const g = reasons.get(key) ?? { ...lab, orders: 0 };
    g.orders++; reasons.set(key, g);
  }
  return {
    orders: evals.length, matched,
    tiers: [...tiers.entries()].sort((a, b) => a[0] - b[0]).map(([min, orders]) => ({ min, orders })),
    items: [...items.values()].sort((a, b) => b.qty - a.qty),
    near, reasons: [...reasons.values()].sort((a, b) => b.orders - a.orders), estimated,
  };
}

export type GiftReportRow = { rule_id: string; rule_name: string; orders: number; given: number; skipped: number; tiers: { min: number; orders: number }[]; items: GiftItemTotal[]; days: { day: string; orders: number }[] };
/** รายงานของแถมที่แจกไปแล้ว จากบันทึกการแพ็ค (status done/problem · ไม่นับที่ยกเลิก) · day = วันที่แพ็ค (เวลาไทย YYYY-MM-DD) */
export function giftReport(sessions: readonly { order_id: string; day: string; gifts: PackGiftRow[] | null }[]): GiftReportRow[] {
  const by = new Map<string, { row: GiftReportRow; orderSet: Set<string>; tiers: Map<number, Set<string>>; items: Map<string, GiftItemTotal>; days: Map<string, Set<string>> }>();
  for (const s of sessions) for (const g of s.gifts ?? []) {
    let e = by.get(g.rule_id);
    if (!e) { e = { row: { rule_id: g.rule_id, rule_name: g.rule_name, orders: 0, given: 0, skipped: 0, tiers: [], items: [], days: [] }, orderSet: new Set(), tiers: new Map(), items: new Map(), days: new Map() }; by.set(g.rule_id, e); }
    e.orderSet.add(s.order_id);
    (e.tiers.get(g.tier_min) ?? e.tiers.set(g.tier_min, new Set()).get(g.tier_min)!).add(s.order_id);
    (e.days.get(s.day) ?? e.days.set(s.day, new Set()).get(s.day)!).add(s.order_id);
    if (g.given) { e.row.given += g.qty; addItem(e.items, g); } else e.row.skipped += g.qty;
  }
  return [...by.values()].map((e) => ({
    ...e.row, orders: e.orderSet.size,
    tiers: [...e.tiers.entries()].sort((a, b) => a[0] - b[0]).map(([min, s]) => ({ min, orders: s.size })),
    items: [...e.items.values()].sort((a, b) => b.qty - a.qty),
    days: [...e.days.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, s]) => ({ day, orders: s.size })),
  })).sort((a, b) => b.orders - a.orders);
}

/** รายการของแถมที่ตัดสต๊อกได้ (ใส่จริง · รู้ SKU) — รวมตาม SKU */
export function giftStockLines(gifts: readonly PackGiftRow[] | null): { sku_id: string; qty: number }[] {
  const m = new Map<string, number>();
  for (const g of gifts ?? []) if (g.given && g.sku_id) m.set(g.sku_id, (m.get(g.sku_id) ?? 0) + g.qty);
  return [...m.entries()].map(([sku_id, qty]) => ({ sku_id, qty }));
}

// ── ตั้งค่ารวม (ui_config gift_rules_settings) ─────────────────────────────

export const GIFT_SETTINGS_KEY = "gift_rules_settings";
export type GiftSettings = {
  check_stock: boolean;          // เช็กสต๊อกของแถม (ของหมด = ทำตามที่กติกาตั้ง)
  stock_deduct: boolean;         // ตัดสต๊อกของแถมตอนแพ็คเสร็จ (ข้อเสนอ 5 · ค่าเริ่มปิด)
  warehouse_id: string | null;   // คลังที่เก็บของแถม
  fee_pct: Record<string, number>; // % ค่าธรรมเนียมประมาณต่อช่องทาง (ใช้กับฐาน "เงินเข้าร้าน" ที่ยังไม่มีตัวจริง)
};
export function normalizeGiftSettings(raw: unknown): GiftSettings {
  const o = obj(raw) ?? {};
  const fee: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(o.fee_pct) ?? {})) { const n = num(v); if (n != null && n >= 0 && n < 100 && /^[a-z_]{2,30}$/.test(k)) fee[k] = r0(n); }
  return { check_stock: o.check_stock === true, stock_deduct: o.stock_deduct === true, warehouse_id: isUuid(o.warehouse_id) ? String(o.warehouse_id) : null, fee_pct: fee };
}
