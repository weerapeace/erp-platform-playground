/**
 * ศูนย์โปรโมชันทุกร้าน — ตัวดึง + ตัวโหลด (ของกลาง · server เท่านั้น) · กติกา pure = lib/promo-center · หน้า /master/promotions
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-01 (แบบ A + ข้อ 1,2,3,5,6) · รอบ 1 = อ่านอย่างเดียว ⚠️ ไม่สร้าง/แก้/ปิดโปรบนร้าน
 *   syncAllPromos     ดึงโปร Shopee (lib/marketing-promos-server) + Lazada + TikTok พร้อมกัน → marketing_promotions / marketing_promotion_items
 *                     ผลรอบล่าสุดเก็บ ui_config "promo_center_sync" (โชว์บนหน้า: ร้านไหนดึงได้/ติดอะไร เช่น TikTok ยังไม่เปิดสิทธิ์)
 *   notifyPromoReminders  แจ้งเตือนกระดิ่ง: โปรจะเริ่ม/จะจบใน 24 ชม. · คูปองใช้ไป ≥ 90% (กฎแจ้งเตือน promo.reminder · ไม่ตั้ง = แอดมิน) · กันซ้ำด้วยช่อง notified
 *   loadPromoCenter   รายการโปรตามช่วง + โปรทับกัน + ต่ำกว่าทุน (เฉพาะคนมีสิทธิ์ดูทุน) + ชุดปกโปร (promo_cover_campaigns) ในปฏิทินเดียวกัน
 *   loadPromoItems    สินค้าในโปร 1 ตัว (ชื่อบนร้าน · ตัวเลือก · รหัส · ราคาโปร · ทุน · ทับกับโปรไหน)
 * ต้นทุนต่อชิ้น = loadSkuCosts (lib/order-profit-server · ตัวเดียวกับหน้ากำไร-ขาดทุน) · รหัสบนร้าน → SKU = คู่ใน marketplace_sku_mappings ก่อน แล้วค่อยรหัสตรง
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { lazApiGet, lazErrorText } from "@/lib/lazada";
import { ttsErrorText } from "@/lib/tiktok-shop";
import { rawFromSlim, loadStockMappings } from "@/lib/online-stock-server";
import { mapKey } from "@/lib/online-stock-match";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { loadSkuCosts, type SkuCostInfo } from "@/lib/order-profit-server";
import { ruleRecipients } from "@/lib/notify-recipients";
import type { PromoItemRow, PromoKind, PromoRow } from "@/lib/shopee-promos";
import type { StockShop } from "@/lib/online-stock";
import { lazConnHealth } from "@/lib/lazada";
import {
  PRICE_KINDS, PROMO_KIND_META, PROMO_PLATFORM_LABEL, REMINDER_LABEL, costFlag, DAY_MS, PROMO_ALIAS_KEY, emptyAgg, orderItemRef, promoItemMatcher, resultWindows, worthVerdict,
  type PromoAliases, type ResultAgg, type ResultWindows, type Verdict, effectivePromoPrice, itemKey, parseLazFlash, parseLazFlexi, parseLazVouchers,
  promoKey, promoKeyFromCoverNote, promoOverlaps, promoPhase, promoTitle, remindersDue, ttsPromoItems, ttsPromoToRow,
  type CostFlag, type Notified, type PromoPhase, type PromoPlatform, type ReminderKind,
} from "@/lib/promo-center";
import { replacePromoItems, savePromoRows, syncShopeePromos, type PromoSyncResult } from "@/lib/marketing-promos-server";
import { getPlatformId, lazTokenOrReason, listLazCredRows } from "@/app/api/lazada/shared";
import { lazadaConnectedBrandIds } from "@/app/api/lazada/orders-sync";
import { ttsConnectedBrandIds, ttsShopPromotions, ttsTokenOrReason } from "@/app/api/tiktok-shop/shared";

type Admin = ReturnType<typeof supabaseAdmin>;
const chunk = <T,>(xs: readonly T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
export const PROMO_SYNC_KEY = "promo_center_sync";
export const EVENT_REMINDER = "promo.reminder";
export type PromoSyncState = { at: string; results: (PromoSyncResult & { brand_name?: string | null })[] };

// ───────── Lazada ─────────
type LazParse = (j: unknown) => { rows: PromoRow[]; total: number; items?: Map<string, PromoItemRow[]> };
/** สถานะ → ดึงกี่หน้า (กำลังจะมา/กำลังใช้ ครบ · จบแล้ว/ระงับ แค่ล่าสุด) */
const LAZ_STATUS_PAGES: [string, number][] = [["NOT_START", 10], ["ONGOING", 10], ["SUSPEND", 1], ["FINISH", 2]];
/** โค้ดส่วนลด (CODE_VOUCHER) Lazada ไม่ให้ถามประวัติ (E023 "not support query history" · เจอ 2026-12-02) → ถามแค่ยังไม่เริ่ม/กำลังใช้ */
const LAZ_LIVE_ONLY = new Set(["NOT_START", "ONGOING"]);
async function lazList(gateway: Parameters<typeof lazApiGet>[0], token: string, path: string, parse: LazParse, extra: Record<string, string> = {}, liveOnly = false) {
  const rows: PromoRow[] = []; const items = new Map<string, PromoItemRow[]>();
  for (const [status, pages] of LAZ_STATUS_PAGES) {
    if (liveOnly && !LAZ_LIVE_ONLY.has(status)) continue;
    for (let page = 1; page <= pages; page++) {
      const r = parse(await lazApiGet(gateway, path, token, { ...extra, status, cur_page: String(page), page_size: "50" }));
      rows.push(...r.rows); for (const [k, v] of r.items ?? []) items.set(k, v);
      if (!r.rows.length || page * 50 >= r.total) break;
    }
  }
  return { rows, items };
}

