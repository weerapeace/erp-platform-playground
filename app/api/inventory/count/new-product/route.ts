/**
 * /api/inventory/count/new-product — ตัวช่วยฟอร์ม "สินค้าใหม่" ในหน้านับสต๊อก (session 2 · spec ข้อ 2-3 + ภาคผนวก C)
 *
 * POST { op, ... }
 *   check_code     { code, exclude_new_item_id? }   → รหัสซ้ำ SKU จริง / ซ้ำสินค้าใหม่ที่จองรหัสไว้
 *   suggest_code   { type_id, exclude_new_item_id? } → รหัสถัดไปตามรหัสนำหน้าของประเภท (ตั้งได้ในตัวจัดการประเภท)
 *   dup            { type_id, color, size_l.., inner_w.., name?, exclude_new_item_id? } → สินค้าที่หน้าตาเหมือนกัน (ข้อ 9)
 *   copy           { sku_id }                        → ข้อมูลจาก SKU เดิม ไว้คัดลอกมาแก้ (ข้อ 10)
 *   price_history  { sku_id?, supplier_id? }         → ประวัติราคาซื้อ (ต้องเห็นต้นทุนได้)
 *   get_settings / set_settings { name_pattern }     → รูปแบบชื่ออัตโนมัติ (ตั้งได้ · สิทธิ์จัดการตัวเลือก)
 *   voice_parse    { text, options }                 → AI แยกคำพูดลงช่อง (ปิดได้ที่ศูนย์ AI · ปิด = หน้าเว็บใช้ตัวแยกฟรีแทน)
 *   approve        { new_item_id }                   → อนุมัติ: สร้าง SKU จริง + แท็ก + ร้าน/ราคา + รูป + ย้ายผลนับ (ข้อ 1) + ทำลายนิ้วมือรูป (สแกนจากรูปจำได้) · รอบทดลองนับ = ห้าม
 *   photo_match    { image_key }                     → หาสินค้าเดิมที่หน้าตาเหมือนรูปนี้ (image-embeddings · ~0.005 บาท) → { ready, indexed, rows }
 *   list_pending   { }                               → สินค้าใหม่รอตรวจทุกรอบ (หน้ารอรูป/ฝ่ายถ่ายรูป) + จำนวนที่นับ + ช่องเก็บ
 *   photo_send     { ids[], mode: new|existing|none|undecided, task_id? } → ส่งฝ่ายถ่ายรูป (งาน /tasks) หรือไม่ส่ง (สต๊อกอย่างเดียว) · lib/stock-count-photo-task-server
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditId, auditDiff } from "@/lib/audit";
import { aiChat } from "@/lib/paid-services-server";
import { embedR2Image, imageSearchReady, IMAGE_EMBED_MODEL, toPgVector } from "@/lib/image-embed-server";
import { setNewItemsPhotoSend, syncNewItemPhotoSubtask, type PhotoSendMode } from "@/lib/stock-count-photo-task-server";
import {
  DEFAULT_NAME_PATTERN, NAME_PARTS, dataToDraft, dataToSkuColumns, draftToData, normCode, suggestNextCode,
  type NamePart, type NpDraft,
} from "@/lib/count-new-product";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
const SETTINGS_KEY = "count_new_product_settings";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const numOrNull = (v: unknown) => { if (v === "" || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

/** รอบทดลองนับ (โหมดทดลอง — อีก session ทำ) · รองรับชื่อช่องที่อาจใช้ ไม่มีช่อง = ไม่ใช่รอบทดลอง */
function isTrialCount(c: Record<string, unknown>): boolean {
  return c.is_trial === true || c.trial === true || c.mode === "trial" || c.kind === "trial";
}

async function actorOf(request: NextRequest) {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    return { id: user?.id ?? null, email: user?.email ?? null, name: (user?.user_metadata?.name as string | undefined) ?? user?.email ?? null };
  } catch { return { id: null, email: null, name: null }; }
}

