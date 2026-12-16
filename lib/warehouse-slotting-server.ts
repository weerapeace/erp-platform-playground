/**
 * ตัวแนะนำการเก็บ — ฝั่ง server: นับ "หยิบกี่ครั้งใน 90 วัน" ต่อ SKU (กติกา lib/warehouse-slotting · คู่มือ docs/warehouse-layout-3d.md)
 *   ขาย = บรรทัดสินค้าในออเดอร์ที่นับเป็นยอดขาย (loadPlatformOrders / loadOrderItems / countsAsSale — ตัวเดียวกับรายงานสินค้าจมทุน lib/dead-stock-server)
 *   เบิก = ความเคลื่อนไหวสต็อกที่ออกจากคลัง (out / transfer) ไม่นับรายการย้อน/นับสต็อก/ปรับยอด
 *   ไม่มีเงินในผลลัพธ์ · จำผลไว้ 10 นาที (อ่านออเดอร์ 90 วันหนักพอสมควร)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadOrderItems, loadPlatformOrders } from "@/lib/platform-sales-load";
import { countsAsSale } from "@/lib/platform-order-status";
import { bkkYmd, shiftYmd } from "@/lib/platform-dashboard-calc";
import { cleanSpeedSettings, SPEED_DAYS, SPEED_SETTINGS_KEY, type SkuPicks, type SpeedSettings } from "@/lib/warehouse-slotting";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const num = (v: unknown) => Number(v) || 0;
/** รายการที่ไม่ใช่การใช้ของจริง (ย้อน / นับสต็อก / ปรับยอด) */
const NOT_USE = /undo|count|adjust/i;

let cache: { at: number; map: Map<string, SkuPicks> } | null = null;
const TTL = 10 * 60_000;

async function computePicks(admin: Admin, now: number): Promise<Map<string, SkuPicks>> {
  const today = bkkYmd(now) ?? new Date(now).toISOString().slice(0, 10);
  const fromYmd = shiftYmd(today, -(SPEED_DAYS - 1));
  const since = new Date(now - SPEED_DAYS * 86_400_000).toISOString();
  const [orders, moves] = await Promise.all([
    loadPlatformOrders(admin, { fromYmd }),
    fetchAllPages<{ product_id: string | null; qty: number | null; reference_type: string | null }>((a, b) =>
      admin.from("erp_playground_stock_movements").select("product_id, qty, reference_type")
        .gte("created_at", since).not("from_warehouse_id", "is", null).in("movement_type", ["out", "transfer"])
        .order("id", { ascending: true }).range(a, b), { strict: true }),
  ]);
  const sales = orders.filter(countsAsSale);
  const items = await loadOrderItems(admin, sales.map((o) => o.id));
  const map = new Map<string, SkuPicks>();
  const get = (id: string) => { let p = map.get(id); if (!p) { p = { sale_lines: 0, sale_qty: 0, use_moves: 0, use_qty: 0 }; map.set(id, p); } return p; };
  // บรรทัดที่ยังไม่จับคู่ → หาด้วยรหัสตรงตัว
  const codes = [...new Set(items.filter((i) => !i.matched_sku_id && i.sku_code).map((i) => i.sku_code!.trim().toUpperCase()))];
  const byCode = new Map<string, string>();
  for (let i = 0; i < codes.length; i += 300) {
    const { data } = await admin.from("skus_v2").select("id, code").in("code", codes.slice(i, i + 300));
    for (const s of (data ?? []) as { id: string; code: string }[]) byCode.set(s.code.trim().toUpperCase(), s.id);
  }
  for (const it of items) {
    const id = it.matched_sku_id ?? (it.sku_code ? byCode.get(it.sku_code.trim().toUpperCase()) : undefined);
    if (!id) continue;
    const p = get(id); p.sale_lines++; p.sale_qty += num(it.qty);
  }
  for (const m of moves) {
    if (!m.product_id || (m.reference_type && NOT_USE.test(m.reference_type))) continue;
    const p = get(m.product_id); p.use_moves++; p.use_qty += Math.abs(num(m.qty));
  }
  return map;
}

/** ยอดหยิบของ SKU ที่ขอ (ไม่มีความเคลื่อนไหว = ไม่ส่ง → ฝั่งหน้าเว็บถือว่า "ไม่ขยับ") */
export async function loadSkuPicks(admin: Admin, ids: readonly string[], now = Date.now()): Promise<Record<string, SkuPicks>> {
  if (!cache || now - cache.at > TTL) cache = { at: now, map: await computePicks(admin, now) };
  const out: Record<string, SkuPicks> = {};
  for (const id of ids) { const p = cache.map.get(id); if (p) out[id] = { ...p, sale_qty: Math.round(p.sale_qty * 100) / 100, use_qty: Math.round(p.use_qty * 100) / 100 }; }
  return out;
}

export async function loadSpeedSettings(admin: Admin): Promise<SpeedSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", SPEED_SETTINGS_KEY).maybeSingle();
  return cleanSpeedSettings((data as { value?: unknown } | null)?.value ?? null);
}
export async function saveSpeedSettings(admin: Admin, s: SpeedSettings): Promise<void> {
  const { error } = await admin.from("ui_config").upsert({ key: SPEED_SETTINGS_KEY, value: cleanSpeedSettings(s), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}
