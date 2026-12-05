/**
 * 📈 ข้อมูลเสริมของแถวสินค้า (หน้าสินค้าที่ขายได้ · ข้อ 2.6) — /api/platform-sales/extras
 *   POST { sku_ids, parent_ids } → {
 *     stock:   { [sku_id]: ชิ้นคงเหลือบนร้าน }    ← ตัวเดียวกับหน้าแนะนำสั่งผลิต (shopStockQty: Shopee→TikTok→LINE→Lazada)
 *     promo:   parent_id[] ที่มีโปรกำลังใช้อยู่บนร้าน (marketing_promotions ongoing → สินค้าบนร้าน → Parent)
 *     tasks:   { [parent_id]: { n, list } }        ← งานที่ยังไม่ปิด (ตัวนับเดียวกับหน้าร้านค้า openTasksOf)
 *     banner:  parent_id[] ที่มีโปรเจกต์ Creative Studio อยู่แล้ว
 *   }  โหลดแยกจากรายงานหลัก (หน้าโชว์ตัวเลขก่อน ป้ายตามมาทีหลัง) · อ่านอย่างเดียว · สิทธิ์ platform_orders.view
 *   PUT { tag_settings } → บันทึกเกณฑ์ป้ายแนะนำ (ui_config platform_sales_tags) · สิทธิ์ platform_orders.manage · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { shopStockQty } from "@/lib/dead-stock";
import { promoPhase } from "@/lib/promo-center";
import { openTasksOf } from "@/lib/platform-shop-view-server";
import { cleanTagSettings } from "@/lib/platform-sales/products";
import { fetchAllPages } from "@/lib/fetch-all";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f-]{36}$/i;
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String).filter((x) => UUID_RE.test(x)))].slice(0, 3000) : []);
const chunks = <T,>(xs: T[], n = 300): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
type Admin = ReturnType<typeof supabaseAdmin>;

async function stockOf(admin: Admin, skuIds: string[]): Promise<Record<string, number>> {
  if (!skuIds.length) return {};
  const want = new Set(skuIds);
  const { rows } = await loadOnlineStock(admin);
  const out: Record<string, number> = {};
  for (const r of rows) { if (!want.has(r.sku_id)) continue; const s = shopStockQty(r.shops); if (s) out[r.sku_id] = s.qty; }
  return out;
}

async function promoParents(admin: Admin, parentIds: string[]): Promise<string[]> {
  if (!parentIds.length) return [];
  const { data: promos } = await admin.from("marketing_promotions").select("platform, kind, promo_id, status, start_at, end_at").or(`end_at.is.null,end_at.gt.${new Date().toISOString()}`);
  const live = ((promos ?? []) as { platform: string; kind: string; promo_id: string; status: string | null; start_at: string | null; end_at: string | null }[]).filter((p) => promoPhase(p) === "ongoing");
  if (!live.length) return [];
  const itemIds = new Set<string>();
  for (const p of live) {
    const items = await fetchAllPages<{ item_id: string }>((a, b) => admin.from("marketing_promotion_items").select("item_id").eq("platform", p.platform).eq("kind", p.kind).eq("promo_id", p.promo_id).order("id").range(a, b));
    for (const i of items) if (i.item_id) itemIds.add(String(i.item_id));
  }
  const want = new Set(parentIds); const out = new Set<string>();
  for (const part of chunks([...itemIds])) {
    const { data } = await admin.from("platform_catalog_listings").select("matched_parent_sku_id").in("external_product_id", part).not("matched_parent_sku_id", "is", null);
    for (const l of (data ?? []) as { matched_parent_sku_id: string }[]) if (want.has(l.matched_parent_sku_id)) out.add(l.matched_parent_sku_id);
  }
  return [...out];
}

async function bannerParents(admin: Admin, parentIds: string[]): Promise<string[]> {
  if (!parentIds.length) return [];
  const out = new Set<string>();
  for (const part of chunks(parentIds, 100)) {
    const { data } = await admin.from("studio_projects").select("parent_sku_ids").eq("is_active", true).is("deleted_at", null).overlaps("parent_sku_ids", part);
    for (const p of (data ?? []) as { parent_sku_ids: string[] | null }[]) for (const id of p.parent_sku_ids ?? []) if (part.includes(id)) out.add(id);
  }
  return [...out];
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  let body: { sku_ids?: unknown; parent_ids?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const skuIds = ids(body.sku_ids), parentIds = ids(body.parent_ids);
  const admin = supabaseAdmin();
  // แต่ละส่วนพังได้โดยไม่ล้มทั้งก้อน (ป้ายเป็นของเสริม)
  const safe = <T,>(p: Promise<T>, fb: T, what: string) => p.catch((e) => { console.error(`[platform-sales/extras] ${what}`, e); return fb; });
  const [stock, promo, tasks, banner] = await Promise.all([
    safe(stockOf(admin, skuIds), {} as Record<string, number>, "stock"),
    safe(promoParents(admin, parentIds), [] as string[], "promo"),
    safe(openTasksOf(admin, parentIds), { counts: new Map(), lists: new Map() }, "tasks"),
    safe(bannerParents(admin, parentIds), [] as string[], "banner"),
  ]);
  const taskOut: Record<string, { n: number; list: { id: string; no: string | null; title: string | null }[] }> = {};
  for (const [k, n] of tasks.counts) taskOut[k] = { n, list: tasks.lists.get(k) ?? [] };
  return NextResponse.json({ stock, promo, tasks: taskOut, banner, error: null });
}

export async function PUT(request: NextRequest) {
  const denied = await guardApi(request, "platform_orders.manage"); if (denied) return denied;
  let body: { tag_settings?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const next = cleanTagSettings(body.tag_settings);
  const admin = supabaseAdmin();
  const { data: old } = await admin.from("ui_config").select("value").eq("key", "platform_sales_tags").maybeSingle();
  const prev = cleanTagSettings((old as { value?: unknown } | null)?.value);
  const { error } = await admin.from("ui_config").upsert({ key: "platform_sales_tags", value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const actor = await requestActor(supabaseFromRequest(request));
  const changes = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== prev[k]).map((k) => ({ field: k, old: prev[k], new: next[k] }));
  await writeAudit(admin, { action: "update", entityType: "ui_config", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "platform_sales_tags", changes } });
  return NextResponse.json({ tag_settings: next, previous: prev, error: null });
}
