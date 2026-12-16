/**
 * รอบนับชั้น (ผังคลัง 3D โหมดดูของ · เจ้าของเลือก 2026-12-16 แบบ B + ข้อเสนอ 1-5) — กติกา pure ใช้ทั้ง API, ป๊อป และเทสต์
 *   รอบนับชั้น = "ตัวครอบ" รอบนับของโซน (ระบบนับเดิม lib/stock-count-round · ส่วนนับ lib/stock-count-parts) ไม่ใช่ระบบนับที่สอง
 *   แบบ B: นับครบทุกช่องของชั้นนี้ → ปรับยอดได้เลย (ไม่ต้องรอช่องของโซนเดียวกันที่อยู่ชั้นอื่น · ถ้ามี ต้องพิมพ์ยืนยัน)
 *
 *   splitAssignments   แบ่งที่เก็บของชั้นให้คนนับหลายคน (เรียงตามผัง · ช่วงติดกัน · จำนวนใกล้เคียงกัน)
 *   floorProgress      ความคืบหน้าของชั้น: ช่อง/ที่เก็บ ที่นับแล้ว · ข้าม · เหลือ · ต่อคนนับ
 *   zoneFloorSplit     ช่องของโซนที่อยู่ชั้นนี้ vs ชั้นอื่น (แบบ B: ชั้นอื่นที่ยังไม่ครบ = เสี่ยง ต้องพิมพ์ยืนยัน)
 *   movedAfterCount    สินค้าที่มีการเคลื่อนไหวสต๊อกในโซนหลังนับช่องในชั้นนี้ไปแล้ว (ข้อเสนอ 3 · เตือนเท่านั้น)
 *   floorRoundNo       เลขรอบ เช่น "FC-2F-003"
 */
import { binProgress, type RoundLine, type SkippedBin } from "./stock-count-round";

export type FloorAssignment = { by: string | null; by_name: string | null; holders: string[] };
export type FloorRoundLink = { count_id: string; count_no: string | null; warehouse_id: string; part_ids: string[] };
export type FloorCountRow = {
  id: string; floor_id: string; round_no: string | null; status: "counting" | "applied" | "cancelled";
  started_at: string; started_by: string | null; started_by_name: string | null;
  rounds: FloorRoundLink[]; assignments: FloorAssignment[];
  done_at: string | null; applied_at: string | null; applied_by: string | null; apply_result: unknown;
  cancelled_at: string | null; cancelled_by: string | null; cancel_reason: string | null;
};
export type HolderBins = { id: string; code: string; bins: string[] };

/** แบ่งที่เก็บ (เรียงตามผังแล้ว) ให้คนนับ n คน เป็นช่วงติดกัน · ไม่มีคนนับ = 1 กลุ่ม "ใครก็ได้" */
export function splitAssignments(holderIds: string[], counters: { by: string | null; by_name: string | null }[]): FloorAssignment[] {
  const who = counters.filter((c) => c.by || c.by_name);
  if (!who.length) return holderIds.length ? [{ by: null, by_name: null, holders: [...holderIds] }] : [];
  const n = Math.min(who.length, holderIds.length);
  const out: FloorAssignment[] = [];
  let i = 0;
  for (let k = 0; k < n; k++) {
    const size = Math.floor(holderIds.length / n) + (k < holderIds.length % n ? 1 : 0);
    out.push({ by: who[k].by, by_name: who[k].by_name, holders: holderIds.slice(i, i + size) });
    i += size;
  }
  return out;
}

const up = (s: string) => s.toUpperCase();

