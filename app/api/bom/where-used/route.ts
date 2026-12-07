/**
 * /api/bom/where-used — "SKU นี้ถูกใช้ในสูตรผลิตของสินค้าตัวไหนบ้าง" (ย้อน BOM)
 *
 * GET ?sku_id=<uuid>  หรือ  ?sku=<รหัส SKU>   [&limit=200]
 *   → รายการบรรทัดใน bom_lines ที่ component_sku = รหัสนี้ + ข้อมูลหัวสูตร (สินค้าที่ผลิต/เวอร์ชัน/สถานะ)
 * GET ?skus=<รหัส1>,<รหัส2>,…  (หลายรหัส ≤ 300 · แต่ละแถวบอก component_sku ว่ามาจากรหัสไหน) — เช่น ทั้งแผงผ้า
 *   &mos=1 → แนบ mos = ใบสั่งผลิตที่ใช้วัตถุดิบนี้ (จาก mo_materials = สำเนาตอนเปิดใบ) แยก open (ยังเปิด) / closed (ปิด/ยกเลิก/ลบ)
 *   ทุกแถวสูตรมี parent_* (รุ่นของสินค้าที่ผลิต) → หน้าจอจัดกลุ่มตามรุ่น · สูตรที่ปิดใช้ (bom_active=false) = "ประวัติ"
 *
 * ใช้ที่: แท็บ "BOM (สูตรผลิต)" ในหน้า SKU (components/bom-where-used) · แผงผ้า Swatch (ทั้งแผ่น/รายชิ้น)
 * ของกลาง: guardApi (products.view) · supabaseAdmin
 * หมายเหตุ: bom_lines/bom_headers ผูกกันด้วย bom_code (text) และอ้างสินค้าด้วย "รหัส SKU" ไม่ใช่ id
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type BomWhereUsedRow = {
  line_id: string;
  /** รหัสวัตถุดิบของบรรทัดนี้ (ใช้ตอนถามหลายรหัส) */
  component_sku: string | null;
  bom_code: string | null;
  version: string | null;
  status: string | null;
  bom_active: boolean;
  is_default: boolean;
  product_sku: string | null;
  product_name: string | null;
  product_sku_id: string | null;      // เปิดจอสินค้าปลายทางได้ (ถ้าจับคู่รหัสเจอ)
  product_image: string | null;       // R2 key ของรูปปกสินค้าที่ผลิต
  qty: number | null;
  uom: string | null;
  slot_code: string | null;
  waste_percent: number | null;
  is_optional: boolean;
  parent_id: string | null;           // รุ่น (Parent SKU) ของสินค้าที่ผลิต
  parent_code: string | null;
  parent_name: string | null;
};

