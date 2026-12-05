/**
 * กำไร-ขาดทุนต่อออเดอร์ร้านออนไลน์ (ของกลาง · pure + เทสต์ lib/__tests__/order-profit-calc.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-30 (BigSeller → ERP ข้อ 3 · ผัง A แท็บ 3 มุม + ข้อเสนอ 1-6)
 *   กำไร = ยอดขาย − ร้านหัก (ค่าคอมฯ · ค่าบริการ · ค่าธุรกรรม · ค่าส่งที่ร้านออก · โฆษณา · ส่วนลดที่ร้านออก · คืนเงิน · อื่น ๆ) − ต้นทุนสินค้า − ค่าแพ็ก
 *   ยอดขาย = มูลค่าสินค้า (จำนวน × ราคาหลังส่วนลดร้าน · ตรงกับ Shopee) · ใบที่ไม่มีราคาสินค้า (Lazada จากเมล) = "Item Price Credit" จากรายได้จริง
 *   ร้านหักจริง = ยอดขาย − เงินเข้าร้าน (escrow) → แยกหมวดจากบรรทัดรายได้ · ส่วนที่จัดหมวดไม่ได้ = "อื่น ๆ" (ยอดรวมตรงเงินเข้าร้านเสมอ)
 *   ยังไม่รู้ค่าธรรมเนียม = ประมาณด้วย % จริงของร้านเดียวกันในช่วงนั้น → % ของช่องทาง → % ที่ตั้งเอง (ui_config platform_fee_rates) · ติดป้าย "ประมาณ"
 * หมวดค่าธรรมเนียม = feeCatOf ของ lib/marketing-profit-calc (ตัวเดียวกับแท็บค่าธรรมเนียมหน้าการตลาด) + เพิ่ม "ส่วนลดร้าน" / "คืนเงิน"
 * ห้าม import "@/..." (ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์)
 */
import { feeCatOf, incomeKnown, type FeeCat, type OrderIncome } from "./marketing-profit-calc";

export type DedCat = FeeCat | "discount" | "refund";
export const DED_CATS: { key: DedCat; label: string; color: string }[] = [
  { key: "commission", label: "ค่าคอมมิชชั่น", color: "#7c3aed" },
  { key: "service", label: "ค่าบริการ/โปรแกรม", color: "#0d9488" },
  { key: "transaction", label: "ค่าธุรกรรมชำระเงิน", color: "#ea580c" },
  { key: "shipping", label: "ค่าส่งที่ร้านออก", color: "#64748b" },
  { key: "ads", label: "ค่าโฆษณา/แอฟฟิลิเอต", color: "#db2777" },
  { key: "discount", label: "ส่วนลดที่ร้านออก", color: "#ca8a04" },
  { key: "refund", label: "คืนเงินผู้ซื้อ", color: "#dc2626" },
  { key: "other", label: "อื่น ๆ / ส่วนต่างราคา", color: "#a8a29e" },   // ติดลบ = ร้านได้เพิ่ม (เช่น ราคาที่ร้านคิดสูงกว่าราคาในรายการสินค้า)
];
const emptyDed = (): Record<DedCat, number> => ({ commission: 0, service: 0, transaction: 0, shipping: 0, ads: 0, discount: 0, refund: 0, other: 0 });
const r2 = (n: number) => Math.round(n * 100) / 100;

/** ช่องทางที่ไม่มีค่าธรรมเนียมแพลตฟอร์ม (ขายตรง) — ถ้าเจ้าของตั้ง % เองไว้ จะใช้ % นั้นแทน */
export const NO_FEE_PLATFORMS = ["line_oa", "website", "facebook", "instagram"] as const;

