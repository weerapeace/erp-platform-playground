/**
 * "ใบที่น่ารวม" ของใบสั่งขาย — กติกาแบ่งกลุ่ม (pure · ใช้ใน GET /api/so-orders/tidy · เทสต์ lib/__tests__/so-merge-hints.test.ts)
 * เจ้าของเลือก 2026-12-11: ลูกค้า + สาขา + บริษัทเดียวกัน · ยังไม่ส่งของเลย · เปิดห่างกันไม่เกิน 30 วัน
 *   สาขา = customer_id (ลูกค้าแต่ละสาขาเป็นคนละรายในทะเบียนลูกค้าอยู่แล้ว)
 *   "ห่างไม่เกิน 30 วัน" = ไล่ต่อกันเป็นสาย: เรียงตามวันที่สั่ง ใบถัดไปห่างจากใบก่อนหน้า ≤ 30 วัน = กลุ่มเดียวกัน
 */
export const MERGE_HINT_DAYS = 30;

type OrderLike = { order_no?: unknown; order_date?: unknown; customer_id?: unknown; customer_name?: unknown; company_id?: unknown; company_code?: unknown };

/** key กลุ่ม: ลูกค้า(สาขา) + บริษัท */
export const mergeKey = (o: OrderLike): string => `${o.customer_id ?? o.customer_name ?? ""}|${o.company_id ?? o.company_code ?? ""}`;

const day = (v: unknown) => Date.parse(String(v ?? "").slice(0, 10) + "T00:00:00Z");

/** แบ่งใบของลูกค้าเดียวกันเป็นสาย (ใบที่ไม่มีวันที่ = อยู่ลำพัง) */
export function mergeWindows<T extends OrderLike>(list: T[], days = MERGE_HINT_DAYS): T[][] {
  const sorted = [...list].sort((a, b) => (day(a.order_date) || 0) - (day(b.order_date) || 0) || String(a.order_no ?? "").localeCompare(String(b.order_no ?? "")));
  const out: T[][] = [];
  for (const o of sorted) {
    const cur = out[out.length - 1];
    const prev = cur?.[cur.length - 1];
    const ok = cur && prev && !Number.isNaN(day(o.order_date)) && !Number.isNaN(day(prev.order_date))
      && (day(o.order_date) - day(prev.order_date)) / 86400000 <= days;
    if (ok) cur.push(o); else out.push([o]);
  }
  return out;
}

/** ทุกใบ → กลุ่มที่น่ารวม (≥ 2 ใบ) เรียงกลุ่มใหญ่ก่อน · ใบในกลุ่มเรียงตามเลขใบ (ใบแรก = ใบหลักตอนรวม) */
export function mergeHintGroups<T extends OrderLike>(orders: T[], days = MERGE_HINT_DAYS): T[][] {
  const byKey = new Map<string, T[]>();
  for (const o of orders) { const k = mergeKey(o); (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(o); }
  return [...byKey.values()].flatMap((g) => mergeWindows(g, days))
    .filter((g) => g.length >= 2)
    .map((g) => [...g].sort((a, b) => String(a.order_no ?? "").localeCompare(String(b.order_no ?? ""))))
    .sort((a, b) => b.length - a.length);
}
