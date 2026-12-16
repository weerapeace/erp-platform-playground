/**
 * ปิดขาย / ลบถาวร / กู้คืน สินค้าบนร้าน — หลังบ้านกลาง (เรียกจาก /api/platform-catalog/listing-remove เท่านั้น · สิทธิ์ products.platforms.delete)
 * กติกา: lib/platform-listing-remove (pure) · ต่อร้าน 1 ตัวต่อ (adapter): โหลดสด → สถานะ → ปิดขาย / ลบ / กู้คืน
 *   ลบ: (ข้อ 1) ต้องปิดขายแล้ว · (ข้อ 2) ออเดอร์ค้าง/โปรโมชัน = ข้าม · (ข้อ 3) เก็บสำเนาลงถังขยะก่อน (บันทึกไม่ได้ = ไม่ลบ)
 *        → ลบบนร้าน (พลาด = เอาสำเนาออก) → ติดป้าย "ไม่อยู่บนร้านแล้ว" ในระบบ → ประวัติ
 *   ปิดขาย: ปิดอยู่แล้ว = ข้าม (สำเร็จ) · สำเร็จ = แก้สำเนาในระบบตามที่สั่ง (ไม่รอร้านอัปเดต — ร้านช้า)
 *   กู้คืน (ข้อ 5): TikTok เท่านั้น → กลับเป็นปิดขาย → ดึงใหม่ลงระบบ + ติดป้ายถังขยะว่ากู้แล้ว
 * ⚠️ แก้ร้านจริงทุกคำสั่ง — หน้าเว็บถามยืนยันก่อน (ลบ = พิมพ์ยืนยัน) และ API ตรวจคำยืนยันซ้ำ
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditDiff, writeAudit } from "@/lib/audit";
import { LISTING_GONE_STATUS, isGoneStatus } from "@/lib/platform-listing-health";
import {
  OPEN_ORDER_STATUSES, deleteBlockers, isRemoveShop, lazadaRemoveState, lineRemoveState, shopeeRemoveState, tiktokRemoveState, unlistBlockers,
  type RemoveAction, type RemoveItemResult, type RemoveShop, type RemoveState,
} from "@/lib/platform-listing-remove";
import { shopeeDeleteItem, shopeeErrorText, shopeeUnlistItems } from "@/lib/shopee";
import { shopeeUnlistErrors } from "@/lib/shopee-listing-edit";
import { lazDeactivateProduct, lazErrorText, lazRemoveSkus, lazUpdateProduct } from "@/lib/lazada";
import { lazadaListingView, lazDeactivateXml, lazRawAfterStatus, lazUpdateProductXml } from "@/lib/lazada-listing-edit";
import { ttsDeleteProducts, ttsErrorText, ttsRecoverProducts, ttsSetProductsActive } from "@/lib/tiktok-shop";
import { tiktokDisplayErrors, tiktokListingView } from "@/lib/tiktok-listing-edit";
import { lineDeleteProduct, lineGetProduct, lineSetDisplay } from "@/lib/line-shopping";
import { lineApiKey } from "@/lib/line-shopping-server";
import { loadShopeeListingLive, saveShopeeSlimCopy } from "@/app/api/shopee/shared";
import { loadLazListingLive } from "@/app/api/lazada/shared";
import { loadTtsListingLive, saveTtsSlimCopy, ttsGetProductRetry } from "@/app/api/tiktok-shop/shared";

type Admin = SupabaseClient;
type Row = { id: string; platform_id: string; brand_id: string | null; external_product_id: string | null; title: string | null; price: number | null; status: string | null; raw: Record<string, unknown> | null; matched_parent_sku_id: string | null };
export type RemoveActor = { id: string | null; name: string | null };

/** สินค้าตัวนี้บนร้าน "ตอนนี้" + คำสั่งที่ทำกับมันได้ */
type Live = {
  state: RemoveState;
  statusText: string;
  /** ข้อมูลสดจากร้าน (เก็บลงถังขยะก่อนลบ) */
  snapshot: unknown;
  /** ตัวเลือกที่อยู่ในโปรโมชัน (Shopee) */
  promo: number;
  /** ช่องใน platform_order_items.raw ที่ใช้หาออเดอร์ของสินค้านี้ + ค่า */
  orderKey: { field: string; values: string[] } | null;
  unlist: () => Promise<string[]>;
  /** เปิดขายกลับ (ย้อนขั้นปิดขาย) */
  relist: () => Promise<string[]>;
  del: () => Promise<void>;
  recover?: () => Promise<void>;
};
type LiveResult = { ok: true; live: Live } | { ok: false; error: string; gone?: boolean };

