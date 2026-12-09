/**
 * ฝั่ง server ของ "แก้รายการนับ / Parent จากรายการนับ" (lib/count-item-edit.ts = กติกา pure)
 * ห้ามใส่ "use client"
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import type { SkuMaster } from "@/lib/count-item-edit";

type Admin = ReturnType<typeof supabaseAdmin>;

const SKU_COLS = "id, code, name_th, color, hardware, uom_id, list_price, description, standard_price, rmb_cost, seller_partner_id, parent_sku_id, cover_image_r2_key, inner_w, inner_h, weight_g, item_condition, note";

/** ข้อมูล SKU หลักของรายการนับ (ทีละ 200) + ร้าน + แม่ + ขนาดจากแม่ + จำนวนรูป + ประเภท/แท็ก */
export async function loadSkuMasters(admin: Admin, ids: string[]): Promise<SkuMaster[]> {
  const uniq = [...new Set(ids.filter(Boolean))];
  const out: SkuMaster[] = [];
  for (let i = 0; i < uniq.length; i += 200) {
    const part = uniq.slice(i, i + 200);
    const { data: skus, error } = await admin.from("skus_v2").select(SKU_COLS).in("id", part);
    if (error) throw new Error(error.message);
    const rows = (skus ?? []) as unknown as Record<string, unknown>[];
    const parentIds = [...new Set(rows.map((r) => r.parent_sku_id as string | null).filter(Boolean))] as string[];
    const partnerIds = [...new Set(rows.map((r) => r.seller_partner_id as string | null).filter(Boolean))] as string[];
    const [pr, pa, at, fm] = await Promise.all([
      parentIds.length ? admin.from("parent_skus_v2").select("id, code, name_th, size_length_cm, size_height_cm, size_thickness_cm").in("id", parentIds) : Promise.resolve({ data: [] }),
      partnerIds.length ? admin.from("partners_v2").select("id, display_name, name_th").in("id", partnerIds) : Promise.resolve({ data: [] }),
      admin.from("erp_playground_attachments").select("entity_id, content_type").eq("entity_type", "skus_v2").in("entity_id", part),
      admin.from("skus_v2_product_family_m2m").select("src_id, tgt_id").in("src_id", part),
    ]);
    const pm = new Map(((pr.data ?? []) as Record<string, unknown>[]).map((p) => [p.id as string, p]));
    const nm = new Map(((pa.data ?? []) as Record<string, unknown>[]).map((p) => [p.id as string, String(p.display_name ?? p.name_th ?? "")]));
    const imgN = new Map<string, number>();
    for (const a of (at.data ?? []) as { entity_id: string; content_type: string | null }[]) {
      if (a.content_type && !a.content_type.startsWith("image/")) continue;
      imgN.set(String(a.entity_id), (imgN.get(String(a.entity_id)) ?? 0) + 1);
    }
    const famLinks = (fm.data ?? []) as { src_id: string; tgt_id: string }[];
    const famIds = [...new Set(famLinks.map((f) => f.tgt_id))];
    const { data: fams } = famIds.length ? await admin.from("product_families").select("id, name").in("id", famIds) : { data: [] };
    const fName = new Map(((fams ?? []) as { id: string; name: string }[]).map((f) => [f.id, f.name]));
    const famBy = new Map<string, string[]>();
    for (const l of famLinks) { const n = fName.get(l.tgt_id); if (n) famBy.set(l.src_id, [...(famBy.get(l.src_id) ?? []), n]); }
    for (const r of rows) {
      const p = r.parent_sku_id ? pm.get(r.parent_sku_id as string) : undefined;
      const num = (v: unknown) => (v == null ? null : Number(v));
      out.push({
        id: String(r.id), code: String(r.code ?? ""), name_th: (r.name_th as string) ?? null, color: (r.color as string) ?? null,
        hardware: (r.hardware as string) ?? null, uom_id: (r.uom_id as string) ?? null, list_price: num(r.list_price),
        description: (r.description as string) ?? null, standard_price: num(r.standard_price), rmb_cost: num(r.rmb_cost),
        seller_partner_id: (r.seller_partner_id as string) ?? null, seller_name: r.seller_partner_id ? nm.get(r.seller_partner_id as string) ?? null : null,
        parent_sku_id: (r.parent_sku_id as string) ?? null, parent_code: p ? String(p.code ?? "") : null, parent_name: p ? (p.name_th as string) ?? null : null,
        size_length_cm: p ? num(p.size_length_cm) : null, size_height_cm: p ? num(p.size_height_cm) : null, size_thickness_cm: p ? num(p.size_thickness_cm) : null,
        cover_image_r2_key: (r.cover_image_r2_key as string) ?? null, image_count: imgN.get(String(r.id)) ?? 0,
        families: famBy.get(String(r.id)) ?? [],
        family_ids: famLinks.filter((l) => l.src_id === String(r.id)).map((l) => l.tgt_id),
        inner_w: num(r.inner_w), inner_h: num(r.inner_h), weight_g: num(r.weight_g), item_condition: (r.item_condition as string) ?? null, note: (r.note as string) ?? null,
      });
    }
  }
  return out;
}

/**
 * สินค้าใหม่ที่จำ Parent ไว้ (erp_stock_count_new_items.parent_sku_id) → พอเชื่อม SKU จริงแล้ว ใส่แม่ให้ SKU นั้น
 * ใส่เฉพาะ SKU ที่ยังไม่มีแม่ (มีแม่อยู่แล้ว = ไม่ทับ คืน skipped) · best-effort ไม่ขวางการเชื่อม
 */
export async function applyNewItemParent(admin: Admin, newItemId: string, skuId: string, actor: { id?: string | null; name?: string | null }) {
  try {
    const { data: it } = await admin.from("erp_stock_count_new_items").select("parent_sku_id, temp_code").eq("id", newItemId).maybeSingle();
    const parentId = (it as { parent_sku_id?: string | null } | null)?.parent_sku_id;
    if (!parentId) return { applied: false as const };
    const { data: sku } = await admin.from("skus_v2").select("parent_sku_id").eq("id", skuId).maybeSingle();
    const cur = (sku as { parent_sku_id?: string | null } | null)?.parent_sku_id ?? null;
    if (cur) return { applied: false as const, skipped: cur !== parentId };
    const { error } = await admin.from("skus_v2").update({ parent_sku_id: parentId }).eq("id", skuId);
    if (error) return { applied: false as const, error: error.message };
    await writeAudit(admin, {
      action: "update", entityType: "skus_v2", entityId: skuId, actorId: actor.id ?? null, actorName: actor.name ?? null,
      metadata: { source: "stock_count_new_item_parent", temp_code: (it as { temp_code?: string }).temp_code, changes: auditDiff({ parent_sku_id: null }, { parent_sku_id: parentId }) },
    });
    return { applied: true as const };
  } catch { return { applied: false as const }; }
}
