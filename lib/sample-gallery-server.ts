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
  CARD_PHOTOS, GALLERY_TOKEN_RE, cleanElephants, cleanLinkInput, cleanReply, customerPhotos, expandAlbums, galleryPath, isUuid, replyCounts,
  type CustomerGallery, type GalleryDetail, type GalleryGroup, type GalleryLinkInfo, type GalleryReplyItem,
} from "@/lib/sample-gallery";
import { CARD_REF_RE, messagesSince } from "@/lib/sample-cards";
import { albumStatuses, cardInfos, cardTalk, deleteCardMessage, postCardMessage, saveCardInfo } from "@/lib/sample-cards-server";
import { customerAlbumNames } from "@/lib/sample-album-names-server";
import { groupPhotos } from "@/lib/sample-sku-match";
import { albumPhotos, albumRows, check } from "@/lib/sample-gallery-db";
import { catsOf, cleanSettings, customerTabs, effectiveText, type GallerySettings } from "@/lib/sample-gallery-settings";
import { brandSettings, type StoredSettings } from "@/lib/sample-gallery-settings-server";
import { confirmedNames, guessedNames } from "@/lib/sample-sku-match-server";
import { ensureShortLinks } from "@/lib/short-links-db";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type LinkRow = {
  id: string; token: string; brand_id: string | null; title: string | null; message: string | null; album_ids: string[]; short_url: string | null; elephants: unknown;
  view_count: number; last_viewed_at: string | null; revoked_at: string | null; created_by_name: string | null; created_at: string;
};
type ReplyRow = { id: string; link_id: string; customer_name: string | null; note: string | null; items: GalleryReplyItem[]; updated_at: string };

/** กฎแจ้งเตือนของเรื่องนี้ (เลือกคนรับได้ที่ /admin/notification-rules · ไม่มีกฎ = แอดมิน) */
export const GALLERY_REPLY_EVENT = "sample.gallery_reply";
const LINKS = "sample_gallery_links", REPLIES = "sample_gallery_replies";
const CHUNK = 40;
/** หัวใจส่งเองทุกครั้งที่กด → กระดิ่งเตือนทีมไม่เกิน 1 ครั้งต่อช่วงนี้ ต่อเครื่องลูกค้า */
const NOTIFY_GAP_MS = 6 * 3600_000;

type GallerySrc = Pick<LinkRow, "title" | "message" | "brand_id" | "album_ids" | "elephants" | "created_at">;
const titleOf = (l: Pick<LinkRow, "title">) => l.title ?? "ลิงก์ตัวอย่างงาน";
/** การ์ดทั้งหมดของลิงก์ (ครบทุกรูป · ยังไม่มีชื่อ) */
async function linkCards(admin: Admin, src: Pick<GallerySrc, "album_ids">, only?: string) {
  const albums = expandAlbums(await albumRows(admin), src.album_ids).filter((a) => !only || a.id === only);
  const photos = await albumPhotos(admin, albums.map((a) => a.id));
  const seen = new Set<string>();   // รูปที่อยู่หลายอัลบั้ม = โชว์ครั้งเดียว (หัวใจ/ขอแก้ไม่ซ้ำ)
  const groups = albums.map((a) => ({ id: a.id, created_at: a.created_at, photos: customerPhotos(photos.get(a.id) ?? []).filter((p) => !seen.has(p.id) && seen.add(p.id)) }));
  return { albums, groups, confirmed: await confirmedNames(admin, groups.flatMap((a) => a.photos.map((p) => p.id))) };
}

/** การ์ดทั้งหมด + ชื่อ + สถานะ (ข้อมูลภายใน — ห้ามส่งให้ลูกค้าทั้งก้อน) */
async function fullCards(admin: Admin, src: Pick<GallerySrc, "album_ids" | "brand_id">) {
  const { albums, groups, confirmed } = await linkCards(admin, src);
  const plain = groupPhotos(groups, confirmed);
  const [names, status, infos] = await Promise.all([
    customerAlbumNames(admin, albums), albumStatuses(admin, src.brand_id, plain.map((c) => c.album_id)), cardInfos(admin, plain.map((c) => c.ref)),
  ]);
  const cards = groupPhotos(groups.map((g) => ({ ...g, ...names.get(g.id) })), confirmed);
  const label = new Map(albums.map((a) => [a.id, a.name]));
  return cards.map((c) => ({
    ...c, label: label.get(c.album_id) ?? "", customer_name: infos.get(c.ref)?.name ?? null, customer_code: infos.get(c.ref)?.code ?? null,
    stage: status.get(c.album_id)?.stage ?? null, due: status.get(c.album_id)?.due ?? null,
  }));
}

