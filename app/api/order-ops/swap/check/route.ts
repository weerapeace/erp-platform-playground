/**
 * 🔁 เช็กก่อนบันทึก: ตัวใหม่ที่เลือกไม่ตรงกับใบอื่นของออเดอร์เดียวกันไหม (เจ้าของเลือกแบบ A 2026-12-27) — docs/order-swap.md
 * GET ?order_id=&order_no=&source=&id=&sku=&item_id=&qty=&to=<รหัส SKU>  → { to, others }   others ว่าง = ตรงกัน
 *     ไม่ส่ง to = ถามว่าใบอื่นใส่ตัวไหนไว้ (เติมให้ใบใหม่)                 → { suggest }
 * อ่านอย่างเดียว · แก้ใบอื่นใช้ PATCH /api/order-ops/swap เดิม · กติกาอยู่ lib/order-swap (swapConflicts/swapSuggestion)
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { opsTrialMode } from "@/lib/order-ops-legacy-server";
import { phaseNow, swapConflicts, swapFixable, swapPicker, swapSuggestion, type SwapRecord, type SwapSource } from "@/lib/order-swap";
import { loadOrderSwaps, swapOrderOf, swapSkuInfo } from "@/lib/order-swap-server";

export const dynamic = "force-dynamic";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES: SwapSource[] = ["instruction", "repair", "return"];
const reply = (j: Row, status = 200) => NextResponse.json(j, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.edit"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const get = (k: string) => (sp.get(k) ?? "").trim().slice(0, 120);
  const uid = (k: string) => (uuidRe.test(get(k)) ? get(k) : null);
  const source = SOURCES.find((s) => s === get("source"));
  if (!source) return reply({ error: "ข้อมูลไม่ครบ", error_en: "Missing details" }, 400);
  const admin = supabaseAdmin() as unknown as Admin;
  try {
    const order = await swapOrderOf(admin, { platform_order_id: uid("order_id"), order_no: get("order_no") });
    if (!order) return reply({ order_id: null, to: null, others: [], suggest: null });
    const cur = (await loadOrderSwaps(admin, [order.id], { trial: await opsTrialMode(admin as never) })).get(order.id);
    if (!cur) return reply({ order_id: order.id, to: null, others: [], suggest: null });
    const records = [...new Map(cur.swaps.flatMap((s) => s.records).map((r) => [`${r.source}:${r.id}`, r])).values()];
    const code = get("to"), now = phaseNow(order), qty = Number(get("qty"));
    let to: { id: string; code: string } | null = null;
    if (code) {
      const { data, error } = await admin.from("skus_v2").select("id, code, is_active").in("code", [...new Set([code, code.toUpperCase()])]);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as { id: string; code: string; is_active: boolean | null }[];
      to = rows.find((r) => r.is_active !== false) ?? rows[0] ?? null;
    }
    const self: SwapRecord = {
      source, id: uid("id") ?? "new", phase: source === "instruction" ? now : "after", to_id: to?.id ?? null, to_code: to?.code ?? code, item_id: uid("item_id"), hint: get("sku") || null,
      qty: Number.isInteger(qty) && qty > 0 ? qty : null, reason: null, by: null, at: null, ext_done: false, shipped_at: null, returned_at: null, trial: false,
    };
    const found = code ? swapConflicts(cur.items, records, self) : [swapSuggestion(cur.items, records, self)].filter((r): r is SwapRecord => !!r);
    if (!found.length) return reply({ order_id: order.id, to, others: [], suggest: null });
    const [info, who] = await Promise.all([swapSkuInfo(admin, [to?.id, ...found.map((r) => r.to_id)]), pickers(admin, found)]);
    const color = (id: string | null | undefined) => (id ? info.get(id)?.color ?? null : null);
    const view = found.map((r) => ({ source: r.source, id: r.id, to_id: r.to_id, to_code: r.to_code, color: color(r.to_id), ...(who.get(r.id) ?? { by: r.by, at: r.at }), fixable: swapFixable(r, now, order.stock_deducted) }));
    return reply(code ? { order_id: order.id, to: to ? { ...to, color: color(to.id) } : null, others: view, suggest: null } : { order_id: order.id, to: null, others: [], suggest: view[0] });
  } catch (e) {
    console.error("[order-ops/swap/check]", e);
    return reply({ error: "เช็กกับใบอื่นไม่สำเร็จ ลองใหม่", error_en: "Couldn't compare with the other records. Try again." }, 503);
  }
}

/** ใครเป็นคนใส่ตัวใหม่ตัวนี้ (จากประวัติ — อาจคนละคนกับคนเปิดใบ) · ไม่เจอ = คนเปิดใบ */
async function pickers(admin: Admin, rows: SwapRecord[]): Promise<Map<string, { by: string | null; at: string | null }>> {
  const { data, error } = await admin.from("audit_logs").select("entity_id, metadata, created_at").in("entity_id", rows.map((r) => r.id)).order("created_at", { ascending: false }).limit(200);
  if (error) return new Map();   // ข้อมูลประกอบ — อ่านไม่ได้ใช้ชื่อคนเปิดใบ
  return new Map(rows.flatMap((r) => {
    const hit = swapPicker(r.to_code, ((data ?? []) as Row[]).filter((l) => l.entity_id === r.id).map((l) => ({ at: String(l.created_at), meta: (l.metadata ?? {}) as Row })));
    return hit ? [[r.id, hit] as const] : [];
  }));
}
