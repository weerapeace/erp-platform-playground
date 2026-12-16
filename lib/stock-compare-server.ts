/**
 * เทียบยอดกับโปรแกรมเดิม (หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 4) — อ่านอย่างเดียว ไม่ต้องใช้รหัส/API key
 *   Louis Montini = Zort · IG International = BigSeller → อัปโหลดไฟล์ Export (รหัส + ยอด) → เทียบกับคลังออนไลน์ในระบบ
 *   หา SKU: รหัสตรง (ไม่สนตัวพิมพ์/ช่องว่าง) → คู่รหัสที่หน้าซิงค์สต๊อก BigSeller เคยจับไว้ (platform='bigseller')
 *   สรุปล่าสุดต่อโปรแกรม = ui_config stock_compare_last (เช็กลิสต์ก่อนย้ายระบบใช้ % ตรง)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
export const COMPARE_KEY = "stock_compare_last";
export const COMPARE_TOOLS = ["zort", "bigseller"] as const;
export type CompareTool = (typeof COMPARE_TOOLS)[number];

export type CompareRow = { code: string; sku_id: string | null; sku_code: string | null; erp: number | null; ext: number; diff: number | null; status: "same" | "diff" | "no_sku" };
export type CompareSummary = { tool: CompareTool; at: string; by: string | null; file: string | null; total: number; same: number; diff: number; no_sku: number; pct_same: number };

/**
 * หา SKU จากรหัสในไฟล์โปรแกรมเดิม (ใช้ร่วม: เทียบยอด + ตั้งสต๊อกกลางเติมจากไฟล์ · lib/stock-migration-server)
 *   รหัสตรง (ไม่สนตัวพิมพ์/ช่องว่าง · SKU ที่ใช้อยู่ชนะ) → คู่รหัสที่หน้าซิงค์สต๊อก BigSeller เคยจับไว้
 *   key ของแผนที่ = รหัสตัวพิมพ์ใหญ่ (trim)
 */
export async function resolveExternalCodes(admin: Admin, codes: string[]) {
  const orig = new Map<string, string>();
  for (const c of codes) { const code = String(c ?? "").trim(); if (code && !orig.has(code.toUpperCase())) orig.set(code.toUpperCase(), code); }
  const keys = [...orig.keys()];
  const byCode = new Map<string, { id: string; code: string }>();
  for (const c of chunks(keys, 300)) {
    const variants = [...new Set(c.flatMap((k) => [k, orig.get(k)!]))];
    const { data } = await admin.from("skus_v2").select("id, code, is_active").in("code", variants);
    for (const s of (data ?? []) as { id: string; code: string; is_active: boolean | null }[]) { const k = s.code.trim().toUpperCase(); if (!byCode.has(k) || s.is_active !== false) byCode.set(k, s); }
  }
  // คู่รหัสจากหน้าซิงค์สต๊อก BigSeller (รหัสในโปรแกรมเดิม → SKU)
  const viaMap = new Map<string, string>();
  const missing = keys.filter((k) => !byCode.has(k));
  for (const c of chunks(missing, 200)) {
    const variants = [...new Set(c.flatMap((k) => [k, orig.get(k)!]))];
    const { data } = await admin.from("marketplace_sku_mappings").select("marketplace_sku, sku_id").eq("platform", "bigseller").in("marketplace_sku", variants).not("sku_id", "is", null);
    for (const m of (data ?? []) as { marketplace_sku: string; sku_id: string }[]) viaMap.set(m.marketplace_sku.trim().toUpperCase(), m.sku_id);
  }
  const idCode = new Map<string, string>();
  for (const c of chunks([...new Set(viaMap.values())], 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("id", c); for (const s of (data ?? []) as { id: string; code: string }[]) idCode.set(s.id, s.code); }
  /** รหัสในไฟล์ → SKU (หรือ null) */
  const skuOf = (code: string): { id: string; code: string | null } | null => {
    const k = String(code ?? "").trim().toUpperCase();
    const s = byCode.get(k); if (s) return s;
    const id = viaMap.get(k); return id ? { id, code: idCode.get(id) ?? null } : null;
  };
  return { byCode, viaMap, idCode, skuOf };
}

export async function compareExternal(admin: Admin, opts: { tool: CompareTool; rows: { code: string; qty: number }[]; file?: string | null; actor: { name: string | null } }): Promise<{ rows: CompareRow[]; summary: CompareSummary }> {
  // รวมรหัสซ้ำในไฟล์ (หลายคลังในโปรแกรมเดิม = รวมยอด)
  const ext = new Map<string, { code: string; qty: number }>();
  for (const r of opts.rows) {
    const code = String(r.code ?? "").trim(); if (!code) continue;
    const k = code.toUpperCase();
    const cur = ext.get(k);
    ext.set(k, { code: cur?.code ?? code, qty: (cur?.qty ?? 0) + (Number(r.qty) || 0) });
  }
  const keys = [...ext.keys()];
  const { byCode, viaMap, idCode } = await resolveExternalCodes(admin, keys.map((k) => ext.get(k)!.code));
  const mappedIds = [...new Set(viaMap.values())];
  // ยอดคลังออนไลน์
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const whId = (wh as { id?: string } | null)?.id;
  const skuIds = [...new Set([...byCode.values()].map((s) => s.id).concat(mappedIds))];
  const bal = new Map<string, number>();
  if (whId) for (const c of chunks(skuIds, 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) bal.set(b.product_id, Number(b.qty_on_hand) || 0);
  }
  const rows: CompareRow[] = keys.map((k): CompareRow => {
    const e = ext.get(k)!;
    const s = byCode.get(k); const mid = s ? null : viaMap.get(k);
    const id = s?.id ?? mid ?? null;
    if (!id) return { code: e.code, sku_id: null, sku_code: null, erp: null, ext: e.qty, diff: null, status: "no_sku" };
    const erp = bal.get(id) ?? 0;
    return { code: e.code, sku_id: id, sku_code: s?.code ?? idCode.get(id) ?? null, erp, ext: e.qty, diff: erp - e.qty, status: erp === e.qty ? "same" : "diff" };
  }).sort((a, b) => (a.status === b.status ? Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0) : a.status === "diff" ? -1 : b.status === "diff" ? 1 : a.status === "no_sku" ? 1 : -1));
  const same = rows.filter((r) => r.status === "same").length, diff = rows.filter((r) => r.status === "diff").length, noSku = rows.filter((r) => r.status === "no_sku").length;
  const summary: CompareSummary = { tool: opts.tool, at: new Date().toISOString(), by: opts.actor.name, file: opts.file ?? null, total: rows.length, same, diff, no_sku: noSku, pct_same: rows.length ? Math.round((same / rows.length) * 1000) / 10 : 0 };
  const { data: prev } = await admin.from("ui_config").select("value").eq("key", COMPARE_KEY).maybeSingle();
  const all = { ...(((prev as { value?: Record<string, CompareSummary> } | null)?.value) ?? {}), [opts.tool]: summary };
  await admin.from("ui_config").upsert({ key: COMPARE_KEY, value: all, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return { rows, summary };
}

export async function loadCompareSummaries(admin: Admin): Promise<Partial<Record<CompareTool, CompareSummary>>> {
  const { data } = await admin.from("ui_config").select("value").eq("key", COMPARE_KEY).maybeSingle();
  return ((data as { value?: Partial<Record<CompareTool, CompareSummary>> } | null)?.value) ?? {};
}
