/**
 * จับคู่อัตโนมัติ ฝั่ง server (เจ้าของขอ 2026-12-01) — กติกา lib/sku-auto-match
 *   previewAuto = นับว่าจะทำอะไร (ไม่เขียนอะไร)
 *   applyStep   = ทำทีละส่วน (~40 วิ/ครั้ง) — หน้าเว็บเรียกซ้ำจน remaining = 0 · รหัสที่ทำแล้วหลุดจากคิวเอง
 *     map → บันทึกคู่ · create_size → สร้าง SKU ไซซ์ใต้รุ่นเดิมด้วยตัวสร้าง SKU กลาง (lib/sku-variant-create) แล้วบันทึกคู่
 *     บันทึกคู่ผ่าน saveMatches เดิม (match_method = auto · เติม SKU ให้รายการออเดอร์ให้เอง)
 *     ลองก่อน: shops = เฉพาะร้าน · limit = ไม่เกินกี่รหัส (เจ้าของเลือก 2026-12-02 ข้อ 5)
 *   undoStep    = ย้อนทั้งชุดทีละส่วน (ส่วนล่าสุดก่อน): ยกเลิกคู่ที่ยังเป็นค่าของชุดนี้ · คืนรายการออเดอร์ที่ชุดนี้เติม · ปิด SKU ที่ชุดนี้สร้าง (is_active=false ไม่ลบ)
 *   หน้าผล (เจ้าของเลือก 2026-12-02 ข้อ 1-6): loadBatchDetail = ทุกแถวของชุด + สถานะปัจจุบัน + รูป
 *     setReviewed = ติ๊กตรวจแล้ว · undoRows / redoRows = ย้อน/ทำกลับรายตัว
 *   จด: ui_config sku_auto_match_batches = สรุปชุด (ล่าสุด 20) · sku_auto_match_part:<ชุด>:<ส่วน> = รายละเอียดไว้ย้อน
 *       · sku_auto_match_review:<ชุด> = ตรวจแล้ว/ย้อนรายตัว · audit ทุกการเขียน
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { loadMatchQueue, loadShopVariants, saveMatches, type MatchQueueItem, type MatchSave } from "@/lib/online-stock-match-server";
import { planAutoAll, reasonGroup, listingState, notSelling, type AutoPlan, type ListingState } from "@/lib/sku-auto-match";
import { loadListingStock, loadSoldMap } from "@/lib/sku-sale-signal-server";
import { createVariantSkus, findParentForSku } from "@/lib/sku-variant-create";
import { groupNewColours, type NewColourGroup } from "@/lib/sku-new-colour";
import { fetchAllPages } from "@/lib/fetch-all";
import { nameWithSize } from "@/lib/sku-matcher";
import { STOCK_SHOP_LABEL, isStockShop, type StockShop } from "@/lib/online-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Actor = { id: string | null; name: string | null };
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
export const BATCHES_KEY = "sku_auto_match_batches";
const partKey = (batch: string, n: number) => `sku_auto_match_part:${batch}:${n}`;
const reviewKey = (batch: string) => `sku_auto_match_review:${batch}`;
const TIME_BUDGET_MS = 30_000;   // + โหลดคิว ~7 วิ + บันทึกคู่ ให้จบก่อน 60 วิ

type Planned = { item: MatchQueueItem; plan: AutoPlan };
async function plannedQueue(admin: Admin): Promise<Planned[]> {
  const q = await loadMatchQueue(admin);
  const plans = planAutoAll(q.items.map((it) => ({ key: it.key, code: it.code, label: it.label, listing_id: it.listing_id, suggestion: it.suggestion ? { code: it.suggestion.code, why: it.suggestion.why, confidence: it.suggestion.confidence } : null, sale: { listing_state: listingState(it.listing_status), sold_365: it.sold_365 } })));
  return q.items.map((item) => ({ item, plan: plans.get(item.key)! }));
}

export type AutoPreview = {
  total: number; map: number; create_size: number; skip: number; ignore: number; new_skus: number; colors: number;
  by_shop: Record<string, { shop: StockShop; map: number; create_size: number; skip: number; ignore: number }>;
  reasons: { action: string; reason: string; count: number }[];
  samples: { action: string; shop: string; code: string; label: string; target: string | null; reason: string }[];
};

export async function previewAuto(admin: Admin): Promise<AutoPreview> {
  const all = await plannedQueue(admin);
  const p: AutoPreview = { total: all.length, map: 0, create_size: 0, skip: 0, ignore: 0, new_skus: 0, colors: 0, by_shop: {}, reasons: [], samples: [] };
  const newCodes = new Set<string>(); const colors = new Set<string>(); const reasons = new Map<string, number>(); const perAction = new Map<string, number>();
  for (const { item, plan } of all) {
    p[plan.action]++;
    const s = (p.by_shop[STOCK_SHOP_LABEL[item.shop]] ??= { shop: item.shop, map: 0, create_size: 0, skip: 0, ignore: 0 }); s[plan.action]++;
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

export type BatchSummary = { id: string; at: string; by: string | null; mapped: number; created: number; order_items: number; parts: number; undone_parts: number; failed_bases: string[]; failed_notes?: string[]; scope?: string | null; undone_at: string | null };
/** pairs: [ร้าน, รหัสบนร้าน, sku_id ("" = ตั้งไม่ต้องจับคู่), ชื่อตัวเลือก, เหตุผล, listing_id, ทำอะไร(map/create_size/ignore)] */
type PairRec = [string, string, string, string?, string?, string?, string?];
type BatchPart = { pairs: PairRec[]; created_skus: string[]; order_items: [string, string, string?][]; redo?: boolean };
type ReviewState = Record<string, { ok_by?: string | null; ok_at?: string | null; undone_by?: string | null; undone_at?: string | null; ignored_by?: string | null; ignored_at?: string | null }>;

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
async function loadParts(admin: Admin, b: BatchSummary): Promise<BatchPart[]> {
  if (!b.parts) return [];
  const keys = Array.from({ length: b.parts }, (_, i) => partKey(b.id, i));
  const out: BatchPart[] = [];
  for (const c of chunks(keys, 100)) {
    const { data } = await admin.from("ui_config").select("key, value").in("key", c);
    const byKey = new Map(((data ?? []) as { key: string; value: BatchPart }[]).map((r) => [r.key, r.value]));
    for (const k of c) { const v = byKey.get(k); if (v) out.push(v); }
  }
  return out;
}

