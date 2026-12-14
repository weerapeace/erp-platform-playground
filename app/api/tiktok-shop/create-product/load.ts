/**
 * ตัวโหลดของ "สร้างฉบับร่างบน TikTok" (ไม่ใช่ route · import ได้) — สินค้า + SKU + ร่าง TikTok + ช่องของหมวด/แบรนด์ (ดึงสด · แคช 10 นาที) → แผน
 * กฎประกอบ = lib/tiktok-create-plan (pure + เทสต์) · ใช้ทั้ง GET (ดูก่อนส่ง) และ POST (สร้างจริง) — ต้องเหมือนกันเสมอ (แบบเดียวกับ Lazada)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadListingContexts } from "@/lib/product-listing-context";
import { loadFieldHistoryValues } from "@/lib/field-history";
import { LIVE_LISTING_OR } from "@/lib/platform-listing-health";
import { loadShopBrandSetting, resolveShopBrand } from "@/lib/shop-brand-names";
import { resolveShopAccount, type ShopAccount } from "@/lib/shop-host-brand";
import { ttsErrorText, ttsGetBrands, ttsShopWarehouseId } from "@/lib/tiktok-shop";
import { planTiktokCreate, ttsCategoryIdOf, type TtsAttrDef, type TtsCreatePreview, type TtsCreateSku } from "@/lib/tiktok-create-plan";
import { loadDescriptionImageKeys } from "@/lib/description-images";
import { attrRulesOf, listingAttrDefaultsKey } from "@/lib/listing-attr-defaults";
import type { TtsAttrField, TtsCategoryRules } from "@/lib/tiktok-attrs";
import { getPlatformId, ttsCategoryMeta, ttsTokenOrReason } from "../shared";
import { memoQuery } from "@/lib/server-memo";

type Row = Record<string, unknown>;
const numOrNull = (v: unknown): number | null => { const n = Number(v); return v == null || v === "" || !Number.isFinite(n) || n <= 0 ? null : n; };
const str = (v: unknown) => (v == null ? "" : String(v)).trim();

// แคชในเครื่อง 10 นาที (ช่องของหมวด/แบรนด์เปลี่ยนไม่บ่อย · กันยิง TikTok ทุกครั้งที่เปิดหน้าดูก่อนส่ง)
const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; val: unknown }>();
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.val as T;
  const val = await fn();
  cache.set(key, { at: Date.now(), val });
  return val;
}

export type TtsLastAttempt = { status: string | null; at: string | null; error: string | null; product_id: string | null };

export type TtsCreateLoad =
  | { ok: false; status: number; error: string }
  | {
      ok: true; preview: TtsCreatePreview; payload: Record<string, unknown>; blockers: string[];
      /** ครั้งล่าสุดที่กดลง (จากร่าง) — โชว์ในหน้าดูก่อนส่ง ว่าเกิดอะไรขึ้น */
      lastAttempt: TtsLastAttempt | null;
      platformId: string;
      /** แบรนด์เจ้าของบัญชีร้าน (ขายผ่านร้านของแบรนด์อื่นได้ · lib/shop-host-brand) · productBrandId = แบรนด์ของสินค้า */
      brandId: string | null; productBrandId: string | null; shopAccount: ShopAccount; token: { accessToken: string; cipher: string } | null;
    };

