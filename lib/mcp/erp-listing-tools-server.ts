/**
 * 🛒 ลงสินค้าบนร้านผ่าน Claude (เจ้าของเลือก 2026-12-03 แบบ B1 + ข้อ 1-10)
 *   listing_status  = "TTM004 ลงร้านไหนแล้ว ขาดอะไร" (อ่านอย่างเดียว · ตัวตรวจกลาง lib/platform-create-readiness-server)
 *   prepare_listing = เตรียมร่างลงร้าน (ตัวเดียวกับปุ่ม "เตรียมลงสินค้า" — app/api/product-platforms/prepare/run) + Claude เขียนชื่อ/รายละเอียดเฉพาะร้านลงร่าง
 *                     + กฎราคา "บวก 10%" · ทีละ ≤ 50 ตัว · ไม่ส่งอะไรขึ้นร้าน · ย้อนได้ (ร่างกลับเป็นแบบเดิม)
 *   publish_listing = ส่งขึ้นร้านด้วยตัวส่งเดิมของแต่ละร้าน (app/api/<ร้าน>/create-product/run) — ไม่มีตัวส่งตัวที่ 2
 *                     บันทึกร่างก่อนเสมอ แล้วโชว์ "การ์ดร่าง" ให้ดู · ปิดขาย = confirm · เปิดขาย = พิมพ์/พูด "ยืนยันเปิดขาย" + ร่างต้องพร้อม 100%
 *                     เปิดขายทีละ ≤ 10 ตัว · Shopee ปิด/เปิดขาย (สต๊อก 0) · LINE ปิด/เปิดขาย · TikTok = ฉบับร่างในหลังร้านเท่านั้น · Lazada ทีละ 1 ตัว (เปิดแล้ว 2026-12-03 · LAZADA_CREATE_LIVE)
 *   ย้อน (undo_last): ร่าง = คืนค่าเดิม/ลบร่างที่เพิ่งสร้าง · ส่งขึ้นร้านแล้ว ภายใน 1 ชม. = สั่ง "ปิดขาย" (ไม่ลบ) · ร่าง TikTok = ลบ (ถังขยะ · กู้ได้ · สิทธิ์ลบร้าน)
 * สิทธิ์: ดู products.platforms.view · ร่าง products.platforms.edit · ส่งขึ้นร้าน products.platforms.publish + การเชื่อมต่อแบบบันทึกตรง
 * คู่มือ docs/ai-connect.md (รอบ 11)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { looksSpoken, spokenToCode } from "@/lib/voice-code";
import { checkCreateReadiness } from "@/lib/platform-create-readiness-server";
import { creatorOf, type CreateRunResult } from "@/lib/platform-create-registry";
import { normalizePriceRule, platformPrice, sellableVariants, type PriceRule } from "@/lib/platform-listing-builder";
import { loadListingContexts } from "@/lib/product-listing-context";
import { loadPlatformByCode, type PlatformRow } from "@/app/api/product-platforms/shared";
import { prepareListings } from "@/app/api/product-platforms/prepare/run";
import { runShopeeCreate } from "@/app/api/shopee/create-product/run";
import { runTiktokCreate } from "@/app/api/tiktok-shop/create-product/run";
import { runLineCreate } from "@/app/api/line-shopping/create-product/run";
import { runLazadaCreate } from "@/app/api/lazada/create-product/run";
import { loadLazadaCreate } from "@/app/api/lazada/create-product/load";
import { lazDeactivateProduct } from "@/lib/lazada";
import { lazDeactivateXml } from "@/lib/lazada-listing-edit";
import { loadShopeeListingLive } from "@/app/api/shopee/shared";
import { shopeeErrorText, shopeeUnlistItems } from "@/lib/shopee";
import { shopeeUnlistErrors } from "@/lib/shopee-listing-edit";
import { isShopeeBrandInvalid } from "@/lib/shopee-create-plan";
import { isLazadaBrandRejected } from "@/lib/lazada-create-plan";
import { REMOVE_PERMISSION } from "@/lib/platform-listing-remove";
import { runListingRemove } from "@/lib/platform-listing-remove-server";
import { updateListedTool } from "@/lib/mcp/erp-listing-update-server";
import { lineSetDisplay } from "@/lib/line-shopping";
import { lineApiKey } from "@/lib/line-shopping-server";
import { loadOpenStockPlan } from "@/lib/listing-open-stock-server";
import { OPEN_STOCK_ADJUST_HREF, openStockSummary, type OpenStockPlan } from "@/lib/listing-open-stock";
import { erpListingUrl, listingLinks } from "@/lib/platform-links";
import { loadTiktokCreate } from "@/app/api/tiktok-shop/create-product/load";
import { ttsSetProductsActive } from "@/lib/tiktok-shop";
import { tiktokDisplayErrors } from "@/lib/tiktok-listing-edit";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const link = (p: string) => `${appBaseUrl()}${p}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** คำยืนยันเปิดขาย (ต้องพิมพ์/พูดคำนี้ — "ได้/ใช่" เฉย ๆ ไม่พอ) */
export const OPEN_SALE_PHRASES = ["ยืนยันเปิดขาย", "confirm open sale"];
export const LISTING_LIMITS = { prepare: 50, publish: 10, budgetMs: 45_000, undoPublishMs: 3600_000 } as const;
const SHOP_ALIASES: Record<string, string> = {
  shopee: "shopee", ช้อปปี้: "shopee", ช็อปปี้: "shopee", tiktok: "tiktok", ติ๊กต็อก: "tiktok", "tiktok shop": "tiktok",
  lazada: "lazada", ลาซาด้า: "lazada", line: "line_shopping", line_shopping: "line_shopping", ไลน์: "line_shopping", "line shopping": "line_shopping",
};
export function shopCode(raw: unknown): string | null {
  const k = str(raw, 40).toLowerCase();
  return SHOP_ALIASES[k] ?? (Object.values(SHOP_ALIASES).includes(k) ? k : null);
}
export const isOpenSalePhrase = (v: unknown) => OPEN_SALE_PHRASES.includes(str(v, 40).toLowerCase().replace(/\s+/g, " "));

