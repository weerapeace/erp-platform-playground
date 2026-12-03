/**
 * สร้าง SKU แบบเมทริกซ์ 2 ชั้น (สี × ตัวเลือกที่ 2 เช่น แบบพิมพ์) ใต้ Parent เดียว
 *  /api/skus/variant-matrix
 *   GET  ?parent_sku_id=  (products.view)  → { parent_code, existing_codes[], colors[{value, code_part}] }
 *   POST { parent_sku_id | base_sku_id (สีต้นแบบ — หารุ่นให้), dimension2_name?, rows:[{code,name_th?,color,color_index?,dim2_value?,dim2_code?,list_price?}] }
 *        (products.create) → สร้างเฉพาะรหัสที่ยังไม่มี (ข้ามตัวซ้ำ) · dim2 เก็บใน attribute_values.variant_option
 *
 * มิติ 1 = สี → คอลัมน์ color/color_th (ใช้จัดกลุ่ม) · มิติ 2 = ตัวเลือกอิสระ → attribute_values.variant_option {name,value,code}
 * barcode = code · name_th ว่าง = ประกอบจาก สี/ตัวเลือก · list_price → ราคาขายกลาง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { createVariantSkus, type VariantInRow } from "@/lib/sku-variant-create";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ตัดรหัสส่วน "ต่อจาก parent" ออกมา แล้วลอกตัวอักษรท้าย (suffix ของมิติ 2) → เหลือ code_part ของสี
// เช่น parent WK42, code WK42-01D → "01"
function derivePart(code: string, parentCode: string): string {
  let s = code.trim();
  if (parentCode && s.toUpperCase().startsWith(parentCode.toUpperCase())) s = s.slice(parentCode.length);
  s = s.replace(/^[-_\s]+/, "");           // ลอกตัวคั่นนำหน้า (- _ ช่องว่าง)
  const m = s.match(/^([0-9]+)/);          // เอาเฉพาะเลขนำหน้า (ตัด suffix ตัวอักษรท้ายทิ้ง)
  return m ? m[1] : s;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const parentId = (new URL(request.url).searchParams.get("parent_sku_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const admin = supabaseAdmin();
  const [{ data: parent }, { data: skus }] = await Promise.all([
    admin.from("parent_skus_v2").select("code, name_th").eq("id", parentId).maybeSingle(),
    admin.from("skus_v2").select("code, color, color_th, color_index").eq("parent_sku_id", parentId).order("code"),
  ]);
  const parentCode = (parent as { code?: string } | null)?.code ?? "";
  const rows = (skus ?? []) as { code: string; color: string | null; color_th: string | null; color_index: number | null }[];
  const existing_codes = rows.map((r) => r.code);
  // สีที่มีอยู่ (distinct ตามชื่อสี) + code_part ตัวแทน (จากรหัสตัวแรกของสีนั้น)
  const seen = new Set<string>();
  const colors: { value: string; code_part: string }[] = [];
  for (const r of rows) {
    const value = (r.color_th || r.color || "").trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    colors.push({ value, code_part: derivePart(r.code, parentCode) });
  }
  return NextResponse.json({ parent_code: parentCode, existing_codes, colors, error: null });
}



export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.create"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: { parent_sku_id?: string; base_sku_id?: string; dimension2_name?: string; rows?: VariantInRow[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // แกนการสร้างย้ายไป lib/sku-variant-create (ของกลาง · จับคู่อัตโนมัติใช้ตัวเดียวกัน)
  const r = await createVariantSkus(supabaseAdmin(), { parent_sku_id: body.parent_sku_id ?? "", base_sku_id: body.base_sku_id ?? null, dimension2_name: body.dimension2_name, rows: body.rows ?? [], actor: { id: user?.id ?? null, name: user?.email ?? null } });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, created: r.created, skipped: r.skipped, skus: r.skus, error: null });
}
