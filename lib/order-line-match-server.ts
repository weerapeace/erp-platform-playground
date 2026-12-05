/**
 * 🔗 จับคู่รายการในออเดอร์ ↔ SKU จากหน้ารายงาน (ของกลาง · ฝั่งเซิร์ฟเวอร์) — ดู lib/order-line-match (types + คำอธิบาย)
 *   ไม่มีตัวบันทึกของตัวเอง: เรียกทางเดิมของแต่ละแบบ
 *     api   → saveMatches (lib/online-stock-match-server · คู่ร้าน+รหัส ที่เดียวกับแท็บรหัสบนร้าน · เติม SKU ให้รายการออเดอร์ให้เอง)
 *     email → platform_email_sku_rules + bindPending (lib/platform-email/review · ตัวเดียวกับแท็บรอยืนยันของหน้าดึงออเดอร์จากเมล)
 *   ย้อนกลับ: คืนคู่/กฎเดิม + ล้าง SKU ของรายการออเดอร์ที่เพิ่งเติมไป (เฉพาะที่ยังเป็น SKU นั้นอยู่)
 * ต้องเรียกด้วย supabaseAdmin หลังตรวจสิทธิ์แล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { isStockShop, type StockShop } from "@/lib/online-stock";
import { saveMatches } from "@/lib/online-stock-match-server";
import { normalizeShopCode, suggestSku, type MatchSku } from "@/lib/online-stock-match";
import { baseOfCode } from "@/lib/product-listing-context";
import type { OrderLineMatchResult, OrderLineMatchSuggestion, OrderLineRef, OrderLineUndo } from "@/lib/order-line-match";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Actor = { id: string | null; name: string | null };
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

/** ตัวเดา SKU ของรหัสบนร้าน (กติกาเดียวกับหน้าจับคู่สินค้า: รหัสตรง → ตัดไซซ์ท้าย) */
export async function suggestForApiCode(admin: Admin, code: string, label: string | null): Promise<OrderLineMatchSuggestion | null> {
  const n = normalizeShopCode(code); const b = baseOfCode(n);
  const codes = [...new Set([n, b].filter(Boolean) as string[])];
  if (!codes.length) return null;
  const { data } = await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("code", codes);
  const byCode = new Map<string, MatchSku>();
  for (const s of (data ?? []) as { id: string; code: string; color_th: string | null; parent_sku_id: string | null; is_active: boolean | null }[]) {
    if (!byCode.has(s.code) || s.is_active !== false) byCode.set(s.code, { id: s.id, code: s.code, color: s.color_th, parent_id: s.parent_sku_id });
  }
  const sug = suggestSku(code, label, byCode, []);
  return sug ? { sku_id: sug.sku.id, code: sug.sku.code, color: sug.sku.color, why: sug.why } : null;
}

