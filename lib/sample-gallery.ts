// ============================================================
// sample-gallery — กติกาล้วนของ "ลิงก์ให้ลูกค้า" หน้า SAMPLE Images (ใช้ร่วมหน้าลูกค้า + พนักงาน + หลังบ้าน)
//   ลิงก์ = isgtrading.com/portal/gallery/<token> · ไม่หมดอายุ ใช้ได้จนพนักงานยกเลิก (เจ้าของเลือก 2026-12-24)
//   เทสต์: lib/__tests__/sample-gallery.test.ts · คู่มือ docs/sample-customer-gallery.md
// ============================================================
import type { CardMessage, CardStage } from "@/lib/sample-cards";
import { albumCardLabel, descendantIds, parseSampleMark, sortPhotos, sortSubAlbums, byBrandOrder, isDayAlbum } from "@/lib/sample-images";

export const GALLERY_TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
/** เพดานกันพลาดเท่านั้น (ส่งทั้งแบรนด์ได้ — หน้าลูกค้าทยอยโหลด · เจ้าของสั่ง 2026-12-24) */
export const GALLERY_MAX_ALBUMS = 1000;
export const GALLERY_TITLE_MAX = 120;
export const GALLERY_MESSAGE_MAX = 600;
export const GALLERY_NOTE_MAX = 1000;
export const GALLERY_NAME_MAX = 80;
export const galleryPath = (key: string) => `/portal/gallery/${key}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export type GalleryBrand = { name: string; color: string | null; logo_url: string | null };
export type GalleryPhoto = { id: string; key: string; width: number | null; height: number | null; rev?: string };
/** การ์ด 1 ใบ = 1 อัลบั้ม หรือสินค้าที่ยืนยันแล้ว (รูปจากทุกอัลบั้มรวมกัน) · name ว่าง = "ชุดที่ N" · date = วันที่ลงรูป (ใช้กรองเดือน) */
export type GalleryGroup = { ref: string; album_id: string; name: string | null; name_en: string | null; date: string; photos: GalleryPhoto[] };
/** การ์ดแบบเบาที่ส่งตอนเปิดหน้า: แค่ 2 รูปแรก (รูปที่ 2 ไว้สลับตอนวางเมาส์) · รูปที่เหลือ+คุยงานโหลดตอนกดเข้าชุด (GalleryDetail) */
export type GalleryItem = {
  ref: string; name: string | null; name_en: string | null; date: string; total: number; photos: GalleryPhoto[];
  /** ที่ลูกค้าตั้งเอง */
  customer_name: string | null; customer_code: string | null;
  stage: CardStage | null; due: string | null;
  /** หมวดของทีมที่ชุดนี้อยู่ (เฉพาะหมวดที่เปิดโชว์) */
  cats?: string[];
};
export type GalleryDetail = { photos: GalleryPhoto[]; stage: CardStage | null; due: string | null; messages: CardMessage[]; can_approve: boolean };
export const CARD_PHOTOS = 2;
/** ข้อมูลที่ลูกค้าเห็น — ไม่มีชื่ออัลบั้ม ชื่อไฟล์ โน้ตภายใน รหัสสินค้า หรือชื่อพนักงาน */
export type CustomerGallery = {
  title: string; title_en?: string | null; message: string | null; message_en?: string | null; brand: GalleryBrand | null; items: GalleryItem[];
  /** สีช้างชุดเริ่มต้นที่ทีมตั้ง (null = ELEPHANT_DEFAULT) */
  elephants: string[] | null;
  /** ทีมตั้งชื่อเอง = โชว์ชื่อบนหน้าอัลบั้ม (ไม่ได้ตั้ง = มีแต่โลโก้) */
  own_title?: boolean;
  /** หมวดที่เปิดโชว์ ตามลำดับที่ทีมจัด · จำนวนต่อแถวบนคอม · เล่นฉากเปิดครั้งแรกไหม (หน้าตั้งค่าลูกค้า) */
  tabs?: { key: string; name?: string; name_en?: string | null }[]; cols?: number; intro?: boolean;
  /** ฉากเปิด Good Goods: แบบขยับ + คำพูดที่ทีมแก้ (lib/sample-gallery-settings) */
  intro_seconds?: number; pan?: "slow" | "medium" | "off"; motion?: "parts" | "soft"; night?: boolean; night_after?: number; speech?: Partial<Record<string, { th: string | null; en: string | null }>>;
};

// ── ช้างเดินบนหน้าอัลบั้ม (เฉพาะ Good Goods · เจ้าของเลือกแบบ A 2026-12-24) ──
export const ELEPHANT_COLORS = [
  { color: "#12395b", th: "กรมท่า", en: "Navy" }, { color: "#b3322b", th: "แดงชาด", en: "Vermilion" }, { color: "#c9560f", th: "ส้มอิฐ", en: "Burnt orange" }, { color: "#b98a1e", th: "ทอง", en: "Gold" },
  { color: "#3f7350", th: "เขียวใบบัว", en: "Lotus green" }, { color: "#2f7fb0", th: "ฟ้าคราม", en: "Indigo blue" }, { color: "#cf6f8d", th: "ชมพูบัว", en: "Lotus pink" }, { color: "#6b4c8f", th: "ม่วง", en: "Purple" },
] as const;
export const ELEPHANT_DEFAULT: readonly string[] = ["#12395b", "#c9560f", "#3f7350"];
export const ELEPHANT_MAX = 8;
/** รายการสีช้าง: รหัสสีถูกต้องเท่านั้น ไม่เกิน 8 ตัว · ไม่ใช่รายการ = null (ใช้ค่าเริ่มต้น) · รายการว่าง = ไม่มีช้าง */
export const cleanElephants = (raw: unknown): string[] | null => (Array.isArray(raw) ? raw.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).map((c) => c.toLowerCase()).slice(0, ELEPHANT_MAX) : null);
/** สีของช้างตัวถัดไป: สีที่ยังไม่มีก่อน */
export const nextElephantColor = (used: readonly string[]): string => (ELEPHANT_COLORS.find((c) => !used.includes(c.color)) ?? ELEPHANT_COLORS[used.length % ELEPHANT_COLORS.length]).color;

export type GalleryReplyItem = { photo_id: string; liked: boolean; note: string | null };
export type GalleryReplyInput = { customer_name: string | null; note: string | null; items: GalleryReplyItem[] };
/** หัวใจทั้งหมดของเครื่องนี้ ณ ตอนนี้ (ส่งทับของเดิม) · client = รหัสสุ่มประจำเครื่อง ไม่ใช่ตัวตนลูกค้า */
export type GalleryHearts = { client: string; customer_name: string | null; items: GalleryReplyItem[] };
export type GalleryReplyInfo = { id: string; customer_name: string | null; note: string | null; created_at: string; items: (GalleryReplyItem & { key: string | null })[] };
export type GalleryLinkInfo = {
  id: string; url: string; short_url: string | null; /** ว่าง = ใช้ข้อความกลางของแบรนด์ */ title: string | null; message: string | null; brand_id: string | null; album_ids: string[];
  view_count: number; last_viewed_at: string | null; revoked: boolean; created_by_name: string | null; created_at: string; elephants: string[] | null; replies: GalleryReplyInfo[];
};

const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

/** ค่าที่พนักงานกรอกตอนสร้าง/แก้ลิงก์ → ค่าที่บันทึกได้ หรือข้อความบอกว่าขาดอะไร · ชื่อ/ข้อความ/ช้างว่าง = ใช้ค่ากลางของแบรนด์ */
export function cleanLinkInput(raw: Record<string, unknown>): { title: string | null; message: string | null; album_ids: string[]; elephants: string[] | null } | { error: string } {
  const title = text(raw.title, GALLERY_TITLE_MAX);
  const album_ids = [...new Set((Array.isArray(raw.album_ids) ? raw.album_ids : []).filter(isUuid))];
  if (!album_ids.length) return { error: "เลือกอัลบั้มอย่างน้อย 1 อัลบั้ม" };
  if (album_ids.length > GALLERY_MAX_ALBUMS) return { error: `เลือกได้ไม่เกิน ${GALLERY_MAX_ALBUMS} อัลบั้มต่อลิงก์` };
  return { title, message: text(raw.message, GALLERY_MESSAGE_MAX), album_ids, elephants: cleanElephants(raw.elephants) };
}

/** คำตอบลูกค้า: เอาเฉพาะรูปที่อยู่ในลิงก์นี้จริง · รูปซ้ำ = ตัวหลังสุด · ไม่มีอะไรเลย = null */
export function cleanReply(raw: Record<string, unknown>, allowed: ReadonlySet<string>): GalleryReplyInput | null {
  const byId = new Map<string, GalleryReplyItem>();
  for (const x of Array.isArray(raw.items) ? raw.items.slice(0, 10000) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (typeof r.photo_id !== "string" || !allowed.has(r.photo_id)) continue;
    const item = { photo_id: r.photo_id, liked: r.liked === true, note: text(r.note, GALLERY_NOTE_MAX) };
    if (item.liked || item.note) byId.set(item.photo_id, item); else byId.delete(item.photo_id);
  }
  const out = { customer_name: text(raw.customer_name, GALLERY_NAME_MAX), note: text(raw.note, GALLERY_NOTE_MAX), items: [...byId.values()] };
  return out.items.length || out.note ? out : null;
}

export const replyCounts = (r: Pick<GalleryReplyInput, "items">) => ({ liked: r.items.filter((i) => i.liked).length, notes: r.items.filter((i) => i.note).length });

export const ALBUM_NAME_MAX = 120;
export type AlbumName = { album_id: string; name: string | null; name_en: string | null };
/** 1 แถวของหน้าพิมพ์ชื่อรุ่น · label = ชื่อภายใน · linked = ชื่อจากรุ่นที่เชื่อมไว้ (ใช้เมื่อไม่ได้พิมพ์) */
export type AlbumNameRow = AlbumName & { label: string; keys: string[]; total: number; linked: string | null; linked_en: string | null };
/** ชื่อรุ่นที่ทีมพิมพ์: ว่างทั้งคู่ = ลบชื่อ · ใส่แต่อังกฤษ = ใช้เป็นชื่อหลักด้วย */
export function cleanAlbumNames(raw: unknown): AlbumName[] | { error: string } {
  const byId = new Map<string, AlbumName>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    if (!isUuid(r.album_id)) return { error: "อัลบั้มไม่ถูกต้อง ลองโหลดใหม่" };
    const name = text(r.name, ALBUM_NAME_MAX), name_en = text(r.name_en, ALBUM_NAME_MAX);
    byId.set(r.album_id, { album_id: r.album_id, name: name ?? name_en, name_en });
  }
  if (!byId.size) return { error: "ยังไม่มีชื่อที่แก้" };
  return byId.size > GALLERY_MAX_ALBUMS ? { error: `บันทึกได้ครั้งละไม่เกิน ${GALLERY_MAX_ALBUMS} ชื่อ` } : [...byId.values()];
}

export type AlbumRowLite = { id: string; name: string; description: string | null; display_name: string | null; created_at: string; sort_order: number | null; parent_sku_codes?: unknown };
type PickedAlbum = { id: string; name: string; created_at: string; parent_sku_codes?: unknown };
/** อัลบั้มที่เลือก + อัลบั้มย่อยทุกชั้น เรียงเหมือนเลข #N บนหน้า SAMPLE (ไม่ใช่ลำดับที่ติ๊ก · แม่ก่อนลูก · ไม่ซ้ำ) */
export function expandAlbums(rows: readonly AlbumRowLite[], picked: readonly string[]): PickedAlbum[] {
  const all = rows.flatMap((r) => { const m = parseSampleMark(r.description); return m ? [{ ...r, parent_id: m.parentId, deep: { photos: 0, sent: 0, sub_count: 0 }, parent_sku_codes: [] as string[] }] : []; });
  const byId = new Map(all.map((a) => [a.id, a]));
  const codes = new Map(rows.map((r) => [r.id, r.parent_sku_codes]));
  const out: PickedAlbum[] = [];
  const seen = new Set<string>();
  // อัลบั้มของวันไม่มีการ์ดบนหน้า SAMPLE → แตกเป็นอัลบั้มข้างใน (รูปที่ยังไม่จัดของวันนั้นไปท้ายสุด)
  const top = picked.flatMap((id) => { const a = byId.get(id); return !a ? [] : isDayAlbum(a) ? [a, ...all.filter((x) => x.parent_id === id)] : [a]; });
  const days = new Set(top.filter((a) => isDayAlbum(a)).map((a) => a.id));
  top.sort((a, b) => Number(days.has(a.id)) - Number(days.has(b.id)) || byBrandOrder(a, b));
  const picks = new Set(top.map((a) => a.id));
  // แม่ถูกเลือกด้วย → อัลบั้มย่อยไปต่อท้ายแม่ ไม่ขึ้นเอง
  const underPick = (id: string) => { for (let p = byId.get(id)?.parent_id ?? null, n = 0; p && n < 20; p = byId.get(p)?.parent_id ?? null, n++) if (picks.has(p) && !days.has(p)) return true; return false; };
  for (const { id } of top) {
    if (underPick(id)) continue;
    const subs = days.has(id) ? [] : sortSubAlbums(descendantIds(all, id).flatMap((x) => byId.get(x) ?? []), "manual").map((a) => a.id);
    for (const x of [id, ...subs]) {
      if (seen.has(x)) continue;
      seen.add(x);
      const a = byId.get(x)!;
      out.push({ id: x, name: albumCardLabel(a), created_at: a.created_at, parent_sku_codes: codes.get(x) });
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
