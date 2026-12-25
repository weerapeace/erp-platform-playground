/**
 * /api/sku-sets/drafts — ร่างชุดจากรหัสบนร้าน (ข้อเสนอ 1+2 · เจ้าของเลือก 2026-12-03)
 *   รหัสอย่าง LM-GS140(MGN369-01L,TTM061-04) บอกสูตรชุดอยู่แล้ว → ร่างให้คนตรวจก่อนบันทึก (ไม่สร้างเอง)
 *   ชุดเดียวกันหลายไซซ์ → ชุดแยกต่อไซซ์ LM-GS140-L / -M / -S (กฎ "ไซซ์ต้องมี SKU ของตัวเอง")
 *
 *   GET ?scope=match          → { drafts } ของหน้าจับคู่สินค้า: รหัสแบบ A+B ด้วย (SHB05-04+BSAC007-06 → รหัสชุด = รหัสบนร้าน) · ตัวเลือกบนร้านอย่างเดียว (2026-12-18)
 *   GET                       → { drafts } — ที่มา: ตัวเลือกบนร้าน (platform_catalog_listings) + รายการออเดอร์ 1 ปี
 *   POST { drafts:[{ set_code, name, items:[{sku_id, qty}], shop_codes:[{shop, code, brand_id}] }] }
 *                             → สร้างชุด (+ SKU ของชุดถ้ายังไม่มี) + จับคู่รหัสร้าน → SKU ของชุด (ตารางกลาง marketplace_sku_mappings ผ่าน saveMatches)
 *                               ตอบ undo = ข้อมูลไว้ย้อนทั้งชุด
 *                             · ชุดที่มีอยู่แล้ว ส่ง existing_set_sku_id = แค่จับคู่ ไม่สร้างใหม่ (2026-12-18)
 *   POST { undo }             → ย้อน: ชุดลงถังขยะ · คู่รหัสร้านกลับค่าเดิม (เฉพาะที่ยังชี้ SKU ของชุด) · รายการออเดอร์ที่เติมให้กลับเป็นว่าง · SKU ที่สร้างให้ = ปิดใช้ (ไม่ลบ)
 * สิทธิ์ products.view (ดู) / sku_sets.edit (บันทึก) · ส่งได้ครั้งละไม่เกิน MAX_DRAFTS ชุด (หน้าจอแบ่งส่งเป็นรอบ ๆ เอง) · audit ทุกขั้น
 * ⚠️ ไม่ส่งอะไรขึ้นร้าน ไม่ตัดสต๊อก — แค่บันทึกสูตรชุด + คู่รหัสในระบบเรา
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { parseAnySetCode, planSetDrafts, defaultSetName, type ShopSetCode } from "@/lib/sku-set";
import { createSet } from "@/lib/sku-set-server";
import { reqT } from "@/lib/lang-server";
import { loadShopVariants, saveMatches, type MatchPrev } from "@/lib/online-stock-match-server";
import { platformIds } from "@/lib/online-stock-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";
import { slashlessKey, mapKey } from "@/lib/online-stock-match";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

/** มากกว่านี้ = ปฏิเสธทั้งก้อน (เดิมตัดทิ้งเงียบ ๆ ที่ 300) */
const MAX_DRAFTS = 300;

type Admin = ReturnType<typeof supabaseAdmin>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

export type DraftPart = { code: string; qty: number; sku_id: string | null; sku_code: string | null; sku_name: string | null };
export type SetDraftOut = {
  set_code: string; base: string; suffix: string; name: string; sold: number;
  parts: DraftPart[];
  shop_codes: { shop: string; code: string; brand_id: string | null }[];
  set_sku: { id: string; code: string; name: string | null } | null;   // SKU ของชุดที่มีอยู่แล้ว (ใช้ตัวนี้)
  exists_set_id: string | null;                                          // ชุดนี้สร้างไว้แล้ว
  ready: boolean;                                                        // ชิ้นครบ (หา SKU เจอทุกชิ้น)
};
export type DraftUndo = { bundle_ids: string[]; created_sku_ids: string[]; set_skus: string[]; mappings: { shop: StockShop; code: string; sku_id: string }[]; previous: MatchPrev[]; order_items: [string, string, string][] };

