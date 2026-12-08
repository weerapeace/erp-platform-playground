/**
 * ตัวคิดของ "การ์ดกราฟแบบสไลด์" หน้ากระแสเงินสด (/cashflow) — ของกลาง ไม่ผูกหน้าจอ
 *
 * สเปก Patty ข้อ 1.1 (5 สไลด์) + ที่เจ้าของเลือกเพิ่ม 2026-12-08 (ปฏิทิน · สะพานเงิน · ลองสมมติลูกค้าจ่ายช้า
 * · ตัวเลขเชื่อได้แค่ไหน · แยกต้องจ่ายแน่/เลื่อนได้)
 * ทุกฟังก์ชันรับ CashflowEvent ชุดเดียวกับที่หน้าใช้ → ยอดตรงกับตาราง/การ์ดสรุปเสมอ
 * แยกไฟล์จาก lib/cashflow.ts เพื่อไม่ให้แตะตัวคิดหลัก (ใช้ร่วม 8 หน้า)
 */
import { addDaysISO, isMovableSource, type CashflowCertainty, type CashflowEvent, type CashflowSeries, type CashflowSource } from "@/lib/cashflow";

/** วันห่างกัน (b - a) แบบ UTC ล้วน */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

// ------------------------------------------------------------
// ลองสมมติ: ลูกค้าจ่ายช้า X วัน (ไม่บันทึกอะไร — แค่เลื่อนวันเงินเข้าในหน้าจอ)
// ------------------------------------------------------------
export const WHAT_IF_LATE_OPTIONS = [0, 15, 30, 45, 60] as const;

/** เลื่อนวันเงินเข้าทุกรายการไป `days` วัน (เงินออกไม่ขยับ) · 0 = คืนชุดเดิม */
export function shiftIncoming(events: CashflowEvent[], days: number): CashflowEvent[] {
  if (!days) return events;
  return events.map((e) => (e.direction === "in" ? { ...e, date: addDaysISO(e.date, days) } : e));
}

// ------------------------------------------------------------
// ตัวเลขเชื่อได้แค่ไหน — สัดส่วนยอดเงินตามความแน่นอน (ไม่ใช่คะแนนเดา)
// ------------------------------------------------------------
export type CashflowTrust = {
  total: number;
  /** % ของยอดรวม (ปัดแล้ว รวมกันได้ 100 เมื่อมีข้อมูล) */
  pct: Record<CashflowCertainty, number>;
  amount: Record<CashflowCertainty, number>;
};

export function cashflowTrust(events: CashflowEvent[]): CashflowTrust {
  const amount: Record<CashflowCertainty, number> = { actual: 0, expected: 0, estimate: 0 };
  for (const e of events) amount[e.certainty] += e.amount;
  const total = amount.actual + amount.expected + amount.estimate;
  const pct: Record<CashflowCertainty, number> = { actual: 0, expected: 0, estimate: 0 };
  if (total > 0) {
    pct.actual = Math.round((amount.actual / total) * 100);
    pct.estimate = Math.round((amount.estimate / total) * 100);
    pct.expected = Math.max(0, 100 - pct.actual - pct.estimate);
  }
  return { total, pct, amount };
}

// ------------------------------------------------------------
// แยก "ต้องจ่ายแน่" กับ "เลื่อนได้" (ใช้ทะเบียน MOVABLE_SOURCES ชุดเดียวกับกระดาน)
// ------------------------------------------------------------
export function splitMustMovable(events: CashflowEvent[]): { must: number; movable: number } {
  let must = 0, movable = 0;
  for (const e of events) {
    if (e.direction !== "out") continue;
    if (isMovableSource(e.source)) movable += e.amount; else must += e.amount;
  }
  return { must, movable };
}

// ------------------------------------------------------------
// สไลด์ 2: ค้างจ่ายตามอายุ
// ------------------------------------------------------------
export type AgingBucket = { key: string; label: string; amount: number; count: number; tone: "ok" | "warn" | "late" | "bad" | "worst" };

