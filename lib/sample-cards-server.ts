/**
 * การ์ดในลิงก์ลูกค้า (หลังบ้าน): สถานะจากใบงาน · ชื่อ/รหัสของลูกค้า · คุยงาน — กติกา lib/sample-cards.ts
 *   ผูกใบงานแล้ว → คุยลง design_sheet_comments (แท็บ Comment ลูกค้าของใบงาน) · ยังไม่ผูก → sample_card_messages · ตอนอ่านรวมทั้งสองที่
 *   อนุมัติ = บันทึกข้อความ + กระดิ่ง ไม่เปลี่ยนสถานะใบงานเอง (กติกาเดียวกับพอร์ทัล)
 *   ห้ามส่งชื่อ/รหัสใบงานให้ลูกค้า (บางใบมีชื่อคนหรือแบรนด์อื่น)
 */
import { auditDiff, writeAudit } from "@/lib/audit";
import { PortalUserError } from "@/lib/customer-portal";
import { PORTAL_SAMPLE_EVENT, WAITING_YOU_STATUS, asCommentKind, portalCommentBody, portalCommentDisplay } from "@/lib/customer-portal/samples-shared";
import { todayBangkok } from "@/lib/date";
import { loadAllSampleLinks } from "@/lib/design-sheet-sample-sync-server";
import { ruleRecipients } from "@/lib/notify-recipients";
import { check, tableMissing } from "@/lib/sample-gallery-db";
import { canUndoMessage, cardStage, cleanCardInfo, type CardInfo, type CardMessage, type CardStage } from "@/lib/sample-cards";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
export const INFO = "sample_card_customer_info", MESSAGES = "sample_card_messages", COMMENTS = "design_sheet_comments";
const CHUNK = 100;
const parts = (ids: readonly string[]) => Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, i * CHUNK + CHUNK));
const notReady = () => new PortalUserError("ส่วนนี้ยังไม่เปิดใช้ (ยังไม่ได้เพิ่มที่เก็บข้อมูล)");

export type CardSheet = { id: string; code: string | null; name: string | null; status: string | null; brand_id: string | null; deadline: string | null; appointment_date: string | null; updated_at: string | null };
const SHEET_COLS = "id, code, name, status, brand_id, deadline, appointment_date, updated_at";

/** อัลบั้ม → ใบงานที่ผูก (แบรนด์เดียวกัน ไม่นับใบยกเลิก · ผูกหลายใบ = ใบที่แก้ล่าสุด) */
export async function sheetsOfAlbums(admin: Admin, brandId: string | null, albumIds: readonly string[]): Promise<Map<string, CardSheet>> {
  const want = new Set(albumIds), byAlbum = new Map<string, string[]>();
  if (!brandId || !want.size) return new Map();
  for (const [sheetId, link] of await loadAllSampleLinks(admin)) for (const a of link.album_ids) if (want.has(a)) byAlbum.set(a, [...(byAlbum.get(a) ?? []), sheetId]);
  const ids = [...new Set([...byAlbum.values()].flat())];
  const got = await Promise.all(parts(ids).map((c) => admin.from("design_sheets").select(SHEET_COLS).in("id", c).eq("brand_id", brandId).eq("is_active", true).neq("status", "cancelled")));
  const sheets = new Map(got.flatMap((p) => { check(p.error); return (p.data ?? []) as CardSheet[]; }).map((s) => [s.id, s]));
  return new Map([...byAlbum].flatMap(([a, list]) => {
    const best = list.flatMap((id) => sheets.get(id) ?? []).sort((x, y) => String(y.updated_at ?? "").localeCompare(String(x.updated_at ?? "")))[0];
    return best ? [[a, best] as const] : [];
  }));
}

/** ใบที่ข้อความล่าสุดคือ "อนุมัติ" จากลูกค้า */
async function approvedSheets(admin: Admin, sheets: readonly CardSheet[]): Promise<Set<string>> {
  const ids = [...new Set(sheets.filter((s) => s.status === WAITING_YOU_STATUS).map((s) => s.id))];
  const last = new Map<string, string | null>();
  for (const p of await Promise.all(parts(ids).map((c) => admin.from(COMMENTS).select("sheet_id, portal_kind").in("sheet_id", c).order("created_at", { ascending: false }).limit(1000)))) {
    check(p.error);
    for (const r of (p.data ?? []) as { sheet_id: string; portal_kind: string | null }[]) if (!last.has(r.sheet_id)) last.set(r.sheet_id, r.portal_kind);
  }
  return new Set([...last].filter(([, k]) => k === "approve").map(([id]) => id));
}

