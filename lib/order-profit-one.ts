/**
 * กำไร-ขาดทุนของ "ออเดอร์เดียว" สำหรับ drawer ออเดอร์ตัวกลาง (server เท่านั้น)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก widget 2026-12-05 (สเปกช่องทางขาย ข้อ 1.2 + 3.4 · ข้อเสนอ 1-4)
 * สูตรเดียวกับหน้า /master/platform-profit ทุกตัว (lib/order-profit-calc buildOrderProfit + lib/order-profit-server loadSkuCosts)
 *   → ตัวเลขใน drawer ตรงกับแถวในหน้ากำไรเสมอ
 * ร้านหักที่ยังไม่รู้ = ประมาณจาก % จริงของร้านเดียวกันใน 30 วันก่อนวันสั่ง (หน้ากำไรใช้ช่วงที่เลือก — ต่างกันได้เล็กน้อยเฉพาะใบประมาณ)
 * ⚠️ withCost=false (ไม่มีสิทธิ์ products.cost.view) = ไม่ถามต้นทุนเลย และไม่ส่งต้นทุน/กำไร/ค่าแพ็กออกไป
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { bkkYmd, orderValue, shiftYmd } from "@/lib/platform-dashboard-calc";
import { loadFeeContext } from "@/lib/marketing-fees-server";
import { FEE_RATES_KEY, parseFeeRates } from "@/lib/parent-prices";
import { DED_CATS, PROFIT_SETTINGS_KEY, buildOrderProfit, parsePackRules, type DedCat, type ProfitOrderIn, type ProfitOrderRow } from "@/lib/order-profit-calc";
import { countsAsSale } from "@/lib/platform-order-status";
import { loadSkuCosts, type UnitCostSrc } from "@/lib/order-profit-server";
import { loadOrderSwaps, swapExtraItems, swapProfitItems } from "@/lib/order-swap-server";

type Admin = ReturnType<typeof supabaseAdmin>;

export type OneOrderLine = {
  id: string; skuId: string | null; code: string | null; name: string | null; image: string | null; qty: number; price: number;
  /** ต้นทุนต่อชิ้น (null = ไม่มี / ไม่มีสิทธิ์ดู) */
  unit: number | null; src: UnitCostSrc | null; bomSuspect: number | null; standardPrice: number | null; parentId: string | null;
  /** 🔁 เปลี่ยนสินค้า (lib/order-swap): เปลี่ยนมาจากรหัสไหน · ส่งตัวใหม่เพิ่มหลังการขาย / ตัวเดิมกลับเข้าสต๊อก (จำนวนติดลบ) */
  swapFrom?: string | null; swapExtra?: "sent" | "returned" | null;
};
export type OneOrderProfit =
  | { counted: false; reason: string }
  | {
      counted: true; restricted: boolean;
      row: Omit<ProfitOrderRow, "cost" | "pack" | "profit" | "margin" | "reasons"> & { cost: number | null; pack: number | null; profit: number | null; margin: number | null; reasons: string[] };
      cats: { key: DedCat; label: string; color: string }[];
      lines: OneOrderLine[];
    };

