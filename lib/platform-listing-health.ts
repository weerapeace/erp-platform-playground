/**
 * สุขภาพสินค้าบนร้าน (ของกลาง · pure · มีเทสต์ lib/__tests__/platform-listing-health.test.ts)
 * --------------------------------------------------------------------------
 * อ่าน "ข้อมูลดิบจากร้าน" (platform_catalog_listings.raw) แล้วสรุปเป็นภาษาเดียวกันทุกแพลตฟอร์ม:
 *   รูปแรก · สต๊อกรวม · เปิด/ปิดขาย · ราคา/ราคาลด · จำนวนตัวเลือก · หมวดบนร้าน · สถานะแบบ Seller Center
 * + กติกาแท็บ (ขายอยู่ / หมด / ปิดขาย / รอตรวจ / ยังไม่จับคู่ / ยังไม่ลง / ไม่อยู่บนร้านแล้ว)
 * + กติกากองงาน (หมดแต่ยังเปิดขาย / ใกล้หมด / ปิดขาย / รอตรวจ / ไม่มีรูปบนร้าน / ชื่อ+รหัสซ้ำ / ยังไม่จับคู่ / ไม่อยู่บนร้านแล้ว)
 *
 * ใช้ที่: /api/platform-catalog?view=shop (สรุปฝั่ง server) · components/platform-catalog/shop-view (แท็บ + กองงาน)
 * ห้ามใช้: ตัดสินว่า "จับคู่แล้วหรือยัง / ระบบเดาให้" → ใช้ listingMatchStatus (lib/platform-match-suggest)
 *
 * ข้อมูลที่แต่ละร้านให้มา (ณ 2026-11):
 *   LINE SHOPPING (raw.line จาก API) = ครบ: isDisplay · variants[].availableNumber/price/discountedPrice · imageUrls · category
 *   Lazada (raw.lazada จาก API)      = สถานะ + สต๊อก/ราคาต่อ SKU · ไม่เก็บรูป (กันข้อมูลบวม — lib/lazada)
 *   TikTok Shop (raw.tiktok จาก API) = สถานะ + สต๊อก/ราคาต่อ SKU + รูปแรก + หมวด · ไม่มีราคาลด (โปรของ TikTok อยู่คนละ API — lib/tiktok-shop)
 *   Shopee (raw.basic_info จากไฟล์ export) = ชื่อ/รหัสเท่านั้น → สถานะ "ไม่รู้" จนกว่าจะเชื่อม API
 * ห้าม import "@/..." ในไฟล์นี้ (ใช้ทั้ง server/client/เทสต์)
 */

/** สถานะแบบหน้า Seller Center · gone = ร้านลบไปแล้ว (ดึงครบทั้งร้านแต่ไม่เจอตัวนี้) */
export type ShopState = "selling" | "low" | "out" | "hidden" | "review" | "nodata" | "gone";

/**
 * ค่าในช่อง platform_catalog_listings.status ของรายการที่ "ไม่อยู่บนร้านแล้ว"
 * ใครใส่: lib/platform-catalog-sync (ตอนดึงผ่าน API ได้ครบทั้งร้าน แล้วไม่เจอรายการนี้) · เจอกลับมาบนร้าน = ล้างป้ายเอง
 * ไม่ลบแถวเอง — คนกด "ล้างรายการที่ไม่อยู่บนร้าน" ในหน้า สินค้าบนแพลตฟอร์ม
 */
export const LISTING_GONE_STATUS = "removed";
export const isGoneStatus = (status: string | null | undefined): boolean => status === LISTING_GONE_STATUS;
/**
 * ตัวกรอง PostgREST "เฉพาะรายการที่ยังอยู่บนร้าน" → ใช้ `.or(LIVE_LISTING_OR)`
 * (`.neq("status","removed")` อย่างเดียวตัดแถว status null ทิ้งด้วย = เกือบทั้งร้าน)
 * ใช้กับงานที่ยิงไปร้าน/นับของบนร้าน: ส่งราคา/รายละเอียด · กันสร้างซ้ำ · นับจำนวน · ตัวเดาคู่
 */
export const LIVE_LISTING_OR = `status.is.null,status.neq.${LISTING_GONE_STATUS}`;

/** เหลือรวมทุกตัวเลือกไม่เกินนี้ = ใกล้หมด */
export const LOW_STOCK_MAX = 3;

export const SHOP_STATE_LABEL: Record<ShopState, string> = {
  selling: "ขายอยู่", low: "ใกล้หมด", out: "หมด", hidden: "ปิดขาย", review: "รอตรวจ", nodata: "ไม่รู้สถานะ", gone: "ไม่อยู่บนร้านแล้ว",
};

export type ListingShopSummary = {
  /** รูปแรกบนร้าน (null = ร้านไม่มีรูป หรือร้านนี้ไม่ส่งรูปมา — ดู imageKnown) */
  image: string | null;
  /** ร้านนี้ส่งข้อมูลรูปมาให้ไหม (false = ตัดสินว่า "ไม่มีรูป" ไม่ได้) */
  imageKnown: boolean;
  /** สต๊อกพร้อมขายรวมทุกตัวเลือก (null = ไม่รู้) */
  stock: number | null;
  /** เปิดขายอยู่ไหม (null = ไม่รู้) */
  display: boolean | null;
  /** ราคาปกติต่ำสุด */
  price: number | null;
  /** ราคาลดต่ำสุด (null = ไม่มีส่วนลด) */
  salePrice: number | null;
  /** จำนวนตัวเลือก (สี/ไซซ์) บนร้าน */
  variants: number;
  /** หมวดบนร้าน */
  category: string | null;
  state: ShopState;
};

