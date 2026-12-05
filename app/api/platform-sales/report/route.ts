/**
 * 📈 สินค้าที่ขายได้บนแพลตฟอร์ม — GET /api/platform-sales/report
 *   ?month=YYYY-MM                → ทั้งเดือน + ยอดรายวันของเดือน (daily)
 *   ?date=YYYY-MM-DD              → วันเดียว (+ prev = ยอดวันก่อนหน้า ไว้เทียบ)
 *   &platform_id= &brand_id=      → กรอง
 *   &sets=pieces                  → แตกชุดสินค้าเป็นชิ้น (ค่าเริ่ม = นับชุดเป็นชุด · lib/sku-set)
 * สิทธิ์: platform_orders.view
 *
 * ตัวนับอยู่ที่ของกลาง lib/platform-sales/server (ใช้ร่วมกับรายงานอัตโนมัติรายวัน → ตัวเลขตรงกัน)
 * เทียบเดือนก่อน "ช่วงวันเดียวกัน" (เจ้าของเลือก 2026-12-05 ข้อ 2.2 + ข้อเสนอ 2): เดือนที่กำลังเดิน = 1..วันนี้ เทียบ 1..วันเดียวกันของเดือนก่อน
 *   → compare (ตัวเลขรวม) · prev_daily (ยอดรายวันเดือนก่อน เทียบวันที่เดียวกัน) · rows[].prev_qty/prev_amt
 * loaded_at = เวลาที่ดึงตัวเลข (หัวหน้าโชว์ "อัปเดตล่าสุด" กันสับสนเมื่อเทียบกับหน้าอื่นที่เปิดคนละเวลา — ข้อเสนอ 1)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isMonthKey, thisMonth } from "@/lib/month";
import { dayBoundsTh, isDateKey, loadPlatformSales, monthBoundsTh, thaiDate, type SalesRange } from "@/lib/platform-sales/server";
import { attachPrev, cleanTagSettings, prevMonthCompare } from "@/lib/platform-sales/products";
import { suggestForApiCodes } from "@/lib/order-line-match-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

/** ช่วงวันที่ไทย from..to (รวม to) → ช่วงเวลา ISO */
const spanTh = (from: string, to: string): SalesRange => ({ from: dayBoundsTh(from).from, to: dayBoundsTh(to).to });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const date = isDateKey(sp.get("date")) ? String(sp.get("date")) : null;
  const month = isMonthKey(sp.get("month")) ? String(sp.get("month")) : (date ? date.slice(0, 7) : thisMonth());
  const filters = { platformId: (sp.get("platform_id") ?? "").trim() || undefined, brandId: (sp.get("brand_id") ?? "").trim() || undefined, sets: sp.get("sets") === "pieces" ? "pieces" as const : "sets" as const };
  const admin = supabaseAdmin();
  const today = thaiDate();
  const cmp = prevMonthCompare(date ? { date } : { month }, today);

  try {
    const [sales, prevDay, prevMonth, cfg] = await Promise.all([
      loadPlatformSales(admin, { ...filters, range: date ? dayBoundsTh(date) : monthBoundsTh(month) }),
      date ? loadPlatformSales(admin, { ...filters, range: dayBoundsTh(thaiDate(`${date}T12:00:00+07:00`, -1)) }) : Promise.resolve(null),
      // เดือนก่อน: วันเดียว = วันเดียวกันเดือนก่อน · รายเดือน = ทั้งเดือนก่อน (เส้นกราฟ/ตารางรายวันเทียบวันที่เดียวกัน)
      cmp ? loadPlatformSales(admin, { ...filters, range: date ? spanTh(cmp.prev.from, cmp.prev.to) : monthBoundsTh(cmp.prev.from.slice(0, 7)) }) : Promise.resolve(null),
      admin.from("ui_config").select("value").eq("key", "platform_sales_tags").maybeSingle(),
    ]);
    // รายเดือนที่กำลังเดิน: ตัวเลขรวม/สินค้าเดือนก่อนต้องเป็น "ช่วงวันเดียวกัน" → ดึงเฉพาะช่วงนั้นอีกครั้ง
    let prevSpan = prevMonth;
    if (!date && cmp && prevMonth && cmp.prev.to.slice(0, 7) === cmp.prev.from.slice(0, 7)) {
      const [py, pm] = cmp.prev.from.split("-").map(Number);
      const lastDay = `${cmp.prev.from.slice(0, 7)}-${String(new Date(Date.UTC(py, pm, 0)).getUTCDate()).padStart(2, "0")}`;
      if (cmp.prev.to < lastDay) prevSpan = await loadPlatformSales(admin, { ...filters, range: spanTh(cmp.prev.from, cmp.prev.to) });
    }
    // ตัวเดา SKU ของแถวที่ยังไม่จับคู่ (ออเดอร์จากร้าน · เมลมีตัวเดาจากตอนอ่านเมลอยู่แล้ว) → ป๊อปจับคู่ + ปุ่มยืนยันทุกตัวที่เดา
    const apiRefs = sales.products.filter((p) => p.ref?.kind === "api");
    if (apiRefs.length) {
      const sug = await suggestForApiCodes(admin, apiRefs.map((p) => ({ code: (p.ref as { code: string }).code, label: p.title }))).catch(() => new Map());
      for (const p of apiRefs) { const s = sug.get((p.ref as { code: string }).code); if (s && p.ref?.kind === "api") p.ref = { ...p.ref, suggest: { sku_id: s.sku_id, code: s.code } }; }
    }
    const days = cmp ? Math.round((Date.parse(`${cmp.cur.to}T00:00:00Z`) - Date.parse(`${cmp.cur.from}T00:00:00Z`)) / 86400_000) + 1 : 1;
    return NextResponse.json({
      month, date, today, days,
      loaded_at: new Date().toISOString(),
      platforms: sales.platforms, brands: sales.brands,
      summary: sales.summary,
      by_platform: sales.by_platform,
      prev: prevDay ? { orders: prevDay.summary.orders, qty: prevDay.summary.qty, amount: prevDay.summary.amount } : null,
      compare: cmp && prevSpan ? {
        label: cmp.label, from: cmp.prev.from, to: cmp.prev.to,
        orders: prevSpan.summary.orders, qty: prevSpan.summary.qty, amount: prevSpan.summary.amount,
        returned_amount: prevSpan.summary.returned_amount,
      } : null,
      by_shop: sales.by_shop,
      daily: date ? [] : sales.daily,
      prev_daily: date || !prevMonth ? [] : prevMonth.daily,
      rows: attachPrev(sales.products, prevSpan ? prevSpan.products : null),
      tag_settings: cleanTagSettings((cfg.data as { value?: unknown } | null)?.value),
      error: null,
    });
  } catch (e) {
    console.error("[platform-sales/report]", e);
    return NextResponse.json({ error: "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่" }, { status: 500 });
  }
}
