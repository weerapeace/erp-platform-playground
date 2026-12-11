/**
 * ปฏิทินงานผลิต (แดชบอร์ดผลิต) — GET /api/mo/prod-calendar
 *   → { events: ProdEvent[] (มีวัน + ไม่มีวัน), today, can: { mo, wo, so } }
 *   กติกา lib/prod-calendar (buildProdEvents) · อ่านอย่างเดียว · รูปปก lib/sku-cover
 *   ตั้ง/เลื่อนวัน ใช้ API เดิม: ใบผลิต /api/mo/set-due-date (products.edit) · ใบจ่ายงาน PATCH /api/mo/work-orders/<id> (work_board.dispatch) · ใบสั่งขาย /api/so-orders/due (so.create)
 * สิทธิ์: products.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi, apiCan } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { todayBangkok } from "@/lib/date";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { buildProdEvents } from "@/lib/prod-calendar";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Row = Record<string, unknown>;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [orders, mos, wos, canMo, canWo, canSo] = await Promise.all([
      fetchAllPages<Row>((f, t) => admin.from("so_orders").select("id, order_no, status, customer_name, due_date").eq("status", "confirmed").order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("manufacturing_orders").select("id, mo_no, product_sku, product_name, qty, status, is_active, due_date, internal_due_date")
        .not("is_active", "is", false).not("status", "in", "(done,cancelled)").order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_work_orders").select("id, wo_no, mo_no, product_sku, product_name, qty, received_qty, status, is_active, due_date, assignee_name, department_name")
        .eq("is_active", true).eq("status", "dispatched").order("id").range(f, t), { strict: true }),
      apiCan(request, "products.edit"), apiCan(request, "work_board.dispatch"), apiCan(request, "so.create"),
    ]);
    const orderIds = orders.map((o) => String(o.id));
    const lines: Row[] = [];
    for (let i = 0; i < orderIds.length; i += 150) {
      const { data, error } = await admin.from("so_order_lines").select("id, order_id, sku, product_name, qty, due_date, mo_id, mo_no").in("order_id", orderIds.slice(i, i + 150));
      if (error) throw error;
      lines.push(...((data ?? []) as Row[]));
    }
    // ส่งแล้วต่อบรรทัด = รอบส่งที่ติ๊ก "ส่งแล้ว" (so_delivery_rounds.shipped) — ส่งครบแล้วไม่ขึ้นปฏิทิน
    const shippedByLine = new Map<string, number>();
    for (let i = 0; i < orderIds.length; i += 150) {
      const { data: rounds, error: rErr } = await admin.from("so_delivery_rounds").select("id").in("order_id", orderIds.slice(i, i + 150)).eq("shipped", true).eq("is_active", true);
      if (rErr) throw rErr;
      const rIds = (rounds ?? []).map((r) => String((r as Row).id));
      for (let j = 0; j < rIds.length; j += 150) {
        const { data: rl, error: lErr } = await admin.from("so_delivery_round_lines").select("so_line_id, qty").in("round_id", rIds.slice(j, j + 150));
        if (lErr) throw lErr;
        for (const x of (rl ?? []) as Row[]) { const k = String(x.so_line_id ?? ""); if (k) shippedByLine.set(k, (shippedByLine.get(k) ?? 0) + (Number(x.qty) || 0)); }
      }
    }
    const events = buildProdEvents({ orders, lines, shippedByLine, mos, wos, today: todayBangkok() });
    const codes = [...new Set(events.map((e) => e.sku).filter(Boolean))];
    const imgOf = new Map<string, string | null>();
    for (let i = 0; i < codes.length; i += 150) {
      const { data } = await admin.from("skus_v2").select(`code, ${SKU_COVER_SELECT}`).in("code", codes.slice(i, i + 150));
      for (const k of (data ?? []) as Row[]) imgOf.set(String(k.code), coverUrl(resolveSkuCover(k).key));
    }
    for (const e of events) e.image_url = imgOf.get(e.sku) ?? null;
    return NextResponse.json({ events, today: todayBangkok(), can: { mo: canMo, wo: canWo, so: canSo }, error: null });
  } catch {
    return NextResponse.json({ events: [], error: "โหลดปฏิทินไม่ครบ ลองใหม่อีกครั้ง", retryable: true }, { status: 503 });
  }
}
