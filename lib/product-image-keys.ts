/**
 * 🖼 รูปของ Parent SKU ให้ AI ดู (ของกลางฝั่งเซิร์ฟเวอร์) — ไล่ 4 ชั้นตามลำดับ
 *   ① รูปปก ② แกลเลอรี "รูปภาพเพิ่มเติม" ของ Parent ③ รูป Description (มักเป็นรูปสเปค/อินโฟกราฟิก) ④ รูปของ SKU ลูก (ปก + แกลเลอรี)
 *
 * ที่เก็บจริง (เช็กข้อมูล 2026-11-30 จากรายงาน KCPB018 — เดิมอ่านแค่ asset_usages จึงไม่เห็นแกลเลอรี):
 *   แกลเลอรี Parent = erp_playground_attachments (entity_type parent_skus_v2) ← หลัก · asset_usages module=parent_sku = ของเดิม (รวมไว้ ไม่ซ้ำ)
 *   รูป Description = asset_usages module=parent_sku_description
 *   รูป SKU ลูก   = lib/sku-gallery-images loadSkuImagesByCode (ปก → แกลเลอรี → ของตัวสี)
 * ใช้ที่: /api/ai/product-detail · /api/ai/desc-highlights · ประตู Claude/Codex (get_product_images)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSkuImagesByCode } from "@/lib/sku-gallery-images";

export type ImageGroup = "parent" | "desc" | "sku";
/** ชนิดละเอียด (ประตู Claude/Codex บอก AI ว่ารูปไหนคืออะไร) — cover/gallery อยู่กลุ่ม parent */
export type ImageKind = "cover" | "gallery" | "desc" | "sku";
export type ParentImage = { key: string; group: ImageGroup; kind: ImageKind; sku?: string };

/** รูปทั้งหมดของ Parent ตามลำดับ (ไม่ตัดจำนวน · ไม่ซ้ำ) */
export async function loadParentImages(admin: SupabaseClient, parentId: string, cover: string | null): Promise<ParentImage[]> {
  const [att, uParent, uDesc, skuImgs] = await Promise.all([
    admin.from("erp_playground_attachments").select("file_path, content_type")
      .eq("entity_type", "parent_skus_v2").eq("entity_id", parentId)
      .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("id", { ascending: true }).limit(60),
    admin.from("asset_usages").select("asset_id, sort_order").eq("module", "parent_sku").eq("record_id", parentId).order("sort_order", { ascending: true }).limit(60),
    admin.from("asset_usages").select("asset_id, sort_order").eq("module", "parent_sku_description").eq("record_id", parentId).order("sort_order", { ascending: true }).limit(60),
    loadSkuImagesByCode(admin, parentId).catch(() => ({} as Record<string, string[]>)),
  ]);

  // asset_usages → r2 key
  const usageIds = [...((uParent.data ?? []) as { asset_id: string | null }[]), ...((uDesc.data ?? []) as { asset_id: string | null }[])]
    .map((r) => r.asset_id).filter((x): x is string => !!x);
  const keyOf = new Map<string, string>();
  if (usageIds.length) {
    const { data: assets } = await admin.from("assets").select("id, r2_key").in("id", [...new Set(usageIds)]);
    for (const a of (assets ?? []) as { id: string; r2_key: string | null }[]) if (a.r2_key) keyOf.set(a.id, a.r2_key);
  }

  const out: ParentImage[] = [];
  const seen = new Set<string>();
  const add = (key: string | null | undefined, group: ImageGroup, kind: ImageKind, sku?: string) => {
    const k = (key ?? "").trim();
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push({ key: k, group, kind, ...(sku ? { sku } : {}) });
  };
  add(cover, "parent", "cover");
  for (const r of (att.data ?? []) as { file_path: string | null; content_type: string | null }[])
    if (!r.content_type || r.content_type.startsWith("image/")) add(r.file_path, "parent", "gallery");
  for (const r of (uParent.data ?? []) as { asset_id: string | null }[]) add(r.asset_id ? keyOf.get(r.asset_id) : null, "parent", "gallery");
  for (const r of (uDesc.data ?? []) as { asset_id: string | null }[]) add(r.asset_id ? keyOf.get(r.asset_id) : null, "desc", "desc");
  for (const code of Object.keys(skuImgs).sort()) for (const k of skuImgs[code]) add(k, "sku", "sku", code);
  return out;
}

/** แบบมีกลุ่ม (ป๊อป AI ร่างโชว์แยกกลุ่ม) — Parent (ปก + แกลเลอรี) → Description → SKU ลูก */
export async function parentImageKeyGroups(admin: SupabaseClient, parentId: string, cover: string | null, max: number): Promise<{ key: string; group: ImageGroup }[]> {
  return (await loadParentImages(admin, parentId, cover)).slice(0, max).map(({ key, group }) => ({ key, group }));
}

export async function parentImageKeys(admin: SupabaseClient, parentId: string, cover: string | null, max: number): Promise<string[]> {
  return (await loadParentImages(admin, parentId, cover)).slice(0, max).map((x) => x.key);
}
