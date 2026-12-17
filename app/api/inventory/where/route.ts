/**
 * "ของอยู่ไหน" รวมทุกตึก/ชั้น (หน้า /inventory/where · ของกลาง components/warehouse-where) — กติกา lib/warehouse-where
 *
 * GET  ?ids=<sku>,<sku>…  (สูงสุด 60) หรือ ?parent=<Parent SKU id> (ทุก SKU ลูก)  → { places, stock: {sku: ยอดในระบบ}, skus: [{id, code}], anyPlaced }
 *        อ่านทั้งของวางตรงในช่อง (erp_wh_bin_items) และของในกล่อง (erp_wh_boxes.contents) · แบ่งหน้าครบเสมอ (ไม่ครบ = 503 ลองใหม่)
 * POST multipart image=<รูป>  → { ready, rows: [{ id, code, name_th, image_key, similarity }] }  ค้นสินค้าจากรูป (ทั้งวัตถุดิบ+สินค้าสำเร็จรูป)
 *        เสียเงินต่อครั้ง (ศูนย์ AI ที่เสียเงิน key ai.image_search) — ปุ่มฝั่งหน้าเว็บโชว์ราคา (AiPriceTag)
 * สิทธิ์: stock.view · ไม่มีเงิน/ต้นทุนในผลลัพธ์
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages, type PageResult } from "@/lib/fetch-all";
import { loadSkuStock } from "@/lib/sku-stock";
import { embedImage, imageSearchReady, ImageSearchNotReady, IMAGE_EMBED_MODEL, toPgVector } from "@/lib/image-embed-server";
import { boxHref, wherePlaces, type WhereBox } from "@/lib/warehouse-where";
import type { WhBinItem, WhBox, WhBuilding, WhFloor, WhFloorItem, WhRack } from "@/lib/warehouse-layout";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Row = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 12 * 1024 * 1024;
/** ตัวเลขในแถว (numeric จาก PostgREST เป็น string ได้) */
const numify = (x: Row, keys: string[]) => { const o = { ...x }; for (const k of keys) if (o[k] != null) o[k] = Number(o[k]); return o; };
const all = (mk: (a: number, z: number) => PromiseLike<{ data: unknown; error: unknown }>) =>
  fetchAllPages<Row>((a, z) => mk(a, z) as PromiseLike<PageResult<Row>>, { strict: true, maxRows: 500_000 });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  let ids = [...new Set((request.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => UUID.test(s)))].slice(0, 60);
  const parent = (request.nextUrl.searchParams.get("parent") ?? "").trim();
  const admin = supabaseAdmin();
  // สแกน QR ป้ายกล่อง / พิมพ์รหัสกล่อง (ข้อ 9): ?box=BX-0001 → กล่องนี้อยู่ไหน + ของในกล่อง · ไม่เจอ = box: null (หน้าเว็บค้นสินค้าต่อ)
  const boxCode = (request.nextUrl.searchParams.get("box") ?? "").trim().toUpperCase();
  if (boxCode) {
    if (boxCode.length > 40) return NextResponse.json({ error: null, box: null });
    try { return NextResponse.json({ error: null, box: await findBoxByCode(admin, boxCode) }); }
    catch { return NextResponse.json({ error: "หากล่องไม่สำเร็จ ลองใหม่อีกครั้ง", retryable: true }, { status: 503 }); }
  }
  try {
    let skus: { id: string; code: string }[] = [];
    if (UUID.test(parent)) {
      const { data, error } = await admin.from("skus_v2").select("id, code").eq("parent_sku_id", parent).order("code").limit(200);
      if (error) throw error;
      skus = ((data ?? []) as { id: string; code: string | null }[]).map((x) => ({ id: x.id, code: x.code ?? "" }));
      ids = skus.map((x) => x.id);
    }
    const [sites, blds, flrs, racks, items, bins, boxes, anyBin] = await Promise.all([
      all((a, z) => admin.from("erp_wh_sites").select("id").is("deleted_at", null).order("id").range(a, z)),
      all((a, z) => admin.from("erp_wh_buildings").select("id, site_id, code, name").is("deleted_at", null).order("id").range(a, z)),
      all((a, z) => admin.from("erp_wh_floors").select("id, building_id, name, sort").is("deleted_at", null).order("id").range(a, z)),
      all((a, z) => admin.from("erp_wh_racks").select("id, floor_id, code, levels, bins, warehouse_id, stack_on").is("deleted_at", null).order("id").range(a, z)),
      all((a, z) => admin.from("erp_wh_floor_items").select("*").is("deleted_at", null).order("id").range(a, z)),
      ids.length ? all((a, z) => admin.from("erp_wh_bin_items").select("id, floor_id, rack_id, item_id, level, bin, sku_id, code, name, qty").in("sku_id", ids).is("deleted_at", null).order("id").range(a, z)) : Promise.resolve([] as Row[]),
      all((a, z) => admin.from("erp_wh_boxes").select("id, code, floor_id, stack_id, rack_id, level, bin, layer, contents").is("deleted_at", null).order("id").range(a, z)),
      admin.from("erp_wh_bin_items").select("id", { count: "exact", head: true }).is("deleted_at", null),
    ]);
    // เฉพาะที่พ่อแม่ทุกชั้นยังอยู่ (กฎเดียวกับผังหลัก)
    const liveS = new Set(sites.map((x) => String(x.id)));
    const buildings = blds.filter((b) => liveS.has(String(b.site_id))) as unknown as WhBuilding[];
    const liveB = new Set(buildings.map((b) => b.id));
    const floors = flrs.filter((f) => liveB.has(String(f.building_id))) as unknown as WhFloor[];
    const tree = {
      buildings, floors,
      racks: racks.map((r) => numify(r, ["levels", "bins"])) as unknown as WhRack[],
      items: items.map((r) => numify(r, ["pos_x", "pos_y", "width", "depth", "height", "levels", "bins", "elev"])) as unknown as WhFloorItem[],
    };
    const binItems = bins.map((r) => numify(r, ["level", "bin", "qty"])) as unknown as WhBinItem[];
    const bxs = boxes.map((r) => ({ ...numify(r, ["level", "bin", "layer"]), contents: Array.isArray(r.contents) ? r.contents : [] })) as unknown as WhBox[];
    const anyPlaced = (anyBin.count ?? 0) > 0 || bxs.some((b) => b.contents.length > 0);
    const places = ids.length ? wherePlaces(tree, binItems, bxs, ids) : [];
    const stockMap = ids.length ? await loadSkuStock(admin, ids) : new Map();
    const stock: Record<string, number> = {};
    for (const id of ids) stock[id] = stockMap.get(id)?.onHand ?? 0;
    return NextResponse.json({ error: null, places, stock, skus, anyPlaced });
  } catch (e) {
    return NextResponse.json({ error: `โหลดที่เก็บไม่ครบ ลองใหม่อีกครั้ง (${e instanceof Error ? e.message : String(e)})`, retryable: true }, { status: 503 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "ส่งรูปไม่ถูกต้อง" }, { status: 400 }); }
  const file = form.get("image");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "ยังไม่ได้แนบรูป" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "รูปใหญ่เกิน 12MB" }, { status: 400 });
  const ctx = { request, place: "inventory/where" };
  if (!(await imageSearchReady(ctx))) return NextResponse.json({ ready: false, rows: [] });
  const admin = supabaseAdmin();
  let vec: number[];
  try { vec = await embedImage(await file.arrayBuffer(), ctx); }
  catch (e) {
    if (e instanceof ImageSearchNotReady) return NextResponse.json({ ready: false, rows: [] });
    return NextResponse.json({ error: "อ่านรูปไม่สำเร็จ ลองถ่ายใหม่ให้เห็นสินค้าชัด ๆ" }, { status: 502 });
  }
  // group_ids null = ทุกอย่างที่มีรูปในระบบค้น (วัตถุดิบ + สินค้าสำเร็จรูป)
  const { data: hits, error } = await admin.rpc("match_sku_images", { query: toPgVector(vec), p_model: IMAGE_EMBED_MODEL, group_ids: null, match_count: 12 });
  if (error) return NextResponse.json({ error: "ค้นจากรูปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const list = ((hits ?? []) as { sku_id: string; image_key: string; similarity: number }[]).filter((h) => h.similarity >= 0.5);
  const ids = [...new Set(list.map((h) => h.sku_id))];
  const { data: skus } = ids.length ? await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", ids) : { data: [] };
  const byId = new Map(((skus ?? []) as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null }[]).map((x) => [x.id, x]));
  const seen = new Set<string>();
  const rows = list.sort((a, b) => b.similarity - a.similarity).flatMap((h) => {
    const s = byId.get(h.sku_id);
    if (!s || seen.has(s.id)) return [];
    seen.add(s.id);
    return [{ id: s.id, code: s.code, name_th: s.name_th, image_key: s.cover_image_r2_key || h.image_key, similarity: Math.round(Math.max(0, Math.min(1, h.similarity)) * 100) }];
  });
  return NextResponse.json({ ready: true, rows });
}

