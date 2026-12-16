import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { onNewItemDeleted, syncNewItemPhotoSubtask } from "@/lib/stock-count-photo-task-server";
import { fetchAllPages } from "@/lib/fetch-all";
import { applyNewItemParent } from "@/lib/count-item-edit-server";
import { openScopeParts, updatePart } from "@/lib/stock-count-parts-server";
import { cleanPartInput, type CountPart } from "@/lib/stock-count-parts";
import { isTrialNewItem, TRIAL_BLOCK_MSG } from "@/lib/stock-count-trial-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type CountSession = {
  id: string; count_no: string | null; warehouse_id: string | null;
  warehouse_code: string | null; warehouse_name: string | null;
  status: string; note: string | null; created_at: string; applied_at: string | null;
  /** ส่วนนับจากผังคลัง 3D (ขอบเขต + คนนับ) · lib/stock-count-parts */
  parts?: CountPart[] | null;
  /** รอบทดลอง (lib/stock-count-trial) — นับ/สแกนจริง แต่ปรับสต๊อกจริงไม่ได้ · ไม่เข้ารายงาน */
  is_trial?: boolean | null;
  trial_converted_at?: string | null;
};
export type CountLine = {
  id: string; product_id: string | null; product_sku: string | null; product_name: string | null;
  system_qty: number; counted_qty: number | null;
  /** รหัสช่องจากผังคลัง 3D (เช่น A-2F-A-03-2-1) · null = ยังไม่ระบุ / ยังไม่มีบนผัง */
  location_code?: string | null;
  /** สินค้าใหม่ที่ยังไม่มี SKU (รหัสชั่วคราว NEW-xxxx อยู่ใน product_sku) · เชื่อม SKU แล้ว = product_id มีค่า */
  new_item_id?: string | null;
  note?: string | null; counted_by?: string | null; counted_at?: string | null;
  /** ของเสีย / ตัวอย่างที่เจอในช่องนี้ (ไม่รวมใน counted_qty · สเปก A3) — ปิดรอบ: เสีย → WH-SCRAP · ตัวอย่าง → ตัดจ่าย */
  damaged_qty?: number | null; sample_qty?: number | null;
};
/** สินค้าใหม่ที่เจอตอนนับ (ยังไม่มี SKU) — ตาราง erp_stock_count_new_items */
export type CountNewItem = {
  id: string; count_id: string | null; temp_code: string; name: string | null;
  data: Record<string, unknown>; images: { key: string; primary?: boolean; slot?: "product" | "detail" | "size" }[];
  status: "pending" | "linked" | "cancelled"; linked_sku_id: string | null; linked_at: string | null;
  created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};
/** สรุป SKU สำหรับรายการที่บันทึกแล้วในหน้านับ (GET ?id=&with_sku=1) */
export type CountSkuSummary = {
  id: string; code: string; barcode: string | null; name_th: string | null; list_price: number | null;
  cover_image_r2_key: string | null; color: string | null; hardware: string | null; description: string | null;
};
const SKU_SUMMARY_COLS = "id, code, barcode, name_th, list_price, cover_image_r2_key, color, hardware, description";
const NEW_ITEM_FIELDS = ["name", "data", "images"] as const;
const pickNewItem = (r: Record<string, unknown>) => Object.fromEntries(NEW_ITEM_FIELDS.map((k) => [k, r[k]]));

type Admin = ReturnType<typeof supabaseAdmin>;

/**
 * รอบนับที่ "ยังนับอยู่" เท่านั้นที่แก้ได้ (สแกน/เพิ่ม/ลบรายการ/กรอกจำนวน/ยืนยันปรับ)
 * ฟังก์ชันในฐานข้อมูลกันแค่รอบที่ปรับแล้ว ไม่รู้จัก "ยกเลิก" → ต้องกันที่ชั้นนี้ ไม่งั้นรอบที่ยกเลิกยังปรับสต๊อกได้
 * คืนข้อความ error (ภาษาคน) หรือ null = แก้ได้
 */
async function lockedReason(admin: Admin, countId: unknown): Promise<string | null> {
  if (!countId) return "ไม่พบรอบนับ";
  const { data } = await admin.from("erp_stock_counts").select("status, count_no").eq("id", String(countId)).maybeSingle();
  if (!data) return "ไม่พบรอบนับ";
  if (data.status === "cancelled") return `รอบนับ ${data.count_no ?? ""} ถูกยกเลิกแล้ว — ถ้าจะนับต่อ กด "เปิดกลับมานับต่อ" ก่อน`;
  if (data.status === "applied") return `รอบนับ ${data.count_no ?? ""} ปรับสต๊อกไปแล้ว แก้ไม่ได้`;
  return null;
}
async function countIdOfLine(admin: Admin, lineId: unknown): Promise<string | null> {
  if (!lineId) return null;
  const { data } = await admin.from("erp_stock_count_lines").select("count_id").eq("id", String(lineId)).maybeSingle();
  return data?.count_id ? String(data.count_id) : null;
}
async function whMap(admin: Admin, ids: (string | null)[]) {
  const uniq = [...new Set(ids.filter(Boolean))] as string[];
  if (!uniq.length) return new Map<string, { code: string; name: string }>();
  const { data } = await admin.from("erp_playground_warehouses").select("id, code, name").in("id", uniq);
  return new Map((data ?? []).map((w) => [w.id as string, { code: w.code as string, name: w.name as string }]));
}