/** บรรทัดรายได้ → หมวดที่ร้านเสีย (null = ไม่ใช่ค่าใช้จ่าย เช่น ราคาสินค้า · ส่วนลดที่แพลตฟอร์มออกให้) */
export function dedCatOf(platform: string, key: string): DedCat | null {
  if (platform === "shopee") {
    if (key === "seller_voucher") return "discount";
    if (key === "return") return "refund";
    return feeCatOf(platform, key);
  }
  if (platform === "lazada") {
    const k = key.toLowerCase();
    if (/^item price credit|item price subsidy/.test(k)) return null;
    if (/promotion fee/.test(k)) return "service";          // "LazCoins Discount Promotion Fee" = ค่าบริการ ไม่ใช่ส่วนลด
    if (/refund|reversal item price/.test(k)) return "refund";
    if (/voucher|lazcoin|promotional charge|flexi-combo|co-fund/.test(k)) return "discount";
    return feeCatOf(platform, key);
  }
  if (platform === "tiktok") return tiktokDedCat(key);
  return null;
}

/**
 * TikTok (ตัวดึง lib/tiktok-finance ttsIncomeOf · key = ชื่อช่องในใบแจ้งยอดของ TikTok) → หมวด
 * ⚠️ รูปแบบช่องยืนยันได้หลังเจ้าของเปิดสิทธิ์การเงิน (seller.finance.info) — ช่องที่ไม่รู้จัก = "อื่น ๆ" (ยอดรวมยังตรงเงินเข้าร้านเสมอ)
 */
export function tiktokDedCat(key: string): DedCat | null {
  const k = key.toLowerCase();
  if (/revenue|subtotal|gross_sales|item_price|original_price|platform_discount|platform_voucher|platform_cofund/.test(k)) return null;
  if (/refund|return/.test(k)) return "refund";
  if (/affiliate|creator|ads_|live_specials/.test(k)) return "ads";
  if (/commission/.test(k)) return "commission";
  if (/transaction|payment_fee|payment_processing/.test(k)) return "transaction";
  if (/shipping|logistic|delivery/.test(k)) return "shipping";
  if (/seller_discount|seller_voucher|seller_cofund/.test(k)) return "discount";
  if (/service|sfp|campaign|program|bonus|xtra|promotion/.test(k)) return "service";
  return "other";
}

/** ยอดขายจากรายได้จริง — ใช้เมื่อออเดอร์ไม่มีราคาสินค้า (Lazada ที่มาจากเมล) */
export function incomeSales(platform: string, inc: OrderIncome | null | undefined): number | null {
  if (!inc || !Array.isArray(inc.lines)) return null;
  let s = 0, hit = false;
  for (const l of inc.lines) {
    const k = String(l.key ?? "");
    if (platform === "lazada" ? /^item price credit$/i.test(k) : platform === "shopee" && (k === "original_price" || k === "seller_discount")) { s += Number(l.amount) || 0; hit = true; }
  }
  return hit && s > 0 ? r2(s) : null;
}

export type FeeRate = { pct: number; fixed: number };   // pct = เปอร์เซ็นต์ (0-100) · fixed = บาทต่อชิ้น (เหมือน lib/parent-prices)

export type ProfitOrderIn = {
  id: string; platform: string; shopKey: string; date: string | null;
  /** มูลค่าสินค้า (Σ จำนวน × ราคา) · 0/null = ไม่มีราคาในรายการ */
  value: number | null; qty: number;
  income: OrderIncome | null | undefined;
  /** ต้นทุนรวมของบรรทัดที่รู้ต้นทุน · lines = ทุกบรรทัด · costed = บรรทัดที่รู้ต้นทุน · estLines = บรรทัดที่ใช้ต้นทุนประมาณ (สูตรผลิต) */
  cost: { amount: number; lines: number; costed: number; estLines: number };
};
export type FeeSrc = "real" | "estimate" | "none" | "zero";
/**
 * สถานะค่าธรรมเนียมแบบละเอียด (เพิ่ม 2026-12-05 · ไม่แทน feeSrc เดิม)
 *   pending = ร้านยังไม่ตัดรอบ (Lazada ถามแล้วยังไม่มีรายการ) · partial = ร้านตัดรอบมาบางส่วน (ยอดสินค้าในรายได้ < ยอดออเดอร์)
 *   ทั้งสองแบบคิดร้านหักด้วย % ประมาณ และไม่เอาไปคิด % ของร้าน (กัน % เพี้ยน — เคยทำ Lazada ขึ้น ~45.6% แทน ~36%)
 */
