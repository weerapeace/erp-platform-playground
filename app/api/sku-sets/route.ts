/**
 * /api/sku-sets — 🎁 ชุดสินค้า (ชุดเสมือน / Gift set) · แท็บ 📦 Bundle → "ชุดขาย (นับสต๊อก)" ในหน้า /master/skus
 * ข้อมูล = sku_bundles kind='set' (+ set_sku_id = SKU ของชุด) · sku_bundle_items (ชิ้น + จำนวนต่อชุด) · กติกา lib/sku-set
 *
 *   GET    ?search=&trash=1                       → รายการชุด + ชิ้น + ยอด (ทุกคลัง / คลังออนไลน์) + คอขวด + รหัสร้าน + ขาย 30 วัน
 *                                                   ต้นทุนชุด (รวมต้นทุนชิ้น) ส่งเฉพาะคนมีสิทธิ์ products.cost.view
 *   POST   { name, note?, set_sku_id? | new_code?, items:[{sku_id, qty}] }   → สร้างชุด (new_code = สร้าง SKU ของชุดให้)
 *   PATCH  { id, name?, note?, items?: [{sku_id, qty}] (แทนทั้งชุด), restore?: true }
 *   DELETE ?id=                → ย้ายไปถังขยะ (is_active=false · กู้คืนได้) · ?id=&permanent=1 → ลบถาวร (ต้องอยู่ในถังก่อน · SKU ไม่ถูกลบ)
 * สิทธิ์: products.view / products.edit · audit ทุกการแก้ (changes: auditDiff)
 * ⚠️ ไม่ตัดสต๊อกที่นี่ — ชุดไม่มียอดของตัวเอง (ตัวตัดคลังออนไลน์แตกชุดเป็นชิ้นเองผ่าน lib/sku-set-server)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import { loadSkuStock } from "@/lib/sku-stock";
import { COST_PERM } from "@/lib/cost-access";
import { setAvailable, setUnitCost } from "@/lib/sku-set";
import { r2ImageUrl } from "@/lib/r2-image";
import { createSet, cleanSetItems as cleanItems, packagingSkuIds } from "@/lib/sku-set-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
export type SetPiece = {
  sku_id: string; code: string; name: string; image: string | null; qty: number; uom: string | null;
  stock_all: number | null; stock_online: number | null; can_all: number | null; can_online: number | null;
  is_packaging: boolean; is_active: boolean; cost: number | null;
};
export type SkuSet = {
  id: string; name: string | null; note: string | null; created_at: string; updated_at: string; is_active: boolean;
  set_sku: { id: string; code: string; name: string; image: string | null } | null;
  pieces: SetPiece[];
  sets_all: number | null; sets_online: number | null; bottleneck_all: string | null; bottleneck_online: string | null;
  shop_codes: { shop: string; code: string }[];
  sold_30d: number; cost: number | null; cost_missing: string[];
};

const num = (v: unknown) => Number(v) || 0;
async function actorOf(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return { id: user?.id ?? null, name: user?.email ?? null };
}
/** ชุดที่มีอยู่ → ข้อมูลครบสำหรับหน้าจอ (ยิงรวม ไม่ยิงต่อชุด) */
async function loadSets(admin: Admin, rows: { id: string; name: string | null; note: string | null; created_at: string; updated_at: string; is_active: boolean | null; set_sku_id: string | null }[], withCost: boolean): Promise<SkuSet[]> {
  if (!rows.length) return [];
  const { data: itemData } = await admin.from("sku_bundle_items").select("bundle_id, sku_id, qty, sort_order").in("bundle_id", rows.map((r) => r.id)).order("sort_order");
  const items = (itemData ?? []) as { bundle_id: string; sku_id: string; qty: number | string; sort_order: number }[];
  const setSkuIds = rows.map((r) => r.set_sku_id).filter((x): x is string => !!x);
  const skuIds = [...new Set([...items.map((i) => i.sku_id), ...setSkuIds])];
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [skuRes, wh, mapRes, famRes] = await Promise.all([
    skuIds.length ? admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key, is_active, standard_price, uom_id").in("id", skuIds) : Promise.resolve({ data: [] }),
    admin.from("erp_playground_warehouses").select("id").eq("code", "WH-ONLINE").maybeSingle(),
    setSkuIds.length ? admin.from("marketplace_sku_mappings").select("platform, marketplace_sku, sku_id").in("sku_id", setSkuIds).not("is_active", "is", false) : Promise.resolve({ data: [] }),
    // ชิ้นที่ติดแท็ก Packaging (กล่อง/ถุง) — ข้อเสนอ 6
    skuIds.length ? packagingSkuIds(admin, skuIds) : Promise.resolve(new Set<string>()),
  ]);
  const skus = new Map(((skuRes.data ?? []) as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null; is_active: boolean | null; standard_price: number | null; uom_id: string | null }[]).map((s) => [s.id, s]));
  const uomIds = [...new Set([...skus.values()].map((s) => s.uom_id).filter((x): x is string => !!x))];
  const { data: uoms } = uomIds.length ? await admin.from("uoms").select("id, name").in("id", uomIds) : { data: [] };
  const uomName = new Map(((uoms ?? []) as { id: string; name: string | null }[]).map((u) => [u.id, u.name ?? ""]));
  const pack = famRes;
  const pieceIds = [...new Set(items.map((i) => i.sku_id))];
  const whId = (wh.data as { id?: string } | null)?.id;
  const [stockAll, stockOnline] = await Promise.all([
    loadSkuStock(admin, pieceIds),
    whId ? loadSkuStock(admin, pieceIds, { warehouseIds: [whId] }) : Promise.resolve(new Map()),
  ]);
  // ขาย 30 วัน (นับเป็นชุด) — ไม่นับออเดอร์จากเมล
  const sold = new Map<string, number>();
  if (setSkuIds.length) {
    const { data: its } = await admin.from("platform_order_items").select("qty, matched_sku_id, order:platform_orders!inner(ordered_at, source, status)").in("matched_sku_id", setSkuIds).gte("order.ordered_at", since).limit(5000);
    for (const it of (its ?? []) as unknown as { qty: number | null; matched_sku_id: string; order: { source: string | null; status: string | null } | { source: string | null; status: string | null }[] }[]) {
      const o = Array.isArray(it.order) ? it.order[0] : it.order;
      if (!o || o.source === "email" || o.status === "cancelled") continue;
      sold.set(it.matched_sku_id, (sold.get(it.matched_sku_id) ?? 0) + num(it.qty));
    }
  }
  const shopCodes = new Map<string, { shop: string; code: string }[]>();
  for (const m of (mapRes.data ?? []) as { platform: string; marketplace_sku: string; sku_id: string }[]) (shopCodes.get(m.sku_id) ?? shopCodes.set(m.sku_id, []).get(m.sku_id)!).push({ shop: m.platform, code: m.marketplace_sku });

  return rows.map((r) => {
    const its = items.filter((i) => i.bundle_id === r.id);
    const recipe = its.map((i) => ({ sku_id: i.sku_id, code: skus.get(i.sku_id)?.code ?? "", qty: Math.max(1, Math.floor(num(i.qty) || 1)) }));
    const all = setAvailable(recipe, (id) => (stockAll.has(id) ? stockAll.get(id)!.onHand : null));
    const onl = setAvailable(recipe, (id) => (stockOnline.has(id) ? stockOnline.get(id)!.onHand : null));
    const cost = withCost ? setUnitCost(recipe, (id) => skus.get(id)?.standard_price ?? null) : { cost: null, missing: [] };
    const ss = r.set_sku_id ? skus.get(r.set_sku_id) : undefined;
    return {
      id: r.id, name: r.name, note: r.note, created_at: r.created_at, updated_at: r.updated_at, is_active: r.is_active !== false,
      set_sku: ss ? { id: ss.id, code: ss.code, name: ss.name_th ?? ss.code, image: r2ImageUrl(ss.cover_image_r2_key, 240) } : null,
      pieces: recipe.map((p, k) => {
        const s = skus.get(p.sku_id);
        return {
          sku_id: p.sku_id, code: p.code, name: s?.name_th ?? p.code, image: r2ImageUrl(s?.cover_image_r2_key ?? null, 120), qty: p.qty,
          uom: s?.uom_id ? uomName.get(s.uom_id) || null : null,
          stock_all: all.perItem[k].stock, stock_online: onl.perItem[k].stock, can_all: all.perItem[k].can, can_online: onl.perItem[k].can,
          is_packaging: pack.has(p.sku_id), is_active: s?.is_active !== false,
          cost: withCost ? (s?.standard_price ?? null) : null,
        };
      }),
      sets_all: all.sets, sets_online: onl.sets, bottleneck_all: all.bottleneck, bottleneck_online: onl.bottleneck,
      shop_codes: r.set_sku_id ? shopCodes.get(r.set_sku_id) ?? [] : [],
      sold_30d: r.set_sku_id ? sold.get(r.set_sku_id) ?? 0 : 0, cost: cost.cost, cost_missing: cost.missing,
    };
  });
}

