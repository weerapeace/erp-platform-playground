/**
 * พอร์ทัลลูกค้า (LIFF /a?me=portal) — กติกาล้วน ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์ (lib/__tests__/customer-portal.test.ts)
 * เจ้าของเลือก 2026-12-03: แบบ A (แถบล่าง เปิดมาเจอ "สถานะงาน") + ข้อ 1 ตะกร้า→ใบสั่งรอพนักงานยืนยัน · 2 สั่งซ้ำ · 3 หลายคนต่อร้าน · 4 พนักงานดูแทนลูกค้า
 *
 * โครง:
 *   - ตัวตน = LINE id_token ตรวจใหม่ทุกครั้ง → line_customer_links (linked) → ร้าน (partners_v2) → แบรนด์ของร้าน (brands.default_customer_id/ids)
 *     ไม่รับรหัสร้าน/แบรนด์จากหน้าเว็บเด็ดขาด (ยกเว้นแอดมิน/พนักงานดูแทน ซึ่งเป็นโหมดอ่านอย่างเดียว)
 *   - แต่ละส่วน (section) มีตัวดึงข้อมูลของตัวเอง lib/customer-portal/<section>-server.ts · หน้า app/a/portal/<section>.tsx
 *   - ทุกคำตอบผ่าน assertCustomerSafe — เจอช่องต้องห้าม (ต้นทุน/กำไร/โน้ตภายใน) = ไม่ส่งออก (โยน error) กันหลุดแม้ส่วนไหนเขียนพลาด
 *   - ทุกการกระทำของลูกค้าลงประวัติ (portalAudit) · การแก้ใช้ changes: auditDiff
 * หลังบ้าน: lib/customer-portal-server.ts · API: /api/customer-portal (ลูกค้า) + /api/admin/customer-portal (พนักงานดูแทน)
 */

export type PortalSection = "status" | "order" | "images" | "samples" | "bills";
/** ลำดับแท็บแถบล่าง (แบบ A) — ตัวแรก = หน้าที่เปิดมาเจอ */
export const PORTAL_SECTIONS: readonly PortalSection[] = ["status", "order", "images", "samples", "bills"];
export const PORTAL_DEFAULT_SECTION: PortalSection = "status";
export const isPortalSection = (v: unknown): v is PortalSection => typeof v === "string" && (PORTAL_SECTIONS as readonly string[]).includes(v);

export const PORTAL_SECTION_META: Record<PortalSection, { label: string; short: string; icon: string; hint: string }> = {
  status: { label: "สถานะงาน", short: "สถานะ", icon: "truck", hint: "ส่งแล้ว · กำลังผลิต · รอวัตถุดิบ" },
  order: { label: "สั่งของ", short: "สั่งของ", icon: "shopping-cart", hint: "เลือกสินค้าแบรนด์ของคุณ แล้วส่งให้พนักงานยืนยัน" },
  images: { label: "รูปสินค้า", short: "รูป", icon: "photo", hint: "ดูและบันทึกรูปสินค้า" },
  samples: { label: "งานตัวอย่าง", short: "ตัวอย่าง", icon: "palette", hint: "งานออกแบบ/ตัวอย่างที่ยังเปิดอยู่" },
  bills: { label: "ยอดค้างชำระ", short: "ยอดค้าง", icon: "receipt", hint: "ใบวางบิลที่ยังไม่ได้ชำระ" },
};

/** ใครกำลังดู — customer = ลูกค้าจริง (ทำรายการได้) · ที่เหลือ = ดูแทน อ่านอย่างเดียว */
export type PortalViewer = "customer" | "line_admin" | "staff_preview";
export const isReadOnlyViewer = (v: PortalViewer) => v !== "customer";

/** บริบทที่ทุกส่วนได้รับ (สร้างที่ server เท่านั้น) */
export type PortalCtx = {
  partnerId: string;
  shop: string;
  /** แบรนด์ของร้าน — ว่าง = ร้านนี้ยังไม่ได้ตั้งแบรนด์ (ส่วนสั่งของ/รูป/ตัวอย่าง จะว่าง) */
  brandIds: string[];
  brands: { id: string; name: string }[];
  viewer: PortalViewer;
  /** ส่วนที่คนนี้เห็นได้ (ข้อ 3 — แอดมินจำกัดรายคนได้ เช่น ยอดค้างเฉพาะฝ่ายบัญชี) */
  sections: PortalSection[];
  lineUserId: string | null;
  linkId: string | null;
  contactName: string | null;
  /** ผู้ทำรายการ (โชว์ในประวัติ) */
  actorId: string | null;
  actorName: string;
};