export type StepResult = { batch: string; mapped: number; created: number; order_items: number; remaining: number; errors: string[]; /** บันทึกคู่ไม่สำเร็จ = หยุดทั้งงาน (ไม่สร้าง SKU ต่อ) */ save_failed: boolean };

/** ทำ 1 ส่วน · doMap / doCreate = ทำกลุ่มไหน · shops = เฉพาะร้าน · limit = ไม่เกินกี่รหัสในรอบนี้ */
export async function applyStep(admin: Admin, opts: { batch: string; doMap: boolean; doCreate: boolean; doIgnore?: boolean; actor: Actor; shops?: StockShop[] | null; limit?: number | null; scope?: string | null }): Promise<StepResult> {
  const started = Date.now();
  const batches = await loadBatches(admin);
  let cur = batches.find((b) => b.id === opts.batch);
  if (cur?.undone_at) throw new Error("ชุดนี้ถูกย้อนแล้ว");
  if (!cur) { cur = { id: opts.batch, at: new Date().toISOString(), by: opts.actor.name, mapped: 0, created: 0, order_items: 0, parts: 0, undone_parts: 0, failed_bases: [], failed_notes: [], scope: opts.scope ?? null, undone_at: null }; batches.unshift(cur); }
  const failed = new Set(cur.failed_bases);
  const shopSet = opts.shops?.length ? new Set<string>(opts.shops) : null;
  const limit = opts.limit && opts.limit > 0 ? opts.limit : Number.POSITIVE_INFINITY;

  const all = (await plannedQueue(admin)).filter((x) => !shopSet || shopSet.has(x.item.shop));
  const errors: string[] = [];
  const saves: (MatchSave & { label: string; reason: string; listing_id: string; action: string })[] = [];
  const createdIds: string[] = [];
  const meta = (x: Planned) => ({ label: x.item.label, reason: x.plan.reason, listing_id: x.item.listing_id, action: x.plan.action });

  // ไม่ได้ขาย (รายการปิดขาย + ไม่มีขาย 1 ปี) → ตั้ง "ไม่ต้องจับคู่" (ลองชุดเล็ก = ไม่เกิน 1/5)
  if (opts.doIgnore) {
    const ignoreCap = Number.isFinite(limit) ? Math.max(1, Math.ceil(limit / 5)) : limit;
    let n = 0;
    for (const x of all) { if (n >= ignoreCap) break; if (x.plan.action === "ignore") { saves.push({ shop: x.item.shop, code: x.item.code, brand_id: x.item.brand_id, sku_id: null, ignore: true, ...meta(x) }); n++; } }
  }

  // ลองชุดเล็ก + สร้างไซซ์ด้วย → จับคู่ทันทีกินไม่เกิน 1/5 (ให้เห็นตัวอย่างไซซ์ใหม่เป็นหลัก)
  const mapCap = Number.isFinite(limit) && opts.doCreate ? Math.max(1, Math.ceil(limit / 5)) : limit;
  const mapStart = saves.length;
  if (opts.doMap) for (const x of all) {
    if (saves.length - mapStart >= mapCap) break;
    if (x.plan.action === "map" && x.item.suggestion) saves.push({ shop: x.item.shop, code: x.item.code, brand_id: x.item.brand_id, sku_id: x.item.suggestion.sku_id, method: "code", ...meta(x) });
  }

  // create_size: กลุ่มตาม SKU ต้นแบบ (สี) → สร้างไซซ์ทุกรหัสของสีนั้นทีเดียว
  const groups = new Map<string, Planned[]>();
  if (opts.doCreate) for (const x of all) {
    const base = x.item.suggestion?.sku_id;
    if (x.plan.action !== "create_size" || !base || failed.has(base)) continue;
    (groups.get(base) ?? groups.set(base, []).get(base)!).push(x);
  }
  let done = 0;
  const groupList = [...groups];
  if (groupList.length && saves.length < limit) {
    const bases = new Map<string, { id: string; code: string; parent_sku_id: string | null; name_th: string | null; color_th: string | null; color: string | null; list_price: number | null }>();
    for (const part of chunks(groupList.slice(0, 400).map(([id]) => id), 200)) {
      const { data } = await admin.from("skus_v2").select("id, code, parent_sku_id, name_th, color_th, color, list_price").in("id", part);
      for (const b of (data ?? []) as { id: string; code: string; parent_sku_id: string | null; name_th: string | null; color_th: string | null; color: string | null; list_price: number | null }[]) bases.set(b.id, b);
    }
    for (const [baseId, list] of groupList.slice(0, 400)) {
      if (Date.now() - started > TIME_BUDGET_MS || saves.length >= limit) break;
      done++;
      const b = bases.get(baseId);
      const parentId = b ? await findParentForSku(admin, b) : null;   // สีไม่ได้ผูกรุ่น = หารุ่นจากรหัส (MPU21-01 → MPU21)
      if (!b || !parentId) { failed.add(baseId); errors.push(`${list[0].item.suggestion?.code}: SKU ต้นแบบไม่อยู่ในรุ่น และหารุ่นจากรหัสไม่เจอ — ข้าม`); continue; }
      // รหัสเดียวกันหลายร้าน = สร้างครั้งเดียว (ตัวพิมพ์ตามร้านแรก)
      const byUpper = new Map<string, { code: string; size: string }>();
      for (const x of list) { const k = x.item.code.trim().toUpperCase(); if (!byUpper.has(k)) byUpper.set(k, { code: x.item.code.trim(), size: x.plan.size ?? "" }); }
      const baseName = b.name_th && b.name_th !== b.code ? b.name_th : b.code;
      const rows = [...byUpper.values()].map((r) => ({ code: r.code, color: b.color_th ?? b.color ?? "", dim2_value: r.size, dim2_code: r.size, list_price: b.list_price, name_th: nameWithSize(baseName, r.size) ?? r.code }));
      const res = await createVariantSkus(admin, { parent_sku_id: parentId, dimension2_name: "ไซซ์", rows, actor: opts.actor, via: "sku_auto_match" });
      if (!res.ok) { failed.add(baseId); errors.push(`${b.code}: ${res.error}`); continue; }
      const skipped = new Set(res.skipped.map((s) => s.toUpperCase()));
      const idByUpper = new Map(res.skus.map((s) => [s.code.toUpperCase(), s.id]));
      for (const s of res.skus) if (!skipped.has(s.code.toUpperCase())) createdIds.push(s.id);
      for (const x of list) { const id = idByUpper.get(x.item.code.trim().toUpperCase()); if (id) saves.push({ shop: x.item.shop, code: x.item.code, brand_id: x.item.brand_id, sku_id: id, method: "code", ...meta(x) }); }
    }
  }

  let mapped = 0; const orderItems: [string, string, string][] = []; const pairs: PairRec[] = [];
  for (const part of chunks(saves, 1000)) {
    try {
      const r = await saveMatches(admin, part, { collectOrderItems: orderItems });
      mapped += r.saved;
      const savedKeys = new Set(r.previous.map((p) => `${p.shop}|${p.code}`));
      for (const s of part) if (savedKeys.has(`${s.shop}|${s.code}`)) pairs.push([s.shop, s.code, s.sku_id ?? "", s.label, s.reason, s.listing_id, s.action]);
    } catch (e) { errors.push(`บันทึกคู่: ${(e as Error).message}`); }
  }

  if (mapped || createdIds.length) {
    await writeKey(admin, partKey(opts.batch, cur.parts), { pairs, created_skus: createdIds, order_items: orderItems } satisfies BatchPart);
    cur.parts++; cur.mapped += mapped; cur.created += createdIds.length; cur.order_items += orderItems.length;
    await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: opts.actor.id, actorName: opts.actor.name, metadata: { what: "sku_auto_match.apply", batch: opts.batch, part: cur.parts - 1, mapped, created_skus: createdIds.length, order_items: orderItems.length, errors: errors.slice(0, 10), changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: null, new: sku })) } });
  }
  cur.failed_bases = [...failed];
  cur.failed_notes = [...(cur.failed_notes ?? []), ...errors].slice(0, 200);
  await writeKey(admin, BATCHES_KEY, batches.slice(0, 20));
  const limitHit = saves.length >= limit;
  const saveFailed = errors.some((e) => e.startsWith("บันทึกคู่"));
  return { batch: opts.batch, mapped, created: createdIds.length, order_items: orderItems.length, remaining: opts.doCreate && !limitHit && !saveFailed ? Math.max(0, groupList.length - done) : 0, errors, save_failed: saveFailed };
}

