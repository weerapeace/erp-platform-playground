/**
 * ขั้น "สต๊อก" ในตัวช่วยลงสินค้า (เจ้าของเลือก 2026-12-07 แบบ A) — ยอดพร้อมขายจากสต๊อกรวมของตัวเลือกที่จะลง (อ่านอย่างเดียว)
 *   GET ?parent_ids=a,b&shops=shopee,lazada,line_shopping,tiktok  (products.platforms.view)
 *   → { parents: [{ parent_id, code, brand_id, rows: [{ code, sku_id, label, on_hand, pending, is_set, send: { <shop>: n } }], plans: { <shop>: OpenStockPlan } }] }
 *   ยอด = getOnlineAvailable (ตัวเดียวกับหน้าสต๊อกรวม) − ยอดกันไว้ของร้าน×แบรนด์ · กติกาเปิดได้ไหม = lib/listing-open-stock (TikTok ต้อง ≥ 1 ทุกตัว)
 *   ตอนลงจริง ตัวส่งของแต่ละร้านคิดยอดใหม่อีกรอบ (ไม่เชื่อยอดจากหน้าจอ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getOnlineAvailable, shopBuffer } from "@/lib/online-stock-available-server";
import { buildVariants } from "@/lib/product-listing-context";
import { isOpenStockShop, planOpenStock, type OpenStockApiParent, type OpenStockApiRow, type OpenStockPlan, type OpenStockRow, type OpenStockShop } from "@/lib/listing-open-stock";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const MAX_PARENTS = 50;


export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const ids = [...new Set((sp.get("parent_ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))].slice(0, MAX_PARENTS);
  const shops = [...new Set((sp.get("shops") ?? "").split(",").map((s) => s.trim()).filter(isOpenStockShop))] as OpenStockShop[];
  if (!ids.length) return NextResponse.json({ parents: [], error: null }, { headers: NO_STORE });
  try {
    const admin = supabaseAdmin();
    const [{ data: parents, error: pe }, { data: skus, error: se }] = await Promise.all([
      admin.from("parent_skus_v2").select("id, code, brand_id").in("id", ids),
      admin.from("skus_v2").select("id, code, parent_sku_id, color_th, is_active, sale_ok, fake_price, list_price, cover_image_r2_key, attribute_values").in("parent_sku_id", ids),
    ]);
    if (pe || se) throw new Error((pe ?? se)!.message);
    const skuRows = (skus ?? []) as Record<string, unknown>[];
    // ตัวที่ขายจริง (ซ่อนตัวสีที่มีตัวขายแยก · ปิดใช้/ไม่ขาย = ไม่ลง) — ตรรกะเดียวกับหน้าลงสินค้า (lib/product-listing-context)
    const sellableOf = (pid: string) => buildVariants(skuRows.filter((s) => s.parent_sku_id === pid) as Parameters<typeof buildVariants>[0]).variants.filter((v) => v.is_active && v.sale_ok);
    const allIds = ids.flatMap((pid) => sellableOf(pid).map((v) => v.id));
    const base = await getOnlineAvailable(admin, allIds, {});
    const pList = (parents ?? []) as { id: string; code: string; brand_id: string | null }[];
    const bufKey = (shop: string, brand: string | null) => `${shop}|${brand ?? ""}`;
    const buffers = new Map<string, number>();
    for (const p of pList) for (const s of shops) if (!buffers.has(bufKey(s, p.brand_id))) buffers.set(bufKey(s, p.brand_id), await shopBuffer(admin, s, p.brand_id));
    const out: OpenStockApiParent[] = ids.map((pid) => pList.find((p) => p.id === pid)).filter((p): p is { id: string; code: string; brand_id: string | null } => !!p).map((p) => {
      const vs = sellableOf(p.id);
      const rows: OpenStockApiRow[] = vs.map((v) => {
        const a = base.get(v.id);
        const send: Record<string, number> = {};
        for (const s of shops) send[s] = a ? Math.max(0, a.send - (buffers.get(bufKey(s, p.brand_id)) ?? 0)) : 0;
        return { code: v.code, sku_id: v.id, label: v.color ?? v.option_value ?? null, on_hand: a?.on_hand ?? null, pending: a?.pending ?? 0, is_set: !!a?.is_set, send };
      });
      const plans: Record<string, OpenStockPlan> = {};
      for (const s of shops) {
        const rs: OpenStockRow[] = rows.map((r) => ({ code: r.code, sku_id: r.sku_id, label: r.label, avail: { on_hand: r.on_hand, pending: r.pending, buffer: buffers.get(bufKey(s, p.brand_id)) ?? 0, send: r.send[s] ?? 0, is_set: r.is_set } }));
        plans[s] = planOpenStock(rs, rows.map((r) => r.code), { requireAll: s === "tiktok" });
      }
      return { parent_id: p.id, code: p.code, brand_id: p.brand_id, rows, plans };
    });
    return NextResponse.json({ parents: out, error: null }, { headers: NO_STORE });
  } catch (e) {
    console.error("[platform-listing/open-stock]", e);
    return NextResponse.json({ parents: [], error: "โหลดยอดสต๊อกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  }
}
