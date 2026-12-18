/**
 * ขั้นตอนรอบนับ (ของกลาง · pure ไม่มี React/ฐานข้อมูล — ใช้ได้ทั้งหน้าจอ API และเทสต์)
 *   สเปกหน้านับ ข้อ 2-6 + ภาคผนวก A (เจ้าของเลือก 2026-12-07)
 *
 *   ผลต่าง (ข้อ 3)     varianceOf / skuTotals — รวมทุกช่องต่อ SKU เทียบยอดระบบตอนเปิดรอบ · เกินเกณฑ์ = ต่าง ≥ % หรือ ≥ ชิ้น ข้อใดข้อหนึ่ง
 *   ของเสีย/ตัวอย่าง    (สเปก A3 · 2026-12-09) นับจริง 100 = ช่องนับ 90 + ของเสีย 9 + ตัวอย่าง 1
 *                      ผลต่าง = (นับ + เสีย + ตัวอย่าง) − ยอดระบบ · ปิดรอบ: เสีย → โอนเข้า WH-SCRAP · ตัวอย่าง → ตัดจ่าย (เหตุผล "ตัวอย่าง")
 *   นับซ้ำ (ไม่บังคับ)  reviewOf — เกินเกณฑ์ = ป้ายเตือน + ปุ่มนับซ้ำในแถว (เจ้าของตัดสิน 2026-12-09 เอาขั้นนับซ้ำ/แถบ 6 ขั้นออก)
 *                      ยอดนับซ้ำ = ยอดในช่อง (ของดี) แทนยอดนับแรก · นับเพิ่มหลังนับซ้ำ = ยอดนับซ้ำใช้ไม่ได้แล้ว
 *   ครบทุกช่อง (5)     binProgress / nextBin — ช่องบนผังของคลังนี้ต้องนับหรือข้าม (มีเหตุผล) ก่อนปรับยอด (ตัวเดียวที่กันปรับยอด)
 *   รอบค้าง (6)        staleInfo — เปิดเกิน STALE_DAYS วัน
 * ใช้ที่: app/inventory/count/round-panel.tsx · app/api/inventory/count/round/route.ts · lib/stock-count-round-server.ts
 */

import { GroupAwareSet } from "./warehouse-layout";

export const STALE_DAYS = 7;
/** ปรับยอดเกินจำนวนนี้ = ต้องพิมพ์ "ยืนยัน" */
export const TYPED_CONFIRM_OVER = 50;
export const TYPED_CONFIRM_WORD = "ยืนยัน";

export type RoundLine = {
  product_id: string | null; new_item_id?: string | null; product_sku: string | null; product_name: string | null;
  system_qty: number; counted_qty: number | null; location_code?: string | null; counted_by?: string | null; counted_at?: string | null;
  /** ของเสียที่เจอในช่องนี้ (ไม่รวมในช่องนับ) → ปิดรอบโอนเข้า WH-SCRAP */
  damaged_qty?: number | null;
  /** ตัวอย่างที่เจอในช่องนี้ (ไม่รวมในช่องนับ) → ปิดรอบตัดจ่ายออก เหตุผล "ตัวอย่าง" */
  sample_qty?: number | null;
};
export type Thresholds = { pct: number; abs: number };
export type ReviewStatus = "recount" | "recounted" | "approved" | "excluded";
export type CountReview = {
  id?: string; product_id: string; product_sku: string | null; system_qty: number; first_qty: number; first_by?: string | null;
  recount_qty: number | null; recount_by: string | null; recount_at?: string | null;
  status: ReviewStatus; decided_by: string | null; decided_at?: string | null; note: string | null;
};
export type SkippedBin = { code: string; reason: string; by: string | null; at: string };

export type SkuTotal = {
  product_id: string; sku: string; name: string; system: number;
  /** ยอดจริงทั้งหมด = ในช่อง + ของเสีย + ตัวอย่าง (ใช้คิดผลต่าง) · null = ยังไม่นับสักช่อง */
  counted: number | null;
  /** ยอดในช่อง (ของดี) · ของเสีย · ตัวอย่าง */
  shelf: number; damaged: number; sample: number;
  bins: number; counters: string[];
};

