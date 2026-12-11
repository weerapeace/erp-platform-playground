/**
 * พอร์ทัลลูกค้า — ส่วน "งานตัวอย่าง" · กติกากลาง (ใช้ทั้งหลังบ้านและหน้าเว็บ · ไม่แตะฐานข้อมูล)
 *   - แปลงสถานะใบงานออกแบบ (design_sheets.status / erp_workflow_states) → คำที่ลูกค้าเข้าใจ + ขั้นที่ 1-4
 *   - งานที่ "จบแล้ว" (is_terminal: ตั้ง SKU แล้ว · ยกเลิก · ทำตัวอย่างใบเดียว state_8 · จบแล้ว state_9) ไม่โชว์
 *   - "รอคุณตอบ" = ส่งลูกค้าดูแล้ว (sent_customer)
 * ชนิดข้อมูลที่ส่งให้ลูกค้า = PortalSample / PortalSampleDetail — ห้ามเพิ่มช่องต้นทุน/ร้านผลิต/โน้ตภายใน/comment ภายใน
 */

import type { Tone } from "@/lib/tone";

export type SampleTone = Extract<Tone, "neutral" | "info" | "warning" | "success">;

export type PortalSample = {
  id: string;
  code: string;
  name: string;
  brand_name: string | null;
  stage_label: string;
  stage_label_en: string;
  tone: SampleTone;
  /** ขั้นที่ 1-4 (ออกแบบ → ทำตัวอย่าง → ส่งให้ดู → อนุมัติ) */
  step: number;
  waiting_you: boolean;
  /** วันนัดส่งที่บอกลูกค้า = "วันส่งงาน / วันนัด" ของใบงาน (deadline · ใบเก่าที่มีแต่ appointment_date ใช้ค่านั้น) — รวมช่อง 2026-12-10 */
  appointment_date: string | null;
  cover_url: string | null;
  updated_at: string | null;
};

/** คอมเมนต์ที่ลูกค้าเห็น — ไม่ส่งชื่อพนักงาน (ทีมงาน = "team") · mine = ร้านนี้พิมพ์เองจากพอร์ทัล แก้/ลบได้ */
export type PortalSampleComment = {
  id: string;
  date: string;
  body: string;
  who: "customer" | "team";
  /** ชื่อผู้ติดต่อฝั่งลูกค้า (เฉพาะที่พิมพ์จากพอร์ทัล) */
  name: string | null;
  kind: PortalCommentKind | null;
  images: string[];
  mine: boolean;
};

/** ใบเสนอราคาที่ลูกค้าเห็น = เฉพาะที่ส่งแล้ว/ตอบรับแล้ว/เปิดใบสั่งขายแล้ว (ร่าง/ยกเลิก/ไม่ผ่าน ไม่ส่งออก) */
export type PortalSampleQuote = {
  id: string;
  quote_number: string;
  status: string;
  quote_date: string | null;
  valid_until: string | null;
  grand_total: number;
};

export type PortalSampleDetail = PortalSample & {
  images: string[];
  comments: PortalSampleComment[];
  quotes: PortalSampleQuote[];
  /** โชว์ปุ่ม อนุมัติ/ขอแก้ (เฉพาะงาน "รอคุณตอบ" + ลูกค้าจริง) */
  can_respond: boolean;
  /** พิมพ์คอมเมนต์ได้ไหม (ลิงก์แชร์/ดูแทน = ดูอย่างเดียว) */
  can_comment: boolean;
};

export const SAMPLE_STEPS = ["ออกแบบ", "ทำตัวอย่าง", "ส่งให้ดู", "อนุมัติ"] as const;
export const SAMPLE_STEPS_EN = ["Design", "Sampling", "Review", "Approved"] as const;

// ---------- คอมเมนต์จากลูกค้า (เจ้าของเลือก 2026-12-11 ข้อ 1-3) ----------
export type PortalCommentKind = "comment" | "approve" | "revise";
export const PORTAL_COMMENT_KINDS: readonly PortalCommentKind[] = ["comment", "approve", "revise"];
export const COMMENT_MAX_LEN = 1000;
export const COMMENT_MAX_IMAGES = 4;
/** ขนาดรูปต่อไฟล์หลังย่อในเครื่องลูกค้า */
export const COMMENT_IMAGE_MAX_BYTES = 1_500_000;
export const COMMENT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** สถานะใบเสนอราคาที่ลูกค้าเห็นได้ */
export const QUOTE_CUSTOMER_STATUSES = ["sent", "accepted", "converted"] as const;
export const QUOTE_STATUS_LABEL: Record<string, { th: string; en: string }> = {
  sent: { th: "รอคุณตอบ", en: "Awaiting your reply" },
  accepted: { th: "ตอบรับแล้ว", en: "Accepted" },
  converted: { th: "เปิดใบสั่งซื้อแล้ว", en: "Ordered" },
};
/** กระดิ่งแจ้งพนักงานเมื่อลูกค้าตอบในพอร์ทัล */
export const PORTAL_SAMPLE_EVENT = "design_sheet.portal_comment";