const COLS = "id, name, note, created_at, updated_at, is_active, set_sku_id";

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const search = (sp.get("search") ?? "").trim().toLowerCase();
  const trash = sp.get("trash") === "1";
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("sku_bundles").select(COLS).eq("kind", "set").order("updated_at", { ascending: false }).limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const all = (data ?? []) as Parameters<typeof loadSets>[1];
  const trashCount = all.filter((b) => b.is_active === false).length;
  const rows = all.filter((b) => (trash ? b.is_active === false : b.is_active !== false));
  const withCost = await apiCan(request, COST_PERM);
  let sets = await loadSets(admin, rows, withCost);
  if (search) sets = sets.filter((s) => [s.name, s.set_sku?.code, s.set_sku?.name, ...s.pieces.map((p) => `${p.code} ${p.name}`), ...s.shop_codes.map((c) => c.code)].some((t) => (t ?? "").toLowerCase().includes(search)));
  const { data: fam } = await admin.from("product_families").select("id, name").ilike("name", "packaging").limit(1).maybeSingle();
  const packaging_tag = fam ? { id: (fam as { id: string }).id, label: (fam as { name: string }).name } : null;
  return NextResponse.json({ sets, trash_count: trashCount, can_cost: withCost, packaging_tag, error: null });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const actor = await actorOf(request);
  let body: { name?: string; note?: string | null; set_sku_id?: string | null; new_code?: string | null; items?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const r = await createSet(supabaseAdmin(), { name: body.name ?? "", note: body.note, set_sku_id: body.set_sku_id, new_code: body.new_code, items: cleanItems(body.items) }, actor);
  if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ id: r.id, set_sku_id: r.set_sku_id, error: null });
}

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const actor = await actorOf(request);
  let body: { id?: string; name?: string | null; note?: string | null; items?: unknown; restore?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.id) return NextResponse.json({ error: "ต้องระบุ id" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("sku_bundles").select("id, name, note, is_active, set_sku_id, kind").eq("id", body.id).maybeSingle();
  const b = cur as { id: string; name: string | null; note: string | null; is_active: boolean | null; set_sku_id: string | null; kind: string } | null;
  if (!b || b.kind !== "set") return NextResponse.json({ error: "ไม่พบชุดนี้" }, { status: 404 });
  const now = new Date().toISOString();

  if (body.restore) {
    if (b.set_sku_id) {
      const { data: dup } = await admin.from("sku_bundles").select("id").eq("kind", "set").eq("set_sku_id", b.set_sku_id).not("is_active", "is", false).neq("id", b.id).maybeSingle();
      if (dup) return NextResponse.json({ error: "มีชุดอื่นใช้ SKU นี้อยู่แล้ว — กู้คืนไม่ได้" }, { status: 400 });
    }
    const { error } = await admin.from("sku_bundles").update({ is_active: true, updated_at: now }).eq("id", b.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin, { action: "restore", entityType: "sku_bundles", entityId: b.id, actorId: actor.id, actorName: actor.name, metadata: { changes: auditDiff({ is_active: false }, { is_active: true }) } });
    return NextResponse.json({ ok: true, error: null });
  }

  const before: Record<string, unknown> = {}; const after: Record<string, unknown> = {};
  const upd: Record<string, unknown> = {};
  if (body.name !== undefined) { const v = (body.name ?? "").trim() || null; if (v !== b.name) { before.name = b.name; after.name = v; upd.name = v; } }
  if (body.note !== undefined) { const v = (body.note ?? "").trim() || null; if (v !== b.note) { before.note = b.note; after.note = v; upd.note = v; } }
  if (body.items !== undefined) {
    const items = cleanItems(body.items, b.set_sku_id);
    if (!items.length) return NextResponse.json({ error: "ชุดต้องมีชิ้นอย่างน้อย 1 ชิ้น" }, { status: 400 });
    const { data: old } = await admin.from("sku_bundle_items").select("sku_id, qty").eq("bundle_id", b.id).order("sort_order");
    const oldItems = ((old ?? []) as { sku_id: string; qty: number | string }[]).map((x) => ({ sku_id: x.sku_id, qty: num(x.qty) }));
    if (JSON.stringify(oldItems) !== JSON.stringify(items)) {
      const { error: dErr } = await admin.from("sku_bundle_items").delete().eq("bundle_id", b.id);
      if (dErr) return NextResponse.json({ error: dErr.message }, { status: 400 });
      const { error: iErr } = await admin.from("sku_bundle_items").insert(items.map((it, i) => ({ bundle_id: b.id, sku_id: it.sku_id, qty: it.qty, sort_order: i })));
      if (iErr) {
        if (oldItems.length) await admin.from("sku_bundle_items").insert(oldItems.map((it, i) => ({ bundle_id: b.id, sku_id: it.sku_id, qty: it.qty, sort_order: i })));
        return NextResponse.json({ error: iErr.message }, { status: 400 });
      }
      before.items = oldItems; after.items = items;
    }
  }
  if (!Object.keys(after).length) return NextResponse.json({ ok: true, unchanged: true, error: null });
  const { error } = await admin.from("sku_bundles").update({ ...upd, updated_at: now }).eq("id", b.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // ชื่อชุดเปลี่ยน → ชื่อ SKU ของชุดเปลี่ยนตาม (SKU นี้มีไว้แทนชุดอย่างเดียว)
  if ("name" in upd && upd.name && b.set_sku_id) {
    const { data: s } = await admin.from("skus_v2").select("name_th").eq("id", b.set_sku_id).maybeSingle();
    const old = (s as { name_th: string | null } | null)?.name_th ?? null;
    if (old !== upd.name) {
      await admin.from("skus_v2").update({ name_th: upd.name }).eq("id", b.set_sku_id);
      await writeAudit(admin, { action: "update", entityType: "skus_v2", entityId: b.set_sku_id, actorId: actor.id, actorName: actor.name, metadata: { via: "sku_sets", changes: auditDiff({ name_th: old }, { name_th: upd.name }) } });
    }
  }
  await writeAudit(admin, { action: "update", entityType: "sku_bundles", entityId: b.id, actorId: actor.id, actorName: actor.name, metadata: { kind: "set", changes: auditDiff(before, after), before, after } });
  return NextResponse.json({ ok: true, before, error: null });
}

export async function DELETE(request: NextRequest) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const actor = await actorOf(request);
  const id = request.nextUrl.searchParams.get("id");
  const permanent = request.nextUrl.searchParams.get("permanent") === "1";
  if (!id) return NextResponse.json({ error: "ต้องระบุ id" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data } = await admin.from("sku_bundles").select("name, is_active, kind, set_sku_id").eq("id", id).maybeSingle();
  const b = data as { name: string | null; is_active: boolean | null; kind: string; set_sku_id: string | null } | null;
  if (!b || b.kind !== "set") return NextResponse.json({ error: "ไม่พบชุดนี้" }, { status: 404 });
  if (!permanent) {
    const { error } = await admin.from("sku_bundles").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin, { action: "archive", entityType: "sku_bundles", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { kind: "set", name: b.name, changes: auditDiff({ is_active: true }, { is_active: false }) } });
    return NextResponse.json({ ok: true, error: null });
  }
  if (b.is_active !== false) return NextResponse.json({ error: "ย้ายชุดไปถังขยะก่อน แล้วค่อยลบถาวร" }, { status: 400 });
  const { data: snap } = await admin.from("sku_bundle_items").select("sku_id, qty").eq("bundle_id", id);
  const { error } = await admin.from("sku_bundles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, { action: "delete", entityType: "sku_bundles", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { kind: "set", name: b.name, set_sku_id: b.set_sku_id, items: snap ?? [], permanent: true } });
  return NextResponse.json({ ok: true, error: null });
}
