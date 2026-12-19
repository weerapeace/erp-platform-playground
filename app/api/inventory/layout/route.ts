import { isObjKind } from "@/lib/warehouse-catalog";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAuditMany, auditDiff, type AuditEntry } from "@/lib/audit";
import { fetchAllPages, type PageResult } from "@/lib/fetch-all";
import { loadSkuStock } from "@/lib/sku-stock";
import { cleanFloorPaint } from "@/lib/warehouse-paint";
import {
  binLocations, placedByZone, type WhBinLoc,
  fixLampElev, cleanSite, cleanBuilding, cleanFloor, cleanRack, DEFAULT_LEVEL_H, cleanZone, cleanPart, cleanItem, cleanTemplate, ITEM_DEF, cleanBoxFields, BOX_CM, cleanBinFields, cleanBoxLines, sameProduct, holderOf, holderBinCode, primaryLocation, isLayoutLocation, canPlace, isUuid, isHexColor, snapshotKey, PART_KIND_LABEL, nextDraftLabel,
  type WhLayoutResponse, type WhTrashItem, type WhTrashKind, type WhSite, type WhBuilding, type WhFloor, type WhRack, type WhFloorZone, type WhFloorPart, type WhFloorItem, type WhItemKind, type WhBox, type WhBoxSize, type WhBinItem, type WhStockRow,
  type WhRackTemplate, type WhFloorSnapshot, type WhFloorVersion, type WhPartKind,
} from "@/lib/warehouse-layout";
import { BOX_TYPES_KEY, cleanBoxTypes } from "@/lib/warehouse-box-types";

