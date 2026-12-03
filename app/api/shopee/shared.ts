// ของใช้ร่วมของ Shopee Open Platform (แยกจาก route.ts — route ต้อง export แค่ handler)
// ใช้ state / baseUrl / getPlatformId ตัวเดียวกับ Lazada + TikTok (ไม่สร้างชุดใหม่) · สุขภาพกุญแจใช้กติกาเดียวกับ Lazada
import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret } from "@/lib/secret-box";
import { lazConnHealth } from "@/lib/lazada";
import {
  shopeeConfigured, shopeeEnv, shopeeErrorText, shopeeRefreshToken, shopeeReconnectBy, shopeeTokenTimes, shopeeGetItemBaseInfo, shopeeGetModelList, shopeeModelsToSlim,
  shopeeIsRateLimit, shopeeGetItemLimit, shopeeItemToCatalogItem, shopeeUploadImage, type ShopeeEnv, type ShopeeToken, type ShopeeSlimModel, type ShopeeSlimTier,
} from "@/lib/shopee";
import { publicImageUrl } from "@/lib/line-shopping-server";
import { shopeeLimitsOf, shopeeListingView, type ShopeeListingView } from "@/lib/shopee-listing-edit";
import { isGoneStatus } from "@/lib/platform-listing-health";
import { baseUrl } from "../lazada/shared";
export { baseUrl, buildState, parseState, getPlatformId } from "../lazada/shared";

/** ที่ Shopee พากลับหลังร้านกดอนุญาต — โดเมนต้องตรงกับ Redirect URL Domain ในหน้าแอป · state พา brand_id (เข้ารหัส) */
export function shopeeRedirectUri(state: string): string { return `${baseUrl()}/api/shopee/callback?state=${encodeURIComponent(state)}`; }

export type ShopeeConnMeta = {
  stage?: string;                  // connected | disconnected
  env?: ShopeeEnv;                 // ชุดกุญแจตอนเชื่อม (live / sandbox) — เปลี่ยนชุดใน Vercel แล้วต้องเชื่อมใหม่
  shop_id?: string; shop_name?: string | null; region?: string | null; shop_status?: string | null;
  refresh_token?: string;          // เข้ารหัส (enc:v1:) — ใช้ได้ครั้งเดียว
  expires_at?: number;             // access_token หมด (4 ชม.)
  rt_expires_at?: number;          // ตัวต่ออายุหมด (30 วัน — ต่อเองทุกวัน)
  auth_expires_at?: number | null; // สิทธิ์ที่ร้านให้หมด (≤365 วัน) — ต้องกดเชื่อมใหม่
  refresh_expires_at?: number;     // = ตัวที่หมดก่อนในสองตัวบน (ใช้กับ lazConnHealth + ศูนย์แบรนด์)
  connected_at?: string; refreshed_at?: string;
};

/** เติม refresh_expires_at ให้ตรงกับวันที่ต้องเชื่อมใหม่จริง */
export function withReconnectBy(meta: ShopeeConnMeta): ShopeeConnMeta {
  return { ...meta, refresh_expires_at: shopeeReconnectBy(meta) };
}

export type ShopeeConn = { meta: ShopeeConnMeta; accessToken: string | null; refreshToken: string | null; refreshEnc: string | null };

// อ่าน connection (แบรนด์ × shopee) → meta + กุญแจ (ถอดรหัส) + ตัวต่ออายุแบบเข้ารหัส (ใช้กันต่ออายุชนกัน)
export async function loadShopeeConn(admin: SupabaseClient, brandId: string, platformId: string): Promise<ShopeeConn | null> {
  const { data } = await admin.from("platform_credentials").select("api_key, meta").eq("brand_id", brandId).eq("platform_id", platformId).maybeSingle();
  if (!data) return null;
  const row = data as { api_key: string | null; meta: ShopeeConnMeta | null };
  const meta = row.meta ?? {};
  const accessToken = row.api_key ? await decryptSecret(row.api_key).catch(() => null) : null;
  const refreshToken = meta.refresh_token ? await decryptSecret(meta.refresh_token).catch(() => null) : null;
  return { meta, accessToken, refreshToken, refreshEnc: meta.refresh_token ?? null };
}

