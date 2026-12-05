/**
 * แดชบอร์ดช่องทางขาย — ข้อมูลกราฟ 5 ตัว + การ์ด "เทียบ ณ เวลาเดียวกัน" (สเปกช่องทางขาย ข้อ 1.3 · เจ้าของเลือกแบบ A 2026-12-05)
 * กติกาล้วน ๆ (เทสต์ lib/__tests__/platform-dashboard-charts.test.ts) · เวลาไทยทั้งหมด (bkkYmd / bkkHour)
 *   1 monthOverlay   ยอดรายวันเดือนนี้ซ้อนเดือนก่อน (+ % ช่วงเดียวกัน)
 *   2 platformDaily  ยอด/ออเดอร์รายวันแยกช่องทาง (หน้าเว็บรวมเป็นรายสัปดาห์เอง)
 *   3 hourlyStats    รายชั่วโมงของวันที่เลือก + เฉลี่ย 7/30 วันก่อนหน้า + เส้นสะสมเทียบวันปกติ
 *   - sameTimeCompare  วันนี้ถึงตอนนี้ เทียบเมื่อวาน ณ เวลาเดียวกัน + เฉลี่ย 7 วัน ณ เวลาเดียวกัน
 *     🐛 เดิมการ์ดเทียบ "วันนี้ครึ่งวัน" กับ "เมื่อวานทั้งวัน" → ขึ้น -67% ทั้งที่ขายปกติ
 * ยอด = ค่าสินค้าแบบหน้าร้าน (valueOf ที่ส่งมา = orderValue) · ออเดอร์ที่ส่งมาต้องกรอง countsAsSale แล้ว
 */
import { bkkHour, bkkYmd, shiftYmd } from "@/lib/platform-dashboard-calc";