const errText = (shop: RemoveShop, e: unknown) => (shop === "shopee" ? shopeeErrorText(e) : shop === "lazada" ? lazErrorText(e) : shop === "tiktok" ? ttsErrorText(e) : (e as Error).message);

async function loadLive(admin: Admin, shop: RemoveShop, row: Row, userId: string | null): Promise<LiveResult> {
  if (shop === "shopee") {
    const r = await loadShopeeListingLive(admin, row.id, userId);
    if (!r.ok) return { ok: false, error: r.error, gone: r.status === 404 };
    return { ok: true, live: {
      state: shopeeRemoveState(r.view.status), statusText: r.view.status, snapshot: r.live,
      promo: r.view.models.filter((m) => m.promo).length || (r.view.inPromotion ? 1 : 0),
      orderKey: { field: "item_id", values: [r.itemId] },
      unlist: async () => {
        const resp = await shopeeUnlistItems(r.accessToken, r.shopId, [{ itemId: r.itemId, unlist: true }]);
        const errs = shopeeUnlistErrors(resp, r.itemId);
        if (errs.length) throw new Error(errs.join(" · "));
        const err = await saveShopeeSlimCopy(admin, r.row, { ...r.live, base: { ...r.live.base, item_status: "UNLIST" } });
        return err ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${err}`] : [];
      },
      relist: async () => {
        const resp = await shopeeUnlistItems(r.accessToken, r.shopId, [{ itemId: r.itemId, unlist: false }]);
        const errs = shopeeUnlistErrors(resp, r.itemId);
        if (errs.length) throw new Error(errs.join(" · "));
        const err = await saveShopeeSlimCopy(admin, r.row, { ...r.live, base: { ...r.live.base, item_status: "NORMAL" } });
        return err ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${err}`] : [];
      },
      del: async () => { await shopeeDeleteItem(r.accessToken, r.shopId, r.itemId); },
    } };
  }
  if (shop === "lazada") {
    const live = await loadLazListingLive(admin, row.id, userId);
    if (!live.ok) return { ok: false, error: live.error, gone: live.status === 404 };
    const view = lazadaListingView(live.item);
    if (!view) return { ok: false, error: "Lazada ส่งข้อมูลสินค้ามาไม่ครบ" };
    const skuIds = view.skus.map((s) => s.skuId).filter((id) => /^\d+$/.test(id));
    return { ok: true, live: {
      state: lazadaRemoveState(view.status, view.skus.map((s) => s.status)), statusText: view.status ?? "", snapshot: live.item, promo: 0,
      orderKey: { field: "sku_id", values: skuIds },
      unlist: async () => {
        await lazDeactivateProduct(live.gateway, live.accessToken, lazDeactivateXml(live.itemId));
        const after = lazRawAfterStatus(live.row.raw?.lazada, new Map(view.skus.map((s) => [s.skuId, "inactive" as const])));
        const { error } = await admin.from("platform_catalog_listings").update({ raw: { ...(live.row.raw ?? {}), lazada: after.lazada }, status: after.status, updated_at: new Date().toISOString() }).eq("id", row.id);
        return error ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${error.message}`] : [];
      },
      relist: async () => {
        const on = new Map(view.skus.map((s) => [s.skuId, "active" as const]));
        await lazUpdateProduct(live.gateway, live.accessToken, lazUpdateProductXml(live.itemId, view.skus.map((s) => ({ skuId: s.skuId, sellerSku: s.sellerSku, status: s.status })), {}, on));
        const after = lazRawAfterStatus(live.row.raw?.lazada, on);
        const { error } = await admin.from("platform_catalog_listings").update({ raw: { ...(live.row.raw ?? {}), lazada: after.lazada }, status: after.status, updated_at: new Date().toISOString() }).eq("id", row.id);
        return error ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${error.message}`] : [];
      },
      del: async () => {
        if (!skuIds.length) throw new Error("ไม่รู้รหัส SKU บน Lazada — ดึงตัวนี้จาก Lazada ใหม่");
        await lazRemoveSkus(live.gateway, live.accessToken, live.itemId, skuIds);
      },
    } };
  }
  if (shop === "tiktok") {
    const live = await loadTtsListingLive(admin, row.id, userId);
    if (!live.ok) return { ok: false, error: live.error, gone: live.status === 404 };
    const view = tiktokListingView(live.detail);
    if (!view) return { ok: false, error: "TikTok ส่งข้อมูลสินค้ามาไม่ครบ" };
    const refresh = async () => {
      try { const fresh = await ttsGetProductRetry(live.accessToken, live.cipher, live.productId); const err = await saveTtsSlimCopy(admin, live.row, fresh); return err ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${err}`] : []; }
      catch { return ["TikTok ตอบรับแล้ว แต่ดึงข้อมูลกลับมาไม่ได้ — กดดึงตัวนี้จาก TikTok ภายหลัง"]; }
    };
    return { ok: true, live: {
      state: tiktokRemoveState(view.productStatus ?? view.status), statusText: view.productStatus ?? view.status ?? "", snapshot: live.detail, promo: 0,
      orderKey: { field: "sku_id", values: view.skus.map((s) => s.skuId).filter(Boolean) },
      unlist: async () => {
        const errs = tiktokDisplayErrors(await ttsSetProductsActive(live.accessToken, live.cipher, [live.productId], false), live.productId);
        if (errs.length) throw new Error(errs.join(" · "));
        return refresh();
      },
      relist: async () => {
        const errs = tiktokDisplayErrors(await ttsSetProductsActive(live.accessToken, live.cipher, [live.productId], true), live.productId);
        if (errs.length) throw new Error(errs.join(" · "));
        return ["TikTok จะส่งสินค้าไปตรวจก่อนเปิดขาย", ...await refresh()];
      },
      del: async () => {
        const errs = tiktokDisplayErrors(await ttsDeleteProducts(live.accessToken, live.cipher, [live.productId]), live.productId);
        if (errs.length) throw new Error(errs.join(" · "));
      },
      recover: async () => {
        const errs = tiktokDisplayErrors(await ttsRecoverProducts(live.accessToken, live.cipher, [live.productId]), live.productId);
        if (errs.length) throw new Error(errs.join(" · "));
        await refresh();
      },
    } };
  }
  // LINE
  const pid = String(row.external_product_id ?? "").trim();
  if (!pid) return { ok: false, error: "ไม่มีเลขสินค้าบน LINE" };
  const k = await lineApiKey(admin, row.brand_id, row.platform_id);
  if (!k.apiKey) return { ok: false, error: k.error ?? "ไม่มีกุญแจร้าน LINE" };
  const key = k.apiKey;
  const g = await lineGetProduct(key, pid);
  if (!g.ok) return { ok: false, error: g.error ?? `HTTP ${g.status}` };
  return { ok: true, live: {
    state: lineRemoveState(g.row?.isDisplay, !!g.row), statusText: g.row ? (g.row.isDisplay === false ? "hide" : "onsale") : "not_found", snapshot: g.row, promo: 0, orderKey: null,
    unlist: async () => {
      const res = await lineSetDisplay(key, pid, "hide");
      if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`);
      const { error } = await admin.from("platform_catalog_listings").update({ raw: { ...(row.raw ?? {}), line: { ...(g.row ?? {}), isDisplay: false } }, updated_at: new Date().toISOString() }).eq("id", row.id);
      return error ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${error.message}`] : [];
    },
    relist: async () => {
      const res = await lineSetDisplay(key, pid, "onsale");
      if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`);
      const { error } = await admin.from("platform_catalog_listings").update({ raw: { ...(row.raw ?? {}), line: { ...(g.row ?? {}), isDisplay: true } }, updated_at: new Date().toISOString() }).eq("id", row.id);
      return error ? [`บันทึกสำเนาในระบบไม่สำเร็จ: ${error.message}`] : [];
    },
    del: async () => {
      const res = await lineDeleteProduct(key, pid);
      if (!res.ok && res.status !== 404) throw new Error(res.error || `HTTP ${res.status}`);
    },
  } };
}

