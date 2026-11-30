// ทะเบียนตัวนัดส่ง (พร้อมส่ง) ต่อแหล่งออเดอร์ (platform_orders.source) — ต้องตรงกับ ARRANGE_SOURCES (enabled) ใน lib/ship-arrange
// 2026-11-30: Shopee + TikTok + Lazada · เพิ่มร้านใหม่: เขียน options (อ่านอย่างเดียว) + ship (นัดจริง) แล้วใส่ที่นี่ + ตั้ง enabled=true — API/หน้าจอไม่ต้องแก้
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ArrangeChoice, ArrangeGroup, ArrangeResult } from "@/lib/ship-arrange";
import { shopeeArrangeOptions, shopeeArrangeShip, type ArrangeOrderRow } from "../../shopee/ship-arrange";
import { tiktokArrangeOptions, tiktokArrangeShip } from "../../tiktok-shop/ship-arrange";
import { lazadaArrangeOptions, lazadaArrangeShip } from "../../lazada/ship-arrange";
import { lazadaToInternal, shopeeToInternal, tiktokToInternal, type PlatformOrderStatus } from "@/lib/platform-order-status";

export type { ArrangeOrderRow };
export type ArrangeAdapter = {
  options: (admin: SupabaseClient, rows: ArrangeOrderRow[], userId: string | null) => Promise<Pick<ArrangeGroup, "methods" | "error" | "shop" | "note">>;
  ship: (admin: SupabaseClient, rows: ArrangeOrderRow[], choice: ArrangeChoice, userId: string | null) => Promise<ArrangeResult[]>;
  /** สถานะบนร้านหลังนัดสำเร็จ (ระบบดึงออเดอร์รอบถัดไปจะยืนยันเอง) */
  arrangedStatus: string;
  toInternal: (code: string | null) => PlatformOrderStatus | null;
};

export const ARRANGE_ADAPTERS: Record<string, ArrangeAdapter> = {
  shopee_api: { options: shopeeArrangeOptions, ship: shopeeArrangeShip, arrangedStatus: "PROCESSED", toInternal: shopeeToInternal },
  tiktok_api: { options: tiktokArrangeOptions, ship: tiktokArrangeShip, arrangedStatus: "AWAITING_COLLECTION", toInternal: tiktokToInternal },
  lazada_api: { options: lazadaArrangeOptions, ship: lazadaArrangeShip, arrangedStatus: "ready_to_ship", toInternal: lazadaToInternal },
};
