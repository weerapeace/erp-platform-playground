/**
 * กำไร-ขาดทุนต่อออเดอร์ — ตัวโหลดข้อมูล (ของกลาง · server เท่านั้น) · สูตร = lib/order-profit-calc (pure + เทสต์)
 * --------------------------------------------------------------------------
 * ใช้ที่: GET /api/platform-profit (หน้า /master/platform-profit)
 * ออเดอร์ + รายการสินค้า + รายได้จริง = loadFeeContext (lib/marketing-fees-server · ตัวเดียวกับแท็บค่าธรรมเนียม/กำไรหน้าการตลาด)
 * ต้นทุนต่อชิ้น (เจ้าของเลือก 2026-11-30 ข้อ 1) ตามลำดับ:
 *   1) skus_v2.standard_price (ราคาซื้อ/ต้นทุนจริง)  2) parent_skus_v2.product_cost (ต้นทุนรุ่น)
 *   3) "ประมาณจากสูตรผลิต" = deriveCost (lib/cost-calc) ของสูตร BOM หลัก → ล่าสุด: วัตถุดิบ (lib/cost-inputs bomMaterialCost) + ค่าแรงกลาง + งานเหมา
 *      + ต้นทุนที่บันทึกไว้ในเครื่องคิดต้นทุน (เฉพาะ SKU → ทั้งรุ่น · lib/parent-prices pickSavedCosting) — กติกาเดียวกับแท็บราคาของรุ่น
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { r2ImageUrl } from "@/lib/r2-image";
import { bomMaterialCost } from "@/lib/cost-inputs";
import { DEFAULT_SCENARIO, deriveCost, normScenario } from "@/lib/cost-calc";
import { pickSavedCosting, type SavedCostingLite } from "@/lib/parent-prices";
import { loadSetRecipes } from "@/lib/sku-set-server";
import { setUnitCost, type SetRecipe } from "@/lib/sku-set";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const chunk = <T,>(xs: readonly T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** set = ชุดสินค้า (รวมต้นทุนชิ้นในชุด · lib/sku-set setUnitCost) */
export type UnitCostSrc = "sku" | "parent" | "bom" | "set";
export type SkuCostInfo = {
  id: string; code: string; name: string; parentId: string | null; parentCode: string; parentName: string; image: string | null;
  standardPrice: number | null; unit: number | null; src: UnitCostSrc | null;
  /** ต้นทุนจากสูตรผลิตที่ "สูงกว่าราคาขาย" (น่าจะสูตรผิด) — ไม่เอามาคิดกำไร แต่บอกให้ไปตรวจสูตร */
  bomSuspect: number | null;
};

/**
 * ข้อมูลสินค้า + ต้นทุนต่อชิ้นของ SKU ที่ขายได้ · withCost=false (ไม่มีสิทธิ์ดูต้นทุน) = ไม่ถามต้นทุนเลย
 * sellPrice = ราคาขายเฉลี่ยต่อชิ้นในช่วงนั้น (ใช้กันต้นทุนประมาณที่ผิดปกติ — เจอจริง: PIX36 สูตรคิดได้ ฿3,558 ขาย ฿750)
 */
