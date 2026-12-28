/**
 * 📦 สถานีแพ็คสินค้า — /api/packing   (docs/packing-station.md · กติกา lib/packing)
 *
 * GET  ?code=<รหัสที่ยิง>   (packing.pack) → { order, items, box, gate, sessions } — ค้นจาก เลขออเดอร์ / เลขพัสดุ / เลขแพ็กเกจ / เลขพัสดุขนส่งของเรา
 * GET  ?order_id=<id>       (packing.pack) → เหมือน ?code= แต่เปิดจากคิว (เลือกแทนการยิง — กรณีเครื่องยิงเสีย)
 * GET  ?boxes=1             (packing.pack) → { boxes } ทะเบียนกล่อง (parcel_sizes ที่เปิดใช้)
 * GET  ?queue=1             (packing.pack) → { queue } ออเดอร์รอแพ็ค (ยังไม่แพ็ค · จ่ายแล้ว · ไม่ยกเลิก) + ใครกำลังแพ็คอยู่
 * GET  ?today=1             (packing.pack) → { sessions, me } บันทึกการแพ็ควันนี้ (เวลาไทย) + แก้ได้ไหม
 *        &date=YYYY-MM-DD    ดูวันอื่น (เวลาไทย · 2026-12-17 โหลด Excel) · &full=1 = เพิ่มร้าน/เลขพัสดุ/สินค้า (สำหรับไฟล์ Excel)
 * POST { action:"start", order_id, scanned_code?, station? }                      (packing.pack) → { session }
 * POST { action:"finish", session_id, status: done|problem|abandoned, box_used?, box_suggested?, checks?, problem?, problem_note?, finish_method?, clip?, gifts? }
 *        🎁 gifts = ของแถมที่ควรได้/ใส่จริง (packing_sessions.gifts · lib/gift-rules) · เปิดสวิตช์ตัดสต๊อกของแถม = ตัดของแถมที่ใส่จริง (syncGiftStock) · ยกเลิก/แก้สถานะ = คืนให้เอง
 *        done = บันทึก platform_orders.packed_at/packed_by (ช่องของเราเอง) · ไม่ตัดสต๊อก ไม่ส่งอะไรไปร้านค้า
 * POST { action:"reopen", session_id }  → ยกเลิกบันทึกนั้น (voided · เก็บประวัติ) แล้วเปิดออเดอร์กลับมาแพ็คใหม่ · { order_id }
 * POST { action:"ack", session_id, method: card|button|key, items? } → รับทราบงานพิเศษ (สลักชื่อ/ห่อ/การ์ด) ก่อนแพ็ค · บันทึกใคร/เมื่อไร/โต๊ะไหน + audit packing.special_ack
 * POST { action:"special_tick", session_id, keys[], on } → 🔒 ติ๊ก/เลิกติ๊กงานพิเศษทีละงาน (lib/packing-special) · ครบทุกงานของคำสั่ง = คำสั่งนั้นเป็น "เสร็จ" · เลิกติ๊ก = กลับ "ยังไม่ทำ"
 * POST { action:"special_unlock", session_id, on, reason? } (packing.manage) → หัวหน้าอนุญาตให้แพ็คก่อนงานพิเศษเสร็จ / ล็อกกลับ · audit
 *        งานพิเศษยังไม่ติ๊กครบ + เปิดสวิตช์ (ui_config specialLock) → finish/edit เป็น done ไม่ได้ (409 special_locked)
 * POST { action:"edit", session_id, status?: done|problem|voided, box_used?, problem?, problem_note? } → แก้บันทึก
 *        สิทธิ์แก้: คนแพ็คเจ้าของบันทึก ภายในวันเดียวกัน · packing.manage แก้ได้ทุกใบ (lib/packing canEditPackSession) · audit ทุกครั้ง
 *
 * ช่วงทดลอง: คลิปเก็บในเครื่องโต๊ะแพ็ค (clip.store = "local") — ฐานข้อมูลเก็บแค่ขนาด/ความยาว/ลายนิ้วมือไฟล์ · เชื่อม NAS ทีหลัง (§13)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, auditDiff, writeAudit } from "@/lib/audit";
import { guessLooseItems } from "@/lib/platform-order-items-server";
import { categorySetMap, cleanSetItems, resolveParentPackaging, type PackagingSet } from "@/lib/packaging";
import { loadSetRecipes } from "@/lib/sku-set-server";
import type { SetRecipe } from "@/lib/sku-set";
import {
  cleanScanCode, packGate, suggestBox, canEditPackSession, packedFromSessions, PACK_FINISH_STATUSES, PACK_PROBLEMS, FINISH_METHODS, PACK_EDIT_STATUSES, PACK_LOCK_MINUTES, UNPAID_STATUSES,
  type BoxSize, type PackFinishStatus, type PackEditStatus,
} from "@/lib/packing";
import { reqLang, reqT, langT } from "@/lib/lang-server";
import { evaluateOrdersGifts, giftSkuInfo, syncGiftStock } from "@/lib/gift-rules-server";
import { cleanPackGifts, giftPrepList, type GiftEval } from "@/lib/gift-rules";
import type { Lang } from "@/lib/lang";
import { insMarkKey, instructionMoves, markKeys, mergeSpecialStates, cleanSpecialState, specialBlockText, specialLeft, specialTodo, type SpecialState } from "@/lib/packing-special";
import { loadOrderSpecial, loadOrderSpecialById, loadOrdersSpecial, loadSpecialLock, orderBuyerNote, orderSpecialItems, type OrderSpecial } from "@/lib/packing-special-server";
import { platformWhShipLabel, shipsFromPlatformWh } from "@/lib/platform-warehouse";
import { loadOrderSwaps, swapItemRows, type OrderSwaps } from "@/lib/order-swap-server";
import { followupGiftRows, followupIdFromQueue, isFollowupNo, shouldAutoFollowup } from "@/lib/order-followup";
import { autoFollowupFromSession, followupById, followupPackLookup, followupQueueRows, syncFollowupFromPack } from "@/lib/order-followup-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

const ORDER_COLS = "id, platform_id, brand_id, external_order_id, order_no, customer_name, status, platform_status, ship_by_at, ordered_at, created_at, tracking_no, package_no, carrier, cod_amount, source, packed_at, packed_by, shipping, raw->>buyer_message, shopee_note:raw->shopee->>message_to_seller, ls_note:raw->line_shopping->>remarkBuyer, raw->>note, wh_flag:raw->shopee->>fulfillment_flag";
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

async function whoAmI(request: Request, admin: Admin): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return { id: null, name: null };
    const { data } = await admin.from("user_profiles").select("display_name, username, email").eq("id", user.id).maybeSingle();
    const p = data as { display_name?: string; username?: string; email?: string } | null;
    return { id: user.id, name: p?.display_name || p?.username || p?.email || user.email || null };
  } catch { return { id: null, name: null }; }
}

async function findOrder(admin: Admin, code: string): Promise<Row | null> {
  const variants = [...new Set([code, code.toUpperCase()])];
  const ors = variants.flatMap((c) => [`order_no.eq."${c}"`, `external_order_id.eq."${c}"`, `tracking_no.eq."${c}"`, `package_no.eq."${c}"`]).join(",");
  const { data } = await admin.from("platform_orders").select(ORDER_COLS).or(ors).order("created_at", { ascending: false }).limit(5);
  let rows = (data ?? []) as Row[];
  if (!rows.length) {
    // เลขพัสดุจากการจองขนส่งของเราเอง (ช่องทาง LINE/แชต) อยู่ใน shipping.trackingCode
    const { data: s } = await admin.from("platform_orders").select(ORDER_COLS).in("shipping->>trackingCode", variants).limit(5);
    rows = (s ?? []) as Row[];
  }
  if (!rows.length) return null;
  // ซ้ำหลายใบ = เลือกใบที่มาจาก API ก่อนใบจากเมล (ออเดอร์จากเมลเป็นรายงานยอดขาย)
  return rows.find((r) => r.source !== "email") ?? rows[0];
}

async function lookup(admin: Admin, rawCode: string, orderId0?: string | null, lang: Lang = "th") {
  const t = langT(lang);   // 🌐 ข้อความตามภาษาคนแพ็ค (คุกกี้ erp-lang)
  let order: Row | null = null;
  let code = "";
  if (orderId0) {
    const { data } = await admin.from("platform_orders").select(ORDER_COLS).eq("id", orderId0).maybeSingle();
    order = (data as Row | null) ?? null;
    if (!order) return NextResponse.json({ error: t("ไม่พบออเดอร์นี้แล้ว — ลองรีเฟรชคิว", "This order is no longer found — refresh the queue"), not_found: true }, { status: 404 });
    code = String(order.order_no ?? order.external_order_id ?? "");
  } else {
    code = cleanScanCode(rawCode);
    if (!code) return NextResponse.json({ error: t("รหัสที่ยิงมาอ่านไม่ออก ลองยิงใหม่", "Couldn't read the scanned code — scan again") }, { status: 400 });
    order = await findOrder(admin, code);
    if (!order) return NextResponse.json({ error: t(`ไม่พบออเดอร์ "${code}" — อาจยังไม่ดึงเข้าระบบ (Shopee ดึงทุก 15 นาที) หรือยิงบาร์โค้ดผิดตัว`, `Order "${code}" not found — it may not be pulled in yet (Shopee syncs every 15 min) or the wrong barcode was scanned`), not_found: true }, { status: 404 });
  }
  const orderId = String(order.id);
  // 🎁 ของแถมตามยอด (lib/gift-rules) — เริ่มคิดพร้อมกับโหลดอย่างอื่น · ไม่มีกติกาเปิด = เร็ว (ถาม 2 ครั้ง) · พัง = ไม่โชว์ ไม่ขวางการแพ็ค
  const giftsP = evaluateOrdersGifts(admin, [orderId]).then((g) => packGifts(admin, g.byOrder.get(orderId))).catch((e) => { console.error("[packing] gifts", e); return []; });

  const [{ data: itemRows }, { data: platform }, { data: sessRows }, { data: packer }, special, specialLock, swapMap] = await Promise.all([
    admin.from("platform_order_items").select("id, sku_code, name, qty, matched_sku_id, matched_parent_sku_id, raw").eq("order_id", orderId),
    order.platform_id ? admin.from("erp_platforms").select("code, name_th").eq("id", String(order.platform_id)).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("packing_sessions").select("id, status, packer_id, packer_name, started_at, finished_at, duration_sec, box_used, problem").eq("order_id", orderId).order("started_at", { ascending: false }).limit(5),
    order.packed_by ? admin.from("user_profiles").select("display_name, username").eq("id", String(order.packed_by)).maybeSingle() : Promise.resolve({ data: null }),
    // 🎁 คำสั่งพิเศษ (ห่อ/การ์ด/สลักชื่อ) + 💌 การ์ดของขวัญ + ติ๊กงานพิเศษของออเดอร์ (lib/packing-special-server)
    loadOrderSpecial(admin, order).catch((e) => { console.error("[packing] special", e); return null; }),
    loadSpecialLock(admin),
    loadOrderSwaps(admin, [orderId]).catch((e) => { console.error("[packing] swaps", e); return null; }),
  ]);
  if (!swapMap) return NextResponse.json({ error: t("โหลดข้อมูลเปลี่ยนสินค้าของออเดอร์ไม่สำเร็จ ลองยิงใหม่", "Couldn't load this order's item changes — scan again") }, { status: 503 });
  if (!special) return NextResponse.json({ error: t("โหลดงานพิเศษของออเดอร์ไม่สำเร็จ ลองยิงใหม่", "Couldn't load this order's special work — scan again") }, { status: 503 });
  const rawItems = (itemRows ?? []) as Row[];

  // 🔎 บรรทัดที่ยังจับคู่ไม่ได้ → เดาให้ (แสดงในหน้าแพ็กอย่างเดียว ไม่บันทึกการจับคู่)
  //    1) รหัสร้านที่มีของต่อท้าย เช่น ไซซ์ "MGN369-01XXL" → รหัสลูก/รหัสรุ่นที่ยาวที่สุดที่มีจริง (lib/packing shopCodeGuesses)
  //    2) listing ในร้านที่เคยจับคู่รุ่นไว้แล้ว (platform_catalog_listings) — ถ้ารหัสลูกที่เดาได้อยู่คนละรุ่นกับ listing เชื่อ listing
  const guess = await guessLooseItems(admin, rawItems.map((i) => ({ id: String(i.id), sku_code: str(i.sku_code), matched_sku_id: str(i.matched_sku_id), matched_parent_sku_id: str(i.matched_parent_sku_id), raw: i.raw, platform_id: str(order.platform_id) })));
  const shopRows: Row[] = rawItems.map((i) => {
    const g = guess.get(String(i.id));
    return g ? { ...i, matched_sku_id: g.skuId, matched_parent_sku_id: g.skuId ? null : g.parentId } : i;
  });
  // 🔁 เปลี่ยนสินค้าก่อนส่ง (lib/order-swap) → ให้หยิบ/ยิงตัวใหม่ · ยิงตัวเดิม = ผิดชิ้น + เตือนว่าเปลี่ยนแล้ว
  const guessed: Row[] = swapPackRows(shopRows.map((i) => ({ ...i, order_id: orderId })), swapMap);
  const swapProblems = (swapMap.get(orderId)?.swaps ?? []).filter((s) => s.phase === "before" && s.problem).map((s) => `${s.from_code ?? "?"} → ${[...new Set(s.records.map((r) => r.to_code))].join(" / ")}`);
  const oldSkuIds = [...new Set(guessed.filter((i) => i.swap_from).map((i) => str(i.swap_from_id)).filter((x): x is string => !!x))];
  const { data: oldSkus } = oldSkuIds.length ? await admin.from("skus_v2").select("id, code, barcode").in("id", oldSkuIds) : { data: [] };
  const oldCodes = new Map(((oldSkus ?? []) as Row[]).map((s) => [String(s.id), [str(s.barcode), str(s.code)]]));
  // 🎁 ชุดสินค้า (ชุดเสมือน · lib/sku-set) → แตกเป็นชิ้นให้ยิงทีละชิ้น + ป้าย "จากชุด" (เจ้าของเลือกข้อ 3 · 2026-12-03)
  const setRecipes = await loadSetRecipes(admin, guessed.map((i) => str(i.matched_sku_id))).catch(() => new Map<string, SetRecipe>());
  const items: Row[] = setRecipes.size ? guessed.flatMap((i) => {
    const r = i.matched_sku_id ? setRecipes.get(String(i.matched_sku_id)) : undefined;
    if (!r || !r.items.length) return [i];
    const n = Math.max(1, Math.round(Number(i.qty) || 1));
    return r.items.map((p, k) => ({ ...i, id: `${i.id}:set${k}`, matched_sku_id: p.sku_id, matched_parent_sku_id: null, qty: n * p.qty, name: null, from_set: r.set_code, from_set_name: r.name }));
  }) : guessed;

  const skuIds = [...new Set(items.map((i) => str(i.matched_sku_id)).filter((x): x is string => !!x))];
  const { data: skuRows } = skuIds.length
    ? await admin.from("skus_v2").select("id, code, barcode, color_th, color, cover_image_r2_key, parent_sku_id").in("id", skuIds)
    : { data: [] };
  const skus = new Map(((skuRows ?? []) as Row[]).map((s) => [String(s.id), s]));
  const parentIds = [...new Set([
    ...items.map((i) => str(i.matched_parent_sku_id)),
    ...[...skus.values()].map((s) => str(s.parent_sku_id)),
  ].filter((x): x is string => !!x))];
  const parentOnly = [...new Set(items.filter((i) => !i.matched_sku_id && i.matched_parent_sku_id).map((i) => String(i.matched_parent_sku_id)))];
  const [{ data: parentRows }, { data: siblingRows }, { data: packRows }] = await Promise.all([
    parentIds.length ? admin.from("parent_skus_v2").select("id, code, name_th, sku_name, cover_image_r2_key, parcel_size_id, pack_note, pack_flags, category_id, pack_set_id, pack_extra").in("id", parentIds) : Promise.resolve({ data: [] }),
    // สินค้าระดับรุ่น (ไม่รู้สี) — ยิงสีไหนของรุ่นนั้นก็นับ
    parentOnly.length ? admin.from("skus_v2").select("code, barcode, parent_sku_id").in("parent_sku_id", parentOnly).limit(500) : Promise.resolve({ data: [] }),
    // บรรจุภัณฑ์ที่ต้องใส่ (รอบ 6) — เฉพาะรายการที่ไม่อยู่ในถัง · เรียงตามลำดับกลาง
    parentIds.length ? admin.from("packaging_sets").select("id, name, items, category_ids, sort, is_active").order("sort") : Promise.resolve({ data: [] }),
  ]);
  // Set บรรจุภัณฑ์ (รอบ 7): Set ที่รุ่นตั้งเอง หรือ Set ของหมวด + SKU เสริม → ข้อมูล SKU (รหัส/ชื่อ/รูป)
  const packSets = ((packRows ?? []) as PackagingSet[]).map((p) => ({ ...p, items: cleanSetItems(p.items), category_ids: p.category_ids ?? [] }));
  const setsById = new Map(packSets.map((p) => [p.id, p]));
  const setsByCat = categorySetMap(packSets);
  const packOf = new Map(((parentRows ?? []) as Row[]).map((p) => [String(p.id), resolveParentPackaging({ pack_set_id: str(p.pack_set_id), pack_extra: p.pack_extra, category_id: str(p.category_id) }, setsById, setsByCat)]));
  const packSkuIds = [...new Set([...packOf.values()].flatMap((r) => r.items.map((i) => i.sku_id)))];
  const { data: packSkuRows } = packSkuIds.length ? await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", packSkuIds) : { data: [] };
  const packSku = new Map(((packSkuRows ?? []) as Row[]).map((r) => [String(r.id), r]));
  const parents = new Map(((parentRows ?? []) as Row[]).map((p) => [String(p.id), p]));
  const sizeIds = [...new Set([...parents.values()].map((p) => str(p.parcel_size_id)).filter((x): x is string => !!x))];
  const { data: sizeRows } = sizeIds.length ? await admin.from("parcel_sizes").select("id, name, width_cm, length_cm, height_cm").in("id", sizeIds) : { data: [] };
  const sizes = new Map(((sizeRows ?? []) as Row[]).map((s) => [String(s.id), s as unknown as BoxSize & { id: string }]));

  const notes: { text: string; flags: string[]; parent: string }[] = [];
  const seenNote = new Set<string>();
  const outItems = items.map((i) => {
    const sku = i.matched_sku_id ? skus.get(String(i.matched_sku_id)) : undefined;
    const parentId = str(sku?.parent_sku_id) ?? str(i.matched_parent_sku_id);
    const parent = parentId ? parents.get(parentId) : undefined;
    const box = parent?.parcel_size_id ? sizes.get(String(parent.parcel_size_id)) ?? null : null;
    const codes = new Set<string>();
    for (const c of [sku?.barcode, sku?.code, i.sku_code]) if (c) codes.add(String(c));
    if (!sku && parentId) for (const s of (siblingRows ?? []) as Row[]) if (String(s.parent_sku_id) === parentId) { if (s.barcode) codes.add(String(s.barcode)); if (s.code) codes.add(String(s.code)); }
    if (parent && (parent.pack_note || (parent.pack_flags as string[] | null)?.length) && !seenNote.has(String(parent.id))) {
      seenNote.add(String(parent.id));
      notes.push({ text: String(parent.pack_note ?? ""), flags: (parent.pack_flags as string[] | null) ?? [], parent: String(parent.code ?? "") });
    }
    return {
      id: String(i.id),
      name: str(i.name) ?? str(parent?.sku_name) ?? str(parent?.name_th) ?? "",
      shop_code: str(i.sku_code),
      sku_code: str(sku?.code),
      color: str(sku?.color_th) ?? str(sku?.color),
      qty: Math.max(1, Math.round(Number(i.qty) || 1)),
      image_key: str(sku?.cover_image_r2_key) ?? str(parent?.cover_image_r2_key),
      matched: !!sku,
      level: sku ? "sku" : parentId ? "parent" : "none",
      guessed: guess.get(String(i.id))?.by ?? null,
      from_set: str(i.from_set), from_set_name: str(i.from_set_name),
      swap_from: str(i.swap_from), swap_shop_code: str(i.swap_shop_code),
      swap_from_codes: i.swap_from ? [...new Set([str(i.swap_from), str(i.swap_shop_code), ...(oldCodes.get(String(i.swap_from_id)) ?? [])].filter((x): x is string => !!x))] : undefined,
      guess_code: guess.has(String(i.id)) ? (str(sku?.code) ?? str(parent?.code)) : null,
      box: box ? box.name : null,
      codes: [...codes],
      pack_set: parentId && packOf.get(parentId)?.set ? { id: packOf.get(parentId)!.set!.id, name: packOf.get(parentId)!.set!.name } : null,
      packaging: (parentId ? packOf.get(parentId)?.items ?? [] : []).filter((i) => packSku.has(i.sku_id)).map((i) => {
        const k = packSku.get(i.sku_id)!;
        return { id: i.sku_id, code: str(k.code) ?? "", name: str(k.name_th) ?? str(k.code) ?? "", image_key: str(k.cover_image_r2_key), qty: i.qty };
      }),
    };
  });
  const box = suggestBox(outItems.map((it) => {
    const s = [...sizes.values()].find((z) => z.name === it.box);
    return s ?? null;
  }));
  const missingBox = outItems.some((it) => !it.box);
  const packedByName = (packer as { display_name?: string; username?: string } | null)?.display_name ?? (packer as { username?: string } | null)?.username ?? null;
  const buyerNote = orderBuyerNote(order);
  const gifts = await giftsP;

  return NextResponse.json({
    order: {
      id: orderId,
      order_no: str(order.order_no) ?? str(order.external_order_id),
      platform: str((platform as Row | null)?.name_th) ?? str((platform as Row | null)?.code),
      platform_code: str((platform as Row | null)?.code),
      customer_name: str(order.customer_name),
      status: String(order.status ?? "new"),
      platform_status: str(order.platform_status),
      source: str(order.source),   // แพ็คเสร็จ → พร้อมส่ง (2026-11-30) ใช้เช็กว่าร้านนี้นัดส่งจากระบบได้ไหม
      ship_by_at: str(order.ship_by_at),
      ordered_at: str(order.ordered_at) ?? str(order.created_at),
      tracking_no: str(order.tracking_no) ?? str((order.shipping as Row | null)?.trackingCode),
      package_no: str(order.package_no),
      carrier: str(order.carrier),
      cod_amount: Number(order.cod_amount) || 0,
      packed_at: str(order.packed_at),
      packed_by_name: packedByName,
      buyer_note: buyerNote,
    },
    items: outItems,
    swap_problems: swapProblems,
    box: box ? { name: box.name, width_cm: box.width_cm, length_cm: box.length_cm, height_cm: box.height_cm } : null,
    missing_box: missingBox,
    notes,
    ...specialPayload(special),
    special_lock: specialLock,
    gifts,
    gate: packGate({ status: String(order.status ?? ""), platform_status: str(order.platform_status), packed_at: str(order.packed_at), packed_by_name: packedByName, wh_label: platformWhShipLabel(str(order.wh_flag)) }, lang),
    sessions: sessRows ?? [],
    scanned_code: code,
    error: null,
  });
}

/** งานพิเศษที่ส่งให้หน้าแพ็ค (เปิดออเดอร์ / หลังติ๊ก / เช็กอีกครั้ง ใช้รูปเดียวกัน) */
const specialPayload = (s: OrderSpecial) => ({ instructions: s.instructions, gift_cards: s.gift_cards, card_wanted: s.card_wanted, wrap_only: s.wrap_only, special_state: s.state });