// GET ?id=  → หัว+รายการ · GET → ลิสต์รอบนับ
/**
 * ของเสีย/ตัวอย่างของบรรทัดนับ (สเปก A3) — ไม่ส่งมา = ไม่แตะค่าเดิม · ว่าง/null = 0 · ต้องเป็น 0 ขึ้นไป
 * นับจริง 100 = counted_qty 90 + damaged_qty 9 + sample_qty 1 (ห้ามใส่ 100 ในช่องนับ)
 */
function extraQtys(body: Record<string, unknown>): { patch: { damaged_qty?: number; sample_qty?: number }; error: string | null } {
  const patch: { damaged_qty?: number; sample_qty?: number } = {};
  for (const k of ["damaged_qty", "sample_qty"] as const) {
    if (body[k] === undefined) continue;
    const v = body[k] === null || body[k] === "" ? 0 : Number(body[k]);
    if (!isFinite(v) || v < 0) return { patch, error: k === "damaged_qty" ? "ของเสียต้องเป็น 0 ขึ้นไป" : "ตัวอย่างต้องเป็น 0 ขึ้นไป" };
    patch[k] = v;
  }
  return { patch, error: null };
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const id = new URL(request.url).searchParams.get("id");

  if (id) {
    const { data: s } = await admin.from("erp_stock_counts").select("*").eq("id", id).maybeSingle();
    if (!s) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 404 });
    const wm = await whMap(admin, [s.warehouse_id as string]);
    const w = wm.get(s.warehouse_id as string);
    const [lines, { data: newItems }] = await Promise.all([
      fetchAllPages<CountLine>((from, to) => admin.from("erp_stock_count_lines").select("*").eq("count_id", id)
        .order("product_sku", { ascending: true }).order("location_code", { ascending: true }).order("id", { ascending: true }).range(from, to)),
      admin.from("erp_stock_count_new_items").select("*").eq("count_id", id).is("deleted_at", null).order("created_at", { ascending: true }),
    ]);
    // with_sku=1 (หน้านับ S1) → สรุป SKU ของบรรทัดที่นับแล้ว ไว้โชว์สถานะ "ข้อมูลขาย / พร้อมพิมพ์ฉลาก" ในรายการที่บันทึกแล้ว
    let skus: CountSkuSummary[] | undefined;
    if (new URL(request.url).searchParams.get("with_sku") === "1") {
      const ids = [...new Set(lines.filter((l) => l.counted_qty != null && l.product_id).map((l) => l.product_id as string))];
      skus = [];
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await admin.from("skus_v2").select(SKU_SUMMARY_COLS).in("id", ids.slice(i, i + 200));
        skus.push(...((data ?? []) as unknown as CountSkuSummary[]));
      }
    }
    return NextResponse.json({
      session: { ...s, warehouse_code: w?.code ?? null, warehouse_name: w?.name ?? null } as CountSession,
      lines, new_items: (newItems ?? []) as CountNewItem[], ...(skus ? { skus } : {}), error: null,
    });
  }

  const { data: rows } = await admin.from("erp_stock_counts").select("*").order("created_at", { ascending: false }).limit(100);
  const wm = await whMap(admin, (rows ?? []).map((r) => r.warehouse_id as string));
  const sessions = (rows ?? []).map((r) => {
    const w = wm.get(r.warehouse_id as string);
    return { ...r, warehouse_code: w?.code ?? null, warehouse_name: w?.name ?? null } as CountSession;
  });
  return NextResponse.json({ sessions, error: null });
}

