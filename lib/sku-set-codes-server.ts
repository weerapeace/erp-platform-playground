/**
 * 🎁 รหัสร้านที่ผูกกับชุดสินค้า — ลบชุด = ถอด · กู้คืน = ผูกกลับ (เจ้าของเลือก 2026-12-25 ข้อ 3)
 * เขียนผ่านตัวกลาง saveMatches เท่านั้น · รายการออเดอร์เดิมไม่แตะ · แยกไฟล์จาก lib/sku-set-server กัน import วน (online-stock-server เรียก sku-set-server)
 * ต้องเรียกด้วย supabaseAdmin หลังตรวจสิทธิ์แล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveMatches } from "@/lib/online-stock-match-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

export type SetCode = { shop: StockShop; code: string; brand_id: string | null };

export async function loadSetCodes(admin: Admin, setSkuId: string): Promise<SetCode[]> {
  const { data, error } = await admin.from("marketplace_sku_mappings").select("platform, marketplace_sku, brand_id").eq("sku_id", setSkuId).not("channel_id", "is", null).not("is_active", "is", false);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { platform: string; marketplace_sku: string; brand_id: string | null }[]).flatMap((r) => (isStockShop(r.platform) ? [{ shop: r.platform, code: r.marketplace_sku, brand_id: r.brand_id }] : []));
}

export async function unbindSetCodes(admin: Admin, codes: readonly SetCode[]): Promise<void> {
  if (codes.length) await saveMatches(admin, codes.map((c) => ({ ...c, sku_id: null })));
}

/** ผูกกลับเฉพาะรหัสที่ยังว่าง · taken = มีคนจับคู่กับตัวอื่น/ตั้งไม่ต้องจับคู่ไปแล้ว (ไม่ทับ) */
export async function rebindSetCodes(admin: Admin, setSkuId: string, codes: readonly SetCode[]): Promise<{ bound: number; taken: string[] }> {
  const free: SetCode[] = []; const taken: string[] = [];
  for (const c of codes) {
    const { data, error } = await admin.from("marketplace_sku_mappings").select("sku_id, is_active").eq("platform", c.shop).eq("marketplace_sku", c.code).maybeSingle();
    if (error) throw new Error(error.message);
    const cur = data as { sku_id: string | null; is_active: boolean | null } | null;
    if (cur?.sku_id === setSkuId) continue;
    if (cur && (cur.sku_id || cur.is_active === false)) taken.push(`${c.shop}:${c.code}`); else free.push(c);
  }
  if (!free.length) return { bound: 0, taken };
  const r = await saveMatches(admin, free.map((c) => ({ ...c, sku_id: setSkuId, method: "manual" as const })));
  return { bound: r.saved, taken };
}
