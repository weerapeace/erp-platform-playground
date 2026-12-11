/**
 * งานตัวอย่าง — ตัวโหลดรายละเอียดใบงานแบบที่ลูกค้าเห็นได้ (ใช้ร่วม: พอร์ทัล ./samples-server.ts + ลิงก์แชร์ lib/design-sheet-share-server.ts)
 * ⚠️ ไฟล์นี้ห้าม import lib/customer-portal-server (กันวงวน import: share-server → samples-server → portal-server → sections → samples-server)
 * ไม่ส่ง cost / note / ร้านผลิต / ชื่อพนักงาน · ใบเสนอราคาเฉพาะ sent/accepted/converted
 */
import { PortalUserError } from "@/lib/customer-portal";
import { appBaseUrl } from "@/lib/app-url";
import { buildQuotationHtml, type QuotePrintDetail } from "@/lib/quotation-print";
import { DEFAULT_REPORT_LAYOUT } from "@/lib/report-layout";
import type { PortalAdmin } from "./types";
import {
  QUOTE_CUSTOMER_STATUSES, WAITING_YOU_STATUS, asCommentKind, canEditPortalComment, portalCommentDisplay, sampleStage,
  type PortalSample, type PortalSampleComment, type PortalSampleDetail, type PortalSampleQuote,
} from "./samples-shared";

const MAX_IMAGES = 40;
const MAX_COMMENTS = 200;

export type SheetRow = { id: string; code: string | null; name: string | null; status: string | null; brand_id: string | null; deadline: string | null; appointment_date: string | null; updated_at: string | null };
type Row = Record<string, unknown>;

export const SHEET_COLS = "id, code, name, status, brand_id, deadline, appointment_date, updated_at";

export function toSample(r: SheetRow, brandName: Map<string, string>, cover: string | null): PortalSample {
  const st = sampleStage(r.status);
  return {
    id: String(r.id), code: r.code ?? "", name: r.name ?? "", brand_name: r.brand_id ? brandName.get(r.brand_id) ?? null : null,
    stage_label: st.label, stage_label_en: st.label_en, tone: st.tone, step: st.step, waiting_you: st.waiting_you,
    // รวมวันนัดเข้า "วันส่งงาน / วันนัด" (deadline) 2026-12-10 · ใบเก่าที่มีแต่วันนัดยังโชว์
    appointment_date: r.deadline ?? r.appointment_date ?? null, cover_url: cover, updated_at: r.updated_at ?? null,
  };
}

/** รูปของ entity หลายตัว → map id → url[] (เฉพาะไฟล์รูป) */
async function imagesOf(admin: PortalAdmin, entityType: string, ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const { data } = await admin.from("erp_playground_attachments").select("entity_id, public_url, content_type")
    .eq("entity_type", entityType).in("entity_id", ids)
    .order("is_primary", { ascending: false }).order("sort_order", { ascending: true }).order("created_at", { ascending: true })
    .limit(MAX_IMAGES * 10);
  for (const a of (data ?? []) as Row[]) {
    if (!a.public_url || !String(a.content_type ?? "").startsWith("image/")) continue;
    const k = String(a.entity_id);
    const arr = out.get(k) ?? [];
    if (arr.length < MAX_IMAGES) arr.push(String(a.public_url));
    out.set(k, arr);
  }
  return out;
}

/** คอมเมนต์ที่ลูกค้าเห็น — พนักงานบันทึก = "ทีม" (ไม่บอกชื่อพนักงาน) · ลูกค้าพิมพ์เอง = ชื่อผู้ติดต่อ */
async function commentsOf(admin: PortalAdmin, sheetId: string, partnerId: string | null): Promise<PortalSampleComment[]> {
  const { data } = await admin.from("design_sheet_comments")
    .select("id, comment_date, body, created_at, source, portal_partner_id, portal_author, portal_kind")
    .eq("sheet_id", sheetId).order("comment_date", { ascending: true }).order("created_at", { ascending: true }).limit(MAX_COMMENTS);
  const rows = (data ?? []) as Row[];
  const imgs = await imagesOf(admin, "design_sheet_comment", rows.map((r) => String(r.id)));
  return rows.map((r) => {
    const kind = asCommentKind(r.portal_kind);
    const fromCustomer = r.source === "customer";
    return {
      id: String(r.id), date: String(r.comment_date ?? String(r.created_at ?? "").slice(0, 10)),
      body: portalCommentDisplay(kind, String(r.body ?? "")),
      who: fromCustomer ? "customer" : "team", name: fromCustomer ? (r.portal_author ? String(r.portal_author) : null) : null,
      kind, images: imgs.get(String(r.id)) ?? [], mine: canEditPortalComment(r, partnerId),
    };
  });
}