export async function syncLazadaPromos(admin: Admin, opts: { deadline: number }): Promise<PromoSyncResult[]> {
  const pid = await getPlatformId(admin, "lazada");
  if (!pid) return [];
  const creds = await listLazCredRows(admin, pid);
  const sellerOf = new Map(creds.map((c) => [c.brand_id, String((c.meta as { seller_id?: unknown } | null)?.seller_id ?? c.brand_id)]));
  const out: PromoSyncResult[] = [];
  for (const brandId of await lazadaConnectedBrandIds(admin, pid)) {
    if (Date.now() > opts.deadline) { out.push({ platform: "lazada", brand_id: brandId, ok: false, errors: ["หมดเวลารอบนี้"] }); continue; }
    const tok = await lazTokenOrReason(admin, brandId, pid, null);
    if (!tok.ok) { out.push({ platform: "lazada", brand_id: brandId, ok: false, errors: [tok.reason] }); continue; }
    const errors: string[] = []; const rows: PromoRow[] = []; const flashItems = new Map<string, PromoItemRow[]>();
    const parts: [string, () => Promise<{ rows: PromoRow[]; items: Map<string, PromoItemRow[]> }>][] = [
      ["คูปองเก็บได้", () => lazList(tok.gateway, tok.accessToken, "/promotion/vouchers/get", parseLazVouchers, { voucher_type: "COLLECTIBLE_VOUCHER" })],
      ["โค้ดส่วนลด", () => lazList(tok.gateway, tok.accessToken, "/promotion/vouchers/get", parseLazVouchers, { voucher_type: "CODE_VOUCHER" }, true)],
      ["Flexi Combo", () => lazList(tok.gateway, tok.accessToken, "/promotion/flexicombo/list", parseLazFlexi)],
      ["Flash Sale ของร้าน", () => lazList(tok.gateway, tok.accessToken, "/promotion/storeflashsale/list", parseLazFlash)],
    ];
    // ทีละตัว (Lazada จำกัดความถี่ต่อวินาที)
    for (const [label, fn] of parts) {
      try { const r = await fn(); rows.push(...r.rows); for (const [k, v] of r.items) flashItems.set(k, v); }
      catch (e) { errors.push(`${label}: ${lazErrorText(e)}`); }
    }
    const saved = await savePromoRows(admin, "lazada", brandId, sellerOf.get(brandId) ?? brandId, rows, errors);
    let items = 0;
    for (const r of rows) {
      if (r.kind !== "flash_sale" || !["ongoing", "upcoming"].includes(promoPhase(r))) continue;
      const its = flashItems.get(r.promo_id) ?? [];
      const err = await replacePromoItems(admin, "lazada", r.kind, r.promo_id, its);
      if (err) errors.push(err); else items += its.length;
    }
    out.push({ platform: "lazada", brand_id: brandId, ok: errors.length < parts.length, saved, items, ...(errors.length ? { errors } : {}) });
  }
  return out;
}

// ───────── TikTok ─────────
export async function syncTiktokPromos(admin: Admin, opts: { deadline: number }): Promise<PromoSyncResult[]> {
  const pid = await getPlatformId(admin, "tiktok");
  if (!pid) return [];
  const out: PromoSyncResult[] = [];
  for (const brandId of await ttsConnectedBrandIds(admin, pid)) {
    if (Date.now() > opts.deadline) { out.push({ platform: "tiktok", brand_id: brandId, ok: false, errors: ["หมดเวลารอบนี้"] }); continue; }
    const tok = await ttsTokenOrReason(admin, brandId, pid, null);
    if (!tok.ok) { out.push({ platform: "tiktok", brand_id: brandId, ok: false, errors: [tok.reason] }); continue; }
    const shop = tok.meta.shops?.[0];
    if (!shop?.cipher) { out.push({ platform: "tiktok", brand_id: brandId, ok: false, errors: ["ยังไม่รู้รหัสร้าน TikTok (เชื่อมต่อใหม่อีกครั้ง)"] }); continue; }
    try {
      const { promos } = await ttsShopPromotions(tok.accessToken, shop.cipher, true);
      const errors: string[] = [];
      const rows = promos.map(ttsPromoToRow);
      const saved = await savePromoRows(admin, "tiktok", brandId, shop.id || shop.cipher, rows, errors);
      let items = 0;
      for (const p of promos) {
        const kind = ttsPromoToRow(p).kind;
        if (!PRICE_KINDS.has(kind) || p.products == null) continue;
        const its = ttsPromoItems(p);
        const err = await replacePromoItems(admin, "tiktok", kind, p.id, its);
        if (err) errors.push(err); else items += its.length;
      }
      out.push({ platform: "tiktok", brand_id: brandId, ok: !errors.length, saved, items, ...(errors.length ? { errors } : {}) });
    } catch (e) {
      const code = String((e as { code?: unknown })?.code ?? "");
      const needScope = code === "105005" || /access scope/i.test(String((e as Error)?.message ?? ""));
      out.push({ platform: "tiktok", brand_id: brandId, ok: false, need_scope: needScope, errors: [needScope
        ? "ยังไม่ได้เปิดสิทธิ์ดูโปรโมชันของแอป TikTok — เปิด \"Promotion Information\" ที่ Partner Center › แอปของเรา › จัดการ API › เผยแพร่ แล้วกดตัดการเชื่อมต่อ+เชื่อมต่อร้าน TikTok ใหม่"
        : `ดึงโปรจาก TikTok ไม่ได้: ${ttsErrorText(e)}`] });
    }
  }
  return out;
}

