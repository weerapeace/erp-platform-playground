/**
 * แผนส่งยอดสต็อกขึ้นร้าน (ข้อ 4+5 รอบซิงก์ · เจ้าของเลือก 2026-11-30) — กติกาล้วน (เทสต์ lib/__tests__/online-stock-sync.test.ts)
 *
 * ยอดที่จะส่ง = คลังออนไลน์ในระบบ (WH-ONLINE) − รอส่ง − เผื่อ (ต่อร้าน) · ไม่ติดลบ
 *   รุ่นที่ตั้ง "ยอดลอย" (สินค้าสั่งผลิต) = ส่งยอดลอยนั้นแทน (ไม่ขึ้นหมด)
 * ⚠️ กันพัง:
 *   - SKU ที่ยังไม่มียอดในระบบ (ไม่เคยนับ) = ไม่ส่ง (ส่งไปจะกลายเป็น 0 ทั้งร้าน ขายไม่ได้)
 *   - รหัสที่ยังไม่จับคู่ / ตั้งไม่ต้องจับคู่ = ไม่ส่ง
 *   - หลายรหัสบนร้านชี้ SKU เดียว (เช่น ไซซ์ S/M/L ของสีเดียว) = ติดป้าย "แชร์ยอด" — ส่งยอดเต็มทุกรหัส (ขายรวมกันอาจเกิน) ให้เจ้าของตัดสินใจ
 *   - โหมดของร้าน: off ไม่ทำอะไร · dry_run คิดแผนให้ดูอย่างเดียว · live ส่งจริง (เปิดได้เมื่อปิดซิงก์ใน BigSeller แล้ว + เจ้าของอนุญาต)
 */
import { ONLINE_STOCK_SHOPS, type StockShop } from "@/lib/online-stock";

export const SYNC_MODES = ["off", "dry_run", "live"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];
export const SYNC_MODE_LABEL: Record<SyncMode, string> = { off: "ปิด", dry_run: "ทดลอง", live: "ส่งจริง" };
export const isSyncMode = (m: unknown): m is SyncMode => (SYNC_MODES as readonly string[]).includes(String(m));

export type SyncChannel = { id: string; brand_id: string; shop: StockShop; label: string; mode: SyncMode; buffer_qty: number };

export type PlanStatus = "up" | "down" | "same" | "skip_no_erp" | "skip_unmatched" | "skip_ignored";
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  up: "เพิ่มขึ้น", down: "ลดลง", same: "เท่าเดิม",
  skip_no_erp: "ไม่ส่ง: ยังไม่มียอดในระบบ", skip_unmatched: "ไม่ส่ง: ยังไม่จับคู่", skip_ignored: "ไม่ส่ง: ตั้งไม่ต้องจับคู่",
};

export type PlanInputCode = { shop: StockShop; code: string; brand_id: string | null; stock: number | null; sku_id: string | null; via: "mapping" | "code" | "ignored" | "none"; listing_ids?: string[] };
export type PlanInputSku = { sku_id: string; code: string; parent_id: string | null; erp: number | null; pending: number };
export type FloatRules = { parents: Record<string, number> };

export type PlanLine = {
  shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; sku_code: string | null;
  shop_now: number | null; erp: number | null; pending: number; buffer: number;
  send: number | null; floating: boolean; shared: number; status: PlanStatus;
  /** รายการบนร้านที่มีรหัสนี้ (ตอนส่งจริงต้องส่งทุกรายการ) */
  listing_ids?: string[];
};

const toInt = (n: number) => Math.max(0, Math.floor(n));

export function buildSyncPlan(
  codes: PlanInputCode[], skus: Map<string, PlanInputSku>, channel: Pick<SyncChannel, "brand_id" | "shop" | "buffer_qty">, floats: FloatRules,
): PlanLine[] {
  const mine = codes.filter((c) => c.shop === channel.shop && c.brand_id === channel.brand_id);
  const sharedCount = new Map<string, number>();
  for (const c of mine) if (c.sku_id) sharedCount.set(c.sku_id, (sharedCount.get(c.sku_id) ?? 0) + 1);
  const buffer = toInt(channel.buffer_qty || 0);
  return mine.map((c): PlanLine => {
    const sku = c.sku_id ? skus.get(c.sku_id) : undefined;
    const base = { listing_ids: c.listing_ids ?? [], shop: c.shop, code: c.code, brand_id: c.brand_id, sku_id: c.sku_id, sku_code: sku?.code ?? null, shop_now: c.stock, erp: sku?.erp ?? null, pending: sku?.pending ?? 0, buffer, floating: false, shared: c.sku_id ? sharedCount.get(c.sku_id) ?? 1 : 0 };
    if (c.via === "ignored") return { ...base, send: null, status: "skip_ignored" };
    if (!c.sku_id || !sku) return { ...base, send: null, status: "skip_unmatched" };
    const fl = sku.parent_id != null ? floats.parents[sku.parent_id] : undefined;
    let send: number;
    if (fl != null) send = toInt(fl);
    else if (sku.erp == null) return { ...base, send: null, status: "skip_no_erp" };
    else send = toInt(sku.erp - sku.pending - buffer);
    const now = c.stock;
    const status: PlanStatus = now == null || send > now ? "up" : send < now ? "down" : "same";
    return { ...base, send, floating: fl != null, status };
  });
}

export type PlanSummary = { total: number; up: number; down: number; same: number; to_zero: number; skip_no_erp: number; skip_unmatched: number; skip_ignored: number; shared: number; floating: number };
export function summarizePlan(lines: PlanLine[]): PlanSummary {
  const s: PlanSummary = { total: lines.length, up: 0, down: 0, same: 0, to_zero: 0, skip_no_erp: 0, skip_unmatched: 0, skip_ignored: 0, shared: 0, floating: 0 };
  for (const l of lines) {
    s[l.status]++;
    if (l.send === 0 && (l.shop_now ?? 0) > 0) s.to_zero++;
    if (l.shared > 1) s.shared++;
    if (l.floating) s.floating++;
  }
  return s;
}

/** รายการที่จะส่งจริง (เปลี่ยน + ส่งได้) */
export const linesToSend = (lines: PlanLine[]) => lines.filter((l) => l.send != null && (l.status === "up" || l.status === "down"));

// ───────── ยอดลอยรายรุ่น (ui_config) ─────────
export const FLOAT_RULES_KEY = "online_stock_float_rules";
export const FLOAT_MAX = 9999;
export function normalizeFloatRules(raw: unknown): FloatRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const p = o.parents && typeof o.parents === "object" && !Array.isArray(o.parents) ? o.parents as Record<string, unknown> : {};
  const parents: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) { const n = Math.floor(Number(v)); if (k && Number.isFinite(n) && n >= 0 && n <= FLOAT_MAX) parents[k] = n; }
  return { parents };
}
export function setParentFloat(rules: FloatRules, parentId: string, qty: number | null): FloatRules {
  const parents = { ...rules.parents };
  if (qty == null || !Number.isFinite(qty) || qty < 0) delete parents[parentId]; else parents[parentId] = Math.min(FLOAT_MAX, Math.floor(qty));
  return { parents };
}

export const isSyncShop = (s: string): s is StockShop => (ONLINE_STOCK_SHOPS as readonly string[]).includes(s);