async function actorOf(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return { id: user?.id ?? null, name: user?.email ?? null };
}

/** ทุกรหัสที่อาจเป็นชิ้น (ตัดด้วย , + แล้วลองต่อ "/" ทุกแบบ) */
function candidateCodes(inner: string): string[] {
  const out = new Set<string>();
  for (const chunk of inner.split(/[,+]/).map((s) => s.trim()).filter(Boolean)) {
    out.add(chunk);
    const bits = chunk.split("/").map((s) => s.trim()).filter(Boolean);
    for (let i = 0; i < bits.length; i++) for (let j = i + 1; j <= bits.length; j++) out.add(bits.slice(i, j).join("/"));
  }
  return [...out];
}

/**
 * opts.plus  = อ่านรหัสแบบ A+B ด้วย (หน้าจับคู่สินค้า · เจ้าของเลือก 2026-12-18) — ค่าเริ่ม = แบบวงเล็บอย่างเดียว (หน้าชุดสินค้าเดิม)
 * opts.orders = นับยอดขาย/รหัสจากรายการออเดอร์ 1 ปีด้วย (หน้าจับคู่ไม่ต้อง — ใช้แค่ตัวเลือกบนร้าน เร็วกว่า)
 */
async function loadDrafts(admin: Admin, opts: { plus?: boolean; orders?: boolean } = { orders: true }): Promise<SetDraftOut[]> {
  // 1) รหัสบนร้าน (ตัวเลือกที่ยังขายอยู่) + 2) รหัสในรายการออเดอร์ 1 ปี (นับยอดขาย)
  const parse = (c: string | null | undefined) => parseAnySetCode(c, { plus: opts.plus });
  const [variants, pids] = await Promise.all([loadShopVariants(admin), platformIds(admin)]);
  const shopOfPid = new Map([...pids].map(([shop, id]) => [id, shop]));
  const codes = new Map<string, ShopSetCode & { brand_id: string | null }>();
  for (const v of variants.values()) if (parse(v.code)) codes.set(mapKey(v.shop, v.code), { code: v.code, shop: v.shop, brand_id: v.brand, sold: 0 });
  if (opts.orders) await addOrderCodes(admin, codes, shopOfPid, parse);
  if (!codes.size) return [];
  return resolveDrafts(admin, codes, parse, opts);
}

async function addOrderCodes(admin: Admin, codes: Map<string, ShopSetCode & { brand_id: string | null }>, shopOfPid: Map<string, StockShop>, parse: (c: string | null | undefined) => { base: string; inner: string } | null) {
  const since = new Date(Date.now() - 365 * 86400_000).toISOString();
  const items = await fetchAllPages<{ sku_code: string | null; qty: number | null; po: { platform_id: string | null; brand_id: string | null; source: string | null } | null }>((a, b) => admin.from("platform_order_items")
    .select("sku_code, qty, po:platform_orders!inner(platform_id, brand_id, source, ordered_at)").like("sku_code", "%(%").gte("po.ordered_at", since).order("id").range(a, b) as never);
  for (const it of items) {
    const code = it.sku_code?.trim(); const po = Array.isArray(it.po) ? it.po[0] : it.po;
    if (!code || !parse(code) || !po || po.source === "email") continue;
    const shop = po.platform_id ? shopOfPid.get(po.platform_id) : undefined; if (!shop) continue;
    const k = mapKey(shop, code);
    const cur = codes.get(k) ?? codes.set(k, { code, shop, brand_id: po.brand_id, sold: 0 }).get(k)!;
    cur.sold = (cur.sold ?? 0) + (Number(it.qty) || 1);
    if (!cur.brand_id) cur.brand_id = po.brand_id;
  }
}