const n = (v: unknown) => Number(v ?? 0) || 0;

/** บรรทัดนี้นับแล้วไหม (กรอกช่องนับ หรือมีของเสีย/ตัวอย่าง — ตรงกับฟังก์ชันปรับยอดในฐานข้อมูล) */
export function lineCounted(l: Pick<RoundLine, "counted_qty" | "damaged_qty" | "sample_qty">): boolean {
  return l.counted_qty != null || n(l.damaged_qty) > 0 || n(l.sample_qty) > 0;
}

/** รวมยอดนับทุกช่องต่อ SKU (เฉพาะ SKU จริง — สินค้าใหม่ที่ยังไม่มี SKU ไม่ถูกปรับยอด) */
export function skuTotals(lines: RoundLine[]): SkuTotal[] {
  const m = new Map<string, SkuTotal>();
  for (const l of lines) {
    if (!l.product_id) continue;
    const cur = m.get(l.product_id) ?? { product_id: l.product_id, sku: l.product_sku ?? "—", name: l.product_name ?? "", system: n(l.system_qty), counted: null, shelf: 0, damaged: 0, sample: 0, bins: 0, counters: [] };
    if (lineCounted(l)) {
      cur.shelf += n(l.counted_qty); cur.damaged += n(l.damaged_qty); cur.sample += n(l.sample_qty);
      cur.counted = cur.shelf + cur.damaged + cur.sample; cur.bins += 1;
      if (l.counted_by && !cur.counters.includes(l.counted_by)) cur.counters.push(l.counted_by);
    }
    m.set(l.product_id, cur);
  }
  return [...m.values()].sort((a, b) => a.sku.localeCompare(b.sku));
}

/** ต่างเกินเกณฑ์ไหม · เกณฑ์เป็น 0 = ไม่ใช้เกณฑ์ข้อนั้น · ยอดระบบ 0 แต่นับได้ = นับเป็นต่าง 100% */
export function isOverThreshold(system: number, counted: number, th: Thresholds): boolean {
  const diff = Math.abs(counted - system);
  if (diff === 0) return false;
  const pct = th.pct > 0 && (system === 0 ? true : (diff / Math.abs(system)) * 100 >= th.pct);
  const abs = th.abs > 0 && diff >= th.abs;
  if (th.pct <= 0 && th.abs <= 0) return true;   // ไม่ตั้งเกณฑ์เลย = ทุกตัวที่ต่างต้องตรวจ
  return pct || abs;
}

export type Variance = "match" | "minor" | "over" | "uncounted";
export function varianceOf(t: Pick<SkuTotal, "system" | "counted">, th: Thresholds): Variance {
  if (t.counted == null) return "uncounted";
  if (t.counted === t.system) return "match";
  return isOverThreshold(t.system, t.counted, th) ? "over" : "minor";
}

/**
 * ผลนับซ้ำ/การตัดสินของ SKU (ไม่บังคับ)
 *   ไม่มีแถวตรวจ = ใช้ยอดนับแรก · นับเพิ่มหลังนับซ้ำ (ยอดรวมเปลี่ยน) = ผลเดิมใช้ไม่ได้ (stale) กลับไปใช้ยอดนับแรก
 *   finalQty = ยอดจริงทั้งหมด — นับซ้ำแทนเฉพาะยอดในช่อง (ของเสีย/ตัวอย่างคงเดิม)
 */
export function reviewOf(t: SkuTotal, review: CountReview | undefined): { status: ReviewStatus | null; stale: boolean; finalQty: number } {
  const first = t.counted ?? 0;
  if (!review) return { status: null, stale: false, finalQty: first };
  if (n(review.first_qty) !== first) return { status: null, stale: true, finalQty: first };
  const recounted = review.recount_qty != null && review.status !== "recount";
  return { status: review.status, stale: false, finalQty: recounted ? n(review.recount_qty) + t.damaged + t.sample : first };
}

