/**
 * 💌 API การ์ดของขวัญจากหมายเหตุออเดอร์ — หน้า /order-ops/gift-cards · กติกา lib/gift-card-design · คู่มือ docs/order-gift-cards.md
 *
 * GET  ?view=notes&tab=card|engrave|engrave_missing|other|all&q=&days=   ออเดอร์ที่ลูกค้าเขียนหมายเหตุ + ออเดอร์สินค้าสลักชื่อ (ทุกร้านในศูนย์ออเดอร์) + การ์ด + คำสั่งสลัก
 *      ?view=cards&q=&status=&loose=1                           การ์ดทั้งหมด (รวมการ์ดไม่ผูกออเดอร์)
 *      ?view=fill&exclude=a,b                          การ์ดวันนี้ที่ยังไม่พิมพ์ (เติมช่องว่างตอนพิมพ์ A5 แผ่นละ 4 ใบ)
 *      ?view=lookup&q=<เลขออเดอร์>                      ค้นในหน้าไม่เจอ → มีออเดอร์นี้ในศูนย์ออเดอร์ไหม สั่งเมื่อไหร่ (บอกเหตุผล)
 *      ?view=templates                             แม่แบบ (ในตัว + ที่ออกแบบเอง) · ?view=fonts ฟอนต์ที่อัปโหลด
 *      ?id=<การ์ด> · ?order=<platform_order_id>          ข้อมูลหน้าเขียนการ์ด · ?template=<id> แม่แบบ 1 ใบ · ?ids=a,b การ์ดหลายใบ (หน้าพิมพ์)
 * POST {action:"save_card"} สร้าง/แก้การ์ด · "printed"/"unprint" ติ๊กพิมพ์แล้ว · "written" ติ๊กเขียนมือแล้ว · "revert" ย้อนการบันทึกครั้งก่อน
 *      "kind" แก้การคัดแยก · "engrave_mode" ตั้งสินค้าสลักชื่อของรุ่น (order_ops.manage) · "template_save" / "template_copy" แม่แบบ · "ai" ให้ AI เสนอข้อความ 3 แบบ
 * DELETE {kind:"card"|"template"|"font", ids, restore?} ย้ายลงถังขยะ / กู้คืน (ลบแบบเก็บไว้ก่อน)
 *
 * สิทธิ์: order_ops.view ดู · order_ops.edit เขียน/พิมพ์ · order_ops.delete ลบการ์ด · order_ops.manage แม่แบบ+ฟอนต์
 * ไม่แตะ platform_orders (อ่านอย่างเดียว) · ทุกการเขียนลง audit_logs (changes)
 */
import { NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit, writeAuditMany } from "@/lib/audit";
import { aiChat, featureAccess } from "@/lib/paid-services-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadEngraveSpecials, whoAmI } from "@/lib/order-ops-server";
import { shopCodeGuesses } from "@/lib/packing";
import { countStages, filterNoteRows, instructionMissing, noteRowChecks, orderAwaitingPayment, orderClosedForOps, stageOf, type InsStage, type StageIns } from "@/lib/order-ops-stage";
import { opsCutAtPacked } from "@/lib/order-ops-legacy-server";
import { commandBoxOf, engraveNeedsAsk, noteEngraveCheck, engraveOfOrder, engraveSkuMaps, ENGRAVE_MODE_LABEL, isEngraveMode, specialWrapCodes, type EngraveMode } from "@/lib/order-ops";
import { chatAdapter } from "@/lib/chat/registry";
import { printSummaryOf } from "@/lib/print-log-server";
import { CHAT_CHANNELS, type ChatChannel } from "@/lib/chat/types";
import {
  builtinTemplates, buyerNoteOf, classifyNote, cleanDoc, fillTemplate, isBuiltinId, roleTexts, suggestMessage, type CardDoc,
} from "@/lib/gift-card-design";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Row = Record<string, unknown>;
const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const cleanQ = (q: string) => q.replace(/[%,()*"\\]/g, " ").trim().slice(0, 80);
const INS_COLS = "id, platform_order_id, order_no, platform, customer_name, sku, commands, command_details, engrave, engrave_text, engrave_type, engrave_position, engrave_font, note, status, done_at, via_chat, chat_note, piece_no, created_at";
const CARD_COLS = "id, platform_order_id, order_no, platform, brand_id, customer_note, template_id, message, note, print_count, printed_at, printed_by_name, hand_written_at, hand_written_by_name, created_by_name, updated_by_name, created_at, updated_at, deleted_at";
const ORDER_COLS = "id, order_no, external_order_id, customer_name, status, platform_status, ordered_at, ship_by_at, platform_id, brand_id, source, packed_at, shopee_note:raw->shopee->>message_to_seller, tt_note:raw->tiktok->>buyer_message, lz_note:raw->lazada->>remarks, lz_gift:raw->lazada->>gift_message, m_note:raw->>note, ls_note:raw->line_shopping->>remarkBuyer, ls_rcpt:raw->line_shopping->>remarkRecipient, ls_gift:raw->line_shopping->>isGift, wh_flag:raw->shopee->>fulfillment_flag";

/**
 * ข้อมูลผูกออเดอร์ (รายการสินค้า · การ์ด · ชนิด · คำสั่ง · ไม่ใช่งานพิเศษ) ติดมากับตัวออเดอร์ในคำขอเดียว
 *   ความเร็ว (2026-12-29): เดิมถามแยก 5 ตาราง × ทุก 200 ออเดอร์ = ~25 คำขอพร้อมกัน ฐานข้อมูลต่อคิว · ระบุชื่อ FK กันสับสนถ้ามีเส้นผูกที่ 2
 *   ต้องใช้คู่กับ .is("rel_cards.deleted_at", null).is("rel_ins.deleted_at", null) (ไม่เอาของในถังขยะ)
 */
const ORDER_REL_COLS = `${ORDER_COLS}, rel_items:platform_order_items!platform_order_items_order_id_fkey(order_id, sku_code, name, qty, matched_sku_id, matched_parent_sku_id), rel_cards:order_gift_cards!order_gift_cards_platform_order_id_fkey(id, platform_order_id, message, printed_at, hand_written_at, updated_at), rel_kinds:order_note_kinds!order_note_kinds_platform_order_id_fkey(platform_order_id, card, engrave), rel_ins:order_instructions!order_instructions_platform_order_id_fkey(${INS_COLS}), rel_hidden:order_not_special!order_not_special_platform_order_id_fkey(platform_order_id)`;
/** ผูกแบบ 1:1 ได้ก้อนเดียว · ผูกแบบหลายแถวได้ลิสต์ → ลิสต์เสมอ */
const relOf = (o: Row, key: string): Row[] => { const v = o[key]; return Array.isArray(v) ? v as Row[] : v ? [v as Row] : []; };

function noteOfRow(o: Row): string | null {
  return buyerNoteOf({ shopee: { message_to_seller: o.shopee_note }, tiktok: { buyer_message: o.tt_note }, lazada: { gift_message: o.lz_gift, remarks: o.lz_note }, line_shopping: { remarkBuyer: o.ls_note, remarkRecipient: o.ls_rcpt }, note: o.m_note });
}

async function lookups(admin: ReturnType<typeof supabaseAdmin>, platformIds: string[], brandIds: string[]) {
  const [{ data: plats }, { data: brands }] = await Promise.all([
    platformIds.length ? admin.from("erp_platforms").select("id, code, name_th").in("id", platformIds) : Promise.resolve({ data: [] }),
    brandIds.length ? admin.from("brands").select("id, name").in("id", brandIds) : Promise.resolve({ data: [] }),
  ]);
  return {
    plat: new Map(((plats ?? []) as Row[]).map((p) => [String(p.id), { code: str(p.code), name: str(p.name_th) ?? str(p.code) }])),
    brand: new Map(((brands ?? []) as Row[]).map((b) => [String(b.id), str(b.name)])),
  };
}

function orderInfo(o: Row, lk: Awaited<ReturnType<typeof lookups>>) {
  const p = o.platform_id ? lk.plat.get(String(o.platform_id)) : null;
  return {
    id: String(o.id),
    order_no: str(o.order_no) ?? str(o.external_order_id),
    customer_name: str(o.customer_name),
    status: str(o.status),
    ordered_at: str(o.ordered_at),
    ship_by_at: str(o.ship_by_at),
    packed_at: str(o.packed_at),
    wh_flag: str(o.wh_flag),   // ส่งจากคลัง Shopee = ปิดงาน (orderClosedForOps)
    platform: p?.name ?? (o.source === "manual" ? "สร้างเอง" : o.source === "webshop" ? "เว็บไซต์" : null),
    platform_code: p?.code ?? str(o.source),
    brand_id: str(o.brand_id),
    brand_name: o.brand_id ? lk.brand.get(String(o.brand_id)) ?? null : null,
    note: noteOfRow(o),
  };
}

/** ติ๊กการ์ดพิเศษ: true/false · null = ยังไม่ตั้ง (ระบบถือการ์ดพับ = พิเศษ) */
const specialOf = (v: unknown): boolean | null => (v === true ? true : v === false ? false : null);

async function loadTemplates(admin: ReturnType<typeof supabaseAdmin>, withTrash = false) {
  let q = admin.from("gift_card_templates").select("id, name, brand_id, doc, is_default, is_special, sort_order, group_name, replaces_builtin, updated_at, updated_by_name, deleted_at").order("sort_order").order("created_at");
  q = withTrash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data } = await q;
  return ((data ?? []) as Row[]).map((t) => ({ id: String(t.id), name: String(t.name), brand_id: str(t.brand_id), doc: cleanDoc(t.doc), is_default: t.is_default === true, is_special: specialOf(t.is_special), builtin: false, group: str(t.group_name), sort_order: Number(t.sort_order) || 0, replaces_builtin: str(t.replaces_builtin), updated_at: str(t.updated_at), updated_by_name: str(t.updated_by_name), deleted_at: str(t.deleted_at) }));
}
/** แม่แบบทั้งหมดที่ใช้ได้ (ของที่ออกแบบเอง + ในตัวที่ยังไม่ถูกแก้) — ในตัวที่มีฉบับแก้แล้วถูกซ่อน (ข้อ 1) */
async function allTemplates(admin: ReturnType<typeof supabaseAdmin>) {
  const own = await loadTemplates(admin);
  // ในตัวที่ถูกลบ (ฉบับแทนอยู่ในถังขยะ · สเปก 6 ธ.ค. 1.8) ก็ซ่อนด้วย — กู้คืนจากถังขยะแล้วกลับมา
  const { data: gone } = await admin.from("gift_card_templates").select("replaces_builtin").not("replaces_builtin", "is", null).not("deleted_at", "is", null);
  const replaced = new Set([...own.map((t) => t.replaces_builtin), ...((gone ?? []) as Row[]).map((r) => str(r.replaces_builtin))].filter(Boolean));
  const builtins = builtinTemplates().filter((b) => !replaced.has(b.id)).map((b, i) => ({ ...b, brand_id: null, is_default: false, is_special: null as boolean | null, builtin: true, sort_order: 100000 + i, replaces_builtin: null, updated_at: null, updated_by_name: null, deleted_at: null }));
  return [...own, ...builtins];
}

/** แม่แบบในตัว → แถวจริงในตาราง (ฉบับแทน replaces_builtin) — ใช้ตอนลบ/เลื่อน/ย้ายกลุ่มแม่แบบในตัวโดยไม่ต้องกด "แก้" ก่อน (สเปก 1.8)
 *  มีฉบับแทนอยู่แล้ว = ใช้ตัวนั้น · คืน id ใหม่ (uuid) */
async function materializeBuiltin(admin: ReturnType<typeof supabaseAdmin>, me: { id: string | null; name: string | null }, bid: string): Promise<string | null> {
  const b = builtinTemplates().find((x) => x.id === bid);
  if (!b) return null;
  const { data: has } = await admin.from("gift_card_templates").select("id").eq("replaces_builtin", bid).is("deleted_at", null).limit(1);
  if (has?.length) return String((has[0] as Row).id);
  const i = builtinTemplates().findIndex((x) => x.id === bid);
  const { data, error } = await admin.from("gift_card_templates").insert({ name: b.name, doc: b.doc, group_name: b.group || null, is_default: false, sort_order: 100000 + i * 10, replaces_builtin: bid, created_by: me.id, created_by_name: me.name, updated_by_name: me.name }).select("id").single();
  if (error || !data) return null;
  await writeAudit(admin, { action: "create", entityType: "gift_card_templates", entityId: String(data.id), actorId: me.id, actorName: me.name, metadata: { name: b.name, replaces_builtin: bid, why: "จัดการแม่แบบในตัว (ลบ/เลื่อน/ย้ายกลุ่ม)" } });
  return String(data.id);
}

/** แม่แบบที่จะใช้กับออเดอร์ — แบรนด์ตรง+ตั้งเป็นหลัก → แบรนด์ตรง → หลักทั่วไป → ในตัว "วันเกิด"/"เรียบ" */
function pickTemplate(list: { id: string; brand_id: string | null; is_default: boolean; doc: CardDoc; name: string }[], brandId: string | null, note: string | null) {
  const own = list.filter((t) => brandId && t.brand_id === brandId);
  const t = own.find((x) => x.is_default) ?? own[0] ?? list.find((x) => x.is_default && !x.brand_id) ?? null;
  if (t) return t;
  const b = builtinTemplates();
  return /วันเกิด|birthday|hbd/i.test(note ?? "") ? b.find((x) => x.id.endsWith("bday"))! : b[0];
}

// ───────────────────────── GET ─────────────────────────

export async function GET(request: Request): Promise<NextResponse> {
  const denied = await guardApi(request, "order_ops.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  const view = sp.get("view");

  if (view === "templates") {
    const trash = sp.get("trash") === "1";
    return NextResponse.json({ templates: trash ? await loadTemplates(admin, true) : await allTemplates(admin) });
  }
  // การ์ดที่ใช้แม่แบบนี้อยู่ (เตือนก่อนลบ/เปลี่ยนชนิด · สเปก 1.8-1.9) — การ์ดเก่าเก็บหน้าตาของตัวเอง เปิด/พิมพ์ซ้ำได้แม้ลบแม่แบบ
  if (view === "template_usage") {
    const ids = (sp.get("ids") ?? sp.get("id") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!ids.length) return bad("ไม่ได้ระบุแม่แบบ");
    const { count } = await admin.from("order_gift_cards").select("id", { count: "exact", head: true }).in("template_id", ids).is("deleted_at", null);
    return NextResponse.json({ cards: count ?? 0 });
  }
  if (view === "fonts") {
    const { data } = await admin.from("gift_card_fonts").select("id, name, format, size_bytes, created_by_name, created_at").is("deleted_at", null).order("created_at");
    return NextResponse.json({ fonts: data ?? [] });
  }
  const tplId = sp.get("template");
  if (tplId) {
    if (isBuiltinId(tplId)) { const b = builtinTemplates().find((x) => x.id === tplId); return b ? NextResponse.json({ template: { ...b, brand_id: null, is_default: false, is_special: null, builtin: true } }) : bad("ไม่พบแม่แบบ", 404); }
    if (!uuidRe.test(tplId)) return bad("ไม่พบแม่แบบ", 404);
    const { data } = await admin.from("gift_card_templates").select("id, name, brand_id, doc, is_default, is_special, group_name, replaces_builtin, deleted_at").eq("id", tplId).maybeSingle();
    if (!data) return bad("ไม่พบแม่แบบ", 404);
    return NextResponse.json({ template: { ...(data as Row), group: str((data as Row).group_name), doc: cleanDoc((data as Row).doc), builtin: false } });
  }

  // การ์ดหลายใบ (หน้าพิมพ์)
  const idsParam = sp.get("ids");
  if (idsParam) {
    const ids = idsParam.split(",").filter((x) => uuidRe.test(x)).slice(0, 200);
    if (!ids.length) return NextResponse.json({ cards: [] });
    const { data } = await admin.from("order_gift_cards").select(`${CARD_COLS}, doc`).in("id", ids).is("deleted_at", null);
    const byId = new Map(((data ?? []) as Row[]).map((c) => [String(c.id), { ...c, doc: cleanDoc(c.doc) }]));
    return NextResponse.json({ cards: ids.map((i) => byId.get(i)).filter(Boolean) });
  }

  // หน้าเขียนการ์ด: การ์ด 1 ใบ หรือ ออเดอร์ที่ยังไม่มีการ์ด
  const id = sp.get("id"), orderId = sp.get("order");
  if (id || orderId) {
    let card: Row | null = null;
    if (id) {
      if (!uuidRe.test(id)) return bad("ไม่พบการ์ด", 404);
      const { data } = await admin.from("order_gift_cards").select(`${CARD_COLS}, doc, prev_doc`).eq("id", id).maybeSingle();
      if (!data) return bad("ไม่พบการ์ด", 404);
      card = { ...(data as Row), doc: cleanDoc((data as Row).doc), has_prev: !!(data as Row).prev_doc };
      delete card.prev_doc;
    }
    const poId = (card?.platform_order_id as string | null) ?? (orderId && uuidRe.test(orderId) ? orderId : null);
    let order: ReturnType<typeof orderInfo> | null = null;
    let siblings: Row[] = [];
    if (poId) {
      const { data: o } = await admin.from("platform_orders").select(ORDER_COLS).eq("id", poId).maybeSingle();
      if (o) {
        const lk = await lookups(admin, o.platform_id ? [String(o.platform_id)] : [], o.brand_id ? [String(o.brand_id)] : []);
        order = orderInfo(o as Row, lk);
      }
      const { data: sib } = await admin.from("order_gift_cards").select("id, message, printed_at, hand_written_at").eq("platform_order_id", poId).is("deleted_at", null).order("created_at");
      siblings = (sib ?? []) as Row[];
    } else if (orderId) return bad("ไม่พบออเดอร์", 404);
    const templates = await allTemplates(admin);
    const note = (card?.customer_note as string | null) ?? order?.note ?? null;
    const tpl = pickTemplate(templates, (card?.brand_id as string | null) ?? order?.brand_id ?? null, note);
    // ยังไม่มีการ์ด = ร่างจากแม่แบบ + ข้อความที่เดาจากหมายเหตุ (ยังไม่บันทึกจนกด "บันทึก")
    const draft = card ? null : { template_id: tpl.id, doc: fillTemplate(tpl.doc, { message: suggestMessage(note) }) };
    let history: Row[] = [];
    if (card) {
      const { data: h } = await admin.from("audit_logs").select("id, action, metadata, created_at").eq("entity_type", "order_gift_cards").eq("entity_id", String(card.id)).order("created_at", { ascending: false }).limit(30);
      history = (h ?? []) as Row[];
    }
    return NextResponse.json({ card, order, note, draft, siblings, templates, history, kind: note ? classifyNote(note) : null });
  }

  // 📱 สินค้า + รูปของงานที่เห็นบนจอมือถือ (เจ้าของเลือก 2027-01-01 ข้อ 3) — โหลดแยกจากรายการหลัก จอคอมไม่เรียก
  //   orders = ออเดอร์ (ห้ามใช้ชื่อ ids — ชนกับ ?ids= ของการ์ด) · skus = รหัสในคำสั่งที่ไม่ผูกออเดอร์ · รูป = ปกของ SKU ไม่มีค่อยใช้ปกของรุ่น · อ่านอย่างเดียว
  if (view === "products") {
    const ids = [...new Set((sp.get("orders") ?? "").split(",").filter((x) => uuidRe.test(x)))].slice(0, 60);
    const codes = [...new Set((sp.get("skus") ?? "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 60);
    const { data: its } = ids.length ? await admin.from("platform_order_items").select("order_id, sku_code, name, qty, matched_sku_id, matched_parent_sku_id").in("order_id", ids).limit(1000) : { data: [] };
    const items = (its ?? []) as Row[];
    const SKU_COLS = "id, code, color_th, color, cover_image_r2_key, parent_sku_id";
    const skuIds = [...new Set(items.map((i) => str(i.matched_sku_id)).filter((x): x is string => !!x))];
    // ยังไม่จับคู่ → เดารุ่นจากรหัสร้าน (ตัวเดียวกับรายการหลัก/สถานีแพ็ก)
    const guesses = [...new Set(items.filter((i) => !i.matched_sku_id && !i.matched_parent_sku_id && i.sku_code).flatMap((i) => shopCodeGuesses(String(i.sku_code))))];
    const [byId, byCode, guessed] = await Promise.all([
      skuIds.length ? admin.from("skus_v2").select(SKU_COLS).in("id", skuIds) : Promise.resolve({ data: [] }),
      codes.length || guesses.length ? admin.from("skus_v2").select(SKU_COLS).in("code", [...new Set([...codes, ...guesses])]) : Promise.resolve({ data: [] }),
      guesses.length ? admin.from("parent_skus_v2").select("id, code").in("code", guesses) : Promise.resolve({ data: [] }),
    ]);
    const skuById = new Map(((byId.data ?? []) as Row[]).map((s) => [String(s.id), s]));
    const skuByCode = new Map(((byCode.data ?? []) as Row[]).map((s) => [String(s.code), s]));
    const guessId = new Map(((guessed.data ?? []) as Row[]).map((p) => [String(p.code), String(p.id)]));
    const skuOfItem = (i: Row) => skuById.get(String(i.matched_sku_id)) ?? (i.sku_code && !i.matched_parent_sku_id ? shopCodeGuesses(String(i.sku_code)).map((g) => skuByCode.get(g)).find(Boolean) : undefined);
    const parentOfItem = (i: Row) => str(i.matched_parent_sku_id) ?? str(skuOfItem(i)?.parent_sku_id)
      ?? (i.sku_code ? shopCodeGuesses(String(i.sku_code)).map((g) => guessId.get(g)).find(Boolean) ?? null : null);
    const parentIds = [...new Set([...items.map(parentOfItem), ...[...skuByCode.values()].map((s) => str(s.parent_sku_id))].filter((x): x is string => !!x))];
    const { data: ps } = parentIds.length ? await admin.from("parent_skus_v2").select("id, cover_image_r2_key").in("id", parentIds) : { data: [] };
    const parentCover = new Map(((ps ?? []) as Row[]).map((p) => [String(p.id), str(p.cover_image_r2_key)]));
    const orders: Record<string, Row[]> = Object.fromEntries(ids.map((x) => [x, []]));
    for (const i of items) {
      const sku = skuOfItem(i);
      const pid = parentOfItem(i);
      orders[String(i.order_id)]?.push({ sku_code: str(i.sku_code) ?? str(sku?.code), name: str(i.name), color: str(sku?.color_th) ?? str(sku?.color), qty: Number(i.qty) || 1, image_key: str(sku?.cover_image_r2_key) ?? (pid ? parentCover.get(pid) ?? null : null) });
    }
    const skus = Object.fromEntries([...skuByCode].map(([c, s]) => [c, { sku_code: c, name: null, color: str(s.color_th) ?? str(s.color), qty: 1, image_key: str(s.cover_image_r2_key) ?? parentCover.get(String(s.parent_sku_id)) ?? null }]));
    return NextResponse.json({ orders, skus });
  }

  // 🔎 ค้นไม่เจอในรายการ → บอกเหตุผล (เจ้าของเลือก 2026-12-17 ข้อ 2): มีเลขออเดอร์นี้ในศูนย์ออเดอร์ไหม · สั่งเมื่อไหร่ (เกินช่วงวันหรือเปล่า)
  //   อ่านอย่างเดียว · ไม่เจอ = found:false
  if (view === "lookup") {
    const qq = cleanQ(sp.get("q") ?? "");
    if (qq.length < 5) return NextResponse.json({ found: false });
    const { data } = await admin.from("platform_orders").select("id, order_no, ordered_at, status, source")
      .or(`order_no.eq.${qq},external_order_id.eq.${qq}`).order("ordered_at", { ascending: false }).limit(1);
    const o = ((data ?? []) as Row[])[0];
    return NextResponse.json(o ? { found: true, id: String(o.id), order_no: str(o.order_no), ordered_at: str(o.ordered_at), status: str(o.status), email: o.source === "email" } : { found: false });
  }

  // รายการการ์ดทั้งหมด
  // 🧾 เติมช่องว่างตอนพิมพ์ A5 แผ่นละ 4 ใบ (สเปก 7 ธ.ค.) — การ์ดที่ยังไม่พิมพ์/ยังไม่เขียนมือ ที่สร้างวันนี้ (เวลาไทย) · ไม่รวมใบที่เลือกอยู่แล้ว
  if (view === "fill") {
    const exclude = new Set((sp.get("exclude") ?? "").split(",").filter((x) => uuidRe.test(x)));
    const now = new Date(Date.now() + 7 * 3_600_000);
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 7 * 3_600_000).toISOString();
    const { data } = await admin.from("order_gift_cards").select(`${CARD_COLS}, doc`).is("deleted_at", null).is("printed_at", null).is("hand_written_at", null)
      .gte("created_at", dayStart).order("created_at").limit(60);
    return NextResponse.json({ cards: ((data ?? []) as Row[]).filter((c) => !exclude.has(String(c.id))).map((c) => ({ ...c, doc: cleanDoc(c.doc) })) });
  }
  if (view === "cards") {
    const trash = sp.get("trash") === "1";
    let q = admin.from("order_gift_cards").select(CARD_COLS).order("updated_at", { ascending: false }).limit(300);
    q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
    if (sp.get("loose") === "1") q = q.is("platform_order_id", null);   // เฉพาะการ์ดไม่ผูกออเดอร์ (ป๊อป "ออกแบบการ์ด")
    const status = sp.get("status");
    if (status === "todo") q = q.is("printed_at", null).is("hand_written_at", null);
    if (status === "done") q = q.or("printed_at.not.is.null,hand_written_at.not.is.null");
    const qq = cleanQ(sp.get("q") ?? "");
    if (qq) q = q.or(`order_no.ilike.%${qq}%,message.ilike.%${qq}%,customer_note.ilike.%${qq}%`);
    const { data, error } = await q;
    if (error) return bad("โหลดรายการการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    const rows = (data ?? []) as Row[];
    const lk = await lookups(admin, [], [...new Set(rows.map((r) => str(r.brand_id)).filter((x): x is string => !!x))]);
    return NextResponse.json({ cards: rows.map((r) => ({ ...r, brand_name: r.brand_id ? lk.brand.get(String(r.brand_id)) ?? null : null })) });
  }

  // ── รายการออเดอร์ที่มีหมายเหตุ + ออเดอร์ที่มีสินค้าสลักชื่อ (ค่าเริ่ม) ──
  const res = await notesView(admin, sp);
  return res instanceof NextResponse ? res : NextResponse.json(res);
}

const chunkOf = <T,>(arr: T[], n = 200): T[][] => { const out: T[][] = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

/**
 * ออเดอร์ที่ลูกค้าเขียนหมายเหตุ + ออเดอร์ที่มีสินค้าสลักชื่อ (แม้ไม่มีหมายเหตุ)
 * สินค้าสลักชื่อรู้ได้จาก รหัสท้าย SKU · รุ่นที่ตั้ง "สินค้าสลักชื่อ" (parent_skus_v2.engrave_mode) · หมายเหตุ — กติกากลาง lib/order-ops engraveOfOrder
 */
async function notesView(admin: ReturnType<typeof supabaseAdmin>, sp: URLSearchParams) {
  const days = Math.min(365, Math.max(7, Number(sp.get("days")) || 90));
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  // full=1 → ส่งทุกแถว (รวมที่กด "ไม่ใช่งานพิเศษ") ให้หน้าจอคัดเอง ตอนกดการ์ด/แท็บไม่ต้องรอเซิร์ฟเวอร์ (2026-12-15)
  const full = sp.get("full") === "1";
  const state = sp.get("state") ?? (sp.get("tab") === "engrave_missing" ? "engrave_missing" : sp.get("tab") ? "all" : "no_ins");
  const kindF = sp.get("kind") ?? (["card", "engrave", "other"].includes(sp.get("tab") ?? "") ? sp.get("tab") ?? "" : "");
  const wantSuggest = full || kindF === "engrave" || state === "engrave_missing";
  // ตัดงานค้างตั้งแต่ร้านแพ็กแล้ว (สวิตช์ในตั้งค่า · ยังไม่ตั้ง = เปิด · เจ้าของเลือก 2026-12-16)
  const cutP = opsCutAtPacked(admin);
  // ตัวพิเศษที่เครื่องสลักทำได้ — ใช้ตรวจ "ชื่อสลักรอลูกค้าตอบ" (แบบ B · 2026-12-20)
  const specialsP = loadEngraveSpecials(admin).catch(() => [] as string[]);
  // ความเร็ว (2026-12-15): คำถามที่ไม่ต้องรอกันยิงพร้อมกันรอบเดียว — เดิมเรียงต่อกัน ~8 ทอด
  const modeP = admin.from("parent_skus_v2").select("id, engrave_mode").in("engrave_mode", ["optional", "required"]).then((r) => r);   // .then = ยิงครั้งเดียว ใช้ผลร่วมกัน (ตัวเปล่า ๆ ถูก await 2 ที่ = ยิง 2 ครั้ง)
  const optP = admin.from("order_ops_options").select("kind, label, value, is_active").in("kind", ["engrave_sku_type", "engrave_sku_pos", "special_wrap", "instruction_command"]).then((r) => r);
  // ออเดอร์ที่ไม่มีหมายเหตุแต่มีสินค้าสลัก: รายการที่มีรหัสท้าย SKU หรือเป็นรุ่น "ต้องสลักทุกชิ้น" (ต้องรู้รุ่น + ห่อพิเศษก่อน → เป็นสายต่อกัน แต่วิ่งคู่กับคำถามอื่น)
  // SKU ลูกของรุ่น "ต้องสลักทุกชิ้น" — ถามผ่านรุ่นได้เลย ไม่ต้องรอรายชื่อรุ่นก่อน
  const reqSkuP = admin.from("skus_v2").select("id, parent:parent_skus_v2!parent_sku_id!inner(engrave_mode)").eq("parent.engrave_mode", "required").limit(2000).then((r) => r);
  const engP = Promise.all([modeP, optP, reqSkuP]).then(async ([modeRes, optRes, reqSkuRes]) => {
    const wrapCodes = ((optRes.data ?? []) as Row[]).filter((o) => o.kind === "special_wrap" && o.is_active !== false).map((o) => String(o.label).trim()).filter(Boolean);
    const requiredIds = ((modeRes.data ?? []) as Row[]).filter((p) => p.engrave_mode === "required").map((p) => String(p.id));
    const requiredSkuIds = ((reqSkuRes.data ?? []) as Row[]).map((r) => String(r.id));
    const itemOr = ["sku_code.imatch.[A-Za-z]/[0-9]+$", ...wrapCodes.filter((c) => /^[\w-]+$/.test(c)).map((c) => `sku_code.ilike.${c}*`)];
    for (const c of chunkOf(requiredIds, 100)) itemOr.push(`matched_parent_sku_id.in.(${c.join(",")})`);
    for (const c of chunkOf(requiredSkuIds, 100)) itemOr.push(`matched_sku_id.in.(${c.join(",")})`);
    const { data, error } = await admin.from("platform_order_items").select("order_id, platform_orders!inner(ordered_at)")
      .or(itemOr.join(",")).gte("platform_orders.ordered_at", since).limit(3000);
    if (error) console.error("[order-gift-cards] หาออเดอร์สินค้าสลักไม่สำเร็จ:", error.message);
    return (data ?? []) as Row[];
  });
  const [notesRes, modeRes, optRes, engHits, periodRes, looseRes, suggestRes] = await Promise.all([
    admin.from("platform_orders").select(ORDER_REL_COLS).is("rel_cards.deleted_at", null).is("rel_ins.deleted_at", null)
      // neq."" = มีข้อความจริง (ค่าว่างไม่นับ · ร้านส่งหมายเหตุว่างมาเยอะ เดิมดึงมาทิ้งทีหลังและกินโควตา 1,000 แถว)
      .or("raw->shopee->>message_to_seller.neq.\"\",raw->tiktok->>buyer_message.neq.\"\",raw->lazada->>remarks.neq.\"\",raw->lazada->>gift_message.neq.\"\",raw->>note.neq.\"\",raw->line_shopping->>remarkBuyer.neq.\"\",raw->line_shopping->>remarkRecipient.neq.\"\",raw->line_shopping->>isGift.eq.true")
      .or("source.is.null,source.neq.email")
      .gte("ordered_at", since)
      .order("ordered_at", { ascending: false })
      .limit(1500),
    modeP,
    optP,
    engP,
    // คำสั่งพิเศษในช่วงนี้ (+ ที่ยังไม่ทำทุกใบ) — รวมเป็นรายการเดียวกับงานเข้า (เจ้าของเลือก 2026-11-25 ข้อ 1) · คำสั่งที่ไม่ผูกออเดอร์ = แถวของตัวเอง
    admin.from("order_instructions").select(INS_COLS).is("deleted_at", null).or(`created_at.gte.${since},status.eq.todo`).order("created_at", { ascending: false }).limit(1000),
    // การ์ดไม่ผูกออเดอร์ที่ยังไม่พิมพ์/เขียน = แค่จำนวน (อยู่ในปุ่ม "ออกแบบการ์ด" ไม่ใช่แถวงานพิเศษ · เจ้าของเลือก 2026-12-26)
    admin.from("order_gift_cards").select("id", { count: "exact", head: true })
      .is("platform_order_id", null).is("deleted_at", null).is("printed_at", null).is("hand_written_at", null),
    // รุ่นที่ชื่อมีคำว่า "สลัก" แต่ยังไม่ได้ตั้ง "สินค้าสลักชื่อ" — แค่แนะนำ
    wantSuggest
      ? admin.from("parent_skus_v2").select("id, code, name_th").ilike("name_th", "%สลัก%").is("engrave_mode", null).eq("is_active", true).order("code").limit(30)
      : Promise.resolve({ data: [] as Row[] }),
  ]);
  const periodIns = periodRes.data;
  // ห่อพิเศษ (สินค้ารหัสขึ้นต้น เช่น GIFT01 · ตั้งได้ที่ ตั้งค่า › ห่อพิเศษ) — ออเดอร์ที่ซื้อเข้ารายการแม้ไม่มีหมายเหตุ
  const wrapCodes = ((optRes.data ?? []) as Row[]).filter((o) => o.kind === "special_wrap" && o.is_active !== false).map((o) => String(o.label).trim()).filter(Boolean);
  if (notesRes.error) return bad("โหลดออเดอร์ไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const maps = engraveSkuMaps(((optRes.data ?? []) as Row[]).map((o) => ({ kind: String(o.kind), label: String(o.label), value: str(o.value), is_active: o.is_active !== false })));
  // ชนิดกล่องของแต่ละคำสั่ง (ตั้งค่า › จัดการคำสั่ง) — ใช้ตรวจ "กรอกไม่ครบ" (สเปก 6 ธ.ค. 1.2)
  const cmdBox = new Map(((optRes.data ?? []) as Row[]).filter((o) => o.kind === "instruction_command").map((o) => [String(o.label), str(o.value)]));
  const boxOf = (c: string) => commandBoxOf(c, cmdBox.get(c) ?? null);
  const modes: Record<string, EngraveMode> = {};
  for (const p of (modeRes.data ?? []) as Row[]) if (isEngraveMode(p.engrave_mode)) modes[String(p.id)] = p.engrave_mode;
  // มีหมายเหตุ หรือ ลูกค้าติ๊ก "เป็นของขวัญ" (LINE isGift) แม้ไม่มีข้อความ
  const withNote = ((notesRes.data ?? []) as unknown as Row[]).filter((o) => noteOfRow(o) || String(o.ls_gift) === "true");
  const noteIds = new Set(withNote.map((o) => String(o.id)));
  const extraIds = [...new Set([
    ...engHits.map((r) => String(r.order_id)),
    ...((periodIns ?? []) as Row[]).map((r) => str(r.platform_order_id)).filter((x): x is string => !!x),
  ])].filter((id) => !noteIds.has(id));
  // ออเดอร์เสริม (สลัก/มีคำสั่ง) ที่ไม่มีหมายเหตุ
  const extraRes = await Promise.all(chunkOf(extraIds).map((c) => admin.from("platform_orders").select(ORDER_REL_COLS)
    .is("rel_cards.deleted_at", null).is("rel_ins.deleted_at", null).in("id", c).or("source.is.null,source.neq.email")));
  const allOrders = [...withNote, ...extraRes.flatMap((r) => (r.data ?? []) as unknown as Row[])];
  const lkP = lookups(admin, [...new Set(allOrders.map((o) => str(o.platform_id)).filter((x): x is string => !!x))], [...new Set(allOrders.map((o) => str(o.brand_id)).filter((x): x is string => !!x))]);
  // คนกด "ไม่ใช่งานพิเศษ" ไว้ (2026-11-25 ข้อ 1) — ซ่อนจากรายการ ดูคืนได้ที่ state=hidden
  const notSpecial = new Set(allOrders.filter((o) => relOf(o, "rel_hidden").length > 0).map((o) => String(o.id)));
  const itemRows = allOrders.flatMap((o) => relOf(o, "rel_items"));
  // สรุปการพิมพ์ใบสลัก — เริ่มเลย วิ่งคู่กับการหารุ่นด้านล่าง
  const allIns = [...allOrders.flatMap((o) => relOf(o, "rel_ins")), ...((periodIns ?? []) as Row[]).filter((x) => !x.platform_order_id || !allOrders.some((o) => String(o.id) === String(x.platform_order_id)))];
  const engPrintsP = printSummaryOf(admin, "engrave_sheet", allIns.filter((x) => x.engrave === true && str(x.engrave_text)).map((x) => String(x.id)));
  // SKU ลูก → รุ่น (parent) · รหัสรุ่น + ค่าที่ตั้งไว้ (ใช้โชว์ + เมนู "ตั้งรุ่นนี้เป็นสินค้าสลักชื่อ")
  const skuIds = [...new Set(itemRows.map((r) => str(r.matched_sku_id)).filter((x): x is string => !!x))];
  // รายการที่ยังไม่จับคู่ (เช่น LINE "TTM131-01D") → เดารุ่นจากรหัสร้าน (ตัวเดียวกับสถานีแพ็ก lib/packing shopCodeGuesses) — อ่านอย่างเดียว ไม่บันทึกการจับคู่
  const unmatchedCodes = [...new Set(itemRows.filter((r) => !r.matched_sku_id && !r.matched_parent_sku_id && r.sku_code).map((r) => String(r.sku_code)))];
  const guesses = [...new Set(unmatchedCodes.flatMap((c) => shopCodeGuesses(c)))];
  // ได้รหัสรุ่น + ค่าที่ตั้งไว้มาพร้อม SKU เลย (เดิมต้องถามตารางรุ่นอีกรอบ)
  const directParentIds = [...new Set(itemRows.map((r) => str(r.matched_parent_sku_id)).filter((x): x is string => !!x))];
  const PARENT_OF_SKU = "parent_sku_id, parent:parent_skus_v2!parent_sku_id(id, code, engrave_mode)";
  const [skuParentRes, guessRes, directParentRes, lk] = await Promise.all([
    Promise.all(chunkOf(skuIds).map((c) => admin.from("skus_v2").select(`id, ${PARENT_OF_SKU}`).in("id", c))),
    Promise.all(chunkOf(guesses).map((c) => Promise.all([
      admin.from("skus_v2").select(`code, ${PARENT_OF_SKU}`).in("code", c),
      admin.from("parent_skus_v2").select("id, code, engrave_mode").in("code", c),
    ]))),
    Promise.all(chunkOf(directParentIds).map((c) => admin.from("parent_skus_v2").select("id, code, engrave_mode").in("id", c))),
    lkP,
  ]);
  const skuParent = new Map<string, string>();
  for (const r2 of skuParentRes) for (const r of (r2.data ?? []) as Row[]) if (r.parent_sku_id) skuParent.set(String(r.id), String(r.parent_sku_id));
  const guessByCode = new Map<string, string>();
  if (unmatchedCodes.length) {
    const codeParent = new Map<string, string>();
    for (const [sk] of guessRes) for (const r of (sk.data ?? []) as Row[]) if (r.parent_sku_id) codeParent.set(String(r.code).toUpperCase(), String(r.parent_sku_id));
    for (const [, pa] of guessRes) for (const r of (pa.data ?? []) as Row[]) if (!codeParent.has(String(r.code).toUpperCase())) codeParent.set(String(r.code).toUpperCase(), String(r.id));
    for (const code of unmatchedCodes) { const hit = shopCodeGuesses(code).find((g) => codeParent.has(g)); if (hit) guessByCode.set(code, codeParent.get(hit)!); }
  }
  const parentOf = (r: Row) => str(r.matched_parent_sku_id) ?? (r.matched_sku_id ? skuParent.get(String(r.matched_sku_id)) ?? null : null) ?? (r.sku_code ? guessByCode.get(String(r.sku_code)) ?? null : null);
  const parentIds = new Set(itemRows.map(parentOf).filter((x): x is string => !!x));
  const parentInfo = new Map<string, { code: string | null; mode: EngraveMode | null }>();
  const parentRows = [
    ...[...skuParentRes, ...guessRes.map(([sk]) => sk)].flatMap((r2) => ((r2.data ?? []) as Row[]).map((r) => (Array.isArray(r.parent) ? r.parent[0] : r.parent) as Row | null)),
    ...[...guessRes.map(([, pa]) => pa), ...directParentRes].flatMap((r2) => (r2.data ?? []) as Row[]),
  ];
  for (const r of parentRows) if (r && parentIds.has(String(r.id))) parentInfo.set(String(r.id), { code: str(r.code), mode: isEngraveMode(r.engrave_mode) ? r.engrave_mode : null });
  for (const [id, p] of parentInfo) if (p.mode && !modes[id]) modes[id] = p.mode;

  const group = (key: string) => new Map(allOrders.map((o) => [String(o.id), relOf(o, key)]));
  const cards = group("rel_cards"), kinds = group("rel_kinds"), ins = group("rel_ins"), items = group("rel_items");
  const engPrints = await engPrintsP;
  const specials = await specialsP;
  /** คำสั่งสลักที่ชื่อมีตัวที่เครื่องทำไม่ได้ (ยังไม่เสร็จ) = รอลูกค้าตอบ */
  const askOf = (insL: Row[]) => insL.some((x) => x.engrave === true && x.status !== "done" && engraveNeedsAsk(str(x.engrave_text), specials));
  /** สถานะงาน + สถานะพิมพ์ของ 1 แถว (ข้อ 3) */
  const cutAtPacked = await cutP;
  /** ร้านแพ็ก/ส่งแล้ว หรือยกเลิก = ไม่นับค้าง · ไม่เตือน (กติกา lib/order-ops-stage) */
  const closedOf = (status: string | null, packedAt: string | null, whFlag: string | null = null) => orderClosedForOps(status, packedAt, cutAtPacked, whFlag);
  const workOf = (list: Row[], cardList: Row[], orderStatus: string | null, packedAt: string | null = null, whFlag: string | null = null) => {
    const closed = closedOf(orderStatus, packedAt, whFlag);
    const work = !list.length ? "none" : list.some((x) => x.status !== "done") ? "todo" : "done";
    const engNeed = list.filter((x) => x.engrave === true && str(x.engrave_text));
    const engDone = engNeed.filter((x) => engPrints.has(String(x.id)));
    const lastEng = engDone.map((x) => engPrints.get(String(x.id))!.last).sort().pop() ?? null;
    const cardDone = cardList.filter((c) => c.printed_at || c.hand_written_at);
    const needs = engNeed.length + cardList.length, ok = engDone.length + cardDone.length;
    return {
      work, closed,
      print: { state: needs === 0 ? "none" : ok >= needs ? "done" : "todo", engrave_total: engNeed.length, engrave_printed: engDone.length, engrave_last: lastEng, card_total: cardList.length, card_printed: cardDone.length, engrave_printed_ids: engDone.map((x) => String(x.id)) },
    };
  };
  /** มีงานการ์ดจริงแล้ว (เขียนการ์ด / คำสั่งที่มีกล่องการ์ด) — นับเป็นงานการ์ดเสมอ แม้ลูกค้าไม่เขียนหมายเหตุ (บั๊ก 2026-12-17: เพิ่มการ์ดแล้วป้าย/ตัวนับ "การ์ด / ห่อ" ไม่ขึ้น) */
  const hasCardWork = (insL: Row[], cardL: Row[]) => cardL.length > 0 || insL.some((x) => ((x.commands as string[] | null) ?? []).some((c) => boxOf(c) === "card" || /ห่อ/.test(c)));
  const hasEngraveWork = (insL: Row[]) => insL.some((x) => x.engrave === true);
  // ออเดอร์รอจ่าย (ลูกค้ายังไม่จ่าย/ยังไม่ยืนยันซื้อ) ไม่ใช่งาน — ซ่อน · คำสั่งที่ผูกไว้ไม่โผล่เป็นแถวลอย (orphans ยังเทียบ allOrders เดิม)
  let rows = allOrders.filter((o) => !orderAwaitingPayment(str(o.platform_status))).map((o) => {
    const info = orderInfo(o, lk);
    const auto = classifyNote(info.note);
    const its = (items.get(info.id) ?? []).map((r) => { const pid = parentOf(r); return { sku_code: str(r.sku_code), name: str(r.name), qty: Number(r.qty) || 1, parent_id: pid, parent_code: pid ? parentInfo.get(pid)?.code ?? null : null }; });
    const eg = engraveOfOrder({ items: its, modes, note: info.note, noteEngrave: auto.engrave, status: info.status, maps });
    const kindAuto = { card: auto.card, engrave: eg.engrave };
    const k = kinds.get(info.id)?.[0];
    const kind = k ? { card: k.card === true, engrave: k.engrave === true } : kindAuto;
    const parents = [...new Map(eg.items.filter((i) => i.parent_id).map((i) => [i.parent_id as string, { id: i.parent_id as string, code: i.parent_code, mode: i.mode }])).values()];
    const insList = ins.get(info.id) ?? [];
    const cardList = cards.get(info.id) ?? [];
    const wraps = specialWrapCodes(its.map((i) => i.sku_code), wrapCodes);
    const gift = String(o.ls_gift) === "true";   // ลูกค้าติ๊ก "เป็นของขวัญ" ในร้าน (LINE)
    // ข้อความลูกค้ามีตัวที่เครื่องสลักทำไม่ได้ (แบบ A + ข้อ 1-4 · 2026-12-22) — เตือนตั้งแต่ก่อนสร้างคำสั่ง/ก่อนพิมพ์
    const engIns = insList.filter((x) => x.engrave === true);
    const noteCheck = (kind.engrave || engIns.length) ? noteEngraveCheck(info.note, engIns.map((x) => str(x.engrave_text)), specials) : null;
    const isClosed = closedOf(info.status, info.packed_at, info.wh_flag);
    // นับ "รอลูกค้าตอบ" = ชื่อในคำสั่งสลักไม่ได้ · หรือยังไม่มีชื่อในคำสั่ง แต่ข้อความลูกค้ามีตัวสลักไม่ได้ (ข้อ 4)
    const noteAsk = !!noteCheck && !noteCheck.fixed && !engIns.some((x) => str(x.engrave_text));
    return {
      ...info, special_wrap: wraps, gift, kind: { ...kind, card: kind.card || wraps.length > 0 || (gift && !k) || hasCardWork(insList, cardList), engrave: kind.engrave || hasEngraveWork(insList), chat: insList.some((x) => x.via_chat === true) }, kind_auto: kindAuto, overridden: !!k, cards: cardList, instructions: insList,
      engrave: { sources: eg.sources, items: eg.items.filter((i) => i.engrave), needs_name: kind.engrave && eg.needsName && !insList.some((x) => x.engrave === true && str(x.engrave_text)) && !isClosed, ask: (askOf(insList) || noteAsk) && !isClosed, note_check: noteCheck },
      parents,
      chat_ready: !!(info.platform_code && (CHAT_CHANNELS as readonly string[]).includes(info.platform_code) && chatAdapter(info.platform_code as ChatChannel)),
      ...workOf(insList, cardList, info.status, info.packed_at, info.wh_flag),
      not_special: notSpecial.has(info.id),
    };
  }).filter((r) => r.note || r.gift || r.kind.engrave || r.instructions.length || r.special_wrap.length);
  // คำสั่งที่ไม่ผูกออเดอร์ในศูนย์ (พิมพ์เลขเอง/จากแชท) = แถวของตัวเอง
  const orphans = ((periodIns ?? []) as Row[]).filter((x) => !x.platform_order_id || !allOrders.some((o) => String(o.id) === String(x.platform_order_id)));
  rows = [...rows, ...orphans.map((x) => ({
    id: `ins:${x.id}`, order_no: str(x.order_no), customer_name: str(x.customer_name), status: null, ordered_at: str(x.created_at), ship_by_at: null, packed_at: null,
    platform: str(x.platform), platform_code: null, brand_id: null, brand_name: null, note: null, special_wrap: [] as string[], gift: false,
    kind: { card: hasCardWork([x], []), engrave: x.engrave === true, chat: x.via_chat === true }, kind_auto: { card: false, engrave: x.engrave === true }, overridden: false,
    cards: [] as Row[], instructions: [x],
    engrave: { sources: [] as string[], items: [] as Row[], needs_name: false, ask: askOf([x]) }, parents: [] as Row[], chat_ready: false,
    ...workOf([x], [], null), not_special: false,
  }))] as typeof rows;
  // สถานะ 5 ขั้น + ช่องที่ยังขาด (สเปก 6 ธ.ค. 1.2-1.3) — คิดที่เดียว (lib/order-ops-stage) ใช้ทั้งการ์ด/ป้าย/ลิ้นชัก
  rows = rows.map((r) => {
    const missing = [...new Set([...(r.engrave.needs_name && r.work !== "none" ? ["ชื่อที่จะสลัก"] : []), ...r.instructions.flatMap((x) => instructionMissing(x as StageIns, boxOf, specials))])];
    return { ...r, missing, stage: stageOf({ work: r.work as "none" | "todo" | "done", closed: r.closed, print: r.print, missing }) as InsStage | null };
  }) as typeof rows;
  // ต้องส่งภายในพรุ่งนี้ (เวลาไทย) หรือเลยกำหนด · แพ็กแล้วแต่งานพิเศษยังไม่เสร็จ (ข้อ 3-4) — กฎกลาง lib/order-ops-stage (หน้าจอใช้ตัวเดียวกันตอนคัดเอง)
  const chk = noteRowChecks();
  const live = rows.filter((r) => !r.not_special);
  const counts = {
    design_open: looseRes.count ?? 0,
    // สถานะงาน (การ์ดตัวเลข · ข้อ 4) — ไม่นับออเดอร์ที่ส่งแล้ว/ยกเลิก ในงานค้าง
    no_ins: live.filter((r) => r.work === "none" && chk.open(r)).length,
    ins_todo: live.filter((r) => r.work === "todo").length,
    print_todo: live.filter((r) => r.print.state === "todo" && chk.open(r)).length,
    done_today: live.filter(chk.doneToday).length,
    chat: live.filter((r) => r.kind.chat).length,
    card: live.filter((r) => r.kind.card).length,
    card_todo: live.filter((r) => r.kind.card && !r.cards.some((c) => c.printed_at || c.hand_written_at)).length,
    engrave: live.filter((r) => r.kind.engrave).length,
    engrave_missing: live.filter((r) => r.engrave.needs_name).length,
    engrave_ask: live.filter((r) => !!(r.engrave as { ask?: boolean }).ask).length,
    // ยังไม่ส่งไปคำสั่งสลัก (ไม่นับที่แพ็ก/ส่งแล้ว/ยกเลิก) — ตัวเลขบนปุ่มส่วน "งานเข้า"
    engrave_todo: live.filter((r) => r.kind.engrave && !r.instructions.some((i) => i.engrave) && !r.closed).length,
    other: live.filter((r) => r.note && !r.kind.card && !r.kind.engrave).length,
    all: live.length,
    due_soon: live.filter(chk.dueSoon).length,
    packed_undone: live.filter(chk.packedUndone).length,
    /** สวิตช์ตัดที่แพ็ก (1 = เปิด) — หน้าจอใช้เปลี่ยนชื่อการ์ดเป็น "แพ็ก/ส่งแล้ว ยังไม่ปิดงาน" */
    cut_packed: cutAtPacked ? 1 : 0,
    hidden: rows.length - live.length,
    ...Object.fromEntries(Object.entries(countStages(live as unknown as { stage: InsStage | null }[])).map(([k, v]) => [`stage_${k}`, v])),
    open: (live as unknown as { stage: InsStage | null }[]).filter((r) => r.stage && r.stage !== "done").length,
  };
  if (sp.get("counts") === "1") return { counts, days };
  // ต้องส่งก่อน ขึ้นก่อน (ข้อ 5) — ไม่มีกำหนดส่ง/ส่งแล้ว ต่อท้าย เรียงใหม่สุดก่อน
  const shipKey = (r: (typeof rows)[number]) => (r.ship_by_at && !r.closed && r.status !== "shipped" ? r.ship_by_at : "9999");
  rows.sort((a, b) => shipKey(a).localeCompare(shipKey(b)) || String(b.ordered_at ?? "").localeCompare(String(a.ordered_at ?? "")));
  // รุ่นที่ชื่อมีคำว่า "สลัก" แต่ยังไม่ได้ตั้ง "สินค้าสลักชื่อ" — แค่แนะนำ ไม่ตั้งให้เอง
  const suggest = ((suggestRes.data ?? []) as Row[]).map((r) => ({ id: String(r.id), code: str(r.code), name: str(r.name_th) }));
  // full=1 → ทุกแถว (รวมที่ซ่อน · แต่ละแถวมี not_special) หน้าจอคัดเองด้วย filterNoteRows
  if (full) return { rows, counts, days, suggest, full: true };
  // กรองสถานะงาน (state) + ชนิด (kind) — tab เดิมยังใช้ได้
  rows = filterNoteRows(rows, state, kindF ?? "");
  const qq = cleanQ(sp.get("q") ?? "").toLowerCase();
  if (qq) rows = rows.filter((r) => `${r.order_no ?? ""} ${r.note ?? ""} ${r.customer_name ?? ""}`.toLowerCase().includes(qq));
  return { rows, counts, days, suggest };
}

// ───────────────────────── POST ─────────────────────────

const AI_SYSTEM = `คุณช่วยร้านเขียนข้อความบนการ์ดของขวัญที่ลูกค้าขอ
- อ่านหมายเหตุลูกค้า + ข้อความร่าง แล้วเสนอข้อความบนการ์ด 3 แบบ สั้น อบอุ่น อ่านง่าย (ไม่เกิน 3 บรรทัด / 120 ตัวอักษร ต่อแบบ)
- ถ้าลูกค้าเขียนข้อความมาเองชัดเจน ให้แบบแรกคงข้อความเดิม (แก้แค่คำผิด/เว้นวรรค) ห้ามแต่งเพิ่มเนื้อหาที่ลูกค้าไม่ได้ขอ
- ภาษา: ตามที่ลูกค้าใช้ ถ้าลูกค้าเขียนอังกฤษให้มีอังกฤษ · ถ้าไม่ชัด ให้มีทั้งไทยและอังกฤษ
- ห้ามใส่ชื่อร้าน ราคา โปรโมชัน หรือข้อมูลส่วนตัวที่ไม่มีในหมายเหตุ
ตอบ JSON เท่านั้น: {"options":["...","...","..."]}`;

export async function POST(request: Request): Promise<NextResponse> {
  let body: Row;
  try { body = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();

  if (action === "template_save" || action === "template_copy") {
    const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
    const me = await whoAmI(request, admin);
    let doc: CardDoc, name: string, brandId: string | null, group: string | null;
    if (action === "template_copy") {
      const from = String(body.from ?? "");
      const src = isBuiltinId(from) ? builtinTemplates().find((x) => x.id === from)
        : uuidRe.test(from) ? (await admin.from("gift_card_templates").select("name, doc, brand_id, group_name").eq("id", from).maybeSingle()).data as Row | null : null;
      if (!src) return bad("ไม่พบแม่แบบต้นฉบับ", 404);
      doc = cleanDoc((src as Row).doc); name = `${String((src as Row).name)} (สำเนา)`.slice(0, 80); brandId = str((src as Row).brand_id);
      group = str((src as Row).group_name) ?? str((src as Row).group);
    } else {
      doc = cleanDoc(body.doc);
      name = String(body.name ?? "").trim().slice(0, 80);
      if (!name) return bad("ตั้งชื่อแม่แบบก่อน");
      brandId = body.brand_id && uuidRe.test(String(body.brand_id)) ? String(body.brand_id) : null;
      group = typeof body.group_name === "string" && body.group_name.trim() ? body.group_name.trim().slice(0, 60) : null;
    }
    const isDefault = body.is_default === true;
    const id = action === "template_save" && body.id && uuidRe.test(String(body.id)) ? String(body.id) : null;
    // แก้แม่แบบในตัว = เก็บเป็นฉบับแก้ (replaces_builtin) · ในตัวตัวนั้นซ่อน · ลบฉบับแก้ = คืนค่าเดิม
    const replaces = action === "template_save" && !id && isBuiltinId(String(body.replaces_builtin ?? "")) && builtinTemplates().some((b) => b.id === body.replaces_builtin) ? String(body.replaces_builtin) : null;
    if (replaces) {
      const { data: dup } = await admin.from("gift_card_templates").select("id").eq("replaces_builtin", replaces).is("deleted_at", null).limit(1);
      if (dup?.length) return bad("แม่แบบในตัวนี้ถูกแก้ไว้แล้ว — เปิดฉบับที่แก้จากหน้าตั้งค่า", 409);
    }
    const patch: Row = { name, brand_id: brandId, doc, is_default: isDefault, group_name: group, updated_by_name: me.name, updated_at: new Date().toISOString() };
    if ("is_special" in body) patch.is_special = specialOf(body.is_special);
    if (isDefault) {   // หลักได้ใบเดียวต่อแบรนด์ (ไม่มีแบรนด์ = หลักทั่วไป)
      let q = admin.from("gift_card_templates").update({ is_default: false }).eq("is_default", true).is("deleted_at", null);
      q = brandId ? q.eq("brand_id", brandId) : q.is("brand_id", null);
      if (id) q = q.neq("id", id);
      await q;
    }
    if (id) {
      const { data: before } = await admin.from("gift_card_templates").select("name, brand_id, is_default, is_special, doc").eq("id", id).maybeSingle();
      if (!before) return bad("ไม่พบแม่แบบ", 404);
      const { error } = await admin.from("gift_card_templates").update(patch).eq("id", id);
      if (error) return bad("บันทึกแม่แบบไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
      await writeAudit(admin, { action: "update", entityType: "gift_card_templates", entityId: id, actorId: me.id, actorName: me.name, metadata: { name, ...auditChangeMeta(before as Row, patch, { opaque: ["doc"] }) } });
      return NextResponse.json({ ok: true, id });
    }
    // ใหม่ = ต่อท้ายกลุ่ม
    const { data: last } = await admin.from("gift_card_templates").select("sort_order").is("deleted_at", null).order("sort_order", { ascending: false }).limit(1);
    const nextOrder = (Number((last?.[0] as Row | undefined)?.sort_order) || 0) + 10;
    const { data, error } = await admin.from("gift_card_templates").insert({ ...patch, sort_order: nextOrder, replaces_builtin: replaces, created_by: me.id, created_by_name: me.name }).select("id").single();
    if (error || !data) return bad("บันทึกแม่แบบไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "create", entityType: "gift_card_templates", entityId: String(data.id), actorId: me.id, actorName: me.name, metadata: { name, group, from: action === "template_copy" ? body.from : undefined, replaces_builtin: replaces ?? undefined } });
    return NextResponse.json({ ok: true, id: data.id });
  }

  // ติ๊ก/เอาติ๊ก "การ์ดพิเศษ" จากรายการแม่แบบ (รอบ 5 ข้อ 3) — แม่แบบในตัวต้องกด "แก้" แล้วติ๊กในหน้าแก้ (บันทึกเป็นฉบับแก้)
  if (action === "template_special") {
    const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
    const me = await whoAmI(request, admin);
    const id = String(body.id ?? "");
    if (!uuidRe.test(id)) return bad("แม่แบบในตัว: กด \"แก้\" แล้วติ๊กการ์ดพิเศษในหน้าแก้");
    const { data: before } = await admin.from("gift_card_templates").select("name, is_special").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!before) return bad("ไม่พบแม่แบบ", 404);
    const value = specialOf(body.value);
    const { error } = await admin.from("gift_card_templates").update({ is_special: value, updated_by_name: me.name, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "update", entityType: "gift_card_templates", entityId: id, actorId: me.id, actorName: me.name, metadata: { name: (before as Row).name, ...auditChangeMeta(before as Row, { is_special: value }) } });
    return NextResponse.json({ ok: true, before: specialOf((before as Row).is_special) });
  }

  // จัดลำดับ/ย้ายกลุ่ม (ข้อ 2) — ids = ลำดับใหม่ทั้งกลุ่ม (ของที่ออกแบบเองเท่านั้น) · ย้อนกลับ = ส่งลำดับเดิมกลับมา
  if (action === "template_order") {
    const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
    const me = await whoAmI(request, admin);
    // แม่แบบในตัวเลื่อน/ย้ายกลุ่มได้เลย (สเปก 1.8) → สร้างฉบับแทนให้ก่อน · map = id ในตัว → id ใหม่ (หน้าจอใช้ทำ "ย้อนกลับ")
    const map: Record<string, string> = {};
    const raw = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 200);
    for (const x of raw) if (isBuiltinId(x) && !map[x]) { const nid = await materializeBuiltin(admin, me, x); if (nid) map[x] = nid; }
    const ids = raw.map((x: string) => map[x] ?? x).filter((x: string) => uuidRe.test(x));
    const group = typeof body.group === "string" && body.group.trim() && body.group.trim() !== "ไม่มีกลุ่ม" ? body.group.trim().slice(0, 60) : null;
    if (!ids.length) return bad("ไม่มีแม่แบบที่จะจัดลำดับ");
    const { data: before } = await admin.from("gift_card_templates").select("id, name, group_name, sort_order").in("id", ids);
    const base = Number(body.base) || 0;
    for (let i = 0; i < ids.length; i++) await admin.from("gift_card_templates").update({ group_name: group, sort_order: base + (i + 1) * 10 }).eq("id", ids[i]);
    await writeAudit(admin, { action: "template_order", entityType: "gift_card_templates", entityId: ids[0], actorId: me.id, actorName: me.name, metadata: { group, before } });
    return NextResponse.json({ ok: true, before, map });
  }
  // คืนค่าเดิม (แม่แบบในตัวที่แก้แล้ว) — ฉบับแก้ลงถังขยะ (เลิกแทนในตัว) → ในตัวกลับมา · ย้อนได้ = template_unreset
  if (action === "template_reset_builtin" || action === "template_unreset") {
    const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
    const me = await whoAmI(request, admin);
    const id = String(body.id ?? "");
    if (!uuidRe.test(id)) return bad("ไม่พบแม่แบบ", 404);
    const { data: before } = await admin.from("gift_card_templates").select("name, replaces_builtin, deleted_at").eq("id", id).maybeSingle();
    if (!before) return bad("ไม่พบแม่แบบ", 404);
    const builtin = action === "template_unreset" ? String(body.builtin ?? "") : str((before as Row).replaces_builtin);
    if (!builtin || !isBuiltinId(builtin)) return bad("แม่แบบนี้ไม่ได้แก้จากแม่แบบในตัว");
    const patch = action === "template_reset_builtin" ? { replaces_builtin: null, deleted_at: new Date().toISOString() } : { replaces_builtin: builtin, deleted_at: null };
    const { error } = await admin.from("gift_card_templates").update(patch).eq("id", id);
    if (error) return bad("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: action === "template_reset_builtin" ? "reset_builtin" : "undo_reset_builtin", entityType: "gift_card_templates", entityId: id, actorId: me.id, actorName: me.name, metadata: { name: (before as Row).name, ...auditChangeMeta(before as Row, patch) } });
    return NextResponse.json({ ok: true, builtin });
  }
  // เปลี่ยนชื่อกลุ่ม — ทุกแม่แบบในกลุ่ม (ในตัวที่ยังไม่แก้ ใช้ชื่อกลุ่มเดิมของระบบ)
  if (action === "template_group_rename") {
    const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
    const me = await whoAmI(request, admin);
    const from = String(body.from ?? "").trim(), to = String(body.to ?? "").trim().slice(0, 60);
    if (!from || !to) return bad("ตั้งชื่อกลุ่มใหม่ก่อน");
    const { data, error } = await admin.from("gift_card_templates").update({ group_name: to }).eq("group_name", from).is("deleted_at", null).select("id");
    if (error) return bad("เปลี่ยนชื่อกลุ่มไม่สำเร็จ", 500);
    await writeAudit(admin, { action: "template_group_rename", entityType: "gift_card_templates", entityId: String((data?.[0] as Row | undefined)?.id ?? "00000000-0000-0000-0000-000000000000"), actorId: me.id, actorName: me.name, metadata: { changes: { group_name: { from, to } }, count: data?.length ?? 0 } });
    return NextResponse.json({ ok: true, count: data?.length ?? 0 });
  }

  if (action === "ai") {
    const base = await apiCan(request, "order_ops.edit");
    if (!(await featureAccess("ai.gift_card", { request }, base))) return bad("คุณยังไม่ได้รับสิทธิ์ใช้ AI เขียนการ์ด — ขอสิทธิ์จากผู้ดูแลระบบ", 403);
    const note = String(body.note ?? "").slice(0, 800);
    const message = String(body.message ?? "").slice(0, 600);
    if (!note.trim() && !message.trim()) return bad("ยังไม่มีหมายเหตุหรือข้อความให้ AI เรียบเรียง");
    const brandId = body.brand_id && uuidRe.test(String(body.brand_id)) ? String(body.brand_id) : null;
    const brandCard = await brandProfileBlock(admin, brandId).catch(() => "");
    const ask = [`หมายเหตุลูกค้า: ${note || "(ไม่มี)"}`, `ข้อความร่างตอนนี้: ${message || "(ว่าง)"}`, brandCard ? `โทนแบรนด์ (ใช้แค่โทนภาษา):\n${brandCard}` : ""].filter(Boolean).join("\n");
    try {
      const out = await aiChat("ai.gift_card", AI_SYSTEM, [{ type: "text", text: ask }], 500, undefined, { request });
      const options = (Array.isArray(out.options) ? out.options : []).map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 3);
      if (!options.length) return bad("AI ตอบไม่ได้ ลองใหม่อีกครั้ง", 502);
      return NextResponse.json({ options });
    } catch (e) {
      return bad(e instanceof Error ? e.message : "AI ตอบไม่ได้ ลองใหม่อีกครั้ง", 502);
    }
  }

  const denied = await guardApi(request, "order_ops.edit"); if (denied) return denied;
  const me = await whoAmI(request, admin);
  const now = new Date().toISOString();

  if (action === "save_card") {
    const doc = cleanDoc(body.doc);
    const message = roleTexts(doc).message || doc.els.filter((e) => e.kind === "text").map((e) => e.text).join(" ").slice(0, 300) || null;
    const id = body.id && uuidRe.test(String(body.id)) ? String(body.id) : null;
    const templateId = body.template_id && uuidRe.test(String(body.template_id)) ? String(body.template_id) : null;
    const note = body.note === undefined ? undefined : str(String(body.note ?? "").trim().slice(0, 1000));
    if (id) {
      const { data: before } = await admin.from("order_gift_cards").select("doc, message, note, order_no, deleted_at").eq("id", id).maybeSingle();
      if (!before || (before as Row).deleted_at) return bad("ไม่พบการ์ด (อาจถูกลบไปแล้ว)", 404);
      const patch: Row = { doc, prev_doc: (before as Row).doc, message, updated_by_name: me.name, updated_at: now };
      if (note !== undefined) patch.note = note;
      if (body.order_no !== undefined) patch.order_no = str(String(body.order_no ?? "").trim().slice(0, 60));
      if (templateId) patch.template_id = templateId;
      const { error } = await admin.from("order_gift_cards").update(patch).eq("id", id);
      if (error) return bad("บันทึกการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
      await writeAudit(admin, { action: "update", entityType: "order_gift_cards", entityId: id, actorId: me.id, actorName: me.name, metadata: { order_no: (before as Row).order_no, ...auditChangeMeta(before as Row, { message, ...(note !== undefined ? { note } : {}), ...(patch.order_no !== undefined ? { order_no: patch.order_no } : {}), doc }, { opaque: ["doc"] }) } });
      return NextResponse.json({ ok: true, id });
    }
    // สร้างใหม่ — ผูกออเดอร์ (ถ้ามี) เก็บหมายเหตุลูกค้า ณ ตอนนั้นไว้ด้วย
    const poId = body.platform_order_id && uuidRe.test(String(body.platform_order_id)) ? String(body.platform_order_id) : null;
    let ins: Row = { order_no: str(String(body.order_no ?? "").trim().slice(0, 60)) };
    if (poId) {
      const { data: o } = await admin.from("platform_orders").select(ORDER_COLS).eq("id", poId).maybeSingle();
      if (!o) return bad("ไม่พบออเดอร์", 404);
      const lk = await lookups(admin, o.platform_id ? [String(o.platform_id)] : [], []);
      const info = orderInfo(o as Row, lk);
      ins = { platform_order_id: poId, order_no: info.order_no, platform: info.platform, brand_id: info.brand_id, customer_note: info.note };
    }
    const { data, error } = await admin.from("order_gift_cards").insert({ ...ins, template_id: templateId, doc, message, note: note ?? null, created_by: me.id, created_by_name: me.name, updated_by_name: me.name }).select("id").single();
    if (error || !data) return bad("บันทึกการ์ดไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "create", entityType: "order_gift_cards", entityId: String(data.id), actorId: me.id, actorName: me.name, metadata: { order_no: ins.order_no, message } });
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (action === "revert") {
    const id = String(body.id ?? "");
    if (!uuidRe.test(id)) return bad("ไม่พบการ์ด", 404);
    const { data: c } = await admin.from("order_gift_cards").select("doc, prev_doc, order_no").eq("id", id).maybeSingle();
    if (!c || !(c as Row).prev_doc) return bad("ไม่มีเวอร์ชันก่อนหน้าให้ย้อน");
    const doc = cleanDoc((c as Row).prev_doc);
    const { error } = await admin.from("order_gift_cards").update({ doc, prev_doc: (c as Row).doc, message: roleTexts(doc).message || null, updated_by_name: me.name, updated_at: now }).eq("id", id);
    if (error) return bad("ย้อนไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "revert", entityType: "order_gift_cards", entityId: id, actorId: me.id, actorName: me.name, metadata: { order_no: (c as Row).order_no, changed_detail: ["doc"] } });
    return NextResponse.json({ ok: true });
  }

  if (action === "printed" || action === "unprint") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => uuidRe.test(x)).slice(0, 200);
    if (!ids.length) return bad("ไม่ได้เลือกการ์ด");
    const { data: before } = await admin.from("order_gift_cards").select("id, order_no, print_count, printed_at").in("id", ids).is("deleted_at", null);
    const rows = (before ?? []) as Row[];
    for (const r of rows) {
      const patch = action === "printed"
        ? { printed_at: now, printed_by_name: me.name, print_count: Number(r.print_count ?? 0) + 1 }
        : { printed_at: null, printed_by_name: null };
      await admin.from("order_gift_cards").update(patch).eq("id", String(r.id));
    }
    await writeAuditMany(admin, rows.map((r) => ({ action: action === "printed" ? "print" : "unprint", entityType: "order_gift_cards", entityId: String(r.id), actorId: me.id, actorName: me.name, metadata: { order_no: r.order_no, changes: [{ field: "printed_at", old: r.printed_at ?? null, new: action === "printed" ? now : null }] } })));
    return NextResponse.json({ ok: true, count: rows.length });
  }

  if (action === "written") {
    const id = String(body.id ?? "");
    if (!uuidRe.test(id)) return bad("ไม่พบการ์ด", 404);
    const on = body.on === true;
    const { data: before } = await admin.from("order_gift_cards").select("order_no, hand_written_at").eq("id", id).maybeSingle();
    if (!before) return bad("ไม่พบการ์ด", 404);
    const patch = on ? { hand_written_at: now, hand_written_by_name: me.name } : { hand_written_at: null, hand_written_by_name: null };
    await admin.from("order_gift_cards").update(patch).eq("id", id);
    await writeAudit(admin, { action: on ? "hand_written" : "hand_written_undo", entityType: "order_gift_cards", entityId: id, actorId: me.id, actorName: me.name, metadata: { order_no: (before as Row).order_no, changes: [{ field: "hand_written_at", old: (before as Row).hand_written_at ?? null, new: patch.hand_written_at }] } });
    return NextResponse.json({ ok: true });
  }

  if (action === "not_special") {
    const ids = (Array.isArray(body.order_ids) ? body.order_ids : []).map(String).filter((x: string) => uuidRe.test(x)).slice(0, 500);
    if (!ids.length) return bad("ไม่มีออเดอร์ที่เลือก (คำสั่งที่ไม่ผูกศูนย์ออเดอร์ซ่อนไม่ได้)");
    const on = body.value !== false;
    if (on) {
      const { error } = await admin.from("order_not_special").upsert(ids.map((id: string) => ({ platform_order_id: id, created_by: me.id, created_by_name: me.name })), { onConflict: "platform_order_id" });
      if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    } else {
      const { error } = await admin.from("order_not_special").delete().in("platform_order_id", ids);
      if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    }
    await writeAuditMany(admin, ids.map((id: string) => ({ action: on ? "not_special" : "not_special_undo", entityType: "order_not_special", entityId: id, actorId: me.id, actorName: me.name, metadata: { changes: [{ field: "not_special", old: !on, new: on }] } })));
    return NextResponse.json({ ok: true, count: ids.length });
  }

  if (action === "kind") {
    const poId = String(body.order_id ?? "");
    if (!uuidRe.test(poId)) return bad("ไม่พบออเดอร์", 404);
    const { data: before } = await admin.from("order_note_kinds").select("card, engrave").eq("platform_order_id", poId).maybeSingle();
    if (body.reset === true) {
      await admin.from("order_note_kinds").delete().eq("platform_order_id", poId);
      await writeAudit(admin, { action: "note_kind_reset", entityType: "order_note_kinds", entityId: poId, actorId: me.id, actorName: me.name, metadata: { before } });
      return NextResponse.json({ ok: true });
    }
    const next = { card: body.card === true, engrave: body.engrave === true };
    const { error } = await admin.from("order_note_kinds").upsert({ platform_order_id: poId, ...next, updated_by_name: me.name, updated_at: now });
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "note_kind", entityType: "order_note_kinds", entityId: poId, actorId: me.id, actorName: me.name, metadata: { ...auditChangeMeta((before as Row | null) ?? { card: null, engrave: null }, next) } });
    return NextResponse.json({ ok: true });
  }

  // ตั้ง "สินค้าสลักชื่อ" ของรุ่น (ช่องเดียวกับ Parent SKU › รายละเอียด Platform) — ผู้จัดการเท่านั้น · mode null = ล้างค่า (ใช้ย้อนกลับ)
  if (action === "engrave_mode") {
    if (!(await apiCan(request, "order_ops.manage"))) return bad("ตั้งสินค้าสลักชื่อต้องมีสิทธิ์จัดการงานหลังขาย (order_ops.manage)", 403);
    const pid = String(body.parent_id ?? "");
    if (!uuidRe.test(pid)) return bad("ไม่พบรุ่นสินค้า", 404);
    const mode = body.mode == null ? null : isEngraveMode(body.mode) ? body.mode : undefined;
    if (mode === undefined) return bad("ค่าสินค้าสลักชื่อไม่ถูกต้อง");
    const { data: before } = await admin.from("parent_skus_v2").select("code, engrave_mode").eq("id", pid).maybeSingle();
    if (!before) return bad("ไม่พบรุ่นสินค้า", 404);
    const { error } = await admin.from("parent_skus_v2").update({ engrave_mode: mode }).eq("id", pid);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await writeAudit(admin, { action: "update", entityType: "parent_skus_v2", entityId: pid, actorId: me.id, actorName: me.name,
      metadata: { name: str((before as Row).code), via: "order-gift-cards", label: mode ? ENGRAVE_MODE_LABEL[mode] : "ล้างค่า", ...auditChangeMeta({ engrave_mode: (before as Row).engrave_mode ?? null }, { engrave_mode: mode }) } });
    return NextResponse.json({ ok: true, before: (before as Row).engrave_mode ?? null });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}

// ───────────────────────── DELETE (ถังขยะ) ─────────────────────────

const DEL_TABLE = { card: "order_gift_cards", template: "gift_card_templates", font: "gift_card_fonts" } as const;

export async function DELETE(request: Request): Promise<NextResponse> {
  let body: Row;
  try { body = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const kind = String(body.kind ?? "card") as keyof typeof DEL_TABLE;
  if (!(kind in DEL_TABLE)) return bad("ไม่รู้จักชนิดที่จะลบ");
  const denied = await guardApi(request, kind === "card" ? "order_ops.delete" : "order_ops.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const restore = body.restore === true;
  // ลบแม่แบบในตัวได้ (สเปก 1.8) → สร้างฉบับแทนแล้วย้ายลงถังขยะ (ในตัวซ่อน · กู้คืนจากถังขยะได้เสมอ)
  const rawIds = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 200);
  const mapped: string[] = [];
  for (const x of rawIds) {
    if (kind === "template" && !restore && isBuiltinId(x)) { const nid = await materializeBuiltin(admin, me, x); if (nid) mapped.push(nid); }
    else mapped.push(x);
  }
  const ids = mapped.filter((x) => uuidRe.test(x));
  if (!ids.length) return bad("ไม่ได้เลือกรายการ");
  const table = DEL_TABLE[kind];
  const label = kind === "card" ? "order_no" : "name";
  const { data: rows } = await admin.from(table).select(`id, ${label}, deleted_at`).in("id", ids);
  const target = ((rows ?? []) as unknown as Row[]).filter((r) => (restore ? r.deleted_at : !r.deleted_at));
  if (!target.length) return NextResponse.json({ ok: true, count: 0 });
  const at = restore ? null : new Date().toISOString();
  const { error } = await admin.from(table).update({ deleted_at: at }).in("id", target.map((r) => String(r.id)));
  if (error) return bad("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAuditMany(admin, target.map((r) => ({ action: restore ? "restore" : "delete", entityType: table, entityId: String(r.id), actorId: me.id, actorName: me.name, metadata: { [label]: r[label], changes: [{ field: "deleted_at", old: r.deleted_at ?? null, new: at }] } })));
  return NextResponse.json({ ok: true, count: target.length, ids: target.map((r) => String(r.id)) });
}
