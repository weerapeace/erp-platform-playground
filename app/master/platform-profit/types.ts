/** ชนิดข้อมูลที่หน้า /master/platform-profit ได้จาก /api/platform-profit (ใช้ร่วม page · fee-tab · agg-breakdown) */
import type { DedCat, FeeState, PackRule, ProfitAgg } from "@/lib/order-profit-calc";
import type { FeeRates } from "@/lib/parent-prices";

export type Cat = { key: DedCat; label: string; color: string };
export type OrderRow = {
  id: string; no: string | null; ordered_at: string | null; date: string | null; platform: string; platform_name: string; icon_key: string | null; shop: string; brand_id: string | null;
  items: string; lines: number; unmatched: number; image: string | null; qty: number;
  sales: number; ded: Record<DedCat, number> | null; dedTotal: number | null; feeSrc: "real" | "estimate" | "none" | "zero"; feeRate: number | null; payout: number | null;
  feeState?: FeeState; otherSplit?: { priceDiff: number; unexplained: number } | null;
  cost: number | null; costSrc: "real" | "estimate" | "partial" | "none" | null; pack: number | null; profit: number | null; margin: number | null; reasons: string[];
};
type CostKeys = "cost" | "costReal" | "costEst" | "costMissing" | "pack" | "profit" | "profitOrders" | "profitSales" | "margin" | "loss";
export type Agg = Omit<ProfitAgg, CostKeys> & { [K in CostKeys]: number | null };
export type ShopAgg = Agg & { label: string; platform: string; icon_key: string | null; brand_id: string | null };
export type PlatformOpt = { id: string; code: string; name_th: string; icon_key?: string | null };
export type Resp = {
  range: { from: string; to: string; maxDays: number }; cats: Cat[];
  filters: { platforms: PlatformOpt[]; brands: { id: string; name: string }[] };
  total: Agg | null; shops: ShopAgg[]; days: Agg[]; orders: OrderRow[]; truncated: boolean; orderCount: number;
  missing: import("./missing-cost-panel").MissingSku[] | null; unmatched: { lines: number; sales: number };
  settings: { packRules: PackRule[]; feeRates: FeeRates };
  /** เวลาที่ดึงค่าธรรมเนียมจากร้านล่าสุด · tiktokFinance: true = มีสิทธิ์การเงินแล้ว · false = ยังไม่มี · null = ยังไม่เชื่อม TikTok */
  feeAt?: string | null; tiktokFinance?: boolean | null;
  restricted: boolean; error: string | null;
};
/** ตัวกรองแท็บต่อออเดอร์ที่มาจากการกดตัวเลขในแท็บค่าธรรมเนียม */
export type OrderPick = { platform: string; kind: DedCat | "priceDiff" | "unexplained" | "estimate" | "pending" | "none" | "all"; label: string };

export const baht = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
export const num = (n: number) => Math.round(n).toLocaleString("th-TH");
export const bahtShort = (n: number) => (Math.abs(n) >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(2)}M` : Math.abs(n) >= 10_000 ? `฿${(n / 1_000).toFixed(1)}K` : baht(n));
export const pct = (n: number | null | undefined, d = 0) => (n == null || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(d)}%`);
export const thDateTime = (iso: string | null | undefined) => {
  if (!iso) return null;
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
};

/** แถวนี้เข้ากับตัวกรองจากแท็บค่าธรรมเนียมไหม */
export function orderMatchesPick(o: OrderRow, p: OrderPick): boolean {
  if (o.platform !== p.platform) return false;
  switch (p.kind) {
    case "all": return true;
    case "estimate": return o.feeSrc === "estimate";
    case "pending": return o.feeState === "pending" || o.feeState === "partial";
    case "none": return o.feeSrc === "none";
    case "priceDiff": return o.feeSrc === "real" && Math.abs(o.otherSplit?.priceDiff ?? 0) >= 0.01;
    case "unexplained": return o.feeSrc === "real" && Math.abs(o.otherSplit ? o.otherSplit.unexplained : (o.ded?.other ?? 0)) >= 0.01;
    default: return o.feeSrc === "real" && Math.abs(o.ded?.[p.kind] ?? 0) >= 0.01;
  }
}