/** 🔒 ด่านจบออเดอร์: งานพิเศษยังไม่ติ๊กครบ → คำตอบ 409 · ผ่าน = null (ปิดสวิตช์/งานส่งตาม = ไม่ตรวจ) */
async function specialGate(admin: Admin, orderId: string, lang: Lang, hint?: string): Promise<NextResponse | null> {
  if (!(await loadSpecialLock(admin))) return null;
  try {
    const sp = await loadOrderSpecialById(admin, orderId);
    const left = specialLeft(orderSpecialItems(sp, lang), sp.state);
    if (!left.length) return null;
    return NextResponse.json({ error: `${specialBlockText(left, lang)}${hint ? ` — ${hint}` : ""}`, special_locked: true, ...specialPayload(sp) }, { status: 409 });
  } catch (e) {
    console.error("[packing] special gate", e);
    return NextResponse.json({ error: langT(lang)("เช็กงานพิเศษของออเดอร์ไม่สำเร็จ — ยังไม่บันทึกว่าแพ็คเสร็จ ลองอีกครั้ง", "Couldn't check this order's special work — not saved as packed, try again"), special_locked: true }, { status: 409 });
  }
}

/** 🎁 ของแถมของออเดอร์ → รายการให้หน้าแพ็คยิงนับ (รหัส/บาร์โค้ด/รูป · เลือกได้ 1 อย่าง = รวมรหัสทุกตัวเลือก) */
async function packGifts(admin: Admin, ev: GiftEval | undefined) {
  if (!ev?.applied.length) return [];
  const ids = ev.applied.flatMap((a) => a.picks.flatMap((p) => (p.options ? p.options.map((o) => o.sku_id) : p.sku_id ? [p.sku_id] : [])));
  const info = await giftSkuInfo(admin, ids);
  const codesOf = (skuId: string, code: string) => { const i = info.get(skuId); return [...new Set([i?.barcode, i?.code || code].filter((x): x is string => !!x))]; };
  return ev.applied.flatMap((a) => a.picks.map((p, k) => ({
    key: `gift:${a.rule_id}:${p.tier_min}:${k}`,
    rule_id: a.rule_id, rule_name: a.rule_name, rule_name_en: a.rule_name_en, tier_min: p.tier_min, basis: a.basis, amount: a.amount, estimated: a.estimated,
    sku_id: p.sku_id, code: p.code, name: p.sku_id ? info.get(p.sku_id)?.name ?? p.name : p.name, qty: p.qty,
    image_key: p.sku_id ? info.get(p.sku_id)?.image_key ?? null : p.options?.[0] ? info.get(p.options[0].sku_id)?.image_key ?? null : null,
    codes: p.options ? p.options.flatMap((o) => codesOf(o.sku_id, o.code)) : p.sku_id ? codesOf(p.sku_id, p.code) : [],
    options: p.options ? p.options.map((o) => ({ sku_id: o.sku_id, code: o.code, name: info.get(o.sku_id)?.name ?? o.name, qty: o.qty, image_key: info.get(o.sku_id)?.image_key ?? null, codes: codesOf(o.sku_id, o.code) })) : null,
    substitute: p.substitute, out_of_stock: p.out_of_stock, notes: a.notes,
  })));
}