export function payableAging(events: CashflowEvent[], today: string): AgingBucket[] {
  const rows: AgingBucket[] = [
    { key: "notdue", label: "ยังไม่ถึงกำหนด", amount: 0, count: 0, tone: "ok" },
    { key: "d30", label: "เลย 1-30 วัน", amount: 0, count: 0, tone: "warn" },
    { key: "d60", label: "เลย 31-60 วัน", amount: 0, count: 0, tone: "late" },
    { key: "d90", label: "เลย 61-90 วัน", amount: 0, count: 0, tone: "bad" },
    { key: "d90p", label: "เลยเกิน 90 วัน", amount: 0, count: 0, tone: "worst" },
  ];
  for (const e of events) {
    if (e.direction !== "out") continue;
    const late = daysBetween(e.date, today);
    const r = late <= 0 ? rows[0] : late <= 30 ? rows[1] : late <= 60 ? rows[2] : late <= 90 ? rows[3] : rows[4];
    r.amount += e.amount; r.count += 1;
  }
  return rows;
}

// ------------------------------------------------------------
// สไลด์ 3: ต้องจ่ายแยกประเภท (ใหญ่ไปเล็ก)
// ------------------------------------------------------------
export type SourceTotal = { source: CashflowSource; amount: number; count: number; movable: boolean };

export function totalsBySource(events: CashflowEvent[], direction: "in" | "out" = "out"): SourceTotal[] {
  const m = new Map<CashflowSource, SourceTotal>();
  for (const e of events) {
    if (e.direction !== direction) continue;
    const t = m.get(e.source) ?? { source: e.source, amount: 0, count: 0, movable: isMovableSource(e.source) };
    t.amount += e.amount; t.count += 1;
    m.set(e.source, t);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

// ------------------------------------------------------------
// สไลด์ 4: เจ้าหนี้ใหญ่ N ราย
// ------------------------------------------------------------
export type PartyTotal = { party: string; amount: number; count: number; source: CashflowSource; oldest: string };

export function topParties(events: CashflowEvent[], n = 5, direction: "in" | "out" = "out"): PartyTotal[] {
  const m = new Map<string, PartyTotal>();
  for (const e of events) {
    if (e.direction !== direction) continue;
    const key = (e.party || "ไม่ระบุ").trim();
    const t = m.get(key) ?? { party: key, amount: 0, count: 0, source: e.source, oldest: e.date };
    t.amount += e.amount; t.count += 1;
    if (e.date < t.oldest) t.oldest = e.date;
    m.set(key, t);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount).slice(0, n);
}

// ------------------------------------------------------------
// สไลด์ 7: สะพานเงิน (เงินต้นช่วง → +รับ → −จ่ายแต่ละประเภท → ปลายช่วง)
// ------------------------------------------------------------
export type BridgeStep = { key: string; label: string; amount: number; kind: "start" | "in" | "out" | "end"; source?: CashflowSource; movable?: boolean };

/**
 * ใช้ series เดียวกับกราฟ: เริ่มที่ startBalance (ยอดในบัญชี + ค้างรับ − ค้างจ่ายจากก่อนช่วง) แล้วบวก/ลบเฉพาะรายการในช่วง
 * เงินออกแยกตามแหล่ง (ใหญ่ไปเล็ก) · แหล่งเล็กเกิน maxOut แถวยุบเป็น "อื่น ๆ"
 */
export function bridgeSteps(series: CashflowSeries, maxOut = 5): BridgeStep[] {
  const evs = series.days.flatMap((d) => d.events);
  const inTotal = series.days.reduce((s, d) => s + d.in, 0);
  const outs = totalsBySource(evs, "out");
  const head = outs.slice(0, maxOut), rest = outs.slice(maxOut);
  const steps: BridgeStep[] = [{ key: "start", label: "เงินต้นช่วง", amount: series.startBalance, kind: "start" }];
  steps.push({ key: "in", label: "รับเข้า", amount: inTotal, kind: "in" });
  for (const o of head) steps.push({ key: `out:${o.source}`, label: o.source, amount: -o.amount, kind: "out", source: o.source, movable: o.movable });
  if (rest.length) {
    const amt = rest.reduce((s, o) => s + o.amount, 0);
    steps.push({ key: "out:rest", label: "อื่น ๆ", amount: -amt, kind: "out", movable: rest.every((o) => o.movable) });
  }
  const end = series.days.length ? series.days[series.days.length - 1].balance : series.startBalance;
  steps.push({ key: "end", label: "ปลายช่วง", amount: end, kind: "end" });
  return steps;
}