export async function loadSkuCosts(admin: Admin, skuIds: readonly string[], withCost: boolean, sellPrice?: Map<string, number>): Promise<Map<string, SkuCostInfo>> {
  const out = new Map<string, SkuCostInfo>();
  const ids = [...new Set(skuIds)].filter(Boolean);
  type Parent = { id: string; code: string | null; name_th: string | null; product_cost: number | null; cover_image_r2_key: string | null };
  type Sku = { id: string; code: string | null; name_th: string | null; standard_price: number | null; cover_image_r2_key: string | null; parent_skus_v2: Parent | Parent[] | null };
  const parts = await Promise.all(chunk(ids, 200).map((part) => admin.from("skus_v2")
    .select("id, code, name_th, standard_price, cover_image_r2_key, parent_skus_v2 ( id, code, name_th, product_cost, cover_image_r2_key )").in("id", part)));
  for (const p of parts) {
    if (p.error) throw new Error(p.error.message);
    for (const s of (p.data ?? []) as unknown as Sku[]) {
      const par = Array.isArray(s.parent_skus_v2) ? s.parent_skus_v2[0] : s.parent_skus_v2;
      const std = num(s.standard_price), pc = num(par?.product_cost);
      out.set(s.id, {
        id: s.id, code: s.code ?? "", name: s.name_th ?? s.code ?? "—", parentId: par?.id ?? null, parentCode: par?.code ?? "",
        parentName: [par?.code, par?.name_th].filter(Boolean).join(" · "),
        image: r2ImageUrl((s.cover_image_r2_key || par?.cover_image_r2_key) ?? null, 120),
        standardPrice: withCost ? (s.standard_price == null ? null : std) : null,
        unit: withCost ? (std > 0 ? std : pc > 0 ? pc : null) : null,
        src: withCost ? (std > 0 ? "sku" : pc > 0 ? "parent" : null) : null, bomSuspect: null,
      });
    }
  }
  if (!withCost) return out;

  // 🎁 ชุดสินค้า (ชุดเสมือน) ที่ยังไม่มีต้นทุนของตัวเอง → ต้นทุนชุด = รวมต้นทุนชิ้น × จำนวนต่อชุด (ข้อเสนอ 5 · 2026-12-03)
  //    ชิ้นไหนใช้ต้นทุนประมาณจากสูตรผลิต = ชุดนั้นนับเป็น "ประมาณ" ด้วย · ชิ้นไหนไม่มีต้นทุน = ชุดไม่มีต้นทุน (ไม่เดา)
  const setRecipes = await loadSetRecipes(admin, [...out.values()].filter((s) => s.unit == null).map((s) => s.id)).catch(() => new Map<string, SetRecipe>());
  if (setRecipes.size) {
    const pieceIds = [...new Set([...setRecipes.values()].flatMap((r) => r.items.map((i) => i.sku_id)))].filter((id) => !setRecipes.has(id));
    const pc = await loadSkuCosts(admin, pieceIds, true);
    for (const [id, r] of setRecipes) {
      const s = out.get(id); if (!s) continue;
      const c = setUnitCost(r.items, (pid) => pc.get(pid)?.unit ?? null);
      if (c.cost != null) { s.unit = c.cost; s.src = r.items.some((i) => pc.get(i.sku_id)?.src === "bom") ? "bom" : "set"; }
    }
  }

  // 3) ประมาณจากสูตรผลิต — เฉพาะตัวที่ยังไม่มีต้นทุน
  const need = [...out.values()].filter((s) => s.unit == null && s.code);
  if (!need.length) return out;
  const codes = need.map((s) => s.code);
  const bhParts = await Promise.all(chunk(codes, 100).map((cs) => admin.from("bom_headers").select("bom_code, product_sku, is_default, created_at").in("product_sku", cs).eq("is_active", true)));
  const bomOf = new Map<string, string>();
  const bh = bhParts.flatMap((p) => (p.data ?? []) as Row[])
    .sort((x, y) => (Number(!!y.is_default) - Number(!!x.is_default)) || String(y.created_at ?? "").localeCompare(String(x.created_at ?? "")));
  for (const b of bh) { const sku = String(b.product_sku); if (!bomOf.has(sku)) bomOf.set(sku, String(b.bom_code)); }
  const bomCodes = [...new Set(bomOf.values())];
  if (!bomCodes.length) return out;
  const parentCodes = [...new Set(need.map((s) => s.parentCode).filter(Boolean))];
  const [lineParts, laborParts, pieceParts, savedParts] = await Promise.all([
    Promise.all(chunk(bomCodes, 20).map((cs) => admin.from("bom_lines").select("bom_code, component_sku, component_name, material_type, uom, qty").in("bom_code", cs).eq("is_active", true))),
    Promise.all(chunk(bomCodes, 50).map((cs) => admin.from("bom_labor_rates").select("bom_code, rate").in("bom_code", cs).is("craftsman_id", null).eq("is_current", true).eq("is_active", true))),
    Promise.all(chunk(bomCodes, 50).map((cs) => admin.from("bom_piecework_lines").select("bom_code, job_name, rate, qty_per").in("bom_code", cs).eq("is_active", true))),
    Promise.all([
      ...chunk(codes, 50).map((cs) => admin.from("product_costings").select("target_type, target_code, qty_basis, scenario").eq("is_current", true).eq("is_active", true).eq("target_type", "sku").in("target_code", cs)),
      ...chunk(parentCodes, 50).map((cs) => admin.from("product_costings").select("target_type, target_code, qty_basis, scenario").eq("is_current", true).eq("is_active", true).eq("target_type", "parent").in("target_code", cs)),
    ]),
  ]);
  const lines = lineParts.flatMap((r) => (r.data ?? []) as Row[]);
  const compCodes = [...new Set(lines.map((l) => String(l.component_sku ?? "")).filter(Boolean))];
  const stdParts = await Promise.all(chunk(compCodes, 100).map((cs) => admin.from("skus_v2").select("code, standard_price").in("code", cs)));
  const std = new Map<string, number>();
  for (const r of stdParts.flatMap((p) => (p.data ?? []) as Row[])) std.set(String(r.code), num(r.standard_price));
  const linesBy = new Map<string, Row[]>(); for (const l of lines) { const k = String(l.bom_code); (linesBy.get(k) ?? linesBy.set(k, []).get(k)!).push(l); }
  const laborBy = new Map<string, number>(); for (const r of laborParts.flatMap((p) => (p.data ?? []) as Row[])) laborBy.set(String(r.bom_code), num(r.rate));
  const pieceBy = new Map<string, { job_name: string; rate: number; qty_per: number }[]>();
  for (const r of pieceParts.flatMap((p) => (p.data ?? []) as Row[])) {
    const k = String(r.bom_code); (pieceBy.get(k) ?? pieceBy.set(k, []).get(k)!).push({ job_name: String(r.job_name ?? ""), rate: num(r.rate), qty_per: num(r.qty_per) || 1 });
  }
  const saved = savedParts.flatMap((p) => (p.data ?? []) as Row[]) as unknown as SavedCostingLite[];
  for (const s of need) {
    const bomCode = bomOf.get(s.code); if (!bomCode) continue;
    const mat = bomMaterialCost(linesBy.get(bomCode) ?? [], std);
    const pick = pickSavedCosting(s.code, s.parentCode, saved);
    const d = deriveCost({
      qty: pick.qty, sell_price: 0, material_cost_pp: mat.material_cost_pp, materials: mat.materials,
      central_rate: laborBy.get(bomCode) ?? 0, est_labor_pp: 0, system_piece: pieceBy.get(bomCode) ?? [],
    }, pick.scenario ? normScenario(pick.scenario) : DEFAULT_SCENARIO);
    if (!(d.costPP > 0)) continue;
    const unit = Math.round(d.costPP * 100) / 100;
    const sell = sellPrice?.get(s.id) ?? 0;
    if (sell > 0 && unit > sell) s.bomSuspect = unit;   // ต้นทุนเกินราคาขาย = สูตรน่าจะผิด → ไม่ใช้
    else { s.unit = unit; s.src = "bom"; }
  }
  return out;
}

/** เลขออเดอร์ของร้าน (ทีละ 200 ใบ พร้อมกัน 4 ชุด) */
export async function loadOrderNumbers(admin: Admin, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const parts = chunk([...new Set(ids)], 200);
  for (let i = 0; i < parts.length; i += 4) {
    const got = await Promise.all(parts.slice(i, i + 4).map((p) => admin.from("platform_orders").select("id, external_order_id").in("id", p)));
    for (const g of got) for (const r of (g.data ?? []) as { id: string; external_order_id: string | null }[]) if (r.external_order_id) out.set(r.id, r.external_order_id);
  }
  return out;
}