/** 🔁 แถวรายการ → ของที่ส่งจริง (บรรทัดใหม่ไม่มีรหัสร้าน/ชื่อเดิม กันยิงตัวเดิมแล้วผ่าน) */
const swapPackRows = (rows: Row[], swaps: Map<string, OrderSwaps>): Row[] =>
  swapItemRows(rows as (Row & { order_id: string; matched_sku_id: string | null; qty: number | string | null })[], swaps, (r, s) => ({
    id: `${r.id}:swap:${s.to_code}`, matched_parent_sku_id: null, sku_code: null, name: null, swap_from: s.from_code ?? r.sku_code ?? "?", swap_from_id: r.matched_sku_id, swap_shop_code: r.sku_code ?? null,
  }));

/** รูปต่อชิ้นของออเดอร์ในคิว (SKU → รูปรุ่น) · ชุดสินค้าแตกเป็นชิ้น · สูงสุด 8 รูป — ใช้ร่วม คิวรอแพ็ค + แพ็คแล้ววันนี้ */
function queuePics(its: Row[], setRecipes: Map<string, SetRecipe>, skuInfo: Map<string, Row>, skuParent: Map<string, string>, parentInfo: Map<string, Row>) {
  return its.flatMap((i) => {
    const n = Math.max(1, Math.round(Number(i.qty) || 1));
    const r = i.matched_sku_id ? setRecipes.get(String(i.matched_sku_id)) : undefined;
    const parts = r?.items.length
      ? r.items.map((p) => ({ sku: p.sku_id as string | null, parent: null as string | null, qty: n * p.qty, set: r.set_code as string | null }))
      : [{ sku: str(i.matched_sku_id), parent: str(i.matched_parent_sku_id), qty: n, set: null as string | null }];
    return parts.map((p) => {
      const sk = p.sku ? skuInfo.get(p.sku) : undefined;
      const pa = (p.sku ? skuParent.get(p.sku) : undefined) ?? p.parent;
      const pr = pa ? parentInfo.get(pa) : undefined;
      return {
        image_key: str(sk?.cover_image_r2_key) ?? str(pr?.cover_image_r2_key),
        code: str(sk?.code) ?? (p.set ? null : str(i.sku_code)),
        name: p.set ? null : (str(i.name) ?? str(pr?.sku_name) ?? str(pr?.name_th)),
        color: str(sk?.color_th) ?? str(sk?.color),
        qty: p.qty, from_set: p.set,
      };
    });
  }).slice(0, 8);
}

