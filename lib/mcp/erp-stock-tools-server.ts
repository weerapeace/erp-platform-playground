/**
 * 📦 สต๊อกของสินค้าที่อยู่บนร้านแล้ว ผ่าน Claude (คำขอเจ้าของ 2026-12-04 · ข้อ 1,2,3,5 · ข้อ 4 LINE = ดูได้อย่างเดียว)
 *   listed_stock op:
 *     view    ต่อร้าน × ต่อตัวเลือก: ยอดในระบบ (คลัง WH-ONLINE) · ออเดอร์ค้าง · ยอดกันไว้ของร้าน · ยอดที่ควรส่ง · บนร้านตอนนี้ · ส่วนต่าง
 *             (ตัวอ่านเดียวกับหน้าสต๊อกออนไลน์ — lib/online-stock-server loadOnlineStockSku)
 *     set     ตั้งสต๊อกบนร้าน = ตัวเลข หรือ "erp" (= ยอดในระบบ − ออเดอร์ค้าง − ยอดกันไว้ · สูตรเดียวกับ buildSyncPlan)
 *             ส่งด้วยตัวส่งเดิม pushListingStock (Shopee/TikTok/Lazada) · ⚠️ ส่งได้เฉพาะแบรนด์ที่ "ส่งจริงเปิดได้" (สวิตช์ใหญ่ ONLINE_STOCK_LIVE + ปิดซิงก์ใน Zort/BigSeller แล้ว)
 *             แบรนด์ที่ยังซิงก์ภายนอก = ดูได้แต่ไม่ส่ง (เจ้าของเลือก) · ครั้งแรกของแต่ละร้าน = ส่งได้ 1 รหัส (ข้อ 5 · ทดสอบต่อหน้าเจ้าของ)
 *     buffer  ตั้ง "ยอดกันไว้" ต่อร้าน×แบรนด์ (stock_sync_channels.buffer_qty ช่องเดิมของหน้าสต๊อกออนไลน์)
 *   ทุกการแก้: พรีวิว old → new → confirm → audit → undo_last (สต๊อก: ภายใน 1 ชม. ส่งยอดเดิมกลับ · ยอดกันไว้: คืนค่าเดิม)
 *   LINE: ยังไม่มีตัวส่งสต๊อก (หาคู่มือ API ไม่ได้ — ไม่เดาคำสั่งที่เขียนลงร้าน) → ดูได้อย่างเดียว
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { looksSpoken, spokenToCode } from "@/lib/voice-code";
import { loadOnlineStockSku, ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";
import { brandLiveAllowed, loadExternalSync, loadFloatRules, liveAllowed } from "@/lib/online-stock-sync-server";
import { pushListingStock, type PushEntry } from "@/lib/online-stock-push-server";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toInt = (n: number) => Math.max(0, Math.floor(n));
const SENDABLE: StockShop[] = ["shopee", "tiktok", "lazada"];
const TRIAL_KEY = "online_stock_claude_trial";
export const STOCK_UNDO_MS = 3600_000;
const SHOP_ALIAS: Record<string, StockShop> = { shopee: "shopee", ช้อปปี้: "shopee", tiktok: "tiktok", ติ๊กต็อก: "tiktok", lazada: "lazada", ลาซาด้า: "lazada", line: "line_shopping", line_shopping: "line_shopping", ไลน์: "line_shopping" };
const shopOf = (v: unknown): StockShop | null => SHOP_ALIAS[str(v, 30).toLowerCase()] ?? null;

export const STOCK_TOOLS = [
  {
    name: "listed_stock",
    title: "Stock on the shops for a listed product (view / set / buffer)",
    description: "Stock of a product that is already on shops. op='view': per shop and per option — ERP online stock (WH-ONLINE), pending orders, the shop's reserve (buffer), what the ERP would send, the stock on the shop now, and the difference. op='set': shop + target (a number, or 'erp' = ERP stock − pending − reserve) + optional skus (codes) — sends with the ERP's stock sender (Shopee/TikTok/Lazada). Only for brands whose old sync tool (BigSeller/Zort) is switched off and the ERP live switch is on — otherwise view only (the old tool would overwrite it). The first send per shop is limited to one code (test). op='buffer': brand + shop + qty = reserve kept back on that shop. Every change: call WITHOUT confirm first (old → new), confirm=true after a yes; undo_last within 1 hour restores the previous stock / reserve. LINE: view only.",
    inputSchema: {
      type: "object",
      properties: {
        op: { type: "string", enum: ["view", "set", "buffer"] },
        product: { type: "string" }, shop: { type: "string" },
        target: { type: ["number", "string"], description: "A number, or 'erp'" },
        skus: { type: "array", items: { type: "string" } },
        brand: { type: "string", description: "op=buffer: brand name (default = the product's brand)" },
        qty: { type: "number", description: "op=buffer: reserve quantity" },
        confirm: { type: "boolean" },
      },
      required: ["op"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
] as const;
export type StockToolName = (typeof STOCK_TOOLS)[number]["name"];
export const isStockTool = (v: string): v is StockToolName => STOCK_TOOLS.some((t) => t.name === v);

type P = { id: string; code: string; name: string; brand_id: string | null };
async function findProduct(ctx: AiConnectCtx, raw: unknown): Promise<P | null> {
  const q = str(raw, 80); if (!q) return null;
  const code = UUID.test(q) ? q : ((looksSpoken(q) ? spokenToCode(q) : null) ?? q);
  const sel = "id, code, name_th, brand_id";
  let { data } = UUID.test(code)
    ? await ctx.admin.from("parent_skus_v2").select(sel).eq("id", code).limit(1)
    : await ctx.admin.from("parent_skus_v2").select(sel).ilike("code", code.replace(/[%_]/g, "")).not("is_active", "is", false).limit(1);
  if (!(data ?? []).length) {
    const kid = (await searchParentSkus(ctx.admin, code, 3)).find((h) => (h.matched_sku ?? "").toLowerCase() === code.toLowerCase());
    if (kid) ({ data } = await ctx.admin.from("parent_skus_v2").select(sel).eq("id", kid.id).limit(1));
  }
  const r = ((data ?? []) as { id: string; code: string; name_th: string | null; brand_id: string | null }[])[0];
  return r ? { id: r.id, code: r.code, name: r.name_th ?? r.code, brand_id: r.brand_id } : null;
}

type Row = { code: string; erp: number | null; pending: number; float: number | null; shops: Record<string, { listing_id: string; now: number | null }[]> };
async function loadRows(ctx: AiConnectCtx, p: P): Promise<Row[]> {
  const { data: kids } = await ctx.admin.from("skus_v2").select("id, code").eq("parent_sku_id", p.id).not("is_active", "is", false).order("code").limit(30);
  const floats = await loadFloatRules(ctx.admin);
  const fl = floats.parents[p.id];
  const out: Row[] = [];
  for (const k of (kids ?? []) as { id: string; code: string }[]) {
    const d = await loadOnlineStockSku(ctx.admin, k.id);
    if (!d) continue;
    const erp = d.erp.find((w) => w.warehouse === ONLINE_WAREHOUSE_CODE)?.qty ?? null;
    const shops: Row["shops"] = {};
    for (const l of d.listings) (shops[l.shop] ??= []).push({ listing_id: l.listing_id, now: l.stock });
    out.push({ code: k.code, erp, pending: d.pending.reduce((a, o) => a + (Number(o.qty) || 0), 0), float: fl != null ? toInt(fl) : null, shops });
  }
  return out;
}
async function channelOf(ctx: AiConnectCtx, brandId: string | null, shop: StockShop): Promise<{ id: string; buffer: number; mode: string; label: string | null } | null> {
  if (!brandId) return null;
  const { data } = await ctx.admin.from("stock_sync_channels").select("id, buffer_qty, mode, label").eq("brand_id", brandId).eq("provider", shop).eq("is_active", true).maybeSingle();
  const r = data as { id: string; buffer_qty: number | string | null; mode: string; label: string | null } | null;
  return r ? { id: r.id, buffer: toInt(Number(r.buffer_qty) || 0), mode: r.mode, label: r.label } : null;
}
/** ยอดที่ระบบจะส่ง (สูตรเดียวกับ buildSyncPlan · ไม่รวมแบ่งยอดไซซ์) */
const erpSend = (r: Row, buffer: number): number | null => (r.float != null ? r.float : r.erp == null ? null : toInt(r.erp - r.pending - buffer));