/** draft = ค่าที่ยังไม่ได้บันทึก (พนักงานดูตัวอย่างจากหน้าตั้งค่า) */
async function buildGallery(admin: Admin, src: GallerySrc, draft?: GallerySettings): Promise<CustomerGallery> {
  const [cards, brand, settings] = await Promise.all([
    fullCards(admin, src),
    src.brand_id ? admin.from("brands").select("name, color, logo_url").eq("id", src.brand_id).maybeSingle() : null,
    draft ?? brandSettings(admin, src.brand_id).then((s) => s.settings),
  ]);
  const tabs = customerTabs(settings.categories), open = new Set(tabs.map((x) => x.key));
  return assertCustomerSafe({
    ...effectiveText(src, settings), brand: (brand?.data ?? null) as CustomerGallery["brand"], tabs, cols: settings.cols, intro: settings.intro, intro_seconds: settings.intro_seconds, pan: settings.pan, motion: settings.motion, night: settings.night, night_after: settings.night_after, speech: settings.speech,
    items: cards.map(({ album_id, label: _internal, photos, ...c }) => ({
      ...c, total: photos.length, photos: photos.slice(0, CARD_PHOTOS), cats: catsOf({ ref: c.ref, album_id }, settings.categories).filter((k) => open.has(k)),
    })),
  }, "gallery");
}

