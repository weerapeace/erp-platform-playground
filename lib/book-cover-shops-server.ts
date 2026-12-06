/**
 * 🛒 ร้านหาปกของผู้ใช้ (ฝั่งเซิร์ฟเวอร์) — ส่วนเสริม Chrome อ่าน/ตั้ง ลำดับ + เปิด/ปิด ชุดเดียวกับป๊อป "เติมปกเอง"
 * ค่าอยู่ใน user_ui_prefs key "book_cover_shops" (useUserPref เก็บเป็น { v: CoverShopPref }) · ยังไม่ตั้ง = ค่าเริ่มต้น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { COVER_SHOP_PREF_KEY, coverShopPrefOf, parseCoverShopPref, resolveCoverShops, type CoverShop } from "@/lib/book-cover-shops";

/** ทุกร้าน (ทั้งเปิด/ปิด ตามลำดับ) */
export async function loadUserCoverShops(admin: SupabaseClient, userId: string): Promise<{ shops: CoverShop[]; custom: boolean }> {
  const { data } = await admin.from("user_ui_prefs").select("value").eq("user_id", userId).eq("key", COVER_SHOP_PREF_KEY).maybeSingle();
  const pref = parseCoverShopPref((data as { value?: { v?: unknown } } | null)?.value?.v);
  return { shops: resolveCoverShops(pref), custom: !!pref };
}

/** เรียงใหม่ + เปิด/ปิด จากส่วนเสริม · items = [{id, off}] ตามลำดับใหม่ · ร้านที่ไม่ได้ส่งมา (ชื่อ/ลิงก์ตั้งใน ERP) ต่อท้ายเหมือนเดิม */
export function applyShopOrder(current: CoverShop[], items: { id?: unknown; off?: unknown }[]): CoverShop[] {
  const byId = new Map(current.map((s) => [s.id, s]));
  const out: CoverShop[] = [];
  for (const it of items.slice(0, 20)) {
    const s = byId.get(String(it?.id ?? ""));
    if (!s) continue;
    byId.delete(s.id);
    const { off: _old, ...rest } = s;
    out.push(it.off === true ? { ...rest, off: true } : rest);
  }
  return [...out, ...byId.values()];
}

export async function saveUserCoverShopOrder(admin: SupabaseClient, userId: string, items: { id?: unknown; off?: unknown }[]): Promise<{ shops: CoverShop[]; error: string | null }> {
  const { shops } = await loadUserCoverShops(admin, userId);
  const next = applyShopOrder(shops, items);
  const { error } = await admin.from("user_ui_prefs").upsert(
    { user_id: userId, key: COVER_SHOP_PREF_KEY, value: { v: coverShopPrefOf(next) }, updated_at: new Date().toISOString() },
    { onConflict: "user_id,key" },
  );
  return { shops: next, error: error ? "บันทึกค่าตั้งร้านไม่สำเร็จ" : null };
}