/** ย้อน 1 ส่วน (ส่วนล่าสุดก่อน) · remaining = ส่วนที่ยังต้องย้อน */
export async function undoStep(admin: Admin, batchId: string, actor: Actor): Promise<{ unmapped: number; deactivated: number; order_items: number; remaining: number }> {
  const batches = await loadBatches(admin);
  const b = batches.find((x) => x.id === batchId);
  if (!b || b.undone_at) return { unmapped: 0, deactivated: 0, order_items: 0, remaining: 0 };
  const n = b.parts - 1 - b.undone_parts;
  if (n < 0) { b.undone_at = new Date().toISOString(); await writeKey(admin, BATCHES_KEY, batches); return { unmapped: 0, deactivated: 0, order_items: 0, remaining: 0 }; }
  const part = (await readKey<BatchPart>(admin, partKey(batchId, n))) ?? { pairs: [], created_skus: [], order_items: [] };
  const r = await revertPairs(admin, part.pairs.map((p) => [p[0], p[1], p[2]]), part.order_items, part.created_skus, false);
  b.undone_parts++;
  if (b.undone_parts >= b.parts) b.undone_at = new Date().toISOString();
  await writeKey(admin, BATCHES_KEY, batches);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.undo", batch: batchId, part: n, unmapped: r.unmapped, deactivated_skus: r.deactivated, order_items: r.order_items, changes: part.pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: sku, new: null })) } });
  return { ...r, remaining: b.parts - b.undone_parts };
}

/**
 * ยกเลิกคู่ (เฉพาะที่ยังเป็น SKU เดิมของชุด) · คืนรายการออเดอร์ที่ชุดเติม (ยังเป็น SKU เดิม) · ปิด SKU ที่ชุดสร้าง
 *   onlyUnused = ปิด SKU เฉพาะตัวที่ไม่มีรหัสร้านไหนจับคู่อยู่แล้ว (ย้อนรายตัว — อีกร้านยังใช้ SKU เดียวกันได้)
 */
async function revertPairs(admin: Admin, pairs: [string, string, string][], items: [string, string, string?][], createdSkus: string[], onlyUnused: boolean) {
  let unmapped = 0, deactivated = 0, orderItems = 0;
  const want = new Map(pairs.map(([shop, code, sku]) => [`${shop}|${code}`, sku]));
  const byShop = new Map<string, string[]>();
  for (const [shop, code] of pairs) (byShop.get(shop) ?? byShop.set(shop, []).get(shop)!).push(code);
  const ids: string[] = []; const unignore: string[] = [];
  for (const [shop, codes] of byShop) for (const c of chunks(codes, 200)) {
    const { data } = await admin.from("marketplace_sku_mappings").select("id, marketplace_sku, sku_id, is_active").eq("platform", shop).in("marketplace_sku", c).not("channel_id", "is", null);
    for (const r of (data ?? []) as { id: string; marketplace_sku: string; sku_id: string | null; is_active: boolean | null }[]) {
      const w = want.get(`${shop}|${r.marketplace_sku}`);
      if (w === "" && r.is_active === false && !r.sku_id) unignore.push(r.id);   // ชุดตั้ง "ไม่ต้องจับคู่" → กลับเป็นยังไม่จับคู่
      else if (r.sku_id && w === r.sku_id) ids.push(r.id);
    }
  }
  for (const c of chunks(unignore, 200)) {
    const { error } = await admin.from("marketplace_sku_mappings").update({ is_active: true, updated_at: new Date().toISOString() }).in("id", c);
    if (error) throw new Error(error.message);
    unmapped += c.length;
  }
  for (const c of chunks(ids, 200)) {
    const { error } = await admin.from("marketplace_sku_mappings").update({ sku_id: null, internal_sku: null, match_method: null, updated_at: new Date().toISOString() }).in("id", c);
    if (error) throw new Error(error.message);
    unmapped += c.length;
  }
  const itemSku = new Map(items.map((x) => [x[0], x[1]]));
  for (const c of chunks([...itemSku.keys()], 200)) {
    const { data } = await admin.from("platform_order_items").select("id, matched_sku_id").in("id", c);
    const back = ((data ?? []) as { id: string; matched_sku_id: string | null }[]).filter((r) => r.matched_sku_id && itemSku.get(r.id) === r.matched_sku_id).map((r) => r.id);
    if (back.length) {
      const { error } = await admin.from("platform_order_items").update({ matched_sku_id: null, matched_parent_sku_id: null }).in("id", back);
      if (error) throw new Error(error.message);
      orderItems += back.length;
    }
  }
  let toOff = createdSkus;
  if (onlyUnused && toOff.length) {
    const used = new Set<string>();
    for (const c of chunks(toOff, 200)) {
      const { data } = await admin.from("marketplace_sku_mappings").select("sku_id").in("sku_id", c).eq("is_active", true);
      for (const r of (data ?? []) as { sku_id: string }[]) used.add(r.sku_id);
    }
    toOff = toOff.filter((id) => !used.has(id));
  }
  for (const c of chunks(toOff, 200)) {
    const { data, error } = await admin.from("skus_v2").update({ is_active: false, updated_at: new Date().toISOString() }).in("id", c).select("id");
    if (error) throw new Error(error.message);
    deactivated += (data ?? []).length;
  }
  return { unmapped, deactivated, order_items: orderItems };
}

