/**
 * พอร์ทัลลูกค้า — หลังบ้าน (server only) · กติกา lib/customer-portal.ts · คู่มือ docs/customer-portal.md
 *
 * ทุกคำขอ:
 *   1) หาตัวตน → PortalCtx (ร้าน + แบรนด์ + ส่วนที่เห็น) — ลูกค้า: id_token LINE ตรวจใหม่ทุกครั้ง (ไม่รับรหัสร้านจากหน้าเว็บ)
 *      แอดมินในไลน์: เลือก "ดูแทนร้าน" ได้ (อ่านอย่างเดียว) · พนักงานบน PC: /api/admin/customer-portal (อ่านอย่างเดียว · ข้อ 4)
 *   2) เช็กว่าคนนี้เห็นส่วนนี้ได้ (ข้อ 3) + โหมดดูแทนทำได้แค่คำสั่งอ่าน
 *   3) เรียกตัวจัดการของส่วนนั้น (lib/customer-portal/sections.ts) → assertCustomerSafe (กันต้นทุน/ภายในหลุด) → ส่งกลับ
 *   4) ลงประวัติทุกครั้ง (portalAudit) — ส่วนที่แก้ข้อมูลให้ส่ง changes: auditDiff มาเอง
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { APPROVE_CHANNEL_ID } from "@/lib/approval-token";
import { writeAudit } from "@/lib/audit";
import { brandCustomerIds } from "@/lib/brand-customers";
import { verifyLineIdToken } from "@/lib/line-employee-portal-db";
import { resolveLineIdentity } from "@/lib/line-identity";
import { adminShopChoices, shopOf, type AdminShopChoice } from "@/lib/line-customer-view-server";
import {
  PORTAL_DEFAULT_SECTION, PortalUserError, allowedSections, assertCustomerSafe, isPortalSection, isReadOnlyViewer, isReadOp, portalHead,
  type PortalCtx, type PortalHead, type PortalSection, type PortalViewer,
} from "@/lib/customer-portal";
import type { LineCustomerGate } from "@/lib/line-customer-view";
import { PORTAL_HANDLERS } from "@/lib/customer-portal/sections";

export type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export { PortalUserError };

/** แบรนด์ของร้าน = แบรนด์ที่ตั้งร้านนี้เป็น "ลูกค้าประจำแบรนด์" + แบรนด์ลูกของแบรนด์นั้น */
export async function portalBrandsOf(admin: Admin, partnerId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await admin.from("brands").select("id,name,parent_brand_id,is_active,default_customer_id,default_customer_ids");
  if (error) throw new Error("โหลดแบรนด์ไม่สำเร็จ กรุณาลองใหม่");
  const rows = ((data ?? []) as Row[]).filter((b) => b.is_active !== false);
  const own = new Set(rows.filter((b) => brandCustomerIds(b as { default_customer_ids?: unknown; default_customer_id?: unknown }).includes(partnerId)).map((b) => t(b.id)));
  for (const b of rows) if (own.has(t(b.parent_brand_id))) own.add(t(b.id));
  return rows.filter((b) => own.has(t(b.id))).map((b) => ({ id: t(b.id), name: t(b.name) })).sort((a, b) => a.name.localeCompare(b.name, "th"));
}

async function shopName(admin: Admin, partnerId: string): Promise<string> {
  const { data } = await admin.from("partners_v2").select("display_name,code,is_active").eq("id", partnerId).maybeSingle();
  const p = data as Row | null;
  if (!p) throw new PortalUserError("ไม่พบร้านนี้");
  return t(p.display_name) || t(p.code) || "ร้านไม่มีชื่อ";
}

async function buildCtx(admin: Admin, base: Omit<PortalCtx, "brandIds" | "brands" | "sections"> & { rawSections: unknown }): Promise<PortalCtx> {
  const brands = await portalBrandsOf(admin, base.partnerId);
  const { rawSections, ...rest } = base;
  return { ...rest, brands, brandIds: brands.map((b) => b.id), sections: allowedSections(rawSections, base.viewer) };
}

export type PortalGateResult = { gate: Exclude<LineCustomerGate, "ok"> };
export type PortalAdminPick = { shops: AdminShopChoice[]; partner_id: string | null };

/** ลูกค้า/แอดมินในไลน์ → บริบท (หรือด่านที่ยังไม่ผ่าน) */
export async function portalCtxFromLine(admin: Admin, input: { id_token?: unknown; as_partner?: unknown }):
  Promise<{ ctx: PortalCtx; adminPick?: PortalAdminPick } | (PortalGateResult & { adminPick?: PortalAdminPick })> {
  const profile = await verifyLineIdToken(input.id_token, undefined, APPROVE_CHANNEL_ID)
    .catch(() => { throw new PortalUserError("ยืนยันตัวตนกับ LINE ไม่สำเร็จ (อาจหมดเวลา) กรุณาปิดแล้วเปิดลิงก์ใหม่ในแอป LINE"); });
  const lineUserId = t(profile.sub);
  if (!lineUserId) throw new PortalUserError("อ่านข้อมูล LINE ไม่ได้ กรุณาเปิดใหม่ในแอป LINE");

  const ident = await resolveLineIdentity(admin, lineUserId);
  if (ident.who === "admin") {
    const shops = await adminShopChoices(admin);
    const want = t(input.as_partner);
    const pick = shops.find((x) => x.id === want) ?? shops[0] ?? null;
    if (!pick) return { gate: "not_linked", adminPick: { shops, partner_id: null } };
    const ctx = await buildCtx(admin, {
      partnerId: pick.id, shop: pick.name, viewer: "line_admin", rawSections: null, lineUserId, linkId: null, contactName: null,
      actorId: ident.userId ?? null, actorName: ident.name ?? "แอดมิน",
    });
    return { ctx, adminPick: { shops, partner_id: pick.id } };
  }

  const who = await shopOf(admin, lineUserId);
  if (who.gate !== "ok") return { gate: who.gate };
  const { data: link } = await admin.from("line_customer_links").select("contact_name,line_display_name,portal_sections").eq("id", who.linkId).maybeSingle();
  const l = link as Row | null;
  const contactName = t(l?.contact_name) || t(l?.line_display_name) || null;
  const ctx = await buildCtx(admin, {
    partnerId: who.partnerId, shop: who.shop, viewer: "customer", rawSections: l?.portal_sections ?? null, lineUserId, linkId: who.linkId,
    contactName, actorId: null, actorName: contactName ? `${contactName} (${who.shop})` : who.shop,
  });
  return { ctx };
}

