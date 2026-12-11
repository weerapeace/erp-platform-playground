/**
 * ลิงก์แชร์งานตัวอย่างรายใบ (ไม่ต้องล็อกอิน · ดูอย่างเดียว) — เจ้าของเลือก 2026-12-11 ข้อ 4
 *   พนักงานสร้าง/ยกเลิก/ต่ออายุ ที่ใบงานออกแบบ (API /api/design-sheets/[id]/share-links)
 *   ลูกค้าเปิด isgtrading.com/portal/sample/<token> (API /api/sample-share) — เห็นข้อมูลชุดเดียวกับพอร์ทัล (loadSampleDetail) แต่พิมพ์ตอบไม่ได้
 * กันข้อมูลหลุด: ผลลัพธ์ผ่าน assertCustomerSafe · ใบเสนอราคาเฉพาะที่ส่งแล้ว · ใบที่ถูกรวมไปใบหลัก = ตามไปใบหลัก
 * ตาราง design_sheet_share_links (service role เท่านั้น) · ทุกการสร้าง/ยกเลิก/เปิดดู ลงประวัติ
 */
import { randomBytes } from "crypto";
import { assertCustomerSafe, PortalUserError } from "@/lib/customer-portal";
import { writeAudit, auditDiff } from "@/lib/audit";
import { absoluteUrl } from "@/lib/app-url";
import { loadSampleDetail, portalQuoteHtml, quotesOf, SHEET_COLS, type SheetRow } from "@/lib/customer-portal/samples-detail-server";
import { SHARE_LINK_DAYS, SHARE_TOKEN_RE, shareLinkPath, shareLinkState, type PortalSampleDetail } from "@/lib/customer-portal/samples-shared";
import type { PortalAdmin } from "@/lib/customer-portal/types";

type Row = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };

export type ShareLinkInfo = { id: string; url: string; expires_at: string; revoked_at: string | null; state: "active" | "expired" | "revoked"; created_by_name: string | null; created_at: string };

const toInfo = (r: Row): ShareLinkInfo => ({
  id: String(r.id), url: absoluteUrl(shareLinkPath(String(r.token))) ?? shareLinkPath(String(r.token)),
  expires_at: String(r.expires_at), revoked_at: (r.revoked_at as string) ?? null,
  state: shareLinkState({ expires_at: String(r.expires_at), revoked_at: (r.revoked_at as string) ?? null }),
  created_by_name: (r.created_by_name as string) ?? null, created_at: String(r.created_at),
});

export async function listShareLinks(admin: PortalAdmin, sheetId: string): Promise<ShareLinkInfo[]> {
  const { data, error } = await admin.from("design_sheet_share_links").select("*").eq("sheet_id", sheetId).order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map(toInfo);
}

export async function createShareLink(admin: PortalAdmin, sheetId: string, actor: Actor): Promise<ShareLinkInfo> {
  const { data: sheet } = await admin.from("design_sheets").select("id, code, is_active").eq("id", sheetId).maybeSingle();
  if (!sheet || !(sheet as Row).is_active) throw new PortalUserError("ไม่พบใบงานนี้");
  const token = randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + SHARE_LINK_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from("design_sheet_share_links")
    .insert({ sheet_id: sheetId, token, expires_at: expires, created_by: actor.id, created_by_name: actor.name }).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "insert failed");
  await writeAudit(admin, { action: "share_link_create", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name, metadata: { link_id: (data as Row).id, expires_at: expires } });
  return toInfo(data as Row);
}

