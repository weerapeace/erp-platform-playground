/**
 * พอร์ทัลลูกค้า — ส่วน "งานตัวอย่าง (Design Dashboard)" (หลังบ้าน) · หน้า app/a/portal/samples.tsx · กติกา ./samples-shared.ts
 *   list            = ใบงานออกแบบของแบรนด์ร้านนี้ที่ยังเปิดอยู่ (ไม่จบ/ไม่ยกเลิก) + รูปปก
 *   get             = รายละเอียด 1 ใบ: รูป · คอมเมนต์ (Comment ลูกค้า) · ใบเสนอราคาที่ส่งแล้ว (เช็กแบรนด์ + ยังเปิดอยู่)
 *   view_quote      = HTML ใบเสนอราคา (ตัวสร้างใบพิมพ์กลาง lib/quotation-print) ให้ลูกค้าดู/บันทึก PDF
 *   add_comment / add_comment_image / edit_comment / delete_comment / restore_comment = ลูกค้าตอบ (เจ้าของเลือก 2026-12-11 ข้อ 1-3)
 *     · อนุมัติ/ขอแก้ = ลงเป็นคอมเมนต์ + กระดิ่งแจ้งพนักงาน — ไม่เปลี่ยนสถานะใบงานเอง (พนักงานเปลี่ยน)
 * ไม่ส่ง cost / profit_splits / note / detail / ร้านผลิต / waiting_for / ชื่อพนักงาน · ใบเสนอราคาร่าง/ยกเลิกไม่ส่ง
 * รูป = ระบบแนบไฟล์กลาง erp_playground_attachments (entity design_sheet / design_sheet_comment) · ปก = designSheetCoverMap (ของกลาง)
 * ลิงก์แชร์รายใบ (ข้อ 4) ใช้ loadSampleDetail ตัวเดียวกัน — lib/design-sheet-share-server.ts
 */
import { randomUUID } from "crypto";
import { PortalUserError, type PortalCtx } from "@/lib/customer-portal";
import { portalAudit } from "@/lib/customer-portal-server";
import { designSheetCoverMap } from "@/lib/design-sheet-covers";
import { ruleRecipients } from "@/lib/notify-recipients";
import { auditDiff } from "@/lib/audit";
import { todayBangkok } from "@/lib/date";
import { r2PutObject } from "@/lib/r2";
import type { PortalAdmin, PortalHandler } from "./types";
import {
  COMMENT_IMAGE_MAX_BYTES, COMMENT_IMAGE_TYPES, COMMENT_MAX_IMAGES, PORTAL_SAMPLE_EVENT, SAMPLE_CLOSED_FALLBACK,
  WAITING_YOU_STATUS, asCommentKind, canEditPortalComment, portalCommentBody, sortSamples, type PortalSample,
} from "./samples-shared";
// ตัวโหลดรายละเอียด แยกไฟล์กันวงวน import (ลิงก์แชร์ใช้ร่วม) — ./samples-detail-server.ts
import { SHEET_COLS, loadSampleDetail, portalQuoteHtml, quotesOf, toSample, type SheetRow } from "./samples-detail-server";

type Row = Record<string, unknown>;
const MAX_SHEETS = 300;
/** กู้คอมเมนต์ที่ลบได้ภายในกี่ชั่วโมง (ปุ่มย้อนกลับ) */
const RESTORE_HOURS = 24;
const UUID = /^[0-9a-f-]{36}$/i;


/** สถานะที่จบแล้วของใบงานออกแบบ — อ่านจากตั้งค่าสถานะ (เจ้าของแก้ได้) · อ่านไม่ได้ = ใช้ค่าสำรอง */
async function closedStatuses(admin: PortalAdmin): Promise<string[]> {
  const { data, error } = await admin.from("erp_workflow_states").select("state_key").eq("entity_type", "design_sheet").eq("is_terminal", true);
  const keys = (data ?? []).map((r) => String((r as { state_key: string }).state_key)).filter(Boolean);
  if (error || keys.length === 0) return [...SAMPLE_CLOSED_FALLBACK];
  return Array.from(new Set([...keys, "cancelled", "sku_created"]));
}


const pgList = (xs: string[]) => `(${xs.map((x) => `"${x.replace(/"/g, "")}"`).join(",")})`;


