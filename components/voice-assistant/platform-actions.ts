"use client";

/**
 * ผู้ช่วยเสียง × Platform (ชั้น 3) — อ่านสถานะ "สินค้านี้ลงร้านไหนแล้ว" ด้วย API + กฎเดียวกับแท็บแพลตฟอร์มของ Parent SKU
 *   GET /api/product-platforms?parent_sku_id= (สิทธิ์ products.platforms.view) → shopInfoFromContext (lib/voice-shop-info · LINE ใช้ตัวเดียวกัน)
 * ไม่ส่งอะไรขึ้นร้าน — แค่เตรียมค่าให้ตัวช่วยลงสินค้าของเดิม (AddToPlatformWizard) คนกดลงเอง
 */
import { apiFetch } from "@/lib/api";
import { shopInfoFromContext, type ShopContextLike, type VoiceShopInfo } from "@/lib/voice-shop-info";

export { matchShop, type VoiceShopInfo } from "@/lib/voice-shop-info";

export async function loadShopInfo(parentId: string, fallback: { code: string; name: string | null }): Promise<VoiceShopInfo> {
  const r = await apiFetch(`/api/product-platforms?parent_sku_id=${encodeURIComponent(parentId)}`);
  const j = (await r.json().catch(() => ({}))) as ShopContextLike & { error?: string };
  if (!r.ok || j.error) throw new Error(j.error || "โหลดสถานะร้านไม่สำเร็จ");
  return shopInfoFromContext(parentId, j, fallback);
}
