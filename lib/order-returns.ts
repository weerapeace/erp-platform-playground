/**
 * ↩️ กติกากลาง "รับของคืน & ออเดอร์ยกเลิก/คืน" (/order-ops/returns) — pure · มีเทสต์ (lib/__tests__/order-returns.test.ts)
 *
 * เจ้าของเลือก 2026-11-29: สต็อกแบบ A = จดว่าได้คืนอะไร สภาพไหน "ยังไม่เขียนสต็อก"
 *   (BigSeller คุมสต็อกออนไลน์ · ERP ไม่เคยตัดสต็อกตอนขาย → ถ้าบวกคืนตอนนี้ยอดจะเพี้ยน) · ข้อมูลรายชิ้นเก็บไว้พร้อมย้ายเข้าคลังทีหลัง
 *
 * ข้อมูล: งานคืน = after_sales_cases (kind "return") · สถานะ = lib/order-ops RETURN_STATUS (รอของกลับ → รอตรวจของ → ตรวจแล้ว → ปิดงาน / ยกเลิก)
 *   ออเดอร์ที่ "ต้องรอของกลับ" คิดสดจาก platform_orders (ยังไม่มีงานคืน = รอของกลับ) — ไม่ต้องมีตัวดึงข้อมูลแยก
 *   ⚠️ ออเดอร์จากเมล (source = email) ไม่ตัด/คืนสต็อกอัตโนมัติ — หน้านี้ไม่แตะสต็อกอยู่แล้ว (แบบ A)
 *
 * ใช้ที่: app/api/order-ops/returns · app/order-ops/returns · app/print/return-receipt
 */

export type ReturnLineState = "ok" | "missing" | "damaged";
export const RETURN_LINE_STATES: { key: ReturnLineState; label: string; tone: "success" | "warning" | "danger" }[] = [
  { key: "ok", label: "ครบ สภาพดี", tone: "success" },
  { key: "missing", label: "ขาด", tone: "warning" },
  { key: "damaged", label: "เสียหาย", tone: "danger" },
];
/** ปลายทางตามสภาพ (แบบ A = ยังไม่ย้ายจริง แค่บอกว่าจะไปไหนเมื่อย้ายเข้าคลัง) */
export const RETURN_DESTINATION: Record<Exclude<ReturnLineState, "missing">, { code: string; label: string }> = {
  ok: { code: "WH-ONLINE", label: "คลังออนไลน์" },
  damaged: { code: "WH-SCRAP", label: "คลังของเสีย/ซ่อม" },
};

export type ReturnLine = {
  key: string;
  sku_id: string | null;
  sku_code: string | null;
  name: string | null;
  image_key: string | null;
  qty: number;
  ok: number;
  missing: number;
  damaged: number;
};

const int = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const s = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** รายการจากหน้าจอ → รายการที่ถูกต้อง (ตัดค่าติดลบ · รวมแล้วเกินจำนวนในออเดอร์ = ผิด) */
export function cleanReturnLines(raw: unknown): { ok: true; lines: ReturnLine[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "ไม่มีรายการสินค้า" };
  const lines: ReturnLine[] = [];
  for (const r of raw.slice(0, 100)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const qty = Math.max(1, int(o.qty));
    const line: ReturnLine = {
      key: s(o.key, 80) ?? `line-${lines.length + 1}`,
      sku_id: s(o.sku_id, 40), sku_code: s(o.sku_code, 80), name: s(o.name, 300), image_key: s(o.image_key, 400),
      qty, ok: int(o.ok), missing: int(o.missing), damaged: int(o.damaged),
    };
    if (line.ok + line.missing + line.damaged > qty) return { ok: false, error: `${line.sku_code ?? line.name ?? "รายการ"}: นับรวมเกินจำนวนที่สั่ง (${qty})` };
    lines.push(line);
  }
  if (!lines.length) return { ok: false, error: "ไม่มีรายการสินค้า" };
  return { ok: true, lines };
}

/** ติ๊กครบทุกชิ้นหรือยัง (ทุกรายการ ครบ+ขาด+เสียหาย = จำนวนสั่ง) */
export const lineDone = (l: Pick<ReturnLine, "qty" | "ok" | "missing" | "damaged">) => l.ok + l.missing + l.damaged === l.qty;
export const linesUnchecked = (lines: ReturnLine[]) => lines.filter((l) => !lineDone(l)).length;