/** นับซ้ำโดยคนเดิม = เตือน (ไม่บล็อก) */
export function sameCounterWarning(t: SkuTotal, recountBy: string | null): boolean {
  return !!recountBy && t.counters.includes(recountBy);
}

/** ช่องที่นับแล้ว = มีบรรทัดในช่องนั้นที่กรอกจำนวนแล้ว (นับ 0 ก็นับว่านับแล้ว) */
export function countedBins(lines: RoundLine[]): Set<string> {
  const s = new GroupAwareSet();
  for (const l of lines) if (l.location_code && lineCounted(l)) s.add(l.location_code.toUpperCase());
  return s;
}

export function binProgress(allBins: string[], lines: RoundLine[], skipped: SkippedBin[]) {
  const done = countedBins(lines);
  const skip = new Set(skipped.map((x) => x.code.toUpperCase()));
  const remaining = allBins.filter((b) => !done.has(b.toUpperCase()) && !skip.has(b.toUpperCase()));
  const counted = allBins.filter((b) => done.has(b.toUpperCase())).length;
  const skippedN = allBins.filter((b) => !done.has(b.toUpperCase()) && skip.has(b.toUpperCase())).length;
  return { total: allBins.length, counted, skipped: skippedN, remaining, complete: remaining.length === 0 };
}

/** ช่องถัดไปที่ยังไม่นับ: ถัดจากช่องล่าสุดตามลำดับผัง · ไม่เจอ/หลังสุดแล้ว = วนกลับไปช่องแรกที่ยังไม่นับ */
export function nextBin(allBins: string[], remaining: string[], last: string | null | undefined): string | null {
  if (!remaining.length) return null;
  const rem = new Set(remaining.map((b) => b.toUpperCase()));
  const at = last ? allBins.findIndex((b) => b.toUpperCase() === last.toUpperCase()) : -1;
  for (let i = at + 1; i < allBins.length; i++) if (rem.has(allBins[i].toUpperCase())) return allBins[i];
  return remaining[0];
}

/** ช่องที่นับล่าสุด (ใช้ตอนไม่ได้กดพักไว้) */
export function lastCountedBin(lines: RoundLine[]): { code: string; at: string; by: string | null } | null {
  let best: RoundLine | null = null;
  for (const l of lines) {
    if (!l.location_code || !lineCounted(l) || !l.counted_at) continue;
    if (!best || String(l.counted_at) > String(best.counted_at)) best = l;
  }
  return best ? { code: best.location_code as string, at: String(best.counted_at), by: best.counted_by ?? null } : null;
}

/**
 * แถวที่ปิดรอบแล้วจะขยับสต๊อก (ตรงกับฟังก์ชันปรับยอดในฐานข้อมูล)
 *   final = ยอดจริงทั้งหมด (ปรับยอดคลังเป็นค่านี้ ถ้าต่างจากระบบ) · แล้วโอนของเสียเข้า WH-SCRAP + ตัดจ่ายตัวอย่าง
 *   after = ยอดคลังนี้หลังปิดรอบ = final − ของเสีย − ตัวอย่าง
 */
export type ChangeRow = { product_id: string; sku: string; name: string; system: number; final: number; delta: number; damaged: number; sample: number; after: number };

export function applyPreview(totals: SkuTotal[], reviews: CountReview[]): ChangeRow[] {
  const rm = new Map(reviews.map((r) => [r.product_id, r]));
  const out: ChangeRow[] = [];
  for (const t of totals) {
    if (t.counted == null) continue;
    const rv = reviewOf(t, rm.get(t.product_id));
    if (rv.status === "excluded") continue;
    const final = rv.finalQty;
    if (final !== t.system || t.damaged > 0 || t.sample > 0) {
      out.push({ product_id: t.product_id, sku: t.sku, name: t.name, system: t.system, final, delta: final - t.system, damaged: t.damaged, sample: t.sample, after: final - t.damaged - t.sample });
    }
  }
  return out;
}

