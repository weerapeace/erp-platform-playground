/**
 * 🛒 ร้านหาปกของผู้ใช้ (ฝั่งเซิร์ฟเวอร์) — ส่วนเสริม Chrome อ่านลำดับ + เปิด/ปิด ชุดเดียวกับป๊อป "เติมปกเอง"
 * ค่าอยู่ใน user_ui_prefs key "book_cover_shops" (useUserPref เก็บเป็น { v: CoverShopPref }) · ยังไม่ตั้ง = ค่าเริ่มต้น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { COVER_SHOP_PREF_KEY, enabledCoverShops, parseCoverShopPref, resolveCoverShops, type CoverShop } from "@/lib/book-cover-shops";

export async function loadUserCoverShops(admin: SupabaseClient, userId: string): Promise<{ shops: CoverShop[]; custom: boolean }> {
  const { data } = await admin.from("user_ui_prefs").select("value").eq("user_id", userId).eq("key", COVER_SHOP_PREF_KEY).maybeSingle();
  const pref = parseCoverShopPref((data as { value?: { v?: unknown } } | null)?.value?.v);
  return { shops: enabledCoverShops(resolveCoverShops(pref)), custom: !!pref };
}