/** ตั้งสภาพทั้งรายการทีเดียว (ปุ่ม ครบ/ขาด/เสียหาย ของรายการ) */
export function setLineState(l: ReturnLine, state: ReturnLineState): ReturnLine {
  return { ...l, ok: state === "ok" ? l.qty : 0, missing: state === "missing" ? l.qty : 0, damaged: state === "damaged" ? l.qty : 0 };
}
/** ปรับจำนวนของสภาพหนึ่ง (+1/−1) โดยไม่ให้รวมเกินจำนวนสั่ง — เกิน = ดึงจากสภาพอื่นที่มีอยู่ */
export function bumpLine(l: ReturnLine, state: ReturnLineState, delta: 1 | -1): ReturnLine {
  const next = { ...l };
  if (delta < 0) { next[state] = Math.max(0, next[state] - 1); return next; }
  if (next.ok + next.missing + next.damaged < next.qty) { next[state] += 1; return next; }
  const donor = (["ok", "missing", "damaged"] as ReturnLineState[]).find((k) => k !== state && next[k] > 0);
  if (!donor) return next;
  next[donor] -= 1; next[state] += 1;
  return next;
}

export type ReturnSummary = { qty: number; ok: number; missing: number; damaged: number; unchecked: number; complete: boolean; text: string };
/** สรุปผลรับคืน — "ครบ สภาพดี" / "เสียหาย 1 · ขาด 1" */
export function returnSummary(lines: ReturnLine[]): ReturnSummary {
  const t = lines.reduce((a, l) => ({ qty: a.qty + l.qty, ok: a.ok + l.ok, missing: a.missing + l.missing, damaged: a.damaged + l.damaged }), { qty: 0, ok: 0, missing: 0, damaged: 0 });
  const unchecked = t.qty - t.ok - t.missing - t.damaged;
  const complete = unchecked === 0 && t.missing === 0 && t.damaged === 0 && t.qty > 0;
  const parts = [t.damaged ? `เสียหาย ${t.damaged}` : "", t.missing ? `ขาด ${t.missing}` : "", unchecked ? `ยังไม่ตรวจ ${unchecked}` : ""].filter(Boolean);
  const text = !lines.length ? "—" : complete ? "ครบ สภาพดี" : `ดี ${t.ok}/${t.qty}${parts.length ? ` · ${parts.join(" · ")}` : ""}`;
  return { ...t, unchecked, complete, text };
}

// ───────── ออเดอร์ไหน "ต้องรอของกลับ" (ข้อเสนอ 1) ─────────

/** สถานะบนร้านที่แปลว่า "ของกำลัง/ถูกส่งกลับร้าน" (Shopee TO_RETURN · Lazada returned/shipped_back/failed_delivery · LINE_REFUND) */
export const RETURN_PLATFORM_STATUS_RE = /RETURN|SHIPPED_BACK|FAILED_DELIVERY|REFUND|LOST_BY|DAMAGED_BY/i;

export type OrderForReturn = { status: string | null; platform_status: string | null; tracking_no: string | null; packed_at?: string | null; source?: string | null };

/**
 * ออเดอร์นี้มีของต้องรอกลับร้านไหม
 *   - สถานะบนร้านเป็นคืนสินค้า/ส่งไม่สำเร็จ = ใช่
 *   - ยกเลิก + เคยได้เลขพัสดุ/แพ็กแล้ว = ใช่ (ของอาจออกจากร้านไปแล้ว — ถ้าไม่ได้ออกจริง กด "ของไม่ได้ออกจากร้าน")
 *   - ยกเลิกก่อนส่ง (ไม่มีเลขพัสดุ ไม่ได้แพ็ก) = ไม่ใช่ → นับแยกเป็น "ยกเลิกก่อนส่ง"
 */
export function needsPhysicalReturn(o: OrderForReturn): boolean {
  if (RETURN_PLATFORM_STATUS_RE.test(String(o.platform_status ?? ""))) return true;
  if (o.status === "cancelled") return !!(o.tracking_no && String(o.tracking_no).trim()) || !!o.packed_at;
  return false;
}
/** ยกเลิกก่อนส่ง (ไม่มีของต้องรอ) */
export const cancelledBeforeShip = (o: OrderForReturn) => o.status === "cancelled" && !needsPhysicalReturn(o);