/** ใบงานที่ร้านนี้เห็นได้ (แบรนด์ของร้าน · ยังเปิด · ยังไม่จบ) — ไม่เจอ = PortalUserError */
async function visibleSheet(admin: PortalAdmin, ctx: PortalCtx, idRaw: unknown): Promise<SheetRow> {
  const id = typeof idRaw === "string" ? idRaw.trim() : "";
  if (!UUID.test(id) || ctx.brandIds.length === 0) throw new PortalUserError("ไม่พบงานนี้");
  const closed = await closedStatuses(admin);
  const { data: row } = await admin.from("design_sheets").select(SHEET_COLS)
    .eq("id", id).in("brand_id", ctx.brandIds).eq("is_active", true).maybeSingle();
  const r = row as SheetRow | null;
  if (!r || closed.includes(String(r.status ?? ""))) throw new PortalUserError("ไม่พบงานนี้ หรืองานนี้ปิดไปแล้ว");
  return r;
}

/** คอมเมนต์ของร้านนี้ในใบที่เห็นได้ (แก้/ลบ/แนบรูป) */
async function myComment(admin: PortalAdmin, ctx: PortalCtx, cidRaw: unknown): Promise<{ row: Row; sheet: SheetRow }> {
  const cid = typeof cidRaw === "string" ? cidRaw.trim() : "";
  if (!UUID.test(cid)) throw new PortalUserError("ไม่พบคอมเมนต์นี้");
  const { data } = await admin.from("design_sheet_comments").select("id, sheet_id, comment_date, body, source, portal_partner_id, portal_author, portal_kind").eq("id", cid).maybeSingle();
  const row = data as Row | null;
  if (!row || !canEditPortalComment(row, ctx.partnerId)) throw new PortalUserError("แก้ได้เฉพาะคอมเมนต์ที่คุณพิมพ์เอง");
  const sheet = await visibleSheet(admin, ctx, String(row.sheet_id));
  return { row, sheet };
}

/** กระดิ่งแจ้งพนักงาน (กฎ design_sheet.portal_comment · ไม่มีกฎ = แอดมิน) — พังไม่ล้มการตอบ */
async function notifyStaff(admin: PortalAdmin, ctx: PortalCtx, sheet: SheetRow, kind: string, text: string) {
  try {
    const r = await ruleRecipients(admin, PORTAL_SAMPLE_EVENT);
    if (r.source === "off" || !r.ids.length) return;
    const what = kind === "approve" ? "อนุมัติตัวอย่าง" : kind === "revise" ? "ขอแก้ตัวอย่าง" : "คอมเมนต์งานตัวอย่าง";
    const label = [sheet.code, sheet.name].filter(Boolean).join(" ");
    await admin.from("erp_notifications").insert(r.ids.map((uid) => ({
      user_id: uid, event_type: PORTAL_SAMPLE_EVENT, title: `ลูกค้า${what} · ${label}`.slice(0, 200),
      body: `${ctx.contactName || ctx.shop}: ${text}`.slice(0, 300) + (kind !== "comment" ? " — เปลี่ยนสถานะใบงานเองได้เลย" : ""),
      link_url: `/master/design-sheets?open=${sheet.id}`, entity_type: "design_sheets", entity_id: sheet.id,
      priority: kind === "comment" ? "normal" : "high",
    })));
  } catch { /* เงียบ */ }
}