export type CardStatus = { stage: CardStage | null; due: string | null };
export async function albumStatuses(admin: Admin, brandId: string | null, albumIds: readonly string[]): Promise<Map<string, CardStatus>> {
  const byAlbum = await sheetsOfAlbums(admin, brandId, albumIds);
  const approved = await approvedSheets(admin, [...byAlbum.values()]);
  return new Map([...byAlbum].map(([a, s]) => [a, { stage: cardStage(s.status, approved.has(s.id)), due: s.deadline ?? s.appointment_date ?? null }]));
}

/** ชื่อ/รหัสที่ลูกค้าตั้ง · ยังไม่มีตาราง = ว่าง */
export async function cardInfos(admin: Admin, refs: readonly string[]): Promise<Map<string, CardInfo>> {
  const out = new Map<string, CardInfo>();
  for (const p of await Promise.all(parts(refs).map((c) => admin.from(INFO).select("ref, name, code").in("ref", c)))) {
    if (tableMissing(p.error)) return new Map();
    check(p.error);
    for (const r of (p.data ?? []) as ({ ref: string } & CardInfo)[]) if (r.name || r.code) out.set(r.ref, { name: r.name, code: r.code });
  }
  return out;
}

/** ข้อความของชุดที่ยังไม่มีใบงาน · ยังไม่มีตาราง = null */
export async function cardMessages(admin: Admin, refs: readonly string[]): Promise<Map<string, CardMessage[]> | null> {
  const out = new Map<string, CardMessage[]>();
  for (const p of await Promise.all((refs.length ? parts(refs) : [["-"]]).map((c) => admin.from(MESSAGES).select("id, ref, side, author, body, created_at").in("ref", c).is("deleted_at", null).order("created_at").limit(1000)))) {
    if (tableMissing(p.error)) return null;
    check(p.error);
    for (const r of (p.data ?? []) as { id: string; ref: string; side: string; author: string | null; body: string; created_at: string }[]) {
      const mine = r.side === "customer";   // ไม่บอกชื่อพนักงาน
      out.set(r.ref, [...(out.get(r.ref) ?? []), { id: r.id, at: r.created_at, who: mine ? "customer" : "team", author: mine ? r.author : null, kind: null, body: r.body, images: [], deletable: mine && canUndoMessage(r.created_at) }]);
    }
  }
  return out;
}

async function sheetMessages(admin: Admin, sheetId: string): Promise<CardMessage[]> {
  const { data, error } = await admin.from(COMMENTS).select("id, body, created_at, source, portal_partner_id, portal_author, portal_kind").eq("sheet_id", sheetId).order("created_at").limit(300);
  check(error);
  const rows = (data ?? []) as { id: string; body: string; created_at: string; source: string; portal_partner_id: string | null; portal_author: string | null; portal_kind: string | null }[];
  const pics = new Map<string, string[]>();
  for (const p of await Promise.all(parts(rows.map((r) => r.id)).map((c) => admin.from("erp_playground_attachments").select("entity_id, file_path, content_type").eq("entity_type", "design_sheet_comment").in("entity_id", c).order("sort_order").limit(1000)))) {
    check(p.error);
    for (const a of (p.data ?? []) as { entity_id: string; file_path: string | null; content_type: string | null }[]) if (a.file_path && a.content_type?.startsWith("image/")) pics.set(a.entity_id, [...(pics.get(a.entity_id) ?? []), a.file_path]);
  }
  return rows.map((r) => {
    const mine = r.source === "customer", kind = asCommentKind(r.portal_kind);
    return { id: r.id, at: r.created_at, who: mine ? "customer" : "team", author: mine ? r.portal_author : null, kind, body: portalCommentDisplay(kind, r.body), images: pics.get(r.id) ?? [], deletable: mine && !r.portal_partner_id && canUndoMessage(r.created_at) };
  });
}

