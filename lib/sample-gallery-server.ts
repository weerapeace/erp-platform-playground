/**
 * ลิงก์อัลบั้มตัวอย่างสำหรับลูกค้า (หลังบ้าน) — กติกา lib/sample-gallery.ts
 *   พนักงาน: /api/sample-gallery/links · ลูกค้า (ไม่ล็อกอิน): /api/sample-gallery
 * กันข้อมูลหลุด: ผ่าน assertCustomerSafe · ลูกค้าตอบได้เฉพาะรูปที่อยู่ในลิงก์นั้น · ตารางเปิดให้ service role เท่านั้น
 */
import { randomBytes } from "crypto";
import { auditDiff, writeAudit } from "@/lib/audit";
import { absoluteUrl } from "@/lib/app-url";
import { assertCustomerSafe, PortalUserError } from "@/lib/customer-portal";
import { ruleRecipients } from "@/lib/notify-recipients";
import { SAMPLE_ALBUM_MARK, parseSampleMark } from "@/lib/sample-images";
import {
  GALLERY_TOKEN_RE, cleanLinkInput, cleanReply, customerPhotos, expandAlbums, galleryPath, replyCounts,
  type AlbumRowLite, type CustomerGallery, type GalleryLinkInfo, type GalleryReplyItem, type PhotoRowLite,
} from "@/lib/sample-gallery";
import { ensureShortLinks } from "@/lib/short-links-db";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type LinkRow = {
  id: string; token: string; brand_id: string | null; title: string; message: string | null; album_ids: string[]; short_url: string | null;
  view_count: number; last_viewed_at: string | null; revoked_at: string | null; created_by_name: string | null; created_at: string;
};
type ReplyRow = { id: string; link_id: string; customer_name: string | null; note: string | null; items: GalleryReplyItem[]; created_at: string };

/** กฎแจ้งเตือนของเรื่องนี้ (เลือกคนรับได้ที่ /admin/notification-rules · ไม่มีกฎ = แอดมิน) */
export const GALLERY_REPLY_EVENT = "sample.gallery_reply";
const LINKS = "sample_gallery_links", REPLIES = "sample_gallery_replies";
const PAGE = 1000, CHUNK = 40;

/** ยังไม่ได้เพิ่มตาราง → บอกตรง ๆ แทน error ดิบ */
function check(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205") throw new PortalUserError("ระบบลิงก์ลูกค้ายังไม่เปิดใช้ (ยังไม่ได้เพิ่มที่เก็บข้อมูล)");
  throw new Error(error.message);
}

async function albumRows(admin: Admin): Promise<AlbumRowLite[]> {
  const out: AlbumRowLite[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("asset_collections").select("id, name, description, display_name, created_at, sort_order")
      .like("description", `${SAMPLE_ALBUM_MARK}%`).is("deleted_at", null).order("created_at").order("id").range(from, from + PAGE - 1);
    check(error);
    out.push(...((data ?? []) as AlbumRowLite[]));
    if ((data ?? []).length < PAGE) return out;
  }
}

async function albumPhotos(admin: Admin, albumIds: string[]): Promise<Map<string, (PhotoRowLite & { sort_order: number | null })[]>> {
  const map: { asset_id: string; collection_id: string; sort_order: number | null }[] = [];
  // ดึงทีละชุด (ลิงก์หนึ่งมีได้หลายสิบอัลบั้ม — ทีละอัลบั้มช้าเกินไป)
  for (let c = 0; c < albumIds.length; c += CHUNK) for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.from("asset_collection_map").select("asset_id, collection_id, sort_order").in("collection_id", albumIds.slice(c, c + CHUNK)).order("collection_id").order("asset_id").range(from, from + PAGE - 1);
    check(error);
    map.push(...((data ?? []) as typeof map));
    if ((data ?? []).length < PAGE) break;
  }
  const ids = [...new Set(map.map((m) => m.asset_id))];
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) =>
    admin.from("assets").select("id, r2_key, width, height, created_at, updated_at, status").in("id", ids.slice(i * 200, i * 200 + 200))));
  const assets = new Map<string, PhotoRowLite>();
  for (const p of parts) { check(p.error); for (const a of (p.data ?? []) as PhotoRowLite[]) assets.set(a.id, a); }
  const out = new Map<string, (PhotoRowLite & { sort_order: number | null })[]>();
  for (const m of map) { const a = assets.get(m.asset_id); if (a) out.set(m.collection_id, [...(out.get(m.collection_id) ?? []), { ...a, sort_order: m.sort_order }]); }
  return out;
}