/** เหตุที่ขึ้นในรายการ (ภาษาคน) */
export function returnCause(o: OrderForReturn, refundRef?: string | null, shopReason?: string | null): string {
  const ps = String(o.platform_status ?? "");
  const why = String(shopReason ?? "");   // เหตุยกเลิกจากร้าน (Shopee/TikTok cancel_reason)
  if (/TO_RETURN/i.test(ps)) return "ร้านแจ้งคืนสินค้า (รอคืน)";
  if (/SHIPPED_BACK|RETURNED/i.test(ps)) return "ร้านแจ้งว่าส่งคืนแล้ว";
  if (/FAILED_DELIVERY/i.test(ps) || /failed delivery|จัดส่ง(พัสดุ)?ไม่สำเร็จ/i.test(why)) return "ส่งไม่สำเร็จ ตีกลับ";
  if (/LOST_BY|DAMAGED_BY/i.test(ps) || /lost|สูญหาย|หาย/i.test(why)) return "พัสดุหาย/เสียหาย (ขนส่ง)";
  if (/REFUND/i.test(ps)) return "คืนเงิน";
  if (o.status === "cancelled") return refundRef ? "ยกเลิก · มีคำขอคืนเงิน" : "ยกเลิกหลังได้เลขพัสดุ";
  if (refundRef) return "คำขอคืนเงิน/คืนสินค้า";
  return "เปิดเอง";
}

// ───────── กลุ่มในรายการ + เตือนเกินกำหนด (ข้อเสนอ 2) ─────────

export type ReturnBucket = "waiting" | "received" | "checked" | "closed" | "cancelled";
export const RETURN_BUCKETS: { key: ReturnBucket; label: string }[] = [
  { key: "waiting", label: "รอของกลับ" },
  { key: "received", label: "ได้รับคืน รอตรวจ" },
  { key: "checked", label: "ตรวจแล้ว" },
  { key: "closed", label: "ปิดเรื่อง" },
  { key: "cancelled", label: "ไม่มีของกลับ" },
];
export const isReturnBucket = (v: unknown): v is ReturnBucket => RETURN_BUCKETS.some((b) => b.key === v);

export const DEFAULT_ALERT_DAYS = 10;
export const cleanAlertDays = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= 90 ? n : DEFAULT_ALERT_DAYS; };

/** รอมากี่วันแล้ว (นับเป็นวันปฏิทินไทย) */
export function daysSince(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const BKK = 7 * 3600_000;
  return Math.max(0, Math.floor((now + BKK) / 86_400_000) - Math.floor((t + BKK) / 86_400_000));
}
/** ของยังไม่กลับเกินกำหนด → ป้ายแดง */
export const isOverdue = (bucket: ReturnBucket, days: number | null, alertDays: number) => bucket === "waiting" && days != null && days >= alertDays;

/** สีอายุเรื่องที่ยังเปิด (สเปก 6 ธ.ค. ข้อ A): เหลือง = เกินวันเตือน (ตั้งได้ ค่าเริ่ม 10) · แดง = 30 วันขึ้นไป */
export const AGE_RED_DAYS = 30;
export function ageTone(bucket: ReturnBucket, days: number | null, alertDays: number): "red" | "amber" | null {
  if (bucket !== "waiting" || days == null) return null;
  if (days >= Math.max(AGE_RED_DAYS, alertDays)) return "red";
  if (days >= alertDays) return "amber";
  return null;
}

/** ออเดอร์ทดสอบ (เช่น LINE OA ชื่อ "ทดสอบ") — ซ่อนจากรายการเป็นค่าเริ่ม (สเปก 6 ธ.ค. ข้อ C) */
export function isTestOrder(o: { customer_name?: string | null; note?: string | null }): boolean {
  const n = String(o.customer_name ?? "").trim();
  return /ทดสอบ/.test(n) || /^test$/i.test(n) || /^\[?ทดสอบ\]?/.test(String(o.note ?? "").trim());
}