/** ยกเลิก (revoke=true) / เปิดใช้อีกครั้ง+ต่ออายุ (revoke=false — ใช้เป็นปุ่มย้อนกลับด้วย) */
export async function setShareLinkRevoked(admin: PortalAdmin, sheetId: string, linkId: string, revoke: boolean, actor: Actor): Promise<ShareLinkInfo> {
  const { data: before } = await admin.from("design_sheet_share_links").select("*").eq("id", linkId).eq("sheet_id", sheetId).maybeSingle();
  if (!before) throw new PortalUserError("ไม่พบลิงก์นี้");
  const b = before as Row;
  const patch: Row = revoke
    ? { revoked_at: new Date().toISOString() }
    : { revoked_at: null, expires_at: new Date(Date.now() + SHARE_LINK_DAYS * 86_400_000).toISOString() };
  const { data, error } = await admin.from("design_sheet_share_links").update(patch).eq("id", linkId).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "update failed");
  await writeAudit(admin, {
    action: revoke ? "share_link_revoke" : "share_link_restore", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name,
    metadata: { link_id: linkId, changes: auditDiff({ revoked_at: b.revoked_at, expires_at: b.expires_at }, patch) },
  });
  return toInfo(data as Row);
}

/** ลิงก์ที่ยังใช้ได้ → ใบงาน (ตามใบหลักถ้าถูกรวม) */
async function sheetOfToken(admin: PortalAdmin, token: string): Promise<{ link: Row; sheet: SheetRow }> {
  if (!SHARE_TOKEN_RE.test(token)) throw new PortalUserError("ลิงก์ไม่ถูกต้อง");
  const { data } = await admin.from("design_sheet_share_links").select("id, sheet_id, expires_at, revoked_at").eq("token", token).maybeSingle();
  const link = data as Row | null;
  if (!link || shareLinkState({ expires_at: String(link.expires_at), revoked_at: (link.revoked_at as string) ?? null }) !== "active") {
    throw new PortalUserError("ลิงก์นี้หมดอายุหรือถูกยกเลิกแล้ว ขอลิงก์ใหม่จากทีมงานได้เลย");
  }
  let id = String(link.sheet_id);
  for (let hop = 0; hop < 3; hop++) {
    const { data: s } = await admin.from("design_sheets").select(`${SHEET_COLS}, is_active, merged_into_id`).eq("id", id).maybeSingle();
    const row = s as (SheetRow & { is_active: boolean; merged_into_id: string | null }) | null;
    if (!row) break;
    if (row.is_active) return { link, sheet: row };
    if (!row.merged_into_id) break;
    id = row.merged_into_id;
  }
  throw new PortalUserError("ไม่พบงานนี้แล้ว");
}

async function brandNameMap(admin: PortalAdmin, brandId: string | null): Promise<Map<string, string>> {
  if (!brandId) return new Map();
  const { data } = await admin.from("brands").select("id, name").eq("id", brandId).maybeSingle();
  return data ? new Map([[String((data as Row).id), String((data as Row).name ?? "")]]) : new Map();
}

/** ลูกค้าเปิดลิงก์แชร์ — ดูอย่างเดียว */
export async function loadSharedSample(admin: PortalAdmin, token: string): Promise<{ item: PortalSampleDetail; expires_at: string }> {
  const { link, sheet } = await sheetOfToken(admin, token);
  const item = await loadSampleDetail(admin, sheet, { brandName: await brandNameMap(admin, sheet.brand_id), partnerId: null, canComment: false });
  await writeAudit(admin, { action: "portal.share.view", entityType: "design_sheet", entityId: sheet.id, actorId: null, actorName: "ลิงก์แชร์", metadata: { link_id: link.id } });
  return assertCustomerSafe({ item, expires_at: String(link.expires_at) }, "share.view");
}

export async function sharedQuoteHtml(admin: PortalAdmin, token: string, quoteId: string): Promise<{ html: string; file_name: string }> {
  const { link, sheet } = await sheetOfToken(admin, token);
  const quotes = await quotesOf(admin, sheet.id, null);
  if (!quotes.some((q) => q.id === quoteId)) throw new PortalUserError("ไม่พบใบเสนอราคานี้");
  const out = await portalQuoteHtml(admin, quoteId);
  await writeAudit(admin, { action: "portal.share.view_quote", entityType: "design_sheet", entityId: sheet.id, actorId: null, actorName: "ลิงก์แชร์", metadata: { link_id: link.id, quote_id: quoteId } });
  return out;
}
