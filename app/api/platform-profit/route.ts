/**
 * กำไร-ขาดทุนร้านออนไลน์ — GET /api/platform-profit?from=&to=&platform_id=&brand_id= (สิทธิ์ platform_orders.view)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-30 (BigSeller → ERP ข้อ 3 · ผัง A แท็บ ต่อออเดอร์/ต่อวัน/ต่อร้าน + ข้อเสนอ 1-6) · หน้า /master/platform-profit
 *   กำไร = ยอดขาย − ร้านหัก (ค่าธรรมเนียม · ค่าส่งที่ร้านออก · ส่วนลดร้าน · คืนเงิน) − ต้นทุนสินค้า − ค่าแพ็ก
 *   ร้านหักจริง = raw.shopee_income / raw.lazada_income (ตัวดึง /api/cron/platform-fees ทุก 30 นาที) · ไม่รู้ = ประมาณ (ติดป้าย)
 *   ต้นทุน/ชิ้น = lib/order-profit-server loadSkuCosts (ราคาซื้อ → ต้นทุนรุ่น → ประมาณจากสูตรผลิต) · สูตร = lib/order-profit-calc
 * ⚠️ ต้นทุน/กำไร/ค่าแพ็ก/สาเหตุขาดทุน = เฉพาะคนมีสิทธิ์ products.cost.view (lib/cost-access) — ไม่มีสิทธิ์ server ไม่ส่งตัวเลขเลย (restricted)
 * อ่านอย่างเดียว · ตั้งค่า (ค่าแพ็ก · % ประมาณต่อช่องทาง) บันทึกผ่าน /api/ui-config (audit ของกลาง) · กรอกต้นทุนผ่าน /api/master-v2/skus/<id>
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { bkkYmd, monthToDate, orderValue, shiftYmd } from "@/lib/platform-dashboard-calc";
import { loadFeeContext } from "@/lib/marketing-fees-server";
import { FEE_RATES_KEY, parseFeeRates } from "@/lib/parent-prices";
import { DED_CATS, PROFIT_SETTINGS_KEY, aggregateProfit, buildOrderProfit, missingCostSkus, parsePackRules, type ProfitOrderIn } from "@/lib/order-profit-calc";
import { loadOrderNumbers, loadSkuCosts } from "@/lib/order-profit-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const isYmd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const MAX_DAYS = 366;
const MAX_ROWS = 5000;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const today = bkkYmd(Date.now()) as string;
  const platformId = (sp.get("platform_id") ?? "").trim() || null;
  const brandId = (sp.get("brand_id") ?? "").trim() || null;
  let from = (sp.get("from") ?? "").trim(); let to = (sp.get("to") ?? "").trim();
  if (!isYmd(from)) from = monthToDate(today).from;
  if (!isYmd(to) || to > today) to = today;
  if (from > to) from = to;
  if (from < shiftYmd(to, -(MAX_DAYS - 1))) from = shiftYmd(to, -(MAX_DAYS - 1));

  try {
    const costOk = await apiCan(request, COST_PERM);
    const [{ data: pf }, { data: br }, { data: cfg }] = await Promise.all([
      admin.from("erp_platforms").select("id, code, name_th, icon_key"),
      admin.from("brands").select("id, name").eq("is_active", true).not("hide_in_sales_channels", "is", true).order("name", { ascending: true }),
      admin.from("ui_config").select("key, value").in("key", [FEE_RATES_KEY, PROFIT_SETTINGS_KEY]),
    ]);
    const platforms = (pf ?? []) as { id: string; code: string; name_th: string | null; icon_key: string | null }[];
    const brands = ((br ?? []) as { id: string; name: string | null }[]).map((b) => ({ id: b.id, name: b.name ?? "" }));
    const cfgOf = (k: string) => ((cfg ?? []) as { key: string; value: unknown }[]).find((x) => x.key === k)?.value ?? null;
    const feeRates = parseFeeRates(cfgOf(FEE_RATES_KEY));
    const packRules = parsePackRules(cfgOf(PROFIT_SETTINGS_KEY));

    const ctx = await loadFeeContext(admin, { fromYmd: from, toYmd: to, platformId, brandId }, new Map(platforms.map((p) => [p.id, p.code])));
    // ราคาขายเฉลี่ยต่อชิ้นในช่วงนี้ → กันต้นทุนประมาณจากสูตรผลิตที่เกินราคาขาย (สูตรน่าจะผิด)
    const sold = new Map<string, { q: number; v: number }>();
    for (const it of ctx.items) if (it.matched_sku_id) { const g = sold.get(it.matched_sku_id) ?? { q: 0, v: 0 }; g.q += Number(it.qty) || 0; g.v += (Number(it.qty) || 0) * (Number(it.price) || 0); sold.set(it.matched_sku_id, g); }
    const sellPrice = new Map([...sold].filter(([, g]) => g.q > 0 && g.v > 0).map(([k, g]) => [k, g.v / g.q]));
    const skuInfo = await loadSkuCosts(admin, [...sold.keys()], costOk, sellPrice);
    const itemsBy = new Map<string, typeof ctx.items>();
    for (const it of ctx.items) (itemsBy.get(it.order_id) ?? itemsBy.set(it.order_id, []).get(it.order_id)!).push(it);

    const inputs: ProfitOrderIn[] = ctx.orders.map((o) => {
      const its = itemsBy.get(o.id) ?? [];
      let amount = 0, costed = 0, estLines = 0, qty = 0;
      for (const it of its) {
        const q = Number(it.qty) || 0; qty += q;
        const inf = it.matched_sku_id ? skuInfo.get(it.matched_sku_id) : undefined;
        if (inf?.unit != null) { amount += q * inf.unit; costed += 1; if (inf.src === "bom") estLines += 1; }
      }
      const code = ctx.codeOf(o);
      return {
        id: o.id, platform: code, shopKey: `${code}|${o.brand_id ?? ""}`, date: bkkYmd(o.ordered_at ?? null), qty,
        value: orderValue(o, ctx.valByOrder), income: ctx.income.get(o.id) ?? null, cost: { amount, lines: its.length, costed, estLines },
      };
    });
    const rows = buildOrderProfit(inputs, { rates: feeRates, packRules });

    // ── ต่อร้าน / ต่อวัน / รวม ──
    const pfByCode = new Map(platforms.map((p) => [p.code, p]));
    const brandName = new Map(brands.map((b) => [b.id, b.name]));
    const shopLabel = (key: string) => { const [code, b] = key.split("|"); return `${pfByCode.get(code)?.name_th ?? code}${b ? ` · ${brandName.get(b) ?? "ร้านอื่น"}` : ""}`; };
    const strip = <T extends Record<string, unknown>>(a: T) => (costOk ? a : { ...a, cost: null, costReal: null, costEst: null, costMissing: null, pack: null, profit: null, profitOrders: null, profitSales: null, margin: null, loss: null });
    const shops = aggregateProfit(rows, (r) => r.shopKey).sort((a, b) => b.sales - a.sales)
      .map((g) => strip({ ...g, label: shopLabel(g.key), platform: g.key.split("|")[0], icon_key: pfByCode.get(g.key.split("|")[0])?.icon_key ?? null, brand_id: g.key.split("|")[1] || null }));
    const days = aggregateProfit(rows, (r) => r.date ?? "").filter((d) => d.key).sort((a, b) => b.key.localeCompare(a.key)).map((g) => strip({ ...g }));
    const [total] = aggregateProfit(rows, () => "all");

    // ── รายออเดอร์ (ล่าสุดก่อน · ไม่เกิน 5,000 ใบ) ──
    const orderById = new Map(ctx.orders.map((o) => [o.id, o]));
    const picked = [...rows].sort((a, b) => String(orderById.get(b.id)?.ordered_at ?? "").localeCompare(String(orderById.get(a.id)?.ordered_at ?? ""))).slice(0, MAX_ROWS);
    const nos = await loadOrderNumbers(admin, picked.map((r) => r.id));
    const orders = picked.map((r) => {
      const o = orderById.get(r.id)!;
      const its = itemsBy.get(r.id) ?? [];
      const first = its.find((i) => i.matched_sku_id && skuInfo.get(i.matched_sku_id)) ?? null;
      const codes = its.map((i) => (i.matched_sku_id ? skuInfo.get(i.matched_sku_id)?.code : null) || i.sku_code || i.name || "?");
      const p = pfByCode.get(r.platform);
      return {
        ...r, ...(costOk ? {} : { cost: null, costSrc: null, pack: null, profit: null, margin: null, reasons: [] }),
        no: nos.get(r.id) ?? null, ordered_at: o.ordered_at ?? null, platform_name: p?.name_th ?? r.platform, icon_key: p?.icon_key ?? null,
        shop: shopLabel(r.shopKey), brand_id: o.brand_id ?? null,
        items: codes.slice(0, 3).join(" + ") + (codes.length > 3 ? ` +${codes.length - 3}` : ""), lines: its.length,
        unmatched: its.filter((i) => !i.matched_sku_id).length,
        image: first?.matched_sku_id ? skuInfo.get(first.matched_sku_id)?.image ?? null : null,
      };
    });

    // ── ขายดีแต่ยังไม่มีต้นทุน (ช่องกรอกต้นทุนเร็ว) ──
    let missing: unknown[] | null = null;
    let unmatched = { lines: 0, sales: 0 };
    for (const it of ctx.items) if (!it.matched_sku_id) { unmatched.lines += 1; unmatched.sales += (Number(it.qty) || 0) * (Number(it.price) || 0); }
    unmatched = { lines: unmatched.lines, sales: Math.round(unmatched.sales) };
    if (costOk) {
      const m = missingCostSkus(ctx.items.map((it) => ({
        skuId: it.matched_sku_id, qty: Number(it.qty) || 0, sales: (Number(it.qty) || 0) * (Number(it.price) || 0),
        hasCost: !!(it.matched_sku_id && skuInfo.get(it.matched_sku_id)?.unit != null),
      })), 30);
      const salesAll = rows.reduce((a, r) => a + r.sales, 0);
      missing = m.map((x) => {
        const s = skuInfo.get(x.skuId);
        return { ...x, sales: Math.round(x.sales), share: salesAll > 0 ? x.sales / salesAll : 0, code: s?.code ?? "", name: s?.name ?? "", parentName: s?.parentName ?? "", image: s?.image ?? null,
          standard_price: s?.standardPrice ?? null, bom_suspect: s?.bomSuspect ?? null, href: s?.parentId ? `/master/parent-skus?open=${encodeURIComponent(s.parentId)}` : null };
      });
    }

    return NextResponse.json({
      range: { from, to, maxDays: MAX_DAYS }, cats: DED_CATS,
      filters: { platforms: platforms.filter((p) => shops.some((s) => s.platform === p.code) || p.id === platformId).map((p) => ({ id: p.id, code: p.code, name_th: p.name_th ?? p.code })), brands },
      total: total ? strip({ ...total }) : null, shops, days, orders, truncated: rows.length > orders.length, orderCount: rows.length,
      missing, unmatched, settings: { packRules: costOk ? packRules : [], feeRates },
      restricted: !costOk, error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/platform-profit]", e);
    return NextResponse.json({ error: "โหลดรายงานกำไรไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
