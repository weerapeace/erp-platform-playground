/**
 * ขั้นตอนรอบนับ (ของกลาง · pure ไม่มี React/ฐานข้อมูล — ใช้ได้ทั้งหน้าจอ API และเทสต์)
 *   สเปกหน้านับ ข้อ 2-6 + ภาคผนวก A (เจ้าของเลือก 2026-12-07)
 *
 *   ผลต่าง (ข้อ 3)     variantOf / skuTotals — รวมทุกช่องต่อ SKU เทียบยอดระบบตอนเปิดรอบ · เกินเกณฑ์ = ต่าง ≥ % หรือ ≥ ชิ้น ข้อใดข้อหนึ่ง
 *   นับซ้ำ/อนุมัติ (4)  reviewOf — SKU เกินเกณฑ์ต้องนับซ้ำ แล้วผู้มีสิทธิ์อนุมัติ/ไม่ปรับ · นับใหม่หลังตรวจ = ต้องตรวจใหม่
 *   ครบทุกช่อง (5)     binProgress / nextBin — ช่องบนผังของคลังนี้ต้องนับหรือข้าม (มีเหตุผล) ก่อนปรับยอด
 *   ขั้นตอน (5)        roundSteps — นับ → ผลต่าง → นับซ้ำ → อนุมัติ → ปรับยอด → สรุป
 *   รอบค้าง (6)        staleInfo — เปิดเกิน STALE_DAYS วัน
 * ใช้ที่: app/inventory/count/round-panel.tsx · app/api/inventory/count/round/route.ts · lib/stock-count-round-server.ts
 */

export const STALE_DAYS = 7;
/** ปรับยอดเกินจำนวนนี้ = ต้องพิมพ์ "ยืนยัน" */
export const TYPED_CONFIRM_OVER = 50;
export const TYPED_CONFIRM_WORD = "ยืนยัน";

export type RoundLine = {
  product_id: string | null; new_item_id?: string | null; product_sku: string | null; product_name: string | null;
  system_qty: number; counted_qty: number | null; location_code?: string | null; counted_by?: string | null; counted_at?: string | null;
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
  /** null = ยังไม่นับสักช่อง */
  counted: number | null; bins: number; counters: string[];
};

const n = (v: unknown) => Number(v ?? 0) || 0;

