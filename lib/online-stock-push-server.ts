/**
 * ส่งยอดสต็อกขึ้นร้านจริง (ข้อ 6 รอบซิงก์) — ⚠️ แตะร้านจริง · ทำงานเฉพาะเมื่อ:
 *   1) ONLINE_STOCK_LIVE=1 บนเซิร์ฟเวอร์ (สวิตช์ใหญ่ — เจ้าของสั่ง)
 *   2) แบรนด์นั้นยืนยันแล้วว่าปิดซิงก์สต็อกในโปรแกรมเดิม (Louis Montini = Zort · IG International = BigSeller) — กันสองระบบส่งทับกัน
 *   3) ร้าน×แบรนด์นั้นตั้งโหมด "ส่งจริง" (stock_sync_channels.mode = live)
 * ยังไม่เคยรันกับร้านจริง — ครั้งแรกต้องทดสอบ 1 รหัสต่อร้านต่อหน้าเจ้าของก่อนเปิดอัตโนมัติ
 *
 * ใช้ตัวเชื่อมร้านเดิมทั้งหมด (ดึงสินค้าสด → หา id ตัวเลือกจากรหัส → ส่งเฉพาะสต็อก):
 *   Lazada  loadLazListingLive + lazUpdatePriceQuantity (ส่งแค่ <Quantity> ไม่แตะราคา)
 *   TikTok  loadTtsListingLive + ttsUpdateInventory (คลังเดิมของตัวเลือก · ไม่มี = คลังของร้าน)
 *   Shopee  loadShopeeListingLive + v2.product.update_stock (ไม่มีตัวเลือก = ระดับสินค้า)
 *   LINE    ยังไม่รองรับ (ยังไม่มีตัวส่งสต็อกของ LINE SHOPPING ในระบบ)
 * ไม่ส่งซ้ำ: จดยอดที่ส่งล่าสุดต่อรหัส (ui_config online_stock_last_sent) ยอดเดิมภายใน 6 ชม. = ข้าม
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lazUpdatePriceQuantity, lazErrorText } from "@/lib/lazada";
import { ttsUpdateInventory, ttsShopWarehouseId, ttsErrorText } from "@/lib/tiktok-shop";
import { shopeeFetch, shopeeErrorText } from "@/lib/shopee";
import { loadLazListingLive } from "@/app/api/lazada/shared";
import { loadTtsListingLive } from "@/app/api/tiktok-shop/shared";
import { loadShopeeListingLive } from "@/app/api/shopee/shared";
import { writeAudit } from "@/lib/audit";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { linesToSend, type PlanLine } from "@/lib/online-stock-sync";
import { loadSyncOverview, liveAllowed } from "@/lib/online-stock-sync-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Obj = Record<string, unknown>;
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x): x is Obj => !!x && typeof x === "object") : []);
const str = (v: unknown) => (v == null ? "" : String(v).trim());
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const LAST_SENT_KEY = "online_stock_last_sent";
const RESEND_MS = 6 * 3600_000;
export type PushEntry = { code: string; qty: number };
export type PushResult = { listing_id: string; shop: StockShop; sent: PushEntry[]; failed: { code: string; error: string }[] };

/** ส่งยอดของหลายรหัสในรายการบนร้าน 1 รายการ */
export async function pushListingStock(admin: Admin, shop: StockShop, listingId: string, entries: PushEntry[]): Promise<PushResult> {
  const out: PushResult = { listing_id: listingId, shop, sent: [], failed: [] };
  const fail = (codes: string[], error: string) => { for (const c of codes) out.failed.push({ code: c, error }); };
  const codes = entries.map((e) => e.code);
  if (shop === "lazada") {
    const live = await loadLazListingLive(admin, listingId, null);
    if (!live.ok) { fail(codes, live.error); return out; }
    const skus = arr(live.item.skus);
    const rows: string[] = []; const ok: PushEntry[] = [];
    for (const e of entries) {
      const s = skus.find((x) => str(x.SellerSku ?? x.seller_sku) === e.code);
      if (!s) { fail([e.code], "ไม่พบรหัสนี้ในสินค้าบน Lazada แล้ว"); continue; }
      rows.push(`<Sku><ItemId>${xml(live.itemId)}</ItemId><SkuId>${xml(str(s.SkuId ?? s.sku_id))}</SkuId><SellerSku>${xml(e.code)}</SellerSku><Quantity>${Math.max(0, Math.floor(e.qty))}</Quantity></Sku>`);
      ok.push(e);
    }
    for (let i = 0; i < rows.length; i += 20) {
      const batch = rows.slice(i, i + 20); const be = ok.slice(i, i + 20);
      try { await lazUpdatePriceQuantity(live.gateway, live.accessToken, `<?xml version="1.0" encoding="UTF-8"?><Request><Product><Skus>${batch.join("")}</Skus></Product></Request>`); out.sent.push(...be); }
      catch (e) { fail(be.map((x) => x.code), lazErrorText(e)); }
    }
    return out;
  }
  if (shop === "tiktok") {
    const live = await loadTtsListingLive(admin, listingId, null);
    if (!live.ok) { fail(codes, live.error); return out; }
    const skus = arr(live.detail.skus);
    const list: { id: string; warehouseId: string; quantity: number }[] = []; const ok: PushEntry[] = [];
    let shopWh: string | null = null;
    for (const e of entries) {
      const s = skus.find((x) => str(x.seller_sku) === e.code);
      if (!s) { fail([e.code], "ไม่พบรหัสนี้ในสินค้าบน TikTok แล้ว"); continue; }
      let wh = arr(s.inventory).map((x) => str(x.warehouse_id)).find(Boolean) ?? "";
      if (!wh) { shopWh = shopWh ?? await ttsShopWarehouseId(live.accessToken, live.cipher).catch(() => null); wh = shopWh ?? ""; }
      if (!wh) { fail([e.code], "ไม่รู้คลังสินค้าของร้าน TikTok"); continue; }
      list.push({ id: str(s.id), warehouseId: wh, quantity: Math.max(0, Math.floor(e.qty)) }); ok.push(e);
    }
    if (list.length) {
      try { await ttsUpdateInventory(live.accessToken, live.cipher, live.productId, list); out.sent.push(...ok); }
      catch (e) { fail(ok.map((x) => x.code), ttsErrorText(e)); }
    }
    return out;
  }
  if (shop === "shopee") {
    const live = await loadShopeeListingLive(admin, listingId, null);
    if (!live.ok) { fail(codes, live.error); return out; }
    const models = live.live.models?.models ?? [];
    const stockList: { model_id: number; seller_stock: { stock: number }[] }[] = []; const ok: PushEntry[] = [];
    for (const e of entries) {
      const qty = Math.max(0, Math.floor(e.qty));
      if (!models.length) { stockList.push({ model_id: 0, seller_stock: [{ stock: qty }] }); ok.push(e); continue; }   // ไม่มีตัวเลือก = ระดับสินค้า
      const m = models.find((x) => (x.sku ?? "") === e.code);
      if (!m) { fail([e.code], "ไม่พบรหัสนี้ในสินค้าบน Shopee แล้ว"); continue; }
      stockList.push({ model_id: Number(m.model_id), seller_stock: [{ stock: qty }] }); ok.push(e);
    }
    for (let i = 0; i < stockList.length; i += 50) {
      const batch = stockList.slice(i, i + 50); const be = ok.slice(i, i + 50);
      try { await shopeeFetch("/api/v2/product/update_stock", { accessToken: live.accessToken, shopId: live.shopId, body: { item_id: Number(live.itemId), stock_list: batch } }); out.sent.push(...be); }
      catch (e) { fail(be.map((x) => x.code), shopeeErrorText(e)); }
    }
    return out;
  }
  fail(codes, `${STOCK_SHOP_LABEL[shop]} ยังไม่รองรับการส่งสต็อกจากระบบ`);
  return out;
}