// ───────────── หน้าผล ─────────────

export type DetailRow = {
  key: string; shop: StockShop; shop_label: string; code: string; label: string; reason: string; action: string;
  batch_sku_id: string; batch_sku_code: string | null; is_new: boolean;
  sku_name: string | null; sku_price: number | null; sku_active: boolean | null; sku_image: string | null; shop_image: string | null;
  /** active = ยังเป็นคู่ของชุด · changed = มีคนเปลี่ยน SKU แล้ว · ignored = ตั้งไม่ต้องจับคู่ · undone = ย้อนแล้ว/ยกเลิกคู่แล้ว */
  status: "active" | "changed" | "ignored" | "undone";
  current_sku_id: string | null; current_sku_code: string | null;
  ok_by: string | null; ok_at: string | null; undone_by: string | null; undone_at: string | null; ignored_by: string | null; ignored_at: string | null;
  /** ขายอยู่ไหม: สถานะรายการบนร้าน · สต็อกบนร้าน · ยอดขาย 1 ปี · ขายล่าสุด · ไม่ได้ขาย (ปิดขาย + ไม่มีขาย 1 ปี) */
  listing_status: string | null; listing_state: ListingState; shop_stock: number | null; sold_365: number; last_sold: string | null; not_selling: boolean;
};
export type BatchDetail = { batch: BatchSummary | null; batches: BatchSummary[]; rows: DetailRow[]; /** SKU ที่ชุดสร้างแต่ยังไม่มีคู่ (บันทึกคู่ไม่สำเร็จ) → ปุ่ม "บันทึกคู่ที่ค้าง" */ unsaved_skus: number };

