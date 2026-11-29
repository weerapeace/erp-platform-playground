/**
 * ผู้ช่วยสั่งงาน × Platform — สรุป "สินค้านี้ลงร้านไหนแล้ว" (pure · ใช้ได้ทั้งหน้าเว็บและเซิร์ฟเวอร์)
 * ข้อมูลเข้า = คำตอบ GET /api/product-platforms?parent_sku_id= (= loadListingContext ฝั่งเซิร์ฟเวอร์)
 * กฎแบ่งร้าน = shopStatusOf (lib/platform-visibility) — แท็บแพลตฟอร์ม · ปุ่มไมค์ · LINE ใช้กฎเดียวกัน
 */
import { hasCreatePreview } from "@/lib/platform-create-registry";
import { shopStatusOf, type ShopStatus, type ShopStatusInput } from "@/lib/platform-visibility";

export type VoiceShopInfo = ShopStatus & {
  parent: { id: string; code: string; name: string | null; brandId: string | null };
  /** ร้านที่ยังไม่ลง และระบบลงให้ได้ (มีตัวสร้างสินค้า) */
  addable: { code: string; name: string }[];
};

export type ShopContextLike = Partial<ShopStatusInput> & { parent?: { code?: string; name_th?: string; name_platform?: string; brand_id?: string | null } | null };

export function shopInfoFromContext(parentId: string, ctx: ShopContextLike, fallback: { code: string; name: string | null }): VoiceShopInfo {
  const st = shopStatusOf({
    platforms: ctx.platforms ?? [], drafts: ctx.drafts ?? {}, accounts: ctx.accounts ?? {},
    matchedListings: ctx.matchedListings ?? {}, hiddenPlatformCodes: ctx.hiddenPlatformCodes ?? [],
  });
  return {
    ...st,
    parent: { id: parentId, code: ctx.parent?.code || fallback.code, name: ctx.parent?.name_th || ctx.parent?.name_platform || fallback.name, brandId: ctx.parent?.brand_id ?? null },
    addable: st.notListed.filter((p) => hasCreatePreview(p.code)),
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[\s._\-]/g, "");
/** ชื่อร้านที่พูด → ร้านในรายการ (ชื่อหรือรหัสมีคำนี้) · ไม่เจอ = null */
export function matchShop<T extends { code: string; name: string }>(target: string, list: T[]): T | null {
  const t = norm(target);
  if (!t) return null;
  return list.find((p) => norm(p.code) === t || norm(p.name) === t)
    ?? list.find((p) => norm(p.name).includes(t) || t.includes(norm(p.name)) || norm(p.code).includes(t) || t.includes(norm(p.code)))
    ?? null;
}
