/**
 * 📈 รายละเอียดสินค้า 1 แถวของหน้าสินค้าที่ขายได้ — GET /api/platform-sales/line  (เจ้าของเลือก 2026-12-05 ข้อ 2.3 "กดแถวเปิดแผงรายละเอียด")
 *   ?key=sku:<รหัส> | model:<รหัสรุ่น> | parent:<รหัสรุ่น> | none:<ชื่อ>|<ตัวเลือก>
 *   &month=YYYY-MM | &date=YYYY-MM-DD · &platform_id= &brand_id=  (ตัวกรองเดียวกับหน้า)
 *   ← { daily: [{ date, qty, amt }], orders: [{ id, order_no, ordered_at, platform, platform_code, qty, amt, returned }] (ใหม่สุด ≤200) }
 * สิทธิ์: platform_orders.view · อ่านอย่างเดียว · กติกานับ = countsAsSale ตัวเดียวกับตัวนับกลาง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { isMonthKey, thisMonth } from "@/lib/month";
import { countsAsSale } from "@/lib/platform-order-status";
import { RETURN_PLATFORM_STATUS_RE } from "@/lib/order-returns";
import { dayBoundsTh, isDateKey, monthBoundsTh, thaiDate } from "@/lib/platform-sales/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type O = { id: string; platform_id: string; status: string; platform_status: string | null; ordered_at: string | null; order_no: string | null; external_order_id: string | null };
type I = { order_id: string; qty: number | null; price: number | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const key = sp.get("key") ?? "";
  const date = isDateKey(sp.get("date")) ? String(sp.get("date")) : null;
  const month = isMonthKey(sp.get("month")) ? String(sp.get("month")) : thisMonth();
  const range = date ? dayBoundsTh(date) : monthBoundsTh(month);
  const platformId = (sp.get("platform_id") ?? "").trim(), brandId = (sp.get("brand_id") ?? "").trim();
  const m = /^(sku|model|parent|none):([\s\S]+)$/.exec(key);
  if (!m || key.length > 600) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const [, kind, rest] = m;
  const admin = supabaseAdmin();

  try {
    // ตัวกรองรายการตามชนิดแถว
    let skuIds: string[] = []; let parentId: string | null = null;
    if (kind === "sku") {
      const { data } = await admin.from("skus_v2").select("id").eq("code", rest);
      skuIds = ((data ?? []) as { id: string }[]).map((x) => x.id);
    } else {
      const { data } = await admin.from("parent_skus_v2").select("id").eq("code", rest).limit(1);
      parentId = ((data ?? []) as { id: string }[])[0]?.id ?? null;
      if (kind === "parent" && parentId) {
        const { data: ch } = await admin.from("skus_v2").select("id").eq("parent_sku_id", parentId).limit(2000);
        skuIds = ((ch ?? []) as { id: string }[]).map((x) => x.id);
      }
    }
    if (kind !== "none" && !skuIds.length && !parentId) return NextResponse.json({ daily: [], orders: [], error: null });

    const orders = (await fetchAllPages<O>((a, b) => {
      let q = admin.from("platform_orders").select("id, platform_id, status, platform_status, ordered_at, order_no, external_order_id").gte("ordered_at", range.from).lt("ordered_at", range.to).order("id").range(a, b);
      if (platformId) q = q.eq("platform_id", platformId);
      if (brandId) q = q.eq("brand_id", brandId);
      return q;
    })).filter(countsAsSale);
    const orderOf = new Map(orders.map((o) => [o.id, o]));
    const ids = orders.map((o) => o.id);
    const items: I[] = [];
    const [title, variant] = kind === "none" ? [rest.slice(0, rest.lastIndexOf("|")), rest.slice(rest.lastIndexOf("|") + 1)] : ["", ""];
    for (let i = 0; i < ids.length; i += 300) {
      let q = admin.from("platform_order_items").select("order_id, qty, price").in("order_id", ids.slice(i, i + 300));
      if (kind === "sku") q = q.in("matched_sku_id", skuIds);
      else if (kind === "model") q = q.is("matched_sku_id", null).eq("matched_parent_sku_id", parentId!);
      else if (kind === "parent") q = skuIds.length ? q.or(`matched_sku_id.in.(${skuIds.join(",")}),matched_parent_sku_id.eq.${parentId}`) : q.eq("matched_parent_sku_id", parentId!);
      else { q = q.is("matched_sku_id", null).is("matched_parent_sku_id", null).eq("name", title); q = variant ? q.eq("raw->>variant", variant) : q.is("raw->>variant", null); }
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      items.push(...((data ?? []) as I[]));
    }

    const { data: pf } = await admin.from("erp_platforms").select("id, name_th, code");
    const pfRows = (pf ?? []) as { id: string; name_th: string; code: string }[];
    const pfName = new Map(pfRows.map((p) => [p.id, p.name_th]));
    const pfCode = new Map(pfRows.map((p) => [p.id, p.code]));
    const byDay = new Map<string, { date: string; qty: number; amt: number }>();
    const byOrder = new Map<string, { id: string; order_no: string | null; ordered_at: string | null; platform: string; platform_code: string | null; qty: number; amt: number; returned: boolean }>();
    for (const it of items) {
      const o = orderOf.get(it.order_id); if (!o) continue;
      const q = Number(it.qty ?? 0), amt = it.price != null ? Number(it.price) * q : 0;
      const d = o.ordered_at ? thaiDate(o.ordered_at) : "";
      const t = byDay.get(d) ?? byDay.set(d, { date: d, qty: 0, amt: 0 }).get(d)!; t.qty += q; t.amt += amt;
      const r = byOrder.get(o.id) ?? byOrder.set(o.id, { id: o.id, order_no: o.order_no || o.external_order_id, ordered_at: o.ordered_at, platform: pfName.get(o.platform_id) ?? "—", platform_code: pfCode.get(o.platform_id) ?? null, qty: 0, amt: 0, returned: RETURN_PLATFORM_STATUS_RE.test(String(o.platform_status ?? "")) }).get(o.id)!;
      r.qty += q; r.amt += amt;
    }
    return NextResponse.json({
      daily: [...byDay.values()].filter((d) => d.date).sort((a, b) => a.date.localeCompare(b.date)),
      orders: [...byOrder.values()].sort((a, b) => String(b.ordered_at ?? "").localeCompare(String(a.ordered_at ?? ""))).slice(0, 200),
      order_count: byOrder.size,
      error: null,
    });
  } catch (e) {
    console.error("[platform-sales/line]", e);
    return NextResponse.json({ error: "โหลดรายละเอียดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
