/**
 * พอร์ทัลลูกค้า — ส่วน "สั่งของ" · กติกาล้วน (ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์ lib/__tests__/customer-portal-order.test.ts)
 * เจ้าของเลือก 2026-12-03 (widget 3 รอบ):
 *   - เลือก "เดือนที่อยากได้ของ" ก่อนสั่ง (เดือนนี้ + 5 เดือนข้างหน้า) · ระบุวันเพิ่มได้ (ไม่บังคับ)
 *   - ตารางสินค้ามีรูป เรียงได้ · ตะกร้าขวามือบน PC · + ทีละ 20 / − ทีละ 10 / พิมพ์เองได้
 *   - โชว์ "รหัสของคุณ" แทน SKU (customer_products) · สินค้าใหม่ = ป้าย "ใหม่" 30 วัน
 *   - ราคา = ราคาตั้งของสินค้า (skus_v2.list_price · ตรงกับใบสั่งขายจริง 152/155 รายการ) · ไม่มีราคา = "สอบถามราคา"
 */

export const QTY_STEP_UP = 20;
export const QTY_STEP_DOWN = 10;
export const QTY_MAX = 100000;
export const MONTHS_AHEAD = 6;
export const NEW_DAYS = 30;
export const MAX_LINES = 200;
export const CODE_MAX = 60;

export type PortalOrderStatus = "pending" | "confirmed" | "rejected" | "cancelled";
export const PORTAL_ORDER_STATUS_TEXT: Record<PortalOrderStatus, string> = {
  pending: "รอพนักงานยืนยัน", confirmed: "ยืนยันแล้ว", rejected: "ไม่รับ", cancelled: "ยกเลิกแล้ว",
};
export const PORTAL_ORDER_STATUS_TONE: Record<PortalOrderStatus, "warning" | "success" | "danger" | "neutral"> = {
  pending: "warning", confirmed: "success", rejected: "danger", cancelled: "neutral",
};

const TH_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** เดือนปัจจุบันตามเวลาไทย → "YYYY-MM" */
export function bangkokMonth(now: Date = new Date()): string {
  const d = new Date(now.getTime() + 7 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "YYYY-MM" + n เดือน */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** เดือนที่เลือกได้: เดือนนี้ + 5 เดือนข้างหน้า */
export function monthChoices(now: Date = new Date()): string[] {
  const base = bangkokMonth(now);
  return Array.from({ length: MONTHS_AHEAD }, (_, i) => addMonths(base, i));
}

/** "2026-12" → "ธันวาคม 2026" (short = "ธ.ค. 2026") — ตามที่เจ้าของพิมพ์ (ค.ศ.) */
export function monthLabel(ym: string | null | undefined, short = false): string {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym ?? ""));
  if (!m) return "";
  const i = Number(m[2]) - 1;
  return `${(short ? TH_MONTHS_SHORT : TH_MONTHS)[i] ?? ""} ${m[1]}`;
}

/** ตรวจเดือนที่ลูกค้าเลือก — ต้องอยู่ในช่วงที่เลือกได้ · allow = เดือนเดิมของใบ (แก้ใบเก่าที่เดือนผ่านไปแล้วยังคงเดือนเดิมได้) */
export function parseWantMonth(v: unknown, now: Date = new Date(), allow?: string | null): string | null {
  const s = String(v ?? "").trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(s)) return null;
  if (allow && s === allow.slice(0, 7)) return s;
  return monthChoices(now).includes(s) ? s : null;
}