type LastSent = Record<string, { qty: number; at: string }>;
async function loadLastSent(admin: Admin): Promise<LastSent> {
  const { data } = await admin.from("ui_config").select("value").eq("key", LAST_SENT_KEY).maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? v as LastSent : {};
}

export type AutoSendResult = { ran: boolean; reason?: string; channels: number; sent: number; failed: { shop: StockShop; code: string; error: string }[]; skipped_recent: number };

/**
 * ส่งอัตโนมัติ (ตัวตั้งเวลา) — เฉพาะร้านโหมด "ส่งจริง" + เปิดล็อกแล้ว · ส่งเฉพาะรหัสที่ยอดเปลี่ยน · ไม่ส่งยอดเดิมซ้ำภายใน 6 ชม.
 * only = จำกัดเฉพาะร้าน×แบรนด์/รหัส (ปุ่ม "ส่งทดสอบ 1 รหัส")
 */
export async function runAutoSend(admin: Admin, actor: string, only?: { channel_id: string; code?: string }): Promise<AutoSendResult> {
  const res: AutoSendResult = { ran: false, channels: 0, sent: 0, failed: [], skipped_recent: 0 };
  if (!liveAllowed()) return { ...res, reason: "โหมดส่งจริงยังล็อกอยู่ (ONLINE_STOCK_LIVE)" };
  const ov = await loadSyncOverview(admin, { ensure: false });
  const live = ov.channels.filter((c) => c.mode === "live" && c.live_allowed && (!only || c.id === only.channel_id));
  if (!live.length) return { ...res, reason: "ไม่มีร้านที่ตั้งโหมดส่งจริง (หรือแบรนด์ยังไม่ยืนยันว่าปิดซิงก์ใน Zort/BigSeller)" };
  const last = await loadLastSent(admin);
  const now = Date.now();
  for (const ch of live) {
    res.channels++;
    let lines: PlanLine[] = linesToSend(ov.lines[ch.id] ?? []);
    if (only?.code) lines = lines.filter((l) => l.code === only.code).slice(0, 1);
    // ส่งเฉพาะรายการบนร้านของแบรนด์นี้ — รหัสเดียวกันอาจอยู่ทั้ง 2 แบรนด์ (ข้อมูลจริง 2026-12-16 มี) · แบรนด์อื่นอาจยังให้ Zort/BigSeller ส่งอยู่
    const ids = [...new Set(lines.flatMap((l) => l.listing_ids ?? []))];
    const own = new Set<string>();
    for (let i = 0; i < ids.length; i += 300) {
      const { data, error } = await admin.from("platform_catalog_listings").select("id, brand_id").in("id", ids.slice(i, i + 300));
      if (error) throw new Error(`อ่านรายการบนร้านไม่สำเร็จ: ${error.message}`);
      for (const r of (data ?? []) as { id: string; brand_id: string | null }[]) if (r.brand_id === ch.brand_id) own.add(r.id);
    }
    const sentKey = (code: string) => `${ch.shop}|${ch.brand_id}|${code}`;
    const byListing = new Map<string, PushEntry[]>();
    for (const l of lines) {
      const prev = last[sentKey(l.code)];
      if (!only && prev && prev.qty === l.send && now - Date.parse(prev.at) < RESEND_MS) { res.skipped_recent++; continue; }
      for (const lid of l.listing_ids ?? []) if (own.has(lid)) (byListing.get(lid) ?? byListing.set(lid, []).get(lid)!).push({ code: l.code, qty: l.send! });
    }
    for (const [lid, entries] of byListing) {
      const r = await pushListingStock(admin, ch.shop, lid, entries);
      for (const e of r.sent) { last[sentKey(e.code)] = { qty: e.qty, at: new Date().toISOString() }; res.sent++; }
      for (const f of r.failed) res.failed.push({ shop: ch.shop, ...f });
      await writeAudit(admin, { action: "update", entityType: "platform_catalog_listings", entityId: lid, actorName: actor, metadata: { what: "online_stock.push", shop: ch.shop, channel: ch.label, sent: r.sent, failed: r.failed } });
    }
  }
  await admin.from("ui_config").upsert({ key: LAST_SENT_KEY, value: last, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return { ...res, ran: true };
}

/** แจ้งเตือนกระดิ่งเมื่อส่งไม่สำเร็จ — ส่งถึงแอดมิน (ผู้ดูแลร้าน) */
export async function notifyPushFailures(admin: Admin, r: AutoSendResult): Promise<void> {
  if (!r.failed.length) return;
  const { data } = await admin.from("user_profiles").select("id").eq("role", "admin").eq("active", true).limit(20);
  const ids = ((data ?? []) as { id: string }[]).map((u) => u.id);
  if (!ids.length) return;
  const sample = r.failed.slice(0, 5).map((f) => `${STOCK_SHOP_LABEL[f.shop]} ${f.code}: ${f.error}`).join("\n");
  try {
    await admin.from("erp_notifications").insert(ids.map((uid) => ({
      user_id: uid, event_type: "online_stock.push_failed", title: `ส่งยอดสต็อกขึ้นร้านไม่สำเร็จ ${r.failed.length} รหัส`,
      body: sample, link_url: "/master/online-stock?tab=sync", entity_type: "online_stock", entity_id: null, priority: "high",
    })));
  } catch { /* แจ้งไม่ได้ไม่เป็นไร — ผลอยู่ใน audit */ }
}