async function gate(ctx: AiConnectCtx, brandId: string | null): Promise<{ ok: boolean; why?: string }> {
  if (!brandId) return { ok: false, why: "สินค้านี้ไม่มีแบรนด์" };
  if (!liveAllowed()) return { ok: false, why: "สวิตช์ส่งสต๊อกจริงของระบบยังปิดอยู่ (ONLINE_STOCK_LIVE) — เจ้าของต้องเปิดก่อน" };
  if (!(await brandLiveAllowed(ctx.admin, brandId))) {
    const ext = (await loadExternalSync(ctx.admin))[brandId];
    return { ok: false, why: `แบรนด์นี้ยังให้ ${ext?.tool === "zort" ? "Zort" : ext?.tool === "bigseller" ? "BigSeller" : "โปรแกรมเดิม"} ซิงก์สต๊อกอยู่ — ดูได้แต่ไม่ส่ง (ปิดซิงก์ในโปรแกรมเดิมแล้วยืนยันที่หน้าสต๊อกออนไลน์ก่อน)` };
  }
  return { ok: true };
}

export async function runStockTool(ctx: AiConnectCtx, _name: StockToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.view")) return err("No permission to view shop listings.");
  const op = str(args.op, 10);
  if (op === "buffer") return setBuffer(ctx, args);
  const p = await findProduct(ctx, args.product);
  if (!p) return err(`Product "${str(args.product, 80)}" not found.`);
  const rows = await loadRows(ctx, p);
  const erpLink = `${appBaseUrl()}/master/online-stock`;
  if (op === "view") {
    const shopCodes = [...new Set(rows.flatMap((r) => Object.keys(r.shops)))] as StockShop[];
    const bufs = Object.fromEntries(await Promise.all(shopCodes.map(async (s) => [s, (await channelOf(ctx, p.brand_id, s))?.buffer ?? 0] as const)));
    const g = await gate(ctx, p.brand_id);
    return json({
      product: p.code, erp_warehouse: ONLINE_WAREHOUSE_CODE,
      options: rows.map((r) => ({
        sku: r.code, erp: r.erp ?? "no stock record", pending_orders: r.pending || undefined, fixed_float: r.float ?? undefined,
        shops: Object.fromEntries(Object.entries(r.shops).map(([s, ls]) => {
          const now = ls[0]?.now ?? null; const want = erpSend(r, bufs[s] ?? 0);
          return [STOCK_SHOP_LABEL[s as StockShop], { on_shop: now, reserve: bufs[s] || undefined, erp_would_send: want, diff: want != null && now != null ? want - now : undefined, listings: ls.length > 1 ? ls.length : undefined }];
        })),
      })),
      can_send: g.ok ? "yes (Shopee/TikTok/Lazada · LINE view only)" : `no — ${g.why}`,
      note: "Shop numbers come from the last shop sync (online-stock page refresh). erp_would_send = ERP − pending − reserve.", erp_link: erpLink,
    });
  }
  if (op !== "set") return err("op must be view / set / buffer.");
  if (!ctx.can("products.platforms.publish")) return err("Setting shop stock needs products.platforms.publish.");
  if (ctx.mode !== "direct") return err("This connection can't change shops (save mode is not direct).");
  const shop = shopOf(args.shop);
  if (!shop) return err("shop must be shopee / tiktok / lazada (LINE is view only).");
  if (!SENDABLE.includes(shop)) return err("LINE stock can't be sent from the ERP yet (no LINE stock sender) — view only.");
  const g = await gate(ctx, p.brand_id);
  if (!g.ok) return json({ say: T(ctx, `ส่งสต๊อกไม่ได้ครับ: ${g.why}`, `Can't send stock: ${g.why}`), result: "view_only", why: g.why });
  const ch = await channelOf(ctx, p.brand_id, shop);
  const want = (Array.isArray(args.skus) ? args.skus : []).map((x) => str(x, 60).toUpperCase()).filter(Boolean);
  const target = args.target;
  const useErp = str(target, 10).toLowerCase() === "erp";
  const num = useErp ? null : Number(target);
  if (!useErp && (!Number.isFinite(num) || (num as number) < 0)) return err("target must be a number ≥ 0 or 'erp'.");
  type Line = { code: string; listing_id: string; old: number | null; next: number };
  const lines: Line[] = []; const skipped: string[] = [];
  for (const r of rows) {
    if (want.length && !want.includes(r.code.toUpperCase())) continue;
    const ls = r.shops[shop] ?? [];
    if (!ls.length) { skipped.push(`${r.code} ไม่อยู่บน ${STOCK_SHOP_LABEL[shop]}`); continue; }
    const next = useErp ? erpSend(r, ch?.buffer ?? 0) : toInt(num as number);
    if (next == null) { skipped.push(`${r.code} ไม่มียอดในระบบ`); continue; }
    for (const l of ls) lines.push({ code: r.code, listing_id: l.listing_id, old: l.now, next });
  }
  if (!lines.length) return err(`Nothing to send${skipped.length ? `: ${skipped.join(" · ")}` : ""}.`);
  // ข้อ 5: ครั้งแรกของร้านนี้ = 1 รหัส (ทดสอบต่อหน้าเจ้าของ)
  const { data: tr } = await ctx.admin.from("ui_config").select("value").eq("key", TRIAL_KEY).maybeSingle();
  const trial = ((tr as { value?: Record<string, unknown> } | null)?.value ?? {}) as Record<string, unknown>;
  const firstTime = !trial[shop];
  const firstCode = lines[0].code;
  const use = firstTime ? lines.filter((l) => l.code === firstCode) : lines;
  const preview = use.map((l) => `${l.code}: ${l.old ?? "?"} → ${l.next}`);
  if (args.confirm !== true) {
    return json({
      say: T(ctx, `ตั้งสต๊อก ${STOCK_SHOP_LABEL[shop]} ของ ${p.code} ${use.length} รายการ${firstTime ? " (ครั้งแรกของร้านนี้ ส่งทดสอบ 1 รหัสก่อน)" : ""} ยืนยันไหมครับ`, `Set ${STOCK_SHOP_LABEL[shop]} stock for ${p.code} (${use.length})${firstTime ? " — first time on this shop: one code as a test" : ""}. Confirm?`),
      will_send: preview, reserve: ch?.buffer || undefined, skipped: skipped.length ? skipped : undefined,
      first_send_test: firstTime || undefined, next: "Show old → new, call again with confirm=true after a yes. After sending, check the number on the shop.",
    });
  }
  const byListing = new Map<string, PushEntry[]>();
  for (const l of use) (byListing.get(l.listing_id) ?? byListing.set(l.listing_id, []).get(l.listing_id)!).push({ code: l.code, qty: l.next });
  const sent: Line[] = []; const failed: string[] = [];
  for (const [lid, entries] of byListing) {
    const r = await pushListingStock(ctx.admin, shop, lid, entries);
    for (const s of r.sent) { const l = use.find((x) => x.listing_id === lid && x.code === s.code); if (l) sent.push(l); }
    for (const f of r.failed) failed.push(`${f.code}: ${f.error}`);
  }
  if (sent.length) {
    if (firstTime) await ctx.admin.from("ui_config").upsert({ key: TRIAL_KEY, value: { ...trial, [shop]: new Date().toISOString() }, updated_at: new Date().toISOString() }, { onConflict: "key" });
    await writeAudit(ctx.admin, {
      action: "ai_connect.stock_set", entityType: "platform_catalog_listings", entityId: sent[0].listing_id, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { shop, code: p.code, entries: sent.map((l) => ({ listing_id: l.listing_id, code: l.code, old: l.old, new: l.next })), via: viaLabel(ctx.token.client), changes: Object.fromEntries(sent.map((l) => [l.code, { old: l.old, new: l.next }])) },
    });
  }
  return json({
    say: T(ctx, `ส่งสต๊อกขึ้น ${STOCK_SHOP_LABEL[shop]} สำเร็จ ${sent.length}/${use.length} รายการ${failed.length ? ` ไม่สำเร็จ ${failed.length}` : ""}${firstTime && sent.length ? " · ลองดูยอดบนร้านว่าถูกไหม แล้วครั้งต่อไปส่งหลายรหัสได้" : ""}`, `Sent ${sent.length}/${use.length} to ${STOCK_SHOP_LABEL[shop]}${failed.length ? `, ${failed.length} failed` : ""}.`),
    result: sent.length ? "sent" : "failed", sent: sent.map((l) => `${l.code}: ${l.old ?? "?"} → ${l.next}`), failed: failed.length ? failed : undefined,
    remaining_after_test: firstTime && lines.length > use.length ? lines.length - use.length : undefined, undo: "undo_last within 1 hour sends the old numbers back.",
  });
}

