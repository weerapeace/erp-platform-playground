/**
 * 🖨 ข้อมูลที่หน้า กำไร-ขาดทุนร้านออนไลน์ ส่งไปหน้าพิมพ์ (/print/platform-profit) ทาง localStorage
 * แยกไฟล์เล็ก ให้หน้ารายงาน import ได้โดยไม่ลากตัวสร้างใบพิมพ์ไปด้วย · ตัวสร้างใบ = lib/platform-profit-print
 */
export type ProfitPrintMode = "order" | "day" | "shop";
export type ProfitPrintRow = {
  /** วันที่ (ต่อวัน/ต่อออเดอร์) · ชื่อร้าน · เลขออเดอร์ · สินค้า */
  date?: string | null; shop?: string | null; no?: string | null; items?: string | null;
  orders?: number | null; sales: number;
  ded: number | null; dedEst: boolean;
  /** null = ไม่มีสิทธิ์ดู / ยังไม่มีต้นทุน */
  cost: number | null; costEst: boolean; pack: number | null;
  profit: number | null; margin: number | null;
  /** ต่อออเดอร์: สาเหตุขาดทุน · ต่อวัน/ร้าน: ความครอบคลุม */
  note?: string | null;
};
export type ProfitPrintPayload = {
  mode: ProfitPrintMode; scope: string; restricted: boolean; at: number;
  rows: ProfitPrintRow[];
  total: { orders: number; sales: number; ded: number; cost: number | null; pack: number | null; profit: number | null; profitOrders: number | null; margin: number | null };
};
export const PROFIT_PRINT_STORE = "erp.profitPrint.";
export const PROFIT_PRINT_MODE_LABEL: Record<ProfitPrintMode, string> = { order: "ต่อออเดอร์", day: "ต่อวัน", shop: "ต่อร้าน" };