export type CardScope = { ref: string; brandId: string | null; albumId: string; linkId: string };
export type CardTalk = CardStatus & { messages: CardMessage[]; can_approve: boolean };
export async function cardTalk(admin: Admin, c: Pick<CardScope, "ref" | "brandId" | "albumId">): Promise<CardTalk> {
  const [sheets, own] = await Promise.all([sheetsOfAlbums(admin, c.brandId, [c.albumId]), cardMessages(admin, [c.ref])]);
  const sheet = sheets.get(c.albumId);
  const theirs = sheet ? await sheetMessages(admin, sheet.id) : [];
  const approved = theirs.at(-1)?.kind === "approve";
  return {
    stage: cardStage(sheet?.status, approved), due: sheet?.deadline ?? sheet?.appointment_date ?? null,
    messages: [...theirs, ...(own?.get(c.ref) ?? [])].sort((a, b) => a.at.localeCompare(b.at)), can_approve: sheet?.status === WAITING_YOU_STATUS && !approved,
  };
}

const authorOf = (raw: unknown) => (typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 120) : "");

/** ลูกค้าตั้งชื่อรุ่น/รหัสของตัวเอง · คืนค่าเดิมไว้ย้อนกลับ */
export async function saveCardInfo(admin: Admin, c: CardScope, raw: Record<string, unknown>): Promise<{ before: CardInfo; info: CardInfo }> {
  const info = cleanCardInfo(raw), author = authorOf(raw.author) || null;
  const old = await admin.from(INFO).select("name, code").eq("ref", c.ref).maybeSingle();
  if (tableMissing(old.error)) throw notReady();
  check(old.error);
  const before = (old.data as CardInfo | null) ?? { name: null, code: null };
  const { error } = await admin.from(INFO).upsert({ ref: c.ref, brand_id: c.brandId, ...info, updated_by_name: author, updated_at: new Date().toISOString() }, { onConflict: "ref" });
  check(error);
  await writeAudit(admin, { action: "sample_card_customer_info", entityType: "sample_gallery_link", entityId: c.linkId, actorId: null, actorName: author ?? "ลูกค้า (ลิงก์)", metadata: { ref: c.ref, changes: auditDiff({ ...before }, { ...info }) } });
  return { before, info };
}

async function notify(admin: Admin, o: { title: string; body: string; url: string; type: string; id: string; high: boolean }) {
  const r = await ruleRecipients(admin, PORTAL_SAMPLE_EVENT);
  if (r.source === "off" || !r.ids.length) return;
  const { error } = await admin.from("erp_notifications").insert(r.ids.map((uid) => ({ user_id: uid, event_type: PORTAL_SAMPLE_EVENT, title: o.title.slice(0, 200), body: o.body.slice(0, 300), link_url: o.url, entity_type: o.type, entity_id: o.id, priority: o.high ? "high" : "normal" })));
  if (error) throw new Error(error.message);
}

