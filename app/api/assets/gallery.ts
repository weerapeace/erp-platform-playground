/**
 * แกลเลอรีรูปของสินค้า (ฝั่งเซิร์ฟเวอร์ · ใช้ร่วม) — ย้ายออกมาจาก /api/assets/brand-tree (2026-12-16) ให้สตูดิโอวิดีโอโปรโมทใช้ตัวเดียวกัน
 *   galleryFor   = แกลเลอรี "จริง" ของ entity: รูปภาพเพิ่มเติม (erp_playground_attachments: รูปหลักก่อน → ลำดับในฟอร์ม) + รูป Odoo (asset_usages) รวมตัดซ้ำ
 *   usageGallery = รูปจาก asset_usages อย่างเดียว (เช่น Description)
 *   ทุกรูปมี key = r2 key (วาดบนผืนภาพ/ใช้เป็นรูปสินค้าได้ตรง ๆ) · url = /api/r2-image?key=… หรือ public_url
 * ใช้ที่: /api/assets/brand-tree · /api/promo-video/images
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { buildRow, loadTags, loadUsageCounts, type AssetRow } from "./shared";

type Admin = ReturnType<typeof supabaseAdmin>;

/** รูปแสดงในมุมมองแบรนด์ (อ่านอย่างเดียว) — ไม่ต้องเป็น asset จริงก็แสดงได้ */
export type GalleryImg = { id: string; url: string; title: string; key: string };

/** asset_ids (เรียงลำดับมาแล้ว) → AssetRow[] คงลำดับเดิม */
export async function rowsByIds(admin: Admin, orderedIds: string[]): Promise<AssetRow[]> {
  const ids = [...new Set(orderedIds)];
  if (ids.length === 0) return [];
  const { data } = await admin.from("assets").select("*").in("id", ids).eq("status", "active");
  const rows = (data ?? []) as Parameters<typeof buildRow>[0][];
  const tagsBy = await loadTags(admin, ids);
  const useBy = await loadUsageCounts(admin, ids);
  const map = new Map(rows.map((r) => [r.id, buildRow(r, tagsBy.get(r.id) ?? [], useBy.get(r.id) ?? 0)]));
  return orderedIds.map((id) => map.get(id)).filter((x): x is AssetRow => !!x);
}

/** asset_ids ที่ผูกกับ (module, record_id) เรียงตาม sort_order (null ไปท้าย) แล้ว created_at */
export async function usageIds(admin: Admin, module: string, recordId: string): Promise<string[]> {
  const { data } = await admin.from("asset_usages").select("asset_id, sort_order, created_at")
    .eq("module", module).eq("record_id", recordId)
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  return (data ?? []).map((u) => (u as { asset_id: string }).asset_id);
}

/** แกลเลอรี "จริง" ของ entity = รูปภาพเพิ่มเติม + รูป Odoo (asset_usages) รวม dedup */
export async function galleryFor(admin: Admin, entityType: string, entityId: string, usageModule: string): Promise<GalleryImg[]> {
  const { data: att } = await admin.from("erp_playground_attachments")
    .select("id, file_name, public_url, file_path, is_primary, sort_order, created_at")
    .eq("entity_type", entityType).eq("entity_id", entityId)
    .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  type Att = { id: string; file_name: string | null; public_url: string | null; file_path: string };
  const attList = ((att ?? []) as Att[]).map((a) => ({
    id: "att:" + a.id,
    url: a.public_url || `/api/r2-image?key=${encodeURIComponent(a.file_path)}`,
    title: a.file_name ?? "",
    key: a.file_path,
  }));
  const seen = new Set(attList.map((a) => a.key));
  const odoo = (await rowsByIds(admin, await usageIds(admin, usageModule, entityId)))
    .filter((r) => !seen.has(r.r2_key))
    .map((r) => ({ id: r.id, url: r.url, title: r.title, key: r.r2_key }));
  return [...attList, ...odoo];
}

/** แกลเลอรีจาก asset_usages อย่างเดียว (เช่น Description) → GalleryImg */
export async function usageGallery(admin: Admin, module: string, recordId: string): Promise<GalleryImg[]> {
  return (await rowsByIds(admin, await usageIds(admin, module, recordId))).map((r) => ({ id: r.id, url: r.url, title: r.title, key: r.r2_key }));
}