/** รูปสินค้าต่อออเดอร์ (สำหรับ "แพ็คแล้ววันนี้") — โหลดรายการ + ชุด + SKU + รุ่น แล้วใช้ queuePics */
async function loadOrderPics(admin: Admin, orderIds: string[]): Promise<Map<string, ReturnType<typeof queuePics>>> {
  const out = new Map<string, ReturnType<typeof queuePics>>();
  if (!orderIds.length) return out;
  const shopRows: Row[] = [];
  const swapsP = loadOrderSwaps(admin, orderIds).catch((e) => { console.error("[packing] today swaps", e); return new Map<string, OrderSwaps>(); });
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data } = await admin.from("platform_order_items").select("id, order_id, sku_code, name, qty, matched_sku_id, matched_parent_sku_id").in("order_id", orderIds.slice(i, i + 200));
    shopRows.push(...((data ?? []) as Row[]));
  }
  const items = swapPackRows(shopRows, await swapsP);
  const skuIds0 = [...new Set(items.map((i) => str(i.matched_sku_id)).filter((x): x is string => !!x))];
  const setRecipes = await loadSetRecipes(admin, skuIds0).catch(() => new Map<string, SetRecipe>());
  const skuIds = [...new Set([...skuIds0, ...[...setRecipes.values()].flatMap((r) => r.items.map((p) => p.sku_id))])];
  const skuInfo = new Map<string, Row>(), skuParent = new Map<string, string>(), parentInfo = new Map<string, Row>();
  for (let i = 0; i < skuIds.length; i += 200) {
    const { data } = await admin.from("skus_v2").select("id, code, color_th, color, cover_image_r2_key, parent_sku_id").in("id", skuIds.slice(i, i + 200));
    for (const s of (data ?? []) as Row[]) { skuInfo.set(String(s.id), s); if (s.parent_sku_id) skuParent.set(String(s.id), String(s.parent_sku_id)); }
  }
  const parentIds = [...new Set([...items.map((i) => str(i.matched_parent_sku_id)), ...skuParent.values()].filter((x): x is string => !!x))];
  for (let i = 0; i < parentIds.length; i += 200) {
    const { data } = await admin.from("parent_skus_v2").select("id, cover_image_r2_key, name_th, sku_name").in("id", parentIds.slice(i, i + 200));
    for (const p of (data ?? []) as Row[]) parentInfo.set(String(p.id), p);
  }
  const byOrder = new Map<string, Row[]>();
  for (const it of items) { const k = String(it.order_id); (byOrder.get(k) ?? byOrder.set(k, []).get(k)!).push(it); }
  for (const [k, its] of byOrder) out.set(k, queuePics(its, setRecipes, skuInfo, skuParent, parentInfo));
  return out;
}