/**
 * ผังคลัง 3D — อ่าน/บันทึกผัง (สาขา › ตึก › ชั้นอาคาร › ชั้นวาง + โซนพื้น) · คู่มือ docs/warehouse-layout-3d.md
 * GET  = ผังทั้งหมด + ถังขยะ + โซนสต็อก (สิทธิ์ stock.view)
 * POST = บันทึก (สิทธิ์ stock.layout_edit — แค่หัวหน้า) — ส่ง "รายการลูกทั้งชุด" ของระดับนั้น ระบบเทียบให้เอง:
 *   ตัวใหม่ = สร้าง · ค่าเปลี่ยน = แก้ · ตัวที่หายไปจากชุด = ย้ายถังขยะ (deleted_at) · ส่ง id ที่อยู่ในถังกลับมา = คืนให้
 *   → หน้าเว็บกด "ย้อนกลับ" = ส่งชุดก่อนหน้าซ้ำ ได้ผลกลับเหมือนเดิม · ทุกการเปลี่ยนลงประวัติ (changes: auditDiff)
 *   action: save_sites · save_site {site_id, buildings} · save_building {building_id, floors} · save_floor {floor_id, racks, zones, parts?}
 *   set_size {kind,id,levels,bins} = แก้จำนวนระดับ/ช่องของชั้นวาง/ตู้ (การ์ดช่องหน้านับ) · ลดได้เมื่อช่องที่หายว่าง · ตอบ prev ไว้ย้อน
 *   set_zone {holders:[{kind,id,warehouse_id}]} = ตั้งโซนสต็อกให้ชั้นวาง/ตู้ (ป๊อปเปิดรอบนับชั้น) · ตอบ prev ไว้ย้อน
 *   รอบ 2: save_template {template} · delete_template / restore_template {id} (เทมเพลตชั้นวางของเรา)
 *          save_version {floor_id, label, auto} (จดผังชั้นจากฐานข้อมูล · auto ที่เหมือนเวอร์ชันล่าสุด = ไม่จดซ้ำ)
 *          rename_version {id, label} · delete_version / undelete_version {id} · GET ?versions=<floor_id> = รายการเวอร์ชัน
 *          ย้อนเวอร์ชัน = หน้าเว็บส่งชุดในเวอร์ชันนั้นไป save_floor (ย้อนกลับด้วย Ctrl+Z ได้)
 *   กองกล่อง: save_box {box} (ใหม่ = วางบนสุดของกอง/ช่อง · เดิม = แก้ขนาด/สี/ของ/หมายเหตุ) · move_box {id, stack_id | rack_id+level+bin} (กองเดิมยุบลงเอง)
 *   ของในช่อง: save_bin_item {item} (ใหม่ = ใส่ในช่อง · สินค้าเดิมในช่องเดิม = บวกจำนวน · มี id เดิม = แก้จำนวน/หมายเหตุ)
 *            move_bin_item {id, qty?, rack_id+level+bin | box_id} (ย้ายบางส่วนได้ · เข้ากล่อง = เพิ่มเป็นของในกล่อง) · delete_bin_item {id} (ถังขยะ)
 *            restore_bin_state {items, remove} (ปุ่มย้อนของการใส่/ย้าย: คืนแถวเดิมทุกช่อง + เอาแถวที่การกระทำนั้นสร้างออก)
 *            delete_box {id} (ถังขยะ · กองยุบ) · restore {kind:"box", id} (คืนไปบนสุดของที่เดิม) · save_box_size {size, name_en?} · delete_box_size {id} · resize_boxes {boxes:[{id,w_cm,d_cm,h_cm,size_name}]} (เปลี่ยนหลายใบ · ย้อนกลับ = ส่งขนาดเดิมกลับ)
 *   รอบ 2.5: save_floor รับ items? (วัตถุ: ตู้/โต๊ะ/ชั้นเลื่อน/พาเลท ฯลฯ · ไม่ส่ง = ไม่แตะ) · โซนพื้นมี style (บันไดขึ้น/ลง/ลิฟต์ · ทางเดินทิศ)
 *           restore {kind, id}  (คัดลอกชั้น = หน้าเว็บสร้างชั้นใหม่ + ชั้นวางชุดเดียวกัน แล้วส่ง save_building + save_floor)
 *   โหมดทดลอง (2026-12-04): ร่าง = แถว VERSIONS kind 'draft' · GET ?drafts=<floor_id> (ร่างที่ยังไม่ใช้) · GET ?draft=<id> (ร่างเดียว ไว้พิมพ์)
 *           create_draft {floor_id, label?, from_id?} (คัดลอกผังจริงตอนนี้ / ทำสำเนาร่าง) · save_draft {id, snapshot} (บันทึกร่าง — ไม่แตะผังจริง)
 *           apply_draft {id} = จดเวอร์ชัน "ก่อนใช้ร่าง" → ส่งชุดในร่างผ่าน saveChildren เดิม (id เดิม = ย้าย · ของในช่องติดไปด้วย) → จด "ใช้ร่าง…เป็นผังจริง"
 *           ชิ้นที่ร่างเอาออกแต่ยังมีของ = ไม่ใช้ร่างเลย (เช็กก่อนเขียน) · ทิ้ง/คืน/แก้ชื่อร่าง = delete_version / undelete_version / rename_version
 *   ที่พัก: ชั้นวาง/วัตถุ parked = true (ส่งผ่าน save_floor ตามปกติ · ไม่ใช่การลบ ด่านกันลบของที่มีของจึงไม่เกี่ยว)
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
/** ทั้งตารางแบบแบ่งหน้า — PostgREST ตัดที่ 1,000 แถวเงียบ ๆ (ใส่ limit ใหญ่ ๆ ก็ไม่ช่วย) · โหลดไม่ครบ = error (ห้ามใช้ข้อมูลครึ่ง ๆ) · query ต้อง order คงที่ (ใส่ id ท้าย) */
async function allRows(mk: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<{ data: Row[] | null; error: unknown }> {
  try { return { data: await fetchAllPages<Row>((a, z) => mk(a, z) as PromiseLike<PageResult<Row>>, { strict: true, maxRows: 500_000 }), error: null }; }
  catch (e) { return { data: null, error: e }; }
}
/** ชนิดในผัง (กล่องแยกจัดการด้วยคำสั่งของตัวเอง) */
type TK = Exclude<WhTrashKind, "box" | "bin_item">;

const T = { site: "erp_wh_sites", building: "erp_wh_buildings", floor: "erp_wh_floors", rack: "erp_wh_racks", zone: "erp_wh_floor_zones", part: "erp_wh_floor_parts", item: "erp_wh_floor_items" } as const;
const TEMPLATES = "erp_wh_rack_templates";
const VERSIONS = "erp_wh_floor_versions";
const VERSION_COLS = "id, floor_id, label, auto, kind, applied_at, rack_count, created_at, updated_at, created_by_name, snapshot";
const BOXES = "erp_wh_boxes";
const BOX_SIZES = "erp_wh_box_sizes";
const BIN_ITEMS = "erp_wh_bin_items";
const BIN_COLS = "id, floor_id, rack_id, item_id, level, bin, sku_id, code, name, parent_code, qty, unit, image_url, note";
const binNum = (b: Row): WhBinItem => ({ ...(b as unknown as WhBinItem), qty: Number(b.qty), level: Number(b.level), bin: Number(b.bin) });
const BOX_COLS = "id, code, floor_id, stack_id, rack_id, level, bin, layer, w_cm, d_cm, h_cm, size_name, color, contents, note";
const boxNum = (b: Row): WhBox => ({ ...(b as unknown as WhBox), w_cm: Number(b.w_cm), d_cm: Number(b.d_cm), h_cm: Number(b.h_cm), layer: Number(b.layer), contents: Array.isArray(b.contents) ? (b.contents as WhBox["contents"]) : [] });
/** สีของโซนสต็อก (ค่าตั้งของหน้าคลัง 3D) · ไม่มีแถว = สีเริ่มต้นตามประเภทโซน */
const ZONE_COLORS = "erp_wh_zone_colors";
const ENTITY = { site: "wh_site", building: "wh_building", floor: "wh_floor", rack: "wh_rack", zone: "wh_floor_zone", part: "wh_floor_part", item: "wh_floor_item" } as const;
const PARENT: Record<TK, { col: string; kind: TK } | null> = {
  site: null, building: { col: "site_id", kind: "site" }, floor: { col: "building_id", kind: "building" },
  rack: { col: "floor_id", kind: "floor" }, zone: { col: "floor_id", kind: "floor" }, part: { col: "floor_id", kind: "floor" }, item: { col: "floor_id", kind: "floor" },
};
const labelOf = (kind: TK, r: Row) => kind === "item" ? String(r.label || ITEM_DEF[r.kind as WhItemKind]?.label || "วัตถุ") : kind === "part" ? String(r.label || PART_KIND_LABEL[r.kind as WhPartKind] || "โครงอาคาร") : String((kind === "zone" ? r.label : kind === "rack" || kind === "building" ? r.code : r.name) ?? "");
const numify = <X extends Row>(r: X): X => {
  const out: Row = { ...r };
  for (const k of ["pos_x", "pos_y", "width", "depth", "grid_w", "grid_d", "height", "elev"]) if (k in out) out[k] = Number(out[k]);
  if (out.watts != null) out.watts = Number(out.watts);   // numeric อาจมาเป็นข้อความ · ว่าง = ใช้ค่าตั้งต้นของชนิดโคม
  if (Array.isArray(out.level_heights)) out.level_heights = (out.level_heights as unknown[]).map(Number);
  return out as X;
};

async function actor(request: NextRequest): Promise<{ id: string | null; name: string | null }> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

// ── GET ────────────────────────────────────────────────────────────────────────
export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  // ประวัติผังของชั้นเดียว (เปิดแผงประวัติค่อยโหลด — ไม่ถ่วงหน้าแรก)
  const vf = request.nextUrl.searchParams.get("versions");
  if (vf) {
    if (!isUuid(vf)) return NextResponse.json({ error: "ไม่พบชั้นนี้" }, { status: 400 });
    const { data, error } = await admin.from(VERSIONS).select(VERSION_COLS).eq("floor_id", vf).eq("kind", "version").is("deleted_at", null).order("created_at", { ascending: false }).limit(60);
    if (error) return NextResponse.json({ error: "โหลดประวัติผังไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
    return NextResponse.json({ error: null, versions: (data ?? []) as WhFloorVersion[] });
  }
  // ร่างโหมดทดลองของชั้น (ทีมเห็นร่วมกัน · ร่างที่ใช้ไปแล้วไม่ขึ้น)
  const df = request.nextUrl.searchParams.get("drafts");
  if (df) {
    if (!isUuid(df)) return NextResponse.json({ error: "ไม่พบชั้นนี้" }, { status: 400 });
    const { data, error } = await admin.from(VERSIONS).select(VERSION_COLS).eq("floor_id", df).eq("kind", "draft").is("deleted_at", null).is("applied_at", null).order("created_at").limit(30);
    if (error) return NextResponse.json({ error: "โหลดร่างไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
    return NextResponse.json({ error: null, drafts: (data ?? []) as WhFloorVersion[] });
  }
  const d1 = request.nextUrl.searchParams.get("draft");
  if (d1) {
    if (!isUuid(d1)) return NextResponse.json({ error: "ไม่พบร่างนี้" }, { status: 400 });
    const { data } = await admin.from(VERSIONS).select(VERSION_COLS).eq("id", d1).eq("kind", "draft").is("deleted_at", null).maybeSingle();
    if (!data) return NextResponse.json({ error: "ไม่พบร่างนี้ (อาจถูกทิ้งไปแล้ว)" }, { status: 404 });
    return NextResponse.json({ error: null, draft: data as WhFloorVersion });
  }
  // ยอดสต็อกจริงของโซนที่ผังใช้ (ข้อเสนอ 1 เทียบยอด / ยังไม่มีที่อยู่) — โหลดแยก ไม่ถ่วงผังหลัก · ไม่ส่งต้นทุน
  const sz = request.nextUrl.searchParams.get("stock");
  if (sz != null) {
    const zones = sz.split(",").filter(isUuid).slice(0, 30);
    const [canMove, canAdjust] = await Promise.all([apiCan(request, "stock.create"), apiCan(request, "stock.adjust")]);
    if (!zones.length) return NextResponse.json({ error: null, stock: [], canMove, canAdjust });
    const rows: Row[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await admin.from("erp_playground_stock_balances").select("product_id, warehouse_id, qty_on_hand").in("warehouse_id", zones).neq("qty_on_hand", 0).range(from, from + 999);
      if (error) return NextResponse.json({ error: "โหลดยอดสต็อกไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
      rows.push(...((data ?? []) as Row[]));
      if ((data ?? []).length < 1000) break;
    }
    const ids = [...new Set(rows.map((x) => String(x.product_id)))];
    const sku = new Map<string, Row>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await admin.from("skus_v2").select("id, code, name_th").in("id", ids.slice(i, i + 200));
      for (const x of (data ?? []) as Row[]) sku.set(String(x.id), x);
    }
    const stock: WhStockRow[] = rows.map((x) => { const k = sku.get(String(x.product_id)); return { product_id: String(x.product_id), warehouse_id: String(x.warehouse_id), qty_on_hand: Number(x.qty_on_hand), code: String(k?.code ?? "?"), name: String(k?.name_th ?? k?.code ?? ""), unit: null }; /* หน่วยอยู่ตาราง uom แยก — ไม่จำเป็นสำหรับเทียบยอด */ });
    return NextResponse.json({ error: null, stock, canMove, canAdjust });
  }
  // ของอยู่ช่องไหน (หน้าภาพรวมคลัง · ข้อเสนอ 1, 4): ?located=all → ยอดวางในช่องต่อโซน · ?located=<โซน> → + ช่องของสินค้าแต่ละตัวในโซนนั้น
  const lz = request.nextUrl.searchParams.get("located");
  if (lz != null) {
    const one = lz !== "all" && isUuid(lz) ? lz : null;
    const [ls, lb, lf, lr, li, lbi, lbx] = await Promise.all([
      admin.from(T.site).select("id, deleted_at"),
      admin.from(T.building).select("id, code, site_id, deleted_at"),
      admin.from(T.floor).select("id, name, building_id, deleted_at"),
      allRows((a, z) => admin.from(T.rack).select("*").order("id").range(a, z)),
      allRows((a, z) => admin.from(T.item).select("*").order("id").range(a, z)),
      allRows((a, z) => admin.from(BIN_ITEMS).select("id, rack_id, item_id, level, bin, sku_id, qty").is("deleted_at", null).order("id").range(a, z)),
      allRows((a, z) => admin.from(BOXES).select("id, rack_id, level, bin, contents").is("deleted_at", null).not("rack_id", "is", null).order("id").range(a, z)),
    ]);
    const le = ls.error ?? lb.error ?? lf.error ?? lr.error ?? li.error ?? lbi.error ?? lbx.error;
    if (le) return NextResponse.json({ error: "โหลดที่อยู่ช่องไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
    // เฉพาะที่ยังไม่ลบ และพ่อแม่ทุกชั้นยังอยู่ (กฎเดียวกับผังหลัก)
    const liveS = new Set(((ls.data ?? []) as Row[]).filter((x) => !x.deleted_at).map((x) => String(x.id)));
    const blds = ((lb.data ?? []) as Row[]).filter((x) => !x.deleted_at && liveS.has(String(x.site_id))) as unknown as WhBuilding[];
    const liveB = new Set(blds.map((x) => x.id));
    const flrs = ((lf.data ?? []) as Row[]).filter((x) => !x.deleted_at && liveB.has(String(x.building_id))) as unknown as WhFloor[];
    const liveF = new Set(flrs.map((x) => x.id));
    const racks = ((lr.data ?? []) as Row[]).filter((x) => !x.deleted_at && liveF.has(String(x.floor_id))).map((x) => numify(x)) as unknown as WhRack[];
    const items = ((li.data ?? []) as Row[]).filter((x) => !x.deleted_at && liveF.has(String(x.floor_id))).map((x) => numify(x)) as unknown as WhFloorItem[];
    const bins = ((lbi.data ?? []) as Row[]).map((x) => ({ ...x, level: Number(x.level), bin: Number(x.bin), qty: Number(x.qty) })) as unknown as WhBinItem[];
    const bxs = ((lbx.data ?? []) as Row[]).map((x) => ({ ...x, level: x.level == null ? null : Number(x.level), bin: x.bin == null ? null : Number(x.bin), contents: Array.isArray(x.contents) ? x.contents : [] })) as unknown as WhBox[];
    const locs = binLocations({ buildings: blds, floors: flrs, racks, items }, bins, bxs);
    const out: { error: null; placed: Record<string, number>; bins?: WhBinLoc[] } = { error: null, placed: placedByZone(locs) };
    if (one) out.bins = locs.filter((x) => x.warehouse_id === one);
    return NextResponse.json(out);
  }
  const [s, b, f, r, z, p, it, tp, bx, bs, wh, zc, canEdit, bi, btc, dp] = await Promise.all([
    admin.from(T.site).select("*").order("sort").order("created_at"),
    admin.from(T.building).select("*").order("sort").order("code"),
    admin.from(T.floor).select("*").order("sort").order("name"),
    allRows((a, z) => admin.from(T.rack).select("*").order("code").order("id").range(a, z)),
    admin.from(T.zone).select("*").order("created_at"),
    admin.from(T.part).select("*").order("created_at"),
    allRows((a, z) => admin.from(T.item).select("*").order("created_at").order("id").range(a, z)),
    admin.from(TEMPLATES).select("id, name, width, depth, levels, bins, level_heights, color, warehouse_id").is("deleted_at", null).order("created_at"),
    allRows((a, z) => admin.from(BOXES).select(BOX_COLS + ", deleted_at").order("layer").order("id").range(a, z)),
    admin.from(BOX_SIZES).select("id, name, name_en, w_cm, d_cm, h_cm, kind").is("deleted_at", null).order("created_at"),
    admin.from("erp_playground_warehouses").select("id, code, name, kind").eq("active", true).order("code"),
    admin.from(ZONE_COLORS).select("warehouse_id, color"),
    apiCan(request, "stock.layout_edit"),
    allRows((a, z) => admin.from(BIN_ITEMS).select(BIN_COLS + ", deleted_at").order("created_at").order("id").range(a, z)),
    admin.from("ui_config").select("value").eq("key", BOX_TYPES_KEY).maybeSingle(),   // สีกล่องตามประเภท (อ่านไม่ได้ = ใช้สีอัตโนมัติ)
    admin.from("departments").select("id, code, name, name_en").eq("status", "active").order("display_order", { ascending: true, nullsFirst: false }).order("name"),   // ป้ายโซนแผนก (อ่านไม่ได้ = ไม่มีตัวเลือก)
  ]);
  const err = s.error ?? b.error ?? f.error ?? r.error ?? z.error ?? p.error ?? it.error ?? tp.error ?? bx.error ?? bs.error ?? wh.error ?? zc.error ?? bi.error;
  if (err) return NextResponse.json({ error: "โหลดผังคลังไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });

  // แสดงเฉพาะตัวที่ยังไม่ลบ และพ่อแม่ทุกชั้นยังอยู่ · ถังขยะ = ตัวที่ลบเอง (พ่อแม่ยังอยู่) — ลบตึก = ชั้นข้างในตามไปด้วยโดยไม่ต้องลบทีละชั้น
  const rows = { site: (s.data ?? []) as Row[], building: (b.data ?? []) as Row[], floor: (f.data ?? []) as Row[], rack: (r.data ?? []) as Row[], zone: (z.data ?? []) as Row[], part: (p.data ?? []) as Row[], item: (it.data ?? []) as Row[] };
  const live = { site: new Set<string>(), building: new Set<string>(), floor: new Set<string>() };
  const nameOf = new Map<string, string>();
  const trash: WhTrashItem[] = [];
  const order: TK[] = ["site", "building", "floor", "rack", "zone", "part", "item"];
  const out: Record<TK, Row[]> = { site: [], building: [], floor: [], rack: [], zone: [], part: [], item: [] };
  for (const kind of order) {
    const p = PARENT[kind];
    for (const row of rows[kind]) {
      const id = String(row.id);
      const parentLive = !p || live[p.kind as "site" | "building" | "floor"].has(String(row[p.col]));
      const where = p ? nameOf.get(String(row[p.col])) ?? "" : "";
      if (kind !== "rack" && kind !== "zone" && kind !== "part" && kind !== "item") nameOf.set(id, kind === "floor" ? `${where} ชั้น ${row.name}` : String(row.name));
      if (!parentLive) continue;
      const { deleted_at, created_at: _c, updated_at: _u, ...rest } = row;
      if (deleted_at) { trash.push({ kind, id, label: labelOf(kind, row), where, deleted_at: String(deleted_at) }); continue; }
      if (kind === "site" || kind === "building" || kind === "floor") live[kind].add(id);
      // โคมที่ความสูงเสีย (ตกพื้นตอนหมุน/สำเนา ก่อน 2026-12-10) = ส่งกลับเป็นความสูงเพดาน · บันทึกครั้งหน้าเขียนค่าถูกลง DB เอง
      out[kind].push(kind === "item" ? (fixLampElev(numify(rest) as unknown as WhFloorItem) as unknown as Row) : numify(rest));
    }
  }
  // กล่อง: โชว์เฉพาะที่ชั้นยังอยู่ และกอง/ชั้นวางที่อยู่ยังไม่ถูกลบ · กล่องที่ลบเอง = ถังขยะ
  const liveItems = new Set(out.item.map((x) => String(x.id))), liveRacks = new Set(out.rack.map((x) => String(x.id)));
  const boxes: WhBox[] = [];
  for (const row of (bx.data ?? []) as unknown as Row[]) {
    if (!live.floor.has(String(row.floor_id))) continue;
    const placed = row.stack_id ? liveItems.has(String(row.stack_id)) : liveRacks.has(String(row.rack_id));
    if (row.deleted_at) { if (placed) trash.push({ kind: "box", id: String(row.id), label: `กล่อง ${row.code}`, where: nameOf.get(String(row.floor_id)) ?? "", deleted_at: String(row.deleted_at) }); continue; }
    if (placed) { const { deleted_at: _d, ...rest } = row; boxes.push(boxNum(rest)); }
  }
  // ของในช่อง: ชั้นวางต้องยังอยู่ · ที่ลบเอง = ถังขยะ
  const binItems: WhBinItem[] = [];
  for (const row of (bi.data ?? []) as unknown as Row[]) {
    if (!live.floor.has(String(row.floor_id)) || !(row.rack_id ? liveRacks.has(String(row.rack_id)) : liveItems.has(String(row.item_id)))) continue;
    if (row.deleted_at) { trash.push({ kind: "bin_item", id: String(row.id), label: `${row.code || row.name} ×${Number(row.qty).toLocaleString("th-TH")}`, where: `${nameOf.get(String(row.floor_id)) ?? ""} · ${row.rack_id ? out.rack.find((x) => x.id === row.rack_id)?.code ?? "" : out.item.find((x) => x.id === row.item_id)?.label ?? "ตู้"}-${row.level}-${row.bin}`, deleted_at: String(row.deleted_at) }); continue; }
    const { deleted_at: _d, ...rest } = row; binItems.push(binNum(rest));
  }
  trash.sort((a, c) => c.deleted_at.localeCompare(a.deleted_at));
  // ของเต็มชั้น: ม้วนที่ผูกวัตถุดิบ → อ่านคงเหลือมาย่อขนาดม้วน (ไม่มีม้วนผูก = ไม่ query)
  const fillSkus = [...new Set((out.rack as WhRack[]).flatMap((x) => Object.values(x.fill ?? {}).map((v) => v.sku_id).filter((v): v is string => !!v)))];
  let fillStock: Record<string, number> | undefined;
  if (fillSkus.length) {
    try { const m = await loadSkuStock(admin, fillSkus); fillStock = Object.fromEntries(fillSkus.map((id) => [id, m.get(id)?.onHand ?? 0])); }
    catch { fillStock = undefined; }   // อ่านสต๊อกไม่ได้ = วาดม้วนเต็ม (ไม่ทำให้ผังโหลดพัง)
  }
  const body: WhLayoutResponse = {
    sites: out.site as WhSite[], buildings: out.building as WhBuilding[], floors: out.floor as WhFloor[],
    racks: out.rack as WhRack[], zones: out.zone as WhFloorZone[], parts: out.part as WhFloorPart[], items: out.item as WhFloorItem[],
    templates: ((tp.data ?? []) as Row[]).map((x) => numify(x)) as unknown as WhRackTemplate[],
    boxes, binItems, boxSizes: ((bs.data ?? []) as Row[]).map((x) => ({ id: String(x.id), name: String(x.name), w_cm: Number(x.w_cm), d_cm: Number(x.d_cm), h_cm: Number(x.h_cm) })) as WhBoxSize[],
    stockZones: (wh.data ?? []).map((w) => ({ id: String(w.id), code: String(w.code), name: String(w.name), kind: String(w.kind ?? "general") })),
    zoneColors: Object.fromEntries((zc.data ?? []).map((x) => [String(x.warehouse_id), String(x.color)])),
    trash: trash.slice(0, 100), canEdit, error: null, ...(fillStock ? { fillStock } : {}),
    departments: ((dp.error ? [] : dp.data) ?? []).map((d) => ({ id: String(d.id), code: d.code == null ? null : String(d.code), name: String(d.name), name_en: d.name_en == null ? null : String(d.name_en) })),
    boxTypes: cleanBoxTypes(btc.error ? null : (btc.data as { value?: unknown } | null)?.value),
  };
  return NextResponse.json(body);
}

// ── บันทึกรายการลูกทั้งชุด (ของกลางในไฟล์นี้) ────────────────────────────────────
type Spec = { kind: TK; clean: (v: Row) => Row };
const SPECS: Record<TK, Spec> = {
  site: { kind: "site", clean: (v) => cleanSite(v as Partial<WhSite>) },
  building: { kind: "building", clean: (v) => cleanBuilding(v as Partial<WhBuilding>) },
  floor: { kind: "floor", clean: (v) => cleanFloor(v as Partial<WhFloor>) },
  rack: { kind: "rack", clean: (v) => cleanRack(v as Partial<WhRack>) },
  zone: { kind: "zone", clean: (v) => cleanZone(v as Partial<WhFloorZone>) },
  part: { kind: "part", clean: (v) => cleanPart(v as Partial<WhFloorPart>) },
  item: { kind: "item", clean: (v) => cleanItem(v as Partial<WhFloorItem>) },
};

class Bad extends Error { constructor(msg: string, public status = 400) { super(msg); } }

async function saveChildren(admin: Admin, kind: TK, parentId: string | null, incoming: unknown, audits: AuditEntry[], who: { id: string | null; name: string | null }) {
  if (!Array.isArray(incoming)) throw new Bad("ข้อมูลไม่ครบ");
  if (incoming.length > 2000) throw new Bad("รายการเยอะเกินไป");
  const spec = SPECS[kind], p = PARENT[kind], table = T[kind];
  const items = incoming as Row[];
  const ids = items.map((v) => v.id);
  if (!ids.every(isUuid) || new Set(ids).size !== ids.length) throw new Bad("รหัสรายการไม่ถูกต้อง");

  // ตัวที่ส่งมา (รวมที่อยู่ในถังขยะ) ต้องเป็นลูกของพ่อแม่นี้เท่านั้น — กันย้ายของข้ามตึกด้วยการส่ง id มั่ว
  const known = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from(table).select("*").in("id", ids.slice(i, i + 200) as string[]);
    if (error) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
    for (const row of data ?? []) known.set(String(row.id), row as Row);
  }
  if (p) for (const row of known.values()) if (String(row[p.col]) !== parentId) throw new Bad("มีรายการที่ไม่ได้อยู่ในตำแหน่งนี้", 409);

  let liveQ = admin.from(table).select("*").is("deleted_at", null);
  if (p) liveQ = liveQ.eq(p.col, parentId as string);
  const { data: liveRows, error: liveErr } = await liveQ;
  if (liveErr) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);

  const now = new Date().toISOString();
  const upserts: Row[] = [];
  for (const v of items) {
    const id = String(v.id);
    const clean = spec.clean(v);
    const before = known.get(id);
    const row: Row = { id, ...clean, ...(p ? { [p.col]: parentId } : {}), deleted_at: null, updated_at: now };
    if (!before) {
      upserts.push(row);
      audits.push({ action: "create", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row) } });
    } else if (before.deleted_at) {
      upserts.push(row);
      audits.push({ action: "restore", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row) } });
    } else {
      const changes = auditDiff(numify(before), clean);
      if (!changes.length) continue;
      upserts.push(row);
      audits.push({ action: "update", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row), changes } });
    }
  }
  if (upserts.length) {
    const { error } = await admin.from(table).upsert(upserts, { onConflict: "id" });
    if (error) throw new Bad("บันทึกผังไม่ได้ ลองใหม่อีกครั้ง", 500);
  }
  const keep = new Set(ids as string[]);
  const gone = ((liveRows ?? []) as Row[]).filter((row) => !keep.has(String(row.id)));
  if (gone.length && (kind === "rack" || kind === "item")) {
    // ข้อเสนอ 4: ชั้นวาง/ตู้/กองกล่องที่ยังมีของ ห้ามลบ — ย้ายของออกก่อน (กันของหายไปกับชั้นวาง)
    const gid = gone.map((g) => String(g.id));
    const col = kind === "rack" ? "rack_id" : "item_id";
    const [a, bx2] = await Promise.all([
      admin.from(BIN_ITEMS).select(col).in(col, gid).is("deleted_at", null),
      // กองกล่องลบพร้อมกล่องได้เหมือนเดิม (คืนกองแล้วกล่องกลับมา) · ชั้นวางที่มีกล่อง = ห้ามลบ
      kind === "rack" ? admin.from(BOXES).select("rack_id").in("rack_id", gid).is("deleted_at", null) : Promise.resolve({ data: [] as Row[] }),
    ]);
    const busy = new Map<string, number>();
    for (const x of [...((a.data ?? []) as unknown as Row[]), ...((bx2.data ?? []) as unknown as Row[])]) { const k = String(x.rack_id ?? x.item_id ?? x.stack_id); busy.set(k, (busy.get(k) ?? 0) + 1); }
    const hit = gone.find((g) => busy.has(String(g.id)));
    if (hit) throw new Bad(`${labelOf(kind, hit)} ยังมีของ ${busy.get(String(hit.id))} รายการ — ย้ายของออกก่อนแล้วค่อยลบ`, 409);
  }
  if (gone.length) {
    const { error } = await admin.from(table).update({ deleted_at: now, updated_at: now }).in("id", gone.map((g) => String(g.id)));
    if (error) throw new Bad("ย้ายไปถังขยะไม่ได้ ลองใหม่อีกครั้ง", 500);
    for (const g of gone) audits.push({ action: "delete", entityType: ENTITY[kind], entityId: String(g.id), actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, g), soft: true } });
  }
}