export type RoundState = {
  status: string;
  totals: SkuTotal[];
  reviews: CountReview[];
  th: Thresholds;
  bins: { total: number; complete: boolean; remaining: string[] };
};

/**
 * สรุปความพร้อมของรอบ (ทั้งหน้าจอและ API ใช้ตัวเดียวกัน — API ใช้กันปรับยอดก่อนพร้อม)
 *   กันปรับยอดแค่: ยังไม่นับเลย · ช่องบนผังยังไม่ครบ · ต่างเกินเกณฑ์ = แค่เตือน (overUnchecked) ไม่กัน
 */
export function roundReadiness(s: RoundState) {
  const rm = new Map(s.reviews.map((r) => [r.product_id, r]));
  const over = s.totals.filter((t) => varianceOf(t, s.th) === "over");
  const minor = s.totals.filter((t) => varianceOf(t, s.th) === "minor");
  const uncountedSku = s.totals.filter((t) => t.counted == null);
  /** เกินเกณฑ์แต่ยังไม่ได้นับซ้ำ/ตัดสิน (เตือนเท่านั้น) */
  const overUnchecked = over.filter((t) => reviewOf(t, rm.get(t.product_id)).status == null).length;
  const counted = s.totals.some((t) => t.counted != null);
  const blockers: string[] = [];
  if (!counted) blockers.push("ยังไม่ได้นับสักรายการ");
  if (!s.bins.complete) blockers.push(`ยังไม่นับ ${s.bins.remaining.length} ช่อง — นับให้ครบ หรือกด "ข้ามช่อง" พร้อมเหตุผล`);
  return { over, minor, uncountedSku, overUnchecked, counted, blockers, ready: blockers.length === 0 };
}

/** รอบค้าง: เปิดนานเกินกำหนด (นับจากวันที่เปิด) */
export function staleInfo(createdAt: string, now = Date.now(), days = STALE_DAYS): { days: number; stale: boolean } {
  const d = Math.floor((now - Date.parse(createdAt)) / 86400_000);
  return { days: Math.max(0, d), stale: d >= days };
}

/** เกณฑ์ที่กรอก: ตัวเลข 0 ขึ้นไป · % ไม่เกิน 1000 */
export function cleanThresholds(v: { pct?: unknown; abs?: unknown }): Thresholds | null {
  const pct = Number(v.pct), abs = Number(v.abs);
  if (!isFinite(pct) || !isFinite(abs) || pct < 0 || abs < 0 || pct > 1000) return null;
  return { pct: Math.round(pct * 100) / 100, abs: Math.round(abs * 100) / 100 };
}

/**
 * ยอดหลังปิดรอบ (ตัวเดียวกับ SQL erp_stock_count_apply — แก้ที่หนึ่งต้องแก้อีกที่)
 *   system = ยอดในระบบตอนสินค้านั้นถูกนับครั้งแรกในรอบ (system_snap_at) · current = ยอดตอนกดปิดรอบ
 *   ขาย/รับ/โอนหลังนับ (moved = current − system) ยังอยู่ครบ → target = นับได้ + moved (ไม่ทับยอดทั้งก้อน)
 *   ติดลบ (ขายออกมากกว่าที่นับได้) = ตั้งเป็น 0 + clamped
 */
export function applyTarget(physical: number, system: number, current: number): { target: number; moved: number; applied: number; clamped: boolean } {
  const moved = current - system;
  let target = physical + moved;
  const clamped = target < 0;
  if (clamped) target = 0;
  return { target, moved, applied: target - current, clamped };
}

/** สองคนนับสินค้าเดียวกันในช่องเดียวกัน → "รวมยอด" = ยอดที่อีกคนบันทึก + ส่วนที่เรานับเพิ่มจากยอดที่เราเห็นตอนเริ่ม */
export function mergeCountQty(theirs: number, mine: number, seen: number | null): number {
  return Math.max(0, theirs + mine - (seen ?? 0));
}
