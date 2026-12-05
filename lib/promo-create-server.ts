/**
 * สร้างโปรจากหน้า /master/promotions — ฝั่งเซิร์ฟเวอร์ (ร่าง · พรีวิวกำไร · ส่งขึ้น Shopee · ปิดโปร · แก้วันจบ · ตรวจสิทธิ์)
 * กติกา pure = lib/promo-create (มีเทสต์) · เรียกจาก /api/promotions/drafts เท่านั้น (แอดมิน · เช็กสิทธิ์ที่ route)
 * ⚠️ ส่งขึ้นร้าน = เขียนข้อมูลจริงบน Shopee ดึงคืนไม่ได้ (ปิดโปรได้) → route ต้องได้ confirm:true จากหน้ายืนยันก่อนเสมอ
 *
 * สินค้า → ตัวเลือกบนร้าน: รายการในร้าน (platform_catalog_listings ของร้าน×แบรนด์) ที่รหัสตัวเลือกตรง SKU หรือมีคู่ที่จับไว้ (marketplace_sku_mappings)
 * ทุน = loadSkuCosts (ตัวเดียวกับหน้ากำไร) · ค่าธรรมเนียม = ui_config platform_fee_rates (ตัวเดียวกับแท็บราคา)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { shopeeFetch, shopeeErrorText, ShopeeApiError } from "@/lib/shopee";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { VARIANT_SELECT, loadStockMappings, rawFromSlim } from "@/lib/online-stock-server";
import { mapKey } from "@/lib/online-stock-match";
import { loadSkuCosts } from "@/lib/order-profit-server";
import { FEE_RATES_KEY, parseFeeRates, type FeeRates } from "@/lib/parent-prices";
import { getPlatformId, shopeeTokenOrReason } from "@/app/api/shopee/shared";
import { shopeeConnectedBrandIds } from "@/app/api/shopee/orders-sync";
import { lazadaConnectedBrandIds } from "@/app/api/lazada/orders-sync";
import { promoPhase } from "@/lib/promo-center";
import type { StockShop } from "@/lib/online-stock";
import {
  CREATE_PLATFORMS_LIVE, PROMO_CREATE_SETTINGS_KEY, closeActionOf, draftStatusOf, needsAck, parseCreateSettings, probeVerdict, profitCheck,
  promoPayPrice, sendModeOf, sendProblems, shopEnabled, shopeeAddDiscountBody, shopeeAddVoucherBody, shopeeDiscountItemList,
  type CreateSettings, type DraftInput, type DraftTarget, type ProbeVerdict, type ProfitFlag, type PromoDraft,
} from "@/lib/promo-create";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const TABLE = "marketing_promo_drafts";
const chunk = <T,>(a: T[], n: number) => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

// ───────── ร้าน + ตั้งค่า ─────────
export type CreateShop = { platform: string; brand_id: string; brand_name: string | null; enabled: boolean };
export async function loadCreateSettings(admin: Admin): Promise<CreateSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", PROMO_CREATE_SETTINGS_KEY).maybeSingle();
  return parseCreateSettings((data as { value?: unknown } | null)?.value);
}
export async function saveCreateSettings(admin: Admin, s: CreateSettings): Promise<CreateSettings> {
  const before = await loadCreateSettings(admin);
  const { error } = await admin.from("ui_config").upsert({ key: PROMO_CREATE_SETTINGS_KEY, value: s, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return before;
}
/** ร้าน Shopee/Lazada ที่เชื่อมไว้ + เปิดให้สร้างโปรไหม (ตามตั้งค่า) */
export async function loadCreateShops(admin: Admin, settings: CreateSettings): Promise<CreateShop[]> {
  const [spId, lzId] = await Promise.all([getPlatformId(admin, "shopee"), getPlatformId(admin, "lazada")]);
  const [sp, lz] = await Promise.all([spId ? shopeeConnectedBrandIds(admin, spId) : [], lzId ? lazadaConnectedBrandIds(admin, lzId) : []]);
  const ids = [...new Set([...sp, ...lz])];
  const { data: b } = ids.length ? await admin.from("brands").select("id, name").in("id", ids) : { data: [] };
  const nameOf = new Map(((b ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  const out: CreateShop[] = [];
  for (const [pf, list] of [["shopee", sp], ["lazada", lz]] as const) for (const id of list) out.push({ platform: pf, brand_id: id, brand_name: nameOf.get(id) ?? null, enabled: shopEnabled(settings, pf, id) });
  return out;
}
export async function loadFeeRates(admin: Admin): Promise<FeeRates> {
  const { data } = await admin.from("ui_config").select("value").eq("key", FEE_RATES_KEY).maybeSingle();
  return parseFeeRates((data as { value?: unknown } | null)?.value);
}

// ───────── ร่าง ─────────
function rowToDraft(r: Record<string, unknown>): PromoDraft {
  return {
    id: String(r.id), kind: r.kind as PromoDraft["kind"], name: String(r.name ?? ""), status: r.status as PromoDraft["status"],
    start_at: (r.start_at as string | null) ?? null, end_at: (r.end_at as string | null) ?? null,
    config: r.config as PromoDraft["config"], sku_ids: (r.sku_ids as string[] | null) ?? [], targets: (r.targets as DraftTarget[] | null) ?? [],
    acks: (r.acks as string[] | null) ?? [], created_by_name: (r.created_by_name as string | null) ?? null,
    created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: (r.deleted_at as string | null) ?? null,
  };
}
const DRAFT_COLS = "id, kind, name, status, start_at, end_at, config, sku_ids, targets, acks, created_by_name, created_at, updated_at, deleted_at";
export async function listDrafts(admin: Admin, opts: { deleted?: boolean } = {}): Promise<PromoDraft[]> {
  let q = admin.from(TABLE).select(DRAFT_COLS).order("created_at", { ascending: false }).limit(200);
  q = opts.deleted ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(rowToDraft);
}
export async function getDraft(admin: Admin, id: string): Promise<PromoDraft | null> {
  const { data } = await admin.from(TABLE).select(DRAFT_COLS).eq("id", id).maybeSingle();
  return data ? rowToDraft(data as Record<string, unknown>) : null;
}

/** ผลต่อร้านใหม่ — ร้านเดิมเก็บผลไว้ · ร้านใหม่ = รอส่ง */
function mergeTargets(kind: PromoDraft["kind"], wanted: { platform: string; brand_id: string; brand_name?: string | null }[], prev: DraftTarget[]): DraftTarget[] {
  return wanted.map((w) => {
    const old = prev.find((p) => p.platform === w.platform && p.brand_id === w.brand_id);
    const mode = sendModeOf(kind, w.platform);
    return old && old.mode === mode ? { ...old, brand_name: w.brand_name ?? old.brand_name ?? null } : { platform: w.platform, brand_id: w.brand_id, brand_name: w.brand_name ?? null, mode, status: "pending" };
  });
}

export type SaveResult = { draft: PromoDraft; before: PromoDraft | null };
export async function saveDraft(admin: Admin, input: DraftInput & { acks: string[] }, id: string | null, actor: { id: string | null; name: string | null }, shops: CreateShop[]): Promise<SaveResult> {
  const before = id ? await getDraft(admin, id) : null;
  if (id && !before) throw new UserError("ไม่พบร่างนี้ (อาจถูกลบไปแล้ว)");
  if (before && before.targets.some((t) => t.status === "sent" || t.status === "closed")) throw new UserError("โปรนี้ส่งขึ้นร้านแล้ว แก้ได้แค่วันจบ/ปิดโปร — ถ้าจะทำใหม่กด \"สำเนา\"");
  const allowed = new Map(shops.filter((s) => s.enabled).map((s) => [`${s.platform}|${s.brand_id}`, s]));
  const wanted = input.targets.map((t) => allowed.get(`${t.platform}|${t.brand_id}`)).filter((s): s is CreateShop => !!s);
  const targets = mergeTargets(input.kind, wanted, before?.targets ?? []);
  const row = {
    kind: input.kind, name: input.name.trim(), start_at: input.start_at, end_at: input.end_at, config: input.config,
    sku_ids: [...new Set(input.sku_ids)].slice(0, 500), targets, acks: [...new Set(input.acks)].slice(0, 500), status: draftStatusOf(targets),
    updated_by: actor.id, updated_at: new Date().toISOString(),
  };
  const q = id
    ? admin.from(TABLE).update(row).eq("id", id).select(DRAFT_COLS).single()
    : admin.from(TABLE).insert({ ...row, created_by: actor.id, created_by_name: actor.name }).select(DRAFT_COLS).single();
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return { draft: rowToDraft(data as Record<string, unknown>), before };
}

/** ลบแบบเก็บไว้ก่อน (ถังขยะ) — โปรที่ยังเปิดอยู่บนร้านต้องปิดก่อน */
export async function setDraftDeleted(admin: Admin, id: string, deleted: boolean): Promise<PromoDraft> {
  const d = await getDraft(admin, id);
  if (!d) throw new UserError("ไม่พบร่างนี้");
  if (deleted && d.targets.some((t) => t.status === "sent" && promoPhase({ status: null, start_at: d.start_at, end_at: d.end_at }) !== "ended"))
    throw new UserError("โปรนี้ยังเปิดอยู่บนร้าน — กด \"ปิดโปร\" ก่อนแล้วค่อยลบ");
  const { data, error } = await admin.from(TABLE).update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", id).select(DRAFT_COLS).single();
  if (error) throw new Error(error.message);
  return rowToDraft(data as Record<string, unknown>);
}

export class UserError extends Error {}

// ───────── สินค้า → ตัวเลือกบนร้าน ─────────
export type ShopLine = {
  sku_id: string; code: string; name: string | null; image_key: string | null;
  platform: string; brand_id: string; found: boolean;
  item_id: string | null; model_id: string | null; listing_title: string | null; variant_label: string | null;
  list_price: number | null; current_price: number | null; shop_stock: number | null;
};
type Slim = { id: string; brand_id: string | null; status: string | null; title?: string | null; external_product_id: string | null; sku_code?: string | null; matched_parent_sku_id?: string | null; spm?: unknown; [k: string]: unknown };

export async function resolveShopLines(admin: Admin, skuIds: readonly string[], shops: readonly { platform: string; brand_id: string }[]): Promise<ShopLine[]> {
  const ids = [...new Set(skuIds)].filter(Boolean).slice(0, 500);
  if (!ids.length || !shops.length) return [];
  const skus: { id: string; code: string; name_th: string | null; parent_sku_id: string | null; cover_image_r2_key: string | null }[] = [];
  for (const part of chunk(ids, 200)) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th, parent_sku_id, cover_image_r2_key").in("id", part);
    skus.push(...((data ?? []) as typeof skus));
  }
  const maps = await loadStockMappings(admin);
  const codes = skus.map((s) => s.code);
  const parents = [...new Set(skus.map((s) => s.parent_sku_id).filter((x): x is string => !!x))];
  const out: ShopLine[] = [];
  for (const shop of shops) {
    const pid = await getPlatformId(admin, shop.platform);
    const sel = `id, brand_id, status, title, external_product_id, sku_code, matched_parent_sku_id, ${VARIANT_SELECT[shop.platform as StockShop]}`;
    const listings = new Map<string, Slim>();
    if (pid) {
      for (const part of chunk(codes, 150)) {
        const { data } = await admin.from("platform_catalog_listings").select(sel).eq("platform_id", pid).eq("brand_id", shop.brand_id).in("sku_code", part);
        for (const l of (data ?? []) as unknown as Slim[]) listings.set(l.id, l);
      }
      for (const part of chunk(parents, 150)) {
        const { data } = await admin.from("platform_catalog_listings").select(sel).eq("platform_id", pid).eq("brand_id", shop.brand_id).in("matched_parent_sku_id", part);
        for (const l of (data ?? []) as unknown as Slim[]) listings.set(l.id, l);
      }
    }
    // ตัวเลือกทุกตัวของร้านนี้ → รหัส SKU
    type Hit = Omit<ShopLine, "sku_id" | "code" | "name" | "image_key" | "platform" | "brand_id" | "found"> & { status: string | null };
    const hitOf = new Map<string, Hit>();
    for (const l of listings.values()) {
      if (!l.external_product_id) continue;
      const hasModels = shop.platform === "shopee" ? Array.isArray(l.spm) && (l.spm as unknown[]).length > 0 : true;
      for (const v of shopVariantsOf(shop.platform, rawFromSlim(shop.platform as StockShop, l as never))) {
        const vCode = v.sku?.trim();
        if (!vCode) continue;
        const m = maps.get(mapKey(shop.platform, v.sku!));
        const skuId = m?.is_active !== false && m?.sku_id ? m.sku_id : skus.find((s) => s.code === vCode)?.id;
        if (!skuId || !ids.includes(skuId)) continue;
        const prev = hitOf.get(skuId);
        const live = !/delete|banned|unlist|inactive/i.test(l.status ?? "");
        if (prev && (prev.status && !/delete|banned|unlist|inactive/i.test(prev.status)) && !live) continue;   // เลือกรายการที่ยังขายอยู่ก่อน
        hitOf.set(skuId, {
          item_id: l.external_product_id, model_id: hasModels && v.key && !v.key.startsWith("#") ? v.key : null, listing_title: l.title ?? null,
          variant_label: v.label, list_price: v.price, current_price: v.sale_price ?? v.price, shop_stock: v.stock, status: l.status,
        });
      }
    }
    for (const s of skus) {
      const h = hitOf.get(s.id);
      out.push({
        sku_id: s.id, code: s.code, name: s.name_th, image_key: s.cover_image_r2_key, platform: shop.platform, brand_id: shop.brand_id, found: !!h,
        item_id: h?.item_id ?? null, model_id: h?.model_id ?? null, listing_title: h?.listing_title ?? null, variant_label: h?.variant_label ?? null,
        list_price: h?.list_price ?? null, current_price: h?.current_price ?? null, shop_stock: h?.shop_stock ?? null,
      });
    }
  }
  return out;
}

// ───────── พรีวิว (ข้อ 5 ของตัวช่วย) ─────────
export type PreviewLine = ShopLine & { pay_price: number | null; fee: number | null; unit_cost: number | null; profit: number | null; margin: number | null; flag: ProfitFlag; sold30: number; est_units: number; overlap: string[] };
export type PreviewResult = {
  lines: PreviewLine[]; problems: string[]; min_margin_pct: number; with_cost: boolean;
  estimate: { units: number; sales: number; profit: number | null; days: number };
  warnings: { kind: "overlap" | "stock" | "not_listed" | "seller_center" | "fee"; text: string }[];
};

export async function previewDraft(admin: Admin, input: DraftInput, opts: { withCost: boolean; settings: CreateSettings; now?: number }): Promise<PreviewResult> {
  const now = opts.now ?? Date.now();
  const lines = await resolveShopLines(admin, input.sku_ids, input.targets);
  const [costs, fees] = await Promise.all([loadSkuCosts(admin, input.sku_ids, opts.withCost), loadFeeRates(admin)]);
  // ขายได้ 30 วันล่าสุด ต่อ SKU × ร้าน (ไม่นับยกเลิก)
  const sold = new Map<string, number>();
  if (input.sku_ids.length) {
    const since = new Date(now - 30 * 86400_000).toISOString();
    const pids = new Map<string, string>();
    for (const pf of new Set(input.targets.map((t) => t.platform))) { const id = await getPlatformId(admin, pf); if (id) pids.set(id, pf); }
    for (const part of chunk([...new Set(input.sku_ids)], 100)) {
      const { data } = await admin.from("platform_order_items").select("qty, matched_sku_id, o:platform_orders!inner(platform_id, brand_id, status, ordered_at)")
        .in("matched_sku_id", part).gte("o.ordered_at", since).neq("o.status", "cancelled").limit(20000);
      for (const r of (data ?? []) as unknown as { qty: number | null; matched_sku_id: string; o: { platform_id: string; brand_id: string } | { platform_id: string; brand_id: string }[] }[]) {
        const o = Array.isArray(r.o) ? r.o[0] : r.o; const pf = o ? pids.get(o.platform_id) : null; if (!pf) continue;
        const k = `${r.matched_sku_id}|${pf}|${o.brand_id}`; sold.set(k, (sold.get(k) ?? 0) + Number(r.qty ?? 0));
      }
    }
  }
  const s = Date.parse(input.start_at ?? ""), e = Date.parse(input.end_at ?? "");
  const days = Number.isFinite(s) && Number.isFinite(e) && e > s ? Math.min(30, (e - s) / 86400_000) : 1;
  // โปรเดิมที่ซ้อน (สินค้าเดียวกัน ช่วงเวลาทับกัน)
  const overlapOf = new Map<string, string[]>();
  const found = lines.filter((l) => l.found && l.item_id);
  for (const pf of new Set(found.map((l) => l.platform))) {
    const itemIds = [...new Set(found.filter((l) => l.platform === pf).map((l) => l.item_id!))];
    for (const part of chunk(itemIds, 150)) {
      const { data: its } = await admin.from("marketing_promotion_items").select("kind, promo_id, item_id, model_id").eq("platform", pf).in("item_id", part).limit(5000);
      const rows = (its ?? []) as { kind: string; promo_id: string; item_id: string; model_id: string }[];
      const promoIds = [...new Set(rows.map((r) => r.promo_id))];
      const live = new Map<string, string>();
      for (const pp of chunk(promoIds, 150)) {
        const { data: ps } = await admin.from("marketing_promotions").select("kind, promo_id, name, status, start_at, end_at").eq("platform", pf).in("promo_id", pp);
        for (const p of (ps ?? []) as { kind: string; promo_id: string; name: string | null; status: string | null; start_at: string | null; end_at: string | null }[]) {
          const ps2 = Date.parse(p.start_at ?? ""), pe = Date.parse(p.end_at ?? "");
          const overlapTime = !Number.isFinite(s) || !Number.isFinite(e) || (!(pe <= s) && !(ps2 >= e));
          if (overlapTime && promoPhase(p, now) !== "ended" && promoPhase(p, now) !== "off") live.set(`${p.kind}|${p.promo_id}`, p.name ?? p.promo_id);
        }
      }
      for (const r of rows) {
        const name = live.get(`${r.kind}|${r.promo_id}`); if (!name) continue;
        for (const l of found.filter((x) => x.platform === pf && x.item_id === r.item_id && (!r.model_id || !x.model_id || x.model_id === r.model_id))) {
          const k = `${l.sku_id}|${l.platform}|${l.brand_id}`; const arr = overlapOf.get(k) ?? []; if (!arr.includes(name)) arr.push(name); overlapOf.set(k, arr);
        }
      }
    }
  }
  const out: PreviewLine[] = lines.map((l) => {
    const pay = promoPayPrice(input.kind, l.current_price ?? l.list_price, input.config);
    const unit = opts.withCost ? costs.get(l.sku_id)?.unit ?? null : null;
    const pc = opts.withCost ? profitCheck(pay, unit, fees[l.platform] ?? null, opts.settings.min_margin_pct) : { fee: pay != null && fees[l.platform] ? Math.round((pay * fees[l.platform].pct / 100 + fees[l.platform].fixed) * 100) / 100 : null, profit: null, margin: null, flag: (pay == null ? "no_price" : "no_cost") as ProfitFlag };
    const k = `${l.sku_id}|${l.platform}|${l.brand_id}`;
    const s30 = sold.get(k) ?? 0;
    // ยังไม่ตั้ง % ค่าธรรมเนียมร้านนี้ → ค่าธรรมเนียม = ไม่ทราบ (กำไรที่เห็นยังไม่หัก — เตือนด้านล่าง)
    if (!fees[l.platform]) pc.fee = null;
    return { ...l, pay_price: pay, unit_cost: unit, ...pc, sold30: s30, est_units: Math.round(s30 * days / 30), overlap: overlapOf.get(k) ?? [] };
  });
  const warnings: PreviewResult["warnings"] = [];
  for (const l of out) {
    if (!l.found) warnings.push({ kind: "not_listed", text: `${l.code} ไม่มีขายใน ${l.platform === "shopee" ? "Shopee" : "Lazada"} ร้านนี้ — ข้ามตัวนี้` });
    if (l.overlap.length) warnings.push({ kind: "overlap", text: `${l.code} อยู่ในโปร "${l.overlap.slice(0, 2).join("\", \"")}" ช่วงเดียวกันแล้ว (ร้านอาจไม่ยอมให้ซ้อน/ลดซ้อน)` });
    if (l.found && l.shop_stock != null && l.est_units > 0 && l.shop_stock < l.est_units) warnings.push({ kind: "stock", text: `${l.code} สต๊อกบนร้านเหลือ ${l.shop_stock} น้อยกว่าที่คาดว่าจะขาย (~${l.est_units})` });
  }
  for (const pf of new Set(input.targets.map((t) => t.platform))) if (!fees[pf]) warnings.push({ kind: "fee", text: `${pf === "shopee" ? "Shopee" : "Lazada"}: ยังไม่ได้ตั้ง % ค่าธรรมเนียม — กำไรที่เห็นยังไม่หักค่าธรรมเนียม (จริงอาจต่ำกว่านี้) · ตั้งได้ที่หน้ากำไรตามออเดอร์ › ตั้งค่า` });
  for (const t of input.targets) if (sendModeOf(input.kind, t.platform) === "seller_center") warnings.push({ kind: "seller_center", text: `${t.platform === "shopee" ? "Shopee" : "Lazada"}: ชนิดนี้รอบนี้ยังส่งผ่านระบบไม่ได้ → บันทึกร่างไว้ แล้วกด "เปิดใน Seller Center" ไปทำในร้าน` });
  const units = out.reduce((a, l) => a + (l.found ? l.est_units : 0), 0);
  const sales = Math.round(out.reduce((a, l) => a + (l.found && l.pay_price != null ? l.est_units * l.pay_price : 0), 0));
  const profitKnown = out.filter((l) => l.found && l.est_units > 0).every((l) => l.profit != null);
  const profit = opts.withCost && profitKnown ? Math.round(out.reduce((a, l) => a + (l.found && l.profit != null ? l.est_units * l.profit : 0), 0)) : null;
  return { lines: out, problems: sendProblems(input, now), min_margin_pct: opts.settings.min_margin_pct, with_cost: opts.withCost, estimate: { units, sales, profit, days: Math.round(days * 10) / 10 }, warnings };
}

// ───────── ส่งขึ้นร้าน (Shopee เท่านั้นรอบนี้) ─────────
type Resp = { response?: Record<string, unknown> };
const errText = (e: unknown) => (e instanceof ShopeeApiError ? shopeeErrorText(e) : e instanceof Error ? e.message : String(e));

async function shopeeTok(admin: Admin, brandId: string) {
  const spId = await getPlatformId(admin, "shopee");
  if (!spId) throw new UserError("ยังไม่ได้ตั้งร้าน Shopee ในระบบ");
  const tok = await shopeeTokenOrReason(admin, brandId, spId, null);
  if (!tok.ok) throw new UserError(tok.reason);
  return { accessToken: tok.accessToken, shopId: tok.shopId };
}

async function sendShopeeTarget(admin: Admin, d: PromoDraft, t: DraftTarget, lines: ShopLine[]): Promise<DraftTarget> {
  const tok = await shopeeTok(admin, t.brand_id);
  const mine = lines.filter((l) => l.platform === "shopee" && l.brand_id === t.brand_id && l.found && l.item_id);
  if (d.kind === "discount") {
    const priced = mine.map((l) => ({ l, p: promoPayPrice("discount", l.list_price, d.config) })).filter((x) => x.p != null && x.p > 0 && x.l.list_price != null && x.p < x.l.list_price);
    if (!priced.length) return { ...t, status: "failed", error: "ไม่มีสินค้าที่ขายในร้านนี้ (หรือราคาโปรไม่ต่ำกว่าราคาตั้ง)" };
    const j = await shopeeFetch("/api/v2/discount/add_discount", { ...tok, body: shopeeAddDiscountBody(d.name, d.start_at!, d.end_at!) }) as Resp;
    const discountId = String(j.response?.discount_id ?? "");
    if (!discountId) return { ...t, status: "failed", error: "Shopee ไม่ส่งเลขโปรกลับมา" };
    const itemErrors: string[] = []; let added = 0;
    for (const part of chunk(priced, 50)) {
      try {
        const r = await shopeeFetch("/api/v2/discount/add_discount_item", { ...tok, body: { discount_id: Number(discountId), item_list: shopeeDiscountItemList(part.map(({ l, p }) => ({ item_id: l.item_id!, model_id: l.model_id, promo_price: p!, purchase_limit: d.config.purchase_limit }))) } }) as Resp;
        const errs = (Array.isArray(r.response?.error_list) ? r.response!.error_list : []) as { item_id?: unknown; model_id?: unknown; fail_message?: unknown; fail_error?: unknown }[];
        added += Math.max(0, part.length - errs.length);
        for (const er of errs) { const code = part.find(({ l }) => String(l.item_id) === String(er.item_id) && (!er.model_id || String(l.model_id) === String(er.model_id)))?.l.code ?? String(er.item_id ?? ""); itemErrors.push(`${code}: ${String(er.fail_message ?? er.fail_error ?? "ไม่ผ่าน")}`); }
      } catch (e) { itemErrors.push(errText(e)); }
    }
    if (!added) {
      try { await shopeeFetch("/api/v2/discount/delete_discount", { ...tok, body: { discount_id: Number(discountId) } }); } catch { /* ลบโปรว่างไม่ได้ — ร้านจะไม่มีสินค้าในโปรอยู่ดี */ }
      return { ...t, status: "failed", error: `ใส่สินค้าในโปรไม่ได้เลย — ${itemErrors.slice(0, 3).join(" · ")}`, item_errors: itemErrors.slice(0, 50) };
    }
    return { ...t, status: "sent", promo_id: discountId, error: null, sent_at: new Date().toISOString(), item_errors: itemErrors.slice(0, 50) };
  }
  if (d.kind === "voucher") {
    const itemIds = d.sku_ids.length ? [...new Set(mine.map((l) => l.item_id!))] : [];
    if (d.sku_ids.length && !itemIds.length) return { ...t, status: "failed", error: "สินค้าที่เลือกไม่มีขายในร้านนี้" };
    const j = await shopeeFetch("/api/v2/voucher/add_voucher", { ...tok, body: shopeeAddVoucherBody(d.name, d.start_at!, d.end_at!, d.config, itemIds) }) as Resp;
    const vid = String(j.response?.voucher_id ?? "");
    if (!vid) return { ...t, status: "failed", error: "Shopee ไม่ส่งเลขคูปองกลับมา" };
    return { ...t, status: "sent", promo_id: vid, error: null, sent_at: new Date().toISOString() };
  }
  return t;
}

export type SendOutcome = { draft: PromoDraft; sent: number; failed: number };
export async function sendDraft(admin: Admin, id: string): Promise<SendOutcome> {
  const d = await getDraft(admin, id);
  if (!d || d.deleted_at) throw new UserError("ไม่พบร่างนี้");
  const input: DraftInput = { kind: d.kind, name: d.name, start_at: d.start_at, end_at: d.end_at, config: d.config, sku_ids: d.sku_ids, targets: d.targets };
  const probs = sendProblems(input);
  if (probs.length) throw new UserError(probs.join(" · "));
  const todo = d.targets.filter((t) => t.mode === "api" && (t.status === "pending" || t.status === "failed"));
  if (!todo.length) throw new UserError("ไม่มีร้านที่ต้องส่งผ่านระบบ (ร้านที่เหลือทำใน Seller Center)");
  // ด่านซ้ำฝั่งเซิร์ฟเวอร์: สินค้าที่ขาดทุน/กำไรต่ำกว่าเกณฑ์ ต้องติ๊กรับทราบไว้ในร่างก่อน (กันส่งจากลิ้นชักโดยข้ามขั้นตรวจ)
  const check = await previewDraft(admin, { ...input, targets: todo }, { withCost: true, settings: await loadCreateSettings(admin) });
  const acked = new Set(d.acks ?? []);
  const unacked = check.lines.filter((l) => l.found && needsAck(l.flag) && !acked.has(`${l.sku_id}|${l.platform}|${l.brand_id}`));
  if (unacked.length) throw new UserError(`มีสินค้ากำไรต่ำ/ขาดทุน ${unacked.length} ตัวที่ยังไม่ได้ติ๊กรับทราบ (${unacked.slice(0, 3).map((l) => l.code).join(", ")}${unacked.length > 3 ? "…" : ""}) — กด "แก้ไข" แล้วติ๊กที่ขั้นตรวจ`);
  const lines = await resolveShopLines(admin, d.sku_ids, todo);
  const next: DraftTarget[] = [];
  let sent = 0, failed = 0;
  for (const t of d.targets) {
    if (!todo.includes(t)) { next.push(t); continue; }
    let r: DraftTarget;
    try { r = t.platform === "shopee" ? await sendShopeeTarget(admin, d, t, lines) : { ...t, status: "failed", error: "ร้านนี้ยังส่งผ่านระบบไม่ได้" }; }
    catch (e) { r = { ...t, status: "failed", error: errText(e) }; }
    if (r.status === "sent") sent++; else failed++;
    next.push(r);
  }
  const { data, error } = await admin.from(TABLE).update({ targets: next, status: draftStatusOf(next), updated_at: new Date().toISOString() }).eq("id", id).select(DRAFT_COLS).single();
  if (error) throw new Error(error.message);
  return { draft: rowToDraft(data as Record<string, unknown>), sent, failed };
}

/** ปิดโปรบนร้าน (ข้อ 2): ยังไม่เริ่ม = ลบ · กำลังใช้ = จบทันที */
export async function closeTarget(admin: Admin, id: string, platform: string, brandId: string): Promise<PromoDraft> {
  const d = await getDraft(admin, id);
  if (!d) throw new UserError("ไม่พบร่างนี้");
  const t = d.targets.find((x) => x.platform === platform && x.brand_id === brandId);
  if (!t || t.status !== "sent" || !t.promo_id) throw new UserError("ร้านนี้ยังไม่ได้ส่งโปร หรือปิดไปแล้ว");
  if (platform !== "shopee") throw new UserError("ร้านนี้ปิดผ่านระบบไม่ได้ — ปิดใน Seller Center");
  const act = closeActionOf(d.start_at, d.end_at);
  if (act !== "none") {
    const tok = await shopeeTok(admin, brandId);
    const path = d.kind === "voucher" ? `/api/v2/voucher/${act}_voucher` : `/api/v2/discount/${act}_discount`;
    const body = d.kind === "voucher" ? { voucher_id: Number(t.promo_id) } : { discount_id: Number(t.promo_id) };
    try { await shopeeFetch(path, { ...tok, body }); } catch (e) { throw new UserError(`ปิดโปรไม่สำเร็จ — ${errText(e)}`); }
  }
  const next = d.targets.map((x) => (x === t ? { ...x, status: "closed" as const, closed_at: new Date().toISOString() } : x));
  const { data, error } = await admin.from(TABLE).update({ targets: next, status: draftStatusOf(next), updated_at: new Date().toISOString() }).eq("id", id).select(DRAFT_COLS).single();
  if (error) throw new Error(error.message);
  return rowToDraft(data as Record<string, unknown>);
}

/** แก้วันจบ (ข้อ 2) — ร่าง = แก้ในระบบ · ส่งแล้ว = แก้บน Shopee ด้วย (update_discount / update_voucher) */
export async function changeEnd(admin: Admin, id: string, endIso: string): Promise<{ draft: PromoDraft; before: string | null; errors: string[] }> {
  const d = await getDraft(admin, id);
  if (!d) throw new UserError("ไม่พบร่างนี้");
  const e = Date.parse(endIso), s = Date.parse(d.start_at ?? "");
  if (!Number.isFinite(e)) throw new UserError("วันจบไม่ถูกต้อง");
  if (Number.isFinite(s) && e <= s) throw new UserError("วันจบต้องหลังวันเริ่ม");
  if (e <= Date.now()) throw new UserError("วันจบต้องอยู่ในอนาคต (ถ้าจะจบตอนนี้ กด \"ปิดโปร\")");
  const errors: string[] = [];
  for (const t of d.targets.filter((x) => x.status === "sent" && x.promo_id && x.platform === "shopee")) {
    try {
      const tok = await shopeeTok(admin, t.brand_id);
      const end_time = Math.floor(e / 1000);
      if (d.kind === "voucher") await shopeeFetch("/api/v2/voucher/update_voucher", { ...tok, body: { voucher_id: Number(t.promo_id), end_time } });
      else await shopeeFetch("/api/v2/discount/update_discount", { ...tok, body: { discount_id: Number(t.promo_id), end_time } });
    } catch (er) { errors.push(`${t.brand_name ?? "Shopee"}: ${errText(er)}`); }
  }
  if (errors.length && errors.length === d.targets.filter((x) => x.status === "sent" && x.platform === "shopee").length) throw new UserError(`แก้วันจบบนร้านไม่สำเร็จ — ${errors.join(" · ")}`);
  const { data, error } = await admin.from(TABLE).update({ end_at: new Date(e).toISOString(), updated_at: new Date().toISOString() }).eq("id", id).select(DRAFT_COLS).single();
  if (error) throw new Error(error.message);
  return { draft: rowToDraft(data as Record<string, unknown>), before: d.end_at, errors };
}

/** ตรวจสิทธิ์ก่อนส่งครั้งแรก (ข้อ 1) — เรียก "ปิดโปร" เลขที่ไม่มีจริง ไม่เปลี่ยนอะไรในร้าน */
export async function probeShop(admin: Admin, platform: string, brandId: string): Promise<{ discount: ProbeVerdict; voucher: ProbeVerdict }> {
  if (!(CREATE_PLATFORMS_LIVE as string[]).includes(platform) || platform !== "shopee") {
    const v = { ok: null, text: "ร้านนี้รอบนี้ยังไม่ส่งผ่านระบบ (ทำใน Seller Center)" };
    return { discount: v, voucher: v };
  }
  let tok: { accessToken: string; shopId: string };
  try { tok = await shopeeTok(admin, brandId); } catch (e) { const v = { ok: null, text: errText(e) }; return { discount: v, voucher: v }; }
  const one = async (path: string, body: Record<string, unknown>): Promise<ProbeVerdict> => {
    try { await shopeeFetch(path, { ...tok, body }); return probeVerdict(null, null); }
    catch (e) { const er = e as ShopeeApiError; return probeVerdict(er.code ?? null, er.message ?? null); }
  };
  const [discount, voucher] = await Promise.all([
    one("/api/v2/discount/end_discount", { discount_id: 1 }),
    one("/api/v2/voucher/end_voucher", { voucher_id: 1 }),
  ]);
  return { discount, voucher };
}