export async function loadOneOrderProfit(admin: Admin, orderId: string, withCost: boolean): Promise<OneOrderProfit | null> {
  const { data: o } = await admin.from("platform_orders").select("id, platform_id, status, platform_status, ordered_at").eq("id", orderId).maybeSingle();
  if (!o) return null;
  const ord = o as { id: string; platform_id: string | null; status: string; platform_status: string | null; ordered_at: string | null };
  if (!countsAsSale(ord)) return { counted: false, reason: ord.status === "cancelled" ? "ออเดอร์ยกเลิก — ไม่คิดกำไร" : "ผู้ซื้อยังไม่จ่ายเงิน — ยังไม่คิดกำไร" };
  const day = bkkYmd(ord.ordered_at);
  if (!day) return { counted: false, reason: "ออเดอร์ไม่มีวันที่สั่ง — คิดกำไรไม่ได้" };

  const [{ data: pf }, { data: cfg }] = await Promise.all([
    admin.from("erp_platforms").select("id, code"),
    admin.from("ui_config").select("key, value").in("key", [FEE_RATES_KEY, PROFIT_SETTINGS_KEY]),
  ]);
  const cfgOf = (k: string) => ((cfg ?? []) as { key: string; value: unknown }[]).find((x) => x.key === k)?.value ?? null;
  const codeById = new Map(((pf ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));

  // ช่วง 30 วันก่อนวันสั่ง (ร้านเดียวกัน) → ใช้หา % ร้านหักจริงไว้ประมาณใบที่ยังไม่รู้
  const [ctx, swaps] = await Promise.all([loadFeeContext(admin, { fromYmd: shiftYmd(day, -29), toYmd: day, platformId: ord.platform_id }, codeById), loadOrderSwaps(admin)]);
  ctx.items = swapProfitItems(ctx.items, swaps);   // ต้นทุน = ตัวที่ส่งจริง (เหมือนหน้ากำไร)
  const me = ctx.orders.find((x) => x.id === orderId);
  if (!me) return { counted: false, reason: "ไม่พบออเดอร์ในยอดขาย" };
  const myItems = [...ctx.items.filter((it) => it.order_id === orderId), ...swapExtraItems([orderId], swaps)];

  // ราคาขายเฉลี่ยต่อชิ้นในช่วงนี้ → กันต้นทุนประมาณจากสูตรผลิตที่เกินราคาขาย (เหมือนหน้ากำไร)
  const mySkus = new Set(myItems.map((it) => it.matched_sku_id).filter((x): x is string => !!x));
  const sold = new Map<string, { q: number; v: number }>();
  for (const it of ctx.items) if (it.matched_sku_id && mySkus.has(it.matched_sku_id)) { const g = sold.get(it.matched_sku_id) ?? { q: 0, v: 0 }; g.q += Number(it.qty) || 0; g.v += (Number(it.qty) || 0) * (Number(it.price) || 0); sold.set(it.matched_sku_id, g); }
  const sellPrice = new Map([...sold].filter(([, g]) => g.q > 0 && g.v > 0).map(([k, g]) => [k, g.v / g.q]));
  const skuInfo = await loadSkuCosts(admin, [...mySkus], withCost, sellPrice);

  let amount = 0, costed = 0, estLines = 0, qty = 0;
  for (const it of myItems) {
    const q = Number(it.qty) || 0; if (!("swap_extra" in it)) qty += q;
    const inf = it.matched_sku_id ? skuInfo.get(it.matched_sku_id) : undefined;
    if (inf?.unit != null) { amount += q * inf.unit; costed += 1; if (inf.src === "bom") estLines += 1; }
  }
  // ใบอื่นในช่วง: ใช้แค่หา % ร้านหัก (ต้นทุนไม่เกี่ยว) · ใบนี้: ต้นทุนครบ
  const inputs: ProfitOrderIn[] = ctx.orders.map((x) => {
    const code = ctx.codeOf(x);
    const mine = x.id === orderId;
    return {
      id: x.id, platform: code, shopKey: `${code}|${x.brand_id ?? ""}`, date: bkkYmd(x.ordered_at ?? null), qty: mine ? qty : 0,
      value: orderValue(x, ctx.valByOrder), income: ctx.income.get(x.id) ?? null,
      cost: mine ? { amount, lines: myItems.length, costed, estLines } : { amount: 0, lines: 0, costed: 0, estLines: 0 },
    };
  });
  const row = buildOrderProfit(inputs, { rates: parseFeeRates(cfgOf(FEE_RATES_KEY)), packRules: parsePackRules(cfgOf(PROFIT_SETTINGS_KEY)) }).find((r) => r.id === orderId);
  if (!row) return { counted: false, reason: "คิดกำไรไม่ได้" };

  const lines: OneOrderLine[] = myItems.map((it, i) => {
    const inf = it.matched_sku_id ? skuInfo.get(it.matched_sku_id) : undefined;
    return {
      id: `${String((it as { id?: unknown }).id ?? orderId)}:${i}`, skuId: it.matched_sku_id ?? null, code: inf?.code || it.sku_code || null, name: inf?.name || it.name || null, image: inf?.image ?? null,
      qty: Number(it.qty) || 0, price: Number(it.price) || 0,
      unit: withCost ? inf?.unit ?? null : null, src: withCost ? inf?.src ?? null : null, bomSuspect: withCost ? inf?.bomSuspect ?? null : null,
      standardPrice: withCost ? inf?.standardPrice ?? null : null, parentId: inf?.parentId ?? null,
      swapFrom: (it as { swap_from?: string }).swap_from ?? null, swapExtra: "swap_extra" in it ? it.swap_extra as "sent" | "returned" : null,
    };
  });
  return {
    counted: true, restricted: !withCost, cats: DED_CATS, lines,
    row: withCost ? row : { ...row, cost: null, pack: null, profit: null, margin: null, reasons: [] },
  };
}