const KIND_PREFIX: Record<PortalCommentKind, string> = { comment: "", approve: "ลูกค้าอนุมัติตัวอย่าง", revise: "ลูกค้าขอแก้" };
const IMAGE_ONLY_BODY = "(แนบรูป)";

/**
 * ข้อความที่เก็บใน design_sheet_comments.body — ปุ่มอนุมัติ/ขอแก้ ใส่คำนำหน้าให้พนักงานเห็นชัดในทุกที่ที่อ่าน body (ใบพิมพ์/สรุป/AI)
 * คืน null = ใช้ไม่ได้ (คอมเมนต์ธรรมดาต้องมีข้อความหรือรูป · ขอแก้ต้องบอกว่าแก้อะไร)
 */
export function portalCommentBody(kind: PortalCommentKind, text: string, hasImages: boolean): string | null {
  const clean = String(text ?? "").trim().slice(0, COMMENT_MAX_LEN);
  if (kind === "comment") return clean || (hasImages ? IMAGE_ONLY_BODY : null);
  if (kind === "revise" && !clean && !hasImages) return null;
  const head = KIND_PREFIX[kind];
  return clean ? `${head}: ${clean}` : head;
}

/** ตัดคำนำหน้าออกตอนโชว์ในพอร์ทัล (มีป้ายบอกชนิดแยกอยู่แล้ว) */
export function portalCommentDisplay(kind: PortalCommentKind | null, body: string): string {
  if (body === IMAGE_ONLY_BODY) return "";
  if (!kind || kind === "comment") return body;
  const head = KIND_PREFIX[kind];
  if (body === head) return "";
  return body.startsWith(`${head}: `) ? body.slice(head.length + 2) : body;
}

export const asCommentKind = (v: unknown): PortalCommentKind | null =>
  (PORTAL_COMMENT_KINDS as readonly unknown[]).includes(v) ? (v as PortalCommentKind) : null;

/** ลูกค้าแก้/ลบคอมเมนต์ได้เฉพาะของร้านตัวเองที่พิมพ์จากพอร์ทัล */
export const canEditPortalComment = (row: { source?: unknown; portal_partner_id?: unknown }, partnerId: string | null): boolean =>
  !!partnerId && row.source === "customer" && row.portal_partner_id === partnerId;

// ---------- ลิงก์แชร์รายใบ (ข้อ 4) ----------
export const SHARE_LINK_DAYS = 30;
export const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
export const shareLinkPath = (token: string) => `/portal/sample/${token}`;
export function shareLinkState(row: { expires_at: string; revoked_at: string | null }, now = Date.now()): "active" | "expired" | "revoked" {
  if (row.revoked_at) return "revoked";
  return new Date(row.expires_at).getTime() > now ? "active" : "expired";
}

/** สถานะที่ลูกค้าเห็น — คีย์ที่ไม่รู้จัก (เจ้าของเพิ่มสถานะใหม่) = "กำลังดำเนินการ" */
const STAGE: Record<string, { label: string; label_en: string; tone: SampleTone; step: number }> = {
  design: { label: "กำลังออกแบบ", label_en: "Designing", tone: "neutral", step: 1 },
  revising: { label: "กำลังทำตัวอย่าง / แก้ตามที่คุณบอก", label_en: "Making sample / revising", tone: "info", step: 2 },
  quoted: { label: "กำลังเตรียมส่งให้คุณดู", label_en: "Preparing for your review", tone: "info", step: 2 },
  sent_customer: { label: "รอคุณตอบ", label_en: "Waiting for you", tone: "warning", step: 3 },
  approved: { label: "คุณอนุมัติแล้ว · เตรียมผลิต", label_en: "Approved · preparing production", tone: "success", step: 4 },
};
const STAGE_UNKNOWN = { label: "กำลังดำเนินการ", label_en: "In progress", tone: "info" as SampleTone, step: 2 };

/** สถานะที่ถือว่าจบแล้ว ถ้าโหลดตารางสถานะไม่ได้ (ตรงกับ lib/work-canvas SHEET_CLOSED_FALLBACK + จบแล้ว/ยกเลิก) */
export const SAMPLE_CLOSED_FALLBACK = ["sku_created", "cancelled", "state_8", "state_9"] as const;

export const WAITING_YOU_STATUS = "sent_customer";

export function sampleStage(status: string | null | undefined): { label: string; label_en: string; tone: SampleTone; step: number; waiting_you: boolean } {
  const s = String(status ?? "");
  const st = STAGE[s] ?? STAGE_UNKNOWN;
  return { ...st, waiting_you: s === WAITING_YOU_STATUS };
}

/** เรียง: วันนัดใกล้สุด → แก้ล่าสุด (เจ้าของไม่ได้เลือกให้ดันงาน "รอคุณตอบ" ขึ้นก่อน — 2026-12-03) */
export function sortSamples<T extends Pick<PortalSample, "appointment_date" | "updated_at">>(rows: T[]): T[] {
  return rows.slice().sort((a, b) => {
    const ad = a.appointment_date ?? "9999", bd = b.appointment_date ?? "9999";
    if (ad !== bd) return ad < bd ? -1 : 1;
    return String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""));
  });
}