/** ความคืบหน้าชั้น (ช่องของชั้นทั้งหมด · บรรทัดนับของรอบโซนที่ผูก · ช่องที่ข้ามในรอบเหล่านั้น) */
export function floorProgress(holders: HolderBins[], lines: RoundLine[], skipped: SkippedBin[], assignments: FloorAssignment[] = []) {
  const all = holders.flatMap((h) => h.bins);
  const p = binProgress(all, lines, skipped);
  const left = new Set(p.remaining.map(up));
  const holderDone = (h: HolderBins) => h.bins.length > 0 && h.bins.every((b) => !left.has(up(b)));
  const doneHolders = holders.filter(holderDone).map((h) => h.id);
  const touched = new Set(lines.filter((l) => l.location_code && l.counted_at).map((l) => up(l.location_code!)));
  const startedHolders = holders.filter((h) => !holderDone(h) && h.bins.some((b) => touched.has(up(b)))).map((h) => h.id);
  const byId = new Map(holders.map((h) => [h.id, h]));
  const people = assignments.map((a) => {
    const hs = a.holders.map((id) => byId.get(id)).filter(Boolean) as HolderBins[];
    const done = hs.filter(holderDone);
    const next = hs.find((h) => !holderDone(h)) ?? null;
    const last = lines.filter((l) => l.counted_at && l.location_code && hs.some((h) => h.bins.some((b) => up(b) === up(l.location_code!))))
      .sort((x, y) => Date.parse(y.counted_at!) - Date.parse(x.counted_at!))[0] ?? null;
    return { by: a.by, by_name: a.by_name, codes: hs.map((h) => h.code), total: hs.length, done: done.length, next: next?.code ?? null,
      last_at: last?.counted_at ?? null, last_by: last?.counted_by ?? null };
  });
  const pct = p.total ? Math.round(((p.counted + p.skipped) / p.total) * 100) : 0;
  return {
    bins_total: p.total, bins_counted: p.counted, bins_skipped: p.skipped, remaining: p.remaining, complete: p.total > 0 && p.complete,
    holders_total: holders.length, holders_done: doneHolders.length, done_holders: doneHolders, started_holders: startedHolders, pct, people,
  };
}

/** ช่องของโซน: อยู่ชั้นนี้ (ขึ้นต้น prefix) / อยู่ชั้นอื่น */
export function zoneFloorSplit(zoneBins: string[], floorPrefix: string) {
  const pre = up(floorPrefix);
  const onFloor = zoneBins.filter((b) => up(b).startsWith(pre));
  const elsewhere = zoneBins.filter((b) => !up(b).startsWith(pre));
  return { onFloor, elsewhere };
}

export type StockMove = { product_id: string | null; product_sku: string | null; movement_type: string | null; qty: number; created_at: string; reference_label?: string | null; reference_type?: string | null };

/** สินค้าที่นับในชั้นนี้ไปแล้ว แต่มีการเคลื่อนไหวสต๊อกในโซนหลังเวลานับ (ไม่นับรายการปรับจากรอบนับเอง) → ควรนับซ้ำ */
export function movedAfterCount(lines: RoundLine[], moves: StockMove[]) {
  const lastCount = new Map<string, { at: number; sku: string; codes: Set<string> }>();
  for (const l of lines) {
    if (!l.product_id || !l.counted_at) continue;
    const t = Date.parse(l.counted_at);
    const cur = lastCount.get(l.product_id) ?? { at: 0, sku: l.product_sku ?? "—", codes: new Set<string>() };
    cur.at = Math.max(cur.at, t);
    if (l.location_code) cur.codes.add(l.location_code);
    lastCount.set(l.product_id, cur);
  }
  const out = new Map<string, { product_id: string; sku: string; moves: number; qty: number; last_at: string; codes: string[] }>();
  for (const m of moves) {
    if (!m.product_id || m.reference_type === "stock_count") continue;
    const c = lastCount.get(m.product_id);
    if (!c || Date.parse(m.created_at) <= c.at) continue;
    const cur = out.get(m.product_id) ?? { product_id: m.product_id, sku: c.sku, moves: 0, qty: 0, last_at: m.created_at, codes: [...c.codes] };
    cur.moves += 1; cur.qty += Number(m.qty) || 0;
    if (Date.parse(m.created_at) > Date.parse(cur.last_at)) cur.last_at = m.created_at;
    out.set(m.product_id, cur);
  }
  return [...out.values()].sort((a, b) => Date.parse(b.last_at) - Date.parse(a.last_at));
}

/** เลขรอบนับชั้น: FC-<ชั้น>-<ลำดับ 3 หลัก> */
export function floorRoundNo(floorName: string, prevCount: number): string {
  const f = floorName.trim().toUpperCase().replace(/[^A-Z0-9ก-๙]+/g, "") || "F";
  return `FC-${f}-${String(prevCount + 1).padStart(3, "0")}`;
}
