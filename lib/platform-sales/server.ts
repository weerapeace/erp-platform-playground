/**
 * 📈 ยอดขายสินค้าบนแพลตฟอร์ม (ของกลาง · ฝั่งเซิร์ฟเวอร์) — ตัวนับเดียวที่ใช้ทั้ง
 *   - หน้า /master/platform-sales (API /api/platform-sales/report · รายเดือน/รายวัน)
 *   - รายงานอัตโนมัติ "ยอดขายแพลตฟอร์มรายวัน" (lib/email-report/source-platform-sales → Gmail / LINE / Discord)
 * ตัวเลขสองที่จึงตรงกันเสมอ
 *
 * กติกา:
 *   - อ่าน platform_orders + platform_order_items ทุกแหล่ง (เมล / ไฟล์ / API) ตามวันที่สั่งซื้อ "เวลาไทย"
 *   - ไม่นับออเดอร์ที่ยกเลิก (นับแยก) · ยอดเงิน = ราคาสินค้า × จำนวน (ไม่รวมค่าส่ง · ยังไม่หักค่าธรรมเนียม)
 *   - สินค้าที่ยังไม่จับคู่ SKU ยังนับ (โชว์ชื่อจากร้าน) · ผูกระดับรุ่น (matched_parent_sku_id) = แถว "รุ่น X (ไม่แยกสี)"
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { countsAsSale } from "@/lib/platform-order-status";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { loadSetRecipes } from "@/lib/sku-set-server";
import { RETURN_PLATFORM_STATUS_RE } from "@/lib/order-returns";
import { emailRefundScope } from "@/lib/platform-email/server";
import { productKey, type ProductRow } from "@/lib/platform-sales/products";
import type { OrderLineRef } from "@/lib/order-line-match";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SalesRange = { from: string; to: string };

/** ต้นวัน/ต้นวันถัดไป ตามเวลาไทย (00:00 น. ไทย = 17:00 UTC ของวันก่อน) · date = "YYYY-MM-DD" */
export function dayBoundsTh(date: string): SalesRange {
  const [y, m, d] = date.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, d, -7)).toISOString(), to: new Date(Date.UTC(y, m - 1, d + 1, -7)).toISOString() };
}
/** ต้นเดือน/ต้นเดือนถัดไป ตามเวลาไทย · ym = "YYYY-MM" */
export function monthBoundsTh(ym: string): SalesRange {
  const [y, m] = ym.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, 1, -7)).toISOString(), to: new Date(Date.UTC(y, m, 1, -7)).toISOString() };
}
/** วันที่ไทย "YYYY-MM-DD" ของเวลา ISO · เลื่อนวันได้ (shift = -1 → เมื่อวาน) */
export function thaiDate(iso: string | Date = new Date(), shift = 0): string {
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  return new Date(t + 7 * 3600_000 + shift * 86400_000).toISOString().slice(0, 10);
}
export const isDateKey = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
/** ช่วงหลายวันตามเวลาไทย: n วันที่จบที่ end (รวม end) · end = "YYYY-MM-DD" */
export function daysBoundsTh(end: string, n: number): SalesRange {
  const [y, m, d] = end.split("-").map(Number);
  return { from: new Date(Date.UTC(y, m - 1, d - (n - 1), -7)).toISOString(), to: new Date(Date.UTC(y, m - 1, d + 1, -7)).toISOString() };
}
/** เลื่อนวันที่ "YYYY-MM-DD" ไป n วัน */
export const shiftDateKey = (date: string, n: number) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
/** เดือนก่อนหน้าของ "YYYY-MM-DD" หรือ "YYYY-MM" → "YYYY-MM" */
export const prevMonthKey = (dateOrYm: string) => { const [y, m] = dateOrYm.split("-").map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); };