async function buildGallery(admin: Admin, src: Pick<LinkRow, "title" | "message" | "brand_id" | "album_ids">): Promise<CustomerGallery> {
  const [rows, brand] = await Promise.all([
    albumRows(admin),
    src.brand_id ? admin.from("brands").select("name, color, logo_url").eq("id", src.brand_id).maybeSingle() : null,
  ]);
  const albums = expandAlbums(rows, src.album_ids);
  const photos = await albumPhotos(admin, albums.map((a) => a.id));
  const seen = new Set<string>();   // รูปที่อยู่หลายอัลบั้ม = โชว์ครั้งเดียว (หัวใจ/ขอแก้ไม่ซ้ำ)
  return assertCustomerSafe({
    title: src.title, message: src.message, brand: (brand?.data ?? null) as CustomerGallery["brand"],
    albums: albums.map((a) => ({ ...a, photos: customerPhotos(photos.get(a.id) ?? []).filter((p) => !seen.has(p.id) && seen.add(p.id)) })).filter((a) => a.photos.length),
  }, "gallery");
}

// ── ลูกค้า ──
async function linkOfToken(admin: Admin, token: string): Promise<LinkRow> {
  if (!GALLERY_TOKEN_RE.test(token)) throw new PortalUserError("ลิงก์ไม่ถูกต้อง");
  const { data, error } = await admin.from(LINKS).select("*").eq("token", token).maybeSingle();
  check(error);
  const link = data as LinkRow | null;
  if (!link || link.revoked_at) throw new PortalUserError("ลิงก์นี้ถูกยกเลิกแล้ว ขอลิงก์ใหม่จากทีมงานได้เลย");
  return link;
}

export async function openGallery(admin: Admin, token: string): Promise<CustomerGallery> {
  const link = await linkOfToken(admin, token);
  const [data] = await Promise.all([
    buildGallery(admin, link),
    admin.from(LINKS).update({ view_count: link.view_count + 1, last_viewed_at: new Date().toISOString() }).eq("id", link.id),
  ]);
  return data;
}

export async function submitReply(admin: Admin, token: string, raw: Record<string, unknown>): Promise<{ liked: number; notes: number }> {
  const link = await linkOfToken(admin, token);
  const gallery = await buildGallery(admin, link);
  const reply = cleanReply(raw, new Set(gallery.albums.flatMap((a) => a.photos.map((p) => p.id))));
  if (!reply) throw new PortalUserError("แตะหัวใจหรือเขียนข้อความอย่างน้อย 1 อย่างก่อนส่ง");
  const { data, error } = await admin.from(REPLIES).insert({ link_id: link.id, ...reply }).select("id").single();
  check(error);
  const n = replyCounts(reply);
  await writeAudit(admin, { action: "sample_gallery_reply", entityType: "sample_gallery_link", entityId: link.id, actorId: null, actorName: reply.customer_name ?? "ลูกค้า (ลิงก์)", metadata: { reply_id: (data as { id: string }).id, ...n } });
  await notifyStaff(admin, link, reply.customer_name, n).catch((e) => console.error("[sample-gallery] notify", e));
  return n;
}

async function notifyStaff(admin: Admin, link: LinkRow, who: string | null, n: { liked: number; notes: number }) {
  const r = await ruleRecipients(admin, GALLERY_REPLY_EVENT);
  if (r.source === "off" || !r.ids.length) return;
  const { error } = await admin.from("erp_notifications").insert(r.ids.map((uid) => ({
    user_id: uid, event_type: GALLERY_REPLY_EVENT, title: `ลูกค้าตอบรูปตัวอย่าง · ${link.title}`,
    body: `ถูกใจ ${n.liked} แบบ${n.notes ? ` · ขอแก้ ${n.notes} แบบ` : ""}${who ? ` · โดย ${who}` : ""}`,
    link_url: `/tasks/samples?gallery=${link.id}`, entity_type: "sample_gallery_link", entity_id: link.id, priority: "normal",
  })));
  if (error) throw new Error(error.message);
}

// ── พนักงาน ──
const urlOf = (token: string) => absoluteUrl(galleryPath(token)) ?? galleryPath(token);

export async function listGalleryLinks(admin: Admin, opts: { brandId?: string | null; id?: string | null }): Promise<GalleryLinkInfo[]> {
  let q = admin.from(LINKS).select("*").order("created_at", { ascending: false }).limit(100);
  if (opts.id) q = q.eq("id", opts.id); else if (opts.brandId) q = q.eq("brand_id", opts.brandId);
  const { data, error } = await q;
  check(error);
  const links = (data ?? []) as LinkRow[];
  if (!links.length) return [];
  const rep = await admin.from(REPLIES).select("id, link_id, customer_name, note, items, created_at").in("link_id", links.map((l) => l.id)).is("deleted_at", null).order("created_at", { ascending: false }).limit(500);
  check(rep.error);
  const replies = (rep.data ?? []) as ReplyRow[];
  const ids = [...new Set(replies.flatMap((r) => r.items.map((i) => i.photo_id)))];
  const keys = new Map<string, string>();
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => admin.from("assets").select("id, r2_key").in("id", ids.slice(i * 200, i * 200 + 200))));
  for (const p of parts) { check(p.error); for (const a of (p.data ?? []) as { id: string; r2_key: string }[]) keys.set(a.id, a.r2_key); }
  return links.map((l) => ({
    id: l.id, url: urlOf(l.token), short_url: l.short_url, title: l.title, message: l.message, brand_id: l.brand_id, album_ids: l.album_ids,
    view_count: l.view_count, last_viewed_at: l.last_viewed_at, revoked: !!l.revoked_at, created_by_name: l.created_by_name, created_at: l.created_at,
    replies: replies.filter((r) => r.link_id === l.id).map((r) => ({ id: r.id, customer_name: r.customer_name, note: r.note, created_at: r.created_at, items: r.items.map((i) => ({ ...i, key: keys.get(i.photo_id) ?? null })) })),
  }));
}

