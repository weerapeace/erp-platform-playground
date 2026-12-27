/**
 * ตัวคิดกำไรรายออเดอร์ของหน้า /master/platform-profit (server เท่านั้น) — ใช้ร่วม 3 API: /api/platform-profit · /costs · /fees
 * --------------------------------------------------------------------------
 * แยกออกจาก route เดิม 2026-12-05 (สเปกช่องทางขาย ข้อ 3.1/3.2) เพื่อให้ "ต้นทุนรายสินค้า" และ "เทียบช่วงก่อน" คิดด้วยสูตรเดียวกับตัวเลขในตาราง
 *   ข้อมูล: lib/marketing-fees-server loadFeeContext (ออเดอร์ที่นับเป็นยอดขาย + รายได้จริง) · ต้นทุน: lib/order-profit-server loadSkuCosts · สูตร: lib/order-profit-calc
 * ⚠️ withCost=false → ไม่โหลดต้นทุนเลย (ใช้กับคนไม่มีสิทธิ์ดูต้นทุน และการคิดค่าธรรมเนียมอย่างเดียว)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { bkkYmd, monthToDate, orderValue, shiftYmd } from "@/lib/platform-dashboard-calc";
import { loadFeeContext, type FeeContext } from "@/lib/marketing-fees-server";
import { FEE_RATES_KEY, parseFeeRates, type FeeRates } from "@/lib/parent-prices";
import { PROFIT_SETTINGS_KEY, buildOrderProfit, parsePackRules, type PackRule, type ProfitOrderIn, type ProfitOrderRow } from "@/lib/order-profit-calc";
import { loadSkuCosts, type SkuCostInfo } from "@/lib/order-profit-server";
import { loadOrderSwaps, swapExtraItems, swapProfitItems } from "@/lib/order-swap-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type PfRow = { id: string; code: string; name_th: string | null; icon_key: string | null };

/** ช่องทางขายที่โชว์ในตัวกรอง/แท็บค่าธรรมเนียมเสมอ แม้ช่วงนั้นไม่มีออเดอร์ (เจ้าของสั่ง 2026-12-05 เพิ่ม LINE SHOPPING) */
export const PROFIT_SALES_PLATFORMS = ["shopee", "lazada", "tiktok", "line_shopping"] as const;

export type ProfitFilters = { from: string; to: string; platformId: string | null; brandId: string | null; maxDays: number };

const isYmd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const MAX_DAYS = 366;
/** ตัวกรองจาก URL (from/to/platform_id/brand_id) — ค่าเริ่ม = เดือนนี้ · ไม่เกิน 366 วัน · ไม่เลยวันนี้ */
export function parseProfitFilters(sp: URLSearchParams): ProfitFilters {
  const today = bkkYmd(Date.now()) as string;
  let from = (sp.get("from") ?? "").trim(); let to = (sp.get("to") ?? "").trim();
  if (!isYmd(from)) from = monthToDate(today).from;
  if (!isYmd(to) || to > today) to = today;
  if (from > to) from = to;
  if (from < shiftYmd(to, -(MAX_DAYS - 1))) from = shiftYmd(to, -(MAX_DAYS - 1));
  return { from, to, platformId: (sp.get("platform_id") ?? "").trim() || null, brandId: (sp.get("brand_id") ?? "").trim() || null, maxDays: MAX_DAYS };
}

/** ช่วงก่อนหน้าที่ยาวเท่ากัน (ชิดก่อนวันแรก) — ใช้เทียบในแท็บค่าธรรมเนียม */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return { from: shiftYmd(from, -days), to: shiftYmd(from, -1) };
}
export type ProfitCompute = {
  platforms: PfRow[]; feeRates: FeeRates; packRules: PackRule[];
  ctx: FeeContext; skuInfo: Map<string, SkuCostInfo>; itemsBy: Map<string, FeeContext["items"]>; rows: ProfitOrderRow[];
};

export async function loadPlatforms(admin: Admin): Promise<PfRow[]> {
  const { data } = await admin.from("erp_platforms").select("id, code, name_th, icon_key");
  return (data ?? []) as PfRow[];
}