/**
 * ชื่อสินค้าสั้น (แถวเดียว) จากชื่อยาวบนแพลตฟอร์ม/ERP — "Louis Montini (Shiisaa) กระเป๋าสตางค์ผู้ชาย… TTM121" → "Shiisaa กระเป๋าสตางค์ผู้ชาย…"
 * ตัดชื่อแบรนด์หน้าวงเล็บ (เหลือชื่อรุ่นในวงเล็บ) · ตัดรหัสรุ่นท้ายชื่อ · ยาวเกิน max ตัดแล้วใส่ …
 */
export function shortProductName(title: string, max = 40): string {
  let s = title.replace(/\s+/g, " ").trim();
  const m = /^[^()]{2,40}\(([^)]{1,40})\)\s*(.*)$/.exec(s);
  if (m) s = `${m[1].trim()} ${m[2]}`.trim();
  s = s.replace(/\s+[A-Z]{2,}\d{1,4}[A-Z]?(-[\w/]+)?$/, "").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
/** กุญแจแถว (ร้าน × สินค้า) — ใช้จับคู่แถวข้ามช่วงเวลา (เทียบวันก่อนรายสินค้า) */
export const salesLineKey = (l: Pick<SalesLine, "shop" | "code" | "title" | "color" | "match">) =>
  `${l.shop}|${l.match === "sku" ? l.code : l.match === "model" ? `รุ่น:${l.code}` : `${l.title}|${l.color ?? ""}`}`;

/** สินค้า 1 แถว ต่อ ร้าน × SKU (หรือ × รุ่น / × ชื่อจากร้าน เมื่อยังไม่จับคู่) */
export type SalesLine = {
  shop: string;
  /** รหัส SKU / รหัสรุ่น (ไม่แยกสี) / null = ยังไม่จับคู่ */
  code: string | null;
  /** ชื่อสินค้าจากร้าน */
  title: string;
  /** สีของ SKU (ERP) หรือตัวเลือกจากเมล (ยังไม่จับคู่) */
  color: string | null;
  match: "sku" | "model" | "none";
  qty: number;
  amt: number;
  image: string | null;
  /** id SKU (match sku) — ใช้ดึงสต๊อกคงเหลือ */
  sku_id: string | null;
  /** รุ่นแม่ (Parent SKU) — จัดกลุ่มตามรุ่น · null = ยังไม่จับคู่ / SKU ไม่มีรุ่น */
  parent: { code: string; name: string | null } | null;
  /** ชื่อแพลตฟอร์ม (Shopee / Lazada …) — จัดกลุ่มตามแพลตฟอร์ม */
  platform: string;
};
export type DailyTotal = { date: string; orders: number; cancelled: number; qty: number; amount: number; /** ยอด ฿ ต่อแพลตฟอร์ม (code) — กราฟแท่งซ้อน */ by_platform?: Record<string, number> };
export type PlatformSales = {
  platforms: { id: string; code: string; name_th: string }[];
  brands: { id: string; name: string }[];
  summary: {
    orders: number; cancelled: number; qty: number; amount: number; no_price_orders: number; pending_items: number; returns: number; from_email: number;
    /** สินค้าที่ยังไม่จับคู่ SKU (แถว · ชิ้น · ฿) */
    unmatched_rows: number; unmatched_qty: number; unmatched_amount: number;
    /** คืนสินค้า/คืนเงินตามสถานะบนร้าน (Shopee TO_RETURN · Lazada returned …) — ยังนับในยอดขาย · ยอดสุทธิ = amount − returned_amount */
    returned_orders: number; returned_qty: number; returned_amount: number;
  };
  /** ยอดต่อแพลตฟอร์ม (การ์ด/กราฟโดนัท) */
  by_platform: { code: string; name: string; orders: number; qty: number; amount: number }[];
  /** สินค้า 1 แถว รวมทุกร้าน (แยกยอดต่อแพลตฟอร์มใน by_platform) — หน้า /master/platform-sales */
  products: ProductRow[];
  by_shop: { shop: string; orders: number; qty: number; amount: number }[];
  lines: SalesLine[];
  /** ยอดรายวันในช่วง (เรียงตามวัน) */
  daily: DailyTotal[];
};

