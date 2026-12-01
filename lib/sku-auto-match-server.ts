/**
 * จับคู่อัตโนมัติ ฝั่ง server (เจ้าของขอ 2026-12-01) — กติกา lib/sku-auto-match
 *   previewAuto = นับว่าจะทำอะไร (ไม่เขียนอะไร)
 *   applyStep   = ทำทีละส่วน (~40 วิ/ครั้ง) — หน้าเว็บเรียกซ้ำจน remaining = 0 · รหัสที่ทำแล้วหลุดจากคิวเอง
 *     map → บันทึกคู่ · create_size → สร้าง SKU ไซซ์ใต้รุ่นเดิมด้วยตัวสร้าง SKU กลาง (lib/sku-variant-create) แล้วบันทึกคู่
 *     บันทึกคู่ผ่าน saveMatches เดิม (match_method = auto · เติม SKU ให้รายการออเดอร์ให้เอง)
 *   undoStep    = ย้อนทีละส่วน (ส่วนล่าสุดก่อน): ยกเลิกคู่ที่ยังเป็นค่าของชุดนี้ · คืนรายการออเดอร์ที่ชุดนี้เติม · ปิด SKU ที่ชุดนี้สร้าง (is_active=false ไม่ลบ)
 *   จด: ui_config sku_auto_match_batches = สรุปชุด (ล่าสุด 20) · sku_auto_match_part:<ชุด>:<ส่วน> = รายละเอียดไว้ย้อน · audit ทุกส่วน
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { loadMatchQueue, saveMatches, type MatchQueueItem, type MatchSave } from "@/lib/online-stock-match-server";
import { planAutoAll, reasonGroup, type AutoPlan } from "@/lib/sku-auto-match";
import { createVariantSkus } from "@/lib/sku-variant-create";
import { nameWithSize } from "@/lib/sku-matcher";
import { STOCK_SHOP_LABEL } from "@/lib/online-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Actor = { id: string | null; name: string | null };
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
export const BATCHES_KEY = "sku_auto_match_batches";
const partKey = (batch: string, n: number) => `sku_auto_match_part:${batch}:${n}`;
const TIME_BUDGET_MS = 30_000;   // + โหลดคิว ~7 วิ + บันทึกคู่ ให้จบก่อน 60 วิ

type Planned = { item: MatchQueueItem; plan: AutoPlan };
async function plannedQueue(admin: Admin): Promise<Planned[]> {
  const q = await loadMatchQueue(admin);
  const plans = planAutoAll(q.items.map((it) => ({ key: it.key, code: it.code, label: it.label, listing_id: it.listing_id, suggestion: it.suggestion ? { code: it.suggestion.code, why: it.suggestion.why, confidence: it.suggestion.confidence } : null })));
  return q.items.map((item) => ({ item, plan: plans.get(item.key)! }));
}

export type AutoPreview = {
  total: number; map: number; create_size: number; skip: number; new_skus: number; colors: number;
  by_shop: Record<string, { map: number; create_size: number; skip: number }>;
  reasons: { action: string; reason: string; count: number }[];
  samples: { action: string; shop: string; code: string; label: string; target: string | null; reason: string }[];
};

export async function previewAuto(admin: Admin): Promise<AutoPreview> {
  const all = await plannedQueue(admin);
  const p: AutoPreview = { total: all.length, map: 0, create_size: 0, skip: 0, new_skus: 0, colors: 0, by_shop: {}, reasons: [], samples: [] };
  const newCodes = new Set<string>(); const colors = new Set<string>(); const reasons = new Map<string, number>(); const perAction = new Map<string, number>();
  for (const { item, plan } of all) {
    p[plan.action]++;
    const s = (p.by_shop[STOCK_SHOP_LABEL[item.shop]] ??= { map: 0, create_size: 0, skip: 0 }); s[plan.action]++;
    if (plan.action === "create_size") { newCodes.add(item.code.trim().toUpperCase()); if (item.suggestion) colors.add(item.suggestion.sku_id); }
    const rk = `${plan.action}|${reasonGroup(plan.reason)}`;
    reasons.set(rk, (reasons.get(rk) ?? 0) + 1);
    const n = perAction.get(plan.action) ?? 0;
    if (n < 8) { perAction.set(plan.action, n + 1); p.samples.push({ action: plan.action, shop: STOCK_SHOP_LABEL[item.shop], code: item.code, label: item.label, target: plan.action === "create_size" ? item.code.trim() : item.suggestion?.code ?? null, reason: plan.reason }); }
  }
  p.new_skus = newCodes.size; p.colors = colors.size;
  p.reasons = [...reasons].map(([k, count]) => { const i = k.indexOf("|"); return { action: k.slice(0, i), reason: k.slice(i + 1), count }; }).sort((a, b) => b.count - a.count).slice(0, 16);
  return p;
}

export type BatchSummary = { id: string; at: string; by: string | null; mapped: number; created: number; order_items: number; parts: number; undone_parts: number; failed_bases: string[]; undone_at: string | null };
type BatchPart = { pairs: [string, string, string][]; created_skus: string[]; order_items: [string, string][] };

async function readKey<T>(admin: Admin, key: string): Promise<T | null> {
  const { data } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  return ((data as { value?: unknown } | null)?.value as T) ?? null;
}
async function writeKey(admin: Admin, key: string, value: unknown) {
  const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}
async function loadBatches(admin: Admin): Promise<BatchSummary[]> {
  const v = await readKey<BatchSummary[]>(admin, BATCHES_KEY);
  return Array.isArray(v) ? v : [];
}
export async function listBatches(admin: Admin) { return loadBatches(admin); }

export type StepResult = { batch: string; mapped: number; created: number; order_items: number; remaining: number; errors: string[] };

/** ทำ 1 ส่วน · doMap / doCreate = ทำกลุ่มไหน */
export async function applyStep(admin: Admin, opts: { batch: string; doMap: boolean; doCreate: boolean; actor: Actor }): Promise<StepResult> {
  const started = Date.now();
  const batches = await loadBatches(admin);
  let cur = batches.find((b) => b.id === opts.batch);
  if (cur?.undone_at) throw new Error("ชุดนี้ถูกย้อนแล้ว");
  if (!cur) { cur = { id: opts.batch, at: new Date().toISOString(), by: opts.actor.name, mapped: 0, created: 0, order_items: 0, parts: 0, undone_parts: 0, failed_bases: [], undone_at: null }; batches.unshift(cur); }
  const failed = new Set(cur.failed_bases);

  const all = await plannedQueue(admin);
  const errors: string[] = [];
  const saves: MatchSave[] = [];
  const createdIds: string[] = [];

  if (opts.doMap) for (const { item, plan } of all) if (plan.action === "map" && item.suggestion) saves.push({ shop: item.shop, code: item.code, brand_id: item.brand_id, sku_id: item.suggestion.sku_id, method: "auto" });

  // create_size: กลุ่มตาม SKU ต้นแบบ (สี) → สร้างไซซ์ทุกรหัสของสีนั้นทีเดียว
  const groups = new Map<string, Planned[]>();
  if (opts.doCreate) for (const x of all) {
    const base = x.item.suggestion?.sku_id;
    if (x.plan.action !== "create_size" || !base || failed.has(base)) continue;
    (groups.get(base) ?? groups.set(base, []).get(base)!).push(x);
  }
  let done = 0;
  const groupList = [...groups];
  if (groupList.length) {
    const bases = new Map<string, { id: string; code: string; parent_sku_id: string | null; name_th: string | null; color_th: string | null; color: string | null; list_price: number | null }>();
    for (const part of chunks(groupList.slice(0, 400).map(([id]) => id), 200)) {
      const { data } = await admin.from("skus_v2").select("id, code, parent_sku_id, name_th, color_th, color, list_price").in("id", part);
      for (const b of (data ?? []) as { id: string; code: string; parent_sku_id: string | null; name_th: string | null; color_th: string | null; color: string | null; list_price: number | null }[]) bases.set(b.id, b);
    }
    for (const [baseId, list] of groupList.slice(0, 400)) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      done++;
      const b = bases.get(baseId);
      if (!b?.parent_sku_id) { failed.add(baseId); errors.push(`${list[0].item.suggestion?.code}: SKU ต้นแบบไม่อยู่ในรุ่น — ข้าม`); continue; }
      // รหัสเดียวกันหลายร้าน = สร้างครั้งเดียว (ตัวพิมพ์ตามร้านแรก)
      const byUpper = new Map<string, { code: string; size: string }>();
      for (const x of list) { const k = x.item.code.trim().toUpperCase(); if (!byUpper.has(k)) byUpper.set(k, { code: x.item.code.trim(), size: x.plan.size ?? "" }); }
      const baseName = b.name_th && b.name_th !== b.code ? b.name_th : b.code;
      const rows = [...byUpper.values()].map((r) => ({ code: r.code, color: b.color_th ?? b.color ?? "", dim2_value: r.size, dim2_code: r.size, list_price: b.list_price, name_th: nameWithSize(baseName, r.size) ?? r.code }));
      const res = await createVariantSkus(admin, { parent_sku_id: b.parent_sku_id, dimension2_name: "ไซซ์", rows, actor: opts.actor, via: "sku_auto_match" });
      if (!res.ok) { failed.add(baseId); errors.push(`${b.code}: ${res.error}`); continue; }
      const skipped = new Set(res.skipped.map((s) => s.toUpperCase()));
      const idByUpper = new Map(res.skus.map((s) => [s.code.toUpperCase(), s.id]));
      for (const s of res.skus) if (!skipped.has(s.code.toUpperCase())) createdIds.push(s.id);
      for (const x of list) { const id = idByUpper.get(x.item.code.trim().toUpperCase()); if (id) saves.push({ shop: x.item.shop, code: x.item.code, brand_id: x.item.brand_id, sku_id: id, method: "auto" }); }
    }
  }

  let mapped = 0; const orderItems: [string, string][] = []; const pairs: [string, string, string][] = [];
  for (const part of chunks(saves, 1000)) {
    try {
      const r = await saveMatches(admin, part, { collectOrderItems: orderItems });
      mapped += r.saved;
      const savedKeys = new Set(r.previous.map((p) => `${p.shop}|${p.code}`));
      for (const s of part) if (savedKeys.has(`${s.shop}|${s.code}`)) pairs.push([s.shop, s.code, s.sku_id!]);
    } catch (e) { errors.push(`บันทึกคู่: ${(e as Error).message}`); }
  }

  if (mapped || createdIds.length) {
    await writeKey(admin, partKey(opts.batch, cur.parts), { pairs, created_skus: createdIds, order_items: orderItems } satisfies BatchPart);
    cur.parts++; cur.mapped += mapped; cur.created += createdIds.length; cur.order_items += orderItems.length;
    await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: opts.actor.id, actorName: opts.actor.name, metadata: { what: "sku_auto_match.apply", batch: opts.batch, part: cur.parts - 1, mapped, created_skus: createdIds.length, order_items: orderItems.length, errors: errors.slice(0, 10), changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: null, new: sku })) } });
  }
  cur.failed_bases = [...failed];
  await writeKey(admin, BATCHES_KEY, batches.slice(0, 20));
  return { batch: opts.batch, mapped, created: createdIds.length, order_items: orderItems.length, remaining: opts.doCreate ? Math.max(0, groupList.length - done) : 0, errors };
}

