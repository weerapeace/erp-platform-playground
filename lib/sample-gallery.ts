// ============================================================
// sample-gallery — กติกาล้วนของ "ลิงก์ให้ลูกค้า" หน้า SAMPLE Images (ใช้ร่วมหน้าลูกค้า + พนักงาน + หลังบ้าน)
//   ลิงก์ = isgtrading.com/portal/gallery/<token> · ไม่หมดอายุ ใช้ได้จนพนักงานยกเลิก (เจ้าของเลือก 2026-12-24)
//   เทสต์: lib/__tests__/sample-gallery.test.ts · คู่มือ docs/sample-customer-gallery.md
// ============================================================
import { albumCardLabel, descendantIds, parseSampleMark, sortPhotos, sortSubAlbums, byBrandOrder, isDayAlbum } from "@/lib/sample-images";

export const GALLERY_TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
export const GALLERY_MAX_ALBUMS = 60;
export const GALLERY_TITLE_MAX = 120;
export const GALLERY_MESSAGE_MAX = 600;
export const GALLERY_NOTE_MAX = 1000;
export const GALLERY_NAME_MAX = 80;
export const galleryPath = (key: string) => `/portal/gallery/${key}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export type GalleryBrand = { name: string; color: string | null; logo_url: string | null };
export type GalleryPhoto = { id: string; key: string; width: number | null; height: number | null; rev?: string };
/** การ์ด 1 ใบ = 1 อัลบั้ม (name = null · date = วันที่ลงรูป) หรือสินค้าที่ยืนยันแล้ว (รูปจากทุกอัลบั้มรวมกัน) */
export type GalleryItem = { name: string | null; name_en: string | null; date: string | null; photos: GalleryPhoto[] };
/** ข้อมูลที่ลูกค้าเห็น — ไม่มีชื่ออัลบั้ม ชื่อไฟล์ โน้ตภายใน รหัสสินค้า หรือชื่อพนักงาน */
export type CustomerGallery = { title: string; message: string | null; brand: GalleryBrand | null; items: GalleryItem[] };

export type GalleryReplyItem = { photo_id: string; liked: boolean; note: string | null };
export type GalleryReplyInput = { customer_name: string | null; note: string | null; items: GalleryReplyItem[] };
export type GalleryReplyInfo = { id: string; customer_name: string | null; note: string | null; created_at: string; items: (GalleryReplyItem & { key: string | null })[] };
export type GalleryLinkInfo = {
  id: string; url: string; short_url: string | null; title: string; message: string | null; brand_id: string | null; album_ids: string[];
  view_count: number; last_viewed_at: string | null; revoked: boolean; created_by_name: string | null; created_at: string; replies: GalleryReplyInfo[];
};

const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

/** ค่าที่พนักงานกรอกตอนสร้าง/แก้ลิงก์ → ค่าที่บันทึกได้ หรือข้อความบอกว่าขาดอะไร */
export function cleanLinkInput(raw: Record<string, unknown>): { title: string; message: string | null; album_ids: string[] } | { error: string } {
  const title = text(raw.title, GALLERY_TITLE_MAX);
  const album_ids = [...new Set((Array.isArray(raw.album_ids) ? raw.album_ids : []).filter(isUuid))];
  if (!title) return { error: "ตั้งชื่อที่ลูกค้าเห็นก่อน" };
  if (!album_ids.length) return { error: "เลือกอัลบั้มอย่างน้อย 1 อัลบั้ม" };
  if (album_ids.length > GALLERY_MAX_ALBUMS) return { error: `เลือกได้ไม่เกิน ${GALLERY_MAX_ALBUMS} อัลบั้มต่อลิงก์` };
  return { title, message: text(raw.message, GALLERY_MESSAGE_MAX), album_ids };
}

/** คำตอบลูกค้า: เอาเฉพาะรูปที่อยู่ในลิงก์นี้จริง · รูปซ้ำ = ตัวหลังสุด · ไม่มีอะไรเลย = null */
export function cleanReply(raw: Record<string, unknown>, allowed: ReadonlySet<string>): GalleryReplyInput | null {
  const byId = new Map<string, GalleryReplyItem>();
  for (const x of Array.isArray(raw.items) ? raw.items.slice(0, 2000) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (typeof r.photo_id !== "string" || !allowed.has(r.photo_id)) continue;
    const item = { photo_id: r.photo_id, liked: r.liked === true, note: text(r.note, GALLERY_NOTE_MAX) };
    if (item.liked || item.note) byId.set(item.photo_id, item); else byId.delete(item.photo_id);
  }
  const out = { customer_name: text(raw.customer_name, GALLERY_NAME_MAX), note: text(raw.note, GALLERY_NOTE_MAX), items: [...byId.values()] };
  return out.items.length || out.note ? out : null;
}

export const replyCounts = (r: Pick<GalleryReplyInput, "items">) => ({ liked: r.items.filter((i) => i.liked).length, notes: r.items.filter((i) => i.note).length });

export type AlbumRowLite = { id: string; name: string; description: string | null; display_name: string | null; created_at: string; sort_order: number | null };
/** อัลบั้มที่เลือก + อัลบั้มย่อยทุกชั้น เรียงเหมือนเลข #N บนหน้า SAMPLE (ไม่ใช่ลำดับที่ติ๊ก · แม่ก่อนลูก · ไม่ซ้ำ) */
export function expandAlbums(rows: readonly AlbumRowLite[], picked: readonly string[]): { id: string; name: string; created_at: string }[] {
  const all = rows.flatMap((r) => { const m = parseSampleMark(r.description); return m ? [{ ...r, parent_id: m.parentId, deep: { photos: 0, sent: 0, sub_count: 0 }, parent_sku_codes: [] as string[] }] : []; });
  const byId = new Map(all.map((a) => [a.id, a]));
  const out: { id: string; name: string; created_at: string }[] = [];
  const seen = new Set<string>();
  // อัลบั้มของวันไม่มีการ์ดบนหน้า SAMPLE → แตกเป็นอัลบั้มข้างใน (รูปที่ยังไม่จัดของวันนั้นขึ้นก่อน)
  const top = picked.flatMap((id) => { const a = byId.get(id); return !a ? [] : isDayAlbum(a) ? [a, ...all.filter((x) => x.parent_id === id)] : [a]; });
  const days = new Set(top.filter((a) => isDayAlbum(a)).map((a) => a.id));
  top.sort((a, b) => Number(days.has(b.id)) - Number(days.has(a.id)) || byBrandOrder(a, b));
  for (const { id } of top) {
    const subs = days.has(id) ? [] : sortSubAlbums(descendantIds(all, id).flatMap((x) => byId.get(x) ?? []), "manual").map((a) => a.id);
    for (const x of [id, ...subs]) {
      if (seen.has(x)) continue;
      seen.add(x);
      const a = byId.get(x)!;
      out.push({ id: x, name: albumCardLabel(a), created_at: a.created_at });
    }
  }
  return out;
}

export type PhotoRowLite = { id: string; r2_key: string; width: number | null; height: number | null; created_at: string; updated_at: string | null; status: string | null };
/** รูปของอัลบั้มที่ลูกค้าเห็น: ไม่เอาถังขยะ · เรียงตามที่จัดไว้ */
export function customerPhotos(rows: readonly (PhotoRowLite & { sort_order: number | null })[]): GalleryPhoto[] {
  const live = rows.filter((r) => r.r2_key && r.status !== "trashed").map((r) => ({ ...r, file_name: "" }));
  return sortPhotos(live, "manual").map((r) => ({ id: r.id, key: r.r2_key, width: r.width, height: r.height, ...(r.updated_at && r.updated_at !== r.created_at ? { rev: r.updated_at } : {}) }));
}