async function setBuffer(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.platforms.edit")) return err("Changing the reserve needs products.platforms.edit.");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const shop = shopOf(args.shop);
  if (!shop) return err("shop must be shopee / tiktok / lazada / line.");
  let brandId: string | null = null; let brandName = "";
  const bq = str(args.brand, 80);
  if (bq) {
    const { data } = await ctx.admin.from("brands").select("id, name").ilike("name", `%${bq.replace(/[%_,()]/g, "")}%`).limit(5);
    const l = (data ?? []) as { id: string; name: string }[];
    const hit = l.find((b) => b.name.toLowerCase() === bq.toLowerCase()) ?? l.find((b) => b.name.toLowerCase().startsWith(`${bq.toLowerCase()} `)) ?? (l.length === 1 ? l[0] : null);
    if (!hit) return err(l.length ? `Brand matches several: ${l.map((b) => b.name).join(", ")}` : "Brand not found.");
    brandId = hit.id; brandName = hit.name;
  } else {
    const p = await findProduct(ctx, args.product);
    if (!p?.brand_id) return err("Give brand (or a product of that brand).");
    brandId = p.brand_id;
  }
  const qty = Number(args.qty);
  if (!Number.isFinite(qty) || qty < 0 || qty > 100000) return err("qty must be a number ≥ 0.");
  const ch = await channelOf(ctx, brandId, shop);
  if (!ch) return err(`No stock channel for this brand on ${STOCK_SHOP_LABEL[shop]} yet — open the online-stock page once (it creates the rows).`);
  const next = toInt(qty);
  if (args.confirm !== true) return json({ say: T(ctx, `ตั้งยอดกันไว้ ${STOCK_SHOP_LABEL[shop]}${brandName ? ` ของ ${brandName}` : ""} ${ch.buffer} → ${next} ชิ้น ยืนยันไหมครับ`, `Set the ${STOCK_SHOP_LABEL[shop]} reserve ${ch.buffer} → ${next}. Confirm?`), next: "Call again with confirm=true after a yes." });
  const { error } = await ctx.admin.from("stock_sync_channels").update({ buffer_qty: next, updated_at: new Date().toISOString() }).eq("id", ch.id);
  if (error) return err("Couldn't save the reserve.");
  await writeAudit(ctx.admin, { action: "ai_connect.stock_buffer", entityType: "stock_sync_channels", entityId: ch.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { shop, brand: brandName || brandId, old: ch.buffer, new: next, via: viaLabel(ctx.token.client), changes: { buffer_qty: { old: ch.buffer, new: next } } } });
  return json({ say: T(ctx, `ตั้งยอดกันไว้เป็น ${next} ชิ้นแล้วครับ (มีผลกับยอด "ตามระบบ" ของร้านนี้)`, `Reserve set to ${next}.`), result: "saved", undo: "undo_last puts the old reserve back." });
}

