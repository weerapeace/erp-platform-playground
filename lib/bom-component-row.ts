/**
 * แถววัตถุดิบ (skus_v2) → BomComponent — ของกลางที่ /api/bom/components และ /api/bom/components/image-search ใช้ร่วมกัน
 * (ย้ายออกมาจาก route เดิม 2026-12-03 เพื่อให้ผลค้นด้วยรูปหน้าตา/ข้อมูลเหมือนผลค้นด้วยการพิมพ์ทุกประการ)
 */
import type { BomComponent } from "@/app/api/bom/components/route";

type GroupEmbed = { name: string | null; loss_percent: number | null } | null;
type UomEmbed = { name: string | null } | null;

export const BOM_COMPONENT_SELECT = "id, code, name_th, fabric_width_cm, sheet_width_cm, sheet_length_cm, supply_form, cover_image_r2_key, standard_price, material_group_id, uom_id, grp:material_groups!material_group_id ( name, loss_percent ), uom:uoms!uom_id ( name )";

export function mapBomComponentRow(r: Record<string, unknown>): BomComponent {
  const g = (Array.isArray(r.grp) ? r.grp[0] : r.grp) as GroupEmbed;
  const u = (Array.isArray(r.uom) ? r.uom[0] : r.uom) as UomEmbed;
  return {
    id: String(r.id), code: String(r.code ?? ""), name: String(r.name_th ?? ""),
    material_group_id: (r.material_group_id as string) ?? null,
    material_type: g?.name ?? null, loss_percent: g?.loss_percent != null ? Number(g.loss_percent) : null,
    fabric_width_cm: r.fabric_width_cm != null ? Number(r.fabric_width_cm) : null,
    sheet_width_cm: r.sheet_width_cm != null ? Number(r.sheet_width_cm) : null,
    supply_form: r.supply_form === "roll" || r.supply_form === "sheet" ? r.supply_form : null,
    sheet_length_cm: r.sheet_length_cm != null ? Number(r.sheet_length_cm) : null,
    uom_id: (r.uom_id as string) ?? null, uom_name: u?.name ?? null, image_key: (r.cover_image_r2_key as string) ?? null,
    standard_price: r.standard_price != null ? Number(r.standard_price) : null,
  };
}
