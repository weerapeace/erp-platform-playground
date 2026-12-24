/** อ่านอัลบั้ม/รูป SAMPLE เป็นชุด — ใช้ร่วม lib/sample-gallery-server (ลิงก์ลูกค้า) + lib/sample-sku-match-server (จับคู่ SKU) */
import { PortalUserError } from "@/lib/customer-portal";
import type { AlbumRowLite, PhotoRowLite } from "@/lib/sample-gallery";
import { SAMPLE_ALBUM_MARK } from "@/lib/sample-images";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
const PAGE = 1000, CHUNK = 40;

/** ตารางของฟีเจอร์นี้ยังไม่ถูกเพิ่ม */
export const tableMissing = (e: { code?: string } | null) => e?.code === "42P01" || e?.code === "PGRST205";

/** ยังไม่ได้เพิ่มตาราง → บอกตรง ๆ แทน error ดิบ */
export function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (tableMissing(error)) throw new PortalUserError("ระบบลิงก์ลูกค้ายังไม่เปิดใช้ (ยังไม่ได้เพิ่มที่เก็บข้อมูล)");
  throw new Error(error.message);
}

export async function albumRows(admin: Admin): Promise<AlbumRowLite[]> {
  const out: AlbumRowLite[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("asset_collections").select("id, name, description, display_name, created_at, sort_order, parent_sku_codes")
      .like("description", `${SAMPLE_ALBUM_MARK}%`).is("deleted_at", null).order("created_at").order("id").range(from, from + PAGE - 1);
    check(error);
    out.push(...((data ?? []) as AlbumRowLite[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

export async function albumPhotos(admin: Admin, albumIds: string[]): Promise<Map<string, (PhotoRowLite & { sort_order: number | null })[]>> {
  type M = { asset_id: string; collection_id: string; sort_order: number | null };
  // ดึงทีละชุดพร้อมกัน (ลิงก์หนึ่งมีได้หลายร้อยอัลบั้ม)
  const readChunk = async (c: number) => { const map: M[] = []; for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("asset_collection_map").select("asset_id, collection_id, sort_order").in("collection_id", albumIds.slice(c, c + CHUNK)).order("collection_id").order("asset_id").range(from, from + PAGE - 1);
    check(error);
    map.push(...((data ?? []) as M[]));
    if ((data ?? []).length < PAGE) return map;
  } };
  const map = (await Promise.all(Array.from({ length: Math.ceil(albumIds.length / CHUNK) }, (_, i) => readChunk(i * CHUNK)))).flat();
  const ids = [...new Set(map.map((m) => m.asset_id))];
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) =>
    admin.from("assets").select("id, r2_key, width, height, created_at, updated_at, status").in("id", ids.slice(i * 200, i * 200 + 200))));
  const assets = new Map<string, PhotoRowLite>();
  for (const p of parts) { check(p.error); for (const a of (p.data ?? []) as PhotoRowLite[]) assets.set(a.id, a); }
  const out = new Map<string, (PhotoRowLite & { sort_order: number | null })[]>();
  for (const m of map) { const a = assets.get(m.asset_id); if (a) out.set(m.collection_id, [...(out.get(m.collection_id) ?? []), { ...a, sort_order: m.sort_order }]); }
  return out;
}
