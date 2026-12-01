/**
 * ดึง + เก็บรายการโปรโมชั่น Shopee (ของกลาง · server เท่านั้น) — ใช้ที่ /api/cron/marketing-promos + ปุ่ม "ดึงตอนนี้" (แท็บโปรโมชั่น / ศูนย์โปรโมชันทุกร้าน)
 * เจ้าของเลือก 2026-11-25 (แผนการตลาด รอบ 6 ข้อ 1) · ขยาย 2026-12-01: Bundle · Add-on + สินค้า/ราคาโปรของโปรลดราคา+แฟลชเซลที่ยังไม่จบ (lib/promo-center-server รวมทุกร้าน)
 * ที่เก็บ marketing_promotions + marketing_promotion_items · ⚠️ อ่านจากร้านอย่างเดียว ไม่สร้าง/แก้โปร
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { shopeeErrorText } from "@/lib/shopee";
import {
  shopeeAddOnDeals, shopeeBundleDeals, shopeeDiscountItems, shopeeDiscounts, shopeeFlashSaleItems, shopeeFlashSales, shopeeVouchers,
  type PromoItemRow, type PromoRow,
} from "@/lib/shopee-promos";
import { promoPhase } from "@/lib/promo-center";
import { getPlatformId, shopeeTokenOrReason } from "@/app/api/shopee/shared";
import { shopeeConnectedBrandIds } from "@/app/api/shopee/orders-sync";

type Admin = ReturnType<typeof supabaseAdmin>;
export type PromoSyncResult = { platform: string; brand_id: string; ok: boolean; saved?: number; items?: number; errors?: string[]; need_scope?: boolean };

/** บันทึกโปร (upsert ตาม platform+kind+promo_id · ไม่ทับช่อง notified) */
export async function savePromoRows(admin: Admin, platform: string, brandId: string, accountId: string, rows: PromoRow[], errors: string[]): Promise<number> {
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const payload = rows.filter((r) => { const k = `${r.kind}|${r.promo_id}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ ...r, platform, brand_id: brandId, account_id: accountId, updated_at: now }));
  let saved = 0;
  for (let i = 0; i < payload.length; i += 500) {
    const { error } = await admin.from("marketing_promotions").upsert(payload.slice(i, i + 500), { onConflict: "platform,kind,promo_id" });
    if (error) { errors.push(error.message); break; }
    saved += Math.min(500, payload.length - i);
  }
  return saved;
}

/** แทนที่สินค้าของโปร 1 ตัว (ลบของเดิม → ใส่ใหม่) + จดเวลาที่ดึงสินค้า */
export async function replacePromoItems(admin: Admin, platform: string, kind: string, promoId: string, items: PromoItemRow[]): Promise<string | null> {
  const now = new Date().toISOString();
  const del = await admin.from("marketing_promotion_items").delete().eq("platform", platform).eq("kind", kind).eq("promo_id", promoId);
  if (del.error) return del.error.message;
  const seen = new Set<string>();
  const rows = items.filter((i) => { const k = `${i.item_id}|${i.model_id}`; if (!i.item_id || seen.has(k)) return false; seen.add(k); return true; })
    .map((i) => ({ ...i, platform, kind, promo_id: promoId, updated_at: now }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("marketing_promotion_items").insert(rows.slice(i, i + 500));
    if (error) return error.message;
  }
  await admin.from("marketing_promotions").update({ items_synced_at: now }).eq("platform", platform).eq("kind", kind).eq("promo_id", promoId);
  return null;
}

/** ดึงสินค้าของโปรตั้งราคาที่ยังไม่จบได้กี่ตัวต่อรอบ (กันหมดเวลา) */
const ITEM_PROMOS_MAX = 40;

export async function syncShopeePromos(admin: Admin, opts: { deadline: number }): Promise<PromoSyncResult[]> {
  const spId = await getPlatformId(admin, "shopee");
  if (!spId) return [];
  const out: PromoSyncResult[] = [];
  for (const brandId of await shopeeConnectedBrandIds(admin, spId)) {
    if (Date.now() > opts.deadline) { out.push({ platform: "shopee", brand_id: brandId, ok: false, errors: ["หมดเวลารอบนี้"] }); continue; }
    const tok = await shopeeTokenOrReason(admin, brandId, spId, null);
    if (!tok.ok) { out.push({ platform: "shopee", brand_id: brandId, ok: false, errors: [tok.reason] }); continue; }
    const rows: PromoRow[] = [];
    const errors: string[] = [];
    const parts = [["โค้ดส่วนลด", shopeeVouchers], ["โปรลดราคา", shopeeDiscounts], ["แฟลชเซล", shopeeFlashSales], ["Bundle Deal", shopeeBundleDeals], ["Add-on Deal", shopeeAddOnDeals]] as const;
    const got = await Promise.all(parts.map(async ([label, fn]) => { try { return await fn(tok); } catch (e) { errors.push(`${label}: ${shopeeErrorText(e)}`); return []; } }));
    for (const g of got) rows.push(...g);
    const saved = await savePromoRows(admin, "shopee", brandId, String(tok.shopId), rows, errors);

    // ── สินค้า + ราคาโปร: เฉพาะโปรลดราคา/แฟลชเซลที่ยังไม่จบ (ใกล้เริ่มก่อน) ──
    const live = rows.filter((r) => (r.kind === "discount" || r.kind === "flash_sale") && ["ongoing", "upcoming"].includes(promoPhase(r)) && !(r.kind === "flash_sale" && (r.item_count ?? 0) === 0))
      .sort((a, b) => Date.parse(a.start_at ?? "") - Date.parse(b.start_at ?? "")).slice(0, ITEM_PROMOS_MAX);
    let items = 0;
    for (let i = 0; i < live.length; i += 4) {
      if (Date.now() > opts.deadline) { errors.push("ดึงสินค้าในโปรไม่ครบ (หมดเวลารอบนี้) — กดดึงอีกครั้งได้"); break; }
      await Promise.all(live.slice(i, i + 4).map(async (p) => {
        try {
          const its = p.kind === "discount" ? await shopeeDiscountItems(tok, p.promo_id) : await shopeeFlashSaleItems(tok, p.promo_id);
          const err = await replacePromoItems(admin, "shopee", p.kind, p.promo_id, its);
          if (err) errors.push(err); else items += its.length;
        } catch (e) { errors.push(`สินค้าในโปร ${p.promo_id}: ${shopeeErrorText(e)}`); }
      }));
    }
    out.push({ platform: "shopee", brand_id: brandId, ok: errors.length < 3, saved, items, ...(errors.length ? { errors } : {}) });
  }
  return out;
}
