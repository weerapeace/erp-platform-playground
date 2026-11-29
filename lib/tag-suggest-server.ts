/**
 * เดาแท็กให้สินค้าที่กำลังสร้าง (server) — อ่านแท็ก/กลุ่ม/แบรนด์/หมวดจากฐานข้อมูล แล้วใช้กฎกลาง lib/tag-suggest-rules (ไม่ใช้ AI)
 * ใช้ร่วม: GET /api/product-tags/suggest/new (ปุ่มแนะนำแท็ก · ปุ่มไมค์) + ผู้ช่วยสั่งงานผ่าน LINE (lib/voice-line-server)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { suggestTagsForNewItem } from "@/lib/tag-suggest-rules";

type Admin = ReturnType<typeof supabaseAdmin>;
const UUID = /^[0-9a-f-]{36}$/i;

export async function suggestTagsForNewItemFromDb(admin: Admin, input: { code: string; name: string; brandId?: string; categoryId?: string; parentId?: string }) {
  const { code, name, brandId = "", categoryId = "", parentId = "" } = input;
  const [fams, grps, brand, cat, parentTags] = await Promise.all([
    admin.from("product_families").select("id, name, group_id").not("is_active", "is", false),
    admin.from("product_family_groups").select("id, name, parent_group_id, single_select"),
    UUID.test(brandId) ? admin.from("brands").select("name").eq("id", brandId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    UUID.test(categoryId) ? admin.from("product_categories").select("name").eq("id", categoryId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    UUID.test(parentId) ? admin.from("parent_skus_v2_product_family_m2m").select("tgt_id").eq("src_id", parentId) : Promise.resolve({ data: [], error: null }),
  ]);
  if (fams.error || grps.error) throw new Error(fams.error?.message ?? grps.error?.message);
  const tags = (fams.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name ?? ""), group_id: r.group_id ? String(r.group_id) : null }));
  const groups = (grps.data ?? []).map((g) => ({ id: String(g.id), name: String(g.name ?? ""), parent_group_id: g.parent_group_id ? String(g.parent_group_id) : null, single_select: !!g.single_select }));
  return suggestTagsForNewItem({
    code, name,
    brandName: (brand.data as { name?: string } | null)?.name ?? null,
    categoryName: (cat.data as { name?: string } | null)?.name ?? null,
    parentTagIds: ((parentTags.data ?? []) as { tgt_id: string }[]).map((r) => String(r.tgt_id)),
  }, tags, groups);
}