// เก็บ connection (กุญแจเข้ารหัสทั้งคู่) — ทับทั้งแถว ใช้ตอนเชื่อม/ตัดการเชื่อม/อัปเดตข้อมูลร้าน
export async function saveShopeeConn(admin: SupabaseClient, brandId: string, platformId: string, accessToken: string | null, refreshToken: string | null, meta: ShopeeConnMeta, userId: string | null): Promise<void> {
  const api_key = accessToken ? await encryptSecret(accessToken) : null;
  const metaOut: ShopeeConnMeta = withReconnectBy({ ...meta });
  metaOut.refresh_token = refreshToken ? await encryptSecret(refreshToken) : undefined;
  const { error } = await admin.from("platform_credentials").upsert(
    { brand_id: brandId, platform_id: platformId, api_key, meta: metaOut, updated_by: userId, updated_at: new Date().toISOString() },
    { onConflict: "brand_id,platform_id" },
  );
  if (error) throw new Error(`บันทึกการเชื่อมต่อไม่สำเร็จ: ${error.message}`);
}

/** อัปเดตข้อมูลร้านใน meta โดยไม่แตะกุญแจ (ไม่เข้ารหัสใหม่ — กันทับตัวต่ออายุที่อีกงานเพิ่งเก็บ) */
export async function patchShopeeMeta(admin: SupabaseClient, brandId: string, platformId: string, patch: Partial<ShopeeConnMeta>): Promise<void> {
  const cur = await loadShopeeConn(admin, brandId, platformId);
  if (!cur) return;
  const meta = withReconnectBy({ ...cur.meta, ...patch, refresh_token: cur.meta.refresh_token });
  await admin.from("platform_credentials").update({ meta, updated_at: new Date().toISOString() })
    .eq("brand_id", brandId).eq("platform_id", platformId).eq("meta->>refresh_token", cur.refreshEnc ?? "");
}

/** สถานะกุญแจ (none / connected / expiring ≤7 วัน / expired) — กติกาเดียวกับ Lazada/TikTok · วันหมด = refresh_expires_at */
export const shopeeConnHealth = lazConnHealth;

export const SHOPEE_RECONNECT_HINT = "ไปที่ จัดการร้าน/บัญชีแพลตฟอร์ม › Shopee แล้วกด เชื่อมต่อ Shopee ใหม่";

/**
 * ต่ออายุกุญแจ 1 ร้าน แบบกันชน — refresh_token ของ Shopee ใช้ได้ครั้งเดียว
 * ถ้า 2 งานต่ออายุพร้อมกัน (ตัวตั้งเวลา + คนกดปุ่ม) ตัวที่ช้ากว่าจะได้ error → อ่านแถวซ้ำ ถ้าอีกงานเก็บตัวใหม่ไว้แล้วก็ใช้ตัวนั้น
 * เก็บแบบ "อัปเดตเฉพาะถ้าตัวต่ออายุในแถวยังเป็นตัวเดิม" (compare-and-swap) → ไม่ทับตัวที่ใหม่กว่า · ไม่ต้องแก้ฐานข้อมูล
 * คืน access token ที่ใช้ได้ · ไม่ได้ = โยน Error ภาษาคน
 */