export type FeeState = "real" | "pending" | "partial" | "estimate" | "none" | "zero";
export type CostSrc = "real" | "estimate" | "partial" | "none";
export type ProfitOrderRow = {
  id: string; platform: string; shopKey: string; date: string | null; qty: number;
  sales: number; ded: Record<DedCat, number> | null; dedTotal: number | null; feeSrc: FeeSrc; feeRate: number | null; payout: number | null;
  cost: number | null; costSrc: CostSrc; pack: number;
  profit: number | null; margin: number | null; reasons: string[];
  /** (เพิ่ม · optional) สถานะละเอียด — ดู FeeState */
  feeState?: FeeState;
  /** (เพิ่ม · optional) แยก ded.other ของใบจริง: priceDiff = ราคาในรายการไม่ตรงกับที่ร้านคิด · unexplained = ส่วนที่ร้านไม่บอก (รวมกัน = ded.other) */
  otherSplit?: { priceDiff: number; unexplained: number } | null;
};

/** ยอดสินค้าที่ร้านคิดจริงตามรายได้ (Shopee = ราคาเต็ม + ส่วนลดร้าน · Lazada = Item Price Credit) · ไม่มี = null */
export function incomeItemValue(platform: string, inc: OrderIncome | null | undefined): number | null {
  if (platform !== "shopee" && platform !== "lazada") return null;
  return incomeSales(platform, inc);
}

/** ร้านตัดรอบมาบางส่วน (Lazada แยกตัดรอบรายสินค้า) — ยอดสินค้าในรายได้น้อยกว่ายอดออเดอร์เกิน 1 บาท */
export function isPartialIncome(platform: string, value: number | null, inc: OrderIncome | null | undefined): boolean {
  if (platform !== "lazada" || !(Number(value) > 0)) return false;
  const iv = incomeItemValue(platform, inc);
  return iv != null && iv < Number(value) - 1;
}

/** ถามร้านแล้วแต่ยังไม่ตัดรอบ (Lazada rows = 0) */
export const isPendingIncome = (inc: OrderIncome | null | undefined): boolean => !!inc && inc.rows === 0;

/** เงินที่ร้านหักจริงของ 1 ออเดอร์ (ต้องรู้รายได้จริงแล้ว) */
export function orderDeductions(platform: string, sales: number, inc: OrderIncome): { ded: Record<DedCat, number>; total: number; payout: number } {
  const ded = emptyDed();
  for (const l of inc.lines ?? []) {
    const c = dedCatOf(platform, String(l.key ?? ""));
    if (c) ded[c] -= Number(l.amount) || 0;          // บรรทัดติดลบ = ร้านเสีย → บวกเป็นค่าใช้จ่าย
  }
  for (const k of Object.keys(ded) as DedCat[]) ded[k] = r2(ded[k]);
  const sum = Object.values(ded).reduce((a, b) => a + b, 0);
  const escrow = inc.escrow == null ? null : Number(inc.escrow);
  if (escrow != null && Number.isFinite(escrow)) {
    const total = r2(sales - escrow);
    ded.other = r2(ded.other + (total - sum));      // ส่วนต่างที่จัดหมวดไม่ได้ → อื่น ๆ (ยอดรวมตรงเงินเข้าร้านเสมอ)
    return { ded, total, payout: r2(escrow) };
  }
  return { ded, total: r2(sum), payout: r2(sales - sum) };
}

/** % ที่ร้านหักจริง (ร้านหัก ÷ ยอดขาย) ต่อร้าน และต่อช่องทาง — จากใบที่รู้แล้ว · ใบน้อยกว่า minOrders = ไม่ใช้ */
export function realDedRates(rows: readonly { platform: string; shopKey: string; sales: number; dedTotal: number }[], minOrders = 10): { shop: Map<string, number>; platform: Map<string, number> } {
  const acc = (m: Map<string, { s: number; d: number; n: number }>, k: string, r: { sales: number; dedTotal: number }) => {
    const g = m.get(k) ?? { s: 0, d: 0, n: 0 }; g.s += r.sales; g.d += r.dedTotal; g.n += 1; m.set(k, g);
  };
  const shop = new Map<string, { s: number; d: number; n: number }>(), plat = new Map<string, { s: number; d: number; n: number }>();
  for (const r of rows) { if (!(r.sales > 0)) continue; acc(shop, r.shopKey, r); acc(plat, r.platform, r); }
  const fin = (m: Map<string, { s: number; d: number; n: number }>) => new Map([...m].filter(([, g]) => g.n >= minOrders && g.s > 0).map(([k, g]) => [k, g.d / g.s]));
  return { shop: fin(shop), platform: fin(plat) };
}