export async function postCardMessage(admin: Admin, c: CardScope, cardName: string, raw: Record<string, unknown>): Promise<{ id: string }> {
  const author = authorOf(raw.author), kind = raw.kind === "approve" ? "approve" : "comment";
  if (!author) throw new PortalUserError("บอกชื่อคุณก่อน ทีมงานจะได้รู้ว่าคุยกับใคร");
  const body = portalCommentBody(kind, typeof raw.body === "string" ? raw.body : "", false);
  if (!body) throw new PortalUserError("พิมพ์ข้อความก่อนส่ง");
  const sheet = (await sheetsOfAlbums(admin, c.brandId, [c.albumId])).get(c.albumId);
  if (kind === "approve" && sheet?.status !== WAITING_YOU_STATUS) throw new PortalUserError("ชุดนี้ยังไม่ถึงขั้นอนุมัติ พิมพ์คุยกับทีมงานได้เลย");
  const ins = sheet
    ? await admin.from(COMMENTS).insert({ sheet_id: sheet.id, comment_date: todayBangkok(), body, created_by: null, source: "customer", portal_partner_id: null, portal_author: author, portal_kind: kind }).select("id").single()
    : await admin.from(MESSAGES).insert({ ref: c.ref, brand_id: c.brandId, link_id: c.linkId, side: "customer", author, body }).select("id").single();
  if (tableMissing(ins.error)) throw notReady();
  check(ins.error);
  const id = (ins.data as { id: string }).id;
  await writeAudit(admin, { action: "sample_card_message", entityType: sheet ? "design_sheet" : "sample_gallery_link", entityId: sheet?.id ?? c.linkId, actorId: null, actorName: author, metadata: { ref: c.ref, message_id: id, kind, changes: auditDiff(null, { body }) } });
  await notify(admin, {
    title: `ลูกค้า${kind === "approve" ? "อนุมัติตัวอย่าง" : "คุยงานตัวอย่าง"} · ${sheet ? [sheet.code, sheet.name].filter(Boolean).join(" ") : cardName}`,
    body: `${author}: ${body}${kind === "approve" ? " — เปลี่ยนสถานะใบงานเองได้เลย" : ""}`,
    url: sheet ? `/master/design-sheets?open=${sheet.id}` : `/tasks/samples?gallery=${c.linkId}`, type: sheet ? "design_sheets" : "sample_gallery_link", id: sheet?.id ?? c.linkId, high: kind === "approve",
  }).catch((e) => console.error("[sample-cards] notify", e));
  return { id };
}

/** ลูกค้าลบข้อความที่เพิ่งส่ง · ข้อความในใบงานไม่มีถังขยะ จึงเก็บสำเนาไว้ในประวัติ */
export async function deleteCardMessage(admin: Admin, c: CardScope, id: string): Promise<void> {
  const msg = (await cardTalk(admin, c)).messages.find((m) => m.id === id);
  if (!msg?.deletable) throw new PortalUserError("ลบได้เฉพาะข้อความที่เพิ่งส่ง ถ้าอยากแก้ พิมพ์บอกทีมงานเพิ่มได้เลย");
  const own = await admin.from(MESSAGES).update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("ref", c.ref).select("id");
  if (!tableMissing(own.error)) check(own.error);
  if (!own.data?.length) check((await admin.from(COMMENTS).delete().eq("id", id).eq("source", "customer").is("portal_partner_id", null)).error);
  await writeAudit(admin, { action: "sample_card_message_delete", entityType: "sample_gallery_link", entityId: c.linkId, actorId: null, actorName: msg.author ?? "ลูกค้า (ลิงก์)", metadata: { ref: c.ref, message_id: id, changes: auditDiff({ body: msg.body, kind: msg.kind }, { body: null, kind: null }) } });
}

/** ทีมงานตอบชุดที่ยังไม่มีใบงาน / ลบ-เอากลับข้อความ */
export async function staffReply(admin: Admin, brandId: string, ref: string, raw: string, actor: Actor): Promise<{ id: string }> {
  const body = portalCommentBody("comment", raw, false);
  if (!body) throw new PortalUserError("พิมพ์ข้อความก่อนส่ง");
  const { data, error } = await admin.from(MESSAGES).insert({ ref, brand_id: brandId, side: "staff", author: actor.name, body, created_by: actor.id }).select("id").single();
  if (tableMissing(error)) throw notReady();
  check(error);
  const id = (data as { id: string }).id;
  await writeAudit(admin, { action: "sample_card_reply", entityType: "brands", entityId: brandId, actorId: actor.id, actorName: actor.name, metadata: { ref, message_id: id, changes: auditDiff(null, { body }) } });
  return { id };
}
export async function setMessageDeleted(admin: Admin, brandId: string, id: string, deleted: boolean, actor: Actor): Promise<void> {
  const { data, error } = await admin.from(MESSAGES).update({ deleted_at: deleted ? new Date().toISOString() : null }).eq("id", id).eq("brand_id", brandId).select("ref, body").maybeSingle();
  check(error);
  if (!data) throw new PortalUserError("ไม่พบข้อความนี้");
  await writeAudit(admin, { action: deleted ? "sample_card_message_delete" : "sample_card_message_restore", entityType: "brands", entityId: brandId, actorId: actor.id, actorName: actor.name, metadata: { message_id: id, ...(data as object) } });
}