/** ย้อน 1 ส่วน (ส่วนล่าสุดก่อน) · remaining = ส่วนที่ยังต้องย้อน */
export async function undoStep(admin: Admin, batchId: string, actor: Actor): Promise<{ unmapped: number; deactivated: number; order_items: number; remaining: number }> {
  const batches = await loadBatches(admin);
  const b = batches.find((x) => x.id === batchId);
  if (!b || b.undone_at) return { unmapped: 0, deactivated: 0, order_items: 0, remaining: 0 };
  const n = b.parts - 1 - b.undone_parts;
  if (n < 0) { b.undone_at = new Date().toISOString(); await writeKey(admin, BATCHES_KEY, batches); return { unmapped: 0, deactivated: 0, order_items: 0, remaining: 0 }; }
  const part = (await readKey<BatchPart>(admin, partKey(batchId, n))) ?? { pairs: [], created_skus: [], order_items: [] };
  let unmapped = 0, deactivated = 0, orderItems = 0;

  // 1) คู่: ยกเลิกเฉพาะแถวที่ยังเป็น SKU ของชุดนี้ (มีคนแก้ทีหลัง = ไม่แตะ)
  const want = new Map(part.pairs.map(([shop, code, sku]) => [`${shop}|${code}`, sku]));
  const byShop = new Map<string, string[]>();
  for (const [shop, code] of part.pairs) (byShop.get(shop) ?? byShop.set(shop, []).get(shop)!).push(code);
  const ids: string[] = [];
  for (const [shop, codes] of byShop) for (const c of chunks(codes, 200)) {
    const { data } = await admin.from("marketplace_sku_mappings").select("id, marketplace_sku, sku_id").eq("platform", shop).in("marketplace_sku", c).not("channel_id", "is", null);
    for (const r of (data ?? []) as { id: string; marketplace_sku: string; sku_id: string | null }[]) if (r.sku_id && want.get(`${shop}|${r.marketplace_sku}`) === r.sku_id) ids.push(r.id);
  }
  for (const c of chunks(ids, 200)) {
    const { error } = await admin.from("marketplace_sku_mappings").update({ sku_id: null, internal_sku: null, match_method: null, updated_at: new Date().toISOString() }).in("id", c);
    if (error) throw new Error(error.message);
    unmapped += c.length;
  }
  // 2) รายการออเดอร์: คืนเฉพาะที่ยังเป็น SKU ที่ชุดนี้เติม
  const itemSku = new Map(part.order_items);
  for (const c of chunks([...itemSku.keys()], 200)) {
    const { data } = await admin.from("platform_order_items").select("id, matched_sku_id").in("id", c);
    const back = ((data ?? []) as { id: string; matched_sku_id: string | null }[]).filter((r) => r.matched_sku_id && itemSku.get(r.id) === r.matched_sku_id).map((r) => r.id);
    if (back.length) {
      const { error } = await admin.from("platform_order_items").update({ matched_sku_id: null, matched_parent_sku_id: null }).in("id", back);
      if (error) throw new Error(error.message);
      orderItems += back.length;
    }
  }
  // 3) SKU ที่ชุดนี้สร้าง → ปิด (ไม่ลบ · เปิดคืนได้ที่หน้าสินค้า)
  for (const c of chunks(part.created_skus, 200)) {
    const { data, error } = await admin.from("skus_v2").update({ is_active: false, updated_at: new Date().toISOString() }).in("id", c).select("id");
    if (error) throw new Error(error.message);
    deactivated += (data ?? []).length;
  }
  b.undone_parts++;
  if (b.undone_parts >= b.parts) b.undone_at = new Date().toISOString();
  await writeKey(admin, BATCHES_KEY, batches);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.undo", batch: batchId, part: n, unmapped, deactivated_skus: deactivated, order_items: orderItems, changes: part.pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: sku, new: null })) } });
  return { unmapped, deactivated, order_items: orderItems, remaining: b.parts - b.undone_parts };
}
