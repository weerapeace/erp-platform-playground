/**
 * แดชบอร์ดรวมผู้บริหาร (หลายแพลตฟอร์ม) — /api/platform-dashboard
 * GET ?platform_id=&brand_id=&from=&to=  (products.platforms.view)
 *   → kpi · month (ยอดเดือนนี้ + เดือนก่อนช่วงเดียวกัน + เป้า) · byPlatform · byStatus · byDay · hourly (เลือกวันเดียว)
 *     · topProducts (ตามยอด+ตามชิ้น) · shipDue · unmatched · latest · connection · prev
 * PATCH { set_target, month: "YYYY-MM", brand_id?, amount|null }  (products.platforms.edit) → ตั้ง/ลบเป้ายอดขายเดือนนั้น (+ audit)
 * รวมจาก: platform_orders(+items) · platform_catalog_listings · lib/sku-stock · สถานะดึงออเดอร์/สินค้า (lib/order-pull-server · catalog_refresh)
 * หมายเหตุ: aggregate ฝั่ง JS (ไล่ทีละหน้า) — ถ้าโตมากค่อยย้ายเป็น SQL/rpc · สูตรตัวเลข = lib/platform-dashboard-calc (pure + เทสต์)
 * 🐛 แก้ 2026-11-14 (หลังดึงออเดอร์ Shopee จาก API แล้วออเดอร์เกินพัน):
 *   - เดิม .limit(5000) แต่ PostgREST ตัดที่ 1,000 เงียบ ๆ → ไล่ทีละหน้า (fetchAllPages)
 *   - ยอดขายนับใบที่ผู้ซื้อยังไม่จ่าย (UNPAID) → ใช้กติกากลาง countsAsSale (ตัวเดียวกับรายงานยอดขาย)
 *   - "รอแพ็ค/ยืนยัน · รอส่ง" นับใบจากเมล (ส่งแล้ว สถานะ new ตลอด) เป็นพัน → ใช้ needsAction (ตัวเดียวกับศูนย์ออเดอร์)
 *   - กรองวันที่ด้วย ordered_at ขอบวันเวลาไทย · สินค้าขายดีถามทีละชุด
 * ➕ 2026-11-20: byDay · prev · topProducts[].image · byPlatform[].id
 * ➕ 2026-11-22 (เจ้าของขอ 9 ข้อ + ข้อเสริม 1-7 · หน้าใหม่แบบปกติ):
 *   - ยอดขายหลัก = ราคาสินค้าแบบหน้าร้าน (ตรงกับ Shopee: Σ จำนวน×ราคาหลังส่วนลดร้าน) + salesPaid = ลูกค้าจ่ายจริง (เดิมใช้ตัวนี้ → Shopee 17,100 แต่หน้านี้ 12,387)
 *   - month · shipDue (ต้องส่งวันนี้/เลยกำหนด) · cancel rate · AOV · unmatched (รายการในออเดอร์ที่ยังไม่จับคู่ SKU) · latest (ออเดอร์ล่าสุด)
 *   - hourly (ยอดตามชั่วโมง เทียบวันก่อน) · target (เป้ารายเดือน) · connection (สถานะดึงออเดอร์ + ดึงสินค้า ต่อร้าน)
 * ➕ 2026-12-05 (สเปกช่องทางขาย ข้อ 1.1 + 1.3 · เจ้าของเลือกแบบ A + ข้อเสนอ 1, 6):
 *   - charts = กราฟ 5 ตัว (lib/platform-dashboard-charts): month (เดือนนี้ซ้อนเดือนก่อน) · platforms (รายวันแยกช่องทาง)
 *     · hourly (วันเดียว: เฉลี่ย 7/30 วันก่อนหน้า + สะสม) · top (ขายดี: ช่วงที่เลือก/วันนี้/7 วัน/เดือนนี้) · สถานะใช้ byStatus เดิม
 *   - nowCompare = วันนี้ถึงตอนนี้ เทียบเมื่อวาน/เฉลี่ย 7 วัน ณ เวลาเดียวกัน (แทน "ช่วงก่อนหน้า" ที่เทียบเมื่อวานทั้งวัน → -67%)
 *   - เลิกคิด lowStock ที่นี่ → การ์ดอ่าน /api/reorder/low (ยอดบนร้าน · ตัวเดียวกับหน้าแนะนำสั่ง) เพราะคลังในระบบยังไม่มียอดสินค้าขายออนไลน์ (0/705 → ขึ้น "หมดแล้ว" ทุกตัว)
 * ➕ 2026-12-05 แดชบอร์ด v2 ข้อเสนอ 3 — ยอดเงินเห็นเฉพาะสิทธิ์ "platform_dashboard.money" (ผู้จัดการ + แอดมิน):
 *   ไม่มีสิทธิ์ → money:false · ทุกช่องบาท = null (kpi ยอดขาย/จ่ายจริง/เฉลี่ย · month ยอด/เป้า · byPlatform · topProducts · byDay · prev · latest.total)
 *   · กราฟ + เทียบ ณ เวลาเดียวกัน คิดเป็น "จำนวนออเดอร์" แทน (ช่อง sales ของกราฟ = จำนวนออเดอร์ · ขายดีเรียงตามชิ้น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { LIVE_LISTING_OR } from "@/lib/platform-listing-health";
import { countsAsSale, isReportOnly, isUnpaidPlatformStatus, needsAction, shipDue } from "@/lib/platform-order-status";
import { r2ImageUrl } from "@/lib/r2-image";
import { orderItemsWithMedia, productSummary, type OrderItemMedia } from "@/lib/platform-order-items-server";
import { loadPullInputs } from "@/lib/order-pull-server";
import { loadOrderItems, loadPlatformOrders } from "@/lib/platform-sales-load";
import { shopPullHealth } from "@/lib/order-pull-health";
import { CATALOG_REFRESH_PREFIX, normalizeRefreshState } from "@/lib/catalog-refresh-plan";
import {
  SALES_TARGET_KEY, bkkStartIso, bkkYmd, hourlyBuckets, itemValueByOrder, monthToDate, orderValue,
  readSalesTarget, shiftYmd, topProducts as rankTop, writeSalesTarget, type ItemLite,
} from "@/lib/platform-dashboard-calc";
import { hourlyStats, monthOverlay, platformDaily, prevYm, sameTimeCompare } from "@/lib/platform-dashboard-charts";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const STATUS_ORDER = ["new", "confirmed", "packed", "shipped", "cancelled"];
const isYmd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const MAX_DAILY = 120;   // ช่วงยาวกว่านี้ → รวมเป็นรายเดือน
const minYmd = (...ds: (string | null)[]) => ds.filter((d): d is string => !!d).sort()[0] ?? null;

type OrderLite = { id: string; platform_id: string | null; status: string; platform_status: string | null; source: string | null; total: number | null; ordered_at?: string | null };

/** สิทธิ์ดูยอดเงินบนแดชบอร์ด (erp_permissions · ให้ manager + แอดมินเห็นเองเสมอ) */
const MONEY_PERM = "platform_dashboard.money";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const money = await apiCan(request, MONEY_PERM);
  const sp = new URL(request.url).searchParams;
  const platformId = (sp.get("platform_id") ?? "").trim();
  const brandId = (sp.get("brand_id") ?? "").trim();
  const from = (sp.get("from") ?? "").trim();
  const to = (sp.get("to") ?? "").trim();
  const admin = supabaseAdmin();
  const nowMs = Date.now();
  const today = bkkYmd(nowMs) as string;

  // ตัวเลือกฟิลเตอร์: แพลตฟอร์มที่เปิด + แบรนด์ (ไม่เอาที่ตั้ง "ซ่อนในช่องทางขาย" ที่หน้าแบรนด์ · เดิม = แบรนด์ลูกค้า)
  const [{ data: pf }, { data: br }] = await Promise.all([
    admin.from("erp_platforms").select("id, code, name_th, icon_key").eq("is_active", true).order("sort_order", { ascending: true }),
    admin.from("brands").select("id, name").eq("is_active", true).not("hide_in_sales_channels", "is", true).order("name", { ascending: true }),
  ]);
  const platforms = ((pf ?? []) as Record<string, unknown>[]).map((p) => ({ id: String(p.id), code: String(p.code ?? ""), name_th: String(p.name_th ?? p.code ?? ""), icon_key: (p.icon_key as string) ?? null }));
  const brands = ((br ?? []) as Record<string, unknown>[]).map((b) => ({ id: String(b.id), name: String(b.name ?? "") }));
  const pfById = new Map(platforms.map((p) => [p.id, p]));

  // ช่วงที่ต้องใช้: ช่วงที่เลือก · เดือนนี้ + เดือนก่อนช่วงเดียวกัน · 30 วันล่าสุด (สต๊อกใกล้หมด) · วันก่อนหน้า (กราฟชั่วโมง เมื่อเลือกวันเดียว)
  const mtd = monthToDate(today);
  const last30From = shiftYmd(today, -29);
  const singleDay = isYmd(from) && from === to ? from : null;
  const hourPrev = singleDay ? shiftYmd(singleDay, -1) : null;
  // กราฟ (ข้อ 1.3): เดือนของวันท้ายช่วง + เดือนก่อนทั้งเดือน · รายชั่วโมงเทียบ 30 วันก่อนวันที่เลือก · แยกช่องทางอย่างน้อย 14 วัน
  const anchorTo = isYmd(to) ? (to > today ? today : to) : today;
  const anchorYm = anchorTo.slice(0, 7);
  const overlayFrom = `${prevYm(anchorYm)}-01`;
  const hourAvgFrom = singleDay ? shiftYmd(singleDay, -30) : null;
  const pfFrom0 = isYmd(from) ? from : shiftYmd(anchorTo, -29);
  const pfFrom = shiftYmd(anchorTo, -13) < pfFrom0 ? shiftYmd(anchorTo, -13) : pfFrom0;
  const windowFrom = isYmd(from) ? minYmd(from, mtd.prevFrom, last30From, hourPrev, overlayFrom, hourAvgFrom, pfFrom) : null;   // ไม่เลือกช่วง = ทั้งหมดอยู่แล้ว
  const fromIso = isYmd(from) ? bkkStartIso(from) : null;
  const toIso = isYmd(to) ? bkkStartIso(shiftYmd(to, 1)) : null;   // ถึงสิ้นวัน "to" (เวลาไทย)
  const inRange = (o: OrderLite) => (!fromIso || (o.ordered_at ?? "") >= fromIso) && (!toIso || (o.ordered_at ?? "") < toIso);
  const inDays = (o: OrderLite, a: string, b: string) => { const d = bkkYmd(o.ordered_at ?? null); return !!d && d >= a && d <= b; };

  // ออเดอร์ทั้งหมดในหน้าต่างเวลาเดียว (ตามฟิลเตอร์แพลตฟอร์ม/แบรนด์) — แบ่งใช้ในหน้านี้ ไม่ถามซ้ำ
  const winOrders: OrderLite[] = await loadPlatformOrders(admin, { platformId, brandId, fromYmd: windowFrom });
  const orders = winOrders.filter(inRange);
  const sales = orders.filter(countsAsSale);
  const monthSales = winOrders.filter((o) => countsAsSale(o) && inDays(o, mtd.from, mtd.to));
  const prevMonthSales = winOrders.filter((o) => countsAsSale(o) && inDays(o, mtd.prevFrom, mtd.prevTo));
  const last30Sales = winOrders.filter((o) => countsAsSale(o) && inDays(o, last30From, today));
  const hourSales = singleDay && hourPrev ? winOrders.filter((o) => countsAsSale(o) && inDays(o, hourAvgFrom ?? hourPrev, singleDay)) : [];
  const overlaySales = winOrders.filter((o) => countsAsSale(o) && inDays(o, overlayFrom, anchorTo));
  const pfSales = winOrders.filter((o) => countsAsSale(o) && inDays(o, pfFrom, anchorTo));

  // รายการสินค้าของทุกออเดอร์ที่นับเป็นยอดขาย (รวมทุกช่วง ไม่ซ้ำ) — ถามทีละชุด พร้อมกันทีละ 4
  const items: ItemLite[] = await loadOrderItems(admin, [...sales, ...monthSales, ...prevMonthSales, ...last30Sales, ...hourSales, ...overlaySales, ...pfSales].map((o) => o.id));
  const valByOrder = itemValueByOrder(items);
  const val = (o: OrderLite) => orderValue(o, valByOrder);
  const sumVal = (os: OrderLite[]) => os.reduce((s, o) => s + val(o), 0);
  /** ค่าที่กราฟใช้ — ไม่มีสิทธิ์ดูเงิน = นับออเดอร์ละ 1 */
  const cv = money ? val : () => 1;
  const sumPaid = (os: OrderLite[]) => os.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const itemsOf = (os: OrderLite[]) => { const ids = new Set(os.map((o) => o.id)); return items.filter((it) => ids.has(it.order_id)); };

  // สินค้าบนแพลตฟอร์ม (catalog) ตามฟิลเตอร์ (แพลตฟอร์ม/แบรนด์) — ไม่นับตัวที่ร้านลบไปแล้ว
  const catalog = await fetchAllPages<{ platform_id: string; matched_parent_sku_id: string | null; match_ignored: boolean | null }>((a, b) => {
    let cq = admin.from("platform_catalog_listings").select("id, platform_id, matched_parent_sku_id, match_ignored").or(LIVE_LISTING_OR);
    if (platformId) cq = cq.eq("platform_id", platformId);
    if (brandId) cq = cq.eq("brand_id", brandId);
    return cq.order("id", { ascending: true }).range(a, b);
  });

  // KPI
  const salesTotal = sumVal(sales);
  const todo = orders.filter(needsAction);
  const cancelled = orders.filter((o) => o.status === "cancelled").length;
  const catalogMatched = catalog.filter((c) => c.matched_parent_sku_id).length;
  const catalogIgnored = catalog.filter((c) => !c.matched_parent_sku_id && c.match_ignored).length;
  const kpi = {
    salesTotal, salesPaid: sumPaid(sales), salesOrders: sales.length, aov: sales.length ? salesTotal / sales.length : 0,
    ordersCount: orders.length, ordersPending: todo.filter((o) => o.status === "new" || o.status === "confirmed").length, ordersToShip: todo.filter((o) => o.status === "packed").length,
    cancelled, cancelRate: orders.length ? cancelled / orders.length : 0,
    unpaid: orders.filter((o) => o.status !== "cancelled" && isUnpaidPlatformStatus(o.platform_status)).length,
    catalogTotal: catalog.length, catalogMatched, catalogIgnored, catalogUnmatched: catalog.length - catalogMatched - catalogIgnored,
  };

  // เดือนนี้ถึงวันนี้ + เดือนก่อนช่วงเดียวกัน + เป้า
  const { data: tgt } = await admin.from("ui_config").select("value").eq("key", SALES_TARGET_KEY).maybeSingle();
  const month = {
    ym: mtd.ym, from: mtd.from, to: mtd.to, sales: sumVal(monthSales), paid: sumPaid(monthSales), orders: monthSales.length,
    prev: { from: mtd.prevFrom, to: mtd.prevTo, sales: sumVal(prevMonthSales), orders: prevMonthSales.length },
    target: readSalesTarget((tgt as { value?: unknown } | null)?.value, mtd.ym, brandId || null),
  };

  // แยกตามแพลตฟอร์ม
  const byPlatform = platforms.map((p) => {
    const os = orders.filter((o) => o.platform_id === p.id);
    const ss = os.filter(countsAsSale);
    const cs = catalog.filter((c) => c.platform_id === p.id);
    return { id: p.id, code: p.code, name_th: p.name_th, icon_key: p.icon_key, orders: os.length, sales: sumVal(ss), paid: sumPaid(ss), catalog: cs.length, matched: cs.filter((c) => c.matched_parent_sku_id).length };
  }).filter((x) => x.orders > 0 || x.catalog > 0);

  // แยกตามสถานะ — ใบจากเมล (ส่งแล้ว สถานะในระบบค้าง new) นับเป็น "ส่งแล้ว"
  const effStatus = (o: { source: string | null; status: string }) => (isReportOnly(o.source) && o.status !== "cancelled" ? "shipped" : o.status);
  const byStatus = STATUS_ORDER.map((s) => ({ status: s, count: orders.filter((o) => effStatus(o) === s).length }));

  // ขายดี (อันดับต้นทั้งตามชิ้น + ตามยอด) + รูปของตัวที่จับคู่ ERP แล้ว
  const rangeItems = itemsOf(sales);
  const imgMapAll = new Map<string, { image: string | null; code: string | null }>();
  let topProducts: (ReturnType<typeof rankTop>[number] & { image?: string | null })[] = rankTop(rangeItems, 10);
  const matchedIds = new Set(rangeItems.filter((it) => it.matched_sku_id).map((it) => it.matched_sku_id as string));
  const imgSkuIds = topProducts.map((t) => t.key).filter((k) => matchedIds.has(k));
  if (imgSkuIds.length) {
    const { data: imgRows } = await admin.from("skus_v2").select("id, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key )").in("id", imgSkuIds);
    const imgMap = new Map<string, string | null>();   // (เดิม) · imgMapAll ด้านล่างเก็บรวมให้กราฟขายดีใช้ต่อ
    for (const r of ((imgRows ?? []) as Record<string, unknown>[])) {
      const parent = r.parent_skus_v2 as { cover_image_r2_key?: string | null } | { cover_image_r2_key?: string | null }[] | null;
      const parentKey = Array.isArray(parent) ? parent[0]?.cover_image_r2_key : parent?.cover_image_r2_key;
      imgMap.set(String(r.id), r2ImageUrl(((r.cover_image_r2_key as string | null) || parentKey) ?? null, 160));
      imgMapAll.set(String(r.id), { image: imgMap.get(String(r.id)) ?? null, code: null });
    }
    topProducts = topProducts.map((t) => ({ ...t, image: imgMap.get(t.key) ?? null }));
  }

  // รายการในออเดอร์ (ช่วงที่เลือก) ที่ยังไม่จับคู่ SKU — ตัดสต๊อก/นับขายดีไม่ได้
  const um = rangeItems.filter((it) => !it.matched_sku_id);
  const umCodes = new Map<string, number>();
  for (const it of um) { const k = it.sku_code || it.name || "?"; umCodes.set(k, (umCodes.get(k) ?? 0) + (Number(it.qty) || 0)); }
  const unmatched = { lines: um.length, codes: umCodes.size, top: [...umCodes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code, qty]) => ({ code, qty })) };

  // ยอดรายวัน (วันไทย) — ไม่เลือกช่วง = 30 วันล่าสุด · เลือกช่วง = ทุกวันในช่วง · ยาวเกิน 120 วัน = รายเดือน
  const dayTo = isYmd(to) ? (to > today ? today : to) : today;
  const dayFrom = isYmd(from) ? from : shiftYmd(dayTo, -29);
  const spanDays = Math.round((Date.parse(`${dayTo}T00:00:00Z`) - Date.parse(`${dayFrom}T00:00:00Z`)) / 86_400_000) + 1;
  const monthly = spanDays > MAX_DAILY;
  const dayMap = new Map<string, { sales: number; orders: number }>();
  if (spanDays > 0) {
    if (monthly) {
      for (let m = dayFrom.slice(0, 7); m <= dayTo.slice(0, 7);) {
        dayMap.set(m, { sales: 0, orders: 0 });
        const [y, mo] = m.split("-").map(Number);
        m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
      }
    } else {
      for (let i = 0; i < spanDays; i++) dayMap.set(shiftYmd(dayFrom, i), { sales: 0, orders: 0 });
    }
    const daySource = isYmd(from) ? sales : last30Sales;
    for (const o of daySource) {
      const d = bkkYmd(o.ordered_at ?? null);
      if (!d || d < dayFrom || d > dayTo) continue;
      const g = dayMap.get(monthly ? d.slice(0, 7) : d);
      if (g) { g.sales += val(o); g.orders += 1; }
    }
  }
  const byDay = { unit: monthly ? "month" : "day", from: dayFrom, to: dayTo, points: [...dayMap.entries()].map(([date, v]) => ({ date, ...v })) };

  // ยอดตามชั่วโมง (เลือกวันเดียว) เทียบวันก่อนหน้า
  const hourly = singleDay && hourPrev ? { day: singleDay, prevDay: hourPrev, cur: hourlyBuckets(hourSales, singleDay, val), prev: hourlyBuckets(hourSales, hourPrev, val) } : null;

  // ช่วงก่อนหน้า (ยาวเท่ากัน) — เฉพาะเมื่อเลือกทั้ง from และ to · เทียบ "ลูกค้าจ่าย" (ไม่ต้องโหลดรายการสินค้าเพิ่ม)
  let prev: { from: string; to: string; salesPaid: number; ordersCount: number } | null = null;
  if (fromIso && toIso && spanDays > 0 && !monthly) {
    const pFrom = shiftYmd(from, -spanDays), pTo = shiftYmd(from, -1);
    const inWin = !!windowFrom && pFrom >= windowFrom;
    const pOrders = inWin ? winOrders.filter((o) => inDays(o, pFrom, pTo)) : await fetchAllPages<OrderLite>((a, b) => {
      let oq = admin.from("platform_orders").select("id, platform_id, status, platform_status, source, total");
      if (platformId) oq = oq.eq("platform_id", platformId);
      if (brandId) oq = oq.eq("brand_id", brandId);
      return oq.gte("ordered_at", bkkStartIso(pFrom)).lt("ordered_at", bkkStartIso(shiftYmd(pTo, 1))).order("id", { ascending: true }).range(a, b);
    });
    prev = { from: pFrom, to: pTo, salesPaid: sumPaid(pOrders.filter(countsAsSale)), ordersCount: pOrders.length };
  }

  // ต้องส่งวันนี้ / เลยกำหนด (ออเดอร์ที่ยังต้องจัดการ ทุกวันที่สั่ง — กติกาเดียวกับศูนย์ออเดอร์)
  let openQ = admin.from("platform_orders").select("id, status, source, platform_status, ship_by_at, wh_flag:raw->shopee->>fulfillment_flag").in("status", ["new", "confirmed", "packed"]).not("ship_by_at", "is", null).limit(1000);
  if (platformId) openQ = openQ.eq("platform_id", platformId);
  if (brandId) openQ = openQ.eq("brand_id", brandId);
  const { data: openRows } = await openQ;
  const open = ((openRows ?? []) as { status: string; source: string | null; platform_status: string | null; ship_by_at: string | null; wh_flag: string | null }[]).filter(needsAction);
  const dues = open.map((o) => shipDue(o, nowMs));
  const shipDueCounts = { late: dues.filter((d) => d === "late").length, today: dues.filter((d) => d === "today").length, tomorrow: dues.filter((d) => d === "tomorrow").length };

  // ออเดอร์ล่าสุด 8 ใบ (ไม่ขึ้นกับช่วงวันที่)
  let lastQ = admin.from("platform_orders").select("id, platform_id, order_no, external_order_id, total, status, platform_status, source, ordered_at").not("ordered_at", "is", null).order("ordered_at", { ascending: false }).limit(8);
  if (platformId) lastQ = lastQ.eq("platform_id", platformId);
  if (brandId) lastQ = lastQ.eq("brand_id", brandId);
  const { data: lastRows } = await lastQ;
  // รูป + SKU ของสินค้าในแถว (ข้อ 1.2 · เจ้าของเลือก 2026-12-05) — ตัวเดียวกับคอลัมน์ "สินค้า" ในศูนย์ออเดอร์ (รูป SKU → รุ่น)
  const lastMedia = await orderItemsWithMedia(admin, ((lastRows ?? []) as { id: unknown }[]).map((o) => String(o.id))).catch(() => new Map<string, OrderItemMedia[]>());
  const latest = ((lastRows ?? []) as Record<string, unknown>[]).map((o) => {
    const p = pfById.get(String(o.platform_id ?? ""));
    const ps = productSummary(lastMedia.get(String(o.id)) ?? []);
    return {
      products: ps.products.map((x) => ({ sku_code: x.sku_code, name: x.name, qty: x.qty, image: r2ImageUrl(x.image_key, 120) })), item_count: ps.item_count,
      id: String(o.id), ordered_at: (o.ordered_at as string) ?? null, platform_code: p?.code ?? null, platform_name: p?.name_th ?? null, icon_key: p?.icon_key ?? null,
      order_no: String(o.order_no || o.external_order_id || "").trim() || null, total: Number(o.total) || 0,
      status: effStatus({ source: (o.source as string) ?? null, status: String(o.status ?? "") }), unpaid: isUnpaidPlatformStatus(o.platform_status as string | null),
    };
  });

  // ── กราฟ 5 ตัว + เทียบ ณ เวลาเดียวกัน (ข้อ 1.3) ──
  const nowCompare = singleDay === today ? sameTimeCompare(winOrders.filter((o) => countsAsSale(o) && inDays(o, shiftYmd(today, -7), today)), today, nowMs, cv) : null;
  const curHour = Number(new Date(nowMs + 7 * 3600_000).toISOString().slice(11, 13));
  const anchorLast = anchorYm === today.slice(0, 7) ? +today.slice(8, 10) : null;
  const pfCode = (id: string | null) => pfById.get(String(id ?? ""))?.code ?? "other";
  const rankWithImages = (os: OrderLite[]) => rankTop(itemsOf(os), 10);
  const topSets = {
    range: rankWithImages(sales),
    today: rankWithImages(last30Sales.filter((o) => inDays(o, today, today))),
    d7: rankWithImages(last30Sales.filter((o) => inDays(o, shiftYmd(today, -6), today))),
    month: rankWithImages(monthSales),
  };
  // รูปของตัวที่จับคู่ ERP แล้ว (ปก SKU → ปกสินค้าแม่) — ถามครั้งเดียวรวมทุกชุด
  const topIds = [...new Set(Object.values(topSets).flat().map((t) => t.key))].filter((k) => /^[0-9a-f-]{36}$/i.test(k) && !imgMapAll.has(k));
  if (topIds.length) {
    const { data: imgRows } = await admin.from("skus_v2").select("id, code, cover_image_r2_key, parent_skus_v2 ( cover_image_r2_key )").in("id", topIds);
    for (const r of ((imgRows ?? []) as Record<string, unknown>[])) {
      const parent = r.parent_skus_v2 as { cover_image_r2_key?: string | null } | { cover_image_r2_key?: string | null }[] | null;
      const parentKey = Array.isArray(parent) ? parent[0]?.cover_image_r2_key : parent?.cover_image_r2_key;
      imgMapAll.set(String(r.id), { image: r2ImageUrl(((r.cover_image_r2_key as string | null) || parentKey) ?? null, 160), code: (r.code as string) ?? null });
    }
  }
  const withImg = (ts: ReturnType<typeof rankTop>) => ts.map((t) => ({ ...t, sku: imgMapAll.get(t.key)?.code ?? t.sku, image: imgMapAll.get(t.key)?.image ?? null }));
  const charts = {
    month: monthOverlay(overlaySales, anchorYm, anchorLast, cv),
    platforms: platformDaily(pfSales, pfFrom, anchorTo, pfCode, cv),
    hourly: singleDay ? hourlyStats(hourSales, singleDay, cv, { untilHour: singleDay === today ? curHour : null }) : null,
    top: { range: withImg(topSets.range), today: withImg(topSets.today), d7: withImg(topSets.d7), month: withImg(topSets.month) },
  };

  // สถานะการเชื่อมต่อต่อร้าน: ดึงออเดอร์ (lib/order-pull-health) + ดึงสินค้า (catalog_refresh)
  type ConnShop = { platform: string; brand_id: string | null; label: string; mode: string; state: string; headline: string; fix: string | null; last_run_at: string | null; catalog: { ok: boolean; at: string | null; error: string | null } | null };
  let connection: { shops: ConnShop[]; last_pull_at: string | null } = { shops: [], last_pull_at: null };
  try {
    const [{ shops }, { data: crs }] = await Promise.all([
      loadPullInputs(admin),
      admin.from("ui_config").select("key, value").like("key", `${CATALOG_REFRESH_PREFIX}%`),
    ]);
    const cat = new Map(((crs ?? []) as { key: string; value: unknown }[]).map((r) => [r.key.slice(CATALOG_REFRESH_PREFIX.length), normalizeRefreshState(r.value)]));
    const pfCode = platformId ? pfById.get(platformId)?.code ?? null : null;
    const list = shops.filter((s) => s.mode !== "none" && (!brandId || !s.brand_id || s.brand_id === brandId) && (!pfCode || s.platform === pfCode));
    connection = {
      shops: list.map((s) => {
        const h = shopPullHealth(s, nowMs);
        const c = s.brand_id ? cat.get(`${s.platform}:${s.brand_id}`) : undefined;
        return { platform: s.platform, brand_id: s.brand_id, label: s.label, mode: s.mode, state: h.state, headline: h.headline, fix: h.fix, last_run_at: s.run?.at ?? null, catalog: c ? { ok: c.ok, at: c.last_done_at, error: c.error } : null };
      }),
      last_pull_at: list.map((s) => s.run?.at ?? "").filter(Boolean).sort().pop() ?? null,
    };
  } catch { /* สถานะเชื่อมต่อโหลดไม่ได้ ไม่ทำให้แดชบอร์ดล้ม */ }

  if (!money) {
    // ตัดยอดเงินทิ้งทั้งหมดก่อนส่ง (หน้าเว็บโชว์จำนวนออเดอร์/ชิ้นแทน)
    const noTop = (ts: { sales: number }[]) => ts.map((t) => ({ ...t, sales: 0 }));
    return NextResponse.json({
      money: false, filters: { platforms, brands },
      kpi: { ...kpi, salesTotal: null, salesPaid: null, aov: null },
      month: { ...month, sales: null, paid: null, prev: { ...month.prev, sales: null }, target: null },
      byPlatform: byPlatform.map((p) => ({ ...p, sales: null, paid: null })), byStatus,
      topProducts: topProducts.map((t) => ({ ...t, sales: null })),
      byDay: { ...byDay, points: byDay.points.map((p) => ({ ...p, sales: null })) },
      hourly: hourly ? { ...hourly, cur: hourlyBuckets(hourSales, hourly.day, cv), prev: hourlyBuckets(hourSales, hourly.prevDay, cv) } : null,
      prev: prev ? { ...prev, salesPaid: null } : null, nowCompare,
      charts: { ...charts, top: { range: noTop(charts.top.range), today: noTop(charts.top.today), d7: noTop(charts.top.d7), month: noTop(charts.top.month) } },
      shipDue: shipDueCounts, unmatched, latest: latest.map((o) => ({ ...o, total: null })), connection, today, error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ money: true, filters: { platforms, brands }, kpi, month, byPlatform, byStatus, topProducts, byDay, hourly, prev, nowCompare, charts, shipDue: shipDueCounts, unmatched, latest, connection, today, error: null }, { headers: { "Cache-Control": "no-store" } });
}