/** สรุปต่อรายการ สำหรับหน้าจับคู่ (การ์ด/ตาราง/กล่องตัวซ้ำ) — GET /api/platform-catalog?view=summary */
export type ListingCardSummary = Omit<ListingShopSummary, "category"> & {
  /** LINE ที่จับคู่แล้ว: จำนวนตัวเลือกที่ "ราคาที่ลูกค้าจ่าย" ไม่ตรงกับที่ระบบจะส่ง (null = ไม่ได้เทียบ) */
  erpPriceDiff?: number | null;
  /** จำนวนตัวเลือกที่จ่ายตรง แต่ราคาเต็ม (ตัวขีดฆ่า) ไม่ตรง — ไม่นับเป็นราคาผิดปกติ */
  erpFullDiff?: number | null;
  /** ร้านแก้สินค้าครั้งล่าสุด (shopUpdatedAt) — ใช้กับตัวกรองปิดขายนาน */
  shopUpdatedAt?: string | null;
};
export type ListingSummariesResponse = { summaries: Record<string, ListingCardSummary>; error: string | null };

/** ราคาที่ลูกค้าจ่ายจริง = ราคาลด (ถ้ามี) ไม่งั้นราคาปกติ */
export const effectivePrice = (s: Pick<ListingShopSummary, "price" | "salePrice"> | null | undefined): number | null =>
  s ? (s.salePrice ?? s.price) : null;
/** ลดกี่ % (0 = ไม่ลด/ไม่รู้) — ปัดเป็นจำนวนเต็ม */
export function discountPct(s: Pick<ListingShopSummary, "price" | "salePrice"> | null | undefined): number {
  if (!s || s.price == null || s.price <= 0 || s.salePrice == null || s.salePrice >= s.price) return 0;
  return Math.round((1 - s.salePrice / s.price) * 100);
}