/** ค่าแพ็ก/กล่องต่อออเดอร์ตามวัน — กฎล่าสุดที่เริ่มก่อนหรือวันนั้น (แก้ย้อนหลังได้ด้วยการเพิ่มกฎวันที่เก่ากว่า) */
export type PackRule = { from: string; amount: number };
export function packFor(date: string | null, rules: readonly PackRule[]): number {
  if (!date) return 0;
  let best: PackRule | null = null;
  for (const r of rules) if (r.from <= date && (!best || r.from > best.from)) best = r;
  return best ? Math.max(0, Number(best.amount) || 0) : 0;
}
export function parsePackRules(raw: unknown): PackRule[] {
  const list = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).pack : null;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => ({ from: String((x as Record<string, unknown>)?.from ?? ""), amount: Number((x as Record<string, unknown>)?.amount) }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.from) && Number.isFinite(x.amount) && x.amount >= 0 && x.amount <= 10_000)
    .sort((a, b) => a.from.localeCompare(b.from));
}
export const PROFIT_SETTINGS_KEY = "platform_profit_settings";

/** สาเหตุหลักที่ใบนี้ขาดทุน (ภาษาคน) — เรียงจากก้อนใหญ่สุด */
export function lossReasons(r: Pick<ProfitOrderRow, "sales" | "ded" | "dedTotal" | "cost" | "pack" | "profit">): string[] {
  if (r.profit == null || r.profit >= 0) return [];
  const s = r.sales > 0 ? r.sales : 1;
  const d = r.ded;
  const fee = d ? d.commission + d.service + d.transaction + d.ads + d.other : (r.dedTotal ?? 0);
  const parts: { label: string; v: number; hit: boolean }[] = [
    { label: "ค่าส่งที่ร้านออกสูง", v: d?.shipping ?? 0, hit: (d?.shipping ?? 0) / s > 0.15 },
    { label: "ส่วนลดร้านเยอะ", v: d?.discount ?? 0, hit: (d?.discount ?? 0) / s > 0.2 },
    { label: "มีคืนเงินผู้ซื้อ", v: d?.refund ?? 0, hit: (d?.refund ?? 0) > 0 },
    { label: "ค่าธรรมเนียมสูง", v: fee, hit: fee / s > 0.4 },
    { label: "ต้นทุนสูงเทียบราคาขาย", v: r.cost ?? 0, hit: (r.cost ?? 0) / s > 0.7 },
    { label: "ค่าแพ็ก", v: r.pack, hit: r.pack / s > 0.15 },
  ];
  const hits = parts.filter((p) => p.hit).sort((a, b) => b.v - a.v).map((p) => p.label);
  if (hits.length) return hits;
  const top = [...parts].sort((a, b) => b.v - a.v)[0];
  return top && top.v > 0 ? [top.label] : ["ราคาขายต่ำ"];
}

/**
 * คิดกำไรทุกออเดอร์
 * rates = ค่าธรรมเนียมที่เจ้าของตั้งเองต่อช่องทาง (ใช้เมื่อไม่มีตัวจริงให้เทียบเลย) · packRules = ค่าแพ็กต่อออเดอร์
 * กำไรคิดเมื่อ "รู้ต้นทุนครบทุกบรรทัด" (จริงหรือประมาณ) และ "รู้ร้านหัก" (จริง/ประมาณ/ไม่มีค่าธรรมเนียม) · ไม่ครบ = null (ไม่เดา)
 */