// ── คิวรอแพ็ค (เลือกแทนการยิง · รอบ 3) ──
// ต้องแพ็ค = ยังไม่ส่ง/ไม่ยกเลิก · ลูกค้าจ่ายแล้ว (ไม่นับ UNPAID/ON_HOLD) · ไม่ใช่ออเดอร์จากเมล · ยังไม่มีบันทึกแพ็คเสร็จ
async function queue(admin: Admin, lang: Lang = "th") {
  const { data, error } = await admin.from("platform_orders")
    .select("id, platform_id, order_no, external_order_id, tracking_no, package_no, ship_by_at, ordered_at, created_at, carrier, status, platform_status, cod_amount, shipping, wh_flag:raw->shopee->>fulfillment_flag, raw->>buyer_message, shopee_note:raw->shopee->>message_to_seller, ls_note:raw->line_shopping->>remarkBuyer, raw->>note")
    .in("status", ["new", "confirmed", "packed"]).is("packed_at", null)
    .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())   // ใบเก่ากว่า 30 วันที่ค้าง "ใหม่" (เช่น Lazada ทดสอบเดือน 7) ไม่ใช่งานแพ็ค
    .or("source.is.null,source.neq.email")
    .or(`platform_status.is.null,platform_status.not.in.(${[...UNPAID_STATUSES, "unpaid"].join(",")})`)   // + Lazada/LINE/เว็บ (2026-11-20)
    .order("ship_by_at", { ascending: true, nullsFirst: false }).limit(300);
  if (error) return NextResponse.json({ queue: [], error: langT(lang)("โหลดคิวรอแพ็คไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the packing queue — try again") }, { status: 500 });
  const orders = (data ?? []) as Row[];
  const ids = orders.map((o) => String(o.id));
  // 🎁 ป้าย "มีของแถม" + ของแถมที่ต้องเตรียม (ข้อเสนอ 3) — คิดพร้อมกับโหลดอย่างอื่น · พัง = ไม่มีป้าย
  const giftP = evaluateOrdersGifts(admin, ids).catch((e) => { console.error("[packing] queue gifts", e); return null; });
  const shopRows: Row[] = [];
  const locks: Row[] = [];
  const swapsP = loadOrderSwaps(admin, ids).catch((e) => { console.error("[packing] queue swaps", e); return new Map<string, OrderSwaps>(); });   // พัง = รูปตัวเดิมในคิว (ตอนเปิดออเดอร์ตรวจซ้ำ)
  // 🎁 ป้าย "งานพิเศษ" ในคิว — ชุดเดียวกับตอนเปิดออเดอร์ (lib/packing-special-server) · พัง = ไม่มีป้าย (ตอนเปิดออเดอร์ตรวจซ้ำ)
  const specialP = loadOrdersSpecial(admin, orders).catch((e) => { console.error("[packing] queue special", e); return new Map<string, OrderSpecial>(); });
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const [{ data: it }, { data: lk }] = await Promise.all([
      admin.from("platform_order_items").select("id, order_id, sku_code, name, qty, matched_sku_id, matched_parent_sku_id").in("order_id", part),
      admin.from("packing_sessions").select("order_id, packer_id, packer_name, station, started_at").eq("status", "packing").in("order_id", part)
        .gte("started_at", new Date(Date.now() - PACK_LOCK_MINUTES * 60_000).toISOString()),
    ]);
    shopRows.push(...((it ?? []) as Row[]));
    locks.push(...((lk ?? []) as Row[]));
  }
  const items = swapPackRows(shopRows, await swapsP);
  const special = new Map<string, { engrave: boolean; todo: boolean; left: number }>();
  for (const [oid, sp] of await specialP) {
    const its = orderSpecialItems(sp);
    const left = specialTodo(its, sp.state).length;
    if (its.length) special.set(oid, { engrave: its.some((i) => i.kind === "engrave"), todo: left > 0, left });
  }
  // กล่องแนะนำ = กล่องใหญ่สุดของสินค้าในออเดอร์ (สินค้าแม่ → parcel_sizes)
  const skuIds0 = [...new Set(items.map((i) => str(i.matched_sku_id)).filter((x): x is string => !!x))];
  // 🖼 รูปในคิว (สเปก 6 ธ.ค. ข้อ 6.1): ชุดสินค้า → รูปของแต่ละชิ้นในชุด (lib/sku-set)
  const setRecipes = await loadSetRecipes(admin, skuIds0).catch(() => new Map<string, SetRecipe>());
  const skuIds = [...new Set([...skuIds0, ...[...setRecipes.values()].flatMap((r) => r.items.map((p) => p.sku_id))])];
  const skuParent = new Map<string, string>();
  const skuInfo = new Map<string, Row>();
  for (let i = 0; i < skuIds.length; i += 200) {
    const { data: sk } = await admin.from("skus_v2").select("id, code, color_th, color, cover_image_r2_key, parent_sku_id").in("id", skuIds.slice(i, i + 200));
    for (const s of (sk ?? []) as Row[]) { skuInfo.set(String(s.id), s); if (s.parent_sku_id) skuParent.set(String(s.id), String(s.parent_sku_id)); }
  }
  const parentIds = [...new Set([...items.map((i) => str(i.matched_parent_sku_id)), ...skuParent.values()].filter((x): x is string => !!x))];
  const parentBox = new Map<string, string>();
  const parentInfo = new Map<string, Row>();
  for (let i = 0; i < parentIds.length; i += 200) {
    const { data: ps } = await admin.from("parent_skus_v2").select("id, parcel_size_id, cover_image_r2_key, name_th, sku_name").in("id", parentIds.slice(i, i + 200));
    for (const p of (ps ?? []) as Row[]) { parentInfo.set(String(p.id), p); if (p.parcel_size_id) parentBox.set(String(p.id), String(p.parcel_size_id)); }
  }
  const sizeIds = [...new Set(parentBox.values())];
  const { data: sizeRows } = sizeIds.length ? await admin.from("parcel_sizes").select("id, name, width_cm, length_cm, height_cm").in("id", sizeIds) : { data: [] };
  const sizes = new Map(((sizeRows ?? []) as Row[]).map((s) => [String(s.id), s as unknown as BoxSize]));
  const { data: plats } = await admin.from("erp_platforms").select("id, code, name_th");
  const plat = new Map(((plats ?? []) as Row[]).map((p) => [String(p.id), { code: str(p.code), name: str(p.name_th) ?? str(p.code) }]));

  const byOrder = new Map<string, Row[]>();
  for (const it of items) { const k = String(it.order_id); (byOrder.get(k) ?? byOrder.set(k, []).get(k)!).push(it); }
  const lockBy = new Map<string, Row>();
  for (const l of locks) { const k = String(l.order_id); const prev = lockBy.get(k); if (!prev || String(l.started_at) > String(prev.started_at)) lockBy.set(k, l); }

  const giftRes = await giftP;
  const out = orders.map((o) => {
    const its = byOrder.get(String(o.id)) ?? [];
    const gEv = giftRes?.byOrder.get(String(o.id));
    const boxes = its.map((i) => {
      const pid: string | null = (i.matched_sku_id ? skuParent.get(String(i.matched_sku_id)) : undefined) ?? str(i.matched_parent_sku_id);
      const sid = pid ? parentBox.get(pid) : undefined;
      return sid ? sizes.get(sid) ?? null : null;
    });
    const lk = lockBy.get(String(o.id));
    const p = o.platform_id ? plat.get(String(o.platform_id)) : undefined;
    return {
      id: String(o.id),
      order_no: str(o.order_no) ?? str(o.external_order_id),
      platform: p?.name ?? null, platform_code: p?.code ?? null,
      tracking_no: str(o.tracking_no) ?? str((o.shipping as Row | null)?.trackingCode),
      package_no: str(o.package_no),
      ship_by_at: str(o.ship_by_at),
      platform_status: str(o.platform_status),
      cod: (Number(o.cod_amount) || 0) > 0,
      qty: its.reduce((a, i) => a + Math.max(1, Math.round(Number(i.qty) || 1)), 0),
      items: its.slice(0, 4).map((i) => ({ code: str(i.sku_code), name: str(i.name), qty: Math.max(1, Math.round(Number(i.qty) || 1)) })),
      ordered_at: str(o.ordered_at) ?? str(o.created_at),   // เวลาลูกค้าสั่งจากร้าน (ไม่มี = เวลาที่ระบบดึงเข้า)
      carrier: str(o.carrier),
      pics: queuePics(its, setRecipes, skuInfo, skuParent, parentInfo),
      box: suggestBox(boxes)?.name ?? null,
      special: special.get(String(o.id)) ?? null,
      gift: gEv?.applied.length ? { pieces: gEv.applied.reduce((n, a) => n + a.picks.reduce((m, p) => m + p.qty, 0), 0), rules: gEv.applied.map((a) => a.rule_name) } : null,
      wh_flag: str(o.wh_flag),
      lock: lk ? { packer_id: str(lk.packer_id), packer_name: str(lk.packer_name), station: str(lk.station), started_at: String(lk.started_at) } : null,
    };
  });
  const prep = giftRes ? giftPrepList([...giftRes.byOrder.values()].map((e) => e.applied)) : { orders: 0, items: [] };
  // 📦 งานส่งของเพิ่มที่ "รอแพ็ค" ต่อท้ายคิว (ป้าย "ส่งของเพิ่ม") — พัง = คิวปกติยังมา
  const fu = await followupQueueRows(admin).catch((e) => { console.error("[packing] followup queue", e); return []; });
  // ส่งจากคลังแพลตฟอร์ม (คลัง Shopee) = ไม่ต้องแพ็ค → แยกออกจากคิว ไปไว้ใต้ปุ่ม "ส่งจากคลัง" (เจ้าของเลือก 2026-12-17 แบบ A)
  const mine = out.filter((o) => !shipsFromPlatformWh(o.wh_flag));
  const warehouse = out.filter((o) => shipsFromPlatformWh(o.wh_flag));
  return NextResponse.json({ queue: [...mine, ...fu], warehouse, gift_prep: prep, error: null });
}

// ── บันทึกการแพ็ควันนี้ (เวลาไทย) — แก้ / ยกเลิก / แพ็คใหม่ ได้ตามสิทธิ์ ──
async function today(request: Request, admin: Admin) {
  const me = await whoAmI(request, admin);
  const manager = await apiCan(request, "packing.manage");
  const now = Date.now();
  const sp = new URL(request.url).searchParams;
  const full = sp.get("full") === "1";
  // วันที่ (เวลาไทย): ไม่ส่ง/ผิดรูปแบบ = วันนี้ · ช่วง = เที่ยงคืนไทยของวันนั้น ถึง +24 ชม. (ใช้ Date.UTC กันวันเพี้ยน)
  const todayKey = new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
  const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("date") ?? "") && sp.get("date")! <= todayKey ? sp.get("date")! : todayKey;
  const [y, m, d] = dayKey.split("-").map(Number);
  const startMs = Date.UTC(y, m - 1, d) - 7 * 3600_000;
  const start = new Date(startMs).toISOString(), end = new Date(startMs + 86_400_000).toISOString();
  const { data, error } = await admin.from("packing_sessions")
    .select(`id, order_id, status, packer_id, packer_name, station, started_at, finished_at, duration_sec, box_used, box_suggested, problem, problem_note, clip, edited_at, followup_case_id, platform_orders(order_no, external_order_id, ordered_at, created_at${full ? ", platform_id, tracking_no" : ""})`)
    .gte("started_at", start).lt("started_at", end).in("status", ["done", "problem", "voided"]).order("started_at", { ascending: false }).limit(full ? 2000 : 300);
  if (error) return NextResponse.json({ sessions: [], error: reqT(request)("โหลดบันทึกวันนี้ไม่สำเร็จ", "Couldn't load today's records") }, { status: 500 });
  const pics = full ? new Map<string, ReturnType<typeof queuePics>>() : await loadOrderPics(admin, [...new Set(((data ?? []) as Row[]).map((r) => String(r.order_id)))]).catch(() => new Map<string, ReturnType<typeof queuePics>>());   // ไฟล์ Excel ไม่ใช้รูป
  // 📊 full=1 (ไฟล์ Excel): ชื่อร้าน + รายการสินค้าทุกบรรทัดของออเดอร์
  const plat = new Map<string, string>();
  const itemsBy = new Map<string, { code: string | null; name: string | null; qty: number }[]>();
  if (full && (data ?? []).length) {
    const { data: plats } = await admin.from("erp_platforms").select("id, code, name_th");
    for (const p of (plats ?? []) as Row[]) plat.set(String(p.id), str(p.name_th) ?? str(p.code) ?? "");
    const ids = [...new Set(((data ?? []) as Row[]).map((r) => String(r.order_id)))];
    for (let i = 0; i < ids.length; i += 200) {
      const { data: it } = await admin.from("platform_order_items").select("order_id, sku_code, name, qty").in("order_id", ids.slice(i, i + 200));
      for (const x of (it ?? []) as Row[]) { const k = String(x.order_id); (itemsBy.get(k) ?? itemsBy.set(k, []).get(k)!).push({ code: str(x.sku_code), name: str(x.name), qty: Math.max(1, Math.round(Number(x.qty) || 1)) }); }
    }
  }
  const sessions = ((data ?? []) as Row[]).map((r) => {
    const po = (Array.isArray(r.platform_orders) ? r.platform_orders[0] : r.platform_orders) as Row | null;
    return {
      ...(full ? { platform: po?.platform_id ? plat.get(String(po.platform_id)) ?? null : null, tracking_no: str(po?.tracking_no), items: itemsBy.get(String(r.order_id)) ?? [] } : {}),
      id: String(r.id), order_id: String(r.order_id), order_no: str(po?.order_no) ?? str(po?.external_order_id),
      ordered_at: str(po?.ordered_at) ?? str(po?.created_at), pics: pics.get(String(r.order_id)) ?? [],
      status: String(r.status), packer_id: str(r.packer_id), packer_name: str(r.packer_name), station: str(r.station),
      started_at: String(r.started_at), finished_at: str(r.finished_at), duration_sec: Number(r.duration_sec) || 0,
      box_used: str(r.box_used), box_suggested: str(r.box_suggested), problem: str(r.problem), problem_note: str(r.problem_note),
      has_clip: !!r.clip, edited_at: str(r.edited_at), followup_id: str(r.followup_case_id),
      can_edit: canEditPackSession({ packer_id: str(r.packer_id), started_at: String(r.started_at), status: String(r.status) }, { id: me.id, manager }, now),
    };
  });
  return NextResponse.json({ sessions, date: dayKey, me: { id: me.id, manager }, error: null });
}