/* ─────────── ย้อน (undo_last) ─────────── */
export async function undoStock(ctx: AiConnectCtx, action: string, entityId: string | null, m: Record<string, unknown>, at: string): Promise<{ ok: boolean; note: string }> {
  if (action === "ai_connect.stock_buffer") {
    if (!entityId) return { ok: false, note: "nothing to undo" };
    const { error } = await ctx.admin.from("stock_sync_channels").update({ buffer_qty: Number(m.old) || 0 }).eq("id", entityId);
    return error ? { ok: false, note: "couldn't restore the reserve" } : { ok: true, note: `reserve back to ${Number(m.old) || 0}` };
  }
  if (Date.now() - new Date(at).getTime() > STOCK_UNDO_MS) return { ok: false, note: "more than 1 hour ago — set the stock again instead" };
  const shop = String(m.shop ?? "") as StockShop;
  const entries = (Array.isArray(m.entries) ? m.entries : []) as { listing_id: string; code: string; old: number | null }[];
  const byListing = new Map<string, PushEntry[]>();
  for (const e of entries) if (e.old != null) (byListing.get(e.listing_id) ?? byListing.set(e.listing_id, []).get(e.listing_id)!).push({ code: e.code, qty: e.old });
  let n = 0; const fails: string[] = [];
  for (const [lid, list] of byListing) { const r = await pushListingStock(ctx.admin, shop, lid, list); n += r.sent.length; fails.push(...r.failed.map((f) => `${f.code}: ${f.error}`)); }
  return n ? { ok: true, note: `${n} stock number(s) sent back${fails.length ? ` (${fails.length} failed)` : ""}` } : { ok: false, note: fails.join(" · ") || "no previous numbers known" };
}