export function buildOrderProfit(orders: readonly ProfitOrderIn[], opts: { rates?: Record<string, FeeRate>; packRules?: readonly PackRule[]; minOrders?: number } = {}): ProfitOrderRow[] {
  const rates = opts.rates ?? {};
  const packRules = opts.packRules ?? [];
  // รอบ 1: ใบที่รู้รายได้จริง
  const first = orders.map((o) => {
    const sales = r2((o.value ?? 0) > 0 ? Number(o.value) : (incomeSales(o.platform, o.income) ?? 0));
    const partial = incomeKnown(o.income) && isPartialIncome(o.platform, o.value, o.income);
    const real = incomeKnown(o.income) && !partial ? orderDeductions(o.platform, sales, o.income) : null;
    return { o, sales, real, partial };
  });
  const rr = realDedRates(first.filter((x) => x.real).map((x) => ({ platform: x.o.platform, shopKey: x.o.shopKey, sales: x.sales, dedTotal: x.real!.total })), opts.minOrders ?? 10);
  return first.map(({ o, sales, real, partial }) => {
    let ded: Record<DedCat, number> | null = null, dedTotal: number | null = null, feeSrc: FeeSrc = "none", feeRate: number | null = null, payout: number | null = null;
    if (real) { ded = real.ded; dedTotal = real.total; payout = real.payout; feeSrc = "real"; feeRate = sales > 0 ? real.total / sales : null; }
    else {
      const own = rr.shop.get(o.shopKey) ?? rr.platform.get(o.platform) ?? null;
      const set = rates[o.platform];
      if (own != null) { feeRate = own; dedTotal = r2(sales * own); feeSrc = "estimate"; }
      else if (set && (set.pct > 0 || set.fixed > 0)) { dedTotal = r2(sales * set.pct / 100 + set.fixed * o.qty); feeRate = sales > 0 ? dedTotal / sales : null; feeSrc = "estimate"; }
      else if ((NO_FEE_PLATFORMS as readonly string[]).includes(o.platform)) { dedTotal = 0; feeRate = 0; feeSrc = "zero"; }
      if (dedTotal != null) payout = r2(sales - dedTotal);
    }
    const c = o.cost;
    const costSrc: CostSrc = c.lines > 0 && c.costed === c.lines ? (c.estLines > 0 ? "estimate" : "real") : c.costed > 0 ? "partial" : "none";
    const cost = costSrc === "real" || costSrc === "estimate" ? r2(c.amount) : null;
    const pack = packFor(o.date, packRules);
    const profit = cost != null && dedTotal != null ? r2(sales - dedTotal - cost - pack) : null;
    const feeState: FeeState = real ? "real" : partial ? "partial" : isPendingIncome(o.income) ? "pending" : feeSrc;
    let otherSplit: ProfitOrderRow["otherSplit"] = null;
    if (real && ded) {
      const iv = (o.value ?? 0) > 0 ? incomeItemValue(o.platform, o.income) : null;
      const priceDiff = iv != null ? r2(sales - iv) : 0;
      otherSplit = { priceDiff, unexplained: r2(ded.other - priceDiff) };
    }
    const row: ProfitOrderRow = {
      id: o.id, platform: o.platform, shopKey: o.shopKey, date: o.date, qty: o.qty,
      sales, ded, dedTotal, feeSrc, feeRate, payout, cost, costSrc, pack, profit,
      margin: profit != null && sales > 0 ? profit / sales : null, reasons: [], feeState, otherSplit,
    };
    row.reasons = lossReasons(row);
    return row;
  });
}