/** หลังแก้/ยกเลิกบันทึก → คำนวณ "แพ็คแล้วเมื่อไหร่" ของออเดอร์ใหม่จากบันทึกทั้งหมด (ไม่มีเสร็จ = กลับเข้าคิว) */
async function syncPackedAt(admin: Admin, orderId: string) {
  // งานส่งของเพิ่ม (followup_case_id) ไม่นับ — ไม่ให้สถานะ "แพ็คแล้ว" ของออเดอร์เดิมเพี้ยน
  const { data } = await admin.from("packing_sessions").select("status, finished_at, packer_id").eq("order_id", orderId).is("followup_case_id", null);
  const p = packedFromSessions(((data ?? []) as Row[]).map((r) => ({ status: String(r.status), finished_at: str(r.finished_at), packer_id: str(r.packer_id) })));
  await admin.from("platform_orders").update(p).eq("id", orderId);
}

async function loadEditable(request: Request, admin: Admin, sessionId: string | null, me: { id: string | null }) {
  const t = reqT(request);
  if (!sessionId) return { error: NextResponse.json({ error: t("ไม่ได้ระบุบันทึกที่จะแก้", "No record chosen to edit") }, { status: 400 }) };
  const { data } = await admin.from("packing_sessions").select("id, order_id, status, packer_id, started_at, box_used, problem, problem_note, gifts, followup_case_id").eq("id", sessionId).maybeSingle();
  const s = data as Row | null;
  if (!s) return { error: NextResponse.json({ error: t("ไม่พบบันทึกการแพ็คนี้", "Packing record not found") }, { status: 404 }) };
  const manager = await apiCan(request, "packing.manage");
  if (!canEditPackSession({ packer_id: str(s.packer_id), started_at: String(s.started_at), status: String(s.status) }, { id: me.id, manager })) {
    return { error: NextResponse.json({ error: s.status === "packing" ? t("บันทึกนี้ยังแพ็คอยู่ — จบก่อนค่อยแก้", "This record is still being packed — finish it first") : t("แก้ได้เฉพาะบันทึกของตัวเองภายในวันนี้ (หัวหน้าแก้ได้ทุกใบ)", "You can only edit your own records from today (leads can edit all)") }, { status: 403 }) };
  }
  return { s };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const lang = reqLang(request);
  if (sp.get("boxes") === "1") {
    const { data, error } = await admin.from("parcel_sizes").select("id, name, width_cm, length_cm, height_cm").not("is_active", "is", false).order("name");
    if (error) return NextResponse.json({ boxes: [], error: langT(lang)("โหลดรายการกล่องไม่สำเร็จ", "Couldn't load the box list") }, { status: 500 });
    return NextResponse.json({ boxes: data ?? [], error: null });
  }
  if (sp.get("queue") === "1") return queue(admin, lang);
  if (sp.get("today") === "1") return today(request, admin);
  // 📦 งานส่งของเพิ่ม (lib/order-followup): เลือกจากคิว (order_id = "fu:<id งาน>") หรือยิงเลขงาน FU-YYYYMM-0000
  const fuId = followupIdFromQueue(sp.get("order_id"));
  const code0 = (sp.get("code") ?? "").trim();
  if (fuId || (!sp.get("order_id") && isFollowupNo(code0))) {
    const r = await followupPackLookup(admin, fuId ? { id: fuId } : { caseNo: code0.toUpperCase() }, langT(lang));
    return NextResponse.json(r.body, { status: r.status });
  }
  return lookup(admin, sp.get("code") ?? "", sp.get("order_id"), lang);
}

const clipMeta = (v: unknown): Row | null => {
  if (!v || typeof v !== "object") return null;
  const c = v as Row;
  return {
    store: c.store === "local" ? "local" : "local",   // ช่วงทดลองมีแบบเดียว · NAS เพิ่มทีหลัง
    local_id: str(c.local_id)?.slice(0, 80) ?? null,
    size: Math.max(0, Math.round(Number(c.size) || 0)),
    duration_sec: Math.max(0, Math.round((Number(c.duration_sec) || 0) * 10) / 10),
    mime: str(c.mime)?.slice(0, 60) ?? null,
    sha256: typeof c.sha256 === "string" && /^[0-9a-f]{64}$/i.test(c.sha256) ? c.sha256.toLowerCase() : null,
    snapshot: c.snapshot === true,
  };
};