type O = { ordered_at?: string | null };
const minuteOfDay = (iso: string | null | undefined): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso); if (!Number.isFinite(t)) return null;
  const d = new Date(t + 7 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const daysInMonth = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
export const prevYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
export const pctChange = (cur: number, prev: number): number | null => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

/** วันนี้ถึงนาทีนี้ เทียบเมื่อวาน/เฉลี่ย 7 วันก่อน ณ นาทีเดียวกัน (ไม่ใช่ทั้งวัน) */
export function sameTimeCompare<T extends O>(orders: readonly T[], today: string, nowMs: number, valueOf: (o: T) => number) {
  const cut = minuteOfDay(new Date(nowMs).toISOString()) ?? 0;
  const yday = shiftYmd(today, -1);
  const from7 = shiftYmd(today, -7);
  let cur = 0, curN = 0, y = 0, yN = 0, s7 = 0, n7 = 0;
  for (const o of orders) {
    const d = bkkYmd(o.ordered_at ?? null); if (!d) continue;
    const m = minuteOfDay(o.ordered_at); if (m == null || m > cut) continue;
    const v = valueOf(o);
    if (d === today) { cur += v; curN++; }
    else if (d === yday) { y += v; yN++; }
    if (d >= from7 && d < today) { s7 += v; n7++; }
  }
  const hh = `${String(Math.floor(cut / 60)).padStart(2, "0")}:${String(cut % 60).padStart(2, "0")}`;
  return { at: hh, cur, curOrders: curN, yday: y, ydayOrders: yN, avg7: s7 / 7, avg7Orders: n7 / 7 };
}

/** รายชั่วโมงของวันที่เลือก + เฉลี่ยต่อวันของ 7 / 30 วันก่อนหน้า + สะสม (วันนี้ตัดที่ชั่วโมงปัจจุบัน) */
export function hourlyStats<T extends O>(orders: readonly T[], day: string, valueOf: (o: T) => number, opts: { untilHour?: number | null } = {}) {
  const cur = Array.from({ length: 24 }, () => 0);
  const s7 = Array.from({ length: 24 }, () => 0);
  const s30 = Array.from({ length: 24 }, () => 0);
  const from7 = shiftYmd(day, -7), from30 = shiftYmd(day, -30);
  for (const o of orders) {
    const d = bkkYmd(o.ordered_at ?? null); if (!d || d < from30 || d > day) continue;
    const h = bkkHour(o.ordered_at ?? null); if (h == null) continue;
    const v = valueOf(o);
    if (d === day) cur[h] += v;
    else { s30[h] += v; if (d >= from7) s7[h] += v; }
  }
  const avg7 = s7.map((v) => v / 7), avg30 = s30.map((v) => v / 30);
  const until = opts.untilHour ?? 23;
  let a = 0, b = 0;
  const cumCur = cur.map((v, h) => { a += v; return h <= until ? a : null; });
  const cumAvg7 = avg7.map((v) => (b += v));
  return { day, cur, avg7, avg30, cumCur, cumAvg7 };
}

/** ยอดรายวันเดือน anchorYm (ถึง lastDay ถ้าเป็นเดือนปัจจุบัน) ซ้อนเดือนก่อนทั้งเดือน + % ช่วงวันเดียวกัน */
export function monthOverlay<T extends O>(orders: readonly T[], anchorYm: string, lastDay: number | null, valueOf: (o: T) => number) {
  const pym = prevYm(anchorYm);
  const curDays = lastDay ?? daysInMonth(anchorYm), prevDays = daysInMonth(pym);
  const cur = Array.from({ length: curDays }, (_, i) => ({ day: i + 1, sales: 0, orders: 0 }));
  const prev = Array.from({ length: prevDays }, (_, i) => ({ day: i + 1, sales: 0, orders: 0 }));
  for (const o of orders) {
    const d = bkkYmd(o.ordered_at ?? null); if (!d) continue;
    const ym = d.slice(0, 7), dd = +d.slice(8, 10);
    const arr = ym === anchorYm ? cur : ym === pym ? prev : null;
    const g = arr?.[dd - 1]; if (!g) continue;
    g.sales += valueOf(o); g.orders += 1;
  }
  const span = Math.min(curDays, prevDays);
  const curSpan = cur.slice(0, span).reduce((s, x) => s + x.sales, 0);
  const prevSpan = prev.slice(0, span).reduce((s, x) => s + x.sales, 0);
  return { ym: anchorYm, prevYm: pym, cur, prev, spanDays: span, growth: pctChange(curSpan, prevSpan) };
}

/** ยอด/ออเดอร์รายวันแยกช่องทาง (code) ตั้งแต่ from ถึง to */
export function platformDaily<T extends O & { platform_id: string | null }>(orders: readonly T[], from: string, to: string, codeOf: (platformId: string | null) => string, valueOf: (o: T) => number) {
  const days: { date: string; by: Record<string, { sales: number; orders: number }> }[] = [];
  const idx = new Map<string, number>();
  for (let d = from, i = 0; d <= to && i < 400; d = shiftYmd(d, 1), i++) { idx.set(d, days.length); days.push({ date: d, by: {} }); }
  const codes = new Set<string>();
  for (const o of orders) {
    const d = bkkYmd(o.ordered_at ?? null); if (!d) continue;
    const i = idx.get(d); if (i == null) continue;
    const c = codeOf(o.platform_id); codes.add(c);
    const g = days[i].by[c] ?? (days[i].by[c] = { sales: 0, orders: 0 });
    g.sales += valueOf(o); g.orders += 1;
  }
  return { from, to, codes: [...codes], days };
}

/** รวมรายวัน → รายสัปดาห์ (เริ่มวันจันทร์) — ใช้ฝั่งหน้าเว็บตอนสลับ "รายสัปดาห์" */
export function toWeekly(days: { date: string; by: Record<string, { sales: number; orders: number }> }[]) {
  const out: { date: string; by: Record<string, { sales: number; orders: number }> }[] = [];
  for (const d of days) {
    const dow = (new Date(`${d.date}T00:00:00Z`).getUTCDay() + 6) % 7;   // จันทร์ = 0
    const wk = shiftYmd(d.date, -dow);
    let g = out[out.length - 1];
    if (!g || g.date !== wk) { g = { date: wk, by: {} }; out.push(g); }
    for (const [c, v] of Object.entries(d.by)) { const t = g.by[c] ?? (g.by[c] = { sales: 0, orders: 0 }); t.sales += v.sales; t.orders += v.orders; }
  }
  return out;
}
