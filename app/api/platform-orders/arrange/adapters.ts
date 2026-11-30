// ทะเบียนตัวนัดส่ง (พร้อมส่ง) ต่อแหล่งออเดอร์ (platform_orders.source) — ต้องตรงกับ ARRANGE_SOURCES (enabled) ใน lib/ship-arrange
// เพิ่ม TikTok/Lazada: เขียน options (อ่านอย่างเดียว) + ship (นัดจริง) แล้วใส่ที่นี่ + ตั้ง enabled=true — API/หน้าจอไม่ต้องแก้
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ArrangeChoice, ArrangeGroup, ArrangeResult } from "@/lib/ship-arrange";
import { shopeeArrangeOptions, shopeeArrangeShip, type ArrangeOrderRow } from "../../shopee/ship-arrange";
import { shopeeToInternal, type PlatformOrderStatus } from "@/lib/platform-order-status";

export type { ArrangeOrderRow };
export type ArrangeAdapter = {
  options: (admin: SupabaseClient, rows: ArrangeOrderRow[], userId: string | null) => Promise<Pick<ArrangeGroup, "methods" | "error" | "shop">>;
  ship: (admin: SupabaseClient, rows: ArrangeOrderRow[], choice: ArrangeChoice, userId: string | null) => Promise<ArrangeResult[]>;
  /** สถานะบนร้านหลังนัดสำเร็จ (ระบบดึงออเดอร์รอบถัดไปจะยืนยันเอง) */
  arrangedStatus: string;
  toInternal: (code: string | null) => PlatformOrderStatus | null;
};

export const ARRANGE_ADAPTERS: Record<string, ArrangeAdapter> = {
  shopee_api: { options: shopeeArrangeOptions, ship: shopeeArrangeShip, arrangedStatus: "PROCESSED", toInternal: shopeeToInternal },
};
