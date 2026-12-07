/**
 * 👷 /api/bom/role-view — ข้อมูลสูตรสำหรับมุมมองช่างตัด/จัดซื้อ (อ่านอย่างเดียว · หน้า /master/bom/view · พิมพ์ /print/bom-cut-sheet)
 *
 * GET ?bom=<bom_headers.id>  หรือ  ?code=<bom_code>  หรือ  ?sku=<รหัสสินค้า> (สูตรที่ใช้งานอยู่ล่าสุดของสินค้านั้น)
 *   → { header, lines: RoleViewLine[], can_cost }
 * ราคา (unit_price) ส่งเฉพาะคนมีสิทธิ์ products.cost.view — ไม่มีสิทธิ์ = null ทุกแถว (ตัดที่ server ไม่ใช่แค่ซ่อนหน้าจอ)
 * สิทธิ์: products.view · ไม่แตะ /api/bom/[id] (session หลักกำลังแก้การบันทึกสูตร)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import type { RoleViewLine } from "@/lib/bom-role-view";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const bomId = (sp.get("bom") ?? "").trim();
  const code = (sp.get("code") ?? "").trim();
  const sku = (sp.get("sku") ?? "").trim();
  if (!bomId && !code && !sku) return NextResponse.json({ error: "ต้องระบุสูตร" }, { status: 400 });
  const admin = supabaseAdmin();
  const canCost = await apiCan(request, COST_PERM);

  let q = admin.from("bom_headers").select("id, bom_code, product_sku, product_name, version, status, is_active, is_default, updated_at");
  if (bomId) q = q.eq("id", bomId);
  else if (code) q = q.eq("bom_code", code);
  else q = q.eq("product_sku", sku).not("is_active", "is", false).order("is_default", { ascending: false }).order("updated_at", { ascending: false });
  const { data: heads, error: hErr } = await q.limit(1);
  if (hErr) return NextResponse.json({ error: "โหลดสูตรไม่สำเร็จ" }, { status: 500 });
  const header = ((heads ?? []) as Row[])[0];
  if (!header) return NextResponse.json({ error: "ไม่พบสูตรนี้" }, { status: 404 });

  const { data: lineData, error: lErr } = await admin.from("bom_lines")
    .select("id, sequence, component_sku, component_name, qty, uom, waste_percent, slot_code, piece_name, cut_width, cut_length, pieces, no_rotate, is_optional, material_type")
    .eq("bom_code", String(header.bom_code)).not("is_active", "is", false).order("sequence", { ascending: true }).limit(1000);
  if (lErr) return NextResponse.json({ error: "โหลดรายการวัตถุดิบไม่สำเร็จ" }, { status: 500 });
  const raw = (lineData ?? []) as Row[];

  const codes = [...new Set(raw.map((l) => String(l.component_sku ?? "")).filter(Boolean))];
  const skuMap = new Map<string, Row>();
  for (let i = 0; i < codes.length; i += 300) {
    const { data } = await admin.from("skus_v2")
      .select(`code, name_th, cover_image_r2_key, grp:material_groups!material_group_id ( name )${canCost ? ", standard_price" : ""}`)
      .in("code", codes.slice(i, i + 300));
    for (const s of ((data ?? []) as unknown as Row[])) skuMap.set(String(s.code), s);
  }
  // สินค้าที่ผลิต: รูปปก
  let productImage: string | null = null;
  if (header.product_sku) {
    const { data: p } = await admin.from("skus_v2").select("cover_image_r2_key").eq("code", String(header.product_sku)).maybeSingle();
    productImage = ((p as Row | null)?.cover_image_r2_key as string) ?? null;
  }

  const lines: RoleViewLine[] = raw.map((l) => {
    const s = skuMap.get(String(l.component_sku ?? ""));
    const g = s ? ((Array.isArray(s.grp) ? s.grp[0] : s.grp) as { name?: string } | null) : null;
    const price = canCost && s ? num(s.standard_price) : null;
    return {
      id: String(l.id), sequence: num(l.sequence),
      component_sku: (l.component_sku as string) ?? null,
      component_name: (s?.name_th as string) ?? (l.component_name as string) ?? null,
      qty: num(l.qty), uom: (l.uom as string) ?? null, waste_percent: num(l.waste_percent),
      slot_code: (l.slot_code as string) ?? null, piece_name: (l.piece_name as string) ?? null,
      cut_width: num(l.cut_width), cut_length: num(l.cut_length), pieces: num(l.pieces),
      no_rotate: l.no_rotate === true, is_optional: l.is_optional === true,
      material_type: g?.name ?? (l.material_type as string) ?? null,
      image_key: (s?.cover_image_r2_key as string) ?? null,
      unit_price: price != null && price > 0 ? price : null,
    };
  });

  return NextResponse.json({
    header: { ...header, product_image: productImage },
    lines, can_cost: canCost, error: null,
  }, { headers: { "Cache-Control": "no-store" } });
}