const r2url = (key: string | null | undefined) => key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=256` : null;

export async function loadBatchDetail(admin: Admin, batchId: string | null): Promise<BatchDetail> {
  const batches = await loadBatches(admin);
  const b = (batchId ? batches.find((x) => x.id === batchId) : batches[0]) ?? null;
  if (!b) return { batch: null, batches, rows: [], unsaved_skus: 0 };
  const [parts, review] = await Promise.all([loadParts(admin, b), readKey<ReviewState>(admin, reviewKey(b.id))]);
  const rev = review ?? {};
  const created = new Set(parts.flatMap((p) => p.created_skus));
  // แถวละรหัส (ทำกลับ = ส่วน redo ซ้ำรหัสเดิม → ใช้แถวแรก)
  const pairs = new Map<string, PairRec>();
  for (const p of parts) if (!p.redo) for (const x of p.pairs) { const k = `${x[0]}|${x[1]}`; if (!pairs.has(k)) pairs.set(k, x); }
  const list = [...pairs.values()];

  // คู่ปัจจุบัน
  const current = new Map<string, { sku: string | null; ignored: boolean }>();
  const byShop = new Map<string, string[]>();
  for (const [shop, code] of list) (byShop.get(shop) ?? byShop.set(shop, []).get(shop)!).push(code);
  await Promise.all([...byShop].flatMap(([shop, codes]) => chunks(codes, 200).map(async (c) => {
    const { data } = await admin.from("marketplace_sku_mappings").select("marketplace_sku, sku_id, is_active").eq("platform", shop).in("marketplace_sku", c);
    for (const r of (data ?? []) as { marketplace_sku: string; sku_id: string | null; is_active: boolean | null }[]) current.set(`${shop}|${r.marketplace_sku}`, { sku: r.is_active === false ? null : r.sku_id, ignored: r.is_active === false });
  })));

  // SKU (ของชุด + ปัจจุบัน)
  const skuIds = [...new Set([...list.map((x) => x[2]).filter(Boolean), ...[...current.values()].map((x) => x.sku).filter((x): x is string => !!x)])];
  type Sk = { id: string; code: string; name_th: string | null; list_price: number | null; is_active: boolean | null; cover_image_r2_key: string | null; parent: { cover_image_r2_key: string | null } | { cover_image_r2_key: string | null }[] | null };
  const sku = new Map<string, Sk>();
  await Promise.all(chunks(skuIds, 200).map(async (c) => {
    const { data } = await admin.from("skus_v2").select("id, code, name_th, list_price, is_active, cover_image_r2_key, parent:parent_skus_v2!skus_v2_parent_sku_id_fkey(cover_image_r2_key)").in("id", c);
    for (const s of (data ?? []) as unknown as Sk[]) sku.set(s.id, s);
  }));

  // รูปบนร้าน (รูปหลักของรายการ)
  const listingIds = [...new Set(list.map((x) => x[5]).filter((x): x is string => !!x))];
  const shopImg = new Map<string, string | null>();
  await Promise.all(chunks(listingIds, 200).map(async (c) => {
    const { data } = await admin.from("platform_catalog_listings").select("id, sp:raw->shopee->>image, lz:raw->lazada->>image, tt:raw->tiktok->>image, ln:raw->line->imageUrls->>0").in("id", c);
    for (const r of (data ?? []) as unknown as { id: string; sp: string | null; lz: string | null; tt: string | null; ln: string | null }[]) shopImg.set(r.id, r.sp ?? r.lz ?? r.tt ?? r.ln ?? null);
  }));

  // ขายอยู่ไหม: สถานะ + สต็อกบนร้าน (อ่านเฉพาะรายการของชุด) · ยอดขาย 1 ปี
  const [stockMap, sold] = await Promise.all([loadListingStock(admin, list.map((x) => ({ shop: x[0], code: x[1], listing_id: x[5] }))), loadSoldMap(admin)]);

  const rows: DetailRow[] = list.filter(([shop]) => isStockShop(shop)).map(([shop, code, skuId, label, reason, listingId, action]) => {
    const k = `${shop}|${code}`;
    const s = skuId ? sku.get(skuId) : undefined; const cm = current.get(k); const cur = cm?.sku ?? null;
    const parent = Array.isArray(s?.parent) ? s?.parent[0] : s?.parent;
    const status: DetailRow["status"] = cm?.ignored ? "ignored" : skuId && cur === skuId ? "active" : cur ? "changed" : "undone";
    const ls = stockMap.get(`${shop}|${code.trim()}`); const so = sold.get(`${shop}|${code.trim()}`);
    const state = listingState(ls?.status);
    const rv = rev[k] ?? {};
    return {
      key: k, shop: shop as StockShop, shop_label: STOCK_SHOP_LABEL[shop as StockShop], code, label: label ?? "", reason: reason ?? "", action: action ?? (created.has(skuId) ? "create_size" : "map"),
      batch_sku_id: skuId, batch_sku_code: s?.code ?? null, is_new: created.has(skuId),
      sku_name: s?.name_th ?? null, sku_price: s?.list_price ?? null, sku_active: s?.is_active ?? null,
      sku_image: r2url(s?.cover_image_r2_key ?? parent?.cover_image_r2_key), shop_image: listingId ? shopImg.get(listingId) ?? null : null,
      status, current_sku_id: cur, current_sku_code: cur ? sku.get(cur)?.code ?? null : null,
      ok_by: rv.ok_by ?? null, ok_at: rv.ok_at ?? null, undone_by: status === "undone" ? rv.undone_by ?? null : null, undone_at: status === "undone" ? rv.undone_at ?? null : null,
      ignored_by: status === "ignored" ? rv.ignored_by ?? null : null, ignored_at: status === "ignored" ? rv.ignored_at ?? null : null,
      listing_status: ls?.status ?? null, listing_state: state, shop_stock: ls?.stock ?? null, sold_365: so?.qty ?? 0, last_sold: so?.last ?? null,
      not_selling: notSelling({ listing_state: state, sold_365: so?.qty ?? 0 }),
    };
  });
  const paired = new Set(list.map((x) => x[2]).filter(Boolean));
  return { batch: b, batches, rows, unsaved_skus: [...created].filter((id) => !paired.has(id)).length };
}

async function batchOrThrow(admin: Admin, batchId: string) {
  const batches = await loadBatches(admin);
  const b = batches.find((x) => x.id === batchId);
  if (!b) throw new Error("ไม่พบชุด");
  if (b.undone_at) throw new Error("ชุดนี้ถูกย้อนทั้งชุดแล้ว");
  return { batches, b };
}

/** ติ๊ก/เอาออก "ตรวจแล้ว" */
export async function setReviewed(admin: Admin, batchId: string, keys: string[], on: boolean, actor: Actor) {
  await batchOrThrow(admin, batchId);
  const rev = (await readKey<ReviewState>(admin, reviewKey(batchId))) ?? {};
  const now = new Date().toISOString();
  for (const k of keys) { const r = (rev[k] ??= {}); if (on) { r.ok_by = actor.name; r.ok_at = now; } else { r.ok_by = null; r.ok_at = null; } }
  await writeKey(admin, reviewKey(batchId), rev);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: on ? "sku_auto_match.reviewed" : "sku_auto_match.unreviewed", batch: batchId, count: keys.length, codes: keys.slice(0, 50) } });
  return { updated: keys.length };
}

/** ย้อนรายตัว: ยกเลิกคู่ · คืนรายการออเดอร์ของรหัสนั้น · ปิด SKU ใหม่ที่ไม่มีรหัสไหนใช้แล้ว */
export async function undoRows(admin: Admin, batchId: string, keys: string[], actor: Actor) {
  const { b } = await batchOrThrow(admin, batchId);
  const parts = await loadParts(admin, b);
  const keySet = new Set(keys);
  const pairs: [string, string, string][] = []; const items: [string, string, string?][] = []; const created = new Set<string>();
  const allCreated = new Set(parts.flatMap((p) => p.created_skus));
  for (const p of parts) {
    for (const x of p.pairs) if (keySet.has(`${x[0]}|${x[1]}`) && !pairs.some((y) => y[0] === x[0] && y[1] === x[1])) { pairs.push([x[0], x[1], x[2]]); if (allCreated.has(x[2])) created.add(x[2]); }
    for (const it of p.order_items) if (it[2] && keySet.has(it[2])) items.push(it);
  }
  const r = await revertPairs(admin, pairs, items, [...created], true);
  const rev = (await readKey<ReviewState>(admin, reviewKey(batchId))) ?? {};
  const now = new Date().toISOString();
  for (const k of keys) { const x = (rev[k] ??= {}); x.undone_by = actor.name; x.undone_at = now; }
  await writeKey(admin, reviewKey(batchId), rev);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.undo_rows", batch: batchId, ...r, changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: sku, new: null })) } });
  return r;
}

/** ทำกลับรายตัว (หลังย้อน): จับคู่ SKU เดิมของชุดอีกครั้ง · เปิด SKU ใหม่ที่ปิดไป · เติมรายการออเดอร์ (จดเป็นส่วนใหม่ของชุด → ย้อนทั้งชุดยังครอบคลุม) */
export async function redoRows(admin: Admin, batchId: string, keys: string[], actor: Actor) {
  const { batches, b } = await batchOrThrow(admin, batchId);
  const parts = await loadParts(admin, b);
  const keySet = new Set(keys);
  const allCreated = new Set(parts.flatMap((p) => p.created_skus));
  const pairs: PairRec[] = [];
  for (const p of parts) if (!p.redo) for (const x of p.pairs) if (keySet.has(`${x[0]}|${x[1]}`) && !pairs.some((y) => y[0] === x[0] && y[1] === x[1])) pairs.push(x);
  const reopen = [...new Set(pairs.map((x) => x[2]).filter((id) => id && allCreated.has(id)))];
  for (const c of chunks(reopen, 200)) {
    const { error } = await admin.from("skus_v2").update({ is_active: true, updated_at: new Date().toISOString() }).in("id", c);
    if (error) throw new Error(error.message);
  }
  const orderItems: [string, string, string][] = [];
  const r = await saveMatches(admin, pairs.map((x) => x[2] ? { shop: x[0] as StockShop, code: x[1], brand_id: null, sku_id: x[2], method: "code" } : { shop: x[0] as StockShop, code: x[1], brand_id: null, sku_id: null, ignore: true }), { collectOrderItems: orderItems });
  await writeKey(admin, partKey(batchId, b.parts), { pairs, created_skus: [], order_items: orderItems, redo: true } satisfies BatchPart);
  b.parts++;
  await writeKey(admin, BATCHES_KEY, batches);
  const rev = (await readKey<ReviewState>(admin, reviewKey(batchId))) ?? {};
  for (const k of keys) if (rev[k]) { rev[k].undone_by = null; rev[k].undone_at = null; rev[k].ignored_by = null; rev[k].ignored_at = null; }
  await writeKey(admin, reviewKey(batchId), rev);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.redo_rows", batch: batchId, saved: r.saved, reopened_skus: reopen.length, order_items: orderItems.length, changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: null, new: sku })) } });
  return { saved: r.saved, reopened: reopen.length, order_items: orderItems.length, skipped: r.skipped };
}

/**
 * บันทึกคู่ที่ค้าง: SKU ที่ชุดสร้างแล้วแต่บันทึกคู่ไม่สำเร็จ (เช่น 2026-12-02 ฐานข้อมูลไม่รับวิธีจับคู่ "auto")
 *   หา "ร้าน|รหัส" บนร้านที่รหัสตรงกับ SKU นั้น (ไม่สนช่องว่าง/ตัวพิมพ์) → บันทึกคู่ + เติมรายการออเดอร์ → จดเป็นส่วนใหม่ของชุด (ย้อนได้)
 */
export async function repairBatch(admin: Admin, batchId: string, actor: Actor) {
  const { batches, b } = await batchOrThrow(admin, batchId);
  const parts = await loadParts(admin, b);
  const paired = new Set(parts.flatMap((p) => p.pairs.map((x) => x[2])));
  const todo = [...new Set(parts.flatMap((p) => p.created_skus))].filter((id) => !paired.has(id));
  if (!todo.length) return { saved: 0, order_items: 0, skus: 0 };
  const skuByUpper = new Map<string, string>();
  for (const c of chunks(todo, 200)) {
    const { data } = await admin.from("skus_v2").select("id, code").in("id", c);
    for (const s of (data ?? []) as { id: string; code: string }[]) skuByUpper.set(s.code.trim().toUpperCase(), s.id);
  }
  const vs = await loadShopVariants(admin);
  const saves: (MatchSave & { label: string; listing_id: string })[] = [];
  for (const v of vs.values()) {
    const id = skuByUpper.get(v.code.trim().toUpperCase());
    if (id) saves.push({ shop: v.shop, code: v.code, brand_id: v.brand, sku_id: id, method: "code", label: v.label, listing_id: v.listing.id });
  }
  const orderItems: [string, string, string][] = []; const pairs: PairRec[] = []; let saved = 0;
  for (const part of chunks(saves, 1000)) {
    const r = await saveMatches(admin, part, { collectOrderItems: orderItems });
    saved += r.saved;
    const savedKeys = new Set(r.previous.map((p) => `${p.shop}|${p.code}`));
    for (const s of part) if (savedKeys.has(`${s.shop}|${s.code}`)) pairs.push([s.shop, s.code, s.sku_id!, s.label, "สร้าง SKU ไซซ์ (บันทึกคู่ที่ค้าง)", s.listing_id, "create_size"]);
  }
  if (pairs.length) {
    await writeKey(admin, partKey(batchId, b.parts), { pairs, created_skus: [], order_items: orderItems } satisfies BatchPart);
    b.parts++; b.mapped += saved; b.order_items += orderItems.length;
    b.failed_notes = (b.failed_notes ?? []).filter((x) => !x.startsWith("บันทึกคู่"));
    await writeKey(admin, BATCHES_KEY, batches);
  }
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.repair", batch: batchId, saved, skus: todo.length, order_items: orderItems.length, changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: null, new: sku })) } });
  return { saved, order_items: orderItems.length, skus: todo.length };
}

/**
 * ตั้ง "ไม่ต้องจับคู่" รายตัว (ตัวที่ไม่ได้ขาย เช่น /1 ที่ปิดขาย) — ตั้งไม่ต้องจับคู่ · คืนรายการออเดอร์ของรหัสนั้น · ปิด SKU ใหม่ที่ไม่มีใครใช้
 *   ย้อน = redoRows (กลับไปจับคู่ SKU เดิมของชุด / แถวที่ชุดตั้งไม่ต้องจับคู่เอง = กลับเป็นไม่ต้องจับคู่)
 */
export async function ignoreRows(admin: Admin, batchId: string, keys: string[], actor: Actor) {
  const { b } = await batchOrThrow(admin, batchId);
  const parts = await loadParts(admin, b);
  const keySet = new Set(keys);
  const allCreated = new Set(parts.flatMap((p) => p.created_skus));
  const items: [string, string, string?][] = []; const created = new Set<string>();
  for (const p of parts) {
    for (const x of p.pairs) if (x[2] && keySet.has(`${x[0]}|${x[1]}`) && allCreated.has(x[2])) created.add(x[2]);
    for (const it of p.order_items) if (it[2] && keySet.has(it[2])) items.push(it);
  }
  const r = await saveMatches(admin, keys.map((k) => { const i = k.indexOf("|"); return { shop: k.slice(0, i) as StockShop, code: k.slice(i + 1), brand_id: null, sku_id: null, ignore: true }; }));
  const back = await revertPairs(admin, [], items, [...created], true);
  const rev = (await readKey<ReviewState>(admin, reviewKey(batchId))) ?? {};
  const now = new Date().toISOString();
  for (const k of keys) { const x = (rev[k] ??= {}); x.ignored_by = actor.name; x.ignored_at = now; }
  await writeKey(admin, reviewKey(batchId), rev);
  await writeAudit(admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_auto_match.ignore_rows", batch: batchId, saved: r.saved, order_items: back.order_items, deactivated_skus: back.deactivated, changes: r.changes.slice(0, 50) } });
  return { saved: r.saved, order_items: back.order_items, deactivated: back.deactivated };
}

// ───────────── สร้างสีใหม่ใต้รุ่น (เจ้าของเลือก 2026-12-03 ข้อ 1-6) ─────────────

type CopyFrom = { id: string; code: string; list_price: number | null; uom_id: string | null; purchase_uom_id: string | null };
export type NewColourRow = NewColourGroup & { copy_from: { code: string; list_price: number | null } | null };

async function allParents(admin: Admin): Promise<Map<string, { id: string; code: string }>> {
  const rows = await fetchAllPages<{ id: string; code: string; is_active: boolean | null }>((a, b) => admin.from("parent_skus_v2").select("id, code, is_active").order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; code: string; is_active: boolean | null }[] | null; error: unknown }>);
  const out = new Map<string, { id: string; code: string }>(); const dup = new Set<string>();
  for (const p of rows) { if (p.is_active === false || !p.code) continue; const k = p.code.trim().toUpperCase(); if (out.has(k)) dup.add(k); else out.set(k, { id: p.id, code: p.code }); }
  for (const k of dup) out.delete(k);   // รหัสรุ่นซ้ำ = ไม่เดา
  return out;
}

/** สีที่ใช้คัดลอกราคา/หน่วย: สีของรุ่นที่ไม่ใช่ไซซ์ ราคามากสุด */
async function copySources(admin: Admin, modelIds: string[]): Promise<Map<string, CopyFrom>> {
  const out = new Map<string, CopyFrom>();
  for (const c of chunks(modelIds, 150)) {
    const { data } = await admin.from("skus_v2").select("id, code, parent_sku_id, list_price, uom_id, purchase_uom_id, vo:attribute_values->variant_option").in("parent_sku_id", c).eq("is_active", true);
    for (const r of (data ?? []) as unknown as (CopyFrom & { parent_sku_id: string; vo: unknown })[]) {
      if (r.vo || /^_|NOSKU/i.test(r.code)) continue;   // ไซซ์ / SKU ชั่วคราว (_NOSKU_…) ไม่ใช้เป็นต้นแบบ
      const cur = out.get(r.parent_sku_id);
      if (!cur || (Number(r.list_price) || 0) > (Number(cur.list_price) || 0)) out.set(r.parent_sku_id, { id: r.id, code: r.code, list_price: r.list_price == null ? null : Number(r.list_price), uom_id: r.uom_id, purchase_uom_id: r.purchase_uom_id });
    }
  }
  return out;
}

/** สีที่ขาด (รุ่นมีแล้ว) จากคิวรหัสบนร้านที่ระบบเดาไม่ได้ (ไม่นับตัวที่ไม่ได้ขาย) */
export async function loadNewColours(admin: Admin): Promise<{ groups: NewColourRow[]; orphans: OrphanRow[] }> {
  const [all, parents] = await Promise.all([plannedQueue(admin), allParents(admin)]);
  const items = all.filter((x) => !x.item.suggestion && x.plan.action === "skip").map((x) => ({ key: x.item.key, shop: x.item.shop, code: x.item.code, brand_id: x.item.brand_id, label: x.item.label, listing_id: x.item.listing_id }));
  // รหัสที่มีแล้ว: เช็กเฉพาะรหัสสี/ไซซ์ที่จะสร้าง
  const pre = groupNewColours(items, parents, new Set());
  const want = [...new Set(pre.flatMap((g) => [g.colour_code, ...g.items.map((i) => i.sku_code)]))];
  const existing = new Set<string>();
  for (const c of chunks(want, 300)) {
    const { data } = await admin.from("skus_v2").select("code").in("code", c);
    for (const r of (data ?? []) as { code: string }[]) existing.add(r.code.trim().toUpperCase());
  }
  const groups = groupNewColours(items, parents, existing).map((g) => ({ ...g, items: g.items.filter((i) => !existing.has(i.sku_code) || i.sku_code === g.colour_code) }));
  const src = await copySources(admin, [...new Set(groups.map((g) => g.model_id))]);
  const orphans = await loadOrphans(admin, parents);
  return { groups: groups.map((g) => { const c = src.get(g.model_id); return { ...g, copy_from: c ? { code: c.code, list_price: c.list_price } : null }; }), orphans };
}

/** สร้างสีที่เลือก (ทีละส่วน ~20 สี/ครั้ง) → สร้าง SKU สี + ไซซ์ (คัดลอกราคา/หน่วยจากสีของรุ่น) → จับคู่ · จดเป็นชุดจับคู่อัตโนมัติ (หน้าผล/ย้อนได้) */
export async function createNewColoursStep(admin: Admin, opts: { batch: string; colours: { colour_code: string; name: string }[]; actor: Actor }): Promise<{ created: number; mapped: number; done: string[]; errors: string[] }> {
  const started = Date.now();
  const batches = await loadBatches(admin);
  let cur = batches.find((b) => b.id === opts.batch);
  if (cur?.undone_at) throw new Error("ชุดนี้ถูกย้อนแล้ว");
  if (!cur) { cur = { id: opts.batch, at: new Date().toISOString(), by: opts.actor.name, mapped: 0, created: 0, order_items: 0, parts: 0, undone_parts: 0, failed_bases: [], failed_notes: [], scope: "สร้างสีใหม่ใต้รุ่น", undone_at: null }; batches.unshift(cur); }
  const want = new Map(opts.colours.map((c) => [c.colour_code.trim().toUpperCase(), c.name.trim()]));
  const { groups } = await loadNewColours(admin);
  const pick = groups.filter((g) => want.has(g.colour_code)).slice(0, 25);
  const src = await copySources(admin, [...new Set(pick.map((g) => g.model_id))]);
  const errors: string[] = []; const createdIds: string[] = []; const done: string[] = [];
  const saves: (MatchSave & { label: string; reason: string; listing_id: string; action: string })[] = [];
  for (const g of pick) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const name = want.get(g.colour_code) || g.name;
    if (!name) { errors.push(`${g.colour_code}: ยังไม่มีชื่อสี — ข้าม`); done.push(g.colour_code); continue; }
    const c = src.get(g.model_id);
    const price = c?.list_price ?? null;
    const rows = [
      { code: g.colour_code, color: name, list_price: price, name_th: g.colour_code },
      ...g.sizes.map((sz) => ({ code: g.colour_code + sz, color: name, dim2_value: sz, dim2_code: sz, list_price: price, name_th: nameWithSize(g.colour_code, sz) ?? g.colour_code + sz })),
    ];
    const res = await createVariantSkus(admin, { parent_sku_id: g.model_id, dimension2_name: "ไซซ์", rows, actor: opts.actor, via: "sku_new_colour", copy: c ? { uom_id: c.uom_id, purchase_uom_id: c.purchase_uom_id } : undefined });
    done.push(g.colour_code);
    if (!res.ok) { errors.push(`${g.colour_code}: ${res.error}`); continue; }
    const skipped = new Set(res.skipped.map((x) => x.toUpperCase()));
    for (const x of res.skus) if (!skipped.has(x.code.toUpperCase())) createdIds.push(x.id);
    const idBy = new Map(res.skus.map((x) => [x.code.toUpperCase(), x.id]));
    for (const it of g.items) {
      const id = idBy.get(it.sku_code);
      if (id) saves.push({ shop: it.shop as StockShop, code: it.code, brand_id: it.brand_id, sku_id: id, method: "code", label: it.label, reason: `สร้างสีใหม่ ${g.colour_code} (${name}) ใต้รุ่น ${g.model_code}`, listing_id: it.listing_id, action: "new_color" });
    }
  }
  let mapped = 0; const orderItems: [string, string, string][] = []; const pairs: PairRec[] = [];
  for (const part of chunks(saves, 1000)) {
    try {
      const r = await saveMatches(admin, part, { collectOrderItems: orderItems });
      mapped += r.saved;
      const savedKeys = new Set(r.previous.map((p) => `${p.shop}|${p.code}`));
      for (const x of part) if (savedKeys.has(`${x.shop}|${x.code}`)) pairs.push([x.shop, x.code, x.sku_id ?? "", x.label, x.reason, x.listing_id, x.action]);
    } catch (e) { errors.push(`บันทึกคู่: ${(e as Error).message}`); }
  }
  if (mapped || createdIds.length) {
    await writeKey(admin, partKey(opts.batch, cur.parts), { pairs, created_skus: createdIds, order_items: orderItems } satisfies BatchPart);
    cur.parts++; cur.mapped += mapped; cur.created += createdIds.length; cur.order_items += orderItems.length;
    await writeAudit(admin, { action: "create", entityType: "skus_v2", entityId: null, actorId: opts.actor.id, actorName: opts.actor.name, metadata: { what: "sku_new_colour.create", batch: opts.batch, colours: done.length, created_skus: createdIds.length, mapped, errors: errors.slice(0, 10), changes: pairs.slice(0, 50).map(([shop, code, sku]) => ({ field: `${shop}:${code}`, old: null, new: sku })) } });
  }
  cur.failed_notes = [...(cur.failed_notes ?? []), ...errors].slice(0, 200);
  await writeKey(admin, BATCHES_KEY, batches.slice(0, 20));
  return { created: createdIds.length, mapped, done, errors };
}

// ───────────── ผูก SKU สีที่ยังไม่ผูกรุ่น (ข้อ 6) ─────────────

export type OrphanRow = { sku_id: string; code: string; model_id: string; model_code: string };
const ORPHAN_LINKS_KEY = "sku_orphan_links";

/** SKU ที่ไม่ได้ผูกรุ่น และรหัสตัดท่อนท้ายแล้วตรงกับรุ่นเดียว (MPU21-01 → MPU21) */
async function loadOrphans(admin: Admin, parents: Map<string, { id: string; code: string }>): Promise<OrphanRow[]> {
  const rows = await fetchAllPages<{ id: string; code: string }>((a, b) => admin.from("skus_v2").select("id, code").is("parent_sku_id", null).eq("is_active", true).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; code: string }[] | null; error: unknown }>);
  const out: OrphanRow[] = [];
  for (const r of rows) {
    const c = r.code.trim().toUpperCase();
    const m = c.replace(/[-_][^-_]+$/, "");
    if (!m || m === c) continue;
    const p = parents.get(m);
    if (p) out.push({ sku_id: r.id, code: r.code, model_id: p.id, model_code: p.code });
  }
  return out;
}

export async function linkOrphans(admin: Admin, skuIds: string[], actor: Actor): Promise<{ link_id: string; linked: number }> {
  const parents = await allParents(admin);
  const orphans = (await loadOrphans(admin, parents)).filter((o) => skuIds.includes(o.sku_id));
  let linked = 0;
  const byModel = new Map<string, string[]>();
  for (const o of orphans) (byModel.get(o.model_id) ?? byModel.set(o.model_id, []).get(o.model_id)!).push(o.sku_id);
  for (const [model, ids] of byModel) for (const c of chunks(ids, 200)) {
    const { data, error } = await admin.from("skus_v2").update({ parent_sku_id: model, updated_at: new Date().toISOString() }).in("id", c).is("parent_sku_id", null).select("id");
    if (error) throw new Error(error.message);
    linked += (data ?? []).length;
  }
  const link_id = `ol-${Date.now().toString(36)}`;
  const list = (await readKey<{ id: string; at: string; by: string | null; ids: string[]; undone_at?: string | null }[]>(admin, ORPHAN_LINKS_KEY)) ?? [];
  list.unshift({ id: link_id, at: new Date().toISOString(), by: actor.name, ids: orphans.map((o) => o.sku_id) });
  await writeKey(admin, ORPHAN_LINKS_KEY, list.slice(0, 20));
  await writeAudit(admin, { action: "update", entityType: "skus_v2", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_orphan_link", link_id, linked, changes: orphans.slice(0, 50).map((o) => ({ field: `${o.code}.parent`, old: null, new: o.model_code })) } });
  return { link_id, linked };
}

export async function unlinkOrphans(admin: Admin, linkId: string, actor: Actor): Promise<{ unlinked: number }> {
  const list = (await readKey<{ id: string; at: string; by: string | null; ids: string[]; undone_at?: string | null }[]>(admin, ORPHAN_LINKS_KEY)) ?? [];
  const rec = list.find((x) => x.id === linkId);
  if (!rec || rec.undone_at) return { unlinked: 0 };
  let unlinked = 0;
  for (const c of chunks(rec.ids, 200)) {
    const { data, error } = await admin.from("skus_v2").update({ parent_sku_id: null, updated_at: new Date().toISOString() }).in("id", c).select("id");
    if (error) throw new Error(error.message);
    unlinked += (data ?? []).length;
  }
  rec.undone_at = new Date().toISOString();
  await writeKey(admin, ORPHAN_LINKS_KEY, list);
  await writeAudit(admin, { action: "update", entityType: "skus_v2", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_orphan_unlink", link_id: linkId, unlinked } });
  return { unlinked };
}