export type ProfitAgg = {
  key: string; orders: number; sales: number;
  /** ร้านหัก: จริง + ประมาณ (ใบที่รู้) · feeReal = ใบที่รู้ตัวจริง · feeEst = ใบที่ประมาณ · feeUnknown = ใบที่ยังไม่รู้เลย */
  ded: number; dedReal: number; feeReal: number; feeEst: number; feeUnknown: number; byCat: Record<DedCat, number>;
  cost: number; costReal: number; costEst: number; costMissing: number; pack: number;
  /** กำไรรวมเฉพาะใบที่คิดได้ · profitOrders = จำนวนใบนั้น · profitSales = ยอดขายของใบนั้น */
  profit: number; profitOrders: number; profitSales: number; margin: number | null; loss: number;
  /** (เพิ่ม 2026-12-05) feePending = รอตัดรอบ · feePartial = ตัดรอบบางส่วน (ทั้งคู่นับอยู่ใน feeEst หรือ feeUnknown ด้วย)
   *  dedEst = ร้านหักของใบที่ประมาณ · salesReal = ยอดขายของใบที่รู้ร้านหักจริง · otherPrice + otherUnexplained = byCat.other */
  feePending: number; feePartial: number; dedEst: number; salesReal: number; otherPrice: number; otherUnexplained: number;
};
/** รวมตาม key (วัน / ร้าน / ทั้งหมด) */
export function aggregateProfit(rows: readonly ProfitOrderRow[], keyOf: (r: ProfitOrderRow) => string): ProfitAgg[] {
  const m = new Map<string, ProfitAgg>();
  for (const r of rows) {
    const k = keyOf(r);
    const g = m.get(k) ?? { key: k, orders: 0, sales: 0, ded: 0, dedReal: 0, feeReal: 0, feeEst: 0, feeUnknown: 0, byCat: emptyDed(), cost: 0, costReal: 0, costEst: 0, costMissing: 0, pack: 0, profit: 0, profitOrders: 0, profitSales: 0, margin: null, loss: 0,
      feePending: 0, feePartial: 0, dedEst: 0, salesReal: 0, otherPrice: 0, otherUnexplained: 0 };
    g.orders += 1; g.sales += r.sales; g.pack += r.pack;
    if (r.dedTotal != null) g.ded += r.dedTotal;
    if (r.feeSrc === "real") {
      g.feeReal += 1; g.dedReal += r.dedTotal ?? 0; g.salesReal += r.sales; for (const c of Object.keys(g.byCat) as DedCat[]) g.byCat[c] += r.ded?.[c] ?? 0;
      g.otherPrice += r.otherSplit?.priceDiff ?? 0; g.otherUnexplained += r.otherSplit ? r.otherSplit.unexplained : (r.ded?.other ?? 0);
    }
    else if (r.feeSrc === "estimate") { g.feeEst += 1; g.dedEst += r.dedTotal ?? 0; }
    if (r.feeState === "pending") g.feePending += 1; else if (r.feeState === "partial") g.feePartial += 1;
    else if (r.feeSrc === "none") g.feeUnknown += 1;
    if (r.cost != null) { g.cost += r.cost; if (r.costSrc === "real") g.costReal += 1; else g.costEst += 1; } else g.costMissing += 1;
    if (r.profit != null) { g.profit += r.profit; g.profitOrders += 1; g.profitSales += r.sales; if (r.profit < 0) g.loss += 1; }
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({ ...g, sales: r2(g.sales), ded: r2(g.ded), dedReal: r2(g.dedReal), cost: r2(g.cost), pack: r2(g.pack), profit: r2(g.profit), margin: g.profitSales > 0 ? g.profit / g.profitSales : null,
    dedEst: r2(g.dedEst), salesReal: r2(g.salesReal), otherPrice: r2(g.otherPrice), otherUnexplained: r2(g.otherUnexplained) }));
}

/** ขายดีแต่ยังไม่มีต้นทุน — รวมตาม SKU เรียงตามยอด (ใช้กับช่องกรอกต้นทุนเร็ว) */
export function missingCostSkus<T extends { skuId: string | null; sales: number; qty: number; hasCost: boolean }>(lines: readonly T[], limit = 30): { skuId: string; sales: number; qty: number; orders: number }[] {
  const m = new Map<string, { skuId: string; sales: number; qty: number; orders: number }>();
  for (const l of lines) {
    if (!l.skuId || l.hasCost) continue;
    const g = m.get(l.skuId) ?? { skuId: l.skuId, sales: 0, qty: 0, orders: 0 };
    g.sales += l.sales; g.qty += l.qty; g.orders += 1; m.set(l.skuId, g);
  }
  return [...m.values()].sort((a, b) => b.sales - a.sales).slice(0, limit);
}
