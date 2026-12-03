/**
 * พอร์ทัลลูกค้า — ส่วน "รูปสินค้า" · กติกา pure (ไม่แตะฐานข้อมูล · มีเทสต์ lib/__tests__/customer-portal-images.test.ts)
 * ใช้ที่: lib/customer-portal/images-server.ts (หลังบ้าน) + app/a/portal/images.tsx (หน้า)
 */

/** ป้าย "ใหม่" = มีรูปเพิ่มเข้ามาภายในกี่วัน (เจ้าของเลือกข้อ 5 · 2026-12-03) */
export const PORTAL_IMAGES_NEW_DAYS = 30;
/** เพดานจำนวนรุ่นต่อร้าน (กันหน้าหนัก — ร้านใหญ่สุดตอนนี้ ~150 รุ่น) */
export const PORTAL_IMAGES_MAX_PRODUCTS = 1500;
/** ขนาดรูปย่อในตาราง / รูปในจอเต็ม (px · ปุ่มบันทึกตัด &w= ออกเองได้รูปเต็ม) */
export const PORTAL_THUMB_W = 360;
export const PORTAL_VIEW_W = 1600;

/** ไฟล์ที่ไม่ใช่รูป (เอกสาร/ไฟล์งานออกแบบ/วิดีโอ) — ไม่ส่งให้ลูกค้า */
const NON_IMAGE_EXT = /\.(pdf|ai|psd|psb|eps|svg|zip|rar|7z|mp4|mov|m4v|webm|xls|xlsx|csv|doc|docx|ppt|pptx|txt|dxf|dwg|cdr|plt)$/i;
export function isCustomerImageKey(key: string | null | undefined, contentType?: string | null): boolean {
  const k = (key ?? "").trim();
  if (!k || k.startsWith("drive:")) return false;
  if (contentType && !contentType.startsWith("image/")) return false;
  if (contentType === "image/svg+xml") return false;
  return !NON_IMAGE_EXT.test(k);
}

export function isNewImageDate(latest: string | null | undefined, now: number = Date.now(), days = PORTAL_IMAGES_NEW_DAYS): boolean {
  if (!latest) return false;
  const t = Date.parse(latest);
  return Number.isFinite(t) && now - t <= days * 86_400_000 && t <= now + 86_400_000;
}

/** การ์ดรุ่นที่ลูกค้าเห็น (ชื่อช่องเลือกเองทั้งหมด — ห้ามส่งแถวดิบจากฐานข้อมูล) */
export type PortalImageProduct = {
  id: string;
  code: string;
  name: string;
  brand: string;
  thumb_url: string | null;
  image_count: number;
  latest_at: string | null;
  is_new: boolean;
};

/** เรียง: รุ่นที่มีรูปใหม่ขึ้นก่อน (ใหม่สุดก่อน) → ที่เหลือเรียงตามรหัส */
export function sortPortalProducts<T extends Pick<PortalImageProduct, "code" | "is_new" | "latest_at">>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.is_new !== b.is_new) return a.is_new ? -1 : 1;
    if (a.is_new && b.is_new) return (b.latest_at ?? "").localeCompare(a.latest_at ?? "");
    return a.code.localeCompare(b.code, "en", { numeric: true });
  });
}

/** ค้นรหัส/ชื่อ (หลายคำ = ต้องเจอครบทุกคำ · ไม่สนตัวพิมพ์) */
export function matchPortalProduct(p: Pick<PortalImageProduct, "code" | "name">, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${p.code} ${p.name}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ---------- รูปในรุ่น (แยกชิป: ทั้งรุ่น · แต่ละสี · รายละเอียด — ข้อ 1) ----------

export type PortalImage = { url: string; thumb_url: string; group: string; label: string };
export type PortalImageGroup = { key: string; label: string; count: number };

type RawImage = { key: string; group: "parent" | "desc" | "sku"; sku?: string };

/**
 * จัดรูปของรุ่นเป็นกลุ่ม: "รูปรุ่น" (parent) → แต่ละสี (sku · ชื่อสีจาก colorOf) → "รายละเอียด" (desc)
 * - สีที่ชื่อซ้ำกัน (ตัวขาย S/D ของสีเดียวกัน) รวมกลุ่มเดียว · กลุ่มว่างไม่โชว์
 * - keep = กรองรูปที่ลูกค้าเห็นได้ (เช่น SKU ที่เลิกขาย / ไฟล์ที่ไม่ใช่รูป ตัดทิ้ง)
 */
export function groupPortalImages(raw: RawImage[], opts: {
  code: string;
  colorOf: (skuCode: string) => string;
  keep: (img: RawImage) => boolean;
  url: (key: string, w: number) => string;
}): { images: PortalImage[]; groups: PortalImageGroup[] } {
  const parent: PortalImage[] = [];
  const desc: PortalImage[] = [];
  const bySku = new Map<string, PortalImage[]>();
  const make = (k: string, group: string, label: string): PortalImage => ({ url: opts.url(k, PORTAL_VIEW_W), thumb_url: opts.url(k, PORTAL_THUMB_W), group, label });
  for (const r of raw) {
    if (!opts.keep(r)) continue;
    if (r.group === "parent") parent.push(make(r.key, "parent", opts.code));
    else if (r.group === "desc") desc.push(make(r.key, "desc", `${opts.code} · รายละเอียด`));
    else {
      const color = (opts.colorOf(r.sku ?? "") || r.sku || "สี").trim();
      const gk = `c:${color.toLowerCase()}`;
      const list = bySku.get(gk) ?? [];
      list.push(make(r.key, gk, `${opts.code} · ${color}`));
      bySku.set(gk, list);
    }
  }
  const groups: PortalImageGroup[] = [];
  const images: PortalImage[] = [];
  const push = (key: string, label: string, list: PortalImage[]) => { if (!list.length) return; groups.push({ key, label, count: list.length }); images.push(...list); };
  push("parent", "รูปรุ่น", parent);
  for (const [gk, list] of bySku) push(gk, list[0].label.split(" · ").slice(1).join(" · "), list);
  push("desc", "รายละเอียด", desc);
  return { images, groups };
}