// ตั้ง/ลบเป้ายอดขายรายเดือน (ทั้งหมด หรือ ต่อแบรนด์) — แก้ได้ ลบได้ ทุกครั้งลง audit
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  // ➕ 2026-11-23: platform_code = เป้าแยกช่องทาง (หน้าภาพรวมการตลาด) · ไม่ส่ง = เป้ารวมเหมือนเดิม
  let body: { set_target?: boolean; month?: string; brand_id?: string | null; platform_code?: string | null; amount?: number | string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  if (!body.set_target) return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  const ym = String(body.month ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(ym)) return NextResponse.json({ error: "เดือนไม่ถูกต้อง" }, { status: 400 });
  const brandId = String(body.brand_id ?? "").trim() || null;
  const platformCode = String(body.platform_code ?? "").trim() || null;
  if (platformCode && !/^[a-z0-9_]{2,32}$/.test(platformCode)) return NextResponse.json({ error: "ช่องทางไม่ถูกต้อง" }, { status: 400 });
  const amount = body.amount == null || body.amount === "" ? null : Number(body.amount);
  if (amount != null && (!Number.isFinite(amount) || amount < 0)) return NextResponse.json({ error: "จำนวนเงินไม่ถูกต้อง" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("ui_config").select("value").eq("key", SALES_TARGET_KEY).maybeSingle();
  const before = readSalesTarget((cur as { value?: unknown } | null)?.value, ym, brandId, platformCode);
  const next = writeSalesTarget((cur as { value?: unknown } | null)?.value, ym, brandId, amount, platformCode);
  const { error } = await admin.from("ui_config").upsert({ key: SALES_TARGET_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const after = readSalesTarget(next, ym, brandId, platformCode);
  await writeAudit(admin, {
    action: after == null ? "delete" : before == null ? "create" : "update", entityType: "platform_sales_target", entityId: brandId,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { month: ym, brand_id: brandId, platform_code: platformCode, label: `เป้ายอดขาย ${ym}${brandId ? "" : " (ทุกแบรนด์)"}${platformCode ? ` · ${platformCode}` : ""}`, ...auditChangeMeta({ target: before }, { target: after }) },
  });
  return NextResponse.json({ ok: true, target: after, error: null });
}
