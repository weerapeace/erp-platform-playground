/**
 * 🧭 คู่มือประจำหน้า + ทัวร์ครั้งแรก (ของกลาง · pure · เทสต์ lib/__tests__/page-guide.test.ts)
 * เจ้าของเลือก 2026-12-03 (ปรับ UX แอปช่องทางขาย ข้อ "คำอธิบายภาษาคน + ทัวร์ครั้งแรกของแต่ละหน้า")
 *
 * - เนื้อหาเก็บในคู่มือกลาง erp_help_guides (kind "help") ที่ guide_key = "page:<path>" เช่น "page:/master/platform-orders"
 *   → แก้/เพิ่มขั้นตอนได้เองที่ /master/help-guides (ไม่มีตารางใหม่) · 3-5 ขั้นสั้น ๆ ต่อหน้า
 * - หน้าลูกใช้คู่มือของหน้าแม่ได้ (/master/platform-orders/123 → page:/master/platform-orders) — เลือกตัวที่ยาวที่สุดที่ตรง
 * - ทัวร์ = เปิดหน้านั้นครั้งแรก (ต่อคน ตามไปทุกเครื่อง: user_ui_prefs PAGE_TOURS_SEEN_KEY) โชว์การ์ดทีละขั้น · ปุ่ม "หน้านี้ใช้ยังไง" เปิดซ้ำได้
 * - แก้คู่มือ (updated_at ใหม่กว่าที่เคยเห็น) = ทัวร์ขึ้นอีกรอบ
 * หน้าตา = components/page-guide · ข้อมูล = /api/page-guides
 */

export const PAGE_GUIDE_PREFIX = "page:";
export const PAGE_TOURS_SEEN_KEY = "page_tours_seen";
/** จำได้สูงสุดกี่หน้า (กันค่าโตไม่จำกัด) */
export const PAGE_TOURS_SEEN_MAX = 300;

export type PageGuideIndexRow = { key: string; title: string; updated_at: string | null };
/** หน้าที่ดูทัวร์แล้ว: key → updated_at ของคู่มือตอนที่ดู */
export type ToursSeen = Record<string, string>;

const cleanPath = (p: string) => (p.split(/[?#]/)[0].replace(/\/+$/, "") || "/");

export function pageGuideKey(path: string): string {
  return PAGE_GUIDE_PREFIX + cleanPath(path);
}

export function isPageGuideKey(key: unknown): key is string {
  return typeof key === "string" && key.startsWith(PAGE_GUIDE_PREFIX + "/") && key.length > PAGE_GUIDE_PREFIX.length + 1;
}

/** คู่มือของหน้านี้ (ตรงเป๊ะ หรือหน้าแม่ที่ยาวที่สุด) · ไม่มี = null */
export function matchPageGuide<T extends { key: string }>(pathname: string, rows: readonly T[]): T | null {
  const path = cleanPath(pathname);
  let best: T | null = null;
  for (const r of rows) {
    if (!isPageGuideKey(r.key)) continue;
    const p = r.key.slice(PAGE_GUIDE_PREFIX.length);
    if (path === p || (p !== "/" && path.startsWith(p + "/"))) {
      if (!best || p.length > best.key.length - PAGE_GUIDE_PREFIX.length) best = r;
    }
  }
  return best;
}

export function parseToursSeen(raw: unknown): ToursSeen | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: ToursSeen = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isPageGuideKey(k) && typeof v === "string") out[k] = v;
  return out;
}

/** ควรโชว์ทัวร์ไหม: ยังไม่เคยดู หรือคู่มือถูกแก้หลังจากที่ดู */
export function shouldShowTour(row: PageGuideIndexRow, seen: ToursSeen): boolean {
  const at = seen[row.key];
  if (at == null) return true;
  return !!row.updated_at && row.updated_at > at;
}

/** จดว่าดูแล้ว (เก็บเวลาแก้คู่มือ ณ ตอนนั้น) · เกินเพดาน = ตัดตัวเก่าสุดออก */
export function markTourSeen(seen: ToursSeen, row: PageGuideIndexRow, nowIso: string): ToursSeen {
  const next: ToursSeen = { ...seen, [row.key]: row.updated_at ?? nowIso };
  const keys = Object.keys(next);
  if (keys.length <= PAGE_TOURS_SEEN_MAX) return next;
  const sorted = keys.sort((a, b) => next[a].localeCompare(next[b]));
  for (const k of sorted.slice(0, keys.length - PAGE_TOURS_SEEN_MAX)) delete next[k];
  return next;
}