/** ใบสั่งผลิตที่ใช้วัตถุดิบนี้ (ขอด้วย &mos=1) */
export type BomWhereUsedMo = {
  mo_id: string;
  mo_no: string;
  component_sku: string | null;
  status: string | null;
  open: boolean;                      // ยังเปิด (ไม่ปิด/ยกเลิก/ลบ)
  product_sku: string | null;
  product_name: string | null;
  bom_code: string | null;
  bom_version: string | null;
  mo_qty: number | null;              // จำนวนที่สั่งผลิต
  required_qty: number | null;        // วัตถุดิบที่ต้องใช้ทั้งใบ
  uom: string | null;
  due_date: string | null;
  materials_issued: boolean;
  cut_done: boolean;
};
const MO_CLOSED = new Set(["done", "cancelled"]);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;

  const sp    = new URL(request.url).searchParams;
  const skuId = (sp.get("sku_id") ?? "").trim();
  const limit = Math.min(Number(sp.get("limit")) || 200, 500);
  let   code  = (sp.get("sku") ?? "").trim();
  const withMos = sp.get("mos") === "1";
  const codes = (sp.get("skus") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 300);

  const admin = supabaseAdmin();

  // รับ id ได้ด้วย — แปลงเป็นรหัสให้เอง (หน้า SKU มีแต่ id ในมือ)
  if (!code && skuId) {
    const { data } = await admin.from("skus_v2").select("code").eq("id", skuId).maybeSingle();
    code = ((data as Record<string, unknown> | null)?.code as string) ?? "";
  }
  if (!code && !codes.length) return NextResponse.json({ data: [], total: 0, sku_code: null, error: null });

  const base = admin
    .from("bom_lines")
    .select("id, component_sku, bom_code, qty, uom, slot_code, waste_percent, is_optional, sequence, is_active")
    .eq("is_active", true);
  const { data: lines, error } = await (codes.length ? base.in("component_sku", codes).limit(Math.max(limit, 500)) : base.eq("component_sku", code).limit(limit));
  if (error) return NextResponse.json({ data: [], total: 0, error: error.message }, { status: 500 });

  const rows = (lines ?? []) as Record<string, unknown>[];
  const bomCodes = [...new Set(rows.map((r) => r.bom_code).filter(Boolean).map(String))];
  const mos = withMos ? await readMos(admin, codes.length ? codes : [code]) : undefined;
  if (bomCodes.length === 0) return NextResponse.json({ data: [], total: 0, sku_code: code, mos, error: null });

  const { data: heads } = await admin
    .from("bom_headers")
    .select("bom_code, version, status, is_active, is_default, product_sku, product_name")
    .in("bom_code", bomCodes);
  const headMap = new Map<string, Record<string, unknown>>();
  for (const h of ((heads ?? []) as Record<string, unknown>[])) headMap.set(String(h.bom_code), h);

  // สินค้าที่ผลิต — หา id/รูป เพื่อให้กดเปิดจอสินค้าและเห็นรูปได้ (จับคู่ด้วยรหัส)
  const productCodes = [...new Set(((heads ?? []) as Record<string, unknown>[]).map((h) => h.product_sku).filter(Boolean).map(String))];
  const prodMap = new Map<string, { id: string; name_th: string | null; cover: string | null; parent: string | null }>();
  if (productCodes.length > 0) {
    const { data: prods } = await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key, parent_sku_id").in("code", productCodes);
    for (const p of ((prods ?? []) as Record<string, unknown>[])) {
      prodMap.set(String(p.code), {
        id: String(p.id),
        name_th: (p.name_th as string) ?? null,
        cover: (p.cover_image_r2_key as string) ?? null,
        parent: (p.parent_sku_id as string) ?? null,
      });
    }
  }
  const parentIds = [...new Set([...prodMap.values()].map((p) => p.parent).filter(Boolean) as string[])];
  const parentMap = new Map<string, { code: string | null; name: string | null }>();
  if (parentIds.length > 0) {
    const { data: ps } = await admin.from("parent_skus_v2").select("id, code, name_th").in("id", parentIds);
    for (const p of ((ps ?? []) as Record<string, unknown>[])) parentMap.set(String(p.id), { code: (p.code as string) ?? null, name: (p.name_th as string) ?? null });
  }

  const out: BomWhereUsedRow[] = rows.map((r) => {
    const h = headMap.get(String(r.bom_code ?? "")) ?? {};
    const productSku = (h.product_sku as string) ?? null;
    const p = productSku ? prodMap.get(productSku) : undefined;
    return {
      line_id:        String(r.id),
      component_sku:  (r.component_sku as string) ?? null,
      bom_code:       (r.bom_code as string) ?? null,
      version:        (h.version as string) ?? null,
      status:         (h.status as string) ?? null,
      bom_active:     h.is_active !== false,
      is_default:     h.is_default === true,
      product_sku:    productSku,
      product_name:   (h.product_name as string) ?? p?.name_th ?? null,
      product_sku_id: p?.id ?? null,
      product_image:  p?.cover ?? null,
      qty:            r.qty == null ? null : Number(r.qty),
      uom:            (r.uom as string) ?? null,
      slot_code:      (r.slot_code as string) ?? null,
      waste_percent:  r.waste_percent == null ? null : Number(r.waste_percent),
      is_optional:    r.is_optional === true,
      parent_id:      p?.parent ?? null,
      parent_code:    p?.parent ? parentMap.get(p.parent)?.code ?? null : null,
      parent_name:    p?.parent ? parentMap.get(p.parent)?.name ?? null : null,
    };
  });

  // สินค้าที่ผลิตจริง (ใช้งานอยู่) ก่อน แล้วเรียงตามรหัสสินค้า
  out.sort((a, b) => Number(b.bom_active) - Number(a.bom_active) || (a.product_sku ?? "").localeCompare(b.product_sku ?? "", "th"));

  return NextResponse.json({ data: out, total: out.length, sku_code: code, mos, error: null });
}

/** ใบสั่งผลิตที่มีวัตถุดิบนี้ใน mo_materials (สำเนาตอนเปิดใบ — แก้สูตรทีหลังใบเดิมไม่เปลี่ยน) · ใหม่สุดก่อน ≤ 300 ใบ */
async function readMos(admin: ReturnType<typeof supabaseAdmin>, comps: string[]): Promise<BomWhereUsedMo[]> {
  const list = comps.filter(Boolean);
  if (!list.length) return [];
  const { data: mats } = await admin.from("mo_materials")
    .select("mo_no, component_sku, required_qty, uom, is_active, cut_done")
    .in("component_sku", list).not("is_active", "is", false).limit(2000);
  const matRows = (mats ?? []) as Record<string, unknown>[];
  const moNos = [...new Set(matRows.map((m) => String(m.mo_no ?? "")).filter(Boolean))];
  if (!moNos.length) return [];
  const moMap = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < moNos.length; i += 300) {
    const { data } = await admin.from("manufacturing_orders")
      .select("id, mo_no, status, is_active, product_sku, product_name, bom_code, bom_version, qty, due_date, materials_issued, created_at")
      .in("mo_no", moNos.slice(i, i + 300));
    for (const m of ((data ?? []) as Record<string, unknown>[])) moMap.set(String(m.mo_no), m);
  }
  const out: BomWhereUsedMo[] = [];
  for (const mat of matRows) {
    const m = moMap.get(String(mat.mo_no));
    if (!m) continue;
    const status = (m.status as string) ?? null;
    out.push({
      mo_id: String(m.id), mo_no: String(m.mo_no), component_sku: (mat.component_sku as string) ?? null,
      status, open: m.is_active !== false && !MO_CLOSED.has(String(status)),
      product_sku: (m.product_sku as string) ?? null, product_name: (m.product_name as string) ?? null,
      bom_code: (m.bom_code as string) ?? null, bom_version: (m.bom_version as string) ?? null,
      mo_qty: m.qty == null ? null : Number(m.qty), required_qty: mat.required_qty == null ? null : Number(mat.required_qty),
      uom: (mat.uom as string) ?? null, due_date: (m.due_date as string) ?? null,
      materials_issued: m.materials_issued === true, cut_done: mat.cut_done === true,
    });
  }
  out.sort((a, b) => Number(b.open) - Number(a.open) || b.mo_no.localeCompare(a.mo_no));
  return out.slice(0, 300);
}