export async function loadTiktokCreate(admin: SupabaseClient, parentId: string, userId: string | null): Promise<TtsCreateLoad> {
  const platformId = await getPlatformId(admin, "tiktok");
  if (!platformId) return { ok: false, status: 400, error: "ยังไม่มีแพลตฟอร์ม TikTok" };
  const [items, { data: skus }, { data: onShop }] = await Promise.all([
    loadListingContexts(admin, [parentId], platformId),
    admin.from("skus_v2").select("id, code, color_th, color, color_platform_th, list_price, fake_price, cover_image_r2_key, attribute_values, is_active, sale_ok").eq("parent_sku_id", parentId).order("code"),
    // 🛡️ กันซ้ำ: มีรายการบน TikTok ที่จับคู่สินค้านี้อยู่แล้ว (ไม่นับตัวที่ร้านลบไปแล้ว)
    admin.from("platform_catalog_listings").select("external_product_id").eq("platform_id", platformId).eq("matched_parent_sku_id", parentId).or(LIVE_LISTING_OR).limit(1),
  ]);
  const it = items[0];
  if (!it) return { ok: false, status: 400, error: "ไม่พบสินค้า" };
  const [{ data: pRow }, descHist, nameThHist, namePfHist, descMainHist, descImgs] = await Promise.all([
    admin.from("parent_skus_v2").select("brand_id, description, platform_description, weight_g, warranty, size_length_cm, size_thickness_cm, size_height_cm").eq("id", parentId).maybeSingle(),
    loadFieldHistoryValues(admin, "parent_skus_v2", parentId, "platform_description"),   // ร่างที่ตรงค่าเก่า = สำเนา (lib/listing-description)
    loadFieldHistoryValues(admin, "parent_skus_v2", parentId, "name_th"),               // ชื่อเก่า = สำเนา (lib/listing-title)
    loadFieldHistoryValues(admin, "parent_skus_v2", parentId, "name_platform"),
    loadFieldHistoryValues(admin, "parent_skus_v2", parentId, "description"),            // รายละเอียดสินค้าเวอร์ชันเก่า = สำเนา (BSAC008)
    // รูป Description ของ Parent SKU → ต่อท้ายรายละเอียดบน TikTok (เจ้าของบอก 2026-12-07 "รูปรายละเอียดไม่ลง")
    loadDescriptionImageKeys(admin, [parentId]).then((m) => m[parentId] ?? [], (e) => { console.warn("[tiktok create] desc images", (e as Error).message); return [] as string[]; }),
  ]);
  const pr = (pRow ?? {}) as Row;
  const productBrandId = str(pr.brand_id) || null;
  // บัญชีร้าน = แบรนด์ตัวเอง หรือร้านของแบรนด์อื่นที่ตั้งไว้ (หน้าแบรนด์ "ขายผ่านร้านของแบรนด์" · เจ้าของสั่ง 2026-12-14)
  const shopAccount = await resolveShopAccount(admin, { productBrandId, shop: "tiktok", platformId });
  const brandId = shopAccount.brand_id;
  // ค่าเริ่มต้นช่องคุณลักษณะของร้าน (ป๊อป "ค่าเริ่มต้นของร้าน" · lib/listing-attr-defaults) — ยังไม่ตั้ง = null → ของระบบ
  const attrRules = brandId
    // คนเปิดดูเอง = อ่านสด · รอบตรวจอัตโนมัติ (ไม่มีผู้ใช้) = จำ 60 วิ (lib/server-memo)
    ? await (userId
        ? Promise.resolve(admin.from("ui_config").select("value").eq("key", listingAttrDefaultsKey("tiktok", brandId)).maybeSingle())
        : memoQuery<Row>(`ui_config:${listingAttrDefaultsKey("tiktok", brandId)}`, 60_000, () => admin.from("ui_config").select("value").eq("key", listingAttrDefaultsKey("tiktok", brandId)).maybeSingle())
      ).then((r) => attrRulesOf((r.data as Row | null)?.value), () => null)
    : null;
  // ชื่อที่ใช้ค้นแบรนด์บน TikTok = ของกลาง lib/shop-brand-names (ตั้งค่าต่อแบรนด์ → ชื่อ ERP ตัดวงเล็บ) · แบรนด์ใน ERP ไม่เปลี่ยน
  const bInfo = await loadShopBrandSetting(admin, { shop: "tiktok", brandId: productBrandId }).catch(() => null);
  const bChoice = bInfo ? resolveShopBrand({ shop: "tiktok", erpName: bInfo.erpName, setting: bInfo.setting }) : null;
  const brandName = bChoice && !bChoice.noBrand ? bChoice.name : null;
  const d = it.draft as Row | null;
  const draft = d ? {
    title: d.title == null ? null : String(d.title), description: d.description == null ? null : String(d.description),
    category_path: d.category_path == null ? null : String(d.category_path),
    image_keys: Array.isArray(d.image_keys) ? (d.image_keys as string[]) : null,
    extra: (d.extra && typeof d.extra === "object" ? d.extra : {}) as Record<string, unknown>,
    platform_product_id: d.platform_product_id == null ? null : String(d.platform_product_id),
  } : null;
  const categoryId = ttsCategoryIdOf(str(draft?.category_path) || it.platformCategory);

  // กุญแจร้าน (ผูกกับแบรนด์) → ช่องของหมวด + แบรนด์บน TikTok
  const blockers: string[] = [];
  let token: { accessToken: string; cipher: string } | null = null;
  let attrDefs: TtsAttrDef[] | null = null;
  let attrFields: TtsAttrField[] | null = null;
  let rules: TtsCategoryRules | null = null;
  let brand: { id: string; name: string } | null = null;
  let brandNote: string | null = null;
  let warehouseId: string | null | undefined = undefined;
  if (!brandId) blockers.push("สินค้ายังไม่มีแบรนด์ (กุญแจ TikTok ผูกกับแบรนด์)");
  else {
    const tok = await ttsTokenOrReason(admin, brandId, platformId, userId);
    if (!tok.ok) blockers.push(shopAccount.via_host ? `ร้านของ ${shopAccount.brand_name ?? "แบรนด์ที่ตั้งไว้"} เชื่อม TikTok ไม่ได้: ${tok.reason}` : `แบรนด์นี้ยังเชื่อม TikTok ไม่ได้: ${tok.reason} · ถ้าขายในร้านของแบรนด์อื่น ตั้ง "ขายผ่านร้านของแบรนด์" ที่หน้าแบรนด์`);
    else if (!tok.meta.shops?.[0]?.cipher) blockers.push("ยังไม่รู้รหัสร้าน TikTok — กด ตรวจการเชื่อมต่อ ที่บัญชีแพลตฟอร์มก่อน");
    else {
      token = { accessToken: tok.accessToken, cipher: tok.meta.shops[0].cipher };
      const t = token;
      // คลังของร้าน (TikTok บังคับ inventory แม้เป็นร่าง) — อ่านจากสินค้าที่มีอยู่ · แคช 10 นาที
      try { warehouseId = await cached(`wh:${t.cipher}`, () => ttsShopWarehouseId(t.accessToken, t.cipher)); }
      catch (e) { warehouseId = null; console.warn(`[tiktok create] หาคลังของร้านไม่ได้: ${ttsErrorText(e)}`); }
      if (categoryId) {
        // ช่องคุณลักษณะ (มีตัวเลือก) + กติกาของหมวด — ของกลางใน ../shared (แคช 10 นาที · ใช้ร่วมกับลิ้นชัก)
        const meta = await ttsCategoryMeta(t.accessToken, t.cipher, categoryId);
        attrFields = meta.fields; rules = meta.rules;
        attrDefs = meta.fields ? meta.fields.map((f) => ({ id: f.id, name: f.name, type: "PRODUCT_PROPERTY", required: f.required })) : null;
        if (meta.error) console.warn(`[tiktok create] ${meta.error}`);
      }
      if (brandName) {
        try {
          const list = await cached(`brands:${brandName}:${categoryId ?? ""}`, () => ttsGetBrands(t.accessToken, t.cipher, { brandName, categoryId }));
          const same = list.find((b) => b.name.toLowerCase() === brandName.toLowerCase());
          if (same && same.authorized !== "UNAUTHORIZED" && same.available !== "UNAVAILABLE") brand = { id: same.id, name: same.name };
          else if (same) brandNote = `แบรนด์ "${same.name}" บน TikTok ร้านยังใช้ในหมวดนี้ไม่ได้ — ไม่ใส่แบรนด์ (ตั้งใน Seller Center ได้)`;
          else brandNote = `ไม่พบแบรนด์ "${brandName}" ในรายชื่อแบรนด์ของร้านบน TikTok — ไม่ใส่แบรนด์`;
        } catch (e) { brandNote = `หาแบรนด์บน TikTok ไม่ได้ (${ttsErrorText(e)}) — ไม่ใส่แบรนด์`; }
      }
    }
  }
  const p = it.parent;
  const exOnShop = ((onShop ?? []) as Row[])[0];
  const { preview, payload } = planTiktokCreate({
    parent: {
      id: parentId, code: str(p.code), name_th: str(p.name_th) || null, name_platform: str(p.name_platform) || null,
      description: pr.description == null ? null : String(pr.description), platform_description: pr.platform_description == null ? null : String(pr.platform_description), platform_description_history: descHist, description_history: descMainHist, name_history: [...nameThHist, ...namePfHist],
      weight_g: pr.weight_g == null ? null : Number(pr.weight_g), box: { l: p.box_length, w: p.box_width, h: p.box_height },
      desc_image_keys: descImgs,
      warranty: pr.warranty == null ? null : String(pr.warranty), size: { l: numOrNull(pr.size_length_cm), w: numOrNull(pr.size_thickness_cm), h: numOrNull(pr.size_height_cm) },
    },
    skus: ((skus ?? []) as Row[]).map((s): TtsCreateSku => ({
      id: str(s.id), code: str(s.code), color_th: (s.color_th as string) ?? null, color: (s.color as string) ?? null, color_platform_th: (s.color_platform_th as string) ?? null,
      list_price: s.list_price == null ? null : Number(s.list_price), fake_price: s.fake_price == null ? null : Number(s.fake_price),
      cover_image_r2_key: (s.cover_image_r2_key as string) ?? null, attribute_values: (s.attribute_values as Record<string, unknown>) ?? null,
      is_active: s.is_active !== false, sale_ok: s.sale_ok == null ? null : s.sale_ok !== false,
    })),
    draft, mappedCategory: it.platformCategory || null,
    galleryKeys: it.images.map((x) => x.key), galleryCoreCount: it.images.filter((x) => !/^(สี |SKU )/.test(x.source)).length, attrDefs, attrFields, rules, attrRules, brand, brandNote, warehouseId,
    onShop: exOnShop ? str(exOnShop.external_product_id) : null,
  });
  if (preview.on_shop) blockers.push(`มีบน TikTok แล้ว (#${preview.on_shop}) — ไม่สร้างซ้ำ`);
  const lastAttempt: TtsLastAttempt | null = d && (d.last_sync_status || d.platform_product_id)
    ? { status: str(d.last_sync_status) || null, at: str(d.last_synced_at) || null, error: str(d.last_error) || null, product_id: str(d.platform_product_id) || null }
    : null;
  return { ok: true, preview, payload, blockers, platformId, brandId, productBrandId, shopAccount, token, lastAttempt };
}
