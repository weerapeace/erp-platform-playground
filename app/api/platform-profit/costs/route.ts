/**
 * ต้นทุนแยกรายสินค้าของกลุ่มออเดอร์ — GET /api/platform-profit/costs?from=&to=&platform_id=&brand_id=&group=all|day|shop&key=
 * (สิทธิ์ platform_orders.view + products.cost.view · ไม่มีสิทธิ์ดูต้นทุน = 403)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.1): กดช่อง "ต้นทุน" ของวัน/ร้าน/การ์ดสรุป → ลิ้นชักโชว์ต้นทุนต่อสินค้า (โหลดตอนเปิดลิ้นชักเท่านั้น)
 *   คิดด้วยตัวเดียวกับตาราง (lib/platform-profit-server computeProfit) → ผลรวมต้นทุนของใบที่คิดได้ = ตัวเลขในแถว
 *   แต่ละ SKU: จำนวน · ต้นทุน/ชิ้น · รวม · ที่มา (ราคาซื้อ / ต้นทุนรุ่น / สูตรผลิต / ชุด) · สูตรผลิตเกินราคาขาย (ตรวจสูตร) · ยังไม่มีต้นทุน
 *   รายการที่ยังไม่จับคู่สินค้า = แยกไว้ (ชื่อ/รหัสจากออเดอร์)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { computeProfit, parseProfitFilters } from "@/lib/platform-profit-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  if (!(await apiCan(request, COST_PERM))) return NextResponse.json({ error: "ต้องมีสิทธิ์ดูต้นทุน" }, { status: 403 });
  const sp = new URL(request.url).searchParams;
  const f = parseProfitFilters(sp);
  const group = sp.get("group") === "day" ? "day" : sp.get("group") === "shop" ? "shop" : "all";
  const key = (sp.get("key") ?? "").trim();
  const admin = supabaseAdmin();
  try {
    const { rows, itemsBy, skuInfo } = await computeProfit(admin, f, { withCost: true });
    const inGroup = rows.filter((r) => group === "all" || (group === "day" ? r.date === key : r.shopKey === key));
    type Line = { skuId: string; code: string; name: string; parentName: string; image: string | null; qty: number; sales: number; orders: number;
      unit: number | null; total: number | null; src: string | null; bomSuspect: number | null; standardPrice: number | null; href: string | null; costedOrders: number };
    const bySku = new Map<string, Line>();
    const unmatched = new Map<string, { code: string; name: string; qty: number; sales: number; orders: number }>();
    let costedTotal = 0, pack = 0, costedOrders = 0;
    const pp = { orders: 0, sales: 0, ded: 0, cost: 0, pack: 0, profit: 0 };   // ใบที่คิดกำไรได้ → ยอดขาย − ร้านหัก − ต้นทุน − ค่าแพ็ก = กำไร (ตรงกับแถว)
    for (const r of inGroup) {
      pack += r.pack;
      if (r.cost != null) { costedTotal += r.cost; costedOrders += 1; }
      if (r.profit != null) { pp.orders += 1; pp.sales += r.sales; pp.ded += r.dedTotal ?? 0; pp.cost += r.cost ?? 0; pp.pack += r.pack; pp.profit += r.profit; }
      for (const it of itemsBy.get(r.id) ?? []) {
        const q = Number(it.qty) || 0, s = q * (Number(it.price) || 0);
        if (!it.matched_sku_id) {
          const k = (it.sku_code || it.name || "?").trim();
          const g = unmatched.get(k) ?? { code: it.sku_code ?? "", name: it.name ?? "", qty: 0, sales: 0, orders: 0 };
          g.qty += q; g.sales += s; g.orders += 1; unmatched.set(k, g); continue;
        }
        const inf = skuInfo.get(it.matched_sku_id);
        const g = bySku.get(it.matched_sku_id) ?? {
          skuId: it.matched_sku_id, code: inf?.code ?? it.sku_code ?? "", name: inf?.name ?? it.name ?? "", parentName: inf?.parentName ?? "", image: inf?.image ?? null,
          qty: 0, sales: 0, orders: 0, unit: inf?.unit ?? null, total: null, src: inf?.src ?? null, bomSuspect: inf?.bomSuspect ?? null, standardPrice: inf?.standardPrice ?? null,
          href: inf?.parentId ? `/master/parent-skus?open=${encodeURIComponent(inf.parentId)}` : null, costedOrders: 0,
        };
        g.qty += q; g.sales += s; if (!("swap_extra" in it)) { g.orders += 1; if (r.cost != null) g.costedOrders += 1; }
        bySku.set(it.matched_sku_id, g);
      }
    }
    const lines = [...bySku.values()].map((g) => ({ ...g, sales: Math.round(g.sales), total: g.unit != null ? Math.round(g.unit * g.qty * 100) / 100 : null }))
      .sort((a, b) => (a.unit == null ? 0 : 1) - (b.unit == null ? 0 : 1) || b.sales - a.sales);
    return NextResponse.json({
      group, key, orders: inGroup.length, costedOrders, costedTotal: Math.round(costedTotal * 100) / 100, pack: Math.round(pack * 100) / 100,
      profitPart: Object.fromEntries(Object.entries(pp).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      lines, unmatched: [...unmatched.values()].map((u) => ({ ...u, sales: Math.round(u.sales) })).sort((a, b) => b.sales - a.sales).slice(0, 100),
      error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/platform-profit/costs]", e);
    return NextResponse.json({ error: "โหลดต้นทุนรายสินค้าไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