type OrderRow = { id: string; platform_id: string; brand_id: string | null; status: string; platform_status: string | null; source: string | null; ordered_at: string | null };
type ItemRow = { order_id: string; sku_code: string | null; name: string | null; qty: number | null; price: number | null; matched_sku_id: string | null; matched_parent_sku_id: string | null; raw: Record<string, unknown> | null };

/** ชื่อแถวแบบเดิมของหน้ารายงาน (ตาราง SoldProductsTable) — ชื่อ · สี / — รุ่น X (ไม่แยกสี) / — ยังไม่จับคู่ */
export function lineDisplayName(l: SalesLine): string {
  if (l.match === "sku") return `${l.title}${l.color ? ` · ${l.color}` : ""}`;
  if (l.match === "model") return `${l.title} — รุ่น ${l.code} (ไม่แยกสี)`;
  return `${l.title}${l.color ? ` · ${l.color}` : ""} — ยังไม่จับคู่`;
}

/**
 * opts.sets = "sets" (ค่าเริ่ม · นับชุดเป็นชุด) | "pieces" (แตกชุดเป็นชิ้น — ชิ้นนี้ออกไปกี่ชิ้นรวมที่อยู่ในชุด · ยอดเงินชุดเฉลี่ยตามจำนวนชิ้น)
 * ข้อเสนอ 4 ชุดสินค้า (เจ้าของเลือก 2026-12-03) · สูตรแตกชุด = lib/sku-set-server (ตัวเดียวกับหน้าแพ็ก/ตัวตัดคลัง)
 */