/** ลูกค้าเข้าด้วยรหัสลูกค้า (คุกกี้ cp_sess · isgtrading.com/portal) — ทำรายการได้เหมือนเข้าด้วย LINE · เห็นทุกส่วน */
export async function portalCtxFromSession(admin: Admin, s: { partnerId: string; shop: string; loginCode: string }): Promise<PortalCtx> {
  return buildCtx(admin, {
    partnerId: s.partnerId, shop: s.shop, viewer: "customer", rawSections: null, lineUserId: null, linkId: null, contactName: null,
    actorId: null, actorName: `${s.shop} (รหัสลูกค้า ${s.loginCode})`,
  });
}

/** พนักงานดูแทนลูกค้าบน PC (ข้อ 4) — ผู้เรียกตรวจสิทธิ์แล้ว · อ่านอย่างเดียว */
export async function portalCtxForStaff(admin: Admin, input: { partner_id: unknown; actorId: string | null; actorName: string | null }): Promise<PortalCtx> {
  const pid = t(input.partner_id);
  if (!UUID.test(pid)) throw new PortalUserError("เลือกร้านก่อน");
  return buildCtx(admin, {
    partnerId: pid, shop: await shopName(admin, pid), viewer: "staff_preview", rawSections: null, lineUserId: null, linkId: null, contactName: null,
    actorId: input.actorId, actorName: input.actorName ?? "พนักงาน",
  });
}

/** ลงประวัติการกระทำในพอร์ทัล (ทุกส่วนใช้ตัวนี้) */
export async function portalAudit(admin: Admin, ctx: PortalCtx, entry: {
  action: string; entityType?: string; entityId?: string | null; metadata?: Record<string, unknown>; changes?: unknown;
}): Promise<void> {
  await writeAudit(admin, {
    action: `portal.${entry.action}`, entityType: entry.entityType ?? "partners_v2", entityId: entry.entityId ?? ctx.partnerId,
    actorId: ctx.actorId, actorName: ctx.actorName,
    metadata: {
      ...(entry.metadata ?? {}), ...(entry.changes ? { changes: entry.changes } : {}),
      portal: { viewer: ctx.viewer, partner_id: ctx.partnerId, link_id: ctx.linkId, line_user_id: ctx.lineUserId },
    },
  });
}

export type PortalResponse =
  | { gate: "ok"; head: PortalHead; section: PortalSection; op: string; data: unknown; admin?: PortalAdminPick }
  | (PortalGateResult & { admin?: PortalAdminPick });

/** เรียกส่วน + ตรวจสิทธิ์ส่วน + ตรวจโหมดอ่านอย่างเดียว + กันข้อมูลหลุด + ลงประวัติ */
export async function runPortal(admin: Admin, ctx: PortalCtx, input: { section?: unknown; op?: unknown; body?: unknown }, adminPick?: PortalAdminPick): Promise<PortalResponse> {
  const op = t(input.op) || "list";
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(op)) throw new PortalUserError("คำสั่งไม่ถูกต้อง");
  const want: PortalSection = isPortalSection(input.section) ? input.section : PORTAL_DEFAULT_SECTION;
  // ส่วนที่คนนี้ไม่ได้เปิด (ข้อ 3): เปิดดู = พาไปส่วนแรกที่เปิด · ทำรายการ = ปฏิเสธ
  if (!ctx.sections.includes(want) && !isReadOp(op)) throw new PortalUserError("บัญชีนี้ไม่ได้เปิดให้ใช้ส่วนนี้ ติดต่อพนักงานได้เลย");
  const section: PortalSection = ctx.sections.includes(want) ? want : (ctx.sections[0] ?? PORTAL_DEFAULT_SECTION);
  const head = portalHead(ctx);
  if (isReadOnlyViewer(ctx.viewer) && !isReadOp(op)) throw new PortalUserError("โหมดดูแทนลูกค้า ทำรายการไม่ได้ (ดูอย่างเดียว)");

  const handler = PORTAL_HANDLERS[section];
  const body = input.body && typeof input.body === "object" && !Array.isArray(input.body) ? (input.body as Record<string, unknown>) : {};
  const data = assertCustomerSafe(await handler(admin, ctx, op, body), `${section}.${op}`);
  // การเปิดดูลงประวัติที่นี่ · การแก้ข้อมูล ส่วนนั้นลงเองพร้อม changes (ละเอียดกว่า)
  if (isReadOp(op)) await portalAudit(admin, ctx, { action: `${section}.${op}` });
  return { gate: "ok", head, section, op, data, ...(adminPick ? { admin: adminPick } : {}) };
}

/** สำหรับเทสต์/ตรวจ: viewer ที่ทำรายการได้ */
export const canWrite = (v: PortalViewer) => !isReadOnlyViewer(v);
export { one as portalOne, t as portalText };