/** การ์ด 1 ใบของลิงก์นี้ (ไม่ได้อยู่ในลิงก์ = ไม่ให้เปิด) */
async function cardOf(admin: Admin, src: Pick<GallerySrc, "album_ids">, ref: unknown): Promise<GalleryGroup> {
  if (typeof ref !== "string" || !CARD_REF_RE.test(ref)) throw new PortalUserError("ไม่พบชุดนี้");
  // การ์ดอัลบั้ม = อ่านรูปแค่อัลบั้มนั้น · การ์ดสินค้ารวมรูปจากหลายอัลบั้ม ต้องอ่านทั้งลิงก์
  const { groups, confirmed } = await linkCards(admin, src, ref.startsWith("album:") ? ref.slice(6) : undefined);
  const card = groupPhotos(groups, confirmed).find((c) => c.ref === ref);
  if (!card) throw new PortalUserError("ไม่พบชุดนี้แล้ว ลองโหลดหน้าใหม่");
  return card;
}
async function buildDetail(admin: Admin, src: GallerySrc, ref: unknown): Promise<GalleryDetail> {
  const card = await cardOf(admin, src, ref);
  const talk = await cardTalk(admin, { ref: card.ref, brandId: src.brand_id, albumId: card.album_id });
  return assertCustomerSafe({ photos: card.photos, ...talk, messages: messagesSince(talk.messages, src.created_at) }, "gallery detail");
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

export async function openCard(admin: Admin, token: string, ref: unknown): Promise<GalleryDetail> {
  return buildDetail(admin, await linkOfToken(admin, token), ref);
}
/** ลูกค้าแก้ในชุด: ตั้งชื่อ/รหัส · ส่งข้อความ/อนุมัติ · ลบข้อความที่เพิ่งส่ง */
export async function actOnCard(admin: Admin, token: string, ref: unknown, act: Record<string, unknown>): Promise<unknown> {
  const link = await linkOfToken(admin, token), card = await cardOf(admin, link, ref);
  const scope = { ref: card.ref, brandId: link.brand_id, albumId: card.album_id, linkId: link.id };
  if (act.info && typeof act.info === "object") return saveCardInfo(admin, scope, act.info as Record<string, unknown>);
  if (act.message && typeof act.message === "object") return postCardMessage(admin, scope, card.name ?? titleOf(link), act.message as Record<string, unknown>);
  if (isUuid(act.remove)) { await deleteCardMessage(admin, scope, act.remove); return { ok: true }; }
  throw new PortalUserError("ข้อมูลไม่ถูกต้อง");
}

/** หัวใจของลูกค้า 1 เครื่อง (ส่งมาทั้งชุด ทับของเดิม · เอาหัวใจออกหมด = ชุดว่าง) */
export async function submitReply(admin: Admin, token: string, raw: Record<string, unknown>): Promise<{ liked: number; notes: number }> {
  if (!isUuid(raw.client)) throw new PortalUserError("ข้อมูลไม่ถูกต้อง ลองโหลดหน้าใหม่");
  const link = await linkOfToken(admin, token);
  const { groups } = await linkCards(admin, link);
  const reply = cleanReply(raw, new Set(groups.flatMap((a) => a.photos.map((p) => p.id)))) ?? { customer_name: null, note: null, items: [] };
  const n = replyCounts(reply), mine = { link_id: link.id, client_key: raw.client };
  const old = await admin.from(REPLIES).select("items, notified_at").match(mine).maybeSingle();
  check(old.error);
  const prev = old.data as { items: GalleryReplyItem[]; notified_at: string | null } | null;
  if (!prev && !reply.items.length) return n;
  const now = new Date(), notify = n.liked > 0 && (!prev?.notified_at || now.getTime() - Date.parse(prev.notified_at) > NOTIFY_GAP_MS);
  const { data, error } = await admin.from(REPLIES).upsert(
    { ...mine, ...reply, deleted_at: null, updated_at: now.toISOString(), ...(notify ? { notified_at: now.toISOString() } : {}) }, { onConflict: "link_id,client_key" }).select("id").single();
  check(error);
  await writeAudit(admin, { action: "sample_gallery_reply", entityType: "sample_gallery_link", entityId: link.id, actorId: null, actorName: reply.customer_name ?? "ลูกค้า (ลิงก์)", metadata: { reply_id: (data as { id: string }).id, changes: auditDiff({ liked: prev ? replyCounts(prev).liked : 0 }, { liked: n.liked }) } });
  if (notify) await notifyStaff(admin, link, reply.customer_name, n).catch((e) => console.error("[sample-gallery] notify", e));
  return n;
}

async function notifyStaff(admin: Admin, link: LinkRow, who: string | null, n: { liked: number; notes: number }) {
  const r = await ruleRecipients(admin, GALLERY_REPLY_EVENT);
  if (r.source === "off" || !r.ids.length) return;
  const { error } = await admin.from("erp_notifications").insert(r.ids.map((uid) => ({
    user_id: uid, event_type: GALLERY_REPLY_EVENT, title: `ลูกค้าตอบรูปตัวอย่าง · ${titleOf(link)}`,
    body: `ถูกใจ ${n.liked} รูป${n.notes ? ` · ขอแก้ ${n.notes} รูป` : ""}${who ? ` · โดย ${who}` : ""}`,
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
  const rep = await admin.from(REPLIES).select("id, link_id, customer_name, note, items, updated_at").in("link_id", links.map((l) => l.id)).is("deleted_at", null).order("updated_at", { ascending: false }).limit(500);
  check(rep.error);
  const replies = ((rep.data ?? []) as ReplyRow[]).filter((r) => r.items.length || r.note);   // เอาหัวใจออกหมดแล้ว = ไม่โชว์
  const ids = [...new Set(replies.flatMap((r) => r.items.map((i) => i.photo_id)))];
  const keys = new Map<string, string>();
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => admin.from("assets").select("id, r2_key").in("id", ids.slice(i * 200, i * 200 + 200))));
  for (const p of parts) { check(p.error); for (const a of (p.data ?? []) as { id: string; r2_key: string }[]) keys.set(a.id, a.r2_key); }
  return links.map((l) => ({
    id: l.id, url: urlOf(l.token), short_url: l.short_url, title: l.title, message: l.message, brand_id: l.brand_id, album_ids: l.album_ids,
    view_count: l.view_count, last_viewed_at: l.last_viewed_at, revoked: !!l.revoked_at, created_by_name: l.created_by_name, created_at: l.created_at, elephants: cleanElephants(l.elephants),
    replies: replies.filter((r) => r.link_id === l.id).map((r) => ({ id: r.id, customer_name: r.customer_name, note: r.note, created_at: r.updated_at, items: r.items.map((i) => ({ ...i, key: keys.get(i.photo_id) ?? null })) })),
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
  const short = await ensureShortLinks(admin, [url], { label: `ตัวอย่างงาน · ${titleOf(v)}`, sourceModule: "sample_gallery", sourceId: id, userId: actor.id }).catch(() => null);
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
export async function previewGallery(admin: Admin, raw: Record<string, unknown>): Promise<CustomerGallery | GalleryDetail> {
  const v = await validInput(admin, raw);
  // ลิงก์ที่ส่งแล้ว = เห็นข้อความตั้งแต่วันที่ส่ง · ลิงก์ใหม่ = ยังไม่มีข้อความเก่าให้ลูกค้าเห็น
  const sent = isUuid(raw.id) ? await admin.from(LINKS).select("created_at").eq("id", raw.id).maybeSingle() : null;
  const src = { ...v, created_at: (sent?.data as { created_at: string } | null)?.created_at ?? new Date().toISOString() };
  return raw.card === undefined ? buildGallery(admin, src, raw.settings ? cleanSettings(raw.settings) : undefined) : buildDetail(admin, src, raw.card);
}

/** การ์ด 1 ใบบนหน้าตั้งค่า (ทีมเห็น) · label = ชื่ออัลบั้มภายใน · guess = ชื่อ SKU ที่ระบบเดาจากรูป ยังไม่มีคนยืนยัน */
export type SettingsCard = { ref: string; album_id: string; label: string; name: string | null; name_en: string | null; customer_name: string | null; guess: string | null; date: string; total: number; photo: GalleryGroup["photos"][number]; stage: CustomerGallery["items"][number]["stage"] };
export type SettingsBoard = StoredSettings & { cards: SettingsCard[]; album_ids: string[] };
/** หน้าตั้งค่าลูกค้า: ค่ากลาง + ทุกชุดของแบรนด์ */
export async function settingsBoard(admin: Admin, brandId: unknown): Promise<SettingsBoard> {
  if (!isUuid(brandId)) throw new PortalUserError("เลือกแบรนด์ก่อน");
  const album_ids = (await albumRows(admin)).filter((r) => parseSampleMark(r.description)?.brandId === brandId).map((r) => r.id);
  const [stored, cards] = await Promise.all([brandSettings(admin, brandId), fullCards(admin, { brand_id: brandId, album_ids })]);
  const guess = await guessedNames(admin, cards.filter((c) => !c.name && !c.customer_name).map((c) => c.photos[0].id));
  return { ...stored, album_ids, cards: cards.map(({ photos, customer_code: _c, due: _d, ...c }) => ({ ...c, total: photos.length, photo: photos[0], guess: guess.get(photos[0].id) ?? null })) };
}
