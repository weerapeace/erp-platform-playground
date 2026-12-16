/**
 * โหมดทดลองนับ — ฝั่งเซิร์ฟเวอร์ (⚠️ server เท่านั้น · ใช้ supabaseAdmin)
 *   isTrialCount / trialBlocked  ทางไหนที่สร้าง SKU จริง/เขียน skus_v2 จากรอบนับ → เช็กก่อน (รอบทดลองห้าม)
 *   trialHealthOf                 รายงานสุขภาพระบบของรอบทดลอง (lib/stock-count-trial.trialHealth)
 * กติกา pure อยู่ lib/stock-count-trial.ts
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadWarehouseBins } from "@/lib/stock-count-round-server";
import type { RoundLine, SkippedBin } from "@/lib/stock-count-round";
import { trialHealth, type TrialHealth, type TrialLog } from "@/lib/stock-count-trial";

type Admin = ReturnType<typeof supabaseAdmin>;

export const TRIAL_BLOCK_MSG = "รอบนี้เป็นรอบทดลอง — สร้าง/แก้สินค้าจริงไม่ได้ (กด \"เปลี่ยนเป็นรอบจริง\" ก่อน)";

export async function isTrialCount(admin: Admin, countId: string | null | undefined): Promise<boolean> {
  if (!countId) return false;
  const { data } = await admin.from("erp_stock_counts").select("is_trial").eq("id", String(countId)).maybeSingle();
  return !!(data as { is_trial?: boolean } | null)?.is_trial;
}

/** สินค้าใหม่ (NEW-xxxx) อยู่ในรอบทดลองไหม */
export async function isTrialNewItem(admin: Admin, newItemId: string | null | undefined): Promise<boolean> {
  if (!newItemId) return false;
  const { data } = await admin.from("erp_stock_count_new_items").select("count_id").eq("id", String(newItemId)).maybeSingle();
  return isTrialCount(admin, (data as { count_id?: string | null } | null)?.count_id ?? null);
}

/** รายการรอบทดลอง (id) — ใช้ตัดออกจากรายงาน/สถานะผังคลัง */
export async function trialCountIds(admin: Admin): Promise<Set<string>> {
  const { data } = await admin.from("erp_stock_counts").select("id").eq("is_trial", true).limit(1000);
  return new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
}

const LINE_COLS = "product_id, new_item_id, product_sku, product_name, system_qty, counted_qty, location_code, counted_by, counted_at, damaged_qty, sample_qty";

export async function trialHealthOf(admin: Admin, countId: string): Promise<{ health: TrialHealth; session: Record<string, unknown> } | null> {
  const { data: s } = await admin.from("erp_stock_counts").select("id, count_no, status, warehouse_id, is_trial, trial_log, skipped_locations, parts, created_at, trial_converted_at").eq("id", countId).maybeSingle();
  if (!s) return null;
  const c = s as { warehouse_id: string | null; trial_log: TrialLog | null; skipped_locations: SkippedBin[] | null; parts: { holders?: string[]; cancelled_at?: string | null }[] | null };
  const [lines, { count: newItems }] = await Promise.all([
    fetchAllPages<RoundLine>((from, to) => admin.from("erp_stock_count_lines").select(LINE_COLS).eq("count_id", countId).order("id").range(from, to), { strict: true }),
    admin.from("erp_stock_count_new_items").select("id", { count: "exact", head: true }).eq("count_id", countId).is("deleted_at", null),
  ]);
  const bins = c.warehouse_id ? (await loadWarehouseBins(admin, [c.warehouse_id])).get(c.warehouse_id) ?? [] : [];
  const ids = [...new Set(lines.filter((l) => l.product_id && (l.counted_qty != null || Number(l.damaged_qty ?? 0) > 0 || Number(l.sample_qty ?? 0) > 0)).map((l) => l.product_id as string))];
  const barcodes = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from("skus_v2").select("id, barcode").in("id", ids.slice(i, i + 200));
    for (const r of (data ?? []) as { id: string; barcode: string | null }[]) barcodes.set(r.id, r.barcode);
  }
  const health = trialHealth({ log: c.trial_log, lines, newItems: newItems ?? 0, skipped: c.skipped_locations, layoutBins: bins.length ? bins : null, barcodes });
  const { trial_log: _log, ...session } = s as Record<string, unknown>;
  void _log;
  return { health, session };
}