/** ตรวจค่า + อัลบั้มต้องมีจริงและอยู่แบรนด์เดียวกัน (กันส่งรูปของลูกค้าอื่นไปด้วย) */
async function validInput(admin: Admin, raw: Record<string, unknown>) {
  const v = cleanLinkInput(raw);
  if ("error" in v) throw new PortalUserError(v.error);
  const parts = await Promise.all(Array.from({ length: Math.ceil(v.album_ids.length / CHUNK) }, (_, i) =>
    admin.from("asset_collections").select("id, description").in("id", v.album_ids.slice(i * CHUNK, i * CHUNK + CHUNK)).like("description", `${SAMPLE_ALBUM_MARK}%`).is("deleted_at", null)));
  const rows = parts.flatMap((p) => { check(p.error); return (p.data ?? []) as { id: string; description: string }[]; });
  if (rows.length !== v.album_ids.length) throw new PortalUserError("มีอัลบั้มที่ถูกลบไปแล้ว ลองเลือกใหม่");
  const brands = new Set(rows.map((r) => parseSampleMark(r.description)?.brandId ?? null));
  if (brands.size > 1) throw new PortalUserError("อัลบั้มในลิงก์เดียวต้องเป็นแบรนด์เดียวกัน");
  return { ...v, brand_id: [...brands][0] };
}

const one = async (admin: Admin, id: string) => (await listGalleryLinks(admin, { id }))[0];

export async function createGalleryLink(admin: Admin, raw: Record<string, unknown>, actor: Actor): Promise<GalleryLinkInfo> {
  const v = await validInput(admin, raw);
  const token = randomBytes(24).toString("base64url");
  const { data, error } = await admin.from(LINKS).insert({ ...v, token, created_by: actor.id, created_by_name: actor.name }).select("id").single();
  check(error);
  const id = (data as { id: string }).id;
  const url = urlOf(token);
  const short = await ensureShortLinks(admin, [url], { label: `ตัวอย่างงาน · ${v.title}`, sourceModule: "sample_gallery", sourceId: id, userId: actor.id }).catch(() => null);
  if (short?.map[url]) await admin.from(LINKS).update({ short_url: short.map[url] }).eq("id", id);
  await writeAudit(admin, { action: "sample_gallery_create", entityType: "sample_gallery_link", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { title: v.title, album_ids: v.album_ids } });
  return one(admin, id);
}

export async function updateGalleryLink(admin: Admin, id: string, raw: Record<string, unknown>, actor: Actor): Promise<GalleryLinkInfo> {
  const { data, error } = await admin.from(LINKS).select("*").eq("id", id).maybeSingle();
  check(error);
  const before = data as LinkRow | null;
  if (!before) throw new PortalUserError("ไม่พบลิงก์นี้");
  const patch: Record<string, unknown> = typeof raw.revoke === "boolean" ? { revoked_at: raw.revoke ? new Date().toISOString() : null } : await validInput(admin, raw);
  const up = await admin.from(LINKS).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  check(up.error);
  const b = before as unknown as Record<string, unknown>;
  await writeAudit(admin, {
    action: raw.revoke === true ? "sample_gallery_revoke" : raw.revoke === false ? "sample_gallery_restore" : "sample_gallery_update",
    entityType: "sample_gallery_link", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { changes: auditDiff(Object.fromEntries(Object.keys(patch).map((k) => [k, b[k]])), patch) },
  });
  return one(admin, id);
}

/** ลบคำตอบลูกค้า (เก็บไว้ก่อน) / เอากลับ */
export async function setReplyDeleted(admin: Admin, replyId: string, deleted: boolean, actor: Actor): Promise<void> {
  const { data, error } = await admin.from(REPLIES).update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", replyId).select("link_id").maybeSingle();
  check(error);
  if (!data) throw new PortalUserError("ไม่พบคำตอบนี้");
  await writeAudit(admin, { action: deleted ? "sample_gallery_reply_delete" : "sample_gallery_reply_restore", entityType: "sample_gallery_link", entityId: (data as { link_id: string }).link_id, actorId: actor.id, actorName: actor.name, metadata: { reply_id: replyId } });
}

/** พนักงานดูแบบลูกค้าก่อนส่ง (ไม่สร้างลิงก์ ไม่นับยอดเปิด) */
export async function previewGallery(admin: Admin, raw: Record<string, unknown>): Promise<CustomerGallery> {
  return buildGallery(admin, await validInput(admin, raw));
}