export async function loadPlatformSales(admin: Admin, opts: { range: SalesRange; platformId?: string; brandId?: string; sets?: "sets" | "pieces" }): Promise<PlatformSales> {
  const { from, to } = opts.range;
  const [{ data: pf }, { data: br }] = await Promise.all([
    admin.from("erp_platforms").select("id, code, name_th").in("code", ["shopee", "lazada", "tiktok", "line_shopping", "website"]).order("sort_order"),
    admin.from("brands").select("id, name, hide_in_sales_channels").order("name"),
  ]);
  const platforms = (pf ?? []) as { id: string; code: string; name_th: string }[];
  const brandRows = (br ?? []) as { id: string; name: string; hide_in_sales_channels: boolean | null }[];
  // ชื่อแบรนด์ของออเดอร์ = ทุกแบรนด์ · ตัวเลือกกรอง = ไม่เอาที่ตั้ง "ซ่อนในช่องทางขาย" (หน้าแบรนด์)
  const brands = brandRows.filter((b) => b.hide_in_sales_channels !== true).map(({ id, name }) => ({ id, name }));
  const pfName = new Map(platforms.map((p) => [p.id, p.name_th]));
  const pfCode = new Map(platforms.map((p) => [p.id, p.code]));
  const brandName = new Map(brandRows.map((b) => [b.id, b.name]));

  const orders = await fetchAllPages<OrderRow>((a, b) => {
    let q = admin.from("platform_orders").select("id, platform_id, brand_id, status, platform_status, source, ordered_at").gte("ordered_at", from).lt("ordered_at", to).order("id").range(a, b);
    if (opts.platformId) q = q.eq("platform_id", opts.platformId);
    if (opts.brandId) q = q.eq("brand_id", opts.brandId);
    return q;
  });
  // ยอดขาย = ไม่ยกเลิก และผู้ซื้อจ่ายแล้ว (ออเดอร์ UNPAID จาก Shopee/TikTok API ยังไม่นับ — กติกากลาง countsAsSale)
  const active = orders.filter(countsAsSale);
  const cancelledN = orders.filter((o) => o.status === "cancelled").length;
  const orderOf = new Map(active.map((o) => [o.id, o]));

  let items: ItemRow[] = [];
  const ids = active.map((o) => o.id);
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await admin.from("platform_order_items").select("order_id, sku_code, name, qty, price, matched_sku_id, matched_parent_sku_id, raw").in("order_id", ids.slice(i, i + 300));
    items.push(...((data ?? []) as ItemRow[]));
  }
  if (opts.sets === "pieces") {
    // 🎁 แตกชุดเป็นชิ้น: จำนวน = ชุด × ต่อชุด · ราคาต่อชิ้น = ราคาชุด ÷ จำนวนชิ้นในชุด (ยอดเงินรวมเท่าเดิม)
    const recipes = await loadSetRecipes(admin, items.map((i) => i.matched_sku_id));
    if (recipes.size) items = items.flatMap((it) => {
      const r = it.matched_sku_id ? recipes.get(it.matched_sku_id) : undefined;
      if (!r || !r.items.length) return [it];
      const per = r.items.reduce((a, p) => a + p.qty, 0) || 1;
      return r.items.map((p) => ({ ...it, name: null, matched_sku_id: p.sku_id, matched_parent_sku_id: null, qty: Number(it.qty ?? 0) * p.qty, price: it.price == null ? null : Number(it.price) / per, raw: null }));
    });
  }

  const skuIds = [...new Set(items.map((i) => i.matched_sku_id).filter(Boolean) as string[])];
  const skuInfo = new Map<string, { code: string; name: string | null; color: string | null; image: string | null; parent_id: string | null }>();
  for (let i = 0; i < skuIds.length; i += 300) {
    const { data } = await admin.from("skus_v2").select(`id, code, name_th, color_platform_th, color, parent_sku_id, ${SKU_COVER_SELECT}`).in("id", skuIds.slice(i, i + 300));
    for (const s of (data ?? []) as Record<string, unknown>[]) {
      skuInfo.set(String(s.id), { code: String(s.code), name: (s.name_th as string | null) ?? null, color: (s.color_platform_th as string | null) ?? (s.color as string | null) ?? null, image: coverUrl(resolveSkuCover(s).key), parent_id: (s.parent_sku_id as string | null) ?? null });
    }
  }
  // รุ่นแม่: ของ SKU (จัดกลุ่มตาม Parent SKU) + ผูกระดับรุ่น (ไม่แยกสี เช่น Lazada ที่เมลไม่บอกสี → แถว "รุ่น X (ไม่แยกสี)")
  const parentIds = [...new Set([
    ...items.filter((i) => !i.matched_sku_id && i.matched_parent_sku_id).map((i) => i.matched_parent_sku_id as string),
    ...[...skuInfo.values()].map((s) => s.parent_id).filter((x): x is string => !!x),
  ])];
  const parentOf = new Map<string, { code: string; name: string | null }>();
  for (let i = 0; i < parentIds.length; i += 300) {
    const { data } = await admin.from("parent_skus_v2").select("id, code, name_th").in("id", parentIds.slice(i, i + 300));
    for (const p of (data ?? []) as { id: string; code: string; name_th: string | null }[]) parentOf.set(p.id, { code: p.code, name: p.name_th ?? null });
  }
  const parentCode = new Map([...parentOf].map(([id, p]) => [id, p.code]));
  // ชุดสินค้า (Gift set) ที่ขายเป็นชุด → ส่วนประกอบข้างใน (โชว์ในรายละเอียดแถว)
  const setOf = opts.sets === "pieces" ? new Map() : await loadSetRecipes(admin, skuIds).catch(() => new Map());

  // รวมเป็นแถวละ ร้าน × สินค้า
  const shopLabel = (o: OrderRow) => [pfName.get(o.platform_id) ?? "แพลตฟอร์มอื่น", o.brand_id ? brandName.get(o.brand_id) : null].filter(Boolean).join(" · ");
  const rows = new Map<string, SalesLine>();
  const byShop = new Map<string, { shop: string; orders: Set<string>; qty: number; amount: number }>();
  const byDay = new Map<string, DailyTotal>();
  const day = (o: OrderRow) => {
    const d = o.ordered_at ? thaiDate(o.ordered_at) : "";
    const t = byDay.get(d) ?? { date: d, orders: 0, cancelled: 0, qty: 0, amount: 0 };
    byDay.set(d, t);
    return t;
  };
  for (const o of orders) { const t = day(o); if (o.status === "cancelled") t.cancelled++; else if (countsAsSale(o)) t.orders++; }
  let qty = 0, amount = 0, pending = 0;
  const products = new Map<string, ProductRow & { _orders: Set<string> }>();
  const byPf = new Map<string, { code: string; name: string; orders: Set<string>; qty: number; amount: number }>();
  const unmatched = { qty: 0, amount: 0 };
  const returned = { orders: new Set<string>(), qty: 0, amount: 0 };
  const noPrice = new Set<string>();
  for (const it of items) {
    const o = orderOf.get(it.order_id);
    if (!o) continue;
    const q = Number(it.qty ?? 0), amt = it.price != null ? Number(it.price) * q : 0;
    if (it.price == null) noPrice.add(o.id);
    const sku = it.matched_sku_id ? skuInfo.get(it.matched_sku_id) : undefined;
    const model = !sku && it.matched_parent_sku_id ? parentCode.get(it.matched_parent_sku_id) : undefined;
    if (!sku && !model) pending++;
    const variant = (it.raw?.variant as string | null) ?? null;
    const shop = shopLabel(o);
    const title = it.name ?? sku?.name ?? sku?.code ?? model ?? "(ไม่มีชื่อ)";
    const key = `${shop}|${sku?.code ?? (model ? `รุ่น:${model}` : `${title}|${variant ?? ""}`)}`;
    const parentId = sku ? sku.parent_id : model ? it.matched_parent_sku_id : null;
    const r = rows.get(key) ?? {
      shop, code: sku?.code ?? model ?? null, title, color: sku ? sku.color : model ? null : variant,
      match: sku ? "sku" : model ? "model" : "none", qty: 0, amt: 0, image: sku?.image ?? null,
      sku_id: sku ? it.matched_sku_id : null, parent: parentId ? parentOf.get(parentId) ?? null : null,
      platform: pfName.get(o.platform_id) ?? "แพลตฟอร์มอื่น",
    } satisfies SalesLine;
    r.qty += q; r.amt += amt;
    rows.set(key, r);
    const s = byShop.get(shop) ?? { shop, orders: new Set<string>(), qty: 0, amount: 0 };
    s.orders.add(o.id); s.qty += q; s.amount += amt;
    byShop.set(shop, s);
    const t = day(o); t.qty += q; t.amount += amt;
    qty += q; amount += amt;

    // ── สินค้า 1 แถว รวมทุกร้าน ──
    const pc = pfCode.get(o.platform_id) ?? "other";
    if (t) { t.by_platform = t.by_platform ?? {}; t.by_platform[pc] = (t.by_platform[pc] ?? 0) + amt; }
    const pf = byPf.get(pc) ?? byPf.set(pc, { code: pc, name: pfName.get(o.platform_id) ?? "แพลตฟอร์มอื่น", orders: new Set(), qty: 0, amount: 0 }).get(pc)!;
    pf.orders.add(o.id); pf.qty += q; pf.amount += amt;
    const isRet = RETURN_PLATFORM_STATUS_RE.test(String(o.platform_status ?? ""));
    if (isRet) { returned.orders.add(o.id); returned.qty += q; returned.amount += amt; }
    const match: ProductRow["match"] = sku ? "sku" : model ? "model" : "none";
    const color = sku ? sku.color : model ? null : variant;
    const pTitle = match === "none" ? title : (sku?.name ?? title);
    const pk = productKey({ match, code: sku?.code ?? model ?? null, title: match === "none" ? title : "", color: match === "none" ? color : null });
    let pr = products.get(pk);
    if (!pr) {
      const raw = it.raw ?? {};
      let ref: OrderLineRef | null = null;
      if (match === "none") {
        if (o.source === "email" && raw.item_key) ref = { kind: "email", platform_code: String(raw.platform_code ?? pc), item_key: String(raw.item_key), suggest: raw.suggest_sku_id ? { sku_id: String(raw.suggest_sku_id), code: String(raw.suggest_code ?? "") } : null };
        else if (it.sku_code?.trim()) ref = { kind: "api", shop: pc, code: it.sku_code.trim(), brand_id: o.brand_id };
      }
      const set = sku && it.matched_sku_id ? setOf.get(it.matched_sku_id) : undefined;
      pr = {
        key: pk, match, code: sku?.code ?? model ?? null, title: pTitle, color, sku_id: sku ? it.matched_sku_id : null,
        parent: parentId && parentOf.get(parentId) ? { id: parentId, ...parentOf.get(parentId)! } : null,
        image: sku?.image ?? null, qty: 0, amt: 0, orders: 0, by_platform: {}, by_shop: [], ret_qty: 0, ret_amt: 0, prev_qty: null, prev_amt: null,
        ref, set_items: set ? set.items.map((x: { code: string; qty: number }) => ({ code: x.code, qty: x.qty })) : null, _orders: new Set(),
      };
      products.set(pk, pr);
    }
    pr.qty += q; pr.amt += amt; pr._orders.add(o.id);
    const bp = pr.by_platform[pc] ?? { qty: 0, amt: 0 }; bp.qty += q; bp.amt += amt; pr.by_platform[pc] = bp;
    const bs = pr.by_shop.find((x) => x.shop === shop); if (bs) { bs.qty += q; bs.amt += amt; } else pr.by_shop.push({ shop, qty: q, amt });
    if (isRet) { pr.ret_qty += q; pr.ret_amt += amt; }
    if (match === "none") { unmatched.qty += q; unmatched.amount += amt; }
  }
  const productRows: ProductRow[] = [...products.values()].map(({ _orders, ...p }) => ({ ...p, orders: _orders.size }));

  // คำขอคืนเงินที่เข้ามาในช่วงนี้ — นับต่อคำขอ (ยื่นคำขอ + ผลพิจารณาของเลขเดียวกัน = 1) · ไม่หักยอด
  //   นับเฉพาะร้านที่ยังไม่ต่อ API (ตอนนี้ = IG International · สเปก 6 ธ.ค. 3.2) — ร้านที่ต่อ API แล้วรู้การคืนจากสถานะออเดอร์
  const [{ data: ret }, refundScope] = await Promise.all([
    admin.from("platform_email_inbox").select("id, ref_no, external_order_id, shop_name")
      .eq("kind", "return_requested").gte("received_at", from).lt("received_at", to).limit(5000),
    emailRefundScope(admin),
  ]);
  const returns = new Set(((ret ?? []) as { id: string; ref_no: string | null; external_order_id: string | null; shop_name: string | null }[])
    .filter((r) => refundScope.allow(r.shop_name)).map((r) => r.ref_no ?? r.external_order_id ?? r.id)).size;

  return {
    platforms, brands,
    summary: {
      orders: active.length, cancelled: cancelledN, qty, amount,
      no_price_orders: noPrice.size, pending_items: pending, returns,
      from_email: active.filter((o) => o.source === "email").length,
      unmatched_rows: productRows.filter((p) => p.match === "none").length, unmatched_qty: unmatched.qty, unmatched_amount: unmatched.amount,
      returned_orders: returned.orders.size, returned_qty: returned.qty, returned_amount: returned.amount,
    },
    by_platform: [...byPf.values()].map((p) => ({ code: p.code, name: p.name, orders: p.orders.size, qty: p.qty, amount: p.amount })).sort((a, b) => b.amount - a.amount),
    products: productRows,
    by_shop: [...byShop.values()].map((s) => ({ shop: s.shop, orders: s.orders.size, qty: s.qty, amount: s.amount })).sort((a, b) => b.amount - a.amount),
    lines: [...rows.values()],
    daily: [...byDay.values()].filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date)),
  };
}