/** ผังชั้นตอนนี้จากฐานข้อมูล (ชั้นวาง โซน โครงอาคาร วัตถุ ที่ยังไม่ลบ) */
async function readFloorSnapshot(admin: Admin, fid: string): Promise<WhFloorSnapshot> {
  const strip = (rows: Row[] | null) => (rows ?? []).map((x) => { const { created_at: _c, updated_at: _u, deleted_at: _d, ...rest } = x; return numify(rest); });
  const [rr, zz, pp, ii] = await Promise.all([
    admin.from(T.rack).select("*").eq("floor_id", fid).is("deleted_at", null),
    admin.from(T.zone).select("*").eq("floor_id", fid).is("deleted_at", null),
    admin.from(T.part).select("*").eq("floor_id", fid).is("deleted_at", null),
    admin.from(T.item).select("*").eq("floor_id", fid).is("deleted_at", null),
  ]);
  if (rr.error || zz.error || pp.error || ii.error) throw new Bad("อ่านผังชั้นไม่ได้", 500);
  return { racks: strip(rr.data as Row[]), zones: strip(zz.data as Row[]), parts: strip(pp.data as Row[]), items: strip(ii.data as Row[]) } as unknown as WhFloorSnapshot;
}
/** จดเวอร์ชันผังชั้น (ประวัติ) · auto ที่เหมือนเวอร์ชันล่าสุด = ไม่จดซ้ำ (คืน null) · ร่างไม่นับเป็นเวอร์ชันล่าสุด */
async function recordVersion(admin: Admin, fid: string, rawLabel: string, auto: boolean, who: { id: string | null; name: string | null }, audits: AuditEntry[]): Promise<string | null> {
  const [snap, last] = await Promise.all([
    readFloorSnapshot(admin, fid),
    admin.from(VERSIONS).select("snapshot").eq("floor_id", fid).eq("kind", "version").is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (auto && last.data?.snapshot && snapshotKey(last.data.snapshot as WhFloorSnapshot) === snapshotKey(snap)) return null;
  const label = rawLabel.trim().slice(0, 80);
  const { data: ins, error } = await admin.from(VERSIONS).insert({ floor_id: fid, label, auto, kind: "version", snapshot: snap, rack_count: snap.racks.filter((r) => !r.parked).length, created_by: who.id, created_by_name: who.name }).select("id").single();
  if (error || !ins) throw new Bad("จดเวอร์ชันไม่ได้ ลองใหม่อีกครั้ง", 500);
  audits.push({ action: "create", entityType: "wh_floor_version", entityId: String(ins.id), actorId: who.id, actorName: who.name, metadata: { label: label || "เวอร์ชันผังชั้น", auto, floor_id: fid } });
  return String(ins.id);
}
async function mustDraft(admin: Admin, id: unknown): Promise<Row> {
  if (!isUuid(id)) throw new Bad("ไม่พบร่าง");
  const { data } = await admin.from(VERSIONS).select("id, floor_id, label, kind, applied_at, deleted_at, snapshot").eq("id", id).maybeSingle();
  if (!data || data.deleted_at || data.kind !== "draft") throw new Bad("ไม่พบร่างนี้ (อาจถูกทิ้งไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
  return data as Row;
}
/** ตรวจ/ปัดค่าในร่างก่อนเก็บ (เหมือนผังจริง · id ต้องเป็น uuid ไม่ซ้ำ · ทุกชิ้นอยู่ชั้นของร่าง) */
function cleanSnapshot(v: unknown, fid: string): WhFloorSnapshot {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const list = (k: string, clean: (x: Row) => Row) => {
    const a = Array.isArray(o[k]) ? (o[k] as Row[]) : [];
    if (a.length > 2000) throw new Bad("รายการเยอะเกินไป");
    const ids = a.map((x) => x.id);
    if (!ids.every(isUuid) || new Set(ids).size !== ids.length) throw new Bad("รหัสรายการในร่างไม่ถูกต้อง");
    return a.map((x) => ({ id: String(x.id), floor_id: fid, ...clean(x) }));
  };
  return {
    racks: list("racks", (x) => cleanRack(x as Partial<WhRack>)) as unknown as WhRack[],
    zones: list("zones", (x) => cleanZone(x as Partial<WhFloorZone>)) as unknown as WhFloorZone[],
    parts: list("parts", (x) => cleanPart(x as Partial<WhFloorPart>)) as unknown as WhFloorPart[],
    items: list("items", (x) => cleanItem(x as Partial<WhFloorItem>)) as unknown as WhFloorItem[],
  };
}

async function mustLive(admin: Admin, kind: TK, id: unknown): Promise<Row> {
  if (!isUuid(id)) throw new Bad("ไม่พบรายการ");
  const { data } = await admin.from(T[kind]).select("*").eq("id", id).maybeSingle();
  if (!data || data.deleted_at) throw new Bad("ไม่พบรายการ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
  return data as Row;
}

// ── กล่อง: ที่วาง (กอง/ช่อง) ต้องยังอยู่ + อยู่ชั้นเดียวกัน · ชั้นที่ใหม่ = บนสุด · ยุบกองหลังย้าย/ลบ ─────────────
type BoxPlace = { floor_id: string; stack_id: string | null; rack_id: string | null; level: number | null; bin: number | null };
async function checkPlace(admin: Admin, v: Row): Promise<BoxPlace> {
  if (isUuid(v.stack_id)) {
    const { data } = await admin.from(T.item).select("id, floor_id, kind, deleted_at").eq("id", v.stack_id).maybeSingle();
    if (!data || data.deleted_at) throw new Bad("ไม่พบกองนี้ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
    if (data.kind !== "box_stack") throw new Bad("วางกล่องได้เฉพาะบนกองกล่อง");
    return { floor_id: String(data.floor_id), stack_id: String(data.id), rack_id: null, level: null, bin: null };
  }
  if (isUuid(v.rack_id)) {
    const { data } = await admin.from(T.rack).select("id, floor_id, levels, bins, deleted_at").eq("id", v.rack_id).maybeSingle();
    if (!data || data.deleted_at) throw new Bad("ไม่พบชั้นวางนี้ (อาจถูกลบไปแล้ว)", 404);
    const level = Math.round(Number(v.level)), bin = Math.round(Number(v.bin));
    if (!(level >= 1 && level <= Number(data.levels) && bin >= 1 && bin <= Number(data.bins))) throw new Bad("ไม่มีช่องนี้ในชั้นวาง");
    return { floor_id: String(data.floor_id), stack_id: null, rack_id: String(data.id), level, bin };
  }
  throw new Bad("ยังไม่ได้เลือกที่วางกล่อง");
}
function placeQuery(admin: Admin, pl: BoxPlace) {
  let q = admin.from(BOXES).select("id, layer").is("deleted_at", null);
  q = pl.stack_id ? q.eq("stack_id", pl.stack_id) : q.eq("rack_id", pl.rack_id as string).eq("level", pl.level as number).eq("bin", pl.bin as number);
  return q;
}
async function topLayer(admin: Admin, pl: BoxPlace, exceptId?: string): Promise<number> {
  const { data } = await placeQuery(admin, pl);
  const list = ((data ?? []) as Row[]).filter((x) => x.id !== exceptId);
  if (list.length >= 50) throw new Bad("ที่นี้ซ้อนกล่องเต็มแล้ว (สูงสุด 50 ใบ)");
  return list.reduce((m, x) => Math.max(m, Number(x.layer)), 0) + 1;
}
/** ยุบกอง: เรียงชั้นใหม่ 1..n (หยิบกล่องกลางกองออก = กล่องบนเลื่อนลงมาเอง) */
async function compact(admin: Admin, pl: BoxPlace) {
  const { data } = await placeQuery(admin, pl).order("layer");
  const list = (data ?? []) as Row[];
  for (let i = 0; i < list.length; i++) if (Number(list[i].layer) !== i + 1) await admin.from(BOXES).update({ layer: i + 1 }).eq("id", list[i].id);
}
const placeOf = (b: Row): BoxPlace => ({ floor_id: String(b.floor_id), stack_id: (b.stack_id as string) ?? null, rack_id: (b.rack_id as string) ?? null, level: (b.level as number) ?? null, bin: (b.bin as number) ?? null });

// ── ของในช่อง (ชั้นวาง / ตู้ที่มีช่อง) ─────────────────────────────────────────────────
type Spot = { floor_id: string; rack_id: string | null; item_id: string | null; level: number; bin: number; warehouse_id: string | null; code: string };
/** ที่วางของ: ชั้นวาง (rack_id) หรือ ตู้/ชั้นเลื่อน (item_id) ต้องยังอยู่ + มีระดับ/ช่องนั้นจริง */
async function rackSpot(admin: Admin, v: Row): Promise<Spot> {
  const level = Math.round(Number(v.level)), bin = Math.round(Number(v.bin));
  if (isUuid(v.item_id)) {
    const { data } = await admin.from(T.item).select("*").eq("id", v.item_id).maybeSingle();
    if (!data || data.deleted_at) throw new Bad("ไม่พบตู้นี้ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
    const h = holderOf({ racks: [], items: [numify(data as Row) as unknown as WhFloorItem] }, String(data.id));
    if (!h) throw new Bad("ของชิ้นนี้ไม่มีช่องเก็บของ");
    // ราวตะขอ: แต่ละชั้นมีตะขอไม่เท่ากัน (perLevel)
    if (!(level >= 1 && level <= h.levels && bin >= 1 && bin <= (h.perLevel ? h.perLevel[level - 1] ?? 0 : h.bins * h.units.length))) throw new Bad("ไม่มีช่องนี้ในตู้");
    return { floor_id: String(data.floor_id), rack_id: null, item_id: String(data.id), level, bin, warehouse_id: (data.warehouse_id as string) ?? null, code: h.code };
  }
  if (!isUuid(v.rack_id)) throw new Bad("ยังไม่ได้เลือกช่องที่จะวาง");
  const { data } = await admin.from(T.rack).select("id, floor_id, code, levels, bins, warehouse_id, deleted_at").eq("id", v.rack_id).maybeSingle();
  if (!data || data.deleted_at) throw new Bad("ไม่พบชั้นวางนี้ (อาจถูกลบไปแล้ว)", 404);
  if (!(level >= 1 && level <= Number(data.levels) && bin >= 1 && bin <= Number(data.bins))) throw new Bad("ไม่มีช่องนี้ในชั้นวาง");
  return { floor_id: String(data.floor_id), rack_id: String(data.id), item_id: null, level, bin, warehouse_id: (data.warehouse_id as string) ?? null, code: String(data.code) };
}
const spotCols = (s: Spot) => ({ floor_id: s.floor_id, rack_id: s.rack_id, item_id: s.item_id, level: s.level, bin: s.bin });
const sameSpot = (a: Spot, b: Row) => (a.rack_id ?? null) === ((b.rack_id as string) ?? null) && (a.item_id ?? null) === ((b.item_id as string) ?? null) && a.level === Number(b.level) && a.bin === Number(b.bin);
const binLabel = (r: Row) => `${r.code || r.name} ×${Number(r.qty).toLocaleString("th-TH")}`;
const binAudit = (r: Row) => ({ rack_id: r.rack_id ?? null, item_id: r.item_id ?? null, level: Number(r.level), bin: Number(r.bin), qty: Number(r.qty), note: r.note ?? "", unit: r.unit ?? null });
function spotQuery(admin: Admin, s: Spot) {
  const q = admin.from(BIN_ITEMS).select(BIN_COLS).eq("level", s.level).eq("bin", s.bin).is("deleted_at", null);
  return s.rack_id ? q.eq("rack_id", s.rack_id) : q.eq("item_id", s.item_id as string);
}
/** ใส่ของเข้าช่อง: สินค้าเดิมในช่องเดิม = บวกจำนวนเข้าแถวเดิม (merge) · ไม่งั้นเพิ่มแถวใหม่ */
async function putInBin(admin: Admin, spot: Spot, f: NonNullable<ReturnType<typeof cleanBinFields>>, id: unknown, merge: boolean, audits: AuditEntry[], who: { id: string | null; name: string | null }): Promise<{ row: Row; created: boolean; prev: Row | null }> {
  if (merge) {
    const { data: sibs } = await spotQuery(admin, spot);
    const hit = ((sibs ?? []) as Row[]).find((x) => sameProduct(x as unknown as WhBinItem, f));
    if (hit) {
      const qty = Math.round((Number(hit.qty) + f.qty) * 1000) / 1000;
      const { data: row, error } = await admin.from(BIN_ITEMS).update({ qty, updated_at: new Date().toISOString() }).eq("id", hit.id).select(BIN_COLS).single();
      if (error || !row) throw new Bad("บันทึกของในช่องไม่ได้ ลองใหม่อีกครั้ง", 500);
      audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(hit.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(row as Row), changes: auditDiff({ qty: Number(hit.qty) }, { qty }) } });
      return { row: row as Row, created: false, prev: hit };
    }
  }
  const { data: row, error } = await admin.from(BIN_ITEMS).insert({ ...(isUuid(id) ? { id } : {}), ...spotCols(spot), ...f }).select(BIN_COLS).single();
  if (error || !row) throw new Bad("ใส่ของเข้าช่องไม่ได้ ลองใหม่อีกครั้ง", 500);
  audits.push({ action: "create", entityType: "wh_bin_item", entityId: String(row.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(row as Row), place: spotCols(spot) } });
  return { row: row as Row, created: true, prev: null };
}
/** ลดจำนวนในแถว · หมด = เอาแถวออก (ของไม่ได้ถูกลบทิ้ง — ย้าย/หยิบไปแล้ว · ปุ่มย้อนสร้างแถวเดิมคืนได้) */
async function takeFromBin(admin: Admin, before: Row, qty: number) {
  const all = Number(before.qty);
  const left = Math.round((all - qty) * 1000) / 1000;
  const { error } = left > 1e-9
    ? await admin.from(BIN_ITEMS).update({ qty: left, updated_at: new Date().toISOString() }).eq("id", before.id)
    : await admin.from(BIN_ITEMS).delete().eq("id", before.id);
  if (error) throw new Bad("บันทึกของในช่องไม่ได้ ลองใหม่อีกครั้ง", 500);
  return left;
}

// ── สต็อกจริง (ledger กลาง) — ช่อง = ที่อยู่ของสต็อก · โพสต์เฉพาะย้ายข้ามโซน / ของเสีย / ของหาย / ปรับตามผลนับ ──
const STOCK_REFS = ["wh_bin_move", "wh_bin_scrap", "wh_bin_lost", "wh_bin_count"] as const;
const ZONE_CODE = async (admin: Admin, id: string | null) => (id ? String((await admin.from("erp_playground_warehouses").select("code").eq("id", id).maybeSingle()).data?.code ?? "") : "");
async function stockPost(admin: Admin, o: { type: "transfer" | "in" | "out"; sku: string; from?: string | null; to?: string | null; qty: number; ref: string; refId: string; label: string; note?: string; actor: string | null }): Promise<string> {
  let cost: number | null = null;
  if (o.type === "in" && o.to) {
    const { data } = await admin.from("erp_playground_stock_balances").select("avg_cost").eq("product_id", o.sku).eq("warehouse_id", o.to).maybeSingle();
    cost = Number(data?.avg_cost ?? 0) || null;
  }
  const { data, error } = await admin.rpc("erp_stock_post_internal", {
    p_movement_type: o.type, p_product_id: o.sku, p_to_warehouse_id: o.to ?? null, p_from_warehouse_id: o.from ?? null, p_qty: o.qty, p_unit_cost: cost,
    p_reference_type: o.ref, p_reference_id: o.refId, p_reference_label: o.label, p_note: o.note ?? null, p_actor: o.actor ?? "คลัง 3D", p_movement_date: null,
  });
  if (error || !data) {
    const msg = String(error?.message ?? "");
    if (/ไม่มี stock|ยังไม่มี stock balance/.test(msg)) throw new Bad("สินค้านี้ยังไม่มียอดในโซนต้นทาง — ตัด/โอนสต็อกไม่ได้", 409);
    if (/ไม่พบสินค้า/.test(msg)) throw new Bad("ไม่พบสินค้านี้ในระบบสินค้า — ตัด/โอนสต็อกไม่ได้", 409);
    console.error("[inventory/layout] stock post", error);
    throw new Bad("บันทึกสต็อกไม่ได้ ลองใหม่อีกครั้ง", 500);
  }
  return String(data);
}
async function needPerm(request: NextRequest, key: string, what: string) {
  if (!(await apiCan(request, key))) throw new Bad(`คุณไม่มีสิทธิ์${what} (ต้องมีสิทธิ์ ${key}) — ให้หัวหน้าคลังทำ หรือขอสิทธิ์ที่ /admin/users`, 403);
}

/** ที่อยู่หลักของ SKU ในโซน → erp_playground_stock_balances.location_code (ข้อเสนอ 5) · ที่คนพิมพ์เองหน้า /inventory ไม่ทับ (เว้นแต่ว่าง) */
async function syncLocations(admin: Admin, skuIds: (string | null | undefined)[]) {
  const ids = [...new Set(skuIds.filter(isUuid))] as string[];
  if (!ids.length) return;
  try {
    const [bi, rk, it, fl, bd, bal] = await Promise.all([
      allRows((a, z) => admin.from(BIN_ITEMS).select("id, sku_id, rack_id, item_id, level, bin, qty").in("sku_id", ids).is("deleted_at", null).order("id").range(a, z)),
      allRows((a, z) => admin.from(T.rack).select("id, floor_id, code, levels, bins, warehouse_id").is("deleted_at", null).order("id").range(a, z)),
      allRows((a, z) => admin.from(T.item).select("*").is("deleted_at", null).not("warehouse_id", "is", null).order("id").range(a, z)),
      admin.from(T.floor).select("id, building_id, name"),
      admin.from(T.building).select("id, code"),
      admin.from("erp_playground_stock_balances").select("product_id, warehouse_id, location_code").in("product_id", ids),
    ]);
    // โหลดไม่ครบ = ไม่แตะที่อยู่เลย (ชั้นวางหายจากรายการ → ที่อยู่ถูกล้างผิด ๆ)
    const se = bi.error ?? rk.error ?? it.error ?? fl.error ?? bd.error ?? bal.error;
    if (se) throw se;
    const tree = { racks: ((rk.data ?? []) as Row[]).map((x) => numify(x)) as unknown as WhRack[], items: ((it.data ?? []) as Row[]).map((x) => numify(x)) as unknown as WhFloorItem[] };
    const fm = new Map(((fl.data ?? []) as Row[]).map((f) => [String(f.id), f])), bm = new Map(((bd.data ?? []) as Row[]).map((b) => [String(b.id), String(b.code)]));
    const cands = new Map<string, { code: string; qty: number }[]>();
    for (const r of (bi.data ?? []) as Row[]) {
      const h = holderOf(tree, String(r.rack_id ?? r.item_id));
      if (!h?.warehouse_id) continue;
      const f = fm.get(h.floor_id);
      const prefix = f ? `${bm.get(String(f.building_id)) ?? ""}-${f.name}-` : "";
      const k = `${r.sku_id}|${h.warehouse_id}`;
      cands.set(k, [...(cands.get(k) ?? []), { code: holderBinCode(prefix, h, Number(r.level), Number(r.bin)), qty: Number(r.qty) }]);
    }
    for (const b of (bal.data ?? []) as Row[]) {
      const k = `${b.product_id}|${b.warehouse_id}`;
      const next = primaryLocation(cands.get(k) ?? []);
      const cur = (b.location_code as string) ?? null;
      if (next === cur) continue;
      if (!next && !isLayoutLocation(cur)) continue;          // ไม่มีของในช่องแล้ว แต่ที่อยู่เดิมคนพิมพ์เอง = คงไว้
      if (next && cur && !isLayoutLocation(cur)) continue;     // คนพิมพ์ที่อยู่เองไว้ = ไม่ทับ
      await admin.from("erp_playground_stock_balances").update({ location_code: next }).eq("product_id", b.product_id).eq("warehouse_id", b.warehouse_id);
    }
  } catch (e) { console.error("[inventory/layout] syncLocations", e); }   // ที่อยู่หลักเป็นของแถม — พลาดไม่ทำให้งานหลักล้ม
}

// ── POST ───────────────────────────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.layout_edit"); if (denied) return denied;
  let body: Row;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const who = await actor(request);
  const audits: AuditEntry[] = [];
  try {
    switch (body.action) {
      case "save_sites":
        await saveChildren(admin, "site", null, body.sites, audits, who);
        break;
      case "save_site":
        await mustLive(admin, "site", body.site_id);
        await saveChildren(admin, "building", String(body.site_id), body.buildings, audits, who);
        break;
      case "save_building":
        await mustLive(admin, "building", body.building_id);
        await saveChildren(admin, "floor", String(body.building_id), body.floors, audits, who);
        break;
      case "save_floor":
        await mustLive(admin, "floor", body.floor_id);
        await saveChildren(admin, "rack", String(body.floor_id), body.racks, audits, who);
        await saveChildren(admin, "zone", String(body.floor_id), body.zones, audits, who);
        // หน้าเว็บรุ่นก่อนรอบ 2 ไม่ส่ง parts → ไม่แตะโครงอาคาร (กันลบทิ้งทั้งหมด)
        if (Array.isArray(body.parts)) await saveChildren(admin, "part", String(body.floor_id), body.parts, audits, who);
        if (Array.isArray(body.items)) await saveChildren(admin, "item", String(body.floor_id), body.items, audits, who);
        // ทาสีผนังรอบตึก (รอบ 4b): ส่งมา = บันทึก · ไม่ส่ง (หน้าเว็บรุ่นเก่า) = ไม่แตะ
        if (body.wall_paint !== undefined) {
          const fid = String(body.floor_id);
          const { data: fr, error: fe } = await admin.from(T.floor).select("name, wall_paint").eq("id", fid).maybeSingle();
          if (fe) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
          const next = cleanFloorPaint(body.wall_paint), before = (fr?.wall_paint ?? null) as Row | null;
          if (JSON.stringify(before) !== JSON.stringify(next)) {
            const { error } = await admin.from(T.floor).update({ wall_paint: next }).eq("id", fid);
            if (error) throw new Bad("บันทึกสีผนังไม่ได้ ลองใหม่อีกครั้ง", 500);
            audits.push({ action: "update", entityType: ENTITY.floor, entityId: fid, actorId: who.id, actorName: who.name,
              metadata: { label: `ทาสีผนังรอบตึก ชั้น ${fr?.name ?? ""}`, changes: auditDiff({ wall_paint: before } as Row, { wall_paint: next } as unknown as Row) } });
          }
        }
        break;
      case "save_template": {
        const v = (body.template ?? {}) as Row;
        if (!isUuid(v.id)) throw new Bad("รหัสเทมเพลตไม่ถูกต้อง");
        const clean = cleanTemplate(v as Partial<WhRackTemplate>);
        const { data: before } = await admin.from(TEMPLATES).select("*").eq("id", v.id).maybeSingle();
        const now = new Date().toISOString();
        const row = { id: v.id, ...clean, deleted_at: null, updated_at: now, ...(before ? {} : { created_by: who.id }) };
        if (before) {
          const changes = auditDiff(numify(before as Row), clean as unknown as Row);
          if (!changes.length && !before.deleted_at) break;
          audits.push({ action: before.deleted_at ? "restore" : "update", entityType: "wh_rack_template", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: clean.name, changes } });
        } else audits.push({ action: "create", entityType: "wh_rack_template", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: clean.name } });
        const { error } = await admin.from(TEMPLATES).upsert(row, { onConflict: "id" });
        if (error) throw new Bad("บันทึกเทมเพลตไม่ได้ ลองใหม่อีกครั้ง", 500);
        break;
      }
      case "delete_template":
      case "restore_template": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบเทมเพลต");
        const del = body.action === "delete_template";
        const { data: row } = await admin.from(TEMPLATES).select("id, name, deleted_at").eq("id", body.id).maybeSingle();
        if (!row) throw new Bad("ไม่พบเทมเพลต", 404);
        if (!!row.deleted_at === del) break;
        const now = new Date().toISOString();
        const { error } = await admin.from(TEMPLATES).update({ deleted_at: del ? now : null, updated_at: now }).eq("id", body.id);
        if (error) throw new Bad("บันทึกไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: del ? "delete" : "restore", entityType: "wh_rack_template", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: String(row.name), soft: del } });
        break;
      }
      case "save_version": {
        await mustLive(admin, "floor", body.floor_id);
        // จดอัตโนมัติแต่ผังเหมือนเวอร์ชันล่าสุด = ไม่จดซ้ำ (กันรายการรก)
        const vid = await recordVersion(admin, String(body.floor_id), String(body.label ?? ""), !!body.auto, who, audits);
        if (!vid) return NextResponse.json({ error: null, skipped: true });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, id: vid });
      }
      // ── โหมดทดลองวางผัง (ร่าง · ทีมเห็นร่วมกัน · ชั้นหนึ่งมีได้หลายร่าง) ──
      case "create_draft": {
        await mustLive(admin, "floor", body.floor_id);
        const fid = String(body.floor_id);
        let snap: WhFloorSnapshot;
        if (body.from_id != null) {
          const src = await mustDraft(admin, body.from_id);   // ทำสำเนาร่าง (ข้อเสนอ 4)
          if (String(src.floor_id) !== fid) throw new Bad("ร่างนี้ไม่ได้อยู่ชั้นนี้", 409);
          snap = cleanSnapshot(src.snapshot, fid);
        } else snap = await readFloorSnapshot(admin, fid);
        const { data: used } = await admin.from(VERSIONS).select("label").eq("floor_id", fid).eq("kind", "draft").is("deleted_at", null).is("applied_at", null);
        const label = String(body.label ?? "").trim().slice(0, 80) || nextDraftLabel(((used ?? []) as Row[]).map((x) => String(x.label)));
        const { data: ins, error } = await admin.from(VERSIONS).insert({ floor_id: fid, label, auto: false, kind: "draft", snapshot: snap, rack_count: snap.racks.filter((r) => !r.parked).length, created_by: who.id, created_by_name: who.name }).select(VERSION_COLS).single();
        if (error || !ins) throw new Bad("สร้างร่างไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "create", entityType: "wh_floor_version", entityId: String(ins.id), actorId: who.id, actorName: who.name, metadata: { label, draft: true, floor_id: fid, copied_from: body.from_id ?? null } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, draft: ins });
      }
      case "save_draft": {
        // บันทึกร่าง (อัตโนมัติหลังแก้) — แก้แค่แถวร่าง ไม่แตะผังจริง/ของในช่อง/สต็อก · ไม่ลงประวัติทุกครั้ง (ลงตอนสร้าง/ใช้/ทิ้ง/แก้ชื่อ)
        const row = await mustDraft(admin, body.id);
        if (row.applied_at) throw new Bad("ร่างนี้ใช้เป็นผังจริงไปแล้ว — สร้างร่างใหม่เพื่อทดลองต่อ", 409);
        const snap = cleanSnapshot(body.snapshot, String(row.floor_id));
        const { error } = await admin.from(VERSIONS).update({ snapshot: snap, rack_count: snap.racks.filter((r) => !r.parked).length, updated_at: new Date().toISOString() }).eq("id", row.id);
        if (error) throw new Bad("บันทึกร่างไม่ได้ ลองใหม่อีกครั้ง", 500);
        return NextResponse.json({ error: null });
      }
      case "apply_draft": {
        const row = await mustDraft(admin, body.id);
        if (row.applied_at) throw new Bad("ร่างนี้ใช้เป็นผังจริงไปแล้ว", 409);
        const fid = String(row.floor_id);
        await mustLive(admin, "floor", fid);
        const snap = cleanSnapshot(row.snapshot, fid);
        const label = String(row.label || "ร่าง");
        // ชิ้นที่ร่างเอาออกแต่ยังมีของ → ไม่เขียนอะไรเลย (saveChildren จะเขียนชั้นวางไปก่อนแล้วค่อยติดด่าน)
        const keep = new Set([...snap.racks, ...(snap.items ?? [])].map((x) => x.id));
        const [lr, li] = await Promise.all([
          admin.from(T.rack).select("id, code").eq("floor_id", fid).is("deleted_at", null),
          admin.from(T.item).select("id, label, kind").eq("floor_id", fid).is("deleted_at", null),
        ]);
        const gone = [...((lr.data ?? []) as Row[]).map((x) => ({ id: String(x.id), label: String(x.code), rack: true })),
          ...((li.data ?? []) as Row[]).map((x) => ({ id: String(x.id), label: String(x.label || ITEM_DEF[x.kind as WhItemKind]?.label || "ตู้"), rack: false }))].filter((x) => !keep.has(x.id));
        if (gone.length) {
          const ids = gone.map((x) => x.id), rids = gone.filter((x) => x.rack).map((x) => x.id);
          const [b1, b2, b3] = await Promise.all([
            admin.from(BIN_ITEMS).select("rack_id").in("rack_id", ids).is("deleted_at", null),
            admin.from(BIN_ITEMS).select("item_id").in("item_id", ids).is("deleted_at", null),
            rids.length ? admin.from(BOXES).select("rack_id").in("rack_id", rids).is("deleted_at", null) : Promise.resolve({ data: [] as Row[] }),
          ]);
          const busy = new Set([...((b1.data ?? []) as Row[]).map((x) => String(x.rack_id)), ...((b2.data ?? []) as Row[]).map((x) => String(x.item_id)), ...((b3.data ?? []) as Row[]).map((x) => String(x.rack_id))]);
          const hit = gone.filter((x) => busy.has(x.id)).map((x) => x.label);
          if (hit.length) throw new Bad(`ใช้ร่างไม่ได้: ${hit.slice(0, 3).join(", ")} ยังมีของ แต่ร่างเอาออก — ในร่างให้ย้ายไปที่พักแทนการลบ แล้วกดใช้อีกครั้ง`, 409);
        }
        // ข้อเสนอ 2: จดผังจริงตอนนี้ไว้ก่อน (กู้คืนได้จากประวัติผัง)
        await recordVersion(admin, fid, `อัตโนมัติ · ก่อนใช้${label}`, true, who, audits);
        await saveChildren(admin, "rack", fid, snap.racks, audits, who);
        await saveChildren(admin, "zone", fid, snap.zones, audits, who);
        await saveChildren(admin, "part", fid, snap.parts ?? [], audits, who);
        await saveChildren(admin, "item", fid, snap.items ?? [], audits, who);
        const now = new Date().toISOString();
        await admin.from(VERSIONS).update({ applied_at: now, updated_at: now }).eq("id", row.id);
        audits.push({ action: "update", entityType: "wh_floor_version", entityId: String(row.id), actorId: who.id, actorName: who.name, metadata: { label, draft: true, applied: true, floor_id: fid, changes: auditDiff({ applied_at: null }, { applied_at: now }) } });
        await recordVersion(admin, fid, `ใช้${label}เป็นผังจริง`, false, who, audits);
        break;
      }
      case "rename_version":
      case "delete_version":
      case "undelete_version": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบเวอร์ชัน");
        const { data: row } = await admin.from(VERSIONS).select("id, label, deleted_at").eq("id", body.id).maybeSingle();
        if (!row) throw new Bad("ไม่พบเวอร์ชัน", 404);
        const now = new Date().toISOString();
        if (body.action === "rename_version") {
          const label = String(body.label ?? "").trim().slice(0, 80);
          if (label === row.label) break;
          const { error } = await admin.from(VERSIONS).update({ label, updated_at: now }).eq("id", body.id);
          if (error) throw new Bad("แก้ชื่อไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "update", entityType: "wh_floor_version", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label, changes: auditDiff({ label: row.label }, { label }) } });
        } else {
          const del = body.action === "delete_version";
          if (!!row.deleted_at === del) break;
          const { error } = await admin.from(VERSIONS).update({ deleted_at: del ? now : null, updated_at: now }).eq("id", body.id);
          if (error) throw new Bad("บันทึกไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: del ? "delete" : "restore", entityType: "wh_floor_version", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: String(row.label || "เวอร์ชันผังชั้น"), soft: del } });
        }
        break;
      }
      case "save_box_types": {
        // { types: WhBoxType[] } — ทั้งชุด (ลบ = ส่งชุดที่ไม่มีตัวนั้น) · ย้อนกลับ = ส่งชุดเดิม
        if (!Array.isArray(body.types)) throw new Bad("ข้อมูลไม่ครบ");
        const next = cleanBoxTypes(body.types);
        const { data: prevRow, error: rErr } = await admin.from("ui_config").select("value").eq("key", BOX_TYPES_KEY).maybeSingle();
        if (rErr) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
        const prev = cleanBoxTypes((prevRow as { value?: unknown } | null)?.value);
        const { error } = await admin.from("ui_config").upsert({ key: BOX_TYPES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
        if (error) throw new Bad("บันทึกสีกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "update", entityType: "wh_box_types", entityId: BOX_TYPES_KEY, actorId: who.id, actorName: who.name, metadata: { label: "สีกล่องตามประเภทของ (คลัง 3D)", changes: auditDiff({ types: prev }, { types: next }) } });
        break;
      }
      case "save_zone_colors": {
        // { colors: { <warehouse_id>: "#RRGGBB" | null } } · null = กลับไปใช้สีเริ่มต้น
        const colors = body.colors as Record<string, unknown> | undefined;
        if (!colors || typeof colors !== "object") throw new Bad("ข้อมูลไม่ครบ");
        const entries = Object.entries(colors).slice(0, 100);
        if (!entries.every(([k, v]) => isUuid(k) && (v === null || isHexColor(v)))) throw new Bad("สีไม่ถูกต้อง");
        const ids = entries.map(([k]) => k);
        const { data: before, error: rErr } = await admin.from(ZONE_COLORS).select("warehouse_id, color").in("warehouse_id", ids);
        if (rErr) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
        const old = new Map((before ?? []).map((x) => [String(x.warehouse_id), String(x.color)]));
        const now = new Date().toISOString();
        const set = entries.filter(([, v]) => v).map(([k, v]) => ({ warehouse_id: k, color: String(v).toUpperCase(), updated_at: now }));
        const clear = entries.filter(([k, v]) => !v && old.has(k)).map(([k]) => k);
        if (set.length) { const { error } = await admin.from(ZONE_COLORS).upsert(set, { onConflict: "warehouse_id" }); if (error) throw new Bad("บันทึกสีไม่ได้ ลองใหม่อีกครั้ง", 500); }
        if (clear.length) { const { error } = await admin.from(ZONE_COLORS).delete().in("warehouse_id", clear); if (error) throw new Bad("บันทึกสีไม่ได้ ลองใหม่อีกครั้ง", 500); }
        for (const [k, v] of entries) {
          const prev = old.get(k) ?? null, next = v ? String(v).toUpperCase() : null;
          if (prev === next) continue;
          audits.push({ action: "update", entityType: "wh_zone_color", entityId: k, actorId: who.id, actorName: who.name, metadata: { label: "สีโซนสต็อกในคลัง 3D", changes: auditDiff({ color: prev }, { color: next }) } });
        }
        break;
      }
      case "save_box": {
        const v = (body.box ?? {}) as Row;
        const fields = cleanBoxFields(v as Partial<WhBox>);
        const now = new Date().toISOString();
        if (isUuid(v.id)) {
          const { data: before } = await admin.from(BOXES).select("*").eq("id", v.id).maybeSingle();
          if (before) {
            if (before.deleted_at) throw new Bad("กล่องนี้อยู่ในถังขยะ — คืนก่อนแล้วค่อยแก้", 409);
            const changes = auditDiff({ ...before, w_cm: Number(before.w_cm), d_cm: Number(before.d_cm), h_cm: Number(before.h_cm) } as Row, fields as unknown as Row);
            if (changes.length) {
              const { error } = await admin.from(BOXES).update({ ...fields, updated_at: now }).eq("id", v.id);
              if (error) throw new Bad("บันทึกกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
              audits.push({ action: "update", entityType: "wh_box", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${before.code}`, changes } });
            }
            const { data: row } = await admin.from(BOXES).select(BOX_COLS).eq("id", v.id).single();
            await writeAuditMany(admin, audits);
            return NextResponse.json({ error: null, box: boxNum(row as Row) });
          }
        }
        const pl = await checkPlace(admin, v);
        const layer = await topLayer(admin, pl);
        const ins: Row = { ...(isUuid(v.id) ? { id: v.id } : {}), ...pl, layer, ...fields };
        const { data: row, error } = await admin.from(BOXES).insert(ins).select(BOX_COLS).single();
        if (error || !row) throw new Bad("เพิ่มกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "create", entityType: "wh_box", entityId: String(row.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${row.code}`, place: pl, layer } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, box: boxNum(row as Row) });
      }
      case "save_bin_item": {
        const v = (body.item ?? {}) as Row;
        const f = cleanBinFields(v as Partial<WhBinItem>);
        if (!f) throw new Bad("ยังไม่ได้เลือกสินค้า");
        if (isUuid(v.id)) {
          const { data: before } = await admin.from(BIN_ITEMS).select("*").eq("id", v.id).maybeSingle();
          if (before) {
            if (before.deleted_at) throw new Bad("รายการนี้อยู่ในถังขยะ — คืนก่อนแล้วค่อยแก้", 409);
            const next = { qty: f.qty, note: f.note, unit: f.unit };
            const changes = auditDiff({ qty: Number(before.qty), note: before.note ?? "", unit: before.unit ?? null }, next);
            if (changes.length) {
              const { error } = await admin.from(BIN_ITEMS).update({ ...next, updated_at: new Date().toISOString() }).eq("id", v.id);
              if (error) throw new Bad("บันทึกของในช่องไม่ได้ ลองใหม่อีกครั้ง", 500);
              audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel({ ...before, ...next }), changes } });
            }
            const { data: row } = await admin.from(BIN_ITEMS).select(BIN_COLS).eq("id", v.id).single();
            await writeAuditMany(admin, audits);
            await syncLocations(admin, [before.sku_id as string]);
            return NextResponse.json({ error: null, item: binNum(row as Row) });
          }
        }
        const spot = await rackSpot(admin, v);
        const res = await putInBin(admin, spot, f, v.id, body.merge !== false, audits, who);
        await writeAuditMany(admin, audits);
        await syncLocations(admin, [f.sku_id]);
        return NextResponse.json({ error: null, item: binNum(res.row), created: res.created, prev: res.prev ? binNum(res.prev) : null });
      }
      case "move_bin_item": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบรายการ");
        const { data: before } = await admin.from(BIN_ITEMS).select("*").eq("id", body.id).maybeSingle();
        if (!before || before.deleted_at) throw new Bad("ไม่พบรายการ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
        const from = await rackSpot(admin, before as Row);
        const all = Number(before.qty);
        const qty = body.qty == null ? all : Math.round(Math.min(all, Math.max(0, Number(body.qty) || 0)) * 1000) / 1000;
        if (!(qty > 0)) throw new Bad("จำนวนที่ย้ายต้องมากกว่า 0");
        const partial = qty < all - 1e-9;
        const created: string[] = [];
        const now = new Date().toISOString();
        const line = cleanBinFields({ ...(before as unknown as WhBinItem), qty })!;
        // ปลายทาง: กล่อง (โซน = ชั้นวางที่กล่องวางอยู่ · กองกล่องไม่มีโซน) หรือ ช่องชั้นวาง/ตู้
        let toZone: string | null = null, box: Row | null = null, to: Spot | null = null;
        if (isUuid(body.box_id)) {
          const { data } = await admin.from(BOXES).select("*").eq("id", body.box_id).maybeSingle();
          if (!data || data.deleted_at) throw new Bad("ไม่พบกล่องนี้ (อาจถูกลบไปแล้ว)", 404);
          box = data as Row;
          if (String(box.floor_id) !== from.floor_id) throw new Bad("ย้ายข้ามชั้นอาคารยังไม่รองรับ — ย้ายภายในชั้นเดียวกัน", 409);
          if (box.rack_id) toZone = (await admin.from(T.rack).select("warehouse_id").eq("id", box.rack_id).maybeSingle()).data?.warehouse_id ?? null;
        } else {
          to = await rackSpot(admin, body);
          if (to.floor_id !== from.floor_id) throw new Bad("ย้ายข้ามชั้นอาคารยังไม่รองรับ — ย้ายภายในชั้นเดียวกัน", 409);
          if (sameSpot(to, before as Row)) break;
          toZone = to.warehouse_id;
        }
        // ข้อเสนอ 2: ย้ายข้ามโซนสต็อก = โอนสต็อกจริง (ต้องยืนยัน + มีสิทธิ์สร้างรายการสต็อก) · ชั้นวาง/ตู้ที่ยังไม่ตั้งโซน = ไม่แตะสต็อก
        let movementId: string | null = null;
        const cross = !!(from.warehouse_id && toZone && from.warehouse_id !== toZone && line.sku_id);
        if (cross) {
          if (!body.confirm_transfer) throw new Bad("ย้ายข้ามโซนสต็อก ต้องยืนยันการโอนสต็อกก่อน", 409);
          await needPerm(request, "stock.create", "โอนสต็อกข้ามโซน");
          movementId = await stockPost(admin, { type: "transfer", sku: line.sku_id!, from: from.warehouse_id, to: toZone, qty, ref: "wh_bin_move", refId: String(body.id), label: `ย้ายในคลัง 3D ${line.code}`, actor: who.name });
        }
        if (box) {
          const cur = cleanBoxLines(box.contents);
          const ex = cur.findIndex((x) => sameProduct(x, line));
          const nextLines = ex >= 0 ? cur.map((x, i) => (i === ex ? { ...x, qty: Math.round((x.qty + qty) * 1000) / 1000, image_url: x.image_url ?? line.image_url } : x))
            : [...cur, { sku_id: line.sku_id, code: line.code, name: line.name, parent_code: line.parent_code, qty, unit: line.unit, image_url: line.image_url }];
          if (nextLines.length > 50) throw new Bad("กล่องนี้มีของครบ 50 รายการแล้ว");
          const { error: e1 } = await admin.from(BOXES).update({ contents: nextLines, updated_at: now }).eq("id", box.id);
          if (e1) throw new Bad("ย้ายเข้ากล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "update", entityType: "wh_box", entityId: String(box.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${box.code}`, changes: auditDiff({ contents: cur }, { contents: nextLines }) } });
          await takeFromBin(admin, before as Row, qty);
          audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), moved_to_box: box.code, stock_movement: movementId, changes: auditDiff({ qty: all }, { qty: partial ? all - qty : 0 }) } });
          await writeAuditMany(admin, audits);
          await syncLocations(admin, [line.sku_id]);
          return NextResponse.json({ error: null, created, box_code: box.code, movement_id: movementId });
        }
        // ปลายทางมีสินค้าเดียวกัน = บวกเข้าแถวนั้น · ไม่มี + ย้ายหมด = ย้ายแถวเดิมไปเลย · ไม่มี + บางส่วน = แถวใหม่
        const { data: sibs } = await spotQuery(admin, to!);
        const hit = ((sibs ?? []) as Row[]).find((x) => sameProduct(x as unknown as WhBinItem, line));
        if (!hit && !partial) {
          const { error } = await admin.from(BIN_ITEMS).update({ ...spotCols(to!), updated_at: now }).eq("id", body.id);
          if (error) throw new Bad("ย้ายไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), stock_movement: movementId, changes: auditDiff(binAudit(before as Row), binAudit({ ...before, ...spotCols(to!) } as Row)) } });
        } else {
          const res = await putInBin(admin, to!, line, null, true, audits, who);
          if (res.created) created.push(String(res.row.id));
          await takeFromBin(admin, before as Row, qty);
          audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), moved_to: spotCols(to!), stock_movement: movementId, changes: auditDiff({ qty: all }, { qty: partial ? all - qty : 0 }) } });
        }
        await writeAuditMany(admin, audits);
        await syncLocations(admin, [line.sku_id]);
        return NextResponse.json({ error: null, created, movement_id: movementId });
      }
      case "pick_bin_item": {
        // ข้อเสนอ 3: หยิบออกพร้อมเหตุผล · ขาย = แค่ลดในช่อง (สต็อกตัดตอนใบขายจัดส่ง) · ของเสีย = โอนไป WH-SCRAP · ของหาย = ปรับลด
        if (!isUuid(body.id)) throw new Bad("ไม่พบรายการ");
        const reason = String(body.reason ?? "");
        if (!["sale", "scrap", "lost"].includes(reason)) throw new Bad("เลือกเหตุผลที่หยิบออกก่อน");
        const { data: before } = await admin.from(BIN_ITEMS).select("*").eq("id", body.id).maybeSingle();
        if (!before || before.deleted_at) throw new Bad("ไม่พบรายการ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
        const spot = await rackSpot(admin, before as Row);
        const all = Number(before.qty);
        const qty = Math.round(Math.min(all, Math.max(0, Number(body.qty) || 0)) * 1000) / 1000;
        if (!(qty > 0)) throw new Bad("จำนวนที่หยิบต้องมากกว่า 0");
        const note = String(body.note ?? "").trim().slice(0, 200);
        let movementId: string | null = null;
        if (reason !== "sale") {
          if (!before.sku_id) throw new Bad("รายการนี้ไม่ได้ผูกสินค้าในระบบ — ตัดสต็อกไม่ได้ เลือก \"ขาย/ส่งของ\" แทน", 409);
          if (!spot.warehouse_id) throw new Bad(`${spot.code} ยังไม่ได้ตั้งโซนสต็อก — ตัดสต็อกไม่ได้ ตั้งโซนในโหมดจัดผังก่อน`, 409);
          if (reason === "scrap") {
            await needPerm(request, "stock.create", "โอนของเสีย");
            const { data: sc } = await admin.from("erp_playground_warehouses").select("id").eq("code", "WH-SCRAP").maybeSingle();
            if (!sc) throw new Bad("ยังไม่มีโซนของเสีย (WH-SCRAP) ในระบบ", 409);
            if (sc.id === spot.warehouse_id) throw new Bad("ของอยู่ในโซนของเสียอยู่แล้ว");
            movementId = await stockPost(admin, { type: "transfer", sku: String(before.sku_id), from: spot.warehouse_id, to: String(sc.id), qty, ref: "wh_bin_scrap", refId: String(body.id), label: `ของเสียจากคลัง 3D ${before.code}`, note, actor: who.name });
          } else {
            await needPerm(request, "stock.adjust", "ปรับลดสต็อก (ของหาย)");
            movementId = await stockPost(admin, { type: "out", sku: String(before.sku_id), from: spot.warehouse_id, qty, ref: "wh_bin_lost", refId: String(body.id), label: `ของหายจากคลัง 3D ${before.code}`, note, actor: who.name });
          }
        }
        const left = await takeFromBin(admin, before as Row, qty);
        audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), picked: { reason, qty, note }, stock_movement: movementId, changes: auditDiff({ qty: all }, { qty: Math.max(0, left) }) } });
        await writeAuditMany(admin, audits);
        await syncLocations(admin, [before.sku_id as string]);
        return NextResponse.json({ error: null, movement_id: movementId, left });
      }
      case "undo_stock_move": {
        // ปุ่มย้อนของการโอน/ตัดสต็อกจากคลัง 3D: โพสต์รายการกลับทาง 1 ครั้ง (ย้อนซ้ำไม่ได้)
        if (!isUuid(body.movement_id)) throw new Bad("ไม่พบรายการสต็อก");
        const { data: mv } = await admin.from("erp_playground_stock_movements").select("id, movement_type, product_id, from_warehouse_id, to_warehouse_id, qty, reference_type, product_sku").eq("id", body.movement_id).maybeSingle();
        if (!mv || !(STOCK_REFS as readonly string[]).includes(String(mv.reference_type))) throw new Bad("ย้อนได้เฉพาะรายการสต็อกที่ทำจากคลัง 3D", 409);
        const { data: done } = await admin.from("erp_playground_stock_movements").select("id").eq("reference_type", "wh_bin_undo").eq("reference_id", mv.id).limit(1);
        if ((done ?? []).length) throw new Bad("รายการนี้ย้อนไปแล้ว", 409);
        await needPerm(request, mv.movement_type === "transfer" ? "stock.create" : "stock.adjust", "ย้อนรายการสต็อก");
        const q = Number(mv.qty), base = { sku: String(mv.product_id), qty: q, ref: "wh_bin_undo", refId: String(mv.id), label: `ย้อนรายการคลัง 3D ${mv.product_sku ?? ""}`, actor: who.name };
        const id = mv.movement_type === "transfer" ? await stockPost(admin, { ...base, type: "transfer", from: mv.to_warehouse_id as string, to: mv.from_warehouse_id as string })
          : mv.movement_type === "out" ? await stockPost(admin, { ...base, type: "in", to: mv.from_warehouse_id as string })
          : await stockPost(admin, { ...base, type: "out", from: mv.to_warehouse_id as string });
        audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(mv.id), actorId: who.id, actorName: who.name, metadata: { label: "ย้อนรายการสต็อกจากคลัง 3D", stock_movement: id, undo_of: mv.id } });
        break;
      }
      case "count_bins": {
        // ข้อเสนอ 6: ใบนับรายชั้นวาง/ตู้ — แก้จำนวนในช่องตามที่นับได้ (0 = เอาออก) + เพิ่มของที่เจอแต่ยังไม่มีในรายการ
        const counts = (Array.isArray(body.counts) ? body.counts : []).slice(0, 500) as Row[];
        const adds = (Array.isArray(body.adds) ? body.adds : []).slice(0, 100) as Row[];
        const skus: (string | null)[] = [];
        let changed = 0;
        for (const c of counts) {
          if (!isUuid(c.id)) continue;
          const { data: before } = await admin.from(BIN_ITEMS).select("*").eq("id", c.id).maybeSingle();
          if (!before || before.deleted_at) continue;
          const q = Math.round(Math.max(0, Number(c.qty) || 0) * 1000) / 1000;
          if (Math.abs(q - Number(before.qty)) < 1e-9) continue;
          const { error } = q > 0 ? await admin.from(BIN_ITEMS).update({ qty: q, updated_at: new Date().toISOString() }).eq("id", c.id)
            : await admin.from(BIN_ITEMS).update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", c.id);
          if (error) throw new Bad("บันทึกผลนับไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: q > 0 ? "update" : "delete", entityType: "wh_bin_item", entityId: String(c.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), counted: true, soft: q <= 0, changes: auditDiff({ qty: Number(before.qty) }, { qty: q }) } });
          skus.push(before.sku_id as string); changed++;
        }
        for (const a of adds) {
          const f = cleanBinFields(a as Partial<WhBinItem>);
          if (!f) continue;
          const spot = await rackSpot(admin, a);
          await putInBin(admin, spot, f, null, true, audits, who);
          skus.push(f.sku_id); changed++;
        }
        await writeAuditMany(admin, audits);
        await syncLocations(admin, skus);
        return NextResponse.json({ error: null, changed });
      }
      case "set_size": {
        // แก้จำนวนระดับ/ช่องของชั้นวาง/ตู้ 1 ที่ จากหน้านับสต๊อก (การ์ดช่องเก็บ · 2026-12-18) — ชั้นจริงมีระดับ/ช่องไม่ตรงผัง
        // แตะแค่ levels/bins (+ level_heights ของชั้นวางให้ยาวตาม) · ลดได้เฉพาะเมื่อช่องที่หายไม่มีของ/กล่อง · ตอบค่าเดิมไว้ย้อน
        // { kind: "rack" | "item", id, levels, bins }   (สิทธิ์ stock.layout_edit ที่หัว POST)
        const kind = body.kind === "rack" || body.kind === "item" ? body.kind : null;
        if (!kind || !isUuid(body.id)) throw new Bad("ข้อมูลไม่ถูกต้อง");
        const { data: before } = await admin.from(T[kind]).select("*").eq("id", body.id).is("deleted_at", null).maybeSingle();
        if (!before) throw new Bad("ไม่พบชั้นวาง/ตู้นี้ (อาจถูกลบไปแล้ว)", 404);
        const b = numify(before as Row) as Row;
        const h = holderOf(kind === "rack" ? { racks: [b as unknown as WhRack], items: [] } : { racks: [], items: [b as unknown as WhFloorItem] }, String(body.id));
        if (!h) throw new Bad("ที่นี้ยังไม่ได้เปิดเก็บสินค้า");
        if (h.perLevel || h.units.length > 1) throw new Bad("ที่เก็บแบบนี้ (ราวตะขอ / ชั้นเลื่อนหลายตู้) แก้ขนาดได้ในหน้าจัดผังเท่านั้น");
        const want = { levels: Math.round(Number(body.levels)), bins: Math.round(Number(body.bins)) };
        const next = kind === "rack" ? cleanRack({ ...(b as Partial<WhRack>), ...want, level_heights: null }) : cleanItem({ ...(b as Partial<WhFloorItem>), ...want });
        if (next.levels !== want.levels || next.bins !== want.bins) throw new Bad(`ขนาดนี้ตั้งไม่ได้ (ตั้งได้ ${next.levels} ระดับ × ${next.bins} ช่อง)`);
        // ชั้นบนสุด (ด้านบนชั้นวาง · ชั้นวางเท่านั้น) — ไม่ส่ง = คงเดิม
        //   ชั้นวาง = คอลัมน์ top_usable · ชั้น/ตู้จากคลัง = bin_cfg.top
        const cfg = (b.bin_cfg ?? null) as { top?: boolean; store?: boolean } | null;
        const topNow = kind === "rack" ? b.top_usable === true : cfg?.top === true;
        const canTop = kind === "rack" || (isObjKind(String(b.kind) as WhFloorItem["kind"]) && cfg?.store === true);
        const topWant = canTop ? (typeof body.top_usable === "boolean" ? body.top_usable : topNow) : false;
        const prev = { levels: Number(b.levels), bins: Number(b.bins), ...(canTop ? { top_usable: topNow } : {}) };
        const wantAll = { ...want, ...(canTop ? { top_usable: topWant } : {}) };
        if (prev.levels === want.levels && prev.bins === want.bins && topNow === topWant) return NextResponse.json({ error: null, changed: 0, prev });
        // ช่องที่จะหายต้องว่าง (ของวางตรง + กล่อง)
        const col = kind === "rack" ? "rack_id" : "item_id";
        const [{ data: inBins }, { data: inBoxes }] = await Promise.all([
          admin.from(BIN_ITEMS).select("level, bin").eq(col, body.id).is("deleted_at", null),
          kind === "rack" ? admin.from(BOXES).select("level, bin").eq("rack_id", body.id).is("deleted_at", null) : Promise.resolve({ data: [] as Row[] }),
        ]);
        const outside = [...((inBins ?? []) as Row[]), ...((inBoxes ?? []) as Row[])].filter((x) => Number(x.level) > want.levels + (topWant ? 1 : 0) || Number(x.bin) > want.bins);
        if (outside.length) {
          const where = [...new Set(outside.map((x) => `${x.level}-${x.bin}`))].slice(0, 5).join(", ");
          throw new Bad(`ลดไม่ได้ — ยังมีของในช่องที่จะหาย (${where}) ย้ายของออกก่อน`, 409);
        }
        const patch: Row = { levels: want.levels, bins: want.bins, updated_at: new Date().toISOString() };
        if (canTop && kind === "rack") patch.top_usable = topWant;
        if (canTop && kind === "item") { const c = { ...(cfg ?? {}), store: true } as Record<string, unknown>; if (topWant) c.top = true; else delete c.top; patch.bin_cfg = c; }
        if (kind === "rack" && Array.isArray(b.level_heights)) {
          const lh = (b.level_heights as number[]).slice(0, want.levels);
          while (lh.length < want.levels) lh.push(lh[lh.length - 1] ?? DEFAULT_LEVEL_H);
          patch.level_heights = lh;
        }
        const { error } = await admin.from(T[kind]).update(patch).eq("id", body.id);
        if (error) throw new Bad("บันทึกขนาดไม่ได้ ลองใหม่อีกครั้ง", 500);
        await writeAuditMany(admin, [{ action: "update", entityType: ENTITY[kind], entityId: String(body.id), actorId: who.id, actorName: who.name,
          metadata: { label: labelOf(kind, b), via: "count_bin_card", changes: auditDiff(prev, wantAll) } }]);
        return NextResponse.json({ error: null, changed: 1, prev, next: wantAll });
      }
      case "set_zone": {
        // ตั้งโซนสต็อกให้ชั้นวาง/ตู้ทีละหลายตัว (ป๊อป "เปิดรอบนับชั้น" · ค่าเดียวกับช่อง "โซนสต็อก" ในโหมดจัดผัง)
        // แตะแค่ warehouse_id — ไม่ส่งทั้งชั้น (กันทับงานจัดผังของคนอื่น) · ตอบค่าเดิมกลับไว้ย้อน
        // { holders: [{ kind: "rack" | "item", id, warehouse_id: uuid | null }] }   (สิทธิ์ stock.layout_edit ที่หัว POST)
        const list = (Array.isArray(body.holders) ? body.holders : []).slice(0, 200) as Row[];
        if (!list.length) throw new Bad("เลือกชั้นวางก่อน");
        const zoneIds = [...new Set(list.map((h) => h.warehouse_id).filter((z) => z != null))];
        if (!zoneIds.every(isUuid) || !list.every((h) => (h.kind === "rack" || h.kind === "item") && isUuid(h.id))) throw new Bad("ข้อมูลไม่ถูกต้อง");
        if (zoneIds.length) {
          const { data: zs } = await admin.from("erp_playground_warehouses").select("id").in("id", zoneIds as string[]).eq("active", true);
          if ((zs ?? []).length !== zoneIds.length) throw new Bad("ไม่พบโซนสต็อกนี้", 404);
        }
        const prev: { kind: string; id: string; warehouse_id: string | null }[] = [];
        const holderIds: string[] = [];
        for (const h of list) {
          const kind = h.kind as "rack" | "item";
          const { data: before } = await admin.from(T[kind]).select("*").eq("id", h.id).is("deleted_at", null).maybeSingle();
          if (!before) continue;
          const to = (h.warehouse_id as string | null) ?? null;
          if ((before.warehouse_id ?? null) === to) continue;
          const { error } = await admin.from(T[kind]).update({ warehouse_id: to, updated_at: new Date().toISOString() }).eq("id", h.id);
          if (error) throw new Bad("บันทึกโซนไม่ได้ ลองใหม่อีกครั้ง", 500);
          prev.push({ kind, id: String(h.id), warehouse_id: (before.warehouse_id as string | null) ?? null });
          holderIds.push(String(h.id));
          audits.push({ action: "update", entityType: ENTITY[kind], entityId: String(h.id), actorId: who.id, actorName: who.name,
            metadata: { label: labelOf(kind, before as Row), via: "floor_count_pop", changes: auditDiff({ warehouse_id: before.warehouse_id ?? null }, { warehouse_id: to }) } });
        }
        await writeAuditMany(admin, audits);
        if (holderIds.length) {
          // รหัสช่องในยอดคงเหลือคิดตามโซน — ของที่วางอยู่ในชั้นวางเหล่านี้ต้องคิดใหม่
          const [{ data: a }, { data: b }] = await Promise.all([
            admin.from(BIN_ITEMS).select("sku_id").in("rack_id", holderIds).is("deleted_at", null),
            admin.from(BIN_ITEMS).select("sku_id").in("item_id", holderIds).is("deleted_at", null),
          ]);
          await syncLocations(admin, [...((a ?? []) as Row[]), ...((b ?? []) as Row[])].map((x) => x.sku_id as string));
        }
        return NextResponse.json({ error: null, changed: prev.length, prev });
      }
      case "adjust_to_located": {
        // หลังนับ: ปรับยอดระบบของ SKU ในโซน = ของในช่องรวมทุกช่องของโซนนั้น (คำนวณที่เซิร์ฟเวอร์เอง ไม่เชื่อตัวเลขจากเครื่อง)
        if (!isUuid(body.sku_id) || !isUuid(body.warehouse_id)) throw new Bad("ข้อมูลไม่ครบ");
        await needPerm(request, "stock.adjust", "ปรับยอดสต็อก");
        const [rk, it, bi, bx, bal] = await Promise.all([
          allRows((a, z) => admin.from(T.rack).select("id").eq("warehouse_id", body.warehouse_id).is("deleted_at", null).order("id").range(a, z)),
          allRows((a, z) => admin.from(T.item).select("id").eq("warehouse_id", body.warehouse_id).is("deleted_at", null).order("id").range(a, z)),
          allRows((a, z) => admin.from(BIN_ITEMS).select("id, rack_id, item_id, qty").eq("sku_id", body.sku_id).is("deleted_at", null).order("id").range(a, z)),
          allRows((a, z) => admin.from(BOXES).select("id, rack_id, contents").not("rack_id", "is", null).is("deleted_at", null).order("id").range(a, z)),
          admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("product_id", body.sku_id).eq("warehouse_id", body.warehouse_id).maybeSingle(),
        ]);
        // โหลดไม่ครบ/พัง = ห้ามปรับยอด (เคยนับของในช่องได้ 0 แล้วตัดสต็อกออกผิด)
        if (rk.error || it.error || bi.error || bx.error || bal.error) throw new Bad("โหลดของในช่องไม่ครบ ยังไม่ได้ปรับยอด ลองใหม่อีกครั้ง", 503);
        const holders = new Set([...((rk.data ?? []) as Row[]), ...((it.data ?? []) as Row[])].map((x) => String(x.id)));
        let located = 0;
        for (const r of (bi.data ?? []) as Row[]) if (holders.has(String(r.rack_id ?? r.item_id))) located += Number(r.qty);
        for (const b of (bx.data ?? []) as Row[]) if (holders.has(String(b.rack_id))) for (const l of cleanBoxLines(b.contents)) if (l.sku_id === body.sku_id) located += l.qty;
        located = Math.round(located * 1000) / 1000;
        const sys = Number(bal.data?.qty_on_hand ?? 0);
        const diff = Math.round((located - sys) * 1000) / 1000;
        if (Math.abs(diff) < 1e-9) return NextResponse.json({ error: null, movement_id: null, sys, located });
        const movementId = await stockPost(admin, diff > 0
          ? { type: "in", sku: String(body.sku_id), to: String(body.warehouse_id), qty: diff, ref: "wh_bin_count", refId: String(body.warehouse_id), label: "ปรับตามผลนับในคลัง 3D", actor: who.name }
          : { type: "out", sku: String(body.sku_id), from: String(body.warehouse_id), qty: -diff, ref: "wh_bin_count", refId: String(body.warehouse_id), label: "ปรับตามผลนับในคลัง 3D", actor: who.name });
        audits.push({ action: "update", entityType: "wh_bin_item", entityId: String(body.sku_id), actorId: who.id, actorName: who.name, metadata: { label: `ปรับยอดสต็อกตามผลนับ ${await ZONE_CODE(admin, String(body.warehouse_id))}`, stock_movement: movementId, changes: auditDiff({ qty_on_hand: sys }, { qty_on_hand: located }) } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, movement_id: movementId, sys, located });
      }
      case "delete_bin_item": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบรายการ");
        const { data: before } = await admin.from(BIN_ITEMS).select("*").eq("id", body.id).maybeSingle();
        if (!before) throw new Bad("ไม่พบรายการ", 404);
        if (before.deleted_at) break;
        const now = new Date().toISOString();
        const { error } = await admin.from(BIN_ITEMS).update({ deleted_at: now, updated_at: now }).eq("id", body.id);
        if (error) throw new Bad("ลบไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "delete", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(before as Row), soft: true } });
        await writeAuditMany(admin, audits); audits.length = 0;
        await syncLocations(admin, [before.sku_id as string]);
        break;
      }
      case "restore_bin_state": {
        // ปุ่มย้อนของการใส่/ย้าย/หยิบ: คืนแถวเดิม (ที่วาง + จำนวน) แล้วเอาแถวที่การกระทำนั้นสร้างขึ้นออก (สต็อกย้อนแยกด้วย undo_stock_move)
        const list = Array.isArray(body.items) ? (body.items as Row[]).slice(0, 20) : [];
        const remove = (Array.isArray(body.remove) ? body.remove : []).filter(isUuid).slice(0, 20) as string[];
        const skus: (string | null)[] = [];
        if (remove.length) {
          const { data: gone } = await admin.from(BIN_ITEMS).select("sku_id").in("id", remove);
          skus.push(...((gone ?? []) as Row[]).map((x) => x.sku_id as string));
          const { error } = await admin.from(BIN_ITEMS).delete().in("id", remove);
          if (error) throw new Bad("ย้อนไม่ได้ ลองใหม่อีกครั้ง", 500);
        }
        for (const v of list) {
          const f = cleanBinFields(v as Partial<WhBinItem>);
          if (!f || !isUuid(v.id)) continue;
          const spot = await rackSpot(admin, v);
          const { error } = await admin.from(BIN_ITEMS).upsert({ id: v.id, ...spotCols(spot), ...f, deleted_at: null, updated_at: new Date().toISOString() }, { onConflict: "id" });
          if (error) throw new Bad("ย้อนไม่ได้ ลองใหม่อีกครั้ง", 500);
          skus.push(f.sku_id);
          audits.push({ action: "restore", entityType: "wh_bin_item", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel({ ...v, ...f } as Row), undo: true } });
        }
        for (const id of remove) audits.push({ action: "delete", entityType: "wh_bin_item", entityId: id, actorId: who.id, actorName: who.name, metadata: { label: "ย้อนการใส่/ย้ายของในช่อง", undo: true } });
        await writeAuditMany(admin, audits); audits.length = 0;
        await syncLocations(admin, skus);
        break;
      }
      case "move_box": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบกล่อง");
        const { data: before } = await admin.from(BOXES).select("*").eq("id", body.id).maybeSingle();
        if (!before || before.deleted_at) throw new Bad("ไม่พบกล่อง (อาจถูกลบไปแล้ว)", 404);
        const from = placeOf(before as Row);
        const to = await checkPlace(admin, body);
        if (to.floor_id !== from.floor_id && !body.cross_floor) throw new Bad("ย้ายกล่องข้ามชั้นอาคารยังไม่รองรับ — ย้ายภายในชั้นเดียวกัน", 409);
        const same = from.stack_id === to.stack_id && from.rack_id === to.rack_id && from.level === to.level && from.bin === to.bin;
        if (same) break;
        const layer = await topLayer(admin, to, String(body.id));
        const { error } = await admin.from(BOXES).update({ ...to, layer, updated_at: new Date().toISOString() }).eq("id", body.id);
        if (error) throw new Bad("ย้ายกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        await compact(admin, from);
        audits.push({ action: "update", entityType: "wh_box", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${before.code}`, changes: auditDiff({ ...from, layer: before.layer } as Row, { ...to, layer } as Row) } });
        break;
      }
      case "delete_box": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบกล่อง");
        const { data: before } = await admin.from(BOXES).select("*").eq("id", body.id).maybeSingle();
        if (!before) throw new Bad("ไม่พบกล่อง", 404);
        if (before.deleted_at) break;
        const now = new Date().toISOString();
        const { error } = await admin.from(BOXES).update({ deleted_at: now, updated_at: now }).eq("id", body.id);
        if (error) throw new Bad("ลบกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        await compact(admin, placeOf(before as Row));
        audits.push({ action: "delete", entityType: "wh_box", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${before.code}`, soft: true } });
        break;
      }
      case "save_box_size": {
        const v = (body.size ?? {}) as Row;
        if (!isUuid(v.id)) throw new Bad("รหัสขนาดไม่ถูกต้อง");
        const cm = (x: unknown) => Math.round(Math.min(BOX_CM[1], Math.max(BOX_CM[0], Number(x) || 0)) * 10) / 10;
        const clean = { name: String(v.name ?? "").trim().slice(0, 30) || "ขนาดของเรา", name_en: String(v.name_en ?? "").trim().slice(0, 40) || null, w_cm: cm(v.w_cm), d_cm: cm(v.d_cm), h_cm: cm(v.h_cm), kind: v.kind === "bin" ? "bin" : "box" };
        const { data: before } = await admin.from(BOX_SIZES).select("*").eq("id", v.id).maybeSingle();
        const { error } = await admin.from(BOX_SIZES).upsert({ id: v.id, ...clean, deleted_at: null, updated_at: new Date().toISOString() }, { onConflict: "id" });
        if (error) throw new Bad("บันทึกขนาดกล่องไม่ได้", 500);
        audits.push(before
          ? { action: before.deleted_at ? "restore" : "update", entityType: "wh_box_size", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: clean.name, changes: auditDiff({ name: before.name, name_en: before.name_en ?? null, w_cm: Number(before.w_cm), d_cm: Number(before.d_cm), h_cm: Number(before.h_cm) }, clean) } }
          : { action: "create", entityType: "wh_box_size", entityId: String(v.id), actorId: who.id, actorName: who.name, metadata: { label: clean.name } });
        break;
      }
      // เปลี่ยนขนาดกล่องหลายใบพร้อมกัน (ทั้งกอง/ทั้งชั้นวาง/ทั้งระดับ · ย้อนกลับ = ส่งขนาดเดิมแต่ละใบกลับมา)
      case "resize_boxes": {
        const list = (Array.isArray(body.boxes) ? body.boxes : []) as Row[];
        if (!list.length || list.length > 300) throw new Bad("เลือกกล่อง 1–300 ใบ");
        const cm = (x: unknown) => Math.round(Math.min(BOX_CM[1], Math.max(BOX_CM[0], Number(x) || 0)) * 10) / 10;
        const ids = list.map((x) => x.id).filter(isUuid) as string[];
        const { data: befores } = await admin.from(BOXES).select("id, code, w_cm, d_cm, h_cm, size_name, deleted_at").in("id", ids);
        const now = new Date().toISOString();
        for (const x of list) {
          const before = (befores ?? []).find((b) => b.id === x.id);
          if (!before || before.deleted_at) continue;
          const next = { w_cm: cm(x.w_cm), d_cm: cm(x.d_cm), h_cm: cm(x.h_cm), size_name: String(x.size_name ?? "").slice(0, 40) };
          const changes = auditDiff({ w_cm: Number(before.w_cm), d_cm: Number(before.d_cm), h_cm: Number(before.h_cm), size_name: before.size_name ?? "" }, next);
          if (!changes.length) continue;
          const { error } = await admin.from(BOXES).update({ ...next, updated_at: now }).eq("id", before.id);
          if (error) throw new Bad("เปลี่ยนขนาดกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "update", entityType: "wh_box", entityId: String(before.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${before.code}`, bulk: true, changes } });
        }
        const { data: rows } = await admin.from(BOXES).select(BOX_COLS).in("id", ids);
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, boxes: (rows ?? []).map((b) => boxNum(b as Row)) });
      }
      case "delete_box_size": {
        if (!isUuid(body.id)) throw new Bad("ไม่พบขนาด");
        const now = new Date().toISOString();
        const { data: row } = await admin.from(BOX_SIZES).select("name, deleted_at").eq("id", body.id).maybeSingle();
        if (!row || row.deleted_at) break;
        const { error } = await admin.from(BOX_SIZES).update({ deleted_at: now, updated_at: now }).eq("id", body.id);
        if (error) throw new Bad("ลบขนาดไม่ได้", 500);
        audits.push({ action: "delete", entityType: "wh_box_size", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: String(row.name), soft: true } });
        break;
      }
      case "restore": {
        if (body.kind === "bin_item") {
          // คืนของในช่อง: ชั้นวางเดิมต้องยังอยู่ และยังมีช่องนั้น
          if (!isUuid(body.id)) throw new Bad("ไม่พบรายการ");
          const { data: row } = await admin.from(BIN_ITEMS).select("*").eq("id", body.id).maybeSingle();
          if (!row) throw new Bad("ไม่พบรายการ", 404);
          if (!row.deleted_at) break;
          await rackSpot(admin, row as Row).catch(() => { throw new Bad("ชั้นวาง/ตู้ หรือช่องเดิมของรายการนี้ไม่มีแล้ว คืนชั้นวาง/ตู้ก่อน", 409); });
          const { error } = await admin.from(BIN_ITEMS).update({ deleted_at: null, updated_at: new Date().toISOString() }).eq("id", body.id);
          if (error) throw new Bad("คืนไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "restore", entityType: "wh_bin_item", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: binLabel(row as Row) } });
          await writeAuditMany(admin, audits); audits.length = 0;
          await syncLocations(admin, [row.sku_id as string]);
          break;
        }
        if (body.kind === "box") {
          // คืนกล่อง: ที่เดิมต้องยังอยู่ · วางกลับบนสุด
          if (!isUuid(body.id)) throw new Bad("ไม่พบกล่อง");
          const { data: row } = await admin.from(BOXES).select("*").eq("id", body.id).maybeSingle();
          if (!row) throw new Bad("ไม่พบกล่อง", 404);
          if (!row.deleted_at) break;
          const pl = await checkPlace(admin, row as Row).catch(() => { throw new Bad("กอง/ชั้นวางเดิมของกล่องนี้ถูกลบไปแล้ว คืนกอง/ชั้นวางก่อน", 409); });
          const layer = await topLayer(admin, pl);
          const { error } = await admin.from(BOXES).update({ deleted_at: null, layer, updated_at: new Date().toISOString() }).eq("id", body.id);
          if (error) throw new Bad("คืนไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: "restore", entityType: "wh_box", entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: `กล่อง ${row.code}` } });
          break;
        }
        const kind = body.kind as TK;
        if (!(kind in T) || !isUuid(body.id)) throw new Bad("ไม่พบรายการ");
        const { data: row } = await admin.from(T[kind]).select("*").eq("id", body.id).maybeSingle();
        if (!row) throw new Bad("ไม่พบรายการ", 404);
        if (!row.deleted_at) break;   // คืนไปแล้ว
        const p = PARENT[kind];
        if (p) await mustLive(admin, p.kind, row[p.col]).catch(() => { throw new Bad("ที่อยู่เดิมถูกลบไปแล้ว คืนตัวที่ใหญ่กว่าก่อน (เช่น คืนตึกก่อนคืนชั้น)", 409); });
        // วางของ: ที่เดิมต้องยังว่าง (ตึกในสาขา / ชั้นวางและโซนพื้นในชั้น)
        if (kind === "building" || kind === "rack" || kind === "zone") {
          const { data: sibs } = await admin.from(T[kind]).select("id, pos_x, pos_y, width, depth").eq(p!.col, row[p!.col]).is("deleted_at", null);
          const me = numify(row) as unknown as { id: string; pos_x: number; pos_y: number; width: number; depth: number };
          if (!canPlace(me, ((sibs ?? []) as Row[]).map((x) => numify(x)) as unknown as typeof me[], Infinity, Infinity))
            throw new Bad("ที่เดิมมีของอื่นวางอยู่แล้ว ย้ายของนั้นออกก่อนแล้วค่อยคืน", 409);
        }
        const { error } = await admin.from(T[kind]).update({ deleted_at: null, updated_at: new Date().toISOString() }).eq("id", body.id);
        if (error) throw new Bad("คืนไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "restore", entityType: ENTITY[kind], entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row as Row) } });
        break;
      }
      default:
        throw new Bad("ไม่รู้จักคำสั่งนี้");
    }
  } catch (e) {
    if (audits.length) await writeAuditMany(admin, audits);   // ส่วนที่บันทึกไปแล้วก่อนพลาด ต้องมีประวัติ
    if (e instanceof Bad) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[inventory/layout]", e);
    return NextResponse.json({ error: "บันทึกผังไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  if (audits.length) await writeAuditMany(admin, audits);
  return NextResponse.json({ error: null, changed: audits.length });
}
