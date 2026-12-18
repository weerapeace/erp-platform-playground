/**
 * ร้านที่ลงขายแล้ว ตรงกับระบบไหม (รูป/รายละเอียด/ชื่อตัวเลือก/ราคา) — /api/platform-catalog/drift
 * ตัวตรวจ/ประกอบ = lib/platform-listing-drift-server (ของกลาง · cron ใช้ตัวเดียวกัน) — route นี้ไม่ยิงร้านเอง
 *
 *  GET ?parent_sku_id=            → ผลตรวจที่จดไว้ของทุกร้านที่ลงสินค้านี้ { rows: StoredDrift[] }   (products.platforms.view)
 *  GET ?listing_id=               → ตรวจสด 1 รายการ (ดึงจากร้าน + ระบบ) แล้วจด { check }            (products.platforms.view)
 *  GET ?listing_id=&part=variants → สีในระบบ (รหัส · ชื่อตัวเลือก · ราคา · รูป · สต๊อก) { variants } — แท็บตัวเลือกในลิ้นชัก (2026-11-24)
 *  POST { action:"recheck", parent_sku_id } → ตรวจสดทุกร้านที่ลงสินค้านี้ (หลังแก้สินค้า) { rows }     (products.platforms.view)
 *  POST { action:"build", listing_id, keys } → คำสั่งส่งของเรื่องที่ติ๊ก (หน้าเว็บยิงไป API แก้สินค้าบนร้านเดิม) { calls, skipped, items }
 *  POST { action:"mark", listing_id, keys }  → หลังส่งสำเร็จ: จำชุดรูปที่ส่ง + ตรวจใหม่ { check }
 *     build/mark = products.platforms.publish (นำไปสู่การแก้ร้านจริง · route ปลายทางตรวจสิทธิ์/ชนกัน/ลงประวัติเองอีกชั้น)
 *  POST { action:"adopt", listing_id, key }               → "ให้ระบบใช้ค่านี้": ค่าบนร้านตอนนี้ → ร่างของร้านนี้ (ชื่อ/รายละเอียด/ข้อมูลจำเพาะ) { before, after, label, check }
 *  POST { action:"replace_words", listing_id, key } → แทนคำต้องห้ามในชื่อ/รายละเอียดด้วยคำแนะนำ (ร่างของร้านนี้ · ย้อนด้วย adopt_undo) { before, after, replaced, check }
 *  POST { action:"adopt_undo", listing_id, key, before }  → ย้อนกลับค่าเดิมในร่าง { check }
 *     adopt/adopt_undo = products.platforms.edit (แก้ร่างในระบบ · ไม่แตะร้าน · ประวัติ auditDiff) — เจ้าของเลือก 2026-11-23 ข้อ 1
 *  POST { action:"ignore"|"unignore", listing_id, key }   → "ข้าม (ถือว่าตรง)" / เลิกข้าม (จำใน raw.sys_sync.ignore · ฝั่งใดเปลี่ยน = เตือนใหม่) { check }
 *  POST { action:"adopt_options", listing_id, codes, central } → ชื่อตัวเลือกบนร้าน → ระบบ (ร่างของร้านนี้ · central = Color Th ของ SKU กลาง ต้องมี products.edit) { before, changed, warnings, check }
 *  POST { action:"adopt_options_undo", listing_id, before } → ย้อน (products.edit) { check }   — เจ้าของเลือก 2026-11-24 หน้าอัปเดตให้ตรง ข้อ 1, 2, 5
 *  ── เลือกฝั่งทีละแถว (เจ้าของเลือก 2026-12-14 ข้อ 1-6) ──
 *  POST build … + only { price?|options?|variant_images?: รหัสที่ส่ง } → ส่งเฉพาะแถวที่เลือก "ใช้ของระบบ"
 *  POST { action:"keep_rows", listing_id, key, codes, on } → จำ/เลิกจำ "ใช้ของร้าน" ทีละแถว (ไม่แตะร้าน/ระบบ) { before, check }   (products.platforms.edit)
 *  POST { action:"keep_rows_undo", listing_id, key, before } → ย้อนค่าที่จำไว้เดิมทั้งเรื่อง { check }
 *  POST { action:"adopt_prices", listing_id, codes } → ราคาบนร้าน → ราคาของร้านนี้ในร่าง (Shopee/Lazada) { before, changed, check } (products.platforms.edit)
 *  POST { action:"adopt_prices_undo", listing_id, before } → ย้อน { check }
 *  POST { action:"adopt_images", listing_id, key: images|desc_images|variant_images, picks: [ลำดับช่อง|รหัส], central } → ดึงรูปบนร้านเข้าคลังรูป + ตั้งเป็นรูปในระบบ
 *       (central = แทนรูปเดิมทุกที่ของสินค้า · ต้อง products.edit) { before, changed, failed, check } · adopt_images_undo { before } → ย้อน
 *  POST { action:"set_prices", listing_id, prices: { รหัส: บาท } } → ราคาที่พิมพ์เอง → ราคาของร้านนี้ในร่าง (Shopee/Lazada) { before, changed, check } · ย้อนด้วย adopt_prices_undo
 *  POST build … + price_override { รหัส: บาท } → ราคาที่พิมพ์เอง ส่งขึ้นร้านเลย (TikTok/LINE ไม่มีราคาแยกร้าน)
 *  POST build … + slots { images?|desc_images?: [ลำดับช่อง] } → ส่งรูปเฉพาะช่องที่เลือก (ช่องอื่นคงรูปเดิมบนร้าน)
 *  POST build … + slot_map { images?|desc_images?: { ช่อง: ["sys"|"shop", ลำดับ] } } → ช่องที่เลือกส่ง เอารูปจากช่องอื่นได้ (สลับ/แทน · 2026-12-18)
 *  build ที่ส่งรูป → จด raw.sys_sync.img_prev (รูปบนร้านก่อนส่ง) · slot_map รับ ["prev", ลำดับ] = ใส่รูปเดิมกลับ · ["none", 0] = เอาช่องนั้นออก · image_look ตอบ prev (2026-12-18)
 *  POST { action:"image_match", listing_id } → จับคู่รูปตามหน้าตาข้ามช่อง { match: { images: [ลำดับรูประบบ|null ต่อช่องบนร้าน], desc_images } } (products.platforms.view · ไม่แตะอะไร)
 *  POST { action:"slot_order", listing_id, key: images|desc_images, order: [["sys"|"shop", ลำดับ]] } → บันทึกลำดับรูปที่จัดไว้เข้าร่างของร้านนี้ { before, changed, failed, check } · slot_order_undo { before } → ย้อน
 *  POST { action:"image_look", listing_id } → เทียบหน้าตารูปตัวเลือกทีละรหัส { looks: { CODE: same|diff|unknown } } (products.platforms.view · ไม่แตะอะไร)
 * ไม่แตะสต๊อก
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { DRIFT_KEYS, type DriftKey } from "@/lib/platform-listing-drift";
import { adoptShopImages, undoAdoptShopImages, type ImageAdoptBefore, type ImageAdoptKey } from "@/lib/platform-listing-drift-server";
import { SLOT_KEYS, cleanSlotMap, type DriftSlotMap, type DriftSlotOnly, type SlotKey, type SlotSource } from "@/lib/platform-listing-drift";
import { driftImageMatch, saveSlotOrder } from "@/lib/platform-listing-drift-server";
import { adoptShopPrices, driftImageLooks, setDriftRowKeep, undoAdoptShopPrices, undoDriftRowKeep } from "@/lib/platform-listing-drift-server";
import { ROW_KEEP_KEYS, type DriftRowOnly, type RowKeepKey } from "@/lib/platform-listing-drift";
import { adoptShopOptions, adoptShopValue, buildDriftCalls, checkListingDrift, driftListingsOfParent, listingSysVariants, loadStoredDrift, markDriftSent, replaceWordsInDraft, setDriftIgnore, undoAdopt, undoAdoptShopOptions, type OptAdoptBefore } from "@/lib/platform-listing-drift-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
/** { รหัส: ราคา } ที่พิมพ์เอง — ต้องเป็นเลขบวก ไม่เกิน 10 ล้าน · ผิดรูป = null */
const priceMap = (v: unknown): Record<string, number> | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 200)) { const n = Number(x); if (!k.trim() || !Number.isFinite(n) || n <= 0 || n > 1e7) return null; out[k.trim()] = n; }
  return out;
};
const cleanKeys = (v: unknown): DriftKey[] => (Array.isArray(v) ? v.filter((k): k is DriftKey => (DRIFT_KEYS as readonly string[]).includes(String(k))) : []);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  const parentId = (sp.get("parent_sku_id") ?? "").trim();
  if (parentId) return json({ rows: await loadStoredDrift(admin, [parentId], { items: true }), error: null });
  const listingId = (sp.get("listing_id") ?? "").trim();
  if (!listingId) return json({ error: "ต้องระบุ listing_id หรือ parent_sku_id" }, 400);
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  // สีในระบบ (แท็บตัวเลือกในลิ้นชัก · 2026-11-24) — ไม่ดึงร้าน ไม่จดผลตรวจ
  if (sp.get("part") === "variants") {
    const v = await listingSysVariants(admin, listingId, user?.id ?? null);
    return v.ok ? json({ variants: v.variants, platform_code: v.platform_code, error: null }) : json({ variants: null, platform_code: null, error: v.error }, v.status);
  }
  const r = await checkListingDrift(admin, listingId, user?.id ?? null);
  return r.ok ? json({ check: r, error: null }) : json({ check: null, error: r.error }, r.status);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: { action?: string; listing_id?: string; parent_sku_id?: string; keys?: unknown; key?: string; before?: unknown; codes?: unknown; central?: unknown; on?: unknown; only?: unknown; fields?: unknown; slots?: unknown; slot_map?: unknown; order?: unknown; picks?: unknown; prices?: unknown; price_override?: unknown };
  try { body = await request.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  const action = String(body.action ?? "");
  const EDIT_ACTIONS = ["adopt", "adopt_undo", "ignore", "unignore", "adopt_options", "adopt_options_undo", "replace_words", "keep_rows", "keep_rows_undo", "adopt_prices", "adopt_prices_undo", "adopt_images", "adopt_images_undo", "set_prices", "slot_order", "slot_order_undo"];
  const perm = action === "recheck" || action === "image_look" || action === "image_match" ? "products.platforms.view" : EDIT_ACTIONS.includes(action) ? "products.platforms.edit" : "products.platforms.publish";
  const denied = await guardApi(request, perm); if (denied) return denied;
  // แก้ชื่อสีที่ SKU กลาง (ทุกร้านเปลี่ยนตาม) = ต้องมีสิทธิ์แก้สินค้าด้วย
  const central = body.central === true;
  if (((action === "adopt_options" || action === "adopt_images") && central) || action === "adopt_options_undo" || action === "adopt_images_undo") { const d2 = await guardApi(request, "products.edit"); if (d2) return d2; }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const userId = user?.id ?? null;

  if (action === "recheck") {
    const parentId = String(body.parent_sku_id ?? "").trim();
    if (!parentId) return json({ error: "ต้องระบุ parent_sku_id" }, 400);
    const ls = await driftListingsOfParent(admin, parentId);
    // ทีละ 2 ร้าน (แต่ละร้านดึงสดจากร้านจริง)
    for (let i = 0; i < ls.length; i += 2) await Promise.all(ls.slice(i, i + 2).map((l) => checkListingDrift(admin, l.id, userId)));
    return json({ rows: await loadStoredDrift(admin, [parentId], { items: true }), error: null });
  }

  const listingId = String(body.listing_id ?? "").trim();
  if (!listingId) return json({ error: "ต้องระบุ listing_id" }, 400);
  const keys = cleanKeys(body.keys);
  if (action === "adopt" || action === "adopt_undo") {
    const key = cleanKeys([body.key])[0];
    if (!key) return json({ error: "ไม่รู้ว่าเรื่องไหน" }, 400);
    const r = action === "adopt" ? await adoptShopValue(admin, listingId, key, userId, key === "attrs" && Array.isArray(body.fields) ? (body.fields as unknown[]).map((x) => String(x ?? "").trim()).filter(Boolean) : null) : await undoAdopt(admin, listingId, key, body.before ?? null, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "replace_words") {
    const key = cleanKeys([body.key])[0];
    if (!key) return json({ error: "ไม่รู้ว่าเรื่องไหน" }, 400);
    const r = await replaceWordsInDraft(admin, listingId, key, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "ignore" || action === "unignore") {
    const key = cleanKeys([body.key])[0];
    if (!key) return json({ error: "ไม่รู้ว่าเรื่องไหน" }, 400);
    const r = await setDriftIgnore(admin, listingId, key, action === "ignore", userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "adopt_options") {
    const codes = Array.isArray(body.codes) ? (body.codes as unknown[]).map((x) => String(x ?? "").trim()).filter(Boolean) : [];
    if (!codes.length) return json({ error: "เลือกตัวเลือกก่อน" }, 400);
    const r = await adoptShopOptions(admin, listingId, codes, central, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "adopt_options_undo") {
    const b = (body.before && typeof body.before === "object" ? body.before : null) as OptAdoptBefore | null;
    if (!b) return json({ error: "ไม่มีค่าเดิมให้ย้อน" }, 400);
    const r = await undoAdoptShopOptions(admin, listingId, { colors: Array.isArray(b.colors) ? b.colors : [], draft: b.draft ?? null }, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  const codesOf = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : []);
  const rowKey = ROW_KEEP_KEYS.includes(String(body.key) as RowKeepKey) ? (String(body.key) as RowKeepKey) : null;
  if (action === "keep_rows") {
    const codes = codesOf(body.codes);
    if (!rowKey || !codes.length) return json({ error: "เลือกแถวก่อน" }, 400);
    const r = await setDriftRowKeep(admin, listingId, rowKey, codes, body.on !== false, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ before: r.before, check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "keep_rows_undo") {
    if (!rowKey) return json({ error: "ไม่รู้จักเรื่องนี้" }, 400);
    const b = body.before && typeof body.before === "object" ? (body.before as Record<string, { sig: string; at: string | null }>) : null;
    const r = await undoDriftRowKeep(admin, listingId, rowKey, b, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "adopt_prices") {
    const codes = codesOf(body.codes);
    if (!codes.length) return json({ error: "เลือกแถวก่อน" }, 400);
    const r = await adoptShopPrices(admin, listingId, codes, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "set_prices") {
    const prices = priceMap(body.prices);
    if (!prices || !Object.keys(prices).length) return json({ error: "ราคาไม่ถูกต้อง" }, 400);
    const r = await adoptShopPrices(admin, listingId, [], userId, prices);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "adopt_prices_undo") {
    const b = body.before && typeof body.before === "object" ? (body.before as { key?: unknown; prices?: unknown }) : null;
    if (!b || typeof b.key !== "string") return json({ error: "ไม่มีค่าเดิมให้ย้อน" }, 400);
    const r = await undoAdoptShopPrices(admin, listingId, { key: b.key, prices: b.prices ?? null }, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "image_look") {
    const r = await driftImageLooks(admin, listingId, userId);
    return r.ok ? json({ looks: r.looks, slots: r.slots, slotable: r.slotable, prev: r.prev ?? {}, check: r.check ?? null, error: null }) : json({ looks: null, error: r.error }, r.status);
  }
  if (action === "image_match") {
    const r = await driftImageMatch(admin, listingId, userId);
    return r.ok ? json({ match: r.match, error: null }) : json({ match: null, error: r.error }, r.status);
  }
  if (action === "slot_order") {
    const k = SLOT_KEYS.includes(String(body.key) as SlotKey) ? (String(body.key) as SlotKey) : null;
    // บันทึกลำดับเข้าระบบ: เอาเฉพาะรูประบบ/รูปร้าน (รูปก่อนส่ง/ช่องที่เอาออก ไม่ใช่รูปของสินค้า)
    const order: SlotSource[] = Array.isArray(body.order) ? Object.values(cleanSlotMap(Object.fromEntries((body.order as unknown[]).map((x, i) => [i, x])))).filter((x) => x[0] === "sys" || x[0] === "shop") : [];
    if (!k || !order.length) return json({ error: "ยังไม่ได้จัดลำดับรูป" }, 400);
    const r = await saveSlotOrder(admin, listingId, k, order, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "slot_order_undo") {
    const b = body.before && typeof body.before === "object" ? (body.before as ImageAdoptBefore) : null;
    if (!b || typeof b.parentId !== "string") return json({ error: "ไม่มีค่าเดิมให้ย้อน" }, 400);
    // ย้อนได้เฉพาะร่างของร้านนี้ (ไม่แตะระบบกลาง — สิทธิ์แค่แก้ร้าน)
    const { data: lr } = await admin.from("platform_catalog_listings").select("platform_id").eq("id", listingId).maybeSingle();
    const pid = (lr as { platform_id?: string } | null)?.platform_id;
    const drafts = (Array.isArray(b.drafts) ? b.drafts : []).filter((d) => d && d.platform_id === pid);
    const r = await undoAdoptShopImages(admin, listingId, { parentId: b.parentId, drafts, attachments: [], slots: [], skus: [], usages: [], addedUsages: [], addedAttachments: [] }, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "adopt_images") {
    const k = ["images", "desc_images", "variant_images"].includes(String(body.key)) ? (String(body.key) as ImageAdoptKey) : null;
    const picks = Array.isArray(body.picks) ? body.picks.filter((x): x is string | number => typeof x === "string" || (typeof x === "number" && Number.isInteger(x) && x >= 0)).slice(0, 40) : [];
    if (!k || !picks.length) return json({ error: "เลือกรูปก่อน" }, 400);
    const r = await adoptShopImages(admin, listingId, k, picks, central, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    const { check, ...rest } = r;
    return json({ ...rest, check: check.ok ? check : null, error: null });
  }
  if (action === "adopt_images_undo") {
    const b = body.before && typeof body.before === "object" ? (body.before as ImageAdoptBefore) : null;
    if (!b || typeof b.parentId !== "string") return json({ error: "ไม่มีค่าเดิมให้ย้อน" }, 400);
    const r = await undoAdoptShopImages(admin, listingId, b, userId);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json({ check: r.check.ok ? r.check : null, error: null });
  }
  if (action === "build") {
    if (!keys.length) return json({ error: "เลือกเรื่องที่จะส่งก่อน" }, 400);
    const o = body.only && typeof body.only === "object" ? (body.only as Record<string, unknown>) : null;
    const only: DriftRowOnly | null = o ? { ...Object.fromEntries(ROW_KEEP_KEYS.filter((k) => Array.isArray(o[k])).map((k) => [k, codesOf(o[k])])), ...(Array.isArray(o.attrs) ? { attrs: codesOf(o.attrs) } : {}) } : null;
    const so = body.slots && typeof body.slots === "object" ? (body.slots as Record<string, unknown>) : null;
    const slots: DriftSlotOnly | null = so ? Object.fromEntries(SLOT_KEYS.filter((k) => Array.isArray(so[k])).map((k) => [k, (so[k] as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 50)])) : null;
    const sm = body.slot_map && typeof body.slot_map === "object" ? (body.slot_map as Record<string, unknown>) : null;
    const slotMap: DriftSlotMap | null = sm ? Object.fromEntries(SLOT_KEYS.filter((k) => sm[k]).map((k) => [k, cleanSlotMap(sm[k])])) : null;
    const r = await buildDriftCalls(admin, listingId, keys, userId, only, slots, priceMap(body.price_override), slotMap);
    return r.ok ? json({ ...r, error: null }) : json({ error: r.error }, r.status);
  }
  if (action === "mark") {
    const r = await markDriftSent(admin, listingId, keys, userId);
    return r.ok ? json({ check: r, error: null }) : json({ check: null, error: r.error }, r.status);
  }
  return json({ error: "ไม่รู้จักคำสั่งนี้" }, 400);
}