export async function refreshShopeeConn(admin: SupabaseClient, brandId: string, platformId: string, conn: ShopeeConn, userId: string | null): Promise<{ accessToken: string; meta: ShopeeConnMeta }> {
  const shopId = conn.meta.shop_id;
  if (!conn.refreshToken || !shopId) throw new Error(`ไม่มีตัวต่ออายุของร้าน — ${SHOPEE_RECONNECT_HINT}`);
  let t: ShopeeToken;
  try {
    t = await shopeeRefreshToken(conn.refreshToken, shopId);
  } catch (e) {
    const fresh = await loadShopeeConn(admin, brandId, platformId);
    if (fresh?.accessToken && fresh.refreshEnc && fresh.refreshEnc !== conn.refreshEnc && (fresh.meta.expires_at ?? 0) > Date.now() + 60_000) {
      return { accessToken: fresh.accessToken, meta: fresh.meta };   // อีกงานต่ออายุไปแล้ว
    }
    throw new Error(shopeeErrorText(e));
  }
  const now = Date.now();
  const meta: ShopeeConnMeta = withReconnectBy({ ...conn.meta, ...shopeeTokenTimes(t, now), refreshed_at: new Date(now).toISOString() });
  const row = { api_key: await encryptSecret(t.access_token), meta: { ...meta, refresh_token: await encryptSecret(t.refresh_token) }, updated_by: userId, updated_at: new Date(now).toISOString() };
  // ได้ตัวต่ออายุใหม่แล้ว ตัวเดิมใช้ไม่ได้อีก → ต้องเก็บให้ได้ (ลองซ้ำ 3 ครั้งถ้าฐานข้อมูลสะดุด)
  for (let i = 0; i < 3; i++) {
    const { data, error } = await admin.from("platform_credentials").update(row)
      .eq("brand_id", brandId).eq("platform_id", platformId).eq("meta->>refresh_token", conn.refreshEnc ?? "").select("brand_id");
    if (!error) {
      if (!(data ?? []).length) console.warn(`[shopee] ต่ออายุร้าน ${shopId} แล้ว แต่แถวถูกอีกงานอัปเดตก่อน — คงตัวในแถวไว้ ใช้กุญแจรอบนี้ต่อ`);
      return { accessToken: t.access_token, meta };
    }
    console.warn(`[shopee] เก็บกุญแจใหม่ไม่สำเร็จ (ครั้งที่ ${i + 1}): ${error.message}`);
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw new Error(`ต่ออายุกับ Shopee ได้แล้ว แต่บันทึกกุญแจใหม่ไม่สำเร็จ — ถ้าใช้ไม่ได้ ${SHOPEE_RECONNECT_HINT}`);
}

/**
 * โหลด access token ที่ใช้งานได้ (ต่ออายุเองถ้าเหลือ < 10 นาที) + shop_id
 * ok=false → reason เป็นภาษาคน ตอบผู้ใช้ได้เลย
 */
export async function shopeeTokenOrReason(admin: SupabaseClient, brandId: string, platformId: string, userId: string | null): Promise<{ ok: true; accessToken: string; shopId: string; meta: ShopeeConnMeta } | { ok: false; reason: string }> {
  if (!shopeeConfigured()) return { ok: false, reason: "ยังไม่ได้ตั้ง SHOPEE_PARTNER_ID / SHOPEE_PARTNER_KEY ในระบบ (Vercel)" };
  const conn = await loadShopeeConn(admin, brandId, platformId);
  if (!conn?.accessToken || conn.meta.stage !== "connected" || !conn.meta.shop_id) return { ok: false, reason: `แบรนด์นี้ยังไม่ได้เชื่อมต่อ Shopee — ${SHOPEE_RECONNECT_HINT}` };
  if (conn.meta.env && conn.meta.env !== shopeeEnv()) return { ok: false, reason: `ชุดกุญแจใน Vercel (${shopeeEnv()}) ไม่ตรงกับตอนเชื่อมร้าน (${conn.meta.env}) — ${SHOPEE_RECONNECT_HINT}` };
  if ((conn.meta.expires_at ?? 0) > Date.now() + 10 * 60_000) return { ok: true, accessToken: conn.accessToken, shopId: conn.meta.shop_id, meta: conn.meta };
  if (shopeeConnHealth(conn.meta).state === "expired" || !conn.refreshToken) return { ok: false, reason: `การเชื่อมต่อ Shopee หมดอายุแล้ว — ${SHOPEE_RECONNECT_HINT}` };
  try {
    const r = await refreshShopeeConn(admin, brandId, platformId, conn, userId);
    return { ok: true, accessToken: r.accessToken, shopId: conn.meta.shop_id, meta: r.meta };
  } catch (e) {
    return { ok: false, reason: `ต่ออายุการเชื่อมต่อ Shopee ไม่สำเร็จ (${(e as Error).message})` };
  }
}

/** ชื่อแบรนด์ (ใช้เทียบกับชื่อร้านจาก Shopee + ข้อความเตือน) */
export async function brandNameOf(admin: SupabaseClient, brandId: string): Promise<string | null> {
  const { data } = await admin.from("brands").select("name").eq("id", brandId).maybeSingle();
  return (data as { name?: string } | null)?.name ?? null;
}

/** ร้าน Shopee เดียวกัน (shop_id) ต่ออยู่กับแบรนด์อื่นแล้วไหม → คืนชื่อแบรนด์นั้น (1 ร้าน = 1 แบรนด์) */
export async function shopeeShopConnectedElsewhere(admin: SupabaseClient, platformId: string, brandId: string, shopId: string): Promise<string | null> {
  const { data } = await admin.from("platform_credentials").select("brand_id, meta").eq("platform_id", platformId).neq("brand_id", brandId);
  const hit = ((data ?? []) as { brand_id: string; meta: ShopeeConnMeta | null }[]).find((r) => r.meta?.stage === "connected" && String(r.meta?.shop_id ?? "") === shopId);
  if (!hit) return null;
  return (await brandNameOf(admin, hit.brand_id)) ?? "อื่น";
}

// ───────── ตัวต่ออายุรายวัน (เรียกจาก /api/cron/lazada-token — ตัวเดียวกับ Lazada · ออฟฟิศ AI โต๊ะเต็ม 20/20 ไม่เพิ่มคนใหม่) ─────────
export type ShopeeRefreshResult = { brand_id: string; shop_id: string | null; result: "refreshed" | "expired" | "failed" | "skipped"; days_left: number | null; error?: string };

/** ต่ออายุทุกร้าน Shopee ที่เชื่อมอยู่ (กันตัวต่ออายุ 30 วันหมดเงียบ) · dry = ดูสถานะอย่างเดียว */
export async function refreshAllShopee(admin: SupabaseClient, opts: { dry: boolean; platformId: string }): Promise<ShopeeRefreshResult[]> {
  const { data: rows } = await admin.from("platform_credentials").select("brand_id").eq("platform_id", opts.platformId);
  const out: ShopeeRefreshResult[] = [];
  for (const r of (rows ?? []) as { brand_id: string }[]) {
    const conn = await loadShopeeConn(admin, r.brand_id, opts.platformId);
    if (!conn || conn.meta.stage !== "connected") continue;
    const shop = conn.meta.shop_id ?? null;
    const h = shopeeConnHealth(conn.meta);
    if (h.state === "expired" || !conn.refreshToken) { out.push({ brand_id: r.brand_id, shop_id: shop, result: "expired", days_left: 0 }); continue; }
    if (opts.dry) { out.push({ brand_id: r.brand_id, shop_id: shop, result: "skipped", days_left: h.days_left }); continue; }
    try {
      const res = await refreshShopeeConn(admin, r.brand_id, opts.platformId, conn, null);
      out.push({ brand_id: r.brand_id, shop_id: shop, result: "refreshed", days_left: shopeeConnHealth(res.meta).days_left });
    } catch (e) {
      out.push({ brand_id: r.brand_id, shop_id: shop, result: "failed", days_left: h.days_left, error: (e as Error).message });
    }
  }
  return out;
}

// ───────── สินค้า 1 ตัวในลิ้นชัก (ดึงสด / แก้ชื่อ-รายละเอียด / เปิดปิดขาย) — ตัวเดียวกันทุก route · ล้อ ../tiktok-shop/shared ─────────
export type ShopeeListingRow = { id: string; platform_id: string; brand_id: string | null; external_product_id: string | null; title: string | null; price: number | null; status: string | null; raw: Record<string, unknown> | null };
export type ShopeeLive = { base: Record<string, unknown>; models: { tiers: ShopeeSlimTier[]; models: ShopeeSlimModel[] } | null };

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** ดึงสินค้าตัวนี้สด: รายละเอียด + ตัวเลือก (ถ้ามี) · โดน 429 = รอแล้วลองใหม่ */
export async function shopeeFetchLive(accessToken: string, shopId: string, itemId: string): Promise<ShopeeLive | null> {
  let last: unknown = null;
  for (const wait of [800, 2000, 0]) {
    try {
      const [base] = await shopeeGetItemBaseInfo(accessToken, shopId, [itemId]);
      if (!base) return null;
      const models = base.has_model === true ? shopeeModelsToSlim(await shopeeGetModelList(accessToken, shopId, itemId)) : null;
      return { base, models };
    } catch (e) { last = e; if (!shopeeIsRateLimit(e) || !wait) break; await sleepMs(wait); }
  }
  throw last;
}

/**
 * โหลดรายการในระบบ + ดึงสินค้าตัวนี้ "สด" จาก Shopee + กุญแจที่ใช้ได้ + ช่วงความยาวของร้าน
 * ok=false → error ภาษาคน + HTTP status ตอบผู้ใช้ได้เลย
 */
export async function loadShopeeListingLive(admin: SupabaseClient, listingId: string, userId: string | null): Promise<
  { ok: true; row: ShopeeListingRow; live: ShopeeLive; view: ShopeeListingView; itemId: string; accessToken: string; shopId: string } | { ok: false; error: string; status: number }
> {
  const { data: l } = await admin.from("platform_catalog_listings")
    .select("id, platform_id, brand_id, external_product_id, title, price, status, raw").eq("id", listingId).maybeSingle();
  const row = l as ShopeeListingRow | null;
  if (!row) return { ok: false, error: "ไม่พบสินค้านี้ (อาจถูกลบไปแล้ว)", status: 404 };
  const { data: pf } = await admin.from("erp_platforms").select("code").eq("id", row.platform_id).maybeSingle();
  if ((pf as { code?: string } | null)?.code !== "shopee") return { ok: false, error: "ใช้ได้เฉพาะสินค้าบน Shopee", status: 400 };
  const itemId = String(row.external_product_id ?? "").trim();
  if (!itemId || !row.brand_id) return { ok: false, error: "รายการนี้ไม่มีรหัสสินค้าบน Shopee", status: 400 };
  const tok = await shopeeTokenOrReason(admin, row.brand_id, row.platform_id, userId);
  if (!tok.ok) return { ok: false, error: tok.reason, status: 400 };
  try {
    const [live, limitRaw] = await Promise.all([shopeeFetchLive(tok.accessToken, tok.shopId, itemId), shopeeGetItemLimit(tok.accessToken, tok.shopId)]);
    if (!live) return { ok: false, error: `ไม่พบสินค้า #${itemId} บน Shopee (อาจถูกลบไปแล้ว)`, status: 404 };
    const view = shopeeListingView(live.base, live.models, shopeeLimitsOf(limitRaw));
    if (!view) return { ok: false, error: "Shopee ส่งข้อมูลสินค้ามาไม่ครบ — ลองใหม่อีกครั้ง", status: 502 };
    return { ok: true, row, live, view, itemId, accessToken: tok.accessToken, shopId: tok.shopId };
  } catch (e) {
    console.warn(`[shopee] ดึงสินค้า #${itemId} ไม่สำเร็จ: ${(e as Error).message}`);
    return { ok: false, error: shopeeErrorText(e), status: 502 };
  }
}

/**
 * อัปเดตสำเนาย่อในระบบจากข้อมูลที่เพิ่งดึง — ตัวแปลงเดียวกับดึงทั้งร้าน (shopeeItemToCatalogItem)
 * เจอบนร้าน = ล้างป้าย "ไม่อยู่บนร้านแล้ว" · ไม่แตะคู่ที่จับไว้ · คืน error หรือ null
 */
export async function saveShopeeSlimCopy(admin: SupabaseClient, row: ShopeeListingRow, live: ShopeeLive): Promise<string | null> {
  const slim = shopeeItemToCatalogItem(live.base, live.models);
  if (!slim) return "ข้อมูลจาก Shopee ไม่ครบ";
  const now = new Date().toISOString();
  const { error } = await admin.from("platform_catalog_listings").update({
    raw: { ...(row.raw ?? {}), ...slim.raw },
    title: slim.title ?? row.title, price: slim.price ?? row.price, status: slim.status ?? (isGoneStatus(row.status) ? null : row.status),
    sku_code: slim.skus[0] ?? null, last_imported_at: now, updated_at: now,
  }).eq("id", row.id);
  return error ? error.message : null;
}

/**
 * ดึงกลับมาเช็กหลังส่งขึ้นร้าน — รอจนเห็นค่าที่ส่ง (isDone) หรือครบ ~9 วิ (รอ 1 / 2 / 3 / 3 วิ)
 * 🐛 ลองจริงครั้งแรก 2026-11-14: Shopee ตอบรับแก้ชื่อ/เปิดขายแล้ว แต่ดึงกลับใน 1–3 วิ ยังเห็นค่าเดิม (ข้อมูลฝั่ง Shopee อัปเดตช้า) → รอนานขึ้น
 * คืนข้อมูลล่าสุดที่ดึงได้ (อาจยังไม่ตรง — route เตือนเอง) · ดึงไม่ได้เลย = null
 */
export async function refetchShopeeLive(accessToken: string, shopId: string, itemId: string, isDone?: (live: ShopeeLive) => boolean): Promise<ShopeeLive | null> {
  let last: ShopeeLive | null = null;
  for (const wait of [1000, 2000, 3000, 3000, 0]) {
    try {
      const l = await shopeeFetchLive(accessToken, shopId, itemId);
      if (l) { last = l; if (!isDone || isDone(l)) return l; }
    } catch (e) { console.warn(`[shopee] ดึงสินค้า #${itemId} กลับมาเช็กไม่ได้: ${shopeeErrorText(e)}`); }
    if (wait) await sleepMs(wait);
  }
  return last;
}

/**
 * ฝากรูปในระบบ 1 รูปกับ Shopee (เฟส 4C · แก้รูปในลิ้นชัก) → image_id + ลิงก์ — ล้อ ttsUploadRef ของ TikTok
 *   "r2:<key>" → JPG พื้นขาว 1500px จาก /api/r2-image (1:1 = &sq=1 · ร้าน 3:4 = &pad=34) · Shopee รับแค่ JPG/PNG ≤10MB
 *   "raw" = รูปในรายละเอียด: ย่อกว้าง 1500px คงสัดส่วนเดิม (ไม่บีบเป็นจัตุรัส — รูปยาวแบบอินโฟกราฟิกจะได้ไม่เล็ก · บั๊กที่เจอ 2026-11-21)
 * โยน Error ข้อความภาษาคน (ผู้เรียกบันทึกประวัติ/หยุดเอง)
 */
/** ชนิดรูปที่ Shopee ไม่รับ แต่แปลงเป็น JPG ให้ได้ */
export const SHOPEE_CONVERT_TYPES = new Set(["image/webp", "image/avif"]);
/** แปลงรูปเป็น JPG พื้นขาว (รูปโปร่งใสไม่กลายเป็นพื้นดำ) · ความกว้างคงเดิม */
async function toShopeeJpeg(input: ArrayBuffer): Promise<ArrayBuffer> {
  const sharp = (await import("sharp")).default;
  const out = await sharp(Buffer.from(input)).flatten({ background: "#ffffff" }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

export async function shopeeUploadRef(ref: string, ratio: "1:1" | "3:4" | "raw" = "1:1"): Promise<{ imageId: string; url: string | null }> {
  const key = ref.startsWith("r2:") ? ref.slice(3) : null;
  if (!key) throw new Error("รูปนี้ไม่ใช่รูปในระบบ");
  const res = await fetch(`${publicImageUrl(key)}&w=1500${ratio === "raw" ? "" : ratio === "3:4" ? "&pad=34" : "&sq=1"}`, { cache: "no-store" });
  const ct = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!res.ok) throw new Error(`โหลดรูปจากระบบไม่ได้ (HTTP ${res.status})`);
  let bytes: ArrayBuffer = await res.arrayBuffer();
  let type = ct;
  // webp/avif (เช่น รูปในรายละเอียดที่อัปเป็น webp · เจอจริง KCPB018 2026-12-03 ข้าม 0/4) → แปลงเป็น JPG พื้นขาวก่อนฝาก (Shopee รับแค่ JPG/PNG)
  if (SHOPEE_CONVERT_TYPES.has(ct)) {
    try { bytes = await toShopeeJpeg(bytes); type = "image/jpeg"; }
    catch { throw new Error(`แปลงรูป ${ct} เป็น JPG ไม่ได้ — ลองเปลี่ยนเป็นรูป JPG/PNG`); }
  }
  if (type !== "image/jpeg" && type !== "image/png") throw new Error(`ไฟล์ชนิด ${ct || "ไม่รู้จัก"} — Shopee รับแค่ JPG/PNG (รูป GIF/วิดีโอใช้ไม่ได้)`);
  if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) throw new Error(`ขนาดรูป ${(bytes.byteLength / 1048576).toFixed(1)}MB ไม่อยู่ในช่วงที่ Shopee รับ (≤ 10MB)`);
  const name = `${key.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") || "image"}.${type === "image/png" ? "png" : "jpg"}`;
  try { return await shopeeUploadImage(bytes, name, type, ratio === "raw" ? undefined : ratio, ratio === "raw" ? "desc" : "normal"); }
  catch (e) { throw new Error(shopeeErrorText(e)); }
}

/**
 * คำเตือนทั่วไปที่ Shopee แนบมากับทุกคำสั่ง (ไม่เกี่ยวกับการแก้ครั้งนั้น) — เก็บในประวัติ แต่ไม่ขึ้นเตือนบนจอ
 * เจอจริง 2026-11-14: "The size chart is a mandatory field for some category. Please update the third-party interface…" (แก้ชื่อ BCG01-03 ผ่านปกติ)
 */
const SHOPEE_GENERIC_WARNINGS = [/size chart is a mandatory field for some category/i];

/** คำตอบของ Shopee หลังเขียน (ตัดคำอธิบายยาวออก) — เก็บในประวัติไว้ดูว่า Shopee ตอบอะไร/เตือนอะไร · show = คำเตือนที่ควรขึ้นบนจอ (ไม่รวมคำเตือนทั่วไป) */
export function shopeeWriteEcho(resp: Record<string, unknown> | null | undefined): { warning: string | null; show: string | null; response: unknown } {
  const r = resp?.response && typeof resp.response === "object" ? { ...(resp.response as Record<string, unknown>) } : null;
  if (r) { delete r.description; delete r.description_info; }
  const w = resp ? String(resp.warning ?? "").trim() : "";
  const json = r ? JSON.stringify(r) : "";
  const generic = !!w && SHOPEE_GENERIC_WARNINGS.some((re) => re.test(w));
  return { warning: w || null, show: w && !generic ? w : null, response: json.length > 1500 ? { preview: `${json.slice(0, 1500)}…` } : r };
}
