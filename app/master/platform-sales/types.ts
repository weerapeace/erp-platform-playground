// ชนิดข้อมูลของหน้า /master/platform-sales (ตรงกับ API /api/platform-sales/report)
import type { DailyTotal, PlatformSales } from "@/lib/platform-sales/server";
import type { ProductRow, TagSettings } from "@/lib/platform-sales/products";

export type Summary = PlatformSales["summary"];
export type Report = {
  month: string;
  date: string | null;
  today: string;
  /** จำนวนวันของช่วงที่ดู (ใช้คิดความเร็วขาย) */
  days: number;
  loaded_at: string;
  platforms: { id: string; code: string; name_th: string }[];
  brands: { id: string; name: string }[];
  summary: Summary;
  by_platform: PlatformSales["by_platform"];
  /** วันเดียว: ยอดวันก่อนหน้า */
  prev: { orders: number; qty: number; amount: number } | null;
  /** เทียบเดือนก่อนช่วงวันเดียวกัน */
  compare: { label: string; from: string; to: string; orders: number; qty: number; amount: number; returned_amount: number } | null;
  by_shop: PlatformSales["by_shop"];
  daily: DailyTotal[];
  prev_daily: DailyTotal[];
  rows: ProductRow[];
  tag_settings: TagSettings;
};

/** แถวในตาราง (ProductRow + ค่าที่หน้าคำนวณ) */
export type TableRow = ProductRow & {
  children?: ProductRow[];
  /** % เปลี่ยนยอด ฿ เทียบเดือนก่อน */
  pct: number | null;
  ret_rate: number | null;
  stock: number | null;
  tags: import("@/lib/platform-sales/products").SalesTag[];
  badges: { promo: boolean; tasks: number; banner: boolean } | null;
} & Record<string, unknown>;
