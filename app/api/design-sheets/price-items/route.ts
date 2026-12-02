/**
 * Design Sheets — รายการวัสดุตีราคา (เฟส 4)
 *
 * GET /api/design-sheets/price-items → วัสดุที่ใช้งานอยู่ + ข้อมูลกลุ่ม (วิธีคำนวณ/เผื่อเสีย/ตัวหาร/หน่วย)
 * (การเพิ่ม/แก้วัสดุ ทำที่หน้า master กลาง /master/design-price-items)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM, costRestricted } from "@/lib/cost-access";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { parseSetItems, type SetItem } from "@/lib/parts-cart";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type PriceItem = {
  id: string; code: string | null; name: string;
  price_per_unit: number | null; uom: string | null; face_width_cm: number | null;
  width_cm: number | null; length_cm: number | null;
  cut_rate: number | null;   // ราคาค่าตัด/ปลอก/วาด ต่อชิ้น (ว่าง = ราคากลาง)
  group_name: string | null; group_code: string | null; calc_method: string | null; loss_percent: number | null; divisor: number | null; uom_default: string | null;
  // ราคาจาก SKU ที่ผูกกับวัสดุนี้ (design_price_item_id) — เฟส 5: วัสดุตีราคาเป็นกลุ่มเอง
  sku_count: number; sku_latest_price: number | null; sku_latest_currency: string | null; sku_avg_price: number | null;
  sku_max_price: number | null; sku_min_price: number | null;   // แพงสุด/ถูกสุด จากราคาซื้อจริงของ SKU ที่ผูก
  last_used_price: number | null;                               // ราคาที่ "เคยใช้ตีราคา" ครั้งล่าสุดของวัสดุนี้
  price_updated_at: string | null;   // แก้ master วัสดุล่าสุดเมื่อไหร่ (ใช้บอก "ราคากรอกเองปรับตั้งแต่…")
  sku_latest_date: string | null;    // วันรับของของราคาซื้อจริงล่าสุด (ใช้บอก "ราคาซื้อจริงปรับตั้งแต่…")
  used_lines?: number;               // ใช้ในบรรทัดตีราคากี่บรรทัด (หน้าค่าตัดตามวัตถุดิบ เรียงที่ใช้บ่อยก่อน)
  used_pieces?: number;              // รวมกี่ชิ้นวัตถุดิบ
  set_items?: SetItem[];
  sku_codes?: string[];              // รหัส SKU ที่ผูกกับวัสดุนี้ (หน้าคำนวณผ้า: ผูก 1 ตัว → ดึงสต็อก · 2026-12-02)             // 🧷 ชุดอะไหล่ที่มาพร้อมวัสดุนี้ (ป๊อปเพิ่มอะไหล่ถามก่อนลง · lib/parts-cart)
};

// กลุ่มวัสดุ (สำหรับตีราคาแบบ "กลุ่ม") — ราคาเฉลี่ยจากวัสดุในกลุ่ม + ราคาตั้ง + ราคาซื้อจริงล่าสุด (GR→PO)
export type PriceGroup = {
  code: string; name: string;
  calc_method: string | null; loss_percent: number | null; divisor: number | null; uom_default: string | null;
  avg_price: number | null; set_price: number | null; item_count: number;
  latest_price: number | null; latest_currency: string | null;   // ราคา PO ของรายการที่รับล่าสุด (สกุลตามจริง)
  latest_date: string | null;                                   // วันรับของของราคาล่าสุด
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  if (!(await apiCan(request, COST_PERM))) return costRestricted({ groups: [] });   // ไม่มีสิทธิ์ดูต้นทุน → ว่าง
  const { data, error } = await supabaseAdmin().from("design_price_items")
    .select("id, code, name, price_per_unit, uom, face_width_cm, width_cm, length_cm, cut_rate, set_items, updated_at, price_updated_at, grp:material_groups!material_group_id ( code, name, calc_method, loss_percent, divisor, uom_default )")
    .eq("is_active", true).order("name", { ascending: true }).limit(1000);
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });

  const items: PriceItem[] = ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
    const g = (Array.isArray(r.grp) ? r.grp[0] : r.grp) as Record<string, unknown> | null;
    return {
      id: String(r.id), code: (r.code as string) ?? null, name: String(r.name),
      price_per_unit: r.price_per_unit != null ? Number(r.price_per_unit) : null,
      uom: (r.uom as string) ?? null,
      face_width_cm: r.face_width_cm != null ? Number(r.face_width_cm) : null,
      width_cm: r.width_cm != null ? Number(r.width_cm) : null,
      length_cm: r.length_cm != null ? Number(r.length_cm) : null,
      cut_rate: r.cut_rate != null ? Number(r.cut_rate) : null,
      group_name: (g?.name as string) ?? null,
      group_code: (g?.code as string) ?? null,
      calc_method: (g?.calc_method as string) ?? null,
      loss_percent: g?.loss_percent != null ? Number(g.loss_percent) : null,
      divisor: g?.divisor != null ? Number(g.divisor) : null,
      uom_default: (g?.uom_default as string) ?? null,
      sku_count: 0, sku_latest_price: null, sku_latest_currency: null, sku_avg_price: null,
      sku_max_price: null, sku_min_price: null, last_used_price: null,
      // วันปรับราคา (trigger ตั้งให้เมื่อ price_per_unit เปลี่ยน) — รายการเก่าก่อนมี trigger ยังไม่มีค่า → null (ไม่โชว์วัน)
      price_updated_at: (r.price_updated_at as string) ?? null, sku_latest_date: null,
      set_items: parseSetItems(r.set_items, String(r.id)),
    };
  });
  const admin = supabaseAdmin();

  // SKU ที่ผูกกับแต่ละวัสดุตีราคา (one-to-many) → ใช้คิดราคาล่าสุด/เฉลี่ย
  const itemIds = items.map((it) => it.id);
  const skusByItem = new Map<string, string[]>();
  const codesByItem = new Map<string, string[]>();
  if (itemIds.length) {
    const { data: linkedSkus } = await admin.from("skus_v2")
      .select("id, code, design_price_item_id").in("design_price_item_id", itemIds);
    for (const s of (linkedSkus ?? []) as Array<Record<string, unknown>>) {
      const item = String(s.design_price_item_id);
      if (s.code) (codesByItem.get(item) ?? codesByItem.set(item, []).get(item)!).push(String(s.code));
      (skusByItem.get(item) ?? skusByItem.set(item, []).get(item)!).push(String(s.id));
    }
  }
  // กลุ่มวัสดุ + ราคาเฉลี่ย (จากวัสดุในกลุ่ม) + ราคาตั้ง + สินค้าตัวแทน (ref_sku_ids)
  const { data: grpData } = await admin.from("material_groups")
    .select("code, name, calc_method, loss_percent, divisor, uom_default, set_price, ref_sku_ids")
    .eq("is_active", true).order("sort_order", { ascending: true });

  // ราคาซื้อจริงล่าสุด (GR→PO) ต่อ SKU ตัวแทน: ใบรับล่าสุด (receive_date) → ราคาในบรรทัด PO
  const allRefSkus = [...new Set([
    ...((grpData ?? []) as Array<Record<string, unknown>>)
      .flatMap((g) => (Array.isArray(g.ref_sku_ids) ? (g.ref_sku_ids as string[]) : [])),
    ...[...skusByItem.values()].flat(),   // SKU ที่ผูกกับวัสดุตีราคา
  ])];
  const latestBySku = new Map<string, { price: number | null; currency: string | null; date: string }>();
  const pricesBySku = new Map<string, number[]>();   // ราคาซื้อจริงทุกครั้ง (ไว้หาแพงสุด/ถูกสุด)
  if (allRefSkus.length) {
    const { data: grl } = await admin.from("goods_receipt_lines_v2")
      .select("item_sku_id, gr_id, po_line_id, created_at")
      .in("item_sku_id", allRefSkus).eq("is_active", true).not("po_line_id", "is", null);
    const lines = (grl ?? []) as Array<Record<string, unknown>>;
    const grIds = [...new Set(lines.map((l) => String(l.gr_id)))];
    const polIds = [...new Set(lines.map((l) => String(l.po_line_id)))];
    const [{ data: grs }, { data: pols }] = await Promise.all([
      grIds.length ? admin.from("goods_receipts_v2").select("id, receive_date, is_active").in("id", grIds) : Promise.resolve({ data: [] }),
      polIds.length ? admin.from("purchase_order_lines_v2").select("id, price_est, currency").in("id", polIds) : Promise.resolve({ data: [] }),
    ]);
    const grMap = new Map((grs ?? []).map((g: Record<string, unknown>) => [String(g.id), g]));
    const polMap = new Map((pols ?? []).map((p: Record<string, unknown>) => [String(p.id), p]));
    for (const l of lines) {
      const gr = grMap.get(String(l.gr_id)); if (!gr || gr.is_active === false) continue;
      const pol = polMap.get(String(l.po_line_id)); if (!pol) continue;
      const date = (gr.receive_date as string) || (l.created_at as string) || "";
      const sku = String(l.item_sku_id);
      const prev = latestBySku.get(sku);
      if (!prev || date > prev.date) {
        latestBySku.set(sku, { price: pol.price_est != null ? Number(pol.price_est) : null, currency: (pol.currency as string) ?? null, date });
      }
      if (pol.price_est != null) (pricesBySku.get(sku) ?? pricesBySku.set(sku, []).get(sku)!).push(Number(pol.price_est));
    }
  }

  // ราคาที่ "เคยใช้ตีราคา" ครั้งล่าสุด ต่อวัสดุ (จากบรรทัดตีราคาเดิม) → ฐาน "ใช้ล่าสุด"
  const lastUsedByItem = new Map<string, number>();
  const usedByItem = new Map<string, { lines: number; pieces: number }>();
  if (itemIds.length) {
    const { data: prevLines } = await admin.from("design_sheet_cost_lines")
      .select("item_id, unit_price, pieces, created_at").in("item_id", itemIds)
      .order("created_at", { ascending: false }).limit(5000);
    for (const l of (prevLines ?? []) as Array<Record<string, unknown>>) {
      const it = String(l.item_id);
      if (!lastUsedByItem.has(it) && l.unit_price != null) lastUsedByItem.set(it, Number(l.unit_price));   // แถวแรก = ล่าสุด
      const u = usedByItem.get(it) ?? { lines: 0, pieces: 0 };
      u.lines += 1; u.pieces += Number(l.pieces) > 0 ? Number(l.pieces) : 1;
      usedByItem.set(it, u);
    }
  }
  // เติมราคา "ล่าสุด/เฉลี่ย" ต่อวัสดุตีราคา จาก SKU ที่ผูก
  for (const it of items) {
    it.last_used_price = lastUsedByItem.get(it.id) ?? null;   // "ใช้ล่าสุด" ไม่ขึ้นกับ SKU ที่ผูก
    const u = usedByItem.get(it.id); it.used_lines = u?.lines ?? 0; it.used_pieces = Math.round((u?.pieces ?? 0) * 100) / 100;
    const skuIds = skusByItem.get(it.id) ?? [];
    it.sku_count = skuIds.length;
    it.sku_codes = codesByItem.get(it.id) ?? [];
    if (skuIds.length === 0) continue;
    let latest: { price: number | null; currency: string | null; date: string } | null = null;
    let sum = 0, n = 0;
    const allPrices: number[] = [];
    for (const sku of skuIds) {
      const e = latestBySku.get(sku);
      if (e) {
        if (!latest || e.date > latest.date) latest = e;
        if (e.price != null) { sum += e.price; n += 1; }
      }
      allPrices.push(...(pricesBySku.get(sku) ?? []));
    }
    it.sku_latest_price = latest?.price ?? null;
    it.sku_latest_currency = latest?.currency ?? null;
    it.sku_latest_date = latest?.date ?? null;
    it.sku_avg_price = n > 0 ? Math.round((sum / n) * 100) / 100 : null;
    it.sku_max_price = allPrices.length ? Math.max(...allPrices) : null;
    it.sku_min_price = allPrices.length ? Math.min(...allPrices) : null;
  }

  // เฉลี่ยราคาต่อกลุ่ม จาก items ที่ดึงมาแล้ว
  const sumByGroup = new Map<string, { sum: number; n: number }>();
  for (const it of items) {
    if (it.group_code && it.price_per_unit != null) {
      const e = sumByGroup.get(it.group_code) ?? { sum: 0, n: 0 };
      e.sum += it.price_per_unit; e.n += 1; sumByGroup.set(it.group_code, e);
    }
  }
  const groups: PriceGroup[] = ((grpData ?? []) as Array<Record<string, unknown>>).map((g) => {
    const code = String(g.code);
    const agg = sumByGroup.get(code);
    // ราคาซื้อจริงล่าสุดของกลุ่ม = ตัวที่รับล่าสุด ในบรรดา SKU ตัวแทนของกลุ่ม
    const refs = Array.isArray(g.ref_sku_ids) ? (g.ref_sku_ids as string[]) : [];
    let latest: { price: number | null; currency: string | null; date: string } | null = null;
    for (const sku of refs) {
      const e = latestBySku.get(sku);
      if (e && (!latest || e.date > latest.date)) latest = e;
    }
    return {
      code, name: String(g.name),
      calc_method: (g.calc_method as string) ?? null,
      loss_percent: g.loss_percent != null ? Number(g.loss_percent) : null,
      divisor: g.divisor != null ? Number(g.divisor) : null,
      uom_default: (g.uom_default as string) ?? null,
      avg_price: agg && agg.n > 0 ? Math.round((agg.sum / agg.n) * 100) / 100 : null,
      set_price: g.set_price != null ? Number(g.set_price) : null,
      item_count: agg?.n ?? 0,
      latest_price: latest?.price ?? null, latest_currency: latest?.currency ?? null,
      latest_date: latest?.date ?? null,
    };
  });

  return NextResponse.json({ data: items, groups, error: null });
}