/** แปลเหตุยกเลิกจากร้าน (Shopee/TikTok ส่งมาเป็นอังกฤษ) เป็นภาษาไทย (สเปก 6 ธ.ค. ข้อ D) — ไม่รู้จัก = คืนตามเดิม */
const SHOP_REASON_TH: [RegExp, string][] = [
  [/^modify existing order|^need to modify order|change colou?r or size/i, "ลูกค้าขอแก้ออเดอร์ (สี/ไซซ์/ที่อยู่/โค้ด)"],
  [/^unpaid order/i, "ลูกค้าไม่ชำระเงิน"],
  [/change of mind/i, "ลูกค้าเปลี่ยนใจ"],
  [/^others?$/i, "อื่น ๆ"],
  [/voucher code/i, "ลูกค้าขอใส่/เปลี่ยนโค้ดส่วนลด"],
  [/don'?t want to buy anymore/i, "ลูกค้าไม่ต้องการแล้ว"],
  [/change delivery address/i, "ลูกค้าขอเปลี่ยนที่อยู่จัดส่ง"],
  [/seller did not ship/i, "ร้านไม่ได้ส่งของ (เกินกำหนดส่ง)"],
  [/found cheaper/i, "ลูกค้าเจอที่อื่นถูกกว่า"],
  [/failed delivery|package delivery failed/i, "ส่งไม่สำเร็จ"],
  [/out of stock/i, "ของหมด"],
  [/seller is not responsive/i, "ลูกค้าบอกว่าร้านไม่ตอบ"],
  [/parcel lost in transit/i, "พัสดุหายระหว่างขนส่ง (ร้านได้เงินชดเชยแล้ว)"],
  [/payment procedure too troublesome/i, "ลูกค้าบอกว่าจ่ายเงินยุ่งยาก"],
  [/need (the )?product faster|want to receive faster/i, "ลูกค้าอยากได้ของเร็วขึ้น"],
];
export function thaiShopReason(v: string | null | undefined): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  for (const [re, th] of SHOP_REASON_TH) if (re.test(s)) return th;
  return s;
}

// ───────── เลขคำขอคืนเงินจากเมล Shopee (ข้อเสนอ 3) ─────────

/** เลขคำขอคืนเงิน Shopee = 15 ตัว (ตัวเลข+อักษร เช่น 2611280GSTQC3KM) · เลขออเดอร์ = 14 ตัว */
export const isRefundRef = (v: unknown) => /^[0-9A-Z]{15}$/i.test(String(v ?? "").trim());

// ───────── รายงานสินค้าถูกคืนบ่อย + เหตุผล (ข้อเสนอ 7) ─────────

export type ReportCase = { platform: string | null; return_reason: string | null; received_at: string | null; created_at: string; status: string; return_items: ReturnLine[] };
export type ReturnReport = {
  cases: number;
  pieces: number; damaged: number; missing: number;
  bySku: { key: string; sku_code: string | null; name: string | null; image_key: string | null; orders: number; pieces: number; damaged: number; missing: number }[];
  byReason: { reason: string; count: number }[];
  byPlatform: { platform: string; count: number }[];
};
/** รวมงานคืน (ไม่นับที่ยกเลิก/ยังรอของ) → สินค้าที่ถูกคืนมากสุด · เหตุผล · ร้าน */
export function buildReturnReport(cases: ReportCase[]): ReturnReport {
  const used = cases.filter((c) => c.status !== "cancelled" && c.status !== "waiting");
  const sku = new Map<string, ReturnReport["bySku"][number]>();
  const reason = new Map<string, number>();
  const plat = new Map<string, number>();
  let pieces = 0, damaged = 0, missing = 0;
  for (const c of used) {
    const r = (c.return_reason ?? "").trim() || "ไม่ได้ระบุ";
    reason.set(r, (reason.get(r) ?? 0) + 1);
    const p = (c.platform ?? "").trim() || "ไม่ระบุร้าน";
    plat.set(p, (plat.get(p) ?? 0) + 1);
    const seen = new Set<string>();
    for (const l of c.return_items ?? []) {
      const k = l.sku_id || l.sku_code || l.name || "?";
      const cur = sku.get(k) ?? { key: k, sku_code: l.sku_code, name: l.name, image_key: l.image_key, orders: 0, pieces: 0, damaged: 0, missing: 0 };
      if (!seen.has(k)) { cur.orders += 1; seen.add(k); }
      const got = l.ok + l.damaged;
      cur.pieces += got; cur.damaged += l.damaged; cur.missing += l.missing;
      if (!cur.image_key && l.image_key) cur.image_key = l.image_key;
      sku.set(k, cur);
      pieces += got; damaged += l.damaged; missing += l.missing;
    }
  }
  const sortDesc = <T,>(m: Map<string, number>, mk: (k: string, n: number) => T) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => mk(k, n));
  return {
    cases: used.length, pieces, damaged, missing,
    bySku: [...sku.values()].sort((a, b) => b.orders - a.orders || b.damaged - a.damaged || b.pieces - a.pieces),
    byReason: sortDesc(reason, (reason, count) => ({ reason, count })),
    byPlatform: sortDesc(plat, (platform, count) => ({ platform, count })),
  };
}
