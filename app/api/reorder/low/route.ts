/**
 * GET /api/reorder/low?brand_id=&limit=15 — การ์ด "สต๊อกใกล้หมด" (แดชบอร์ดช่องทางขาย · สเปก ข้อ 1.1 · เจ้าของเลือกข้อเสนอ 1 2026-12-05)
 *   = ตัวที่ขายใน 30 วันแล้ว "หมดแล้ว / หมดก่อนของมา / ควรสั่งวันนี้" จากหน้าแนะนำสั่ง (/master/reorder) ตัวเดียวกัน
 *   🐛 เดิมการ์ดอ่านคลังในระบบ (lib/sku-stock) ซึ่งสินค้าขายออนไลน์ยังไม่มียอดเลย (0/705) → ขึ้น "หมดแล้ว" ทุกตัว
 *   ยอดคงเหลือ = ยอดบนร้าน (Shopee → TikTok → LINE → Lazada) − รอส่ง · ไม่ขึ้นกับตัวกรองแพลตฟอร์ม (สต๊อกใช้ร่วมทุกร้าน)
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว · แคช 2 นาทีร่วมกับหน้าแนะนำสั่ง
 * ➕ แดชบอร์ด v2 (ปุ่มตามประเภท): parent_id · brand_id · has_bom · mode_from (rule/bom/supplier/brand) · open_pos/open_prs (ป้าย "สั่งซื้ออยู่")
 *   · main_supplier (ร้านหลัก ★ ไว้เปิดใบสั่งซื้อ) ส่งเฉพาะคนมีสิทธิ์ products.edit · ราคาซื้อส่งเฉพาะคนดูต้นทุนได้ (products.cost.view)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { r2ImageUrl } from "@/lib/r2-image";
import { evaluateRow, fillQty, urgencyCompare, type ReorderStatus } from "@/lib/reorder";
import { loadReorderCached } from "@/lib/reorder-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const SHOW: ReorderStatus[] = ["out", "before_arrival", "order_now"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const brandId = (sp.get("brand_id") ?? "").trim();
  const limit = Math.min(50, Math.max(1, Number(sp.get("limit")) || 15));
  const fresh = sp.get("fresh") === "1";   // หลังสร้างสูตรผลิต/ใบสั่ง — อ่านใหม่ไม่รอแคช 2 นาที
  try {
    const [{ data }, canBuy, canCost] = await Promise.all([loadReorderCached(supabaseAdmin(), fresh), apiCan(request, "products.edit"), apiCan(request, "products.cost.view")]);
    const all = data.rows
      .filter((r) => !brandId || r.brand_id === brandId)
      .map((r) => ({ r, e: evaluateRow(r, data.rules, { windowDays: data.window_days, countDraftMo: true }) }));
    const hit = all.filter((x) => SHOW.includes(x.e.status)).sort((a, b) => urgencyCompare(a.e, b.e));
    const counts = { out: 0, before_arrival: 0, order_now: 0, unknown: 0 };
    for (const x of all) if (x.e.status in counts) counts[x.e.status as keyof typeof counts]++;
    return NextResponse.json({
      rows: hit.slice(0, limit).map(({ r, e }) => ({
        sku_id: r.sku_id, code: r.code, name: r.name ?? "", image: r2ImageUrl(r.image_key, 120),
        available: e.available ?? 0, sold30: r.sold, per_day: e.perDay, cover_days: e.coverDays, status: e.status,
        mode: e.mode, mode_from: e.modeFrom, can_make: e.mode === "make", has_bom: r.has_bom,
        parent_id: r.parent_id, brand_id: r.brand_id, name_color: [r.name, r.color].filter(Boolean).join(" · "),
        suggest: e.demand.lowData ? null : fillQty({ perDay: e.perDay, lead: e.lead, cover: e.cover, available: e.available, incoming: e.incomingUsed, moq: e.moq }),
        open_mos: r.open_mos ?? [], open_pos: r.open_pos ?? [], open_prs: r.open_prs ?? [], shops_text: r.shops_text,
        main_supplier: canBuy && r.main_supplier ? { ...r.main_supplier, price: canCost ? r.main_supplier.price : null } : null,
      })),
      total: hit.length, counts, window_days: data.window_days, generated_at: data.generated_at, error: null,
    });
  } catch (e) {
    console.error("[reorder/low]", e);
    return NextResponse.json({ error: "โหลดสต๊อกใกล้หมดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