async function resolveDrafts(admin: Admin, codes: Map<string, ShopSetCode & { brand_id: string | null }>, parse: (c: string | null | undefined) => { base: string; inner: string } | null, opts: { plus?: boolean }): Promise<SetDraftOut[]> {

  // SKU ที่มีจริง (รหัสตรง + รหัสตัด "/เลข" แบบเดียวกับตัวจับคู่รหัสร้าน)
  const cands = new Set<string>();
  for (const c of codes.values()) for (const x of candidateCodes(parse(c.code)!.inner)) { cands.add(x); cands.add(x.toUpperCase()); }
  const bases = [...new Set([...codes.values()].map((c) => parse(c.code)!.base))];
  const known = new Map<string, { id: string; code: string; name: string | null }>();
  for (const part of chunks([...cands], 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th").in("code", part);
    for (const s of (data ?? []) as { id: string; code: string; name_th: string | null }[]) known.set(s.code.toUpperCase(), { id: s.id, code: s.code, name: s.name_th });
  }
  // รหัสที่ร้านไม่มี "/เลข" แต่ในระบบมี (MGN236-02L → MGN236-02/1L) — ค้นด้วยต้นรหัส
  const missing = [...cands].filter((c) => !known.has(c.toUpperCase()) && /^[A-Z0-9]+-\d+/i.test(c));
  const prefixes = [...new Set(missing.map((c) => c.split(/[-]/)[0].toUpperCase()))].slice(0, 200);
  const slash = new Map<string, { id: string; code: string; name: string | null }>();
  for (const part of chunks(prefixes, 20)) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th").or(part.map((p) => `code.ilike.${p.replace(/[%,()]/g, "")}-%/%`).join(",")).limit(2000);
    for (const s of (data ?? []) as { id: string; code: string; name_th: string | null }[]) slash.set(slashlessKey(s.code), { id: s.id, code: s.code, name: s.name_th });
  }
  const find = (code: string) => known.get(code.toUpperCase()) ?? slash.get(slashlessKey(code)) ?? null;
  const drafts = planSetDrafts([...codes.values()], (c) => !!find(c), { plus: opts.plus });

  // SKU ของชุด / ชุดที่มีอยู่แล้ว
  const setCodes = [...new Set([...drafts.map((d) => d.set_code), ...bases])];
  const setSku = new Map<string, { id: string; code: string; name: string | null }>();
  for (const part of chunks(setCodes, 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th").in("code", part);
    for (const s of (data ?? []) as { id: string; code: string; name_th: string | null }[]) setSku.set(s.code.toUpperCase(), { id: s.id, code: s.code, name: s.name_th });
  }
  const { data: sets } = await admin.from("sku_bundles").select("id, set_sku_id").eq("kind", "set").not("is_active", "is", false);
  const setOf = new Map(((sets ?? []) as { id: string; set_sku_id: string | null }[]).filter((s) => s.set_sku_id).map((s) => [s.set_sku_id!, s.id]));
  const variantsPerBase = new Map<string, number>(); for (const d of drafts) variantsPerBase.set(d.base, (variantsPerBase.get(d.base) ?? 0) + 1);

  return drafts.map((d) => {
    // แบบเดียว (ไม่มีไซซ์) → ใช้ SKU รหัสฐานที่มีอยู่ (เช่น LM-GS166 จาก Odoo) · หลายไซซ์ → SKU ต่อไซซ์
    const ss = setSku.get(d.set_code.toUpperCase()) ?? (variantsPerBase.get(d.base) === 1 ? setSku.get(d.base.toUpperCase()) : undefined) ?? null;
    const parts: DraftPart[] = d.parts.map((p) => { const s = find(p.code); return { code: p.code, qty: p.qty, sku_id: s?.id ?? null, sku_code: s?.code ?? null, sku_name: s?.name ?? null }; });
    const nameFromSku = ss?.name && ss.name !== ss.code ? ss.name : null;
    return {
      set_code: ss?.code ?? d.set_code, base: d.base, suffix: d.suffix, sold: d.sold,
      name: nameFromSku ?? defaultSetName({ parts: parts.map((p) => ({ code: p.sku_code ?? p.code, known: !!p.sku_id, qty: p.qty })) }) + (d.suffix && !/\d/.test(d.suffix) ? ` (${d.suffix})` : ""),
      parts,
      shop_codes: d.shop_codes.map((c) => ({ shop: c.shop ?? "", code: c.code, brand_id: (c as { brand_id?: string | null }).brand_id ?? null })),
      set_sku: ss, exists_set_id: ss ? setOf.get(ss.id) ?? null : null,
      ready: parts.every((p) => !!p.sku_id),
    };
  });
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  try {
    // ?scope=match = หน้าจับคู่สินค้า: อ่าน A+B ด้วย · ไม่โหลดออเดอร์ (เร็ว)
    const match = request.nextUrl.searchParams.get("scope") === "match";
    const drafts = await loadDrafts(supabaseAdmin(), match ? { plus: true, orders: false } : { orders: true });
    return NextResponse.json({ drafts, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดร่างชุดไม่สำเร็จ" }, { status: 500 });
  }
}

/** existing_set_sku_id = ชุดนี้มีอยู่แล้ว → ไม่สร้างใหม่ แค่จับคู่รหัสร้านเข้า SKU ของชุดเดิม (หน้าจับคู่ · แก้คู่ที่ผูกผิด) */
type DraftIn = { set_code?: string; name?: string; items?: { sku_id: string; qty: number }[]; shop_codes?: { shop: string; code: string; brand_id?: string | null }[]; existing_set_sku_id?: string | null };

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "sku_sets.edit"); if (denied) return denied;
  const actor = await actorOf(request);
  let body: { drafts?: DraftIn[]; undo?: DraftUndo };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  if (body.undo) return NextResponse.json({ ...(await undoDrafts(admin, body.undo, actor)), error: null });

  const list = body.drafts ?? [];
  if (list.length > MAX_DRAFTS) return NextResponse.json({ error: reqT(request)(`ส่งได้ครั้งละไม่เกิน ${MAX_DRAFTS} ชุด — ยังไม่ได้สร้างอะไร`, `At most ${MAX_DRAFTS} sets at a time — nothing was created`) }, { status: 400 });
  if (!list.length) return NextResponse.json({ error: "ยังไม่ได้เลือกชุด" }, { status: 400 });
  const undo: DraftUndo = { bundle_ids: [], created_sku_ids: [], set_skus: [], mappings: [], previous: [], order_items: [] };
  const failed: string[] = [];
  for (const d of list) {
    if (d.existing_set_sku_id) {
      const { data: live } = await admin.from("sku_bundles").select("id").eq("kind", "set").eq("set_sku_id", d.existing_set_sku_id).not("is_active", "is", false).maybeSingle();
      if (!live) { failed.push(`${d.set_code ?? ""}: ไม่พบชุดเดิม (อาจอยู่ในถังขยะ)`); continue; }
      undo.set_skus.push(d.existing_set_sku_id);
      for (const c of d.shop_codes ?? []) if (isStockShop(c.shop) && c.code) undo.mappings.push({ shop: c.shop, code: c.code, sku_id: d.existing_set_sku_id });
      continue;
    }
    const code = (d.set_code ?? "").trim();
    const { data: before } = await admin.from("skus_v2").select("id").eq("code", code).maybeSingle();
    const r = await createSet(admin, { name: d.name ?? code, new_code: code, items: d.items ?? [] }, actor, reqT(request));
    if (r.error || !r.id || !r.set_sku_id) { failed.push(`${code}: ${r.error ?? "สร้างไม่สำเร็จ"}`); continue; }
    undo.bundle_ids.push(r.id); undo.set_skus.push(r.set_sku_id);
    if (!before) undo.created_sku_ids.push(r.set_sku_id);
    for (const c of d.shop_codes ?? []) if (isStockShop(c.shop) && c.code) undo.mappings.push({ shop: c.shop, code: c.code, sku_id: r.set_sku_id });
  }
  // จับคู่รหัสร้าน → SKU ของชุด (ตารางกลาง · เติม SKU ให้รายการออเดอร์ที่ยังว่างด้วย)
  let saved = 0; const skipped: string[] = [];
  for (const part of chunks(undo.mappings, 200)) {
    const brandOf = new Map((list.flatMap((d) => d.shop_codes ?? [])).map((c) => [mapKey(c.shop, c.code), c.brand_id ?? null]));
    const r = await saveMatches(admin, part.map((m) => ({ shop: m.shop, code: m.code, brand_id: brandOf.get(mapKey(m.shop, m.code)) ?? null, sku_id: m.sku_id, method: "manual" })), { collectOrderItems: undo.order_items });
    saved += r.saved; skipped.push(...r.skipped); undo.previous.push(...r.previous);
  }
  await writeAudit(admin, { action: "create", entityType: "sku_bundles", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_sets.from_shop_codes", sets: undo.bundle_ids.length, new_skus: undo.created_sku_ids.length, mappings: saved, order_items: undo.order_items.length, failed } });
  return NextResponse.json({ created: undo.bundle_ids.length, mappings: saved, order_items: undo.order_items.length, failed, skipped, undo, error: null });
}

async function undoDrafts(admin: Admin, u: DraftUndo, actor: { id: string | null; name: string | null }) {
  const now = new Date().toISOString();
  const setSkus = new Set(u.set_skus ?? []);
  // 1) ชุด → ถังขยะ
  if (u.bundle_ids?.length) await admin.from("sku_bundles").update({ is_active: false, updated_at: now }).in("id", u.bundle_ids).eq("kind", "set");
  // 2) คู่รหัสร้าน: เฉพาะที่ยังชี้ SKU ของชุดนี้ → กลับค่าเดิม (ไม่เคยมี = ลบแถวที่เพิ่ง upsert)
  let unmapped = 0;
  for (const m of u.mappings ?? []) {
    if (!setSkus.has(m.sku_id)) continue;
    const { data: cur } = await admin.from("marketplace_sku_mappings").select("sku_id").eq("platform", m.shop).eq("marketplace_sku", m.code).maybeSingle();
    if ((cur as { sku_id?: string | null } | null)?.sku_id !== m.sku_id) continue;
    const prev = (u.previous ?? []).find((p) => p.shop === m.shop && p.code === m.code);
    if (prev?.existed) await saveMatches(admin, [{ shop: prev.shop, code: prev.code, brand_id: prev.brand_id, sku_id: prev.sku_id, ignore: prev.ignore }]);
    else await admin.from("marketplace_sku_mappings").delete().eq("platform", m.shop).eq("marketplace_sku", m.code).eq("sku_id", m.sku_id);
    unmapped++;
  }
  // 3) รายการออเดอร์ที่เติม SKU ของชุดให้ → กลับเป็นว่าง (เฉพาะที่ยังเป็นค่าของเรา)
  let orderItems = 0;
  for (const part of chunks((u.order_items ?? []).filter(([, sku]) => setSkus.has(sku)), 200)) {
    for (const sku of new Set(part.map(([, s]) => s))) {
      const ids = part.filter(([, s]) => s === sku).map(([id]) => id);
      const { error } = await admin.from("platform_order_items").update({ matched_sku_id: null, matched_parent_sku_id: null }).in("id", ids).eq("matched_sku_id", sku);
      if (!error) orderItems += ids.length;
    }
  }
  // 4) SKU ของชุดที่สร้างให้ → ปิดใช้ (ไม่ลบ — อาจมีที่อ้างถึงแล้ว)
  const created = (u.created_sku_ids ?? []).filter((id) => setSkus.has(id));
  if (created.length) await admin.from("skus_v2").update({ is_active: false }).in("id", created);
  await writeAudit(admin, { action: "update", entityType: "sku_bundles", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "sku_sets.from_shop_codes.undo", sets: u.bundle_ids?.length ?? 0, unmapped, order_items: orderItems, deactivated_skus: created.length, changes: (u.bundle_ids ?? []).map((id) => ({ field: `sku_bundles:${id}`, old: "active", new: "trash" })) } });
  return { undone: true, sets: u.bundle_ids?.length ?? 0, unmapped, order_items: orderItems, deactivated_skus: created.length };
}