// ───────── ราคาผิดปกติ ─────────
/** ราคาที่ลูกค้าจ่ายต่ำกว่านี้ = น่าสงสัย (เช่น GIFT03 ลดเหลือ 1฿) */
export const PRICE_TINY_UNDER = 10;
/** ลดเกินกี่ % = น่าสงสัย */
export const PRICE_DEEP_PCT = 80;
export type PriceFlag = "tiny" | "deep" | "erp";
export const PRICE_FLAG_LABEL: Record<PriceFlag, string> = {
  tiny: `ราคาต่ำกว่า ${PRICE_TINY_UNDER}฿`, deep: `ลดเกิน ${PRICE_DEEP_PCT}%`, erp: "ราคาขายไม่ตรงระบบ",
};
/** ธงราคาผิดปกติของรายการ 1 ตัว (ว่าง = ปกติ) */
export function priceFlags(s: Pick<ListingCardSummary, "price" | "salePrice" | "erpPriceDiff" | "erpFullDiff"> | null | undefined): PriceFlag[] {
  if (!s) return [];
  const out: PriceFlag[] = [];
  const pay = effectivePrice(s);
  if (pay != null && pay > 0 && pay < PRICE_TINY_UNDER) out.push("tiny");
  if (discountPct(s) > PRICE_DEEP_PCT) out.push("deep");
  if ((s.erpPriceDiff ?? 0) > 0) out.push("erp");
  return out;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => { const s = v == null ? "" : String(v).trim(); return s || null; };
const minPositive = (xs: (number | null)[]): number | null => {
  const ok = xs.filter((n): n is number => n != null && n > 0);
  return ok.length ? Math.min(...ok) : null;
};

/** เปิด/ปิดขาย + สต๊อก → สถานะ (hasData=false = ร้านไม่ส่งสถานะมาเลย เช่น ไฟล์ export ของ Shopee) */
export function shopStateOf(display: boolean | null, stock: number | null, hasData: boolean): ShopState {
  if (!hasData) return "nodata";
  if (display === false) return "hidden";
  if (display == null) return "review";
  if (stock == null) return "selling";
  if (stock <= 0) return "out";
  if (stock <= LOW_STOCK_MAX) return "low";
  return "selling";
}

/** LINE SHOPPING: raw.line (ไม่มี = สร้างจากระบบเรา ยังไม่ได้ดึงกลับมา → รอตรวจ) */
function summarizeLine(raw: Obj, fallbackPrice: number | null): ListingShopSummary {
  const line = obj(raw.line);
  if (!line) {
    return { image: null, imageKnown: false, stock: null, display: null, price: fallbackPrice, salePrice: null, variants: 0, category: null, state: "review" };
  }
  const vars = arr(line.variants).map(obj).filter((v): v is Obj => !!v);
  const stock = vars.length ? vars.reduce((s, v) => s + Math.max(0, num(v.availableNumber) ?? 0), 0) : null;
  const display = typeof line.isDisplay === "boolean" ? line.isDisplay : null;
  const price = minPositive(vars.map((v) => num(v.price))) ?? fallbackPrice;
  const sale = minPositive(vars.map((v) => num(v.discountedPrice)));
  const image = str(arr(line.imageUrls)[0]) ?? str(vars.map((v) => v.imageUrl).find((u) => str(u)));
  const cat = obj(line.category);
  return {
    image, imageKnown: true, stock, display, price,
    salePrice: sale != null && (price == null || sale < price) ? sale : null,
    variants: vars.length, category: str(cat?.nameTh) ?? str(cat?.nameEn),
    state: shopStateOf(display, stock, true),
  };
}

/** Lazada: raw.lazada (สถานะร้าน active/inactive/… + สต๊อกต่อ SKU + รูปปก image ตั้งแต่ 2026-11-23 — แถวที่ดึงก่อนหน้านั้นยังไม่มีช่อง image = imageKnown false) */
function summarizeLazada(raw: Obj, fallbackPrice: number | null): ListingShopSummary {
  const laz = obj(raw.lazada) ?? {};
  const skus = arr(laz.skus).map(obj).filter((v): v is Obj => !!v);
  const st = (str(laz.status) ?? "").toLowerCase();
  const display = st === "active" ? true : (st === "inactive" || st === "deleted") ? false : null;
  const stock = skus.length ? skus.reduce((s, v) => s + Math.max(0, num(v.available) ?? num(v.quantity) ?? 0), 0) : null;
  const price = minPositive(skus.map((v) => num(v.price))) ?? fallbackPrice;
  const sale = minPositive(skus.map((v) => num(v.special_price)));
  return {
    image: str(laz.image), imageKnown: "image" in laz, stock, display, price,
    salePrice: sale != null && (price == null || sale < price) ? sale : null,
    variants: skus.length, category: null,
    state: shopStateOf(display, stock, true),
  };
}

/**
 * TikTok Shop: raw.tiktok (lib/tiktok-shop ttsProductToCatalogItem)
 * สถานะ: ACTIVATE = เปิดขาย · SELLER_DEACTIVATED / PLATFORM_DEACTIVATED / FREEZE / DELETED = ปิด · DRAFT / PENDING / FAILED = ยังไม่ขึ้นร้าน (รอตรวจ)
 */
function summarizeTiktok(raw: Obj, fallbackPrice: number | null): ListingShopSummary {
  const tt = obj(raw.tiktok) ?? {};
  const skus = arr(tt.skus).map(obj).filter((v): v is Obj => !!v);
  const st = (str(tt.status) ?? "").toUpperCase();
  const display = st === "ACTIVATE" ? true : ["SELLER_DEACTIVATED", "PLATFORM_DEACTIVATED", "FREEZE", "DELETED"].includes(st) ? false : null;
  const stocks = skus.map((v) => num(v.stock));
  const stock = stocks.some((n) => n != null) ? stocks.reduce<number>((s, n) => s + Math.max(0, n ?? 0), 0) : null;
  return {
    image: str(tt.image), imageKnown: "image" in tt, stock, display,
    price: minPositive(skus.map((v) => num(v.price))) ?? fallbackPrice, salePrice: null,
    variants: skus.length, category: str(tt.category),
    state: shopStateOf(display, stock, true),
  };
}

/**
 * Shopee (ดึงผ่าน API): raw.shopee (lib/shopee shopeeItemToCatalogItem)
 * สถานะ: NORMAL = เปิดขาย · UNLIST / BANNED / *_DELETE = ปิด · REVIEWING = รอตรวจ
 * ราคา: original_price = ราคาตั้ง · price (current_price) ต่ำกว่า = ราคาลด · สต๊อก = ผลรวมตัวเลือก (ไม่มีตัวเลือก = ระดับสินค้า)
 */
function summarizeShopee(raw: Obj, fallbackPrice: number | null): ListingShopSummary {
  const sp = obj(raw.shopee) ?? {};
  const models = arr(sp.models).map(obj).filter((v): v is Obj => !!v);
  const st = (str(sp.status) ?? "").toUpperCase();
  const display = st === "NORMAL" ? true : ["UNLIST", "BANNED", "SELLER_DELETE", "SHOPEE_DELETE"].includes(st) ? false : null;
  const stocks = models.length ? models.map((v) => num(v.stock)) : [num(sp.stock)];
  const stock = stocks.some((n) => n != null) ? stocks.reduce<number>((s, n) => s + Math.max(0, n ?? 0), 0) : null;
  const list = models.length ? minPositive(models.map((v) => num(v.original_price) ?? num(v.price))) : (num(sp.original_price) ?? num(sp.price));
  const now = models.length ? minPositive(models.map((v) => num(v.price))) : num(sp.price);
  const price = list ?? fallbackPrice;
  return {
    image: str(sp.image), imageKnown: "image" in sp, stock, display, price,
    salePrice: now != null && price != null && now < price ? now : null,
    variants: models.length, category: null,
    state: shopStateOf(display, stock, true),
  };
}

/**
 * Website (เว็บของเราเอง · lib/website-catalog-sync): raw.website — ราคา/รูปที่ลูกค้าเห็นจริง · ซ่อนไว้ = ปิดขาย · ไม่มีสต๊อกบนเว็บ (null)
 */
function summarizeWebsite(raw: Obj, fallbackPrice: number | null): ListingShopSummary {
  const w = obj(raw.website) ?? {};
  const now = num(w.price) ?? fallbackPrice;
  const compare = num(w.compare);
  const display = typeof w.published === "boolean" ? w.published : null;
  return {
    image: str(w.image), imageKnown: "image" in w, stock: null, display,
    price: compare != null && now != null && compare > now ? compare : now,
    salePrice: compare != null && now != null && compare > now ? now : null,
    variants: num(w.variants) ?? 0, category: str(w.category),
    state: shopStateOf(display, null, true),
  };
}

/**
 * สรุปสินค้า 1 รายการบนร้าน
 * @param platformCode code ใน erp_platforms (line_shopping / lazada / tiktok / shopee / …)
 * @param raw          platform_catalog_listings.raw (หรือชิ้นส่วนที่ select มาเฉพาะช่องที่ใช้)
 * @param fallbackPrice platform_catalog_listings.price (ใช้เมื่อ raw ไม่มีราคา)
 * @param status       platform_catalog_listings.status — "removed" = ไม่อยู่บนร้านแล้ว (ชนะทุกสถานะ · รูป/ราคาเดิมยังโชว์ไว้ดูอ้างอิง)
 */
/**
 * วันที่ร้านบันทึกว่าแก้สินค้าครั้งล่าสุด (ISO) — Shopee update_time (วินาที) · Lazada updated_time (มิลลิวินาที) · TikTok update_time (วินาที)
 * LINE/เว็บไม่ส่งมา = null · ใช้กับตัวกรอง "ปิดขายนาน" (ปิดขายและไม่ขยับบนร้านเกิน CLOSED_STALE_DAYS วัน)
 */
export function shopUpdatedAt(platformCode: string, raw: unknown): string | null {
  const r = obj(raw) ?? {};
  const part = obj(r[platformCode]);
  if (!part) return null;
  const v = platformCode === "lazada" ? Number(part.updated_time) : platformCode === "shopee" || platformCode === "tiktok" ? Number(part.update_time) * 1000 : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** ปิดขายนานเกินกี่วัน = ควรพิจารณาล้าง (ตัวกรอง "ปิดขายนาน" · เจ้าของเลือก 2026-12-06) */
export const CLOSED_STALE_DAYS = 90;
/** ปิดขายอยู่ และร้านไม่ได้แก้สินค้าเกิน CLOSED_STALE_DAYS วัน (ไม่รู้วันที่ = false) */
export function isClosedStale(state: ShopState | null | undefined, updatedAt: string | null | undefined, now: number = Date.now()): boolean {
  if (state !== "hidden" || !updatedAt) return false;
  const t = Date.parse(updatedAt);
  return Number.isFinite(t) && now - t > CLOSED_STALE_DAYS * 86_400_000;
}

export function summarizeListing(platformCode: string, raw: unknown, fallbackPrice: number | null = null, status: string | null = null): ListingShopSummary {
  const s = summarizeRaw(platformCode, obj(raw) ?? {}, fallbackPrice);
  return isGoneStatus(status) ? { ...s, state: "gone" } : s;
}
/** ตัวเลือก 1 ตัวบนร้าน (สำหรับพรีวิวหน้าร้าน) */
export type ListingShopVariant = { label: string; sku: string | null; price: number | null; salePrice: number | null; stock: number | null; image: string | null };
/** รูป + ตัวเลือกที่ร้านส่งมา (ไว้พรีวิวหน้าร้าน) — Lazada = รูปปก + รูปแรกของแต่ละตัวเลือก (แถวที่ดึงก่อน 2026-11-23 = ว่าง) */
export type ListingShopDetail = { images: string[]; variants: ListingShopVariant[] };

/**
 * อ่านรูปทั้งหมด + ราคาต่อตัวเลือกจาก raw (พรีวิวหน้าร้านในแท็บแพลตฟอร์มของ Parent SKU)
 * LINE = รูปครบทุกใบ · Shopee = รูปปก + รูปตัวเลือก · TikTok/เว็บ = รูปปก · Lazada = ไม่มีรูป (ไม่เก็บ)
 */
export function listingShopDetail(platformCode: string, raw: unknown): ListingShopDetail {
  const r = obj(raw) ?? {};
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const sale = (price: number | null, s: number | null) => (s != null && s > 0 && (price == null || s < price) ? s : null);
  if (platformCode === "line_shopping" && obj(r.line)) {
    const line = obj(r.line)!;
    const vars = arr(line.variants).map(obj).filter((v): v is Obj => !!v);
    return {
      images: uniq(arr(line.imageUrls).map(str)),
      variants: vars.map((v) => {
        const price = num(v.price);
        const label = arr(v.options).map(obj).map((o) => str(o?.value)).filter(Boolean).join(" / ");
        return { label: label || (str(v.sku) ?? ""), sku: str(v.sku), price, salePrice: sale(price, num(v.discountedPrice)), stock: num(v.availableNumber), image: str(v.imageUrl) };
      }),
    };
  }
  if (platformCode === "lazada" && obj(r.lazada)) {
    const skus = arr(obj(r.lazada)!.skus).map(obj).filter((v): v is Obj => !!v);
    return { images: uniq([str(obj(r.lazada)!.image), ...skus.map((v) => str(v.image))]), variants: skus.map((v) => { const price = num(v.price); return { label: str(v.label) ?? (str(v.seller_sku) ?? ""), sku: str(v.seller_sku), price, salePrice: sale(price, num(v.special_price)), stock: num(v.available) ?? num(v.quantity), image: str(v.image) }; }) };
  }
  if (platformCode === "tiktok" && obj(r.tiktok)) {
    const tt = obj(r.tiktok)!;
    const skus = arr(tt.skus).map(obj).filter((v): v is Obj => !!v);
    return { images: uniq([str(tt.image)]), variants: skus.map((v) => ({ label: str(v.label) ?? (str(v.seller_sku) ?? ""), sku: str(v.seller_sku), price: num(v.price), salePrice: null, stock: num(v.stock), image: null })) };
  }
  if (platformCode === "shopee" && obj(r.shopee)) {
    const sp = obj(r.shopee)!;
    const models = arr(sp.models).map(obj).filter((v): v is Obj => !!v);
    return {
      images: uniq([str(sp.image), ...models.map((m) => str(m.image))]),
      variants: models.map((m) => { const price = num(m.original_price) ?? num(m.price); return { label: str(m.label) ?? (str(m.sku) ?? ""), sku: str(m.sku), price, salePrice: sale(price, num(m.price)), stock: num(m.stock), image: str(m.image) }; }),
    };
  }
  if (platformCode === "website" && obj(r.website)) return { images: uniq([str(obj(r.website)!.image)]), variants: [] };
  return { images: [], variants: [] };
}

function summarizeRaw(platformCode: string, r: Obj, fallbackPrice: number | null): ListingShopSummary {
  if (platformCode === "line_shopping") return summarizeLine(r, fallbackPrice);
  if (platformCode === "lazada" && obj(r.lazada)) return summarizeLazada(r, fallbackPrice);
  if (platformCode === "tiktok" && obj(r.tiktok)) return summarizeTiktok(r, fallbackPrice);
  if (platformCode === "shopee" && obj(r.shopee)) return summarizeShopee(r, fallbackPrice);
  if (platformCode === "website" && obj(r.website)) return summarizeWebsite(r, fallbackPrice);   // เฉพาะที่ดึงผ่าน API · ไฟล์นำเข้าไม่มี raw.shopee = ไม่รู้สถานะเหมือนเดิม
  return { image: null, imageKnown: false, stock: null, display: null, price: fallbackPrice, salePrice: null, variants: 0, category: null, state: "nodata" };
}

// ───────── ชื่อ + รหัสซ้ำบนร้าน ─────────

/** กุญแจเทียบซ้ำ = ชื่อ + รหัสเหมือนกันทุกตัว (รหัสเหมือนแต่ชื่อต่าง = ลงแยกคนละขนาด ไม่นับว่าซ้ำ) */
export function duplicateKey(title: string | null | undefined, sku: string | null | undefined): string | null {
  const t = (title ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  if (!t) return null;
  return `${t}|${(sku ?? "").trim().toLowerCase()}`;
}

/**
 * สถานะ (platform_catalog_listings.status) ที่ลูกค้ามองไม่เห็นบนร้าน → ไม่นับเป็นตัวซ้ำ
 * TikTok: deleted = ลบใน Seller Center แล้ว (TikTok ยังส่งกลับมา) · draft = ฉบับร่าง ยังไม่ลงขาย
 * (เจอจริง 2026-11-12: ป้าย "ซ้ำ" 6 กลุ่ม 18 ชิ้นบน TikTok ทุกกลุ่มมีตัวขายอยู่ 1 + ตัวที่ลบแล้ว/ฉบับร่าง = ไม่ซ้ำจริง)
 * Shopee (API): banned = Shopee แบนสินค้า ลูกค้าไม่เห็น (ร้านมักลงใหม่เป็นอีกตัว) · ตัวที่ร้านลบแล้วไม่ถูกดึงมา (ติดป้าย removed เอง)
 * ตัวที่ปิดขาย (seller_deactivated / Shopee unlist / LINE ซ่อน) ยังนับ — ยังอยู่ในร้าน เปิดกลับได้ · รอตรวจ (pending / reviewing) ยังนับ
 */
export const NOT_ON_SHOP_STATUSES = ["deleted", "draft", "banned"] as const;
/** รายการนี้นับเป็นตัวซ้ำได้ไหม (ไม่อยู่บนร้านแล้ว / ลบแล้ว / ฉบับร่าง = ไม่นับ) */
export const countsAsDuplicate = (status: string | null | undefined): boolean =>
  !isGoneStatus(status) && !(NOT_ON_SHOP_STATUSES as readonly string[]).includes((status ?? "").toLowerCase());

/** id → จำนวนรายการในกลุ่มที่ชื่อ+รหัสเหมือนกัน (เฉพาะกลุ่มที่มี ≥2 · ข้ามตัวที่ countsAsDuplicate = false) */
export function duplicateCounts<T extends { id: string; title: string | null; sku_code: string | null; status?: string | null }>(rows: T[]): Map<string, number> {
  const groups = new Map<string, string[]>();
  for (const r of rows) {
    if (!countsAsDuplicate(r.status)) continue;
    const k = duplicateKey(r.title, r.sku_code);
    if (!k) continue;
    const g = groups.get(k);
    if (g) g.push(r.id); else groups.set(k, [r.id]);
  }
  const out = new Map<string, number>();
  for (const ids of groups.values()) if (ids.length > 1) for (const id of ids) out.set(id, ids.length);
  return out;
}

// ───────── รายการที่ API มุมมองหน้าร้านส่งมา ─────────

/** งานค้างย่อ (ป้ายงานค้างในหน้าร้าน) */
export type OpenTaskRef = { id: string; no: string | null; title: string | null };

export type ShopItem = ListingShopSummary & {
  id: string;
  external_product_id: string | null;
  title: string | null;
  sku_code: string | null;
  matched_parent_sku_id: string | null;
  matched_code: string | null;
  matched_name: string | null;
  /** คีย์รูปปกของสินค้าในระบบที่จับคู่ไว้ (ใช้แทนเมื่อร้านไม่มีรูป) */
  matched_cover_key: string | null;
  /** หมวดกลางของสินค้าในระบบที่จับคู่ไว้ (platform_central_categories) — ใช้ชิปกรองหมวด */
  category_id: string | null;
  match_ignored: boolean;
  /** จำนวนรายการบนร้านนี้ที่ชื่อ+รหัสเหมือนกัน (0 = ไม่ซ้ำ) */
  dup_count: number;
  /** งาน (แอปจัดการงาน) ที่ยังไม่ปิดของสินค้าที่จับคู่ไว้ */
  open_tasks: number;
  /** งานที่ยังไม่ปิด (สูงสุด 5 ใบ) — ป้าย "งานค้าง" กดเปิดงานได้ */
  open_task_list?: OpenTaskRef[];
  /** เปิดส่งเป็นของขวัญไหม (LINE giftOption ≠ NO_GIFT) · null = ไม่รู้ / ไม่ใช่ LINE */
  gift_on?: boolean | null;
  /** ร้านแก้สินค้าครั้งล่าสุด (shopUpdatedAt · LINE/เว็บ = null) — ตัวกรองปิดขายนาน */
  shop_updated_at?: string | null;
};

/** สินค้าของเรา (Parent SKU) — ใช้ในแท็บ "ยังไม่ลง" และกอง "ไม่มีรูป" */
export type ShopParent = {
  id: string;
  code: string;
  name: string | null;
  cover_key: string | null;
  /** ok = มีรูปปก · sku_only = ไม่มีรูปปกแต่มีรูปที่ SKU · none = ไม่มีรูปเลย */
  image_state: "ok" | "sku_only" | "none";
  open_tasks: number;
  open_task_list?: OpenTaskRef[];
  /** หมวดกลาง (platform_central_categories) */
  category_id: string | null;
  /** แท็บ "ยังไม่ลง" เท่านั้น: ราคากลางต่ำสุดของ SKU ที่เปิดขาย (null = ไม่มีราคา) */
  price_min?: number | null;
  /** แท็บ "ยังไม่ลง": สต๊อกพร้อมขายรวมในระบบ (มี − จอง) */
  stock?: number | null;
  /** แท็บ "ยังไม่ลง": ข้อมูลที่ยังขาดก่อนลงร้าน (ว่าง = พร้อมลง) */
  missing?: NotListedMissing[];
  /** แท็บ "ยังไม่ลง": ตั้ง "ไม่ลงร้านนี้" ไว้ (ไม่นับในจำนวนยังไม่ลง) */
  skipped?: boolean;
  skip_reason?: string | null;
};
/** สิ่งที่ขาดก่อนลงร้าน (แท็บ "ยังไม่ลง") — ชุดเดียวกับป้าย "ต้องแก้" ของรุ่นสินค้า (lib/parent-health) แบบย่อ */
export type NotListedMissing = "no_sku" | "no_image" | "no_price" | "no_category" | "no_weight";
export const NOT_LISTED_MISSING_LABEL: Record<NotListedMissing, string> = {
  no_sku: "ไม่มี SKU เปิดขาย", no_image: "ไม่มีรูป", no_price: "ไม่มีราคา", no_category: "ไม่มีหมวด", no_weight: "ไม่มีน้ำหนัก",
};
/** แยกกองในแท็บ "ยังไม่ลง": พร้อมลง / ขาดข้อมูล / ตั้งใจไม่ลง */
export type NotListedGroup = "ready" | "missing" | "skipped";
export const notListedGroup = (p: Pick<ShopParent, "missing" | "skipped">): NotListedGroup =>
  p.skipped ? "skipped" : (p.missing?.length ? "missing" : "ready");

/**
 * ปุ่ม "เพิ่มสินค้าขึ้นร้าน" — สินค้าของแบรนด์ที่ยังไม่ได้จับคู่กับรายการบนร้าน แยก 3 กอง (GET /api/platform-catalog?view=notlisted)
 *   parents = พร้อมลง (มี SKU เปิดขาย · ไม่มีรายการบนร้านที่เดาว่าเป็นตัวนี้)
 *   maybe   = อาจมีบนร้านแล้ว (รายการบนร้านที่ยังไม่จับคู่ ถูกเดาว่าเป็นตัวนี้ — ตัวเดาเดียวกับหน้าจับคู่) → ไปจับคู่ ไม่ลงซ้ำ
 *   no_sku  = ไม่มี SKU ที่เปิดขาย → ลงไม่ได้
 */
export type NotListedMaybe = ShopParent & { listing_id: string; external_product_id: string | null; listing_title: string | null; score: number };
export type NotListedResponse = { parents: ShopParent[]; maybe: NotListedMaybe[]; no_sku: ShopParent[]; error: string | null };

/** หมวดกลางที่ใช้ในแบรนด์นี้ (ชิปกรอง) */
export type ShopCategory = { id: string; name: string; sort: number };

/** การ์ดแบรนด์ในหน้าเลือกแบรนด์ (GET /api/platform-catalog?view=brands) */
export type ShopBrandSummary = {
  id: string;
  name: string;
  logo_key: string | null;
  color: string | null;
  /** Parent SKU ที่เปิดใช้ */
  parents: number;
  /** ตั้งหมวดกลางแล้วกี่ตัว */
  central_set: number;
  /** รายการบนร้าน ต่อ platform code */
  listings: Record<string, number>;
  /** ร้านที่ตั้งบัญชีไว้ (platform_accounts เปิดใช้) — platform code */
  shops: string[];
};
export type ShopBrandsResponse = { brands: ShopBrandSummary[]; platforms: { code: string; name_th: string }[]; error: null | string };

export type ShopViewResponse = {
  platform_code: string;
  items: ShopItem[];
  /** สินค้าของแบรนด์ที่ยังไม่มีรายการบนร้านนี้ (null = ยังไม่ได้เลือกแบรนด์) */
  not_listed: ShopParent[] | null;
  /** สินค้าของแบรนด์ที่ไม่มีรูปปก (none + sku_only) (null = ยังไม่ได้เลือกแบรนด์) */
  no_image: ShopParent[] | null;
  /** ดึง/นำเข้าข้อมูลจากร้านล่าสุด */
  last_imported_at: string | null;
  /** รหัส/ลิงก์ร้านจากบัญชีร้าน (platform_accounts.external_shop_id) — ใช้สร้างลิงก์หน้าสินค้า Shopee/LINE · null = ไม่รู้ */
  shop_ref?: string | null;
  /** หมวดกลางของสินค้าแบรนด์นี้ (ว่าง = ยังไม่ได้เลือกแบรนด์) */
  categories: ShopCategory[];
  platform_counts?: Record<string, number>;
  error: null | string;
};

// ───────── แท็บ (แบบ A) ─────────

export type ShopTab = "all" | "selling" | "out" | "hidden" | "review" | "unmatched" | "notlisted" | "gone";

/** แท็บที่เปิดหน้ามาเจอ (เจ้าของ 2026-11-23: "ไม่ต้องโชว์ที่ปิดขาย" — เริ่มที่สินค้าที่ขายอยู่) */
export const DEFAULT_SHOP_TAB: ShopTab = "selling";

export const SHOP_TABS: { key: ShopTab; label: string }[] = [
  { key: "selling", label: "ขายอยู่" },
  { key: "all", label: "ทั้งหมด" },
  { key: "out", label: "หมด" },
  { key: "hidden", label: "ปิดขาย" },
  { key: "review", label: "รอตรวจ" },
  { key: "unmatched", label: "ยังไม่จับคู่" },
  { key: "notlisted", label: "ยังไม่ลง" },
  { key: "gone", label: "ไม่อยู่บนร้านแล้ว" },
];

/** ยังไม่จับคู่ = ไม่มีคู่ในระบบ · ไม่ได้กด "ไม่ต้องจับคู่" · ยังอยู่บนร้าน (ตัวที่ร้านลบแล้วไม่ใช่งานจับคู่) */
export const isUnmatched = (it: Pick<ShopItem, "matched_parent_sku_id" | "match_ignored"> & { state?: ShopState }): boolean =>
  !it.matched_parent_sku_id && !it.match_ignored && it.state !== "gone";

/**
 * ขายอยู่ = เปิดขายบนร้านอยู่ (ลูกค้าเห็น) — รวมตัวที่ของหมดแต่ยังเปิดขาย · ไม่รู้สถานะ (ไฟล์ export ที่ไม่มีสถานะ — ไม่รู้ก็ไม่ซ่อน)
 * ไม่นับ ปิดขาย / ไม่อยู่บนร้านแล้ว / รอตรวจ (TikTok DRAFT·PENDING ยังไม่ขึ้นร้าน — LM 14 ตัว · ดูได้ที่การ์ด "รอตรวจ") (เจ้าของ 2026-11-23)
 */
export const isOnSale = (it: Pick<ShopItem, "state">): boolean =>
  it.state === "selling" || it.state === "low" || it.state === "out" || it.state === "nodata";

/** รายการนี้อยู่แท็บนี้ไหม (แท็บ notlisted เป็นสินค้าของเรา ไม่ใช่รายการบนร้าน → false เสมอ)
 *  ตัวที่ไม่อยู่บนร้านแล้ว อยู่แท็บ gone แท็บเดียว (ไม่ปนในทั้งหมด/ขายอยู่/…) */
export function inShopTab(it: ShopItem, tab: ShopTab): boolean {
  if (it.state === "gone") return tab === "gone";
  switch (tab) {
    case "all": return true;
    case "selling": return isOnSale(it);
    case "out": return it.state === "out";
    case "hidden": return it.state === "hidden";
    case "review": return it.state === "review";
    case "unmatched": return isUnmatched(it);
    default: return false;
  }
}

// ───────── กองงาน (แบบ D) ─────────

export type ShopQueue = "out" | "low" | "hidden" | "closed_stale" | "review" | "noimg_shop" | "dup" | "unmatched" | "nogift" | "gone";

/**
 * กองที่นับเฉพาะตัวที่ขายอยู่ (เจ้าของเลือก 2026-11-23 ข้อ 1) — ตัวที่ปิดขายไม่เอามานับ ไม่ให้รก
 * ดูตัวที่ปิดขายได้ในแท็บ "ทั้งหมด" / "ปิดขาย" · หมด/ใกล้หมด เป็นตัวเปิดขายอยู่แล้ว · ปิดขาย/รอตรวจ/ไม่อยู่บนร้าน = กองของมันเอง
 */
export const SHOP_QUEUES_ON_SALE_ONLY: readonly ShopQueue[] = ["noimg_shop", "dup", "unmatched", "nogift"];

export const SHOP_QUEUES: { key: ShopQueue; label: string; why: string; tone: "danger" | "warning" | "info" | "neutral" }[] = [
  { key: "out", label: "หมดแต่ยังเปิดขาย", why: "ลูกค้าเห็นสินค้าแต่กดซื้อไม่ได้ — เติมสต๊อกหรือปิดขาย", tone: "danger" },
  { key: "low", label: `ใกล้หมด (≤${LOW_STOCK_MAX} ชิ้น)`, why: "ขายดีอาจหมดใน 1-2 วัน", tone: "warning" },
  { key: "hidden", label: "ปิดขายอยู่", why: "ตรวจว่าตั้งใจปิดไหม — บางตัวยังมีของ", tone: "neutral" },
  { key: "closed_stale", label: `ปิดขายเกิน ${CLOSED_STALE_DAYS} วัน`, why: `ปิดขายอยู่และร้านไม่ได้แก้สินค้าเกิน ${CLOSED_STALE_DAYS} วัน (ดูวันที่จากร้าน · LINE/เว็บไม่บอกวันที่) — ถ้าเลิกขายแล้ว ตั้ง "ไม่ต้องจับคู่ · เลิกขาย" หรือลบออกจากร้าน`, tone: "neutral" },
  { key: "review", label: "รอตรวจ", why: "ระบบสร้างขึ้นร้านแล้วแต่ยังไม่ได้ดึงสถานะกลับมา — กดดึงสินค้าจากร้านใหม่", tone: "info" },
  { key: "noimg_shop", label: "ไม่มีรูปบนร้าน", why: "สินค้าบนร้านไม่มีรูป — ทำรูปแล้วอัปขึ้นร้าน", tone: "warning" },
  { key: "dup", label: "ชื่อ+รหัสซ้ำ", why: "รายการบนร้านที่ชื่อและรหัสเหมือนกันทุกตัว — ตรวจว่าซ้ำจริงไหม", tone: "danger" },
  { key: "unmatched", label: "ยังไม่จับคู่", why: "ยังไม่รู้ว่าตรงกับสินค้าไหนในระบบ — ไปหน้าจับคู่ (ระบบเดาให้แล้ว)", tone: "neutral" },
  { key: "nogift", label: "ยังไม่เปิดของขวัญ", why: "LINE ไม่ให้ตั้งผ่านระบบ — เปิด LINE Seller Center ติ๊ก “เปิดการส่งของขวัญ” + For Her / For Him / Couples แล้วกด “ดึงสินค้าจาก LINE” (นับเฉพาะตัวที่ขายอยู่)", tone: "info" },
  { key: "gone", label: "ไม่อยู่บนร้านแล้ว", why: "ดึงสินค้าครบทั้งร้านแล้วไม่เจอ (ร้านลบไปแล้ว) — ล้างออกได้ที่หน้าจับคู่", tone: "neutral" },
];

/** รายการนี้อยู่กองงานนี้ไหม (ตัวที่ไม่อยู่บนร้านแล้ว อยู่กอง gone กองเดียว · กองปัญหานับเฉพาะตัวที่ขายอยู่ — SHOP_QUEUES_ON_SALE_ONLY) */
export function inShopQueue(it: ShopItem, q: ShopQueue): boolean {
  if (it.state === "gone") return q === "gone";
  if (SHOP_QUEUES_ON_SALE_ONLY.includes(q) && !isOnSale(it)) return false;
  switch (q) {
    case "out": return it.state === "out";
    case "low": return it.state === "low";
    case "hidden": return it.state === "hidden";
    case "closed_stale": return isClosedStale(it.state, it.shop_updated_at);
    case "review": return it.state === "review";
    case "noimg_shop": return it.imageKnown && !it.image;
    case "dup": return it.dup_count > 1;
    case "unmatched": return isUnmatched(it);
    case "nogift": return it.gift_on === false;
    default: return false;
  }
}

// ───────── เรียงตามลำดับที่ลง ─────────

/**
 * เทียบลำดับที่ลงบนร้าน จากรหัสสินค้าบนร้าน (external_product_id) — ทุกร้านออกรหัสเรียงตามเวลาที่ลง
 *   ตรวจกับวันที่ลงจริงของ Lazada (created_time) 2026-11-23: ลำดับตรงกัน 99.99% (1,450 รายการ)
 *   Shopee / TikTok / LINE ไม่ได้เก็บวันที่ลงไว้ → ใช้รหัสได้เลย ไม่ต้องดึงจากร้านใหม่
 * รหัสที่ไม่ใช่ตัวเลข (เช่น ไฟล์ export / เว็บ) ไปท้ายสุดเสมอ คงลำดับเดิม · dir "desc" = ลงล่าสุดก่อน
 */
export function compareListedOrder(a: string | null | undefined, b: string | null | undefined, dir: "asc" | "desc" = "desc"): number {
  const na = a != null && /^\d+$/.test(a) ? a.replace(/^0+(?=\d)/, "") : null;
  const nb = b != null && /^\d+$/.test(b) ? b.replace(/^0+(?=\d)/, "") : null;
  if (na == null || nb == null) return na == null && nb == null ? 0 : na == null ? 1 : -1;
  const c = na.length - nb.length || (na < nb ? -1 : na > nb ? 1 : 0);
  return c === 0 ? 0 : dir === "desc" ? -c : c;
}

/** สัดส่วนที่ยังไม่จับคู่เกินนี้ → "ยังไม่ลง" เชื่อไม่ได้ (สินค้าที่ลงแล้วแต่ยังไม่จับคู่จะถูกนับว่ายังไม่ลง) */
export const NOT_LISTED_TRUST_MAX_UNMATCHED = 0.2;

/** แท็บ "ยังไม่ลง" เชื่อได้ไหม (จับคู่ไปแล้วพอสมควร) · ไม่นับตัวที่ไม่อยู่บนร้านแล้ว */
export function notListedTrustworthy(items: (Pick<ShopItem, "matched_parent_sku_id" | "match_ignored"> & { state?: ShopState })[]): boolean {
  const need = items.filter((it) => !it.match_ignored && it.state !== "gone").length;
  if (!need) return true;
  const un = items.filter(isUnmatched).length;
  return un / need <= NOT_LISTED_TRUST_MAX_UNMATCHED;
}