/** บรรจุภัณฑ์ที่ใช้ (รอบ 7 · รายงานการใช้ ไม่ตัดสต๊อก) — ตรวจรูปแบบ ≤50 รายการ */
const packagingMeta = (v: unknown): Row[] | null => {
  if (!Array.isArray(v)) return null;
  const out = v.slice(0, 50).map((x) => x as Row).filter((x) => typeof x?.sku_id === "string" && /^[0-9a-f-]{36}$/i.test(String(x.sku_id)))
    .map((x) => ({ sku_id: String(x.sku_id), code: String(x.code ?? "").slice(0, 60), name: String(x.name ?? "").slice(0, 120), qty: Math.min(999, Math.max(1, Math.round(Number(x.qty) || 1))) }));
  return out.length ? out : null;
};
const checksMeta = (v: unknown): Row => {
  if (!v || typeof v !== "object") return {};
  const c = v as Row;
  const lines = Array.isArray(c.lines) ? (c.lines as Row[]).slice(0, 100).map((l) => ({
    id: str(l.id), qty: Number(l.qty) || 0, scanned: Number(l.scanned) || 0, manual: Number(l.manual) || 0, reason: str(l.reason)?.slice(0, 120) ?? null,
  })) : [];
  return { lines, wrong_scans: Array.isArray(c.wrong_scans) ? (c.wrong_scans as unknown[]).slice(0, 50).map((x) => String(x).slice(0, 64)) : [], over_scans: Number(c.over_scans) || 0 };
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const lang = reqLang(request), t = langT(lang);

  if (body.action === "start") {
    const orderId = str(body.order_id);
    if (!orderId) return NextResponse.json({ error: t("ไม่ได้ระบุออเดอร์", "No order given") }, { status: 400 });
    const { data: o } = await admin.from("platform_orders").select("id, status, platform_status").eq("id", orderId).maybeSingle();
    if (!o) return NextResponse.json({ error: t("ไม่พบออเดอร์", "Order not found") }, { status: 404 });
    // 📦 งานส่งของเพิ่ม: ออเดอร์เดิมส่งไปแล้ว = ไม่ใช้ด่านห้ามแพ็คของออเดอร์ (ด่านของงานอยู่ใน followupPackLookup)
    const followupId = str(body.followup_id);
    if (followupId) {
      const fc = await followupById(admin, followupId);
      if (!fc || fc.deleted_at || fc.platform_order_id !== orderId) return NextResponse.json({ error: t("ไม่พบงานส่งของเพิ่มนี้", "Follow-up shipment not found") }, { status: 404 });
      if (fc.status === "shipped" || fc.status === "closed" || fc.status === "cancelled") return NextResponse.json({ error: t("งานส่งตามนี้ส่ง/ปิดไปแล้ว — ไม่ต้องแพ็ค", "This follow-up is already shipped/closed — no packing needed") }, { status: 409 });
      if (me.id) await admin.from("packing_sessions").update({ status: "abandoned", updated_at: new Date().toISOString() }).eq("followup_case_id", followupId).eq("packer_id", me.id).eq("status", "packing");
      const { data, error } = await admin.from("packing_sessions").insert({
        order_id: orderId, followup_case_id: followupId, scanned_code: cleanScanCode(String(body.scanned_code ?? "")) || null,
        packer_id: me.id, packer_name: me.name, station: str(body.station)?.slice(0, 60) ?? null,
      }).select("id, started_at").single();
      if (error) return NextResponse.json({ error: t("เริ่มบันทึกการแพ็คไม่สำเร็จ ลองใหม่", "Couldn't start the packing record — try again") }, { status: 500 });
      return NextResponse.json({ session: data, error: null });
    }
    const gate = packGate({ status: String((o as Row).status ?? ""), platform_status: str((o as Row).platform_status) }, lang);
    if (gate.level === "block") return NextResponse.json({ error: gate.reasons[0] }, { status: 409 });
    // บันทึก "กำลังแพ็ค" ค้างของคนเดิมในออเดอร์นี้ (รีเฟรช/เน็ตหลุด) = ปิดเป็นข้าม ไม่ให้คิวโชว์ว่ายังแพ็คอยู่
    if (me.id) await admin.from("packing_sessions").update({ status: "abandoned", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("packer_id", me.id).eq("status", "packing").is("followup_case_id", null);
    const { data, error } = await admin.from("packing_sessions").insert({
      order_id: orderId, scanned_code: cleanScanCode(String(body.scanned_code ?? "")) || null,
      packer_id: me.id, packer_name: me.name, station: str(body.station)?.slice(0, 60) ?? null,
    }).select("id, started_at").single();
    if (error) return NextResponse.json({ error: t("เริ่มบันทึกการแพ็คไม่สำเร็จ ลองยิงใหม่", "Couldn't start the packing record — scan again") }, { status: 500 });
    return NextResponse.json({ session: data, error: null });
  }

  // 🔒 ติ๊กงานพิเศษทีละงาน / หัวหน้าปลดล็อก (แบบ A + ข้อเสนอ 1, 4 · 2026-12-25)
  if (body.action === "special_tick" || body.action === "special_unlock") {
    const tick = body.action === "special_tick";
    if (!tick) { const no = await guardApi(request, "packing.manage"); if (no) return no; }
    const id = str(body.session_id);
    const on = body.on !== false;
    const keys = Array.isArray(body.keys) ? [...new Set((body.keys as unknown[]).map(String))].slice(0, 50) : [];
    const reason = str(body.reason)?.trim().slice(0, 300) || null;
    if (!id || (tick && !keys.length)) return NextResponse.json({ error: t("ข้อมูลไม่ครบ", "Missing information") }, { status: 400 });
    if (!tick && on && !reason) return NextResponse.json({ error: t("ต้องใส่เหตุผลที่ให้แพ็คก่อน", "A reason is required") }, { status: 400 });
    const { data: s } = await admin.from("packing_sessions").select("id, order_id, status, checks, followup_case_id").eq("id", id).maybeSingle();
    const sess = s as Row | null;
    if (!sess) return NextResponse.json({ error: t("ไม่พบบันทึกการแพ็คนี้", "Packing record not found") }, { status: 404 });
    if (sess.status !== "packing" || sess.followup_case_id) return NextResponse.json({ error: t("ออเดอร์นี้จบไปแล้ว — ติ๊กงานพิเศษไม่ได้", "This order is already finished — can't tick special work") }, { status: 409 });
    const orderId = String(sess.order_id);
    const fail = () => NextResponse.json({ error: t("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again") }, { status: 500 });
    const sp = await loadOrderSpecialById(admin, orderId).catch((e) => { console.error("[packing] special tick", e); return null; });
    if (!sp) return fail();
    const items = orderSpecialItems(sp);
    const now = new Date().toISOString();
    const add: SpecialState = { marks: {}, unlock: null };
    let moves: { close: string[]; reopen: string[] } = { close: [], reopen: [] };
    let labels: string[] = [];
    if (tick) {
      const known = new Set(items.flatMap((i) => i.keys));
      if (keys.some((k) => !known.has(k))) return NextResponse.json({ error: t("งานพิเศษของออเดอร์นี้เพิ่งถูกแก้ — อ่านรายการใหม่แล้วติ๊กอีกครั้ง", "This order's special work was just changed — read the new list and tick again"), ...specialPayload(sp) }, { status: 409 });
      add.marks = markKeys(keys, on, now, me.name);
      labels = items.filter((i) => i.keys.some((k) => keys.includes(k))).map((i) => (i.text ? `${i.label}: ${i.text}` : i.label));
      moves = instructionMoves(sp.instructions, items, mergeSpecialStates([sp.state, add]));
      Object.assign(add.marks, markKeys(moves.close.map(insMarkKey), true, now, me.name), markKeys(moves.reopen.map(insMarkKey), false, now, me.name));
    } else {
      const left = specialTodo(items, sp.state);
      labels = left.map((i) => i.label);
      add.unlock = { on, at: now, by: me.name, reason: on ? reason : null, keys: on ? left.flatMap((i) => i.keys) : [] };
    }
    // คำสั่งพิเศษ → เสร็จ / กลับยังไม่ทำ (เงื่อนไขสถานะเดิม = กันทับคนที่เพิ่งแก้จากหน้าคำสั่งพิเศษ)
    const setIns = (ids: string[], done: boolean) => (ids.length
      ? admin.from("order_instructions").update({ status: done ? "done" : "todo", done_at: done ? now : null, done_by_name: done ? me.name : null, updated_at: now }).in("id", ids).eq("status", done ? "todo" : "done")
      : Promise.resolve({ error: null }));
    const [e1, e2] = await Promise.all([setIns(moves.close, true), setIns(moves.reopen, false)]);
    const mine = mergeSpecialStates([cleanSpecialState((sess.checks as Row | null)?.special), add]);
    const { data: saved, error } = e1.error || e2.error ? { data: null, error: e1.error ?? e2.error }
      : await admin.from("packing_sessions").update({ checks: { ...((sess.checks as Row | null) ?? {}), special: mine }, updated_at: now }).eq("id", id).eq("status", "packing").select("id");
    if (error || !saved?.length) {
      console.error("[packing] special save", error);
      await Promise.all([setIns(moves.close, false), setIns(moves.reopen, true)]);   // บันทึกติ๊กไม่ลง = คืนสถานะคำสั่งเดิม
      return fail();
    }
    for (const [ids, done] of [[moves.close, true], [moves.reopen, false]] as const) for (const iid of ids) {
      await writeAudit(admin, { action: "update", entityType: "order_instructions", entityId: iid, actorId: me.id, actorName: me.name, metadata: { from: "packing", session_id: id, ...auditChangeMeta({ status: done ? "todo" : "done" }, { status: done ? "done" : "todo" }) } });
    }
    await writeAudit(admin, {
      action: tick ? "packing.special_tick" : on ? "packing.special_unlock" : "packing.special_relock", entityType: "platform_orders", entityId: orderId, actorId: me.id, actorName: me.name,
      metadata: { session_id: id, items: labels, reason: reason ?? undefined, changes: auditDiff(tick ? { special_done: !on } : { special_unlock: !on }, tick ? { special_done: on } : { special_unlock: on }) },
    });
    const moved = new Set([...moves.close, ...moves.reopen]);
    const next: OrderSpecial = { ...sp, state: mergeSpecialStates([sp.state, add]), instructions: sp.instructions.map((i) => (moved.has(i.id) ? { ...i, status: moves.close.includes(i.id) ? "done" : "todo" } : i)) };
    return NextResponse.json({ ok: true, ...specialPayload(next), error: null });
  }

  if (body.action === "finish") {
    const id = str(body.session_id);
    const status = String(body.status ?? "") as PackFinishStatus;
    if (!id || !PACK_FINISH_STATUSES.includes(status)) return NextResponse.json({ error: t("ข้อมูลไม่ครบ", "Missing information") }, { status: 400 });
    const { data: s } = await admin.from("packing_sessions").select("id, order_id, status, started_at, special_ack_at, special_ack_by_name, followup_case_id, checks").eq("id", id).maybeSingle();
    const sess = s as Row | null;
    if (!sess) return NextResponse.json({ error: t("ไม่พบบันทึกการแพ็คนี้", "Packing record not found") }, { status: 404 });
    if (sess.status !== "packing") return NextResponse.json({ ok: true, already: true, error: null });   // ส่งซ้ำ (เน็ตกระตุก) = ไม่บันทึกซ้ำ
    const fuCaseId = str(sess.followup_case_id);
    if (status === "done" && !fuCaseId) {
      const locked = await specialGate(admin, String(sess.order_id), lang);
      if (locked) return locked;
    }
    const now = new Date();
    const special = (sess.checks as Row | null)?.special;   // ติ๊กงานพิเศษที่เก็บไว้ระหว่างแพ็ค — ห้ามหายตอนจบ
    const fuCase = fuCaseId ? await followupById(admin, fuCaseId) : null;
    const problem = PACK_PROBLEMS.some((p) => p.key === body.problem) ? String(body.problem) : null;
    const method = (FINISH_METHODS as readonly string[]).includes(String(body.finish_method)) ? String(body.finish_method) : null;
    const patch: Row = {
      status, finished_at: now.toISOString(), updated_at: now.toISOString(),
      duration_sec: Math.max(0, Math.round((now.getTime() - new Date(String(sess.started_at)).getTime()) / 1000)),
      box_used: str(body.box_used)?.slice(0, 60) ?? null, box_suggested: str(body.box_suggested)?.slice(0, 60) ?? null,
      checks: { ...checksMeta(body.checks), ...(special ? { special } : {}) }, checked_at: str(body.checked_at),
      problem: status === "problem" ? (problem ?? "other") : null,
      problem_note: status === "problem" ? (str(body.problem_note)?.slice(0, 500) ?? null) : null,
      finish_method: method, clip: clipMeta(body.clip),
      packaging: status === "done" ? packagingMeta(body.packaging) : null,
      // งานส่งตาม: ของแถมในงาน = ใส่แล้ว (ให้ตัดสต๊อกของแถมตามสวิตช์เดิม) · ออเดอร์ปกติ = ตามที่หน้าแพ็คส่งมา
      gifts: status === "abandoned" ? null : fuCase ? (status === "done" ? followupGiftRows(fuCase.items) : null) : cleanPackGifts(body.gifts),
    };
    const { error } = await admin.from("packing_sessions").update(patch).eq("id", id).eq("status", "packing");
    if (error) return NextResponse.json({ error: t("บันทึกการแพ็คไม่สำเร็จ", "Couldn't save the packing record") }, { status: 500 });
    if (status === "done" && !fuCaseId) {
      await admin.from("platform_orders").update({ packed_at: now.toISOString(), packed_by: me.id }).eq("id", String(sess.order_id));
    }
    // 📦 งานส่งตาม: แพ็คเสร็จ = "แพ็คแล้ว รอเลขพัสดุ" (ไม่แตะ packed_at ของออเดอร์เดิม)
    if (fuCaseId && status === "done") await syncFollowupFromPack(admin, fuCaseId, true, me, id).catch((e) => console.error("[packing] followup sync", e));
    // 📦 ข้อเสนอ 5: แพ็คเสร็จแต่ข้ามของแถม → เปิดงานส่งตามรอไว้ให้เอง (โหมดทดลองไม่มาถึงตรงนี้ — packFetch ตอบในเครื่อง)
    let autoFollowupId: string | null = null;
    if (!fuCaseId && shouldAutoFollowup(status, patch.gifts as ReturnType<typeof cleanPackGifts>)) {
      autoFollowupId = await autoFollowupFromSession(admin, id, me).catch((e) => { console.error("[packing] auto followup", e); return null; });
    }
    // 🎁 ตัดสต๊อกของแถมที่ใส่จริง (เฉพาะเมื่อเปิดสวิตช์ · พลาด = จดในประวัติ ไม่ขวางการแพ็ค)
    let giftStockError: string | null = null;
    const giftRows = patch.gifts as ReturnType<typeof cleanPackGifts>;
    if (status === "done" && giftRows?.some((g) => g.given && g.sku_id)) {
      const { data: on } = await admin.from("platform_orders").select("order_no, external_order_id").eq("id", String(sess.order_id)).maybeSingle();
      const r = await syncGiftStock(admin, { id, status, gifts: giftRows }, me.name, str((on as Row | null)?.order_no) ?? str((on as Row | null)?.external_order_id)).catch((e) => ({ error: String(e) }));
      giftStockError = r.error;
      if (giftStockError) console.error("[packing] gift stock", giftStockError);
    }
    if (status !== "abandoned") {
      await writeAudit(admin, {
        action: status === "done" ? "packing.done" : "packing.problem", entityType: "platform_orders", entityId: String(sess.order_id),
        actorId: me.id, actorName: me.name,
        metadata: { session_id: id, followup_case_id: fuCaseId ?? undefined, auto_followup_id: autoFollowupId ?? undefined, duration_sec: patch.duration_sec, box_used: patch.box_used, box_suggested: patch.box_suggested, problem: patch.problem, problem_note: patch.problem_note, finish_method: method, special_ack_at: str(sess.special_ack_at), special_ack_by: str(sess.special_ack_by_name), special_unlock: cleanSpecialState(special).unlock ?? undefined, gifts: giftRows?.map((g) => `${g.code}×${g.qty}${g.given ? "" : ` (ข้าม${g.reason ? `: ${g.reason}` : ""})`}`) ?? undefined, gift_stock_error: giftStockError ?? undefined },
      });
    }
    return NextResponse.json({ ok: true, duration_sec: patch.duration_sec, followup_id: autoFollowupId, error: null });
  }

  // 🎁 รับทราบงานพิเศษ (สเปก 6 ธ.ค. · บล็อก: ยังไม่รับทราบ ยิงสินค้า/จบไม่ได้) — ครั้งเดียวต่อบันทึกการแพ็ค · ส่งซ้ำ = ไม่บันทึกซ้ำ
  if (body.action === "ack") {
    const id = str(body.session_id);
    if (!id) return NextResponse.json({ error: t("ไม่ได้ระบุบันทึกการแพ็ค", "No packing record given") }, { status: 400 });
    const { data: s } = await admin.from("packing_sessions").select("id, order_id, status, station, special_ack_at").eq("id", id).maybeSingle();
    const sess = s as Row | null;
    if (!sess) return NextResponse.json({ error: t("ไม่พบบันทึกการแพ็คนี้", "Packing record not found") }, { status: 404 });
    if (sess.special_ack_at) return NextResponse.json({ ok: true, already: true, ack_at: String(sess.special_ack_at), error: null });
    if (sess.status !== "packing") return NextResponse.json({ error: t("ออเดอร์นี้จบไปแล้ว — รับทราบไม่ได้", "This order is already finished — can't acknowledge") }, { status: 409 });
    const method = ["card", "button", "key"].includes(String(body.method)) ? String(body.method) : "button";
    const items = Array.isArray(body.items) ? (body.items as unknown[]).slice(0, 20).map((x) => String(x).slice(0, 200)) : null;
    const now = new Date().toISOString();
    const { error } = await admin.from("packing_sessions").update({ special_ack_at: now, special_ack_by: me.id, special_ack_by_name: me.name, special_ack_method: method, special_ack_items: items, updated_at: now }).eq("id", id).is("special_ack_at", null);
    if (error) return NextResponse.json({ error: t("บันทึกการรับทราบไม่สำเร็จ ลองใหม่", "Couldn't save the acknowledgement — try again") }, { status: 500 });
    await writeAudit(admin, {
      action: "packing.special_ack", entityType: "platform_orders", entityId: String(sess.order_id), actorId: me.id, actorName: me.name,
      metadata: { session_id: id, station: str(sess.station), method, items, changes: auditDiff({ special_ack_at: null }, { special_ack_at: now }) },
    });
    return NextResponse.json({ ok: true, ack_at: now, error: null });
  }

  if (body.action === "reopen") {
    const r = await loadEditable(request, admin, str(body.session_id), me);
    if (r.error) return r.error;
    const s = r.s!;
    const now = new Date().toISOString();
    if (s.status !== "voided") {
      const { error } = await admin.from("packing_sessions").update({ status: "voided", edited_at: now, edited_by: me.id, updated_at: now }).eq("id", String(s.id));
      if (error) return NextResponse.json({ error: t("ยกเลิกบันทึกเดิมไม่สำเร็จ", "Couldn't cancel the old record") }, { status: 500 });
      await syncPackedAt(admin, String(s.order_id));
      await syncGiftStock(admin, { id: String(s.id), status: "voided", gifts: s.gifts }, me.name).catch((e) => console.error("[packing] gift stock return", e));   // 🎁 คืนสต๊อกของแถมที่เคยตัด
      if (s.followup_case_id) await syncFollowupFromPack(admin, String(s.followup_case_id), false, me, String(s.id)).catch((e) => console.error("[packing] followup sync", e));   // 📦 งานส่งตามกลับ "รอแพ็ค"
      await writeAudit(admin, {
        action: "packing.reopen", entityType: "platform_orders", entityId: String(s.order_id), actorId: me.id, actorName: me.name,
        metadata: { session_id: s.id, changes: auditDiff({ status: s.status }, { status: "voided" }), reason: str(body.reason)?.slice(0, 200) ?? "เปิดกลับมาแพ็คใหม่" },
      });
    }
    return NextResponse.json({ ok: true, order_id: String(s.order_id), error: null });
  }

  if (body.action === "edit") {
    const r = await loadEditable(request, admin, str(body.session_id), me);
    if (r.error) return r.error;
    const s = r.s!;
    const patch: Row = {};
    if (body.status !== undefined) {
      if (!(PACK_EDIT_STATUSES as readonly string[]).includes(String(body.status))) return NextResponse.json({ error: t("สถานะไม่ถูกต้อง", "Invalid status") }, { status: 400 });
      patch.status = String(body.status) as PackEditStatus;
    }
    if (body.box_used !== undefined) patch.box_used = str(body.box_used)?.slice(0, 60) ?? null;
    const status = String(patch.status ?? s.status);
    if (status === "problem") {
      if (body.problem !== undefined) patch.problem = PACK_PROBLEMS.some((p) => p.key === body.problem) ? String(body.problem) : "other";
      else if (!s.problem) patch.problem = "other";
      if (body.problem_note !== undefined) patch.problem_note = str(body.problem_note)?.slice(0, 500) ?? null;
    } else if (status === "done") { patch.problem = null; patch.problem_note = null; }
    if (patch.status === "done" && s.status !== "done" && !s.followup_case_id) {
      const locked = await specialGate(admin, String(s.order_id), lang, t("กด \"แพ็คใหม่\" แล้วติ๊กงานพิเศษก่อน", "press \"Repack\" and tick the special work first"));
      if (locked) return locked;
    }
    const changes = auditDiff(s, patch);
    if (!changes.length) return NextResponse.json({ ok: true, unchanged: true, error: null });
    const now = new Date().toISOString();
    const { error } = await admin.from("packing_sessions").update({ ...patch, edited_at: now, edited_by: me.id, updated_at: now }).eq("id", String(s.id));
    if (error) return NextResponse.json({ error: t("บันทึกการแก้ไม่สำเร็จ", "Couldn't save the edit") }, { status: 500 });
    if (patch.status !== undefined) {
      await syncPackedAt(admin, String(s.order_id));
      await syncGiftStock(admin, { id: String(s.id), status, gifts: s.gifts }, me.name).catch((e) => console.error("[packing] gift stock sync", e));   // 🎁 done = ตัด · อื่น ๆ = คืน
      if (s.followup_case_id) await syncFollowupFromPack(admin, String(s.followup_case_id), status === "done", me, String(s.id)).catch((e) => console.error("[packing] followup sync", e));
    }
    await writeAudit(admin, {
      action: "packing.edit", entityType: "platform_orders", entityId: String(s.order_id), actorId: me.id, actorName: me.name,
      metadata: { session_id: s.id, changes },
    });
    return NextResponse.json({ ok: true, error: null });
  }

  return NextResponse.json({ error: t("ไม่รู้จักคำสั่งนี้", "Unknown action") }, { status: 400 });
}