/** ดึงโปรทุกร้านพร้อมกัน + จดผลรอบนี้ (ui_config promo_center_sync) */
export async function syncAllPromos(admin: Admin, opts: { deadline: number }): Promise<PromoSyncState> {
  const safe = async (platform: string, fn: () => Promise<PromoSyncResult[]>): Promise<PromoSyncResult[]> => {
    try { return await fn(); } catch (e) { return [{ platform, brand_id: "", ok: false, errors: [`ดึงไม่สำเร็จ: ${(e as Error)?.message ?? e}`] }]; }
  };
  const parts = await Promise.all([
    safe("shopee", () => syncShopeePromos(admin, opts)), safe("lazada", () => syncLazadaPromos(admin, opts)), safe("tiktok", () => syncTiktokPromos(admin, opts)),
  ]);
  const [{ data: br }, { data: prevRow }] = await Promise.all([
    admin.from("brands").select("id, name"),
    admin.from("ui_config").select("value").eq("key", PROMO_SYNC_KEY).maybeSingle(),
  ]);
  const nameOf = new Map(((br ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const state: PromoSyncState = { at: new Date().toISOString(), results: parts.flat().map((r) => ({ ...r, brand_name: nameOf.get(r.brand_id) ?? null })) };
  await admin.from("ui_config").upsert({ key: PROMO_SYNC_KEY, value: state, updated_at: state.at }, { onConflict: "key" });
  try { await notifySyncFailures(admin, (prevRow as { value?: PromoSyncState } | null)?.value ?? null, state); }
  catch (e) { console.error("[promo-center] notify sync failures", e); }
  return state;
}

/** แจ้งเตือน "ดึงโปรร้านไม่ได้" (สเปก 4.4) — เฉพาะร้านที่รอบก่อนดึงได้ (หรือยังไม่เคยดึง) แล้วรอบนี้ดึงไม่ได้ · ร้านที่ติดอยู่แล้วไม่เตือนซ้ำทุกรอบ */
async function notifySyncFailures(admin: Admin, prev: PromoSyncState | null, now: PromoSyncState): Promise<void> {
  const wasOk = new Map((prev?.results ?? []).map((r) => [`${r.platform}|${r.brand_id}`, r.ok]));
  const fresh = now.results.filter((r) => !r.ok && wasOk.get(`${r.platform}|${r.brand_id}`) !== false && !(r.errors ?? []).every((e) => e === "หมดเวลารอบนี้"));
  if (!fresh.length) return;
  const { ids, source } = await ruleRecipients(admin, EVENT_REMINDER);
  if (source === "off" || !ids.length) return;
  const lines = fresh.map((r) => `${PROMO_PLATFORM_LABEL[r.platform as PromoPlatform] ?? r.platform}${r.brand_name ? ` · ${r.brand_name}` : ""}: ${(r.errors ?? ["ดึงไม่ได้"])[0]}`);
  const { error } = await admin.rpc("erp_notify", {
    p_user_ids: ids, p_event_type: EVENT_REMINDER, p_title: `โปรโมชัน: ดึงโปรไม่ได้ ${fresh.length} ร้าน`, p_body: lines.join("\n"),
    p_link_url: "/master/promotions", p_entity_type: "promotion", p_entity_id: null, p_priority: "normal",
  });
  if (error) console.error("[promo-center] erp_notify sync:", error.message);
}

// ───────── แจ้งเตือน ─────────
type RemindRow = { platform: string; kind: string; promo_id: string; name: string | null; code: string | null; status: string | null; start_at: string | null; end_at: string | null; usage_quantity: number | null; current_usage: number | null; notified: Notified | null; brand_id: string | null };
export async function notifyPromoReminders(admin: Admin, now = Date.now()): Promise<{ sent: number; promos: number }> {
  const soon = new Date(now + 24 * 3600_000).toISOString();
  const { data, error } = await admin.from("marketing_promotions")
    .select("platform, kind, promo_id, name, code, status, start_at, end_at, usage_quantity, current_usage, notified, brand_id")
    .gt("end_at", new Date(now).toISOString()).lt("start_at", soon).limit(2000);
  if (error) throw new Error(error.message);
  const due: { p: RemindRow; kinds: ReminderKind[]; note?: string }[] = [];
  const skip = (p: RemindRow) => p.platform === "shopee" && p.kind === "flash_sale" && p.status === "deleted";
  const rows = ((data ?? []) as RemindRow[]).filter((p) => !skip(p));
  for (const p of rows) {
    const kinds = remindersDue(p, now);
    if (kinds.length) due.push({ p, kinds });
  }
  const add = (p: RemindRow, k: ReminderKind, note?: string) => {
    const d = due.find((x) => x.p === p);
    if (d) { d.kinds.push(k); if (note) d.note = d.note ? `${d.note} · ${note}` : note; } else due.push({ p, kinds: [k], note });
  };
  // พบโปรขายขาดทุนใหม่ (ทุน = ตัวเดียวกับหน้ากำไร) — เตือนครั้งเดียวต่อช่วงเวลาโปร
  try {
    const c = await loadPromoCenter(admin, { from: new Date(now).toISOString(), to: new Date(now + 45 * DAY_MS).toISOString(), withCost: true, now });
    for (const cp of c.promos) {
      if (!cp.cost || cp.cost.below <= 0 || !["ongoing", "upcoming"].includes(cp.phase)) continue;
      let p = rows.find((r) => promoKey(r) === cp.key);
      if (!p) {
        const { data: one } = await admin.from("marketing_promotions").select("platform, kind, promo_id, name, code, status, start_at, end_at, usage_quantity, current_usage, notified, brand_id")
          .eq("platform", cp.platform).eq("kind", cp.kind).eq("promo_id", cp.promo_id).maybeSingle();
        if (!one) continue; p = one as RemindRow; rows.push(p);
      }
      if ((p.notified ?? {}).loss !== (p.end_at ?? "")) add(p, "loss", `${cp.cost.below} สินค้าราคาโปรต่ำกว่าทุน`);
    }
  } catch (e) { console.error("[promo-center] loss check", e); }
  // โปรจบใน 24 ชม. ที่ผ่านมา (ยาวเกิน 1 วัน) + สรุปผล
  const { data: ended } = await admin.from("marketing_promotions")
    .select("platform, kind, promo_id, name, code, status, start_at, end_at, usage_quantity, current_usage, notified, brand_id")
    .gt("end_at", new Date(now - DAY_MS).toISOString()).lte("end_at", new Date(now).toISOString()).in("kind", ["voucher", "discount", "flash_sale", "bundle"]).limit(300);
  const endedRows = ((ended ?? []) as RemindRow[]).filter((p) => !skip(p) && promoPhase(p, now) === "ended"
    && (p.notified ?? {}).ended !== p.end_at && p.start_at && Date.parse(p.end_at!) - Date.parse(p.start_at) > DAY_MS);
  if (endedRows.length) {
    let res = new Map<string, PromoResult>();
    try { res = await loadPromoResults(admin, endedRows.filter((p) => PRICE_KINDS.has(p.kind as PromoKind)).map((p) => promoKey(p)).slice(0, 30), { withCost: false, now }); }
    catch (e) { console.error("[promo-center] ended results", e); }
    for (const p of endedRows) {
      const r = res.get(promoKey(p));
      const note = r?.during ? `ขาย ${r.during.units.toLocaleString("th-TH")} ชิ้น ฿${Math.round(r.during.sales).toLocaleString("th-TH")}`
        : p.usage_quantity ? `ใช้ไป ${(p.current_usage ?? 0).toLocaleString("th-TH")}/${p.usage_quantity.toLocaleString("th-TH")}` : undefined;
      add(p, "ended", note);
    }
  }
  if (!due.length) return { sent: 0, promos: 0 };
  const { ids, source } = await ruleRecipients(admin, EVENT_REMINDER);
  if (source !== "off" && ids.length) {
    const aliases = await loadAliases(admin);
    const lines = due.slice(0, 12).map(({ p, kinds, note }) => `${PROMO_PLATFORM_LABEL[p.platform as PromoPlatform] ?? p.platform} · ${PROMO_KIND_META[p.kind as PromoKind]?.short ?? p.kind} "${aliases[promoKey(p)] ?? promoTitle(p)}" — ${kinds.map((k) => REMINDER_LABEL[k]).join(", ")}${note ? ` (${note})` : ""}`);
    const count = (k: ReminderKind) => due.filter((d) => d.kinds.includes(k)).length;
    const title = (["loss", "start", "end", "quota", "idle", "ended"] as ReminderKind[]).map((k) => count(k) ? `${REMINDER_LABEL[k]} ${count(k)}` : "").filter(Boolean).join(" · ");
    const { error: nErr } = await admin.rpc("erp_notify", {
      p_user_ids: ids, p_event_type: EVENT_REMINDER, p_title: `โปรโมชัน: ${title}`,
      p_body: lines.join("\n") + (due.length > 12 ? `\n…และอีก ${due.length - 12} รายการ` : ""),
      p_link_url: "/master/promotions", p_entity_type: "promotion", p_entity_id: null, p_priority: due.some((d) => d.kinds.includes("start") || d.kinds.includes("loss")) ? "high" : "normal",
    });
    if (nErr) console.error("[promo-center] erp_notify:", nErr.message);
  }
  for (const { p, kinds } of due) {
    const n: Notified = { ...(p.notified ?? {}) };
    for (const k of kinds) n[k] = (k === "start" ? p.start_at : p.end_at) ?? "";
    await admin.from("marketing_promotions").update({ notified: n }).eq("platform", p.platform).eq("kind", p.kind).eq("promo_id", p.promo_id);
  }
  return { sent: source === "off" ? 0 : ids.length, promos: due.length };
}

// ───────── โหลดหน้า ─────────
type DbPromo = PromoRow & { platform: string; brand_id: string | null; account_id: string; updated_at: string; items_synced_at: string | null };
type DbItem = PromoItemRow & { platform: string; kind: string; promo_id: string };
export type ItemCost = {
  listing_id: string | null; listing_title: string | null; variant_label: string | null; sku_id: string | null; sku_code: string | null; parent_code: string | null;
  image: string | null; original_price: number | null; price: number | null; unit_cost: number | null; flag: CostFlag;
};

/** สินค้าในโปร → รายการบนร้าน/ตัวเลือก/SKU/ทุน (withCost=false ไม่ถามทุนเลย) */
export async function resolveItemCosts(admin: Admin, items: readonly DbItem[], withCost: boolean): Promise<Map<string, ItemCost>> {
  const out = new Map<string, ItemCost>();
  if (!items.length) return out;
  const { data: pf } = await admin.from("erp_platforms").select("id, code").in("code", ["shopee", "lazada", "tiktok", "line_shopping"]);
  const pidOf = new Map(((pf ?? []) as { id: string; code: string }[]).map((p) => [p.code, p.id]));
  const codeOfPid = new Map([...pidOf].map(([c, id]) => [id, c]));
  type Slim = { id: string; platform_id: string; external_product_id: string | null; title: string | null; matched_parent_sku_id: string | null; lz?: unknown; tt?: unknown; ln?: unknown; spm?: unknown; spsku?: unknown; spid?: unknown; spst?: unknown; spi?: unknown };
  const listingOf = new Map<string, Slim>();
  const byPlatform = new Map<string, Set<string>>();
  for (const it of items) (byPlatform.get(it.platform) ?? byPlatform.set(it.platform, new Set()).get(it.platform)!).add(it.item_id);
  for (const [platform, ids] of byPlatform) {
    const pid = pidOf.get(platform); if (!pid) continue;
    for (const part of chunk([...ids], 150)) {
      const { data } = await admin.from("platform_catalog_listings")
        .select("id, platform_id, external_product_id, title, matched_parent_sku_id, lz:raw->lazada->skus, tt:raw->tiktok->skus, spm:raw->shopee->models, spsku:raw->shopee->item_sku, spid:raw->shopee->item_id")
        .eq("platform_id", pid).in("external_product_id", part);
      for (const l of (data ?? []) as Slim[]) if (l.external_product_id) listingOf.set(`${platform}|${l.external_product_id}`, l);
    }
  }
  // ตัวเลือกของแต่ละรายการ
  type V = { listing: Slim | null; label: string | null; code: string | null; list: number | null };
  const vOf = new Map<string, V>();
  for (const it of items) {
    const l = listingOf.get(`${it.platform}|${it.item_id}`) ?? null;
    let label: string | null = null, code: string | null = null, list: number | null = null;
    if (l) {
      const vars = shopVariantsOf(it.platform, rawFromSlim(codeOfPid.get(l.platform_id) as StockShop, l as never));
      const v = it.model_id ? vars.find((x) => x.key === it.model_id) : vars.length === 1 ? vars[0] : null;
      if (v) { label = v.label; code = v.sku; list = v.price; }
    }
    vOf.set(itemKey(it), { listing: l, label, code, list });
  }
  // รหัสบนร้าน → SKU
  const maps = await loadStockMappings(admin);
  const codes = [...new Set([...vOf.values()].map((v) => v.code).filter((c): c is string => !!c))];
  const skuByCode = new Map<string, string>();
  for (const part of chunk(codes, 200)) {
    const { data } = await admin.from("skus_v2").select("id, code").in("code", part);
    for (const s of (data ?? []) as { id: string; code: string }[]) skuByCode.set(s.code, s.id);
  }
  const skuOfItem = new Map<string, string>();
  for (const it of items) {
    const v = vOf.get(itemKey(it))!;
    if (!v.code) continue;
    const m = maps.get(mapKey(it.platform, v.code));
    const id = m?.is_active !== false && m?.sku_id ? m.sku_id : skuByCode.get(v.code);
    if (id) skuOfItem.set(itemKey(it), id);
  }
  const costs = await loadSkuCosts(admin, [...new Set(skuOfItem.values())], withCost);
  // ไม่รู้ SKU แต่รายการจับคู่รุ่นไว้ → ทุนรุ่น
  const parentIds = [...new Set([...vOf.values()].map((v) => v.listing?.matched_parent_sku_id).filter((x): x is string => !!x))];
  const parentOf = new Map<string, { code: string | null; cost: number | null }>();
  for (const part of chunk(parentIds, 200)) {
    const { data } = await admin.from("parent_skus_v2").select("id, code, product_cost").in("id", part);
    for (const p of (data ?? []) as { id: string; code: string | null; product_cost: number | null }[]) parentOf.set(p.id, { code: p.code, cost: withCost && Number(p.product_cost) > 0 ? Number(p.product_cost) : null });
  }
  for (const it of items) {
    const k = itemKey(it); const v = vOf.get(k)!;
    const skuId = skuOfItem.get(k) ?? null; const c = skuId ? costs.get(skuId) : undefined;
    const par = v.listing?.matched_parent_sku_id ? parentOf.get(v.listing.matched_parent_sku_id) : undefined;
    const original = it.original_price ?? v.list;
    const price = effectivePromoPrice({ promo_price: it.promo_price, discount_pct: it.discount_pct, original_price: original });
    const unit = withCost ? (c?.unit ?? par?.cost ?? null) : null;
    out.set(k, {
      listing_id: v.listing?.id ?? null, listing_title: v.listing?.title ?? it.item_name ?? null, variant_label: v.label ?? it.model_name ?? null,
      sku_id: skuId, sku_code: c?.code ?? v.code ?? null, parent_code: c?.parentCode || par?.code || null, image: c?.image ?? null,
      original_price: original, price, unit_cost: unit, flag: withCost ? costFlag(price, unit) : "no_cost",
    });
  }
  return out;
}

export type CenterPromo = {
  key: string; platform: string; brand_id: string | null; brand_name: string | null; kind: PromoKind; promo_id: string; title: string; code: string | null;
  status: string | null; phase: PromoPhase; start_at: string | null; end_at: string | null; detail: string | null; sub_type: string | null;
  usage_quantity: number | null; current_usage: number | null; item_count: number | null; items_synced_at: string | null; updated_at: string;
  overlap: { with: string[]; items: number } | null;
  cost: { below: number; thin: number; no_cost: number; checked: number } | null;
  cover_ids: string[];
};
export type CenterCover = { id: string; name: string; status: string; starts_at: string | null; ends_at: string | null; platforms: string[]; promo_key: string | null };

/** สินค้าที่ราคาโปรต่ำกว่าทุน (การ์ด "ขายขาดทุน" · เฉพาะคนมีสิทธิ์ดูทุน) */
export type LossItem = {
  promo_key: string; item_key: string; listing_title: string | null; variant_label: string | null; sku_code: string | null; parent_code: string | null;
  original_price: number | null; price: number; unit_cost: number; loss: number;
};
/** กุญแจเชื่อมร้าน Lazada ใกล้หมด/หมดแล้ว (ต้องกดเชื่อมต่อใหม่ที่หน้า /admin/platform-accounts) */
export type KeyHealth = { platform: string; brand_id: string; brand_name: string | null; state: "expiring" | "expired"; days_left: number | null };

/** ชื่อเรียกเองของโปร (ui_config promo_center_aliases) */
export async function loadAliases(admin: Admin): Promise<PromoAliases> {
  const { data } = await admin.from("ui_config").select("value").eq("key", PROMO_ALIAS_KEY).maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as PromoAliases) : {};
}
/** ตั้ง/ลบชื่อเรียกเอง 1 โปร → คืน { before, after } (ไว้ลงประวัติ + ปุ่มย้อนกลับ) */
export async function setPromoAlias(admin: Admin, key: string, alias: string | null): Promise<{ before: string | null; after: string | null; aliases: PromoAliases }> {
  const cur = await loadAliases(admin);
  const before = cur[key] ?? null;
  const next: PromoAliases = { ...cur };
  if (alias) next[key] = alias; else delete next[key];
  const { error } = await admin.from("ui_config").upsert({ key: PROMO_ALIAS_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return { before, after: alias, aliases: next };
}
async function loadKeyHealth(admin: Admin, now: number): Promise<KeyHealth[]> {
  const pid = await getPlatformId(admin, "lazada");
  if (!pid) return [];
  const { data } = await admin.from("platform_credentials").select("brand_id, stage:meta->>stage, refresh_expires_at:meta->>refresh_expires_at, expires_at:meta->>expires_at").eq("platform_id", pid);
  const { data: br } = await admin.from("brands").select("id, name");
  const nameOf = new Map(((br ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const out: KeyHealth[] = [];
  for (const c of (data ?? []) as { brand_id: string; stage: string | null; refresh_expires_at: string | null; expires_at: string | null }[]) {
    const h = lazConnHealth({ stage: c.stage ?? undefined, refresh_expires_at: Number(c.refresh_expires_at) || undefined, expires_at: Number(c.expires_at) || undefined }, now);
    if (h.state === "expiring" || h.state === "expired") out.push({ platform: "lazada", brand_id: c.brand_id, brand_name: nameOf.get(c.brand_id) ?? null, state: h.state, days_left: h.days_left });
  }
  return out;
}

// ───────── ผลลัพธ์ต่อโปร (สเปก 4.3) ─────────
export type PromoResult = {
  key: string; window: ResultWindows | null; during: ResultAgg | null; before: ResultAgg | null; verdict: Verdict; with_cost: boolean;
  /** รายวัน (เฉพาะ detail) — ช่วงก่อน + ระหว่างโปร */
  series?: { day: string; units: number; sales: number; during: boolean }[];
  /** สินค้าขายดีในโปร (เฉพาะ detail) */
  top?: { sku_id: string | null; code: string | null; name: string | null; units: number; sales: number }[];
};
type OrderLine = { order_id: string; qty: number | null; price: number | null; matched_sku_id: string | null; item: string | null; model: string | null; ss: string | null; sk: string | null; op: string | null; o: { ordered_at: string } | { ordered_at: string }[] };
const bkkDay = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
/**
 * ผลลัพธ์ของโปรตั้งราคา (ลดราคาสินค้า · Flash Sale) — ออเดอร์ไม่บอกว่าใช้โปรไหน จึงนับ "สินค้าในโปร" ที่ขายในช่วงโปร (ไม่รวมออเดอร์ยกเลิก)
 * เทียบช่วงก่อนโปรที่ยาวเท่ากัน · กำไรขั้นต้น = ยอดตามราคาสินค้า − ทุน (ยังไม่หักค่าธรรมเนียมร้าน · เฉพาะคนมีสิทธิ์ดูทุน)
 * ส่วนลดที่ให้ไป = (ราคาตั้ง − ราคาขาย) × จำนวน จากรายการในออเดอร์
 */
export async function loadPromoResults(admin: Admin, keys: readonly string[], opts: { withCost: boolean; now?: number; detail?: boolean }): Promise<Map<string, PromoResult>> {
  const now = opts.now ?? Date.now();
  const out = new Map<string, PromoResult>();
  const parsed = [...new Set(keys)].map((k) => { const [platform, kind, promo_id] = k.split("|"); return { key: k, platform, kind, promo_id }; })
    .filter((x) => x.platform && x.promo_id && PRICE_KINDS.has(x.kind as PromoKind));
  if (!parsed.length) return out;
  const promos: (DbPromo & { key: string })[] = [];
  for (const [platform, list] of groupBy(parsed, (x) => x.platform)) {
    for (const part of chunk(list.map((x) => x.promo_id), 100)) {
      const { data } = await admin.from("marketing_promotions").select("platform, kind, promo_id, brand_id, status, start_at, end_at").eq("platform", platform).in("promo_id", part);
      for (const p of (data ?? []) as DbPromo[]) if (PRICE_KINDS.has(p.kind)) promos.push({ ...p, key: promoKey(p) });
    }
  }
  const items = new Map<string, { item_id: string; model_id: string }[]>();
  for (const [platform, list] of groupBy(promos, (p) => p.platform)) {
    for (const part of chunk(list.map((p) => p.promo_id), 100)) {
      const rows = await fetchAllPages<DbItem>((a, b) => admin.from("marketing_promotion_items").select("platform, kind, promo_id, item_id, model_id")
        .eq("platform", platform).in("promo_id", part).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: DbItem[] | null; error: unknown }>);
      for (const r of rows) { const k = promoKey(r); (items.get(k) ?? items.set(k, []).get(k)!).push({ item_id: r.item_id, model_id: r.model_id }); }
    }
  }
  const { data: pf } = await admin.from("erp_platforms").select("id, code").in("code", [...new Set(promos.map((p) => p.platform))]);
  const pidOf = new Map(((pf ?? []) as { id: string; code: string }[]).map((p) => [p.code, p.id]));
  // ร้าน (แพลตฟอร์ม+แบรนด์) → ช่วงเวลารวม → ดึงรายการในออเดอร์ครั้งเดียว
  const plan = promos.map((p) => ({ p, w: resultWindows(p.start_at, p.end_at, now) }));
  const lines = new Map<string, (OrderLine & { at: number })[]>();
  for (const [shopKey, list] of groupBy(plan.filter((x) => x.w), (x) => `${x.p.platform}|${x.p.brand_id ?? ""}`)) {
    const [platform, brandId] = shopKey.split("|");
    const pid = pidOf.get(platform); if (!pid) continue;
    const from = Math.min(...list.map((x) => (x.w!.before ?? x.w!.during).from)), to = Math.max(...list.map((x) => x.w!.during.to));
    const rows = await fetchAllPages<OrderLine>((a, b) => {
      let q = admin.from("platform_order_items")
        .select("order_id, qty, price, matched_sku_id, item:raw->>item_id, model:raw->>model_id, ss:raw->>shop_sku, sk:raw->>sku_id, op:raw->>original_price, o:platform_orders!inner(ordered_at)")
        .eq("o.platform_id", pid).neq("o.status", "cancelled").gte("o.ordered_at", new Date(from).toISOString()).lt("o.ordered_at", new Date(to).toISOString());
      q = brandId ? q.eq("o.brand_id", brandId) : q.is("o.brand_id", null);
      return q.order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: OrderLine[] | null; error: unknown }>;
    });
    lines.set(shopKey, rows.map((r) => ({ ...r, at: Date.parse((Array.isArray(r.o) ? r.o[0] : r.o)?.ordered_at ?? "") })));
  }
  // ทุนต่อชิ้น (เฉพาะคนมีสิทธิ์)
  const skuIds = new Set<string>();
  for (const l of lines.values()) for (const r of l) if (r.matched_sku_id) skuIds.add(r.matched_sku_id);
  const costs = opts.withCost || opts.detail ? await loadSkuCosts(admin, [...skuIds], opts.withCost) : new Map<string, SkuCostInfo>();
  for (const { p, w } of plan) {
    if (!w) { out.set(p.key, { key: p.key, window: null, during: null, before: null, verdict: { tone: "muted", text: "โปรยังไม่เริ่ม" }, with_cost: opts.withCost }); continue; }
    const match = promoItemMatcher(items.get(p.key) ?? []);
    const all = (lines.get(`${p.platform}|${p.brand_id ?? ""}`) ?? []).filter((r) => match(orderItemRef(p.platform, { item_id: r.item, model_id: r.model, shop_sku: r.ss, sku_id: r.sk })));
    const agg = (from: number, to: number) => {
      const a = emptyAgg(); const orders = new Set<string>();
      for (const r of all) {
        if (!(r.at >= from && r.at < to)) continue;
        const qty = Number(r.qty) || 0, price = Number(r.price) || 0, op = Number(r.op) || 0;
        orders.add(r.order_id); a.units += qty; a.sales += qty * price;
        if (op > price) a.discount += (op - price) * qty;
        const unit = opts.withCost && r.matched_sku_id ? costs.get(r.matched_sku_id)?.unit ?? null : null;
        if (unit != null && unit > 0) { a.cost += unit * qty; a.costUnits += qty; }
      }
      a.orders = orders.size; a.sales = Math.round(a.sales * 100) / 100; a.discount = Math.round(a.discount * 100) / 100;
      // กำไรนับเฉพาะเมื่อรู้ทุนครบทุกชิ้น — รู้บางส่วนจะเพี้ยน (บอกในหน้าว่ารู้ทุนกี่ชิ้น)
      a.profit = opts.withCost && a.units > 0 && a.costUnits === a.units ? Math.round((a.sales - a.cost) * 100) / 100 : null;
      a.cost = Math.round(a.cost * 100) / 100;
      return a;
    };
    const during = agg(w.during.from, w.during.to);
    const before = w.before ? agg(w.before.from, w.before.to) : null;
    const res: PromoResult = { key: p.key, window: w, during, before, verdict: worthVerdict(during, before), with_cost: opts.withCost };
    if (opts.detail) {
      const byDay = new Map<string, { units: number; sales: number; during: boolean }>();
      const start = (w.before ?? w.during).from;
      for (let t = start; t < w.during.to; t += DAY_MS) byDay.set(bkkDay(t), { units: 0, sales: 0, during: t >= w.during.from });
      const top = new Map<string, { sku_id: string | null; units: number; sales: number }>();
      for (const r of all) {
        if (!(r.at >= start && r.at < w.during.to)) continue;
        const d = byDay.get(bkkDay(r.at)); const qty = Number(r.qty) || 0, sale = qty * (Number(r.price) || 0);
        if (d) { d.units += qty; d.sales += sale; }
        if (r.at >= w.during.from) { const k = r.matched_sku_id ?? `?${r.item}|${r.model}`; const t = top.get(k) ?? top.set(k, { sku_id: r.matched_sku_id, units: 0, sales: 0 }).get(k)!; t.units += qty; t.sales += sale; }
      }
      res.series = [...byDay].map(([day, v]) => ({ day, units: v.units, sales: Math.round(v.sales), during: v.during }));
      res.top = [...top.values()].sort((a, b) => b.units - a.units).slice(0, 8)
        .map((t) => ({ ...t, sales: Math.round(t.sales), code: t.sku_id ? costs.get(t.sku_id)?.code ?? null : null, name: t.sku_id ? costs.get(t.sku_id)?.name ?? null : null }));
    }
    out.set(p.key, res);
  }
  return out;
}

export async function loadPromoCenter(admin: Admin, opts: { from: string; to: string; withCost: boolean; now?: number }) {
  const now = opts.now ?? Date.now();
  const [promos, { data: br }, { data: syncRow }, { data: covers }, aliases, keys] = await Promise.all([
    fetchAllPages<DbPromo>((a, b) => admin.from("marketing_promotions")
      .select("platform, kind, promo_id, name, code, status, start_at, end_at, usage_quantity, current_usage, discount_amount, percentage, reward_type, purpose, item_count, remind_count, click_count, sub_type, detail, brand_id, account_id, updated_at, items_synced_at")
      .lt("start_at", opts.to).or(`end_at.is.null,end_at.gte.${opts.from}`).order("start_at", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: DbPromo[] | null; error: unknown }>),
    admin.from("brands").select("id, name"),
    admin.from("ui_config").select("value").eq("key", PROMO_SYNC_KEY).maybeSingle(),
    admin.from("promo_cover_campaigns").select("id, name, status, starts_at, ends_at, platforms, note").is("deleted_at", null).neq("status", "cancelled")
      .or(`ends_at.is.null,ends_at.gte.${opts.from}`).or(`starts_at.is.null,starts_at.lt.${opts.to}`).limit(300),
    loadAliases(admin),
    loadKeyHealth(admin, now),
  ]);
  const nameOf = new Map(((br ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  // ไม่โชว์แฟลชเซล Shopee ที่ลบแล้ว/ไม่มีสินค้า (ร้านสร้างรอบเปล่าไว้เยอะ)
  const visible = promos.filter((p) => !(p.platform === "shopee" && p.kind === "flash_sale" && (p.status === "deleted" || (p.item_count ?? 0) === 0)));

  // สินค้าของโปรตั้งราคาที่ยังไม่จบ → ทับกัน + ทุน
  const live = visible.filter((p) => PRICE_KINDS.has(p.kind) && ["ongoing", "upcoming"].includes(promoPhase(p, now)));
  const items: DbItem[] = [];
  for (const [platform, list] of groupBy(live, (p) => p.platform)) {
    for (const part of chunk(list.map((p) => p.promo_id), 100)) {
      const rows = await fetchAllPages<DbItem>((a, b) => admin.from("marketing_promotion_items")
        .select("platform, kind, promo_id, item_id, model_id, item_name, model_name, original_price, promo_price, discount_pct, promo_stock, status")
        .eq("platform", platform).in("promo_id", part).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: DbItem[] | null; error: unknown }>);
      items.push(...rows);
    }
  }
  const overlaps = promoOverlaps(visible, items, now);
  const costByPromo = new Map<string, { below: number; thin: number; no_cost: number; checked: number }>();
  const lossItems: LossItem[] = [];
  if (opts.withCost && items.length) {
    const ic = await resolveItemCosts(admin, items.slice(0, 4000), true);
    for (const it of items) {
      const c = ic.get(itemKey(it)); if (!c) continue;
      const k = promoKey(it);
      if (c.flag === "below_cost" && c.price != null && c.unit_cost != null && lossItems.length < 500) lossItems.push({
        promo_key: k, item_key: itemKey(it), listing_title: c.listing_title, variant_label: c.variant_label, sku_code: c.sku_code, parent_code: c.parent_code,
        original_price: c.original_price, price: c.price, unit_cost: c.unit_cost, loss: Math.round((c.unit_cost - c.price) * 100) / 100,
      });
      const agg = costByPromo.get(k) ?? costByPromo.set(k, { below: 0, thin: 0, no_cost: 0, checked: 0 }).get(k)!;
      agg.checked++;
      if (c.flag === "below_cost") agg.below++; else if (c.flag === "thin") agg.thin++; else if (c.flag === "no_cost") agg.no_cost++;
    }
  }
  const coverRows: CenterCover[] = ((covers ?? []) as { id: string; name: string; status: string; starts_at: string | null; ends_at: string | null; platforms: string[] | null; note: string | null }[])
    .map((c) => ({ id: c.id, name: c.name, status: c.status, starts_at: c.starts_at, ends_at: c.ends_at, platforms: c.platforms ?? [], promo_key: promoKeyFromCoverNote(c.note) }))
    // ร่างที่ยังไม่ตั้งเวลา = ไม่มีที่ลงในปฏิทิน (ยังผูกกับโปรได้ผ่าน promo_key)
    .filter((c) => c.starts_at || c.ends_at || c.promo_key);
  const coversOf = new Map<string, string[]>();
  for (const c of coverRows) if (c.promo_key) (coversOf.get(c.promo_key) ?? coversOf.set(c.promo_key, []).get(c.promo_key)!).push(c.id);

  const rows: CenterPromo[] = visible.map((p) => {
    const key = promoKey(p); const ov = overlaps.get(key);
    return {
      key, platform: p.platform, brand_id: p.brand_id, brand_name: p.brand_id ? nameOf.get(p.brand_id) ?? null : null, kind: p.kind, promo_id: p.promo_id,
      title: promoTitle(p), code: p.code, status: p.status, phase: promoPhase(p, now), start_at: p.start_at, end_at: p.end_at, detail: p.detail ?? null, sub_type: p.sub_type ?? null,
      usage_quantity: p.usage_quantity, current_usage: p.current_usage, item_count: p.item_count, items_synced_at: p.items_synced_at, updated_at: p.updated_at,
      overlap: ov ? { with: [...ov.with], items: ov.items } : null,
      cost: opts.withCost && PRICE_KINDS.has(p.kind) ? costByPromo.get(key) ?? null : null,
      cover_ids: coversOf.get(key) ?? [],
    };
  });
  lossItems.sort((a, b) => b.loss - a.loss);
  return { promos: rows, covers: coverRows, sync: ((syncRow as { value?: PromoSyncState } | null)?.value ?? null), with_cost: opts.withCost, aliases, loss_items: lossItems, keys };
}

/** สินค้าในโปร 1 ตัว + ทุน + ทับกับโปรไหน */
export async function loadPromoItems(admin: Admin, key: string, withCost: boolean, now = Date.now()) {
  const [platform, kind, promoId] = key.split("|");
  if (!platform || !kind || !promoId) return null;
  const { data: p } = await admin.from("marketing_promotions").select("platform, kind, promo_id, name, code, status, start_at, end_at, items_synced_at").eq("platform", platform).eq("kind", kind).eq("promo_id", promoId).maybeSingle();
  if (!p) return null;
  const items = await fetchAllPages<DbItem>((a, b) => admin.from("marketing_promotion_items")
    .select("platform, kind, promo_id, item_id, model_id, item_name, model_name, original_price, promo_price, discount_pct, promo_stock, status")
    .eq("platform", platform).eq("kind", kind).eq("promo_id", promoId).order("item_id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: DbItem[] | null; error: unknown }>);
  // โปรตั้งราคาอื่นของร้านเดียวกันที่มีสินค้าเดียวกัน
  const others: (DbPromo)[] = [];
  const otherItems: DbItem[] = [];
  if (PRICE_KINDS.has(kind as PromoKind) && items.length) {
    for (const part of chunk([...new Set(items.map((i) => i.item_id))], 150)) {
      const { data } = await admin.from("marketing_promotion_items").select("platform, kind, promo_id, item_id, model_id").eq("platform", platform).in("item_id", part).neq("promo_id", promoId);
      otherItems.push(...((data ?? []) as DbItem[]));
    }
    const ids = [...new Set(otherItems.map((i) => i.promo_id))];
    for (const part of chunk(ids, 100)) {
      const { data } = await admin.from("marketing_promotions").select("platform, kind, promo_id, name, code, status, start_at, end_at").eq("platform", platform).in("promo_id", part);
      others.push(...((data ?? []) as DbPromo[]));
    }
  }
  const ov = promoOverlaps([p as DbPromo, ...others], [...items, ...otherItems], now).get(promoKey(p as DbPromo));
  const titleOf = new Map(others.map((o) => [promoKey(o), promoTitle(o)]));
  const overlapByItem = new Map<string, string[]>();
  if (ov) {
    for (const oi of otherItems) {
      if (!ov.with.has(promoKey(oi))) continue;
      for (const it of items) {
        if (it.item_id !== oi.item_id || (it.model_id && oi.model_id && it.model_id !== oi.model_id)) continue;
        const k = itemKey(it); const t = titleOf.get(promoKey(oi)) ?? oi.promo_id;
        const list = overlapByItem.get(k) ?? overlapByItem.set(k, []).get(k)!;
        if (!list.includes(t)) list.push(t);
      }
    }
  }
  const costs = await resolveItemCosts(admin, items, withCost);
  return {
    promo: { ...(p as DbPromo), key, title: promoTitle(p as DbPromo), phase: promoPhase(p as DbPromo, now) },
    items: items.map((it) => ({ key: itemKey(it), item_id: it.item_id, model_id: it.model_id, promo_stock: it.promo_stock, discount_pct: it.discount_pct, status: it.status, ...costs.get(itemKey(it))!, overlap_with: overlapByItem.get(itemKey(it)) ?? [] })),
    with_cost: withCost,
  };
}

function groupBy<T>(xs: readonly T[], keyOf: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = keyOf(x); (m.get(k) ?? m.set(k, []).get(k)!).push(x); }
  return m;
}