/** รวมยอดนับทุกช่องต่อ SKU (เฉพาะ SKU จริง — สินค้าใหม่ที่ยังไม่มี SKU ไม่ถูกปรับยอด) */
export function skuTotals(lines: RoundLine[]): SkuTotal[] {
  const m = new Map<string, SkuTotal>();
  for (const l of lines) {
    if (!l.product_id) continue;
    const cur = m.get(l.product_id) ?? { product_id: l.product_id, sku: l.product_sku ?? "—", name: l.product_name ?? "", system: n(l.system_qty), counted: null, bins: 0, counters: [] };
    if (l.counted_qty != null) {
      cur.counted = (cur.counted ?? 0) + n(l.counted_qty); cur.bins += 1;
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
 * สถานะตรวจของ SKU ที่เกินเกณฑ์
 *   ยังไม่มีแถวตรวจ = รอนับซ้ำ · นับเพิ่มหลังตรวจ (ยอดครั้งแรกเปลี่ยน) = กลับไปรอนับซ้ำ (ผลตรวจเดิมใช้ไม่ได้แล้ว)
 */
export function reviewOf(t: SkuTotal, review: CountReview | undefined): { status: ReviewStatus; stale: boolean; finalQty: number } {
  const first = t.counted ?? 0;
  if (!review) return { status: "recount", stale: false, finalQty: first };
  const stale = n(review.first_qty) !== first;
  if (stale) return { status: "recount", stale: true, finalQty: first };
  return { status: review.status, stale: false, finalQty: review.recount_qty != null ? n(review.recount_qty) : first };
}

/** นับซ้ำโดยคนเดิม = เตือน (ไม่บล็อก) */
export function sameCounterWarning(t: SkuTotal, recountBy: string | null): boolean {
  return !!recountBy && t.counters.includes(recountBy);
}

/** ช่องที่นับแล้ว = มีบรรทัดในช่องนั้นที่กรอกจำนวนแล้ว (นับ 0 ก็นับว่านับแล้ว) */
export function countedBins(lines: RoundLine[]): Set<string> {
  const s = new Set<string>();
  for (const l of lines) if (l.location_code && l.counted_qty != null) s.add(l.location_code.toUpperCase());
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
    if (!l.location_code || l.counted_qty == null || !l.counted_at) continue;
    if (!best || String(l.counted_at) > String(best.counted_at)) best = l;
  }
  return best ? { code: best.location_code as string, at: String(best.counted_at), by: best.counted_by ?? null } : null;
}

export type ChangeRow = { product_id: string; sku: string; name: string; system: number; final: number; delta: number };

/** รายการที่จะปรับยอดจริง (ตรงกับฟังก์ชันปรับยอดในฐานข้อมูล): นับแล้ว · ไม่ถูก "ไม่ปรับ" · ยอดสุดท้ายต่างจากระบบ */
export function applyPreview(totals: SkuTotal[], reviews: CountReview[], th: Thresholds): ChangeRow[] {
  const rm = new Map(reviews.map((r) => [r.product_id, r]));
  const out: ChangeRow[] = [];
  for (const t of totals) {
    if (t.counted == null) continue;
    const r = rm.get(t.product_id);
    let final = t.counted;
    if (varianceOf(t, th) === "over" || r) {
      const rv = reviewOf(t, r);
      if (rv.status === "excluded" && !rv.stale) continue;
      final = rv.finalQty;
    }
    if (final !== t.system) out.push({ product_id: t.product_id, sku: t.sku, name: t.name, system: t.system, final, delta: final - t.system });
  }
  return out;
}

export type StepKey = "count" | "variance" | "recount" | "approve" | "apply" | "summary";
export type StepState = "done" | "current" | "todo" | "blocked";
export const STEP_LABEL: Record<StepKey, string> = { count: "นับ", variance: "ผลต่าง", recount: "นับซ้ำ", approve: "อนุมัติ", apply: "ปรับยอด", summary: "สรุป" };

export type RoundState = {
  status: string;
  totals: SkuTotal[];
  reviews: CountReview[];
  th: Thresholds;
  bins: { total: number; complete: boolean; remaining: string[] };
};

/** สรุปความพร้อมของรอบ (ทั้งหน้าจอและ API ใช้ตัวเดียวกัน — API ใช้กันปรับยอดก่อนพร้อม) */
export function roundReadiness(s: RoundState) {
  const rm = new Map(s.reviews.map((r) => [r.product_id, r]));
  const over = s.totals.filter((t) => varianceOf(t, s.th) === "over");
  const minor = s.totals.filter((t) => varianceOf(t, s.th) === "minor");
  const uncountedSku = s.totals.filter((t) => t.counted == null);
  const st = over.map((t) => reviewOf(t, rm.get(t.product_id)).status);
  const needRecount = st.filter((x) => x === "recount").length;
  const needApprove = st.filter((x) => x === "recounted").length;
  const counted = s.totals.some((t) => t.counted != null);
  const blockers: string[] = [];
  if (!counted) blockers.push("ยังไม่ได้นับสักรายการ");
  if (!s.bins.complete) blockers.push(`ยังไม่นับ ${s.bins.remaining.length} ช่อง — นับให้ครบ หรือกด "ข้ามช่อง" พร้อมเหตุผล`);
  if (needRecount) blockers.push(`รอนับซ้ำ ${needRecount} รายการ (ต่างเกินเกณฑ์)`);
  if (needApprove) blockers.push(`รออนุมัติ ${needApprove} รายการ`);
  return { over, minor, uncountedSku, needRecount, needApprove, counted, blockers, ready: blockers.length === 0 };
}

export function roundSteps(s: RoundState): { key: StepKey; state: StepState }[] {
  const keys: StepKey[] = ["count", "variance", "recount", "approve", "apply", "summary"];
  if (s.status === "applied") return keys.map((key) => ({ key, state: key === "summary" ? "current" : "done" }));
  if (s.status === "cancelled") return keys.map((key) => ({ key, state: "blocked" }));
  const r = roundReadiness(s);
  const done: Record<StepKey, boolean> = {
    count: r.counted && s.bins.complete,
    variance: r.counted,
    recount: r.counted && r.needRecount === 0,
    approve: r.counted && r.needRecount === 0 && r.needApprove === 0,
    apply: false, summary: false,
  };
  let currentSet = false;
  return keys.map((key) => {
    if (done[key]) return { key, state: "done" as StepState };
    if (!currentSet) { currentSet = true; return { key, state: "current" as StepState }; }
    return { key, state: "todo" as StepState };
  });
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