/** "YYYY-MM" → วันแรก (เก็บใน DB) / วันสุดท้าย (กำหนดส่งใบสั่งขาย) */
export const monthStart = (ym: string) => `${ym.slice(0, 7)}-01`;
export function monthEnd(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

/** วันที่ระบุเพิ่ม (ไม่บังคับ) — ต้องเป็น YYYY-MM-DD จริง · ว่าง = null */
export function parseWantDate(v: unknown): string | null | "bad" {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "bad";
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? "bad" : s;
}

/** จำนวนหลังกด + / − (ไม่ต่ำกว่า 0 · ไม่เกินเพดาน) */
export function stepQty(cur: number, dir: 1 | -1): number {
  const next = dir > 0 ? cur + QTY_STEP_UP : cur - QTY_STEP_DOWN;
  return Math.min(QTY_MAX, Math.max(0, Math.round(next)));
}
/** จำนวนที่พิมพ์เอง → เลขเต็ม 0..เพดาน */
export const typedQty = (v: unknown): number => Math.min(QTY_MAX, Math.max(0, Math.round(Number(v) || 0)));

export type CartLineInput = { sku_id: string; qty: number };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ตะกร้าจากหน้าเว็บ → รายการที่ใช้ได้ (รวม SKU ซ้ำ · ตัดจำนวน 0) */
export function cleanCartLines(v: unknown): { lines: CartLineInput[]; error?: string } {
  const arr = Array.isArray(v) ? v : [];
  const merged = new Map<string, number>();
  for (const x of arr) {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = String(r.sku_id ?? "").trim();
    const qty = Math.round(Number(r.qty) || 0);
    if (!UUID.test(id) || qty <= 0) continue;
    merged.set(id, Math.min(QTY_MAX, (merged.get(id) ?? 0) + qty));
  }
  const lines = [...merged].map(([sku_id, qty]) => ({ sku_id, qty }));
  if (!lines.length) return { lines, error: "ยังไม่มีสินค้าในตะกร้า" };
  if (lines.length > MAX_LINES) return { lines, error: `สั่งได้ครั้งละไม่เกิน ${MAX_LINES} รายการ` };
  return { lines };
}

/** ยอดรวม (ตัวที่ไม่มีราคาไม่นับ) */
export const cartTotal = (lines: { qty: number; unit_price: number | null }[]): number =>
  Math.round(lines.reduce((s, l) => s + (l.unit_price ?? 0) * l.qty, 0) * 100) / 100;

/** สินค้าใหม่ = สร้างภายใน 30 วัน */
export function isNewItem(createdAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!createdAt) return false;
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now.getTime() - t <= NEW_DAYS * 86400_000 && t <= now.getTime() + 86400_000;
}

/** รหัสของลูกค้า: ตัดช่องว่าง · ยาวไม่เกิน 60 · ว่าง = ลบ */
export const cleanCustomerCode = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, CODE_MAX);

/** แยกข้อความที่วางจาก Excel (SKU <tab/คอมมา> รหัสลูกค้า) → คู่ · ข้ามหัวตาราง/บรรทัดว่าง */
export function parseCodePaste(text: string): { sku: string; code: string }[] {
  const out: { sku: string; code: string }[] = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const cells = raw.split(/\t|,|;/).map((c) => c.trim()).filter((c, i) => i < 2);
    if (cells.length < 2 || !cells[0]) continue;
    if (/^sku$/i.test(cells[0]) || cells[0] === "รหัส") continue;
    out.push({ sku: cells[0], code: cleanCustomerCode(cells[1]) });
  }
  return out;
}

/** แก้ใบได้ไหม (ลูกค้า) — เฉพาะรอยืนยัน */
export const customerCanEdit = (status: string) => status === "pending";
/** ย้อนการยกเลิกได้ไหม — ยกเลิกโดยลูกค้า (ยังไม่มีการตัดสิน) */
export const customerCanRestore = (o: { status: string; decided_at?: string | null }) => o.status === "cancelled" && !o.decided_at;

export type SortKey = "code" | "name" | "price" | "new";
export type CatalogRow = { code: string; name: string; price: number | null; is_new: boolean };
/** เรียงตารางสินค้า (ราคาว่างไปท้ายเสมอ) */
export function sortCatalog<T extends CatalogRow>(rows: T[], key: SortKey, dir: 1 | -1): T[] {
  const r = [...rows];
  r.sort((a, b) => {
    if (key === "price") {
      if (a.price == null && b.price == null) return 0;
      if (a.price == null) return 1;
      if (b.price == null) return -1;
      return (a.price - b.price) * dir;
    }
    if (key === "new") return ((b.is_new ? 1 : 0) - (a.is_new ? 1 : 0)) * dir || a.code.localeCompare(b.code);
    const A = key === "code" ? a.code : a.name, B = key === "code" ? b.code : b.name;
    return A.localeCompare(B, "th", { numeric: true }) * dir;
  });
  return r;
}