/** ตัวเดาหลายรหัสพร้อมกัน (หน้ารายงานใส่ให้ทุกแถวที่ยังไม่จับคู่ → ปุ่ม "ยืนยันทุกตัวที่ระบบเดา") · คืน Map รหัสบนร้าน → ตัวเดา */
export async function suggestForApiCodes(admin: Admin, list: { code: string; label: string | null }[]): Promise<Map<string, OrderLineMatchSuggestion>> {
  const out = new Map<string, OrderLineMatchSuggestion>();
  const codes = new Set<string>();
  for (const x of list) { const n = normalizeShopCode(x.code); codes.add(n); const b = baseOfCode(n); if (b) codes.add(b); }
  const byCode = new Map<string, MatchSku>();
  for (const part of chunks([...codes].filter(Boolean), 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("code", part);
    for (const s of (data ?? []) as { id: string; code: string; color_th: string | null; parent_sku_id: string | null; is_active: boolean | null }[]) {
      if (!byCode.has(s.code) || s.is_active !== false) byCode.set(s.code, { id: s.id, code: s.code, color: s.color_th, parent_id: s.parent_sku_id });
    }
  }
  for (const x of list) {
    const sug = suggestSku(x.code, x.label, byCode, []);
    if (sug) out.set(x.code, { sku_id: sug.sku.id, code: sug.sku.code, color: sug.sku.color, why: sug.why });
  }
  return out;
}

/** จับคู่ 1 รายการ (ทุกออเดอร์ที่ยังว่างของรหัส/สินค้านั้น) */
export async function matchOrderLine(admin: Admin, actor: Actor, ref: OrderLineRef, skuId: string): Promise<OrderLineMatchResult> {
  const { data: sku } = await admin.from("skus_v2").select("id, code, parent_sku_id").eq("id", skuId).maybeSingle();
  if (!sku) throw Object.assign(new Error("ไม่พบ SKU นี้"), { status: 404 });
  const s = sku as { id: string; code: string; parent_sku_id: string | null };

  if (ref.kind === "api") {
    if (!isStockShop(ref.shop)) throw Object.assign(new Error("ร้านนี้ยังจับคู่จากหน้านี้ไม่ได้"), { status: 400 });
    const collect: [string, string, string][] = [];
    const r = await saveMatches(admin, [{ shop: ref.shop, code: ref.code, brand_id: ref.brand_id, sku_id: s.id }], { collectOrderItems: collect });
    if (!r.saved) throw Object.assign(new Error(r.skipped[0] ? `จับคู่ไม่ได้: ${r.skipped[0]}` : "จับคู่ไม่สำเร็จ"), { status: 400 });
    await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name,
      metadata: { what: "order_line_match", shop: ref.shop, code: ref.code, sku_code: s.code, order_items: collect.length, changes: r.changes.slice(0, 20) } });
    return { ok: true, sku_code: s.code, updated: collect.length,
      undo: { kind: "api", previous: r.previous.map((p) => ({ shop: p.shop, code: p.code, brand_id: p.brand_id, sku_id: p.sku_id, ignore: p.ignore })), items: collect.map((c) => c[0]), sku_id: s.id } };
  }

  // email: กฎเดิม (ถ้ามี) ไว้ย้อนกลับ → บันทึกกฎ → ผูกรายการที่ค้าง
  const { data: old } = await admin.from("platform_email_sku_rules").select("id, sku_id").eq("platform_code", ref.platform_code).eq("item_key", ref.item_key).maybeSingle();
  const { data: rule, error } = await admin.from("platform_email_sku_rules")
    .upsert({ platform_code: ref.platform_code, item_key: ref.item_key, sku_id: s.id, parent_sku_id: null, created_by: actor.id }, { onConflict: "platform_code,item_key" })
    .select("id").single();
  if (error || !rule) throw new Error("บันทึกคู่สินค้าไม่สำเร็จ");
  const { data: bound, error: bErr } = await admin.from("platform_order_items").update({ matched_sku_id: s.id, matched_parent_sku_id: s.parent_sku_id, sku_code: s.code })
    .is("matched_sku_id", null).is("matched_parent_sku_id", null)
    .eq("raw->>source", "email").eq("raw->>platform_code", ref.platform_code).eq("raw->>item_key", ref.item_key).select("id");
  if (bErr) throw new Error("ผูกรายการสินค้าไม่สำเร็จ");
  const items = ((bound ?? []) as { id: string }[]).map((x) => x.id);
  await writeAudit(admin, { action: "match", entityType: "platform_order_item", entityId: null, actorId: actor.id, actorName: actor.name,
    metadata: { what: "order_line_match", platform_code: ref.platform_code, item_key: ref.item_key, sku_code: s.code, items: items.length,
      changes: [{ field: "sku_id", old: (old as { sku_id: string | null } | null)?.sku_id ?? null, new: s.id }] } });
  return { ok: true, sku_code: s.code, updated: items.length,
    undo: { kind: "email", rule_id: (rule as { id: string }).id, prev_sku_id: (old as { sku_id: string | null } | null)?.sku_id ?? null, items, sku_id: s.id } };
}

/** ย้อนกลับการจับคู่ (จาก undo token ที่ matchOrderLine คืนให้) */
export async function undoOrderLineMatch(admin: Admin, actor: Actor, u: OrderLineUndo): Promise<{ ok: true; released: number }> {
  let released = 0;
  for (const part of chunks(u.items.filter((x) => /^[0-9a-f-]{36}$/i.test(x)), 200)) {
    const { data } = await admin.from("platform_order_items").update({ matched_sku_id: null, matched_parent_sku_id: null }).in("id", part).eq("matched_sku_id", u.sku_id).select("id");
    released += (data ?? []).length;
  }
  if (u.kind === "api") {
    if (u.previous.length) await saveMatches(admin, u.previous.filter((p) => isStockShop(p.shop)).map((p) => ({ shop: p.shop as StockShop, code: p.code, brand_id: p.brand_id, sku_id: p.sku_id, ignore: p.ignore })));
  } else if (u.prev_sku_id) {
    await admin.from("platform_email_sku_rules").update({ sku_id: u.prev_sku_id }).eq("id", u.rule_id);
  } else {
    await admin.from("platform_email_sku_rules").delete().eq("id", u.rule_id);
  }
  await writeAudit(admin, { action: "update", entityType: u.kind === "api" ? "marketplace_sku_mappings" : "platform_order_item", entityId: null, actorId: actor.id, actorName: actor.name,
    metadata: { what: "order_line_match.undo", items: released, changes: [{ field: "sku_id", old: u.sku_id, new: u.kind === "email" ? u.prev_sku_id : (u.previous[0]?.sku_id ?? null) }] } });
  return { ok: true, released };
}