// POST { action: open | open_scope | part | save | apply | scan | add_line | add_needed | import_lines | put_line | save_new_item | delete_new_item | restore_new_item | link_new_item | delete_line | cancel | reopen }
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;

  if (action === "open") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    // warehouse_code = ปุ่มลัด "นับคลังออนไลน์" (หน้าสต็อกขายออนไลน์) — หา id จากรหัสคลัง
    let whId = body.warehouse_id as string | undefined;
    if (!whId && typeof body.warehouse_code === "string" && body.warehouse_code) {
      const { data: w } = await admin.from("erp_playground_warehouses").select("id").eq("code", body.warehouse_code).maybeSingle();
      whId = (w as { id?: string } | null)?.id;
    }
    if (!whId) return NextResponse.json({ error: "เลือกคลังก่อน" }, { status: 400 });
    // เปิดรอบ + ชนิด (จริง/ทดลอง) ในทรานแซกชันเดียว — ไม่มีช่วงที่รอบทดลองเป็นรอบจริง (โหมดทดลองนับ · lib/stock-count-trial)
    const { data, error } = await admin.rpc("erp_stock_count_open_kind", { p_warehouse_id: whId, p_actor: actor, p_trial: body.trial === true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (body.trial === true) await writeAudit(admin, { action: "create", entityType: "erp_stock_counts", entityId: String(data), actorId: user?.id ?? null, actorName: actor, metadata: { trial: true, warehouse_id: whId } });
    return NextResponse.json({ id: data, error: null });
  }

  // เปิดรอบนับจากขอบเขตในผังคลัง 3D (ตึก/ชั้น/โซน/ชั้นวาง) → แยกตามโซน · โซนที่มีรอบกำลังนับ = เพิ่มเป็นส่วนนับ · ไม่มี = เปิดรอบใหม่
  //   ซ้อนกับส่วนที่มีคนนับอยู่ = 409 + overlaps (ยังไม่เขียน) · ส่ง allow_overlap = นับร่วม
  if (action === "open_scope") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const inp = cleanPartInput({ holders: body.holders, by: body.by, by_name: body.by_name });
    if (!inp) return NextResponse.json({ error: "เลือกชั้นวางอย่างน้อย 1 ตัว" }, { status: 400 });
    const r = await openScopeParts(admin, { id: user?.id ?? null, email: actor }, { holders: inp.holders, by: inp.by, by_name: inp.by_name, allowOverlap: body.allow_overlap === true, trial: body.trial === true });
    const { status, ...rest } = r;
    return NextResponse.json({ error: null, ...rest }, { status });
  }

  // ส่วนนับ: ยกเลิก (ไม่ลบ) / เปิดกลับ / เปลี่ยนคนนับ
  if (action === "part") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const op = String(body.op ?? "");
    if (!body.count_id || !body.part_id || !["cancel", "restore", "set_by"].includes(op)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
    const str = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);
    const r = await updatePart(admin, { id: user?.id ?? null, email: actor }, await apiCan(request, "stock.adjust"),
      { countId: String(body.count_id), partId: String(body.part_id), op: op as "cancel" | "restore" | "set_by", by: str(body.by, 200), by_name: str(body.by_name, 120) });
    const { status, ...rest } = r;
    return NextResponse.json({ error: null, ...rest }, { status });
  }

  if (action === "save") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!body.line_id) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 400 });
    const locked = await lockedReason(admin, await countIdOfLine(admin, body.line_id));
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const extra = extraQtys(body);
    if (extra.error) return NextResponse.json({ error: extra.error }, { status: 400 });
    const upd: Record<string, unknown> = { ...extra.patch };
    if (body.counted_qty !== undefined) {
      const val = body.counted_qty === null || body.counted_qty === "" ? null : Number(body.counted_qty);
      if (val != null && (!isFinite(val) || val < 0)) return NextResponse.json({ error: "จำนวนที่นับต้องเป็น 0 ขึ้นไป" }, { status: 400 });
      upd.counted_qty = val;
    }
    if (!Object.keys(upd).length) return NextResponse.json({ error: "ไม่มีค่าที่ต้องบันทึก" }, { status: 400 });
    const { data: prev } = await admin.from("erp_stock_count_lines").select("count_id, product_sku, location_code, counted_qty, damaged_qty, sample_qty").eq("id", body.line_id).maybeSingle();
    const { error } = await admin.from("erp_stock_count_lines").update(upd).eq("id", body.line_id);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    if (prev) {
      const p0 = prev as Record<string, unknown>;
      const before = Object.fromEntries(Object.keys(upd).map((k) => [k, p0[k] ?? null]));
      await writeAudit(admin, {
        action: "count_line_update", entityType: "erp_stock_count_lines", entityId: String(body.line_id), actorId: user?.id ?? null, actorName: actor,
        metadata: { count_id: p0.count_id, product_sku: p0.product_sku, location_code: p0.location_code, changes: auditDiff(before, upd) },
      });
    }
    return NextResponse.json({ error: null });
  }

  // ทางเก่า (ไม่มีหน้าจอใช้แล้ว) — ข้ามด่านตรวจครบทุกช่อง/พิมพ์ยืนยัน/สิทธิ์อนุมัติ → ปิด ให้ไปใช้ /api/inventory/count/round { action: "apply" }
  if (action === "apply") {
    return NextResponse.json({ error: "ปรับยอดจากรอบนับได้ที่แผง \"ปิดรอบ\" ในหน้านับสต๊อกเท่านั้น (ทางนี้ปิดแล้ว)" }, { status: 410 });
  }

  // สแกนบาร์โค้ด → หา SKU + นับ +1 (เพิ่ม line ถ้ายังไม่มี)
  if (action === "scan") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!body.count_id || !body.code) return NextResponse.json({ error: "ต้องมี count_id + code" }, { status: 400 });
    const locked = await lockedReason(admin, body.count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const { data, error } = await admin.rpc("erp_stock_count_scan", {
      p_count_id: body.count_id, p_code: String(body.code).trim(),
      p_location_code: typeof body.location_code === "string" ? body.location_code : null,
      p_client_key: typeof body.client_key === "string" && body.client_key ? body.client_key : null,
      p_actor: actor,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    if (!row?.found) return NextResponse.json({ found: false, error: null });
    return NextResponse.json({ found: true, line: { id: row.line_id, product_sku: row.product_sku, product_name: row.product_name, system_qty: Number(row.sys_qty), counted_qty: Number(row.cnt_qty) }, error: null });
  }

  // เพิ่มสินค้าเข้ารอบนับด้วยมือ (เลือกจาก picker)
  if (action === "add_line") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const count_id = body.count_id as string | undefined, product_id = body.product_id as string | undefined;
    if (!count_id || !product_id) return NextResponse.json({ error: "ต้องมี count_id + product_id" }, { status: 400 });
    const locked = await lockedReason(admin, count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const loc = typeof body.location_code === "string" && body.location_code.trim() ? body.location_code.trim() : null;
    let q = admin.from("erp_stock_count_lines").select("id, product_sku, product_name, system_qty, counted_qty, location_code").eq("count_id", count_id).eq("product_id", product_id);
    q = loc ? q.eq("location_code", loc) : q.is("location_code", null);
    const { data: exist } = await q.limit(1).maybeSingle();
    if (exist) return NextResponse.json({ line: exist, error: null });
    const { data: sku } = await admin.from("skus_v2").select("code, name_th").eq("id", product_id).maybeSingle();
    const { data: c } = await admin.from("erp_stock_counts").select("warehouse_id").eq("id", count_id).maybeSingle();
    const whId = (c as { warehouse_id?: string } | null)?.warehouse_id;
    let sysQty = 0;
    if (whId) { const { data: bal } = await admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("product_id", product_id).eq("warehouse_id", whId).maybeSingle(); sysQty = Number((bal as { qty_on_hand?: number } | null)?.qty_on_hand ?? 0); }
    const skuRow = sku as { code?: string; name_th?: string } | null;
    const { data: inserted, error } = await admin.from("erp_stock_count_lines")
      .insert({ count_id, product_id, product_sku: skuRow?.code ?? null, product_name: skuRow?.name_th ?? skuRow?.code ?? null, system_qty: sysQty, counted_qty: null, location_code: loc })
      .select("id, product_sku, product_name, system_qty, counted_qty, location_code").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ line: inserted, error: null });
  }

  // เติม "วัตถุดิบที่ใบสั่งผลิตต้องใช้" เข้ารอบนับทีเดียว (เฟส 0 — ตั้งยอดตั้งต้น)
  // เปิดรอบนับปกติจะได้เฉพาะของที่เคยมียอดในระบบ (ซึ่งยังว่าง) → ไม่งั้นต้องไล่เพิ่มเองทีละตัว 200+ รายการ
  if (action === "add_needed") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const count_id = body.count_id as string | undefined;
    if (!count_id) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });

    const { data: c } = await admin.from("erp_stock_counts").select("warehouse_id, status").eq("id", count_id).maybeSingle();
    const cnt = c as { warehouse_id?: string; status?: string } | null;
    if (!cnt) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 404 });
    // สถานะจริงของรอบที่กำลังนับ = "counting" (ตั้งโดย erp_stock_count_open) — เดิมเช็ก "open" ทำให้ปุ่มนี้ใช้ไม่ได้เลย
    const locked = await lockedReason(admin, count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });

    // รหัสวัตถุดิบที่ใบสั่งผลิต (ยังไม่จบ) ต้องใช้
    const { data: mos } = await admin.from("manufacturing_orders").select("mo_no")
      .eq("is_active", true).not("status", "in", "(cancelled,done)").limit(2000);
    const moNos = ((mos ?? []) as { mo_no: string }[]).map((m) => String(m.mo_no));
    if (moNos.length === 0) return NextResponse.json({ added: 0, skipped: 0, not_in_sku: 0, error: null });

    // ⚠️ `.limit(5000)` ไม่ช่วย — PostgREST ตัดที่ 1,000 แถวเงียบ ๆ → รายการนับขาดวัตถุดิบไปเยอะ
    const sums = await fetchAllPages<{ component_sku: string | null }>((from, to) =>
      admin.from("mo_material_summary").select("component_sku")
        .in("mo_no", moNos).eq("is_active", true)
        .order("mo_no", { ascending: true }).range(from, to));
    const codes = [...new Set(sums.map((s) => String(s.component_sku ?? "").trim()).filter(Boolean))];
    if (codes.length === 0) return NextResponse.json({ added: 0, skipped: 0, not_in_sku: 0, error: null });

    // ⚠️ PostgREST ตัดที่ 1,000 แถว + .in() ยาวเกินพัง → อ่านเป็นก้อน ๆ แบบ strict (อ่านไม่ครบ = หยุด ไม่เพิ่มแถวซ้ำ)
    let skuList: { id: string; code: string; name_th: string | null }[] = [];
    let has: Set<string>;
    try {
      for (let i = 0; i < codes.length; i += 300) {
        const chunk = codes.slice(i, i + 300);
        skuList = skuList.concat(await fetchAllPages<{ id: string; code: string; name_th: string | null }>((from, to) =>
          admin.from("skus_v2").select("id, code, name_th").in("code", chunk).order("id").range(from, to), { strict: true }));
      }
      // ตัดตัวที่อยู่ในรอบนับแล้วออก (กดซ้ำได้ ไม่เพิ่มซ้ำ) — อ่านครบทุกแถว
      const exist = await fetchAllPages<{ product_id: string | null }>((from, to) =>
        admin.from("erp_stock_count_lines").select("product_id").eq("count_id", count_id).order("id").range(from, to), { strict: true });
      has = new Set(exist.map((x) => String(x.product_id)));
    } catch { return NextResponse.json({ error: "อ่านรายการไม่ครบ ลองใหม่อีกครั้ง (ยังไม่ได้เพิ่มอะไร)" }, { status: 503 }); }
    const fresh = skuList.filter((s) => !has.has(String(s.id)));
    if (fresh.length === 0) return NextResponse.json({ added: 0, skipped: skuList.length, not_in_sku: codes.length - skuList.length, error: null });

    // ยอดในระบบตอนนี้ (ส่วนใหญ่ = 0 เพราะยังไม่เคยตั้งต้น)
    const balByProduct = new Map<string, number>();
    if (cnt.warehouse_id) {
      for (let i = 0; i < fresh.length; i += 300) {
        const { data: bals } = await admin.from("erp_playground_stock_balances")
          .select("product_id, qty_on_hand").eq("warehouse_id", cnt.warehouse_id)
          .in("product_id", fresh.slice(i, i + 300).map((s) => s.id));
        for (const b of (bals ?? []) as { product_id: string; qty_on_hand: number }[]) balByProduct.set(String(b.product_id), Number(b.qty_on_hand) || 0);
      }
    }

    const rows = fresh.map((s) => ({
      count_id, product_id: s.id, product_sku: s.code, product_name: s.name_th ?? s.code,
      system_qty: balByProduct.get(String(s.id)) ?? 0, counted_qty: null,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from("erp_stock_count_lines").insert(rows.slice(i, i + 500));
      if (error) return NextResponse.json({ error: error.message, added: i }, { status: 500 });
    }

    await admin.from("audit_logs").insert({
      actor_user_id: user?.id ?? null, action: "count_add_needed", entity_type: "erp_stock_counts", entity_id: count_id,
      metadata: { actor, added: rows.length, skipped: skuList.length - rows.length, from: "mo_material_summary" },
    }).then(() => {}, () => {});

    return NextResponse.json({ added: rows.length, skipped: skuList.length - rows.length, not_in_sku: codes.length - skuList.length, error: null });
  }

  // เติมยอดนับจากรายการ (ของกลาง — เช่นยอดตั้งต้นจากไฟล์ BigSeller ในหน้า 🔄 ซิงค์สต๊อก)
  // body { count_id, lines: [{ product_id, counted_qty }], source? } · มีในรอบแล้ว = ทับยอดนับ · ยังไม่มี = เพิ่มแถว
  // ยังไม่ปรับสต๊อก — ผู้ใช้ตรวจแล้วกด "ยืนยันปรับสต๊อก" ในหน้านับเอง (ต้องมีสิทธิ์ stock.adjust)
  if (action === "import_lines") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const count_id = body.count_id as string | undefined;
    if (!count_id) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });
    const locked = await lockedReason(admin, count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });

    // รวมยอดของ SKU เดียวกัน · ตัดแถวที่ยอดไม่ใช่ตัวเลข/ติดลบ
    const want = new Map<string, number>();
    for (const l of (Array.isArray(body.lines) ? body.lines : []) as { product_id?: unknown; counted_qty?: unknown }[]) {
      const pid = typeof l.product_id === "string" ? l.product_id : "";
      const q = Number(l.counted_qty);
      if (!pid || !isFinite(q) || q < 0) continue;
      want.set(pid, (want.get(pid) ?? 0) + q);
    }
    if (want.size === 0) return NextResponse.json({ error: "ไม่มีรายการที่มียอดให้เติม" }, { status: 400 });
    if (want.size > 10000) return NextResponse.json({ error: "เติมได้สูงสุด 10,000 รายการต่อครั้ง" }, { status: 400 });

    const { data: c } = await admin.from("erp_stock_counts").select("warehouse_id").eq("id", count_id).maybeSingle();
    const whId = (c as { warehouse_id?: string } | null)?.warehouse_id ?? null;
    const ids = [...want.keys()];

    const skus = new Map<string, { code: string; name_th: string | null }>();
    const bal = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      const [{ data: s }, b] = await Promise.all([
        admin.from("skus_v2").select("id, code, name_th").in("id", part),
        whId ? admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", part) : Promise.resolve({ data: [] }),
      ]);
      for (const r of (s ?? []) as { id: string; code: string; name_th: string | null }[]) skus.set(r.id, r);
      for (const r of (b.data ?? []) as { product_id: string; qty_on_hand: number }[]) bal.set(r.product_id, Number(r.qty_on_hand) || 0);
    }

    // เติมจากไฟล์ = ยอดรวมไม่แยกช่อง → จับคู่เฉพาะบรรทัดที่ไม่มีช่อง (บรรทัดที่นับแยกช่องไว้ไม่ถูกทับ)
    const existing = await fetchAllPages<{ id: string; product_id: string }>((from, to) =>
      admin.from("erp_stock_count_lines").select("id, product_id").eq("count_id", count_id).is("location_code", null).not("product_id", "is", null).order("id", { ascending: true }).range(from, to));
    const lineOf = new Map(existing.map((e) => [String(e.product_id), String(e.id)]));

    let updated = 0, added = 0;
    const notFound = ids.filter((id) => !skus.has(id)).length;
    const fresh: Record<string, unknown>[] = [];
    for (const [pid, qty] of want) {
      const sku = skus.get(pid);
      if (!sku) continue;
      const lineId = lineOf.get(pid);
      if (lineId) {
        const { error } = await admin.from("erp_stock_count_lines").update({ counted_qty: qty }).eq("id", lineId);
        if (!error) updated++;
      } else {
        fresh.push({ count_id, product_id: pid, product_sku: sku.code, product_name: sku.name_th ?? sku.code, system_qty: bal.get(pid) ?? 0, counted_qty: qty });
      }
    }
    for (let i = 0; i < fresh.length; i += 500) {
      const { error } = await admin.from("erp_stock_count_lines").insert(fresh.slice(i, i + 500));
      if (error) return NextResponse.json({ error: `เติมรายการไม่สำเร็จ (เติมไปแล้ว ${added + updated} รายการ)` }, { status: 500 });
      added += Math.min(500, fresh.length - i);
    }

    await writeAudit(admin, {
      action: "count_import_lines", entityType: "erp_stock_counts", entityId: count_id,
      actorId: user?.id ?? null, actorName: actor,
      metadata: { source: typeof body.source === "string" ? body.source : null, added, updated, not_found: notFound },
    });
    return NextResponse.json({ added, updated, not_found: notFound, error: null });
  }

  // บันทึกผลนับ 1 บรรทัด (ของกลางของหน้านับ / ผังคลัง 3D) — แยกตาม สินค้า × ช่องเก็บ
  // body { count_id, product_id | new_item_id, location_code?, qty, mode?: "set"|"add", client_key?, note? }
  // client_key = กันกดซ้ำ/เน็ตส่งซ้ำ: key เดิม = ได้ผลเดิม ไม่บวกยอดซ้ำ (หน้าเว็บสร้างใหม่ทุกครั้งที่ผู้ใช้กดบันทึก)
  if (action === "put_line") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const count_id = body.count_id as string | undefined;
    const product_id = typeof body.product_id === "string" && body.product_id ? body.product_id : null;
    const new_item_id = typeof body.new_item_id === "string" && body.new_item_id ? body.new_item_id : null;
    const qty = Number(body.qty);
    if (!count_id) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });
    if (!product_id === !new_item_id) return NextResponse.json({ error: "เลือกสินค้าก่อน" }, { status: 400 });
    if (body.qty === null || body.qty === "" || !isFinite(qty) || qty < 0) return NextResponse.json({ error: "จำนวนที่นับต้องเป็น 0 ขึ้นไป" }, { status: 400 });
    const extra = extraQtys(body);
    if (extra.error) return NextResponse.json({ error: extra.error }, { status: 400 });
    const locked = await lockedReason(admin, count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    // ค่าเดิมของช่องนี้ (ไว้ลงประวัติ "จากอะไรเป็นอะไร")
    const putLoc = typeof body.location_code === "string" && body.location_code.trim() ? body.location_code.trim() : null;
    let prevQ = admin.from("erp_stock_count_lines").select("id, counted_qty, damaged_qty, sample_qty, counted_by, counted_at").eq("count_id", count_id);
    prevQ = product_id ? prevQ.eq("product_id", product_id) : prevQ.eq("new_item_id", new_item_id as string).is("product_id", null);
    prevQ = putLoc ? prevQ.eq("location_code", putLoc) : prevQ.is("location_code", null);
    const { data: prevLine } = await prevQ.limit(1).maybeSingle();
    const prevRow = prevLine as { counted_qty?: number | null; damaged_qty?: number | null; sample_qty?: number | null } | null;
    const prevQty = prevRow?.counted_qty ?? null;
    // สองคนนับสินค้าเดียวกันในช่องเดียวกัน: ยอดในช่องเปลี่ยนไปจากที่หน้าจอเห็นล่าสุด (expect_qty) และคนบันทึกเป็นคนอื่น
    //   → ยังไม่เขียน คืน 409 conflict ให้หน้าจอถาม "รวม / ทับ" (ส่ง expect_qty = ยอดล่าสุดที่เห็น เพื่อยืนยัน)
    if (body.mode !== "add" && "expect_qty" in body) {
      const expect = body.expect_qty == null || body.expect_qty === "" ? null : Number(body.expect_qty);
      const by = (prevLine as { counted_by?: string | null } | null)?.counted_by ?? null;
      if (prevQty != null && (expect == null || Number(prevQty) !== expect) && (by ?? "").toLowerCase() !== (actor ?? "").toLowerCase()) {
        return NextResponse.json({
          error: `มีคนนับช่องนี้แล้ว ${Number(prevQty)} ชิ้น`, conflict: { qty: Number(prevQty), by, at: (prevLine as { counted_at?: string | null } | null)?.counted_at ?? null },
        }, { status: 409 });
      }
    }
    const { data, error } = await admin.rpc("erp_stock_count_put_line", {
      p_count_id: count_id, p_product_id: product_id, p_new_item_id: new_item_id,
      p_location_code: typeof body.location_code === "string" ? body.location_code : null,
      p_qty: qty, p_mode: body.mode === "add" ? "add" : "set",
      p_client_key: typeof body.client_key === "string" && body.client_key ? body.client_key : null,
      p_actor: actor, p_note: typeof body.note === "string" && body.note.trim() ? body.note.trim() : null,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
    // ของเสีย/ตัวอย่าง (ค่าที่ส่งมา = ตั้งค่า ไม่บวกเพิ่ม · ไม่ส่ง = คงเดิม)
    const extraKeys = Object.keys(extra.patch) as ("damaged_qty" | "sample_qty")[];
    if (row && !row.replayed && extraKeys.length) {
      const { error: exErr } = await admin.from("erp_stock_count_lines").update(extra.patch).eq("id", String(row.line_id));
      if (exErr) return NextResponse.json({ error: "บันทึกของเสีย/ตัวอย่างไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    }
    const before: Record<string, unknown> = { counted_qty: prevQty }, after: Record<string, unknown> = { counted_qty: row ? Number(row.cnt_qty) : null };
    for (const k of extraKeys) { before[k] = Number(prevRow?.[k] ?? 0); after[k] = extra.patch[k]; }
    const changes = auditDiff(before, after);
    if (row && !row.replayed && changes.length) {
      await writeAudit(admin, {
        action: prevQty == null ? "count_line_set" : "count_line_update", entityType: "erp_stock_count_lines", entityId: String(row.line_id),
        actorId: user?.id ?? null, actorName: actor,
        metadata: { count_id, product_sku: row.product_sku, location_code: row.location_code, mode: body.mode === "add" ? "add" : "set", changes },
      });
    }
    return NextResponse.json({
      line: row ? {
        id: row.line_id, product_sku: row.product_sku, product_name: row.product_name, location_code: row.location_code, system_qty: Number(row.sys_qty), counted_qty: Number(row.cnt_qty),
        damaged_qty: extra.patch.damaged_qty ?? Number(prevRow?.damaged_qty ?? 0), sample_qty: extra.patch.sample_qty ?? Number(prevRow?.sample_qty ?? 0),
      } : null,
      replayed: !!row?.replayed, error: null,
    });
  }

  // สินค้าใหม่ที่ยังไม่มี SKU — สร้าง/แก้ (ชื่อ · ข้อมูลขาย · รูป) · ได้รหัสชั่วคราว NEW-xxxx ไว้ผูกผลนับ
  // body { count_id, item?: { id?, name?, data?, images? }, client_key? }
  if (action === "save_new_item") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const item = (body.item ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    for (const k of NEW_ITEM_FIELDS) if (k in item) patch[k] = item[k];
    if ("name" in patch) patch.name = String(patch.name ?? "").trim() || null;
    if ("data" in patch && (typeof patch.data !== "object" || patch.data === null || Array.isArray(patch.data))) return NextResponse.json({ error: "ข้อมูลสินค้าไม่ถูกต้อง" }, { status: 400 });
    if ("images" in patch && !Array.isArray(patch.images)) return NextResponse.json({ error: "รูปไม่ถูกต้อง" }, { status: 400 });

    if (typeof item.id === "string" && item.id) {
      const { data: before } = await admin.from("erp_stock_count_new_items").select("*").eq("id", item.id).is("deleted_at", null).maybeSingle();
      if (!before) return NextResponse.json({ error: "ไม่พบสินค้าใหม่ (อาจถูกลบไปแล้ว)" }, { status: 404 });
      if (before.status !== "pending") return NextResponse.json({ error: "สินค้านี้เชื่อมกับ SKU จริงแล้ว — แก้ที่หน้าสินค้าแทน" }, { status: 400 });
      const { data: after, error } = await admin.from("erp_stock_count_new_items").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", item.id).select("*").single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (patch.name !== undefined && patch.name !== before.name) {
        await admin.from("erp_stock_count_lines").update({ product_name: (patch.name as string | null) ?? before.temp_code }).eq("new_item_id", item.id).is("product_id", null);
      }
      await writeAudit(admin, { action: "update", entityType: "erp_stock_count_new_items", entityId: String(item.id), actorId: user?.id ?? null, actorName: actor, metadata: { temp_code: before.temp_code, changes: auditDiff(pickNewItem(before), pickNewItem(after)) } });
      // ส่งฝ่ายถ่ายรูปไว้ + รูปเปลี่ยน → ติ๊กงานย่อยของชิ้นนี้ (lib/stock-count-photo-task-server)
      if ("images" in patch) await syncNewItemPhotoSubtask(admin, after as { id: string; data: Record<string, unknown> | null; images: { key: string; slot?: string }[] | null });
      return NextResponse.json({ item: after as CountNewItem, error: null });
    }

    const count_id = body.count_id as string | undefined;
    if (!count_id) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });
    const locked = await lockedReason(admin, count_id);
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    // กดสร้างซ้ำ (เน็ตส่งซ้ำ) = คืนตัวเดิม
    const key = typeof body.client_key === "string" && body.client_key ? body.client_key : null;
    if (key) {
      const { data: op } = await admin.from("erp_stock_count_ops").select("line_id").eq("count_id", count_id).eq("client_key", key).maybeSingle();
      const prevId = (op as { line_id?: string } | null)?.line_id;
      if (prevId) {
        const { data: prev } = await admin.from("erp_stock_count_new_items").select("*").eq("id", prevId).maybeSingle();
        if (prev) return NextResponse.json({ item: prev as CountNewItem, replayed: true, error: null });
      }
    }
    const { data: created, error } = await admin.from("erp_stock_count_new_items").insert({ ...patch, count_id, created_by: actor }).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (key) await admin.from("erp_stock_count_ops").insert({ count_id, client_key: key, line_id: created.id }).then(() => {}, () => {});
    await writeAudit(admin, { action: "create", entityType: "erp_stock_count_new_items", entityId: String(created.id), actorId: user?.id ?? null, actorName: actor, metadata: { temp_code: created.temp_code, count_id } });
    return NextResponse.json({ item: created as CountNewItem, error: null });
  }

  // ลบสินค้าใหม่ (ลบแบบเก็บไว้ · ผลนับของมันถูกลบออกจากรอบที่ยังนับอยู่) · restore = คืนกลับ
  if (action === "delete_new_item" || action === "restore_new_item") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const id = typeof body.id === "string" ? body.id : "";
    const { data: before } = await admin.from("erp_stock_count_new_items").select("*").eq("id", id).maybeSingle();
    if (!before) return NextResponse.json({ error: "ไม่พบสินค้าใหม่" }, { status: 404 });
    if (before.status === "linked") return NextResponse.json({ error: "สินค้านี้เชื่อมกับ SKU จริงแล้ว ลบไม่ได้" }, { status: 400 });
    if (before.count_id) { const locked = await lockedReason(admin, before.count_id); if (locked) return NextResponse.json({ error: locked }, { status: 400 }); }
    const del = action === "delete_new_item";
    // เก็บผลนับไว้ใน audit → คืนกลับได้ครบ
    let removedLines: Record<string, unknown>[] = [];
    if (del) {
      const { data: ls } = await admin.from("erp_stock_count_lines").select("*").eq("new_item_id", id).is("product_id", null);
      removedLines = (ls ?? []) as Record<string, unknown>[];
      if (removedLines.length) await admin.from("erp_stock_count_lines").delete().eq("new_item_id", id).is("product_id", null);
    } else {
      const { data: last } = await admin.from("audit_logs").select("metadata").eq("entity_type", "erp_stock_count_new_items").eq("entity_id", id).eq("action", "delete").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const lines = ((last as { metadata?: { lines?: Record<string, unknown>[] } } | null)?.metadata?.lines ?? []);
      if (lines.length) await admin.from("erp_stock_count_lines").upsert(lines, { onConflict: "id", ignoreDuplicates: true });
    }
    const { error } = await admin.from("erp_stock_count_new_items").update({ deleted_at: del ? new Date().toISOString() : null, status: del ? "cancelled" : "pending", updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(admin, { action: del ? "delete" : "restore", entityType: "erp_stock_count_new_items", entityId: id, actorId: user?.id ?? null, actorName: actor, metadata: { temp_code: before.temp_code, ...(del ? { lines: removedLines } : {}) } });
    await onNewItemDeleted(admin, before as { data: Record<string, unknown> | null }, !del);   // งานย่อยถ่ายรูป: ลบ = ยกเลิก · คืน = เปิดใหม่
    return NextResponse.json({ error: null });
  }

  // เชื่อมสินค้าใหม่กับ SKU จริง → ผลนับทุกช่องย้ายไปที่ SKU (ช่องที่ SKU นับไว้แล้ว = รวมยอด) · กดซ้ำได้ผลเดิม
  if (action === "link_new_item") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const id = typeof body.id === "string" ? body.id : "", sku_id = typeof body.sku_id === "string" ? body.sku_id : "";
    if (!id || !sku_id) return NextResponse.json({ error: "ต้องมีสินค้าใหม่ + SKU" }, { status: 400 });
    if (await isTrialNewItem(admin, id)) return NextResponse.json({ error: TRIAL_BLOCK_MSG }, { status: 400 });
    const { data, error } = await admin.rpc("erp_stock_count_link_new_item", { p_new_item_id: id, p_sku_id: sku_id, p_actor: actor });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin, { action: "link_sku", entityType: "erp_stock_count_new_items", entityId: id, actorId: user?.id ?? null, actorName: actor, metadata: { sku_id, moved_lines: data } });
    // รวมเข้า SKU เดิม = ไม่ต้องถ่ายรูปแล้ว → ยกเลิกงานย่อยถ่ายรูปของชิ้นนี้ (ถ้าส่งไว้)
    { const { data: ni } = await admin.from("erp_stock_count_new_items").select("data").eq("id", id).maybeSingle(); if (ni) await onNewItemDeleted(admin, ni as { data: Record<string, unknown> | null }, false); }
    // Parent ที่จำไว้ตอนนับ (สเปกข้อ 5 · count-parent-tools) → ใส่ให้ SKU จริง (ไม่ทับแม่เดิม)
    const parent = await applyNewItemParent(admin, id, sku_id, { id: user?.id ?? null, name: actor });
    return NextResponse.json({ moved: data, parent_applied: parent.applied, error: null });
  }

  // ลบรายการออกจากรอบนับ (เช่นสแกน/เพิ่มผิด)
  if (action === "delete_line") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!body.line_id) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 400 });
    const locked = await lockedReason(admin, await countIdOfLine(admin, body.line_id));
    if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const { data: snap } = await admin.from("erp_stock_count_lines").select("*").eq("id", body.line_id).maybeSingle();
    const { error } = await admin.from("erp_stock_count_lines").delete().eq("id", body.line_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (snap) await writeAudit(admin, { action: "count_line_delete", entityType: "erp_stock_count_lines", entityId: String(body.line_id), actorId: user?.id ?? null, actorName: actor, metadata: { line: snap } });
    // ส่งบรรทัดเดิมกลับ → หน้าเว็บกด "ย้อนกลับ" ได้ (put_line ค่าเดิมกลับเข้าไป)
    return NextResponse.json({ line: snap ?? null, error: null });
  }

  // ยกเลิกรอบนับ (เปิดผิดคลัง / เปิดซ้ำ) · เปิดกลับมานับต่อ — เป็น "ยกเลิก" ไม่ลบทิ้ง (เลขรอบรันจากจำนวนแถว + เก็บประวัติ)
  // ใครทำได้: คนที่เปิดรอบนั้นเอง หรือคนมีสิทธิ์ปรับสต๊อก (stock.adjust) · รอบที่ปรับสต๊อกไปแล้วยกเลิกไม่ได้
  if (action === "cancel" || action === "reopen") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!body.count_id) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });
    const { data: c } = await admin.from("erp_stock_counts").select("*").eq("id", String(body.count_id)).maybeSingle();
    if (!c) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 404 });
    const mine = !!actor && String(c.actor ?? "") === actor;
    if (!mine && !(await apiCan(request, "stock.adjust"))) {
      return NextResponse.json({ error: "ยกเลิก/เปิดกลับได้เฉพาะคนที่เปิดรอบนี้ หรือคนที่มีสิทธิ์ปรับสต๊อก" }, { status: 403 });
    }
    if (c.status === "applied") return NextResponse.json({ error: "รอบนี้ปรับสต๊อกไปแล้ว ยกเลิกไม่ได้ — ถ้ายอดผิดให้เปิดรอบนับใหม่แล้วปรับอีกครั้ง" }, { status: 400 });
    const next = action === "cancel" ? "cancelled" : "counting";
    if (c.status === next) return NextResponse.json({ status: next, error: null });
    if (action === "reopen" && c.status !== "cancelled") return NextResponse.json({ error: "เปิดกลับได้เฉพาะรอบที่ยกเลิกไว้" }, { status: 400 });

    const reason = String(body.reason ?? "").trim();
    const stamp = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);   // วันที่ไทย
    const mark = action === "cancel" ? `❌ ยกเลิก ${stamp}${reason ? `: ${reason}` : ""} (โดย ${actor ?? "—"})` : `↩ เปิดกลับ ${stamp} (โดย ${actor ?? "—"})`;
    const note = [String(c.note ?? "").trim(), mark].filter(Boolean).join("\n");
    const { error } = await admin.from("erp_stock_counts").update({ status: next, note, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(admin, {
      action: action === "cancel" ? "cancel" : "reopen", entityType: "erp_stock_counts", entityId: String(c.id),
      actorId: user?.id ?? null, actorName: actor,
      metadata: { count_no: c.count_no, from: c.status, to: next, reason: reason || null },
    });
    return NextResponse.json({ status: next, error: null });
  }

  return NextResponse.json({ error: "ไม่รู้จัก action" }, { status: 400 });
}