/** ข้อมูลหัวพอร์ทัลที่หน้าเว็บได้รับ (ไม่มีรหัสภายในเกินจำเป็น) */
export type PortalHead = {
  shop: string;
  brands: { id: string; name: string }[];
  sections: PortalSection[];
  viewer: PortalViewer;
  read_only: boolean;
  contact_name: string | null;
};
export const portalHead = (c: PortalCtx): PortalHead => ({
  shop: c.shop, brands: c.brands, sections: c.sections, viewer: c.viewer, read_only: isReadOnlyViewer(c.viewer), contact_name: c.contactName,
});

/**
 * ส่วนที่คนนี้เห็น: ไม่ได้จำกัด (null/ว่าง) = เห็นทุกส่วน · จำกัด = เฉพาะที่ติ๊ก (ค่าแปลกตัดทิ้ง · เหลือ 0 = เห็นแค่สถานะงาน)
 * ดูแทน (แอดมิน/พนักงาน) = เห็นทุกส่วนเสมอ
 */
export function allowedSections(raw: unknown, viewer: PortalViewer): PortalSection[] {
  if (viewer !== "customer") return [...PORTAL_SECTIONS];
  if (!Array.isArray(raw) || raw.length === 0) return [...PORTAL_SECTIONS];
  const pick = PORTAL_SECTIONS.filter((s) => raw.includes(s));
  return pick.length ? pick : [PORTAL_DEFAULT_SECTION];
}

/** ชื่อบทบาทผู้ติดต่อที่แนะนำ (ข้อ 3) — พิมพ์เองได้ */
export const CONTACT_ROLE_PRESETS = ["เจ้าของร้าน", "จัดซื้อ", "บัญชี/การเงิน", "ผู้ประสานงาน"] as const;

// ---------- ชั้นกันข้อมูลภายในหลุด ----------

/**
 * ชื่อช่องที่ห้ามส่งให้ลูกค้าเด็ดขาด (เทียบแบบไม่สนตัวพิมพ์ · ตรงทั้งคำ หรือ ขึ้นต้น/ลงท้าย/มีคำนี้เป็นท่อน)
 * ราคาขายของร้านเอง/ยอดบิลของร้านเอง ส่งได้ (ใช้ชื่อ unit_price / amount / total / balance) — ต้นทุน/กำไร/ภายใน ห้าม
 */
export const PORTAL_FORBIDDEN_PARTS = [
  "cost", "margin", "profit", "internal", "note_internal", "staff_note", "private",
  "supplier", "vendor", "wage", "labor", "piece_rate", "commission", "markup",
  "created_by", "updated_by", "approved_by", "decided_by", "actor", "employee", "craftsman",
  "password", "token", "secret", "service_role",
] as const;

const FORBIDDEN_RE = new RegExp(`(^|_)(${PORTAL_FORBIDDEN_PARTS.join("|")})(_|$)`, "i");
/** ชื่อช่องนี้ห้ามส่งให้ลูกค้าไหม */
export const isForbiddenPortalKey = (key: string): boolean => FORBIDDEN_RE.test(key.replace(/([a-z])([A-Z])/g, "$1_$2"));

/** หาช่องต้องห้ามในข้อมูล (ลึกทุกชั้น) — คืน path ตัวแรกที่เจอ หรือ null */
export function findForbiddenKey(v: unknown, path = "$", depth = 0): string | null {
  if (depth > 12 || v === null || typeof v !== "object") return null;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) { const hit = findForbiddenKey(v[i], `${path}[${i}]`, depth + 1); if (hit) return hit; }
    return null;
  }
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (isForbiddenPortalKey(k)) return `${path}.${k}`;
    const hit = findForbiddenKey(val, `${path}.${k}`, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** ตรวจก่อนส่งให้ลูกค้า — เจอช่องต้องห้าม = โยน error (ไม่ส่งข้อมูลออกไปเลย) */
export function assertCustomerSafe<T>(data: T, where: string): T {
  const hit = findForbiddenKey(data);
  if (hit) throw new PortalLeakError(`${where}: ${hit}`);
  return data;
}
export class PortalLeakError extends Error {
  constructor(detail: string) { super(`portal_leak ${detail}`); this.name = "PortalLeakError"; }
}

/** คำสั่ง (op) ที่อ่านอย่างเดียว — โหมดดูแทนทำได้แค่นี้ · ส่วนไหนมี op อ่านเพิ่มให้ตั้งชื่อขึ้นต้นด้วย list/get/view */
export const isReadOp = (op: string): boolean => /^(list|get|view|load|search)(_|$)/.test(op);

/** ข้อผิดพลาดที่บอกลูกค้าได้ตรง ๆ (ข้อความภาษาคน) — ตัวจัดการทุกส่วน throw ตัวนี้ */
export class PortalUserError extends Error {
  constructor(message: string) { super(message); this.name = "PortalUserError"; }
}
