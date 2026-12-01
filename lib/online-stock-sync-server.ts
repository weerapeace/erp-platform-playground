/**
 * แผนส่งยอดสต็อกขึ้นร้าน ฝั่ง server (ข้อ 4+5 รอบซิงก์) — อ่านอย่างเดียว ไม่แตะร้าน
 * ใช้: /api/online-stock/sync · กติกา lib/online-stock-sync · ข้อมูลยอด/รหัส = loadOnlineStock (ตัวเดียวกับหน้าสต็อก)
 * ร้าน×แบรนด์ = stock_sync_channels (ตารางกลางเดิม · provider = รหัสร้าน · mode off/dry_run/live)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { ensureChannels } from "@/lib/online-stock-match-server";
import { STOCK_SHOP_LABEL, isStockShop, ONLINE_STOCK_SHOPS, type StockShop } from "@/lib/online-stock";
import {
  buildSyncPlan, summarizePlan, normalizeFloatRules, FLOAT_RULES_KEY, isSyncMode, SHARE_MODE_KEY, shareModeOf,
  EXTERNAL_SYNC_KEY, normalizeExternalSync, liveAllowedFor, type ExternalSync,
  type SyncChannel, type PlanLine, type PlanSummary, type FloatRules, type PlanInputSku,
} from "@/lib/online-stock-sync";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

/** สวิตช์ใหญ่ส่งจริง — ล็อกไว้จนเจ้าของสั่ง (ตั้ง ONLINE_STOCK_LIVE=1) · แต่ละแบรนด์ยังต้องยืนยันว่าปิดซิงก์ใน Zort/BigSeller แล้วด้วย */
export const liveAllowed = () => process.env.ONLINE_STOCK_LIVE === "1";

/** โปรแกรมซิงก์ภายนอกรายแบรนด์ (ui_config online_stock_external_sync) */
export async function loadExternalSync(admin: Admin): Promise<Record<string, ExternalSync>> {
  const { data } = await admin.from("ui_config").select("value").eq("key", EXTERNAL_SYNC_KEY).maybeSingle();
  return normalizeExternalSync((data as { value?: unknown } | null)?.value);
}
/** ส่งจริงของแบรนด์นี้เปิดได้ไหม (สวิตช์ใหญ่ + ปิดซิงก์ภายนอกแล้ว) */
export async function brandLiveAllowed(admin: Admin, brandId: string): Promise<boolean> {
  return liveAllowedFor(liveAllowed(), await loadExternalSync(admin), brandId);
}

export async function loadFloatRules(admin: Admin): Promise<FloatRules> {
  const { data } = await admin.from("ui_config").select("value").eq("key", FLOAT_RULES_KEY).maybeSingle();
  return normalizeFloatRules((data as { value?: unknown } | null)?.value);
}

type ChRow = { id: string; brand_id: string; provider: string; label: string | null; mode: string; buffer_qty: number | string | null; updated_at: string | null };

export async function loadSyncChannels(admin: Admin): Promise<(SyncChannel & { brand_name: string | null; updated_at: string | null })[]> {
  const { data } = await admin.from("stock_sync_channels").select("id, brand_id, provider, label, mode, buffer_qty, updated_at").in("provider", [...ONLINE_STOCK_SHOPS]).eq("is_active", true);
  const rows = (data ?? []) as ChRow[];
  const { data: sm } = await admin.from("ui_config").select("value").eq("key", SHARE_MODE_KEY).maybeSingle();
  const shareRaw = (sm as { value?: unknown } | null)?.value;
  const { data: brands } = rows.length ? await admin.from("brands").select("id, name").in("id", [...new Set(rows.map((r) => r.brand_id))]) : { data: [] };
  const nameOf = new Map(((brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  return rows.filter((r) => isStockShop(r.provider)).map((r) => ({
    id: r.id, brand_id: r.brand_id, shop: r.provider as StockShop, brand_name: nameOf.get(r.brand_id) ?? null,
    label: r.label ?? `${nameOf.get(r.brand_id) ?? "แบรนด์"} · ${STOCK_SHOP_LABEL[r.provider as StockShop]}`,
    mode: isSyncMode(r.mode) ? r.mode : "off", buffer_qty: Number(r.buffer_qty) || 0, updated_at: r.updated_at, share_mode: shareModeOf(shareRaw, r.id),
  })).sort((a, b) => (a.brand_name ?? "").localeCompare(b.brand_name ?? "") || ONLINE_STOCK_SHOPS.indexOf(a.shop) - ONLINE_STOCK_SHOPS.indexOf(b.shop));
}

export type SyncOverview = {
  channels: (SyncChannel & { brand_name: string | null; updated_at: string | null; summary: PlanSummary; live_allowed: boolean })[];
  external: Record<string, ExternalSync>;
  lines: Record<string, PlanLine[]>;
  erp_counted: number;
  generated_at: string;
};

/** แผนทุกร้าน×แบรนด์ (สร้างแถวร้าน×แบรนด์ที่ยังไม่มี = โหมดปิด) */
export async function loadSyncOverview(admin: Admin, opts: { ensure?: boolean } = {}): Promise<SyncOverview> {
  const [stock, floats, external] = await Promise.all([loadOnlineStock(admin), loadFloatRules(admin), loadExternalSync(admin)]);
  const codes = stock.codes ?? [];
  // ร้าน×แบรนด์ที่มีรายการบนร้านแต่ยังไม่มีแถว → สร้าง (โหมดปิด ไม่ส่งอะไร)
  if (opts.ensure !== false) await ensureChannels(admin, [...new Map(codes.filter((c) => c.brand_id).map((c) => [`${c.brand_id}|${c.shop}`, { shop: c.shop, brand_id: c.brand_id! }])).values()]);
  const channels = await loadSyncChannels(admin);
  const skus = new Map<string, PlanInputSku>(stock.rows.map((r) => [r.sku_id, { sku_id: r.sku_id, code: r.code, parent_id: r.parent_id, erp: r.erp, pending: r.pending }]));
  const lines: Record<string, PlanLine[]> = {};
  const out = channels.map((ch) => {
    const plan = buildSyncPlan(codes, skus, ch, floats);
    lines[ch.id] = plan;
    return { ...ch, summary: summarizePlan(plan), live_allowed: liveAllowedFor(liveAllowed(), external, ch.brand_id) };
  });
  return { channels: out, external, lines, erp_counted: stock.rows.filter((r) => r.erp != null).length, generated_at: new Date().toISOString() };
}