/** base64 (มีหรือไม่มี data: ข้างหน้า) → Buffer + ชนิดไฟล์ · ตรวจชนิด/ขนาด */
export function decodePortalImage(dataRaw: unknown, typeRaw: unknown): { buf: Buffer; type: string; ext: string } {
  const s = typeof dataRaw === "string" ? dataRaw : "";
  const m = /^data:([a-z/+-]+);base64,(.*)$/i.exec(s);
  const type = String(m?.[1] ?? typeRaw ?? "").toLowerCase();
  if (!(COMMENT_IMAGE_TYPES as readonly string[]).includes(type)) throw new PortalUserError("แนบได้เฉพาะรูป JPG / PNG / WEBP");
  const buf = Buffer.from(m ? m[2] : s, "base64");
  if (!buf.length) throw new PortalUserError("รูปเสียหาย ลองเลือกใหม่");
  if (buf.length > COMMENT_IMAGE_MAX_BYTES) throw new PortalUserError("รูปใหญ่เกินไป ลองรูปที่เล็กลง");
  return { buf, type, ext: type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg" };
}

async function commentImageCount(admin: PortalAdmin, cid: string): Promise<number> {
  const { count } = await admin.from("erp_playground_attachments").select("id", { count: "exact", head: true }).eq("entity_type", "design_sheet_comment").eq("entity_id", cid);
  return count ?? 0;
}

export const samplesHandler: PortalHandler = async (admin, ctx, op, body) => {
  const brandName = new Map(ctx.brands.map((b) => [b.id, b.name]));
  const isCustomer = ctx.viewer === "customer";

  if (op === "list") {
    if (ctx.brandIds.length === 0) return { ready: true, no_brand: true, items: [] as PortalSample[] };
    const closed = await closedStatuses(admin);
    const { data, error } = await admin.from("design_sheets").select(SHEET_COLS)
      .in("brand_id", ctx.brandIds).eq("is_active", true)
      .not("status", "in", pgList(closed))
      .order("updated_at", { ascending: false }).limit(MAX_SHEETS);
    if (error) throw new Error(`samples list: ${error.message}`);
    const rows = (data ?? []) as SheetRow[];
    const covers = await designSheetCoverMap(admin, rows.map((r) => String(r.id)));
    const items = sortSamples(rows.map((r) => toSample(r, brandName, covers.get(String(r.id)) ?? null)));
    return { ready: true, no_brand: false, items };
  }

  if (op === "get") {
    const r = await visibleSheet(admin, ctx, body.id);
    const item = await loadSampleDetail(admin, r, { brandName, partnerId: ctx.partnerId, canComment: isCustomer });
    return { item };
  }

  if (op === "view_quote") {
    const r = await visibleSheet(admin, ctx, body.id);
    const qid = typeof body.quote_id === "string" ? body.quote_id.trim() : "";
    const quotes = await quotesOf(admin, String(r.id), ctx.partnerId);
    if (!quotes.some((q) => q.id === qid)) throw new PortalUserError("ไม่พบใบเสนอราคานี้");
    return await portalQuoteHtml(admin, qid);
  }

  // ---------- ลูกค้าตอบ (op แก้ข้อมูล — runPortal กันโหมดดูแทนไว้แล้ว) ----------
  if (op === "add_comment") {
    const sheet = await visibleSheet(admin, ctx, body.id);
    const kind = asCommentKind(body.kind) ?? "comment";
    if (kind !== "comment" && sheet.status !== WAITING_YOU_STATUS) throw new PortalUserError("งานนี้ยังไม่ถึงขั้นให้คุณอนุมัติ พิมพ์คอมเมนต์แทนได้เลย");
    const imageCount = Math.max(0, Math.min(COMMENT_MAX_IMAGES, Number(body.image_count) || 0));
    const text = portalCommentBody(kind, typeof body.body === "string" ? body.body : "", imageCount > 0);
    if (!text) throw new PortalUserError(kind === "revise" ? "บอกทีมงานหน่อยว่าอยากให้แก้ตรงไหน" : "พิมพ์ข้อความหรือแนบรูปก่อนส่ง");
    const author = (ctx.contactName || ctx.shop || "ลูกค้า").slice(0, 120);
    const ins = { sheet_id: sheet.id, comment_date: todayBangkok(), body: text, created_by: null, source: "customer", portal_partner_id: ctx.partnerId, portal_author: author, portal_kind: kind };
    const { data, error } = await admin.from("design_sheet_comments").insert(ins).select("id").single();
    if (error || !data) throw new Error(`samples add_comment: ${error?.message}`);
    const cid = String((data as Row).id);
    await portalAudit(admin, ctx, {
      action: "samples.add_comment", entityType: "design_sheet", entityId: sheet.id,
      metadata: { comment_id: cid, kind, sheet_code: sheet.code }, changes: auditDiff(null, { body: text, portal_kind: kind }),
    });
    await notifyStaff(admin, ctx, sheet, kind, text);
    return { ok: true, comment_id: cid };
  }

  if (op === "add_comment_image") {
    const { row, sheet } = await myComment(admin, ctx, body.comment_id);
    const count = await commentImageCount(admin, String(row.id));
    if (count >= COMMENT_MAX_IMAGES) throw new PortalUserError(`แนบได้สูงสุด ${COMMENT_MAX_IMAGES} รูปต่อคอมเมนต์`);
    const img = decodePortalImage(body.data, body.type);
    const key = `design-sheets/portal/${sheet.id}/${randomUUID()}.${img.ext}`;
    await r2PutObject(key, img.buf, img.type);
    const { error } = await admin.from("erp_playground_attachments").insert({
      entity_type: "design_sheet_comment", entity_id: String(row.id), file_name: `portal-${count + 1}.${img.ext}`, file_path: key,
      public_url: `/api/r2-image?key=${encodeURIComponent(key)}`, content_type: img.type, size_bytes: img.buf.length,
      uploaded_by: `portal:${ctx.shop}`.slice(0, 120), is_primary: count === 0, sort_order: count,
    });
    if (error) throw new Error(`samples add_comment_image: ${error.message}`);
    await portalAudit(admin, ctx, { action: "samples.add_comment_image", entityType: "design_sheet", entityId: sheet.id, metadata: { comment_id: row.id, file_path: key, size: img.buf.length } });
    return { ok: true };
  }

  if (op === "edit_comment") {
    const { row, sheet } = await myComment(admin, ctx, body.comment_id);
    const kind = asCommentKind(row.portal_kind) ?? "comment";
    const text = portalCommentBody(kind, typeof body.body === "string" ? body.body : "", (await commentImageCount(admin, String(row.id))) > 0);
    if (!text) throw new PortalUserError("ข้อความว่าง — ถ้าไม่ใช้แล้วกดลบแทนได้");
    const { error } = await admin.from("design_sheet_comments").update({ body: text, updated_at: new Date().toISOString() }).eq("id", String(row.id));
    if (error) throw new Error(`samples edit_comment: ${error.message}`);
    await portalAudit(admin, ctx, { action: "samples.edit_comment", entityType: "design_sheet", entityId: sheet.id, metadata: { comment_id: row.id }, changes: auditDiff({ body: row.body }, { body: text }) });
    return { ok: true };
  }

  if (op === "delete_comment") {
    const { row, sheet } = await myComment(admin, ctx, body.comment_id);
    // รูปแนบไม่ลบ (ผูก id คอมเมนต์ไว้) → กดย้อนกลับแล้วรูปกลับมาด้วย · ค่าเดิมทั้งแถวเก็บในประวัติ
    const { error } = await admin.from("design_sheet_comments").delete().eq("id", String(row.id));
    if (error) throw new Error(`samples delete_comment: ${error.message}`);
    await portalAudit(admin, ctx, {
      action: "samples.delete_comment", entityType: "design_sheet_comment", entityId: String(row.id),
      metadata: { sheet_id: sheet.id, snapshot: row }, changes: auditDiff({ body: row.body }, { body: null }),
    });
    return { ok: true };
  }

  if (op === "restore_comment") {
    const cid = typeof body.comment_id === "string" ? body.comment_id.trim() : "";
    if (!UUID.test(cid)) throw new PortalUserError("กู้คืนไม่ได้");
    const since = new Date(Date.now() - RESTORE_HOURS * 3_600_000).toISOString();
    const { data: logs } = await admin.from("audit_logs").select("metadata, created_at")
      .eq("action", "portal.samples.delete_comment").eq("entity_id", cid).gte("created_at", since)
      .order("created_at", { ascending: false }).limit(1);
    const meta = ((logs ?? [])[0] as { metadata?: Row } | undefined)?.metadata ?? null;
    const snap = (meta?.snapshot ?? null) as Row | null;
    const portal = (meta?.portal ?? null) as Row | null;
    if (!snap || portal?.partner_id !== ctx.partnerId || !canEditPortalComment(snap, ctx.partnerId)) throw new PortalUserError("กู้คืนไม่ได้ (เกินเวลาหรือไม่ใช่คอมเมนต์ของคุณ)");
    const sheet = await visibleSheet(admin, ctx, String(snap.sheet_id));
    const { data: exists } = await admin.from("design_sheet_comments").select("id").eq("id", cid).maybeSingle();
    if (!exists) {
      const { error } = await admin.from("design_sheet_comments").insert({
        id: cid, sheet_id: sheet.id, comment_date: snap.comment_date, body: snap.body, created_by: null,
        source: "customer", portal_partner_id: ctx.partnerId, portal_author: snap.portal_author ?? null, portal_kind: snap.portal_kind ?? "comment",
      });
      if (error) throw new Error(`samples restore_comment: ${error.message}`);
    }
    await portalAudit(admin, ctx, { action: "samples.restore_comment", entityType: "design_sheet", entityId: sheet.id, metadata: { comment_id: cid }, changes: auditDiff({ body: null }, { body: snap.body }) });
    return { ok: true };
  }

  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