/** กล่องตามรหัส (ไม่สนตัวพิมพ์) + ที่อยู่เป็นภาษาคน · กล่อง/พ่อแม่ถูกลบ = null */
async function findBoxByCode(admin: ReturnType<typeof supabaseAdmin>, code: string): Promise<WhereBox | null> {
  const { data, error } = await admin.from("erp_wh_boxes").select("id, code, floor_id, stack_id, rack_id, level, bin, layer, contents, note").ilike("code", code.replace(/[%_\\]/g, (c) => `\\${c}`)).is("deleted_at", null).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const b = data as Row;
  const [fl, rk, st] = await Promise.all([
    admin.from("erp_wh_floors").select("id, name, building_id, deleted_at").eq("id", String(b.floor_id)).maybeSingle(),
    b.rack_id ? admin.from("erp_wh_racks").select("id, code, stack_on, deleted_at").eq("id", String(b.rack_id)).maybeSingle() : Promise.resolve({ data: null, error: null }),
    b.stack_id ? admin.from("erp_wh_floor_items").select("id, label, deleted_at").eq("id", String(b.stack_id)).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (fl.error || rk.error || st.error) throw fl.error ?? rk.error ?? st.error;
  const floor = fl.data as Row | null;
  if (!floor || floor.deleted_at) return null;
  const { data: bd, error: bErr } = await admin.from("erp_wh_buildings").select("code, name, deleted_at").eq("id", String(floor.building_id)).maybeSingle();
  if (bErr) throw bErr;
  const building = bd as Row | null;
  if (!building || building.deleted_at) return null;
  const rack = rk.data as Row | null, stack = st.data as Row | null;
  const holder = rack && !rack.deleted_at ? String(rack.code) : stack && !stack.deleted_at ? String(stack.label || "") : "";
  return {
    id: String(b.id), code: String(b.code), building: String(building.name || building.code), floor: String(floor.name),
    holder, holderKind: rack ? "rack" : "stack", stacked: !!rack?.stack_on,
    level: b.level == null ? null : Number(b.level), bin: b.bin == null ? null : Number(b.bin), layer: Number(b.layer) || 1,
    contents: (Array.isArray(b.contents) ? b.contents : []) as WhereBox["contents"], note: String(b.note ?? ""), href: boxHref(String(b.code)),
  };
}