/* ─────────── รายการเครื่องมือ ─────────── */
export const LISTING_TOOLS = [
  {
    name: "listing_status",
    title: "Which shops is this product on / what's missing to list it",
    description: "For one product: per shop (Shopee, TikTok, LINE, Lazada) — already on the shop (id), draft prepared or not, ready to list or the exact missing items (same checker as the ERP listing wizard), plus erp_link. Read-only.",
    inputSchema: { type: "object", properties: { product: { type: "string", description: "Parent SKU code (spoken ok) or child SKU" }, shops: { type: "array", items: { type: "string" } } }, required: ["product"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "prepare_listing",
    title: "Prepare listing drafts for shops (nothing is sent to the shop)",
    description: "Create/refresh the ERP listing draft of products for shops — the same as the ERP 'เตรียมลงสินค้า' button. products = codes (≤50), or brand + only_not_listed=true for 'every IG product not yet on Shopee'. price_pct = +% on the ERP price (e.g. 10). texts = shop-specific title/description YOU wrote (Shopee: searchable title ≤120 chars; TikTok: short) — show them to the user first. Call WITHOUT confirm first (preview: per product ready/missing, price change), then confirm=true after a yes. Never touches the shop. undo_last restores the previous drafts.",
    inputSchema: {
      type: "object",
      properties: {
        shops: { type: "array", items: { type: "string" }, description: "shopee / tiktok / line / lazada" },
        products: { type: "array", items: { type: "string" } },
        brand: { type: "string" }, only_not_listed: { type: "boolean" },
        price_pct: { type: "number", description: "Raise price by this % (rounded up). 0/absent = ERP price" },
        overwrite: { type: "boolean", description: "Replace existing draft fields with ERP values (default: only fill empty ones)" },
        texts: { type: "array", items: { type: "object", properties: { product: { type: "string" }, shop: { type: "string" }, title: { type: "string" }, description: { type: "string" } }, required: ["shop"], additionalProperties: false } },
        confirm: { type: "boolean" },
      },
      required: ["shops"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "publish_listing",
    title: "Send products to a shop (after showing the draft)",
    description: "Send products (≤10) to one shop with the ERP's own creator. Step 1 — call WITHOUT confirm: it saves the draft first and returns a draft card per product (title, images, category, options + price, stock, how it will be sent, missing items, erp_link). SHOW THE CARD to the user. Step 2 — display='hide' (on the shop but closed) needs confirm=true after a yes; display='onsale' (customers can buy) needs confirm_phrase='ยืนยันเปิดขาย' typed/spoken by the user (a plain 'ok/ใช่' is NOT enough) and every product 100% ready. STOCK: display='onsale' puts the ERP available stock on the shop for every option (online warehouse − waiting to ship − the shop's buffer; same number as the ERP stock page) — options at 0 go up as sold out; a product with no stock at all (or, on TikTok, any option at 0) can't open — the card says so with add_stock_link (the user adds stock in the ERP, then call again or send it as display='hide'). Never invent stock. display='hide' = no stock sent (Shopee 0 · LINE as set in LINE · TikTok draft 1). LINE: hide/onsale. TikTok: display='hide' = draft in Seller Center; display='onsale' = live listing (TikTok reviews it; stock 'erp' by default, or one number for every option). Lazada: one product per call; display='hide' (on the shop but closed) or 'onsale'; the first real Lazada listing is not tested yet — prefer display='hide' and check it in Seller Center. Only users with publish permission. undo_last within 1 hour closes the sale (does not delete); a TikTok Seller Center draft is deleted instead (kept in the ERP shop trash, TikTok can recover it; admin only).",
    inputSchema: {
      type: "object",
      properties: {
        shop: { type: "string" }, products: { type: "array", items: { type: "string" } },
        display: { type: "string", enum: ["hide", "onsale"] },
        stock: { type: ["number", "string"], description: "On sale only: 'erp' (default) = the ERP available stock per option, every shop · TikTok only: a number = the same stock for every option (each ≥ 1)" },
        confirm: { type: "boolean" }, confirm_phrase: { type: "string" },
      },
      required: ["shop", "products"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
  {
    name: "update_listed_product",
    title: "Update a product that is already on a shop",
    description: "For a product ALREADY on LINE / Shopee / TikTok: compare the live shop with the ERP (same checker as the ERP shop drawer) and send the ERP values to the shop — title, description, images, desc_images, price (LINE/Shopee). shop = one shop or leave out = every shop it is on; parts = limit to some of those. Step 1 — call WITHOUT confirm: per shop, what differs (on shop now → ERP value) and whether it can be undone; SHOW it. Step 2 — confirm=true after a clear yes. To change the title/description for ONE shop only, first edit_listing_draft (title/description) then call this. After save_product_text/save_product_fields changes a name or description of a listed product, OFFER this. Stock is never touched. Lazada / option names / attributes = ERP shop drawer. undo_last within 1 hour sends the old title/description/price back (photos only on LINE).",
    inputSchema: {
      type: "object",
      properties: {
        product: { type: "string" }, shop: { type: "string" },
        parts: { type: "array", items: { type: "string", enum: ["title", "description", "images", "desc_images", "price"] } },
        confirm: { type: "boolean" },
      },
      required: ["product"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
] as const;
export type ListingToolName = (typeof LISTING_TOOLS)[number]["name"];
export const isListingTool = (v: string): v is ListingToolName => LISTING_TOOLS.some((t) => t.name === v);

export async function runListingTool(ctx: AiConnectCtx, name: ListingToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.view")) return err("This account has no permission to view shop listings (products.platforms.view).");
  if (name === "listing_status") return statusTool(ctx, args);
  if (name === "prepare_listing") return prepareTool(ctx, args);
  if (name === "update_listed_product") return updateListedTool(ctx, args, { shopCode, findProduct: (raw) => findProduct(ctx, str(raw, 80)) });
  return publishTool(ctx, args);
}

/* ─────────── หาสินค้า ─────────── */
type P = { id: string; code: string; name: string; brand_id: string | null };
async function findProduct(ctx: AiConnectCtx, raw: string): Promise<P | null> {
  const q = str(raw, 80);
  if (!q) return null;
  const code = UUID.test(q) ? q : ((looksSpoken(q) ? spokenToCode(q) : null) ?? q);
  const sel = "id, code, name_th, brand_id";
  const { data } = UUID.test(code)
    ? await ctx.admin.from("parent_skus_v2").select(sel).eq("id", code).limit(1)
    : await ctx.admin.from("parent_skus_v2").select(sel).ilike("code", code.replace(/[%_]/g, "")).not("is_active", "is", false).limit(1);
  let row = ((data ?? []) as { id: string; code: string; name_th: string | null; brand_id: string | null }[])[0];
  if (!row) {
    const kid = (await searchParentSkus(ctx.admin, code, 3)).find((h) => (h.matched_sku ?? "").toLowerCase() === code.toLowerCase());
    if (kid) { const { data: d2 } = await ctx.admin.from("parent_skus_v2").select(sel).eq("id", kid.id).limit(1); row = ((d2 ?? []) as typeof row[])[0]; }
  }
  return row ? { id: row.id, code: row.code, name: row.name_th ?? row.code, brand_id: row.brand_id } : null;
}
async function findProducts(ctx: AiConnectCtx, list: unknown, max: number): Promise<{ found: P[]; missing: string[] }> {
  const raws = [...new Set((Array.isArray(list) ? list : []).map((x) => str(x, 80)).filter(Boolean))].slice(0, max);
  const found: P[] = []; const missing: string[] = [];
  for (const r of raws) { const p = await findProduct(ctx, r); if (p) { if (!found.some((x) => x.id === p.id)) found.push(p); } else missing.push(r); }
  return { found, missing };
}
/** สินค้าของแบรนด์ที่ยังไม่อยู่บนร้านนี้ (ยังไม่มีรหัสบนร้านในร่าง และยังไม่จับคู่กับรายการบนร้าน) */
async function notListedOfBrand(ctx: AiConnectCtx, brandQ: string, platformId: string, max: number): Promise<{ brand: string | null; list: P[]; total: number }> {
  const q = brandQ.toLowerCase();
  const { data: b } = await ctx.admin.from("brands").select("id, name, slug").ilike("name", `%${brandQ.replace(/[%_,()]/g, "")}%`).not("is_active", "is", false).limit(10);
  const brands = (b ?? []) as { id: string; name: string; slug: string | null }[];
  // ตรงชื่อ → ขึ้นต้นด้วยคำนี้ ("IG" = IG International ไม่ใช่ Findig) → เหลือตัวเดียว
  const starts = brands.filter((x) => x.name.toLowerCase().startsWith(`${q} `) || x.name.toLowerCase() === q || (x.slug ?? "").startsWith(`${q}-`));
  const brand = brands.find((x) => x.name.toLowerCase() === q) ?? (starts.length === 1 ? starts[0] : null) ?? (brands.length === 1 ? brands[0] : null);
  if (!brand) return { brand: null, list: [], total: 0 };
  const { data: ps } = await ctx.admin.from("parent_skus_v2").select("id, code, name_th, brand_id").eq("brand_id", brand.id).not("is_active", "is", false).order("code").limit(2000);
  const all = (ps ?? []) as { id: string; code: string; name_th: string | null; brand_id: string | null }[];
  const ids = all.map((p) => p.id);
  const listed = new Set<string>();
  for (let i = 0; i < ids.length; i += 300) {
    const part = ids.slice(i, i + 300);
    const [{ data: d }, { data: c }] = await Promise.all([
      ctx.admin.from("platform_listing_drafts").select("parent_sku_id").eq("platform_id", platformId).in("parent_sku_id", part).not("platform_product_id", "is", null),
      ctx.admin.from("platform_catalog_listings").select("matched_parent_sku_id").eq("platform_id", platformId).in("matched_parent_sku_id", part),
    ]);
    for (const r of (d ?? []) as { parent_sku_id: string }[]) listed.add(r.parent_sku_id);
    for (const r of (c ?? []) as { matched_parent_sku_id: string }[]) listed.add(r.matched_parent_sku_id);
  }
  const rest = all.filter((p) => !listed.has(p.id));
  return { brand: brand.name, total: rest.length, list: rest.slice(0, max).map((p) => ({ id: p.id, code: p.code, name: p.name_th ?? p.code, brand_id: p.brand_id })) };
}

/** ป้าย "แบรนด์เปลี่ยน" ของร่าง (jsonb brand_changed) → ข้อความเตือนสั้น · ไม่มีป้าย = undefined */
function brandChangedText(v: unknown): string | undefined {
  if (!v || typeof v !== "object") return undefined;
  const b = v as { from?: string | null; to?: string | null };
  return `แบรนด์เปลี่ยน ${b.from ?? "?"} → ${b.to ?? "ไม่มีแบรนด์"} หลังทำร่าง — ตรวจร่างร้านนี้ก่อนส่ง`;
}

/* ─────────── listing_status ─────────── */
async function statusTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  const p = await findProduct(ctx, str(args.product, 80));
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const asked = (Array.isArray(args.shops) ? args.shops : []).map(shopCode).filter((x): x is string => !!x);
  const [checks, { data: drafts }] = await Promise.all([
    checkCreateReadiness(ctx.admin, p.id, asked, ctx.user.id),
    ctx.admin.from("platform_listing_drafts").select("platform_id, updated_at, platform_product_id, brand_changed, erp_platforms!inner(code)").eq("parent_sku_id", p.id),
  ]);
  type BrandFlag = { from?: string | null; to?: string | null; at?: string } | null;
  const draftBy = new Map(((drafts ?? []) as unknown as { erp_platforms: { code: string }; updated_at: string; platform_product_id: string | null; brand_changed: BrandFlag }[]).map((d) => [d.erp_platforms.code, d]));
  const shops = checks.map((c) => {
    const cr = creatorOf(c.code);
    const d = draftBy.get(c.code);
    const state = c.on_shop ? "on_shop" : c.error ? "check_failed" : c.missing.length ? "missing" : "ready";
    return {
      shop: cr?.label ?? c.code, code: c.code, state, on_shop_id: c.on_shop ?? undefined,
      draft: d ? `prepared ${d.updated_at.slice(0, 10)}` : "no draft yet",
      missing: c.missing.length ? c.missing : undefined, check_error: c.error ?? undefined,
      can_send: cr?.live ? (cr.mode === "draft" ? "draft in Seller Center only" : "hide or onsale") : "not open yet",
      // แบรนด์สินค้าเปลี่ยนหลังทำร่าง/ลงร้าน (DB trigger parent_brand_changed) — ต้องให้คนตรวจก่อนส่ง · ระบบไม่ส่งเอง
      brand_changed: d?.brand_changed ? { from: d.brand_changed.from ?? null, to: d.brand_changed.to ?? null, at: d.brand_changed.at?.slice(0, 10), note: "Brand changed after this draft was made — tell the user to check this shop's draft (shop account follows the brand) before sending. Clear it in the ERP Platforms tab (รับทราบ)." } : undefined,
    };
  });
  const sayTh = shops.map((s) => `${s.shop} ${s.state === "on_shop" ? "ลงแล้ว" : s.state === "ready" ? "พร้อมลง" : s.state === "missing" ? `ขาด ${s.missing?.length} ข้อ` : "ตรวจไม่สำเร็จ"}`).join(" · ");
  return json({ say: T(ctx, `${p.code}: ${sayTh}`, `${p.code}: ${shops.map((s) => `${s.shop} ${s.state}`).join(" · ")}`), product: p.code, name: p.name, shops, erp_link: link(`/master/parent-skus?open=${p.id}`) });
}

/* ─────────── prepare_listing ─────────── */
type DraftSnap = { parent_sku_id: string; before: Record<string, unknown> | null };
const SNAP_COLS = "parent_sku_id, title, description, category_path, image_keys, status, extra, validation, platform_product_id";
async function snapshotDrafts(ctx: AiConnectCtx, platformId: string, ids: string[]): Promise<DraftSnap[]> {
  const { data } = await ctx.admin.from("platform_listing_drafts").select(SNAP_COLS).eq("platform_id", platformId).in("parent_sku_id", ids);
  const by = new Map(((data ?? []) as Record<string, unknown>[]).map((r) => [String(r.parent_sku_id), r]));
  return ids.map((id) => ({ parent_sku_id: id, before: by.get(id) ?? null }));
}

async function resolveShops(raw: unknown): Promise<{ codes: string[]; bad: string[] }> {
  const list = (Array.isArray(raw) ? raw : [raw]).map((x) => str(x, 40)).filter(Boolean);
  const codes: string[] = []; const bad: string[] = [];
  for (const r of list) { const c = shopCode(r); if (c && creatorOf(c)) { if (!codes.includes(c)) codes.push(c); } else bad.push(r); }
  return { codes, bad };
}

async function prepareTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.edit")) return err("This account has no permission to prepare listings (products.platforms.edit).");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const { codes, bad } = await resolveShops(args.shops);
  if (!codes.length) return err(`Unknown shop${bad.length ? `: ${bad.join(", ")}` : ""}. Use shopee / tiktok / line / lazada.`);
  const rule: PriceRule = normalizePriceRule(Number(args.price_pct) > 0 ? { mode: "pct", pct: Number(args.price_pct) } : null);
  const overwrite = args.overwrite === true;
  const platforms = (await Promise.all(codes.map((c) => loadPlatformByCode(ctx.admin, c)))).filter((x): x is PlatformRow => !!x);

  // สินค้า: ระบุรหัส หรือ แบรนด์ + ยังไม่ลง (ต่อร้านแรก)
  let products: P[] = []; let notFound: string[] = []; let brandNote: string | undefined;
  if (Array.isArray(args.products) && args.products.length) ({ found: products, missing: notFound } = await findProducts(ctx, args.products, LISTING_LIMITS.prepare));
  else if (str(args.brand, 80) && platforms[0]) {
    const r = await notListedOfBrand(ctx, str(args.brand, 80), platforms[0].id, LISTING_LIMITS.prepare);
    if (!r.brand) return err(`Brand "${str(args.brand, 80)}" not found (or matches several).`);
    products = r.list;
    brandNote = r.total > r.list.length ? `${r.brand}: ${r.total} products not on ${platforms[0].name_th} — doing the first ${r.list.length}; call again for more.` : `${r.brand}: ${r.total} products not on ${platforms[0].name_th}.`;
  } else return err("Give products (codes) or brand + only_not_listed=true.");
  if (!products.length) return json({ say: T(ctx, "ไม่มีสินค้าที่ต้องเตรียมครับ", "Nothing to prepare."), not_found: notFound.length ? notFound : undefined, note: brandNote });

  // ข้อความเฉพาะร้านที่ Claude เขียน
  type Txt = { pid: string; code: string; title: string | null; description: string | null };
  const texts: Txt[] = [];
  for (const t of (Array.isArray(args.texts) ? args.texts : []) as Record<string, unknown>[]) {
    const c = shopCode(t.shop); if (!c) continue;
    const pr = str(t.product, 80) ? products.find((p) => p.code.toLowerCase() === str(t.product, 80).toLowerCase()) ?? null : products.length === 1 ? products[0] : null;
    if (!pr) continue;   // ไม่รู้ว่าเป็นของสินค้าไหน = ไม่ใส่ (ห้ามทับทุกตัว)
    texts.push({ pid: pr.id, code: c, title: str(t.title, 255) || null, description: typeof t.description === "string" ? t.description.trim().slice(0, 5000) || null : null });
  }

  const ids = products.map((p) => p.id);
  if (args.confirm !== true) {
    // พรีวิว: ราคา + ร่างที่มีอยู่ + ข้อความที่จะใส่ (ยังไม่บันทึก)
    const rows = await Promise.all(platforms.map(async (pf) => {
      const ctxs = await loadListingContexts(ctx.admin, ids, pf.id);
      return ctxs.map((it) => {
        const vs = sellableVariants(it.variants);
        const base = vs.map((v) => ((v.sale_price ?? 0) > 0 ? Number(v.sale_price) : Number(v.fake_price ?? 0))).filter((n) => n > 0);
        const lo = base.length ? Math.min(...base) : null;
        const tx = texts.find((t) => t.code === pf.code && t.pid === it.parent.id);
        return {
          shop: pf.name_th, product: String(it.parent.code ?? ""), draft: it.draft ? (it.draft.platform_product_id ? "already on shop — skipped" : "update existing draft") : "new draft",
          options: vs.length, price: lo != null ? (rule.mode === "pct" ? `${lo} (+${rule.pct}% not applied when sending yet — shop gets ${lo})` : `${lo}`) : "no price",
          title: tx?.title ?? undefined, description: tx?.description ? `${tx.description.slice(0, 120)}…` : undefined,
        };
      });
    }));
    return json({
      say: T(ctx, `จะเตรียมร่าง ${products.length} สินค้า × ${platforms.length} ร้าน${rule.mode === "pct" ? ` ราคา +${rule.pct}%` : ""} (ยังไม่ส่งขึ้นร้าน) ยืนยันไหมครับ`, `I'll prepare drafts for ${products.length} product(s) × ${platforms.length} shop(s)${rule.mode === "pct" ? ` at +${rule.pct}%` : ""} — nothing goes to the shop. OK?`),
      preview: rows.flat(), not_found: notFound.length ? notFound : undefined, note: brandNote, next: "Call again with confirm=true after a yes.",
    });
  }

  const user = { id: ctx.user.id, email: ctx.user.name };
  const out: Record<string, unknown>[] = [];
  const snaps: { platform_id: string; code: string; rows: DraftSnap[] }[] = [];
  for (const pf of platforms) {
    const before = await snapshotDrafts(ctx, pf.id, ids);
    const r = await prepareListings(ctx.admin, { platform: pf, ids, rule, overwrite, user });
    // ข้อความเฉพาะร้านจาก Claude → ทับชื่อ/รายละเอียดในร่าง (เฉพาะสินค้าที่ยังไม่อยู่บนร้าน)
    for (const t of texts.filter((x) => x.code === pf.code)) {
      const patch: Record<string, unknown> = {};
      if (t.title) patch.title = t.title;
      if (t.description) patch.description = t.description;
      if (Object.keys(patch).length) await ctx.admin.from("platform_listing_drafts").update({ ...patch, updated_by: ctx.user.id, updated_at: new Date().toISOString() })
        .eq("platform_id", pf.id).eq("parent_sku_id", t.pid).is("platform_product_id", null);
    }
    snaps.push({ platform_id: pf.id, code: pf.code, rows: before.filter((b) => r.results.some((x) => x.parent_sku_id === b.parent_sku_id && (x.result === "created" || x.result === "updated"))) });
    // พร้อม/ขาด = ตัวตรวจเดียวกับตอนส่งจริง (listing_status / publish_listing) — ตัวสร้างร่างตรวจแค่ข้อมูลพื้นฐาน ไม่รู้ช่องบังคับของหมวด (PK40 2026-12-07: เตรียมร่างบอก "พร้อม" แต่ตัวตรวจบอกขาด Material)
    //   ตรวจเต็มได้ ≤ 10 สินค้าต่อร้านต่อครั้ง (ตัวตรวจถามร้านสด) · เกินนั้น = ผลตรวจพื้นฐาน + บอกให้ใช้ listing_status
    const full = new Map<string, { ready: boolean; missing: string[] }>();
    for (const x of r.results.filter((y) => y.result === "created" || y.result === "updated").slice(0, 10)) {
      const [rd] = await checkCreateReadiness(ctx.admin, x.parent_sku_id, [pf.code], ctx.user.id).catch(() => [null]);
      if (rd && !rd.error) full.set(x.parent_sku_id, { ready: !rd.on_shop && rd.missing.length === 0, missing: rd.missing });
    }
    out.push({ shop: pf.name_th, summary: r.summary, items: r.results.map((x) => {
      const f = full.get(x.parent_sku_id);
      return f
        ? { product: x.code, result: x.result, ready: f.ready, missing: f.missing.length ? f.missing : undefined }
        : { product: x.code, result: x.result, ready: x.ready, missing: x.blockers.length ? x.blockers : undefined, check: "basic only — listing_status gives the full shop check" };
    }) });
  }
  await writeAudit(ctx.admin, {
    action: "ai_connect.listing_prepare", entityType: "platform_listing_draft", entityId: ids[0] ?? null, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { shops: codes, products: products.map((p) => p.code), price_rule: rule, overwrite, texts: texts.length, snaps, via: viaLabel(ctx.token.client), changes: { drafts: { old: null, new: `${products.length}×${codes.length}` } } },
  });
  await notify(ctx, "ai_listing.prepared", products, codes);
  return json({
    say: T(ctx, `เตรียมร่างให้แล้วครับ ${products.length} สินค้า · ยังไม่ส่งขึ้นร้าน`, `Drafts prepared for ${products.length} product(s) — not sent to any shop.`),
    result: "prepared", shops: out, note: brandNote, erp_link: link("/master/platform-listing"),
    next: "Offer publish_listing (shows the draft card first) or fixing missing items. undo_last restores the previous drafts.",
  });
}

/** กระดิ่งถึงคนดูแลร้าน (กฎ ai_listing.* · migration 202612031900) */
async function notify(ctx: AiConnectCtx, event: string, products: P[], codes: string[], extra: Record<string, string> = {}) {
  try {
    await ctx.admin.rpc("erp_notify_for_event", {
      p_event_type: event, p_entity_type: "parent_skus_v2", p_entity_id: products[0]?.id ?? null, p_actor_id: ctx.user.id,
      p_ctx: { label: products.slice(0, 5).map((p) => p.code).join(", ") + (products.length > 5 ? ` +${products.length - 5}` : ""), actor: ctx.user.name, via: viaLabel(ctx.token.client), shops: codes.map((c) => creatorOf(c)?.label ?? c).join(", "), count: String(products.length), ...extra },
    });
  } catch { /* best-effort */ }
}

/* ─────────── publish_listing ─────────── */
type Card = {
  product: string; name: string; title: string | null; images: number; category: string | null;
  options: { code: string; label: string; price: number | null }[]; stock: string; send_as: string;
  ready: boolean; missing?: string[]; on_shop?: string; check_error?: string; erp_link: string;
  stock_by_option?: Record<string, number>; add_stock_link?: string;
  /** แบรนด์สินค้าเปลี่ยนหลังทำร่าง (DB trigger parent_brand_changed) — เตือนให้ตรวจก่อนส่ง */
  brand_changed?: string;
  /** ตั้ง +X% ไว้แต่ตัวส่งยังไม่ใช้ — บอกตามจริง */
  price_note?: string;
};
/** สต๊อกตอนลงแบบปิดขาย/ร่าง (เปิดขาย = ยอดพร้อมขายจากสต๊อกรวม ต่อตัวเลือก — lib/listing-open-stock) */
const STOCK_NOTE: Record<string, string> = { shopee: "0 (ปิดขาย · เปิดขาย = ยอดจากสต๊อกรวม)", tiktok: "1 ในร่าง (TikTok บังคับ) — แก้ก่อนเผยแพร่", line_shopping: "ตามที่ตั้งใน LINE (ปิดขาย · เปิดขาย = ยอดจากสต๊อกรวม)", lazada: "0 (ปิดขาย · เปิดขาย = ยอดจากสต๊อกรวม)" };
const ONSALE_STOCK_NOTE = "ยอดพร้อมขายจากสต๊อกรวม (คลังออนไลน์ − รอส่ง − ยอดกันไว้ของร้าน) · ตัวที่ยอด 0 ขึ้นหมด";

async function publishTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.publish")) return err("Only users allowed to publish to shops (products.platforms.publish) can send products. Offer prepare_listing instead — a reviewer sends it in the ERP.");
  if (ctx.mode !== "direct") return err("This connection can't send to shops (save mode is not direct). Offer prepare_listing instead.");
  const code = shopCode(args.shop);
  const cr = code ? creatorOf(code) : null;
  if (!code || !cr) return err("Unknown shop. Use shopee / tiktok / line / lazada.");
  if (!cr.live) return err(`${cr.label}: ${cr.notLiveReason ?? "sending is not open yet"} — prepare_listing still works.`);
  const pf = await loadPlatformByCode(ctx.admin, code);
  if (!pf) return err(`${cr.label} is switched off in the ERP.`);
  const wantOnSale = args.display === "onsale";
  // TikTok ขายจริง (สเปก C1): ต้องมีสต๊อกจริงต่อตัวเลือก (stock = ตัวเลข หรือ "erp" = สต๊อกในระบบ) · ไม่ใส่ = ร่างในหลังร้านเหมือนเดิม
  const ttLive = code === "tiktok" && wantOnSale;
  // Lazada: ฝากรูปนาน (หลายสิบรูป) → ส่งทีละ 1 ตัวต่อครั้ง (เวลาของประตูจำกัด 60 วิ)
  const { found, missing: notFound } = await findProducts(ctx, args.products, code === "lazada" ? 1 : LISTING_LIMITS.publish);
  if (!found.length) return err(`Products not found: ${notFound.join(", ")}`);

  // 1) บันทึกร่างก่อนเสมอ (ยังไม่มีร่าง = เตรียมให้ · มีแล้ว = ไม่แตะ) → คนเปิดดู/แก้ใน ERP ได้ระหว่างรอคำยืนยัน
  const ids = found.map((p) => p.id);
  const { data: have } = await ctx.admin.from("platform_listing_drafts").select("parent_sku_id").eq("platform_id", pf.id).in("parent_sku_id", ids);
  const haveSet = new Set(((have ?? []) as { parent_sku_id: string }[]).map((r) => r.parent_sku_id));
  const fresh = ids.filter((id) => !haveSet.has(id));
  if (fresh.length) await prepareListings(ctx.admin, { platform: pf, ids: fresh, rule: normalizePriceRule(null), overwrite: false, user: { id: ctx.user.id, email: ctx.user.name } });

  // 2) การ์ดร่าง (ตัวตรวจ + ตัวประกอบข้อมูลเดียวกับตัวช่วยลงสินค้า)
  const ctxs = await loadListingContexts(ctx.admin, ids, pf.id);
  const ctxBy = new Map(ctxs.map((c) => [String(c.parent.id), c]));
  const cards: Card[] = [];
  for (const p of found) {
    const [rd] = await checkCreateReadiness(ctx.admin, p.id, [code], ctx.user.id);
    const it = ctxBy.get(p.id);
    const rule = normalizePriceRule((it?.draft?.extra as Record<string, unknown> | null)?.price_rule ?? null);
    const opts = sellableVariants(it?.variants ?? []).map((v) => {
      const base = (v.sale_price ?? 0) > 0 ? Number(v.sale_price) : Number(v.fake_price ?? 0);
      // ⚠️ ตัวส่งของร้านยังไม่ใช้กติกา "+X%" (รอเจ้าของเลือก 2026-12-16) → การ์ดโชว์ราคาที่ส่งจริง = ราคา ERP
      return { code: v.code, label: v.option_value ?? v.color ?? v.name, price: base > 0 ? base : null };
    });
    const ruleNote = rule.mode === "pct" && opts.some((o) => o.price != null && platformPrice(o.price, rule) !== o.price)
      ? T(ctx, `ราคา +${rule.pct}% ที่ตั้งไว้ในร่างยังไม่ถูกใช้ตอนส่ง — ร้านจะได้ราคา ERP ตามที่แสดง`, `The +${rule.pct}% price rule in the draft is not applied when sending yet — the shop gets the ERP price shown`)
      : undefined;
    cards.push({
      product: p.code, name: p.name, title: rd?.title ?? null, images: rd?.images ?? 0, category: rd?.category ?? null, options: opts, price_note: ruleNote,
      stock: STOCK_NOTE[code] ?? "—", send_as: ttLive ? "ขายจริง (TikTok ตรวจก่อนขึ้นหน้าร้าน)" : cr.mode === "draft" ? "ฉบับร่างในหลังร้าน (ยังไม่ขาย)" : wantOnSale ? "เปิดขายทันที" : "ปิดขาย (ยังไม่มีลูกค้าเห็น)",
      ready: !!rd && !rd.on_shop && !rd.error && rd.missing.length === 0,
      missing: rd?.missing.length ? rd.missing : undefined, on_shop: rd?.on_shop ?? undefined, check_error: rd?.error ?? undefined,
      erp_link: link(`/master/parent-skus?open=${p.id}`),
      brand_changed: brandChangedText(it?.draft?.brand_changed),
    });
  }
  // เปิดขาย (ข้อ 6): สต๊อก = ยอดพร้อมขายจากสต๊อกรวมต่อตัวเลือก ทุกร้าน (ตัวเดียวกับปุ่มในเว็บ — lib/listing-open-stock)
  //   ทั้งหมด 0 / TikTok ขาดบางตัว = เปิดขายไม่ได้ → การ์ดบอกเหตุผล + ลิงก์ไปเพิ่มสต๊อก · TikTok ใส่ตัวเลขเดียวทุกตัวเลือกได้ (แบบเดิม)
  const stockArg = args.stock;
  const ttNumber = code === "tiktok" && (typeof stockArg === "number" || (typeof stockArg === "string" && /^\d+$/.test(stockArg.trim()))) ? Math.max(0, Math.floor(Number(stockArg))) : null;
  if (wantOnSale && stockArg != null && ttNumber == null && str(stockArg, 10).toLowerCase() !== "erp") return err("stock must be 'erp' (the ERP stock) — TikTok also accepts one number for every option.");
  const plans = new Map<string, OpenStockPlan>();
  const ttStockBy = new Map<string, Record<string, number>>();
  if (wantOnSale) {
    for (const c of cards) {
      const p = found.find((x) => x.code === c.product)!;
      const codes = c.options.map((o) => o.code);
      if (ttNumber != null) {
        const by = Object.fromEntries(codes.map((k) => [k, ttNumber]));
        ttStockBy.set(c.product, by);
        c.stock = `${ttNumber} ทุกตัวเลือก (ตามที่สั่ง)`; c.stock_by_option = by;
        if (ttNumber < 1) { c.ready = false; c.missing = [...(c.missing ?? []), "สต๊อกเป็น 0 (TikTok ต้อง ≥ 1 ทุกตัวเลือก)"]; }
        continue;
      }
      try {
        const { plan } = await loadOpenStockPlan(ctx.admin, { shop: code, brandId: p.brand_id ?? null, codes, requireAll: code === "tiktok" });
        plans.set(c.product, plan);
        c.stock = `${openStockSummary(plan)} · ${ONSALE_STOCK_NOTE}`; c.stock_by_option = plan.bySku;
        if (!plan.canOpen) { c.ready = false; c.missing = [...(c.missing ?? []), plan.reason ?? "ยอดสต๊อกไม่พอเปิดขาย"]; c.add_stock_link = link(OPEN_STOCK_ADJUST_HREF); }
      } catch {
        c.ready = false; c.missing = [...(c.missing ?? []), "อ่านยอดสต๊อกไม่สำเร็จ — ลองใหม่"];
      }
    }
  }
  const stockNote = cards.some((c) => c.add_stock_link)
    ? "Some products have no stock in the ERP — tell the user which options are missing, give add_stock_link (ERP stock page: add stock, it is undoable there), then call again; or send them as display='hide'. Never invent a number."
    : undefined;
  const readyCards = cards.filter((c) => c.ready);
  const blocked = cards.filter((c) => !c.ready);

  const needPhrase = wantOnSale;
  const confirmed = needPhrase ? isOpenSalePhrase(args.confirm_phrase) : args.confirm === true;
  if (!confirmed) {
    return json({
      say: !readyCards.length
        ? T(ctx, `ยังส่งไม่ได้ครับ ${blocked.map((c) => `${c.product}: ${c.on_shop ? "ลงแล้ว" : (c.missing ?? [c.check_error]).join(", ")}`).join(" · ")}`, `Can't send yet: ${blocked.map((c) => c.product).join(", ")}`)
        : wantOnSale
          ? T(ctx, `นี่คือร่างที่จะส่งขึ้น ${cr.label} แบบเปิดขายทันที ${readyCards.length} ตัว ถ้าจะส่ง พิมพ์หรือพูดว่า "ยืนยันเปิดขาย" ครับ`, `Here is the draft for ${cr.label}, going ON SALE (${readyCards.length}). To send, the user must type/say "ยืนยันเปิดขาย".`)
          : T(ctx, `นี่คือร่างที่จะส่งขึ้น ${cr.label} ${cr.mode === "draft" ? "เป็นฉบับร่างในหลังร้าน" : "แบบปิดขาย"} ${readyCards.length} ตัว ส่งเลยไหมครับ`, `Here is the draft for ${cr.label} (${cr.mode === "draft" ? "Seller Center draft" : "closed, not on sale"}) — ${readyCards.length} product(s). Send?`),
      cards, not_ready: blocked.length ? blocked.map((c) => c.product) : undefined, not_found: notFound.length ? notFound : undefined,
      rule: wantOnSale ? "Open sale needs confirm_phrase='ยืนยันเปิดขาย' from the user and only ready products are sent." : "confirm=true after a clear yes.",
      stock_needed: stockNote,
      next: "Show every card (title, images, options + price, stock, how it is sent, missing). Offer to fix the draft first if the user wants changes (prepare_listing texts / ERP link)."
        + (cards.some((c) => c.brand_changed) ? " Some cards say brand_changed: read that warning to the user first — the product's brand changed after the draft was made." : ""),
    });
  }
  if (!readyCards.length) return err("None of these products is ready to send — fix the missing items first.");
  if (wantOnSale && blocked.length) return err(`Open sale needs every product 100% ready — not ready: ${blocked.map((c) => c.product).join(", ")}. Send those as display='hide' or fix them first.`);

  // 3) ส่งทีละตัว (ตัวส่งเดิม) · เวลาจำกัด — เหลือ = บอกให้เรียกต่อ
  const started = Date.now();
  const results: { product: string; ok: boolean; product_id?: string; display?: string; error?: string; steps?: unknown; stock?: string; manage?: { erp: string; seller_center: string | null } }[] = [];
  const left: string[] = [];
  for (const c of readyCards) {
    if (Date.now() - started > LISTING_LIMITS.budgetMs) { left.push(c.product); continue; }
    const p = found.find((x) => x.code === c.product)!;
    let r: CreateRunResult;
    try {
      r = code === "shopee" ? await runShopeeCreate(ctx.admin, { parentId: p.id, actorId: ctx.user.id, actorName: ctx.user.name, wantOnSale, stock: wantOnSale ? "erp" : null })
        : code === "tiktok" ? await runTiktokCreate(ctx.admin, { parentId: p.id, actorId: ctx.user.id, actorName: ctx.user.name, ...(ttLive ? (ttStockBy.has(c.product) ? { live: { stockBySku: ttStockBy.get(c.product)! } } : { wantLive: true, stock: "erp" as const }) : {}) })
        : code === "lazada" ? await runLazadaCreate(ctx.admin, { parentId: p.id, actorId: ctx.user.id, actorName: ctx.user.name, display: wantOnSale ? "onsale" : "hide", stock: wantOnSale ? "erp" : null })
        : await runLineCreate(ctx.admin, { parent_sku_id: p.id, user: { id: ctx.user.id, email: ctx.user.name }, afterDisplay: wantOnSale ? "onsale" : "hide", stock: wantOnSale ? "erp" : null });
    } catch (e) { r = { status: 500, body: { ok: false, error: (e as Error).message } }; }
    const b = r.body as { ok?: boolean; product_id?: string; error?: string | null; draft?: boolean; display?: { status?: string; ok?: boolean } | null; steps?: unknown; open_stock?: { used: boolean; summary: string; reason: string | null } | null };
    const ok = r.status < 300 && b.ok !== false && !!b.product_id;
    // ร้านคิดยอดใหม่ตอนส่ง — ยอดหมดระหว่างรอ = ลงแบบปิด/ร่างแทน (บอกผู้ใช้ตามจริง)
    const display = code === "tiktok" ? (b.draft === false ? "onsale (TikTok review)" : "draft") : (b.display?.status ?? (wantOnSale ? "onsale?" : "hide"));
    const os = b.open_stock ?? null;
    const lk = b.product_id ? listingLinks(code, b.product_id) : null;
    results.push({
      product: c.product, ok, product_id: b.product_id ?? undefined, display, error: ok ? undefined : (b.error ?? `HTTP ${r.status}`), steps: ok ? undefined : b.steps,
      stock: os ? (os.used ? `สต๊อกจากระบบ: ${os.summary}` : `ไม่ได้เปิดขาย: ${os.reason ?? "ยอดสต๊อกไม่พอ"}`) : undefined,
      manage: b.product_id ? { erp: link(erpListingUrl(code, b.product_id, p.brand_id ?? null)), seller_center: lk?.sellerCenter ?? null } : undefined,
    });
    if (b.product_id) {
      await writeAudit(ctx.admin, {
        action: "ai_connect.listing_publish", entityType: "platform_catalog", entityId: null, actorId: ctx.user.id, actorName: ctx.user.name,
        metadata: { shop: code, parent_sku_id: p.id, code: c.product, product_id: b.product_id, platform_id: pf.id, brand_id: p.brand_id, display, ok, via: viaLabel(ctx.token.client), changes: { on_shop: { old: null, new: b.product_id } } },
      });
    }
  }
  const okList = results.filter((r) => r.ok);
  // Shopee ไม่รับแบรนด์ในหมวดนี้ → บอกทางแก้ (ถามผู้ใช้ก่อน แล้วตั้งร่างเป็น "ไม่มีแบรนด์" · แบรนด์ใน ERP ไม่เปลี่ยน)
  // Lazada ปัดเพราะแบรนด์ (brandProp C025 — ร้าน LazMall) → ตั้งชื่อแบรนด์ที่ร้านลงทะเบียนในร่าง (lib/shop-brand-names)
  const brandRejected = code === "shopee" ? isShopeeBrandInvalid : code === "lazada" ? isLazadaBrandRejected : null;
  const brandBad = brandRejected ? results.filter((r) => !r.ok && brandRejected(`${r.error ?? ""} ${JSON.stringify(r.steps ?? "")}`)).map((r) => r.product) : [];
  if (okList.length) await notify(ctx, "ai_listing.published", found.filter((p) => okList.some((r) => r.product === p.code)), [code], { display: wantOnSale ? "เปิดขาย" : cr.mode === "draft" ? "ร่างในหลังร้าน" : "ปิดขาย" });
  return json({
    say: T(ctx, `ส่งขึ้น ${cr.label} สำเร็จ ${okList.length}/${results.length} ตัว${left.length ? ` เหลือ ${left.length} ตัว เรียกต่อได้` : ""}${okList.length && cr.mode !== "draft" ? " · พูด \"ย้อนเมื่อกี้\" ภายใน 1 ชม. = ปิดขาย" : ""}`, `Sent ${okList.length}/${results.length} to ${cr.label}${left.length ? `, ${left.length} left — call again` : ""}.`),
    result: okList.length ? "sent" : "failed", shop: cr.label, results, left: left.length ? left : undefined,
    brand_fix: brandBad.length && code === "lazada" ? {
      products: brandBad,
      say: T(ctx, `Lazada ไม่รับแบรนด์ของ ${brandBad.join(", ")} — ตั้งชื่อแบรนด์ให้ตรงกับที่ร้านลงทะเบียนไว้บน Lazada (หรือ "ไม่มีแบรนด์") แล้วส่งใหม่ไหมครับ (แบรนด์ใน ERP ไม่เปลี่ยน)`, `Lazada rejected the brand for ${brandBad.join(", ")} — set the brand name registered on Lazada (or "No Brand") and resend? (the ERP brand stays)`),
      next: "ASK the user which name Lazada has registered (listing_draft_fields shows what is sent now). On a yes: edit_listing_draft shop=lazada brand='<exact Lazada brand name>' or 'none' (preview → confirm=true), then publish_listing again (shows the card first).",
    } : brandBad.length ? {
      products: brandBad,
      say: T(ctx, `Shopee ไม่รับแบรนด์ของ ${brandBad.join(", ")} ในหมวดนี้ — ส่งใหม่แบบ "ไม่มีแบรนด์" ไหมครับ (แบรนด์ใน ERP ไม่เปลี่ยน)`, `Shopee rejected the brand for ${brandBad.join(", ")} in this category — resend as "No brand"? (the ERP brand stays)`),
      next: "ASK the user first. On a yes: edit_listing_draft shop=shopee brand='none' (preview → confirm=true), then publish_listing again (shows the card first).",
    } : undefined,
    stock_note: wantOnSale ? ONSALE_STOCK_NOTE : STOCK_NOTE[code], erp_link: link("/master/platform-listing"),
    next_links: okList.length ? "Give the user each result's manage.erp (manage it in the ERP) and manage.seller_center links." : undefined,
    undo: cr.mode === "draft" ? "undo_last within 1 hour deletes this TikTok draft from Seller Center (TikTok can recover it; needs shop-delete permission)." : "undo_last within 1 hour closes the sale (does not delete).",
  });
}

/* ─────────── ย้อน (เรียกจาก undo_last) ─────────── */
export async function undoListingPrepare(ctx: AiConnectCtx, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const snaps = (Array.isArray(m.snaps) ? m.snaps : []) as { platform_id: string; rows: DraftSnap[] }[];
  let restored = 0, removed = 0, skipped = 0;
  for (const s of snaps) {
    for (const r of s.rows ?? []) {
      const { data: cur } = await ctx.admin.from("platform_listing_drafts").select("platform_product_id").eq("platform_id", s.platform_id).eq("parent_sku_id", r.parent_sku_id).maybeSingle();
      const onShop = !!(cur as { platform_product_id?: string | null } | null)?.platform_product_id;
      // แก้ชื่อ/รายละเอียดในร่างของสินค้าที่ขึ้นร้านแล้ว (edit_listing_draft · on_shop) = คืนแค่ 2 ช่องนั้นในร่าง (ร้านไม่เปลี่ยน)
      if (onShop && m.on_shop === true && r.before) {
        await ctx.admin.from("platform_listing_drafts").update({ title: r.before.title, description: r.before.description, updated_by: ctx.user.id, updated_at: new Date().toISOString() }).eq("platform_id", s.platform_id).eq("parent_sku_id", r.parent_sku_id);
        restored++; continue;
      }
      if (onShop) { skipped++; continue; }   // ส่งขึ้นร้านไปแล้ว = ไม่แตะร่าง
      if (!r.before) { await ctx.admin.from("platform_listing_drafts").delete().eq("platform_id", s.platform_id).eq("parent_sku_id", r.parent_sku_id).is("platform_product_id", null); removed++; continue; }
      const b = r.before;
      await ctx.admin.from("platform_listing_drafts").update({ title: b.title, description: b.description, category_path: b.category_path, image_keys: b.image_keys, status: b.status, extra: b.extra, validation: b.validation, updated_by: ctx.user.id, updated_at: new Date().toISOString() })
        .eq("platform_id", s.platform_id).eq("parent_sku_id", r.parent_sku_id);
      restored++;
    }
  }
  return { ok: true, note: `drafts restored ${restored}, removed ${removed}${skipped ? `, ${skipped} already sent to the shop (left as is)` : ""}` };
}

export async function undoListingPublish(ctx: AiConnectCtx, m: Record<string, unknown>, at: string): Promise<{ ok: boolean; note: string }> {
  if (Date.now() - new Date(at).getTime() > LISTING_LIMITS.undoPublishMs) return { ok: false, note: "more than 1 hour ago — close the sale in the ERP shop drawer instead" };
  if (!ctx.can("products.platforms.publish")) return { ok: false, note: "no permission to change the shop" };
  const shop = String(m.shop ?? ""); const pid = String(m.product_id ?? ""); const platformId = String(m.platform_id ?? "");
  if (shop === "tiktok") {
    // ร่างใน Seller Center (ยังไม่ขาย) → ลบด้วยตัวลบสินค้าบนร้านตัวกลาง (เก็บสำเนาลงถังขยะ · TikTok กู้คืนได้) · เจ้าของเลือก 2026-12-03 ข้อ ง
    if (!String(m.display ?? "").startsWith("onsale")) {   // ขายจริงเก็บเป็น "onsale (TikTok review)" — เดิมเช็ก !== "onsale" เลยหลงไปทางลบร่างทุกครั้ง
      if (!ctx.can(REMOVE_PERMISSION)) return { ok: false, note: "deleting a TikTok draft needs the shop-delete permission (admin) — ask an admin, or delete it in Seller Center" };
      const { data: lr } = await ctx.admin.from("platform_catalog_listings").select("id").eq("platform_id", platformId).eq("external_product_id", pid).maybeSingle();
      const listingId = (lr as { id: string } | null)?.id;
      if (!listingId) return { ok: false, note: `TikTok draft #${pid} isn't in the ERP shop list yet (sync pending) — try again in a few minutes, or delete it in Seller Center` };
      const [res] = await runListingRemove(ctx.admin, "delete", [listingId], { id: ctx.user.id, name: ctx.user.name }, { requireUnlisted: true, checkSafety: true });
      if (!res?.ok || res.skipped) return { ok: false, note: res?.error ?? (res?.reasons ?? []).join(" · ") ?? "couldn't delete" };
      return { ok: true, note: `TikTok draft #${pid} deleted from Seller Center (a copy is in the ERP shop trash — TikTok can recover it there)` };
    }
    // ขายจริงแล้ว → ปิดขาย (Deactivate ซ่อนทันที · ไม่ลบ)
    const r = await loadTiktokCreate(ctx.admin, String(m.parent_sku_id ?? ""), ctx.user.id);
    if (!r.ok || !r.token) return { ok: false, note: r.ok ? "TikTok not connected for this brand" : r.error };
    try {
      const res = await ttsSetProductsActive(r.token.accessToken, r.token.cipher, [pid], false);
      const errs = tiktokDisplayErrors(res, pid);
      if (errs.length) return { ok: false, note: errs.join(" · ") };
    } catch (e) { return { ok: false, note: (e as Error).message }; }
    await writeAudit(ctx.admin, { action: "update", entityType: "platform_catalog", entityId: null, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { source: "tiktok_listing_display", via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), product_id: pid, open: false, changes: [{ field: "status", old: "ACTIVATE", new: "SELLER_DEACTIVATED" }] } });
    return { ok: true, note: `TikTok #${pid} closed (not deleted)` };
  }
  const { data: row } = await ctx.admin.from("platform_catalog_listings").select("id, brand_id, raw").eq("platform_id", platformId).eq("external_product_id", pid).maybeSingle();
  const listing = row as { id: string; brand_id: string | null; raw: Record<string, unknown> | null } | null;
  if (shop === "shopee") {
    if (!listing) return { ok: false, note: "listing not found in the ERP yet — close it in Seller Centre" };
    const r = await loadShopeeListingLive(ctx.admin, listing.id, ctx.user.id);
    if (!r.ok) return { ok: false, note: r.error };
    try {
      const errs = shopeeUnlistErrors(await shopeeUnlistItems(r.accessToken, r.shopId, [{ itemId: r.itemId, unlist: true }]), r.itemId);
      if (errs.length) return { ok: false, note: errs.join(" · ") };
    } catch (e) { return { ok: false, note: shopeeErrorText(e) }; }
    await ctx.admin.from("platform_catalog_listings").update({ status: "unlist", updated_at: new Date().toISOString() }).eq("id", listing.id);
    await writeAudit(ctx.admin, { action: "update", entityType: "platform_catalog", entityId: listing.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { source: "shopee_listing_display", via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), item_id: pid, open: false, changes: [{ field: "item_status", label: "สถานะขาย", old: "NORMAL", new: "UNLIST" }] } });
    return { ok: true, note: `Shopee #${pid} closed (not deleted)` };
  }
  if (shop === "lazada") {
    const r = await loadLazadaCreate(ctx.admin, String(m.parent_sku_id ?? ""), ctx.user.id);
    if (!r.ok || !r.token) return { ok: false, note: r.ok ? "Lazada not connected for this brand" : r.error };
    try { await lazDeactivateProduct(r.token.gateway, r.token.accessToken, lazDeactivateXml(pid)); } catch (e) { return { ok: false, note: (e as Error).message }; }
    await writeAudit(ctx.admin, { action: "update", entityType: "platform_catalog", entityId: listing?.id ?? null, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { source: "lazada_listing_display", via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), item_id: pid, open: false, changes: [{ field: "status", old: "active", new: "inactive" }] } });
    return { ok: true, note: `Lazada #${pid} closed (not deleted)` };
  }
  if (shop === "line_shopping") {
    const key = await lineApiKey(ctx.admin, listing?.brand_id ?? (m.brand_id as string | null) ?? null, platformId);
    if (!key.apiKey) return { ok: false, note: key.error ?? "no LINE key" };
    const res = await lineSetDisplay(key.apiKey, pid, "hide");
    if (!res.ok) return { ok: false, note: res.error || `HTTP ${res.status}` };
    if (listing) {
      const line = (listing.raw?.line && typeof listing.raw.line === "object") ? listing.raw.line as Record<string, unknown> : {};
      await ctx.admin.from("platform_catalog_listings").update({ raw: { ...(listing.raw ?? {}), line: { ...line, isDisplay: false } }, updated_at: new Date().toISOString() }).eq("id", listing.id);
    }
    await writeAudit(ctx.admin, { action: "update", entityType: "platform_catalog", entityId: listing?.id ?? null, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { source: "line_listing_display", via: "ai_connect undo_last", ai_client: viaLabel(ctx.token.client), status: "hide", external_product_id: pid, changes: [{ field: "display", old: true, new: false }] } });
    return { ok: true, note: `LINE #${pid} closed (not deleted)` };
  }
  return { ok: false, note: "unknown shop" };
}
