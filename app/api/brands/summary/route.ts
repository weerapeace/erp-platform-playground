/**
 * GET /api/brands/summary?id=<brand_id> — ตัวเลขสรุป + ลูกค้า/สาขาแบบละเอียด ของลิ้นชักแบรนด์ (/master/brands)
 *
 *   parents   = จำนวน Parent SKU ของแบรนด์ (ทั้งหมด / เปิดใช้)
 *   skus      = จำนวน SKU ตัวลูก (ผ่านรุ่นแม่ · ทั้งหมด / เปิดใช้)
 *   customers = ลูกค้าประจำแบรนด์ (brands.default_customer_ids) + รายละเอียดจากทะเบียนคู่ค้า partners_v2
 *               (ชื่อ · เลขสาขา · จังหวัด · เบอร์ · เครดิตที่ใช้จริง)
 *               + ยอดสั่งซื้อจาก so_orders (ซื้อล่าสุด · จำนวนใบ/ยอด 12 เดือน) — เฉพาะคนมีสิทธิ์ so.view
 *
 * ยอดค้างชำระยังไม่โชว์: ใบวางบิลทั้งหมดยังเป็นร่าง และ so_orders.payment_status ยัง "unbilled" ทุกใบ (สำรวจ 2026-12-10)
 * สิทธิ์: products.view (ดูหน้าแบรนด์ได้) · ตัวเลขขาย = so.view
 */
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi, apiCan } from "@/lib/api-auth";
import { brandCustomerIds } from "@/lib/brand-customers";
import { branchNoOf } from "@/lib/company-branch";
import { resolveSalesCreditTerm } from "@/lib/credit-term";

export const dynamic = "force-dynamic";

export type BrandSummaryCustomer = {
  id: string; code: string | null; name: string; display_name: string | null;
  branch_no: string; province: string | null; phone: string | null; contact: string | null;
  credit_term: string | null;
  /** null = ไม่มีสิทธิ์ดูยอดขาย */
  last_order: string | null; orders_12m: number | null; amount_12m: number | null;
};
export type BrandSummary = {
  parents: { all: number; active: number };
  skus: { all: number; active: number };
  customers: BrandSummaryCustomer[];
  can_see_sales: boolean;
  /** แท็กชื่อเดียวกับแบรนด์ (product_families กลุ่ม Brands) — ลิ้นชักใช้เปิด "เลือกดูตามแท็ก" · null = ยังไม่มีแท็ก */
  tag_id: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
  const admin = supabaseAdmin();
  const canSeeSales = await apiCan(request, "so.view");

  const { data: brand, error: be } = await admin.from("brands").select("id, name, default_customer_id, default_customer_ids, sales_credit_term").eq("id", id).maybeSingle();
  if (be) return NextResponse.json({ error: be.message }, { status: 500 });
  if (!brand) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 404 });

  const countParents = async (activeOnly: boolean) => {
    let q = admin.from("parent_skus_v2").select("id", { count: "exact", head: true }).eq("brand_id", id);
    if (activeOnly) q = q.eq("is_active", true);
    const { count } = await q; return count ?? 0;
  };
  const countSkus = async (activeOnly: boolean) => {
    let q = admin.from("skus_v2").select("id, p:parent_skus_v2!inner ( brand_id )", { count: "exact", head: true }).eq("p.brand_id", id);
    if (activeOnly) q = q.eq("is_active", true);
    const { count } = await q; return count ?? 0;
  };

  const custIds = brandCustomerIds(brand);
  const loadCustomers = async (): Promise<BrandSummaryCustomer[]> => {
    if (!custIds.length) return [];
    const { data: ps } = await admin.from("partners_v2")
      .select("id, code, name_th, display_name, tax_branch, province, phone, mobile, sale_name, sales_credit_term, payment_terms_days").in("id", custIds);
    const stats = new Map<string, { last: string | null; n: number; amt: number }>();
    if (canSeeSales) {
      const since = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
      const { data: so } = await admin.from("so_orders").select("customer_id, order_date, grand_total, status")
        .in("customer_id", custIds).neq("status", "cancelled").is("merged_into_id", null).limit(5000);
      for (const o of (so ?? []) as { customer_id: string; order_date: string | null; grand_total: number | null }[]) {
        const s = stats.get(o.customer_id) ?? { last: null, n: 0, amt: 0 };
        if (o.order_date && (!s.last || o.order_date > s.last)) s.last = o.order_date;
        if (o.order_date && o.order_date >= since) { s.n += 1; s.amt += Number(o.grand_total ?? 0); }
        stats.set(o.customer_id, s);
      }
    }
    type P = { id: string; code: string | null; name_th: string | null; display_name: string | null; tax_branch: string | null; province: string | null;
      phone: string | null; mobile: string | null; sale_name: string | null; sales_credit_term: string | null; payment_terms_days: number | null };
    const byId = new Map(((ps ?? []) as P[]).map((p) => [p.id, p]));
    return custIds.flatMap((cid) => {
      const p = byId.get(cid); if (!p) return [];
      const name = p.name_th ?? p.display_name ?? p.code ?? "";
      const s = stats.get(cid);
      return [{
        id: p.id, code: p.code, name, display_name: p.display_name,
        branch_no: branchNoOf(p.display_name || p.name_th, p.tax_branch),
        province: p.province, phone: p.phone || p.mobile || null, contact: p.sale_name,
        credit_term: resolveSalesCreditTerm(p, (brand as { sales_credit_term?: string | null }).sales_credit_term ?? null).term,
        last_order: canSeeSales ? s?.last ?? null : null,
        orders_12m: canSeeSales ? s?.n ?? 0 : null,
        amount_12m: canSeeSales ? Math.round((s?.amt ?? 0) * 100) / 100 : null,
      }];
    });
  };

  // แท็กแบรนด์ = แท็กชื่อตรงกับแบรนด์ (ไม่สนตัวพิมพ์) · เจอหลายตัว = เอาตัวที่อยู่กลุ่ม Brands ก่อน
  const findTag = async (): Promise<string | null> => {
    const nm = String((brand as { name?: string | null }).name ?? "").trim().toLowerCase();
    if (!nm) return null;
    const { data: fams } = await admin.from("product_families").select("id, name, group_id").eq("is_active", true);
    const list = ((fams ?? []) as { id: string; name: string | null; group_id: string | null }[]).filter((f) => (f.name ?? "").trim().toLowerCase() === nm);
    if (list.length <= 1) return list[0]?.id ?? null;
    const { data: gs } = await admin.from("product_family_groups").select("id, name").in("id", list.map((f) => f.group_id).filter(Boolean) as string[]);
    const brandGroups = new Set(((gs ?? []) as { id: string; name: string | null }[]).filter((g) => /brand|แบรนด์/i.test(g.name ?? "")).map((g) => g.id));
    return (list.find((f) => f.group_id && brandGroups.has(f.group_id)) ?? list[0]).id;
  };
  const [pa, pv, sa, sv, customers, tagId] = await Promise.all([countParents(false), countParents(true), countSkus(false), countSkus(true), loadCustomers(), findTag()]);
  const out: BrandSummary = { parents: { all: pa, active: pv }, skus: { all: sa, active: sv }, customers, can_see_sales: canSeeSales, tag_id: tagId };
  return NextResponse.json(out);
}