export async function computeProfit(admin: Admin, f: ProfitFilters, opts: { withCost: boolean; platforms?: PfRow[] }): Promise<ProfitCompute> {
  const [platforms, { data: cfg }] = await Promise.all([
    opts.platforms ? Promise.resolve(opts.platforms) : loadPlatforms(admin),
    admin.from("ui_config").select("key, value").in("key", [FEE_RATES_KEY, PROFIT_SETTINGS_KEY]),
  ]);
  const cfgOf = (k: string) => ((cfg ?? []) as { key: string; value: unknown }[]).find((x) => x.key === k)?.value ?? null;
  const feeRates = parseFeeRates(cfgOf(FEE_RATES_KEY));
  const packRules = parsePackRules(cfgOf(PROFIT_SETTINGS_KEY));

  const [shopCtx, swaps] = await Promise.all([
    loadFeeContext(admin, { fromYmd: f.from, toYmd: f.to, platformId: f.platformId, brandId: f.brandId }, new Map(platforms.map((p) => [p.id, p.code]))),
    loadOrderSwaps(admin),
  ]);
  // 🔁 เปลี่ยนสินค้า (lib/order-swap): ต้นทุน = ตัวที่ส่งจริง · ยอดขายเท่าเดิม (ราคาต่อบรรทัดไม่เปลี่ยน)
  const ctx: FeeContext = { ...shopCtx, items: swapProfitItems(shopCtx.items, swaps) };
  let skuInfo = new Map<string, SkuCostInfo>();
  if (opts.withCost) {
    // ราคาขายเฉลี่ยต่อชิ้นในช่วงนี้ → กันต้นทุนประมาณจากสูตรผลิตที่เกินราคาขาย (สูตรน่าจะผิด)
    const sold = new Map<string, { q: number; v: number }>();
    for (const it of ctx.items) if (it.matched_sku_id) { const g = sold.get(it.matched_sku_id) ?? { q: 0, v: 0 }; g.q += Number(it.qty) || 0; g.v += (Number(it.qty) || 0) * (Number(it.price) || 0); sold.set(it.matched_sku_id, g); }
    const sellPrice = new Map([...sold].filter(([, g]) => g.q > 0 && g.v > 0).map(([k, g]) => [k, g.v / g.q]));
    skuInfo = await loadSkuCosts(admin, [...sold.keys()], true, sellPrice);
  }
  // ส่งตัวใหม่ให้หลังการขาย = ต้นทุนเพิ่ม (ราคา 0) · ตัวเดิมกลับเข้าสต๊อกแล้ว = หักต้นทุนคืน
  const extra = swapExtraItems(ctx.orders.map((o) => o.id), swaps);
  if (extra.length && opts.withCost) {
    const more = [...new Set(extra.map((x) => x.matched_sku_id!))].filter((x) => !skuInfo.has(x));
    if (more.length) for (const [k, v] of await loadSkuCosts(admin, more, true, new Map())) skuInfo.set(k, v);
    ctx.items = [...ctx.items, ...extra];
  }
  const itemsBy = new Map<string, FeeContext["items"]>();
  for (const it of ctx.items) (itemsBy.get(it.order_id) ?? itemsBy.set(it.order_id, []).get(it.order_id)!).push(it);

  const inputs: ProfitOrderIn[] = ctx.orders.map((o) => {
    const its = itemsBy.get(o.id) ?? [];
    let amount = 0, costed = 0, estLines = 0, qty = 0;
    for (const it of its) {
      const q = Number(it.qty) || 0; if (!("swap_extra" in it)) qty += q;
      const inf = it.matched_sku_id ? skuInfo.get(it.matched_sku_id) : undefined;
      if (inf?.unit != null) { amount += q * inf.unit; costed += 1; if (inf.src === "bom") estLines += 1; }
    }
    const code = ctx.codeOf(o);
    return {
      id: o.id, platform: code, shopKey: `${code}|${o.brand_id ?? ""}`, date: bkkYmd(o.ordered_at ?? null), qty,
      value: orderValue(o, ctx.valByOrder), income: ctx.income.get(o.id) ?? null, cost: { amount, lines: its.length, costed, estLines },
    };
  });
  return { platforms, feeRates, packRules, ctx, skuInfo, itemsBy, rows: buildOrderProfit(inputs, { rates: feeRates, packRules }) };
}

/** เวลาที่ดึงค่าธรรมเนียมจากร้านล่าสุด (ของออเดอร์ในช่วงนี้) */
export function latestFeeAt(ctx: FeeContext): string | null {
  let best: string | null = null;
  for (const inc of ctx.income.values()) { const at = (inc as { at?: unknown }).at; if (typeof at === "string" && (!best || at > best)) best = at; }
  return best;
}

/** มีแบรนด์ไหนที่กุญแจ TikTok ได้สิทธิ์การเงินแล้วบ้าง (null = ยังไม่ได้เชื่อม TikTok เลย) */
export async function tiktokFinanceReady(admin: Admin, tiktokPlatformId: string | null): Promise<boolean | null> {
  if (!tiktokPlatformId) return null;
  const { data } = await admin.from("platform_credentials").select("meta").eq("platform_id", tiktokPlatformId);
  const rows = (data ?? []) as { meta: { stage?: string; granted_scopes?: string[] } | null }[];
  const connected = rows.filter((r) => r.meta?.stage === "connected");
  if (!connected.length) return null;
  return connected.some((r) => (r.meta?.granted_scopes ?? []).some((s) => /finance/i.test(s)));
}