/** ออเดอร์ที่ยังไม่จบใน 60 วัน (ข้อมูลในระบบ) */
async function openOrderCount(admin: Admin, shop: RemoveShop, platformId: string, key: Live["orderKey"]): Promise<number | null> {
  const statuses = OPEN_ORDER_STATUSES[shop];
  if (!key || !key.values.length || !statuses.length) return null;
  const { data, error } = await admin.from("platform_order_items").select("id, platform_orders!inner(platform_status, platform_id, created_at)")
    .in(`raw->>${key.field}`, key.values.slice(0, 200)).in("platform_orders.platform_status", [...statuses]).eq("platform_orders.platform_id", platformId)
    .gte("platform_orders.created_at", new Date(Date.now() - 60 * 86400_000).toISOString()).limit(50);
  if (error) return null;
  return (data ?? []).length;
}

async function loadRows(admin: Admin, ids: string[]): Promise<{ rows: Row[]; codeOf: Map<string, string>; parentCode: Map<string, string> }> {
  const { data } = await admin.from("platform_catalog_listings").select("id, platform_id, brand_id, external_product_id, title, price, status, raw, matched_parent_sku_id").in("id", ids);
  const rows = (data ?? []) as Row[];
  const pids = [...new Set(rows.map((r) => r.platform_id))];
  const { data: pf } = await admin.from("erp_platforms").select("id, code").in("id", pids.length ? pids : ["00000000-0000-0000-0000-000000000000"]);
  const codeOf = new Map(((pf ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));
  const parents = [...new Set(rows.map((r) => r.matched_parent_sku_id).filter((x): x is string => !!x))];
  const { data: ps } = parents.length ? await admin.from("parent_skus_v2").select("id, code").in("id", parents) : { data: [] };
  const parentCode = new Map(((ps ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));
  return { rows, codeOf, parentCode };
}

/** คำยืนยันที่ API ตรวจซ้ำ (ลบถาวร): 1 รายการ = รหัสรุ่น/เลขบนร้าน · หลายรายการ = จำนวน */
export async function expectedConfirm(admin: Admin, ids: string[]): Promise<string> {
  if (ids.length !== 1) return String(ids.length);
  const { rows, parentCode } = await loadRows(admin, ids);
  const r = rows[0];
  return (r ? (r.matched_parent_sku_id && parentCode.get(r.matched_parent_sku_id)) || r.external_product_id || "" : "").trim();
}

const audit = (admin: Admin, actor: RemoveActor, row: Row, shop: RemoveShop, action: RemoveAction, meta: Record<string, unknown>) => writeAudit(admin, {
  action: action === "delete" ? "delete" : "update", entityType: "platform_catalog", entityId: row.id, actorId: actor.id, actorName: actor.name,
  metadata: { source: "listing_remove", action, platform: shop, external_product_id: row.external_product_id, title: row.title, ...meta },
});

/** ทำทีละรายการ (ลำดับตามที่ส่ง) — ผลรายตัว · ไม่โยน error */
export async function runListingRemove(admin: Admin, action: RemoveAction, ids: string[], actor: RemoveActor, opts: { requireUnlisted: boolean; checkSafety: boolean }): Promise<RemoveItemResult[]> {
  const { rows, codeOf } = await loadRows(admin, ids);
  const out: RemoveItemResult[] = [];
  for (const id of ids) {
    const row = rows.find((r) => r.id === id);
    if (!row) { out.push({ listing_id: id, ok: false, error: "ไม่พบรายการนี้ในระบบ" }); continue; }
    const shop = codeOf.get(row.platform_id) ?? null;
    if (!isRemoveShop(shop)) { out.push({ listing_id: id, ok: false, error: "ร้านนี้ยังปิดขาย/ลบจากระบบไม่ได้" }); continue; }
    if (action !== "recover" && isGoneStatus(row.status)) { out.push({ listing_id: id, ok: true, skipped: true, state: "gone", reasons: ["ไม่อยู่บนร้านแล้ว"] }); continue; }
    try {
      out.push(await runOne(admin, action, shop, row, actor, opts));
    } catch (e) {
      const error = errText(shop, e);
      await audit(admin, actor, row, shop, action, { ok: false, error, raw_error: (e as Error).message });
      out.push({ listing_id: id, ok: false, error });
    }
  }
  return out;
}

async function runOne(admin: Admin, action: RemoveAction, shop: RemoveShop, row: Row, actor: RemoveActor, opts: { requireUnlisted: boolean; checkSafety: boolean }): Promise<RemoveItemResult> {
  const id = row.id;
  if (action === "recover") return recoverOne(admin, shop, row, actor);
  const loaded = await loadLive(admin, shop, row, actor.id);
  if (!loaded.ok) {
    // ไม่เจอบนร้านแล้ว = ติดป้ายในระบบให้ (เหมือน "เช็กว่าลบแล้ว")
    if (loaded.gone && action !== "check") await markGone(admin, actor, row, shop, "ไม่เจอบนร้านแล้ว");
    return loaded.gone ? { listing_id: id, ok: true, skipped: true, state: "gone", reasons: ["ไม่อยู่บนร้านแล้ว — ติดป้ายในระบบให้แล้ว"] } : { listing_id: id, ok: false, error: loaded.error };
  }
  const live = loaded.live;
  const reasons: string[] = [];
  if (action === "relist") {
    if (live.state === "selling" || live.state === "review") return { listing_id: id, ok: true, skipped: true, state: live.state, reasons: ["เปิดขายอยู่แล้ว"] };
    if (live.state !== "unlisted") return { listing_id: id, ok: false, skipped: true, state: live.state, reasons: unlistBlockers(live.state).length ? unlistBlockers(live.state) : ["สถานะนี้เปิดขายจากที่นี่ไม่ได้"] };
    const warnings = await live.relist();
    await audit(admin, actor, row, shop, "relist", { ok: true, changes: auditDiff({ status: live.statusText }, { status: "เปิดขาย" }).map((c) => ({ ...c, label: "สถานะขาย" })), warnings });
    return { listing_id: id, ok: true, state: "selling", warnings };
  }
  if (action === "unlist" || action === "check") {
    if (action === "check") {
      reasons.push(...deleteBlockers(live.state, { requireUnlisted: opts.requireUnlisted }));
      if (opts.checkSafety) reasons.push(...await safetyReasons(admin, shop, row, live));
      return { listing_id: id, ok: true, state: live.state, reasons };
    }
    if (live.state === "unlisted" || live.state === "draft") return { listing_id: id, ok: true, skipped: true, state: live.state, reasons: ["ปิดขายอยู่แล้ว"] };
    const block = unlistBlockers(live.state);
    if (block.length) return { listing_id: id, ok: false, skipped: true, state: live.state, reasons: block };
    const warnings = await live.unlist();
    await audit(admin, actor, row, shop, "unlist", { ok: true, changes: auditDiff({ status: live.statusText }, { status: "ปิดขาย" }).map((c) => ({ ...c, label: "สถานะขาย" })), warnings });
    return { listing_id: id, ok: true, state: "unlisted", warnings };
  }
  // ลบถาวร
  reasons.push(...deleteBlockers(live.state, { requireUnlisted: opts.requireUnlisted }));
  if (opts.checkSafety && !reasons.length) reasons.push(...await safetyReasons(admin, shop, row, live));
  if (reasons.length) return { listing_id: id, ok: false, skipped: true, state: live.state, reasons };
  // ข้อ 3: สำเนาก่อนลบ — บันทึกไม่ได้ = ไม่ลบ
  const { data: trash, error: tErr } = await admin.from("platform_listing_trash").insert({
    listing_id: row.id, platform_id: row.platform_id, platform_code: shop, brand_id: row.brand_id, external_product_id: row.external_product_id,
    title: row.title, matched_parent_sku_id: row.matched_parent_sku_id, listing_snapshot: row, live_snapshot: live.snapshot ?? null,
    deleted_by: actor.id, deleted_by_name: actor.name, recoverable: shop === "tiktok",
  }).select("id").single();
  if (tErr || !trash) return { listing_id: id, ok: false, error: `เก็บสำเนาก่อนลบไม่สำเร็จ (${tErr?.message ?? "?"}) — ยังไม่ได้ลบ` };
  const trashId = (trash as { id: string }).id;
  try { await live.del(); }
  catch (e) {
    await admin.from("platform_listing_trash").delete().eq("id", trashId);
    throw e;
  }
  await markGone(admin, actor, row, shop, "ลบจากระบบ", trashId, live.statusText);
  return { listing_id: id, ok: true, state: "gone" };
}

async function safetyReasons(admin: Admin, shop: RemoveShop, row: Row, live: Live): Promise<string[]> {
  const out: string[] = [];
  if (live.promo) out.push(`อยู่ในโปรโมชัน ${live.promo} ตัวเลือก — ถอดออกจากโปรก่อนลบ`);
  const open = await openOrderCount(admin, shop, row.platform_id, live.orderKey);
  if (open) out.push(`มีออเดอร์ที่ยังไม่จบ ${open} รายการ — รอส่งเสร็จก่อนลบ`);
  return out;
}

/** ติดป้าย "ไม่อยู่บนร้านแล้ว" + บันทึกว่าใครลบ + ประวัติ */
async function markGone(admin: Admin, actor: RemoveActor, row: Row, shop: RemoveShop, note: string, trashId?: string, statusBefore?: string) {
  const now = new Date().toISOString();
  await admin.from("platform_catalog_listings").update({
    status: LISTING_GONE_STATUS, updated_at: now,
    raw: { ...(row.raw ?? {}), removed_by_erp: { at: now, by: actor.id, by_name: actor.name, note, ...(trashId ? { trash_id: trashId } : {}) } },
  }).eq("id", row.id);
  // ลบออกจากร้านจริงแล้ว → ร่างของสินค้านี้ต้องเลิกจำรหัสบนร้าน ไม่งั้นลงใหม่ไม่ได้ ("มีบนร้านแล้ว — ไม่สร้างซ้ำ") · กู้คืน (TikTok) ใส่กลับใน recoverOne
  let draftsCleared = 0;
  if (trashId && row.external_product_id) {
    const { data: cleared } = await admin.from("platform_listing_drafts").update({ platform_product_id: null, updated_at: now })
      .eq("platform_id", row.platform_id).eq("platform_product_id", String(row.external_product_id)).select("id");
    draftsCleared = Array.isArray(cleared) ? cleared.length : 0;
  }
  await audit(admin, actor, row, shop, trashId ? "delete" : "check", {
    ...(draftsCleared ? { drafts_unlinked: draftsCleared } : {}),
    ok: true, note, trash_id: trashId ?? null,
    changes: auditDiff({ status: statusBefore ?? row.status ?? "?" }, { status: LISTING_GONE_STATUS }).map((c) => ({ ...c, label: "สถานะบนร้าน" })),
  });
}

/** ข้อ 5: กู้คืน (TikTok) — รายการในระบบกลับมา (สถานะตามร้าน = ปิดขาย) + ติดป้ายถังขยะ */
async function recoverOne(admin: Admin, shop: RemoveShop, row: Row, actor: RemoveActor): Promise<RemoveItemResult> {
  if (shop !== "tiktok") return { listing_id: row.id, ok: false, skipped: true, reasons: ["ร้านนี้ลบแล้วกู้คืนไม่ได้ (มีแค่ TikTok)"] };
  const loaded = await loadLive(admin, shop, row, actor.id);
  if (!loaded.ok || !loaded.live.recover) return { listing_id: row.id, ok: false, error: loaded.ok ? "กู้คืนไม่ได้" : loaded.error };
  if (loaded.live.state !== "gone") return { listing_id: row.id, ok: false, skipped: true, state: loaded.live.state, reasons: [`บน TikTok ไม่ได้อยู่ในสถานะลบแล้ว (${loaded.live.statusText})`] };
  await loaded.live.recover();
  const now = new Date().toISOString();
  const { data: cur } = await admin.from("platform_catalog_listings").select("status, raw").eq("id", row.id).maybeSingle();
  const c = cur as { status: string | null; raw: Record<string, unknown> | null } | null;
  const raw = { ...(c?.raw ?? row.raw ?? {}) }; delete raw.removed_by_erp;
  await admin.from("platform_catalog_listings").update({ raw, ...(isGoneStatus(c?.status) ? { status: "SELLER_DEACTIVATED" } : {}), updated_at: now }).eq("id", row.id);
  await admin.from("platform_listing_trash").update({ restored_at: now, restored_by: actor.id }).eq("listing_id", row.id).is("restored_at", null);
  if (row.matched_parent_sku_id && row.external_product_id) {
    await admin.from("platform_listing_drafts").update({ platform_product_id: String(row.external_product_id), updated_at: now })
      .eq("platform_id", row.platform_id).eq("parent_sku_id", row.matched_parent_sku_id).is("platform_product_id", null);
  }
  await audit(admin, actor, row, shop, "recover", { ok: true, changes: auditDiff({ status: LISTING_GONE_STATUS }, { status: "SELLER_DEACTIVATED" }).map((x) => ({ ...x, label: "สถานะบนร้าน" })) });
  return { listing_id: row.id, ok: true, state: "unlisted", warnings: ["กู้คืนแล้ว — สินค้ากลับมาเป็นปิดขาย (เปิดขายเองในลิ้นชักเมื่อพร้อม)"] };
}
