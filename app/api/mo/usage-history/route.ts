/**
 * ประวัติใช้วัสดุจริงจากงานก่อนหน้า + ยอดแนะนำ (แท็บ "ใช้จริง" ของใบสั่งผลิต · สเปก BOM Enhancement §6)
 *   GET ?component_sku=&product_sku=&bom_version=&width_cm=&uom=&exclude_mo=
 *   แหล่งข้อมูล: 1) ใบสั่งผลิตอื่นที่บันทึกใช้จริงครบ (mo_material_usage + จำนวนดี)  2) ผลวัดหน้าคิดผ้า fabric_cut_checks
 *      (แถวที่แท็บใช้จริงส่งไปเอง ไม่นับซ้ำ — มีในข้อ 1 แล้ว)
 *   คำนวณ/เลือกงานใกล้เคียงด้วย lib/mo-usage (summarizeUsage · suggestFromHistory) · อ่านอย่างเดียว ไม่แก้สูตร
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { summarizeUsage, suggestFromHistory, type HistoryJob, type UsageEntry } from "@/lib/mo-usage";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const comp = (sp.get("component_sku") ?? "").trim().slice(0, 80);
  if (!comp) return bad("ไม่รู้ว่าเป็นวัสดุตัวไหน");
  const productSku = (sp.get("product_sku") ?? "").trim() || null;
  const bomVersion = (sp.get("bom_version") ?? "").trim() || null;
  const widthCm = Number(sp.get("width_cm")) > 0 ? Number(sp.get("width_cm")) : null;
  const uom = (sp.get("uom") ?? "").trim() || null;
  const exclude = (sp.get("exclude_mo") ?? "").trim();
  const admin = supabaseAdmin();

  const [useRes, cutRes] = await Promise.all([
    admin.from("mo_material_usage").select("id, mo_no, component_sku, kind, qty, uom, lot_no, actual_width_cm, created_at")
      .eq("component_sku", comp).eq("is_active", true).order("created_at", { ascending: false }).limit(2000),
    admin.from("fabric_cut_checks").select("component_sku, product_sku, unit, est_per_unit, actual_per_unit, actual_qty, mo_no, note, measured_at")
      .eq("component_sku", comp).eq("is_active", true).order("measured_at", { ascending: false }).limit(50),
  ]);
  if (useRes.error || cutRes.error) return bad("โหลดประวัติไม่สำเร็จ ลองใหม่อีกครั้ง", 500);

  const byMo = new Map<string, (UsageEntry & { mo_no: string })[]>();
  for (const r of (useRes.data ?? []) as (UsageEntry & { mo_no: string })[]) {
    if (r.mo_no === exclude) continue;
    const a = byMo.get(r.mo_no) ?? []; a.push({ ...r, qty: Number(r.qty) }); byMo.set(r.mo_no, a);
  }
  const moNos = [...byMo.keys()].slice(0, 100);
  const history: HistoryJob[] = [];
  if (moNos.length) {
    const [moRes, sumRes] = await Promise.all([
      admin.from("manufacturing_orders").select("mo_no, product_sku, qty, good_qty, bom_version, updated_at").in("mo_no", moNos).eq("is_active", true),
      admin.from("mo_material_summary").select("mo_no, component_sku, component_name, uom, required_qty").in("mo_no", moNos).eq("component_sku", comp).eq("is_active", true),
    ]);
    for (const m of (moRes.data ?? []) as { mo_no: string; product_sku: string | null; qty: number | null; good_qty: number | null; bom_version: string | null; updated_at: string | null }[]) {
      const std = ((sumRes.data ?? []) as { mo_no: string; component_sku: string; component_name: string | null; uom: string | null; required_qty: number }[])
        .filter((s) => s.mo_no === m.mo_no).map((s) => ({ ...s, required_qty: Number(s.required_qty) || 0 }));
      const es = byMo.get(m.mo_no) ?? [];
      const s = summarizeUsage(std, es, Number(m.qty) || 0, m.good_qty != null ? Number(m.good_qty) : null).find((x) => x.component_sku === comp);
      if (!s?.complete || s.actual_per_unit == null) continue;
      history.push({
        source: "mo", ref: m.mo_no, date: es[0]?.created_at ?? m.updated_at, product_sku: m.product_sku, bom_version: m.bom_version,
        good_qty: Number(m.good_qty), std_per_unit: s.std_per_unit, actual_per_unit: s.actual_per_unit, uom: s.uom, width_cm: s.widths_cm[0] ?? null,
      });
    }
  }
  for (const c of (cutRes.data ?? []) as { product_sku: string; unit: string | null; est_per_unit: number | null; actual_per_unit: number; actual_qty: number | null; mo_no: string | null; note: string | null; measured_at: string }[]) {
    if ((c.note ?? "").startsWith("แท็บใช้จริง")) continue;   // มาจากใบสั่งผลิตด้านบนแล้ว
    const d = new Date(c.measured_at).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
    history.push({
      source: "cut_check", ref: `วัดผ้า ${d}${c.mo_no ? ` (${c.mo_no})` : ""}`, date: c.measured_at, product_sku: c.product_sku, bom_version: null,
      good_qty: c.actual_qty, std_per_unit: c.est_per_unit != null ? Number(c.est_per_unit) : null, actual_per_unit: Number(c.actual_per_unit), uom: c.unit, width_cm: null,
    });
  }
  const suggestion = suggestFromHistory({ product_sku: productSku, bom_version: bomVersion, width_cm: widthCm, uom }, history);
  return NextResponse.json({ data: suggestion, error: null });
}