/** รหัสที่สินค้าใหม่ (ยังรอตรวจ) จองไว้ */
async function reservedCodes(admin: Admin, like: string | null, excludeId: string | null) {
  let q = admin.from("erp_stock_count_new_items").select("id, temp_code, name, data").eq("status", "pending").is("deleted_at", null);
  if (like) q = q.ilike("data->>sku_code", `${like}%`);
  const { data } = await q.limit(1000);
  return ((data ?? []) as { id: string; temp_code: string; name: string | null; data: Record<string, unknown> }[])
    .filter((r) => r.id !== excludeId && str(r.data?.sku_code))
    .map((r) => ({ id: r.id, temp_code: r.temp_code, name: r.name, code: normCode(str(r.data.sku_code)) }));
}

async function loadSettings(admin: Admin): Promise<{ name_pattern: NamePart[] }> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", SETTINGS_KEY).maybeSingle();
  const raw = ((data as { sval?: { name_pattern?: unknown } } | null)?.sval?.name_pattern);
  const valid = new Set(NAME_PARTS.map((p) => p.key));
  const pat = Array.isArray(raw) ? (raw.filter((k) => valid.has(k as NamePart)) as NamePart[]) : [];
  return { name_pattern: pat.length ? pat : DEFAULT_NAME_PATTERN };
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const op = str(body.op);
  const admin = supabaseAdmin();
  const exclude = UUID.test(str(body.exclude_new_item_id)) ? str(body.exclude_new_item_id) : null;

  // ── อ่านอย่างเดียว: คนนับทุกคน (stock.view) ──
  if (op === "check_code") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const code = normCode(str(body.code));
    if (!code) return NextResponse.json({ code, sku: null, reserved: null });
    const { data: sku } = await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key, is_active")
      .or(`code.ilike.${code.replace(/[,()]/g, "")},barcode.ilike.${code.replace(/[,()]/g, "")}`).limit(1).maybeSingle();
    const reserved = (await reservedCodes(admin, code, exclude)).find((r) => r.code === code) ?? null;
    return NextResponse.json({ code, sku: sku ?? null, reserved });
  }

  if (op === "suggest_code") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const typeId = str(body.type_id);
    if (!UUID.test(typeId)) return NextResponse.json({ prefix: null, code: null });
    const { data: fam } = await admin.from("product_families").select("code_prefix, name").eq("id", typeId).maybeSingle();
    const prefix = normCode(str((fam as { code_prefix?: string } | null)?.code_prefix));
    if (!prefix) return NextResponse.json({ prefix: null, code: null, type_name: (fam as { name?: string } | null)?.name ?? null });
    const { data: rows } = await admin.from("skus_v2").select("code").ilike("code", `${prefix}%`).limit(5000);
    const codes = [...((rows ?? []) as { code: string }[]).map((r) => r.code), ...(await reservedCodes(admin, prefix, exclude)).map((r) => r.code)];
    return NextResponse.json({ prefix, code: suggestNextCode(prefix, codes) });
  }

  if (op === "dup") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const typeId = UUID.test(str(body.type_id)) ? str(body.type_id) : null;
    const color = str(body.color);
    const dims = { size_w: numOrNull(body.size_l), size_h: numOrNull(body.size_h), size_t: numOrNull(body.size_t), inner_w: numOrNull(body.inner_w), inner_h: numOrNull(body.inner_h) };
    const hasDim = Object.values(dims).some((v) => v != null);
    const name = str(body.name);
    // ต้องมี "ประเภท" + อย่างน้อยสี/ขนาด หรือมีชื่อเต็ม → ไม่งั้นเจอเยอะเกินจนไม่มีประโยชน์
    if (!(typeId && (color || hasDim)) && name.length < 4) return NextResponse.json({ skus: [], new_items: [] });

    let q = admin.from("skus_v2").select("id, code, name_th, color, color_th, size_w, size_h, size_t, inner_w, inner_h, cover_image_r2_key").eq("is_active", true);
    if (typeId && (color || hasDim)) {
      if (color) q = q.or(`color.ilike.${color.replace(/[,()]/g, "")},color_th.ilike.${color.replace(/[,()]/g, "")}`);
      for (const [k, v] of Object.entries(dims)) if (v != null) q = q.eq(k, v);
    } else q = q.ilike("name_th", name.replace(/[%_]/g, ""));
    const { data: cands } = await q.limit(300);
    let skus = (cands ?? []) as Record<string, unknown>[];
    if (typeId && skus.length) {
      const { data: links } = await admin.from("skus_v2_product_family_m2m").select("src_id").eq("tgt_id", typeId).in("src_id", skus.map((s) => String(s.id)));
      const ok = new Set(((links ?? []) as { src_id: string }[]).map((l) => l.src_id));
      skus = skus.filter((s) => ok.has(String(s.id)));
    }
    // สินค้าใหม่ที่ยังรอตรวจ (นับซ้ำคนละช่อง/คนละคน)
    const { data: pend } = await admin.from("erp_stock_count_new_items").select("id, temp_code, name, data, count_id").eq("status", "pending").is("deleted_at", null).limit(1000);
    const newItems = ((pend ?? []) as { id: string; temp_code: string; name: string | null; data: Record<string, unknown>; count_id: string | null }[]).filter((r) => {
      if (r.id === exclude) return false;
      const d = r.data ?? {};
      if (typeId && (color || hasDim)) {
        if (str(d.type_id) !== typeId) return false;
        if (color && str(d.color).toLowerCase() !== color.toLowerCase()) return false;
        const map: Record<string, unknown> = { size_w: d.size_l, size_h: d.size_h, size_t: d.size_t, inner_w: d.inner_w, inner_h: d.inner_h };
        return Object.entries(dims).every(([k, v]) => v == null || numOrNull(map[k]) === v);
      }
      return !!name && (r.name ?? "").trim().toLowerCase() === name.toLowerCase();
    }).map((r) => ({ id: r.id, temp_code: r.temp_code, name: r.name, count_id: r.count_id }));
    return NextResponse.json({ skus: skus.slice(0, 20), new_items: newItems.slice(0, 20) });
  }

  if (op === "copy") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const skuId = str(body.sku_id);
    if (!UUID.test(skuId)) return bad("เลือกสินค้าต้นแบบก่อน");
    const { data: s } = await admin.from("skus_v2").select("id, code, name_th, color, color_th, uom_id, size_w, size_h, size_t, size_unit, inner_w, inner_h, weight_g, item_condition, purchase_description, list_price, rmb_cost, standard_price, seller_partner_id, supplier_sku_code, purchase_link, sale_ok, note, parent_sku_id").eq("id", skuId).maybeSingle();
    if (!s) return bad("ไม่พบสินค้าต้นแบบ", 404);
    const r = s as Record<string, unknown>;
    const [{ data: links }, { data: si }, { data: par }] = await Promise.all([
      admin.from("skus_v2_product_family_m2m").select("tgt_id").eq("src_id", skuId),
      admin.from("supplier_items").select("supplier_partner_id, price, currency, supplier_sku, purchase_link, partner:supplier_partner_id(display_name, name_th)").eq("item_sku_id", skuId).eq("is_default", true).maybeSingle(),
      r.parent_sku_id ? admin.from("parent_skus_v2").select("id, code, name_th, size_length_cm, size_height_cm, size_thickness_cm").eq("id", String(r.parent_sku_id)).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const pp = par as { id: string; code: string; name_th: string | null; size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null } | null;
    // ขนาดเก่าอยู่ที่ Parent (ซม.) — SKU ยังไม่มีขนาดของตัวเอง = ใช้ของ Parent
    const ownSize = r.size_w != null || r.size_h != null || r.size_t != null;
    const canCost = await apiCan(request, "products.cost.view");
    const def = si as { supplier_partner_id?: string; price?: number; currency?: string; supplier_sku?: string; purchase_link?: string; partner?: { display_name?: string; name_th?: string } } | null;
    const cny = def?.currency ? ["RMB", "YUAN", "CNY"].includes(def.currency.toUpperCase()) : numOrNull(r.rmb_cost) != null;
    const buy = def?.price ?? (cny ? r.rmb_cost : r.standard_price);
    const draft: Partial<NpDraft> = {
      color: str(r.color_th || r.color), uom_id: str(r.uom_id),
      ...(ownSize || !pp
        ? { size_l: str(r.size_w), size_h: str(r.size_h), size_t: str(r.size_t), size_unit: r.size_unit === "cm" ? "cm" as const : "mm" as const }
        : { size_l: str(pp.size_length_cm), size_h: str(pp.size_height_cm), size_t: str(pp.size_thickness_cm), size_unit: "cm" as const }),
      note: str(r.note),
      inner_w: str(r.inner_w), inner_h: str(r.inner_h), weight_g: str(r.weight_g),
      item_condition: (str(r.item_condition) as NpDraft["item_condition"]) || "",
      detail: str(r.purchase_description), price: str(r.list_price),
      supplier_id: str(def?.supplier_partner_id || r.seller_partner_id), supplier_name: str(def?.partner?.display_name || def?.partner?.name_th),
      supplier_sku: str(def?.supplier_sku || r.supplier_sku_code), supplier_link: str(def?.purchase_link || r.purchase_link),
      kind: r.sale_ok === false ? "material" : "product",
      ...(canCost ? { buy_price: str(buy), buy_currency: cny ? "CNY" : "THB" } : {}),
      copied_from: String(r.code ?? ""),
    };
    return NextResponse.json({
      draft, family_ids: ((links ?? []) as { tgt_id: string }[]).map((l) => l.tgt_id), source: { id: r.id, code: r.code, name: r.name_th },
      name: str(r.name_th), parent: pp ? { id: pp.id, code: pp.code, name: pp.name_th ?? "" } : null,
    });
  }

  // ปุ่ม Copy: SKU อื่นใน Parent เดียวกัน (สเปก A4)
  if (op === "siblings") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const pid = str(body.parent_id);
    if (!UUID.test(pid)) return NextResponse.json({ rows: [] });
    const { data, error } = await admin.from("skus_v2").select("id, code, name_th, color, cover_image_r2_key").eq("parent_sku_id", pid).not("is_active", "is", false).order("code").limit(100);
    if (error) return bad(error.message, 500);
    return NextResponse.json({ rows: data ?? [] });
  }

  // ปุ่ม "ดูรายการที่ใช้ประเภทนี้" ข้างช่องรหัส (สเปก A9)
  if (op === "type_skus") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const tid = str(body.type_id);
    if (!UUID.test(tid)) return NextResponse.json({ rows: [], total: 0 });
    const { data: links, count } = await admin.from("skus_v2_product_family_m2m").select("src_id", { count: "exact" }).eq("tgt_id", tid).limit(500);
    const ids = ((links ?? []) as { src_id: string }[]).map((l) => l.src_id);
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await admin.from("skus_v2").select("id, code, name_th, color, cover_image_r2_key").in("id", ids.slice(i, i + 200)).not("is_active", "is", false);
      rows.push(...((data ?? []) as Record<string, unknown>[]));
    }
    rows.sort((a, b) => String(a.code ?? "").localeCompare(String(b.code ?? ""), "en", { numeric: true }));
    return NextResponse.json({ rows, total: count ?? rows.length });
  }

  if (op === "price_history") {
    const denied = await guardApi(request, "products.cost.view"); if (denied) return denied;
    const skuId = UUID.test(str(body.sku_id)) ? str(body.sku_id) : null;
    const supId = UUID.test(str(body.supplier_id)) ? str(body.supplier_id) : null;
    if (!skuId && !supId) return NextResponse.json({ rows: [] });
    let q = admin.from("supplier_price_history").select("id, item_sku_id, supplier_partner_id, old_price, new_price, currency, changed_by_name, changed_at, partner:supplier_partner_id(display_name, name_th), sku:item_sku_id(code, name_th)").order("changed_at", { ascending: false }).limit(30);
    if (skuId) q = q.eq("item_sku_id", skuId); else if (supId) q = q.eq("supplier_partner_id", supId);
    const { data, error } = await q;
    if (error) return bad(error.message, 500);
    return NextResponse.json({ rows: data ?? [] });
  }

  if (op === "get_settings") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    return NextResponse.json({ settings: await loadSettings(admin), can_edit: await apiCan(request, "products.options.manage") });
  }

  if (op === "set_settings") {
    const denied = await guardApi(request, "products.options.manage"); if (denied) return denied;
    const valid = new Set(NAME_PARTS.map((p) => p.key));
    const pat = Array.isArray(body.name_pattern) ? [...new Set((body.name_pattern as unknown[]).map(String).filter((k) => valid.has(k as NamePart)))] as NamePart[] : [];
    if (!pat.length) return bad("เลือกอย่างน้อย 1 ส่วนของชื่อ");
    const before = await loadSettings(admin);
    const { error } = await admin.from("china_app_settings").upsert({ skey: SETTINGS_KEY, sval: { name_pattern: pat }, updated_at: new Date().toISOString() }, { onConflict: "skey" });
    if (error) return bad(error.message, 500);
    const a = await actorOf(request);
    const auditId = await writeAuditId(admin, { action: "update", entityType: "settings.count_new_product", entityId: null, actorId: a.id, actorName: a.name, metadata: { changes: auditDiff(before, { name_pattern: pat }), undo: { type: "set_settings", before } } });
    return NextResponse.json({ settings: { name_pattern: pat }, audit_id: auditId });
  }

  if (op === "voice_parse") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const text = str(body.text).slice(0, 600);
    if (!text) return bad("ไม่มีข้อความ");
    const o = (body.options ?? {}) as { types?: string[]; colors?: string[]; uoms?: string[] };
    const system = [
      "คุณช่วยกรอกฟอร์มสินค้าใหม่ในคลังจากคำพูดภาษาไทย (พูดตัวเลขแบบคร่าวๆ เช่น 'สามสิบ' = 30, 'ครึ่ง' = .5).",
      "ตอบ JSON object เท่านั้น ใช้เฉพาะคีย์ที่ได้ยินจริง (ไม่เดา): type_name, color, uom_name, size_l, size_h, size_t, size_unit ('mm'|'cm'), inner_w, inner_h, weight_g (กรัม), detail, buy_price, buy_currency ('CNY'|'THB'), price, supplier_sku, sku_code.",
      "type_name / color / uom_name ต้องเลือกจากรายการที่ให้เท่านั้น ถ้าไม่ตรงให้ใส่คำที่ได้ยินลง detail แทน. ตัวเลขเป็น string.",
      `ประเภทที่มี: ${(o.types ?? []).slice(0, 200).join(", ")}`,
      `สีที่มี: ${(o.colors ?? []).slice(0, 200).join(", ")}`,
      `หน่วยที่มี: ${(o.uoms ?? []).slice(0, 80).join(", ")}`,
    ].join("\n");
    try {
      const out = await aiChat("ai.count_voice_fill", system, [{ type: "text", text }], 400, undefined, { request });
      return NextResponse.json({ fields: out });
    } catch (e) {
      return NextResponse.json({ fields: null, error: e instanceof Error ? e.message : "AI ใช้ไม่ได้ตอนนี้" }, { status: 200 });
    }
  }

  // ── หาสินค้าเดิมจากรูป (กันสร้างซ้ำ · ข้อ 2.5) ──
  if (op === "photo_match") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const key = str(body.image_key);
    if (!/^[\w\-./]{3,300}$/.test(key) || key.includes("..")) return bad("ไม่พบรูป");
    const { count: indexed } = await admin.from("sku_image_embeddings").select("id", { count: "exact", head: true }).eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null);
    if (!(await imageSearchReady({ request }))) return NextResponse.json({ ready: false, indexed: indexed ?? 0, rows: [] });
    try {
      const vec = await embedR2Image(key, { request });
      const { data: hits, error } = await admin.rpc("match_sku_images", { query: toPgVector(vec), p_model: IMAGE_EMBED_MODEL, group_ids: null, match_count: 12 });
      if (error) return bad("ค้นจากรูปไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
      const list = ((hits ?? []) as { sku_id: string; image_key: string; similarity: number }[]).filter((h) => h.similarity >= 0.55);
      const ids = list.map((h) => h.sku_id);
      const { data: skus } = ids.length ? await admin.from("skus_v2").select("id, code, name_th, color, cover_image_r2_key").in("id", ids) : { data: [] };
      const byId = new Map(((skus ?? []) as { id: string; code: string; name_th: string | null; color: string | null; cover_image_r2_key: string | null }[]).map((x) => [x.id, x]));
      const rows = list.map((h) => ({ ...byId.get(h.sku_id), id: h.sku_id, image_key: h.image_key, similarity: Math.round(h.similarity * 1000) / 1000 })).filter((x) => x.code).sort((a, b) => b.similarity - a.similarity);
      return NextResponse.json({ ready: true, indexed: indexed ?? 0, rows });
    } catch (e) {
      return NextResponse.json({ ready: true, indexed: indexed ?? 0, rows: [], error: e instanceof Error ? e.message : "ค้นจากรูปไม่สำเร็จ" });
    }
  }

  // ── สินค้าใหม่รอตรวจทุกรอบ (หน้ารอรูป) ──
  if (op === "list_pending") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const { data: items, error } = await admin.from("erp_stock_count_new_items").select("*").eq("status", "pending").is("deleted_at", null).order("created_at", { ascending: false }).limit(300);
    if (error) return bad("โหลดรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    const list = (items ?? []) as { id: string; count_id: string | null }[];
    const countIds = [...new Set(list.map((x) => x.count_id).filter((x): x is string => !!x))];
    const ids = list.map((x) => x.id);
    const [{ data: counts }, { data: lines }] = await Promise.all([
      countIds.length ? admin.from("erp_stock_counts").select("*").in("id", countIds) : Promise.resolve({ data: [] }),
      ids.length ? admin.from("erp_stock_count_lines").select("new_item_id, location_code, counted_qty").in("new_item_id", ids).is("product_id", null) : Promise.resolve({ data: [] }),
    ]);
    const cMap = new Map(((counts ?? []) as Record<string, unknown>[]).map((c) => [String(c.id), { id: String(c.id), count_no: c.count_no ?? null, status: c.status ?? null, trial: isTrialCount(c) }]));
    const qty = new Map<string, { qty: number; bins: string[] }>();
    for (const l of (lines ?? []) as { new_item_id: string; location_code: string | null; counted_qty: number | null }[]) {
      const q = qty.get(l.new_item_id) ?? { qty: 0, bins: [] };
      q.qty += Number(l.counted_qty ?? 0);
      if (l.location_code && !q.bins.includes(l.location_code)) q.bins.push(l.location_code);
      qty.set(l.new_item_id, q);
    }
    return NextResponse.json({ rows: list.map((x) => ({ ...x, count: x.count_id ? cMap.get(x.count_id) ?? null : null, counted: qty.get(x.id) ?? { qty: 0, bins: [] } })) });
  }

  // ── ส่งฝ่ายถ่ายรูป / ไม่ส่ง (ข้อ 2.2) ──
  if (op === "photo_send") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const mode = str(body.mode) as PhotoSendMode;
    if (!["new", "existing", "none", "undecided"].includes(mode)) return bad("เลือกว่าจะส่งหรือไม่ส่ง");
    if (mode === "new" && !(await apiCan(request, "tasks.create"))) return bad("ไม่มีสิทธิ์สร้างงาน — ให้หัวหน้าหรือฝ่ายรูปกดส่งแทน", 403);
    if (mode === "existing" && !(await apiCan(request, "tasks.edit"))) return bad("ไม่มีสิทธิ์เพิ่มงานย่อยในงาน — ให้หัวหน้าหรือฝ่ายรูปกดส่งแทน", 403);
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(str).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
    if (!ids.length) return bad("เลือกสินค้าใหม่ก่อน");
    const { data: items, error } = await admin.from("erp_stock_count_new_items").select("id, temp_code, name, data, images, count_id, status").in("id", ids).is("deleted_at", null);
    if (error) return bad("โหลดสินค้าใหม่ไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    const list = (items ?? []) as { id: string; temp_code: string; name: string | null; data: Record<string, unknown> | null; images: { key: string; slot?: string }[] | null; count_id: string | null; status: string }[];
    const countIds = [...new Set(list.map((x) => x.count_id).filter((x): x is string => !!x))];
    const { data: counts } = countIds.length ? await admin.from("erp_stock_counts").select("*").in("id", countIds) : { data: [] };
    const cs = (counts ?? []) as Record<string, unknown>[];
    if (mode !== "none" && mode !== "undecided" && cs.some(isTrialCount)) return bad("มีชิ้นจากรอบทดลองนับ — รอบทดลองส่งงานถ่ายรูปไม่ได้");
    const a = await actorOf(request);
    const r = await setNewItemsPhotoSend(admin, list, mode, str(body.task_id) || null, { id: a.id, name: a.name }, cs.map((c) => String(c.count_no ?? "")).filter(Boolean));
    if (!r.ok) return bad(r.error, r.status);
    return NextResponse.json({ task: r.task, changed: r.changed, error: null });
  }

  // ── อนุมัติ → สร้าง SKU จริง ──
  if (op === "approve") {
    const denied = await guardApi(request, "stock.count.approve_new"); if (denied) return denied;
    const id = str(body.new_item_id);
    if (!UUID.test(id)) return bad("ไม่พบสินค้าใหม่");
    const { data: it } = await admin.from("erp_stock_count_new_items").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
    if (!it) return bad("ไม่พบสินค้าใหม่ (อาจถูกลบไปแล้ว)", 404);
    const item = it as { id: string; temp_code: string; name: string | null; data: Record<string, unknown>; images: { key: string; primary?: boolean; slot?: string }[] | null; status: string; count_id: string | null; parent_sku_id?: string | null; linked_sku_id: string | null };
    if (item.status !== "pending") return bad(item.linked_sku_id ? "สินค้านี้อนุมัติ/เชื่อม SKU ไปแล้ว" : "สินค้านี้ไม่ได้อยู่ในสถานะรอตรวจ");
    if (item.count_id) {
      const { data: cnt } = await admin.from("erp_stock_counts").select("*").eq("id", item.count_id).maybeSingle();
      if (cnt && isTrialCount(cnt as Record<string, unknown>)) return bad("รอบนี้เป็นรอบทดลองนับ — สินค้าใหม่ในรอบทดลองสร้าง SKU จริงไม่ได้");
    }
    const data = draftToData(dataToDraft(item.data));
    const code = normCode(data.sku_code);
    if (!code) return bad("ยังไม่มีรหัส SKU — กรอกรหัสก่อนอนุมัติ");
    const name = (item.name ?? "").trim() || code;
    const { data: clash } = await admin.from("skus_v2").select("id, code").or(`code.ilike.${code.replace(/[,()]/g, "")},barcode.ilike.${code.replace(/[,()]/g, "")}`).limit(1);
    if (clash?.length) return bad(`รหัส ${code} มีในระบบแล้ว — เปลี่ยนรหัส หรือกด "เชื่อมกับ SKU เดิม" แทน`);
    if (data.uom_id && !UUID.test(data.uom_id)) data.uom_id = null;   // ของเก่าบางชิ้นเก็บชื่อหน่วยแทน id

    const a = await actorOf(request);
    const imgs = (item.images ?? []).filter((x) => x?.key);
    // รูปหลัก → รูปสินค้า (ฝ่ายถ่ายรูป) → รายละเอียด → ขนาด → อื่น ๆ · รูปแรก = รูปปก
    const rank = (x: { primary?: boolean; slot?: string }) => (x.primary ? 0 : x.slot === "product" ? 1 : x.slot === "detail" ? 2 : x.slot === "size" ? 3 : 4);
    const ordered = [...imgs].sort((x, y) => rank(x) - rank(y)).map((x) => x.key);
    const cols: Record<string, unknown> = { ...dataToSkuColumns(data, name) };
    if (ordered[0]) cols.cover_image_r2_key = ordered[0];
    if (item.parent_sku_id) cols.parent_sku_id = item.parent_sku_id;
    for (const k of Object.keys(cols)) if (cols[k] === undefined) delete cols[k];

    const { data: sku, error: e1 } = await admin.from("skus_v2").insert(cols).select("id, code").single();
    if (e1 || !sku) return bad(e1?.message?.includes("duplicate") ? `รหัส ${code} มีในระบบแล้ว` : `สร้าง SKU ไม่สำเร็จ: ${e1?.message ?? ""}`, 400);
    const skuId = String(sku.id);
    const cleanup = async () => {
      await admin.from("skus_v2_product_family_m2m").delete().eq("src_id", skuId);
      await admin.from("product_image_slots").delete().eq("owner_id", skuId);
      const { data: sis } = await admin.from("supplier_items").select("id").eq("item_sku_id", skuId);
      const siIds = ((sis ?? []) as { id: string }[]).map((x) => x.id);
      if (siIds.length) { await admin.from("supplier_price_history").delete().in("supplier_item_id", siIds); await admin.from("supplier_items").delete().in("id", siIds); }
      await admin.from("skus_v2").delete().eq("id", skuId);
    };
    try {
      const famIds = [...new Set([data.type_id, ...data.tag_ids].filter((x): x is string => !!x && UUID.test(x)))];
      if (famIds.length) { const { error } = await admin.from("skus_v2_product_family_m2m").insert(famIds.map((f) => ({ src_id: skuId, tgt_id: f }))); if (error) throw new Error(`ติดแท็กไม่สำเร็จ: ${error.message}`); }
      if (ordered.length) { const { error } = await admin.from("product_image_slots").insert(ordered.map((key, i) => ({ owner_type: "product_sku", owner_id: skuId, image_group: "gallery", slot: i, r2_key: key }))); if (error) throw new Error(`ใส่รูปไม่สำเร็จ: ${error.message}`); }
      if (data.supplier_id && UUID.test(data.supplier_id)) {
        const currency = data.buy_currency === "CNY" ? "RMB" : "THB";
        const { data: si, error } = await admin.from("supplier_items").insert({ supplier_partner_id: data.supplier_id, item_sku_id: skuId, price: data.buy_price, currency, is_default: true, supplier_sku: data.supplier_sku, purchase_link: data.supplier_link }).select("id").single();
        if (error) throw new Error(`บันทึกร้าน/ราคาซื้อไม่สำเร็จ: ${error.message}`);
        if (data.buy_price != null) await admin.from("supplier_price_history").insert({ supplier_item_id: si.id, item_sku_id: skuId, supplier_partner_id: data.supplier_id, old_price: null, new_price: data.buy_price, currency, changed_by: a.id, changed_by_name: a.name });
      }
      const { data: moved, error: e2 } = await admin.rpc("erp_stock_count_link_new_item", { p_new_item_id: id, p_sku_id: skuId, p_actor: a.email });
      if (e2) throw new Error(`ย้ายผลนับไป SKU ไม่สำเร็จ: ${e2.message}`);
      const auditId = await writeAuditId(admin, {
        action: "create", entityType: "skus_v2", entityId: skuId, actorId: a.id, actorName: a.name,
        metadata: { via: "stock_count_approve", new_item_id: id, temp_code: item.temp_code, count_id: item.count_id, code, moved_lines: moved, family_ids: famIds, images: ordered.length, changes: auditDiff({}, cols) },
      });
      // ทำลายนิ้วมือรูปหลัก → สแกนจากรูปจำสินค้านี้ได้ (ไม่พร้อม/พลาด = ข้าม ไม่กระทบการอนุมัติ)
      let indexed = false;
      if (ordered[0]) {
        try {
          if (await imageSearchReady({ request })) {
            const vec = await embedR2Image(ordered[0], { request });
            const { error } = await admin.from("sku_image_embeddings").upsert({ sku_id: skuId, image_key: ordered[0], source: "cover", model: IMAGE_EMBED_MODEL, embedding: toPgVector(vec), created_by: a.id }, { onConflict: "sku_id,image_key,model" });
            indexed = !error;
          }
        } catch { /* ข้าม */ }
      }
      await syncNewItemPhotoSubtask(admin, { id: item.id, data: item.data, images: item.images ?? [] }, { done: true });
      return NextResponse.json({ sku: { id: skuId, code, name }, moved, audit_id: auditId, indexed });
    } catch (e) {
      await cleanup().catch(() => {});
      return bad(e instanceof Error ? e.message : "อนุมัติไม่สำเร็จ", 500);
    }
  }

  return bad(`ไม่รู้จักคำสั่ง ${op}`);
}