/** ใบเสนอราคาที่ผูกกับใบงาน และลูกค้าเห็นได้ (ส่งแล้วขึ้นไป · ถ้ารู้ร้าน = ต้องเป็นของร้านนี้หรือไม่ระบุร้าน) */
export async function quotesOf(admin: PortalAdmin, sheetId: string, partnerId: string | null): Promise<PortalSampleQuote[]> {
  const { data: links } = await admin.from("design_sheet_quotations").select("quotation_id").eq("design_sheet_id", sheetId);
  const ids = Array.from(new Set(((links ?? []) as Row[]).map((l) => String(l.quotation_id)).filter(Boolean)));
  if (!ids.length) return [];
  const { data } = await admin.from("erp_playground_quotations")
    .select("id, quote_number, status, quote_date, valid_until, grand_total, customer_id")
    .in("id", ids).in("status", [...QUOTE_CUSTOMER_STATUSES]);
  return ((data ?? []) as Row[])
    .filter((q) => !partnerId || !q.customer_id || q.customer_id === partnerId)
    .map((q) => ({
      id: String(q.id), quote_number: String(q.quote_number ?? ""), status: String(q.status),
      quote_date: (q.quote_date as string) ?? null, valid_until: (q.valid_until as string) ?? null, grand_total: Number(q.grand_total ?? 0),
    }))
    .sort((a, b) => String(b.quote_date ?? "").localeCompare(String(a.quote_date ?? "")));
}

/** รายละเอียด 1 ใบ (ใช้ทั้งพอร์ทัลและลิงก์แชร์) — ผู้เรียกต้องเช็กสิทธิ์เห็นใบนี้มาก่อนแล้ว */
export async function loadSampleDetail(
  admin: PortalAdmin, r: SheetRow,
  opts: { brandName: Map<string, string>; partnerId: string | null; canComment: boolean },
): Promise<PortalSampleDetail> {
  const id = String(r.id);
  const [imgs, comments, quotes] = await Promise.all([imagesOf(admin, "design_sheet", [id]), commentsOf(admin, id, opts.partnerId), quotesOf(admin, id, opts.partnerId)]);
  const images = imgs.get(id) ?? [];
  const base = toSample(r, opts.brandName, images[0] ?? null);
  return { ...base, images, comments, quotes, can_comment: opts.canComment, can_respond: opts.canComment && r.status === WAITING_YOU_STATUS };
}

/** HTML ใบเสนอราคาสำหรับลูกค้า — ตัวสร้างใบพิมพ์กลาง หน้าตาค่าตั้งต้น (ไม่ใช้แม่แบบ/ล็อกของพนักงาน) */
export async function portalQuoteHtml(admin: PortalAdmin, quoteId: string): Promise<{ html: string; file_name: string }> {
  const { data: q } = await admin.from("erp_playground_quotations")
    .select("id, quote_number, status, customer_name, customer_code, sale_person_name, quote_date, valid_until, subtotal, vat_rate, vat_included, total_vat, grand_total, note")
    .eq("id", quoteId).maybeSingle();
  const row = q as Row | null;
  if (!row || !(QUOTE_CUSTOMER_STATUSES as readonly string[]).includes(String(row.status))) throw new PortalUserError("ไม่พบใบเสนอราคานี้");
  const { data: lines } = await admin.from("erp_playground_quote_lines")
    .select("sku, product_name, qty, unit, unit_price, discount_amount, net_amount, line_total, note, image_key")
    .eq("quote_id", quoteId).order("sort_order", { ascending: true });
  const detail: QuotePrintDetail = {
    quote_number: (row.quote_number as string) ?? null, customer_name: (row.customer_name as string) ?? null, customer_code: (row.customer_code as string) ?? null,
    sale_person_name: (row.sale_person_name as string) ?? null, quote_date: (row.quote_date as string) ?? null, valid_until: (row.valid_until as string) ?? null,
    subtotal: Number(row.subtotal ?? 0), vat_rate: Number(row.vat_rate ?? 0), vat_included: !!row.vat_included, total_vat: Number(row.total_vat ?? 0),
    grand_total: Number(row.grand_total ?? 0), note: (row.note as string) ?? null,
    lines: ((lines ?? []) as Row[]).map((l) => ({
      sku: (l.sku as string) ?? null, product_name: String(l.product_name ?? ""), qty: Number(l.qty ?? 0), unit: (l.unit as string) ?? null,
      unit_price: Number(l.unit_price ?? 0), discount_amount: Number(l.discount_amount ?? 0), net_amount: Number(l.net_amount ?? 0),
      line_total: Number(l.line_total ?? 0), note: (l.note as string) ?? null, image_key: (l.image_key as string) ?? null,
    })),
  };
  const hasImage = detail.lines.some((l) => l.image_key);
  const html = buildQuotationHtml(detail, appBaseUrl(), { ...DEFAULT_REPORT_LAYOUT, showImage: hasImage });
  return { html, file_name: `${detail.quote_number || "quotation"}.pdf` };
}
