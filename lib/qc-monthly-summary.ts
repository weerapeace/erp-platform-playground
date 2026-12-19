/**
 * สรุปรายเดือน QC (เจ้าของเลือก 2026-12-19: แท็บ "สรุปรายเดือน" + หัวข้อ 1–10)
 *   ตัวคำนวณล้วน (ไม่แตะฐานข้อมูล · เทสต์ได้) — API /api/qc-warehouse/summary ดึงข้อมูลดิบแล้วส่งมาที่นี่
 *   หน้าจอ = app/master/qc-warehouse/summary.tsx · ใบพิมพ์ = lib/qc-monthly-print.ts + /print/qc-monthly
 *
 *   แหล่งข้อมูล (ประวัติจริง):
 *     ตรวจรับ  = audit qc.receive (good/bad) · ช่าง = ใบจ่ายงาน (mo_work_orders.assignee_name) · คนตรวจ = ผู้กด
 *     ของเสีย  = defect_logs (สาเหตุ · ช่าง · SKU)
 *     ซ่อม     = audit qc.repair (sub send / receive good+scrap / cancel)
 *     ส่งออก   = audit qc.ship (qty · mode · mo_no) · ทันนัด = เทียบวันนัดส่งลูกค้าของ MO (manufacturing_orders.due_date)
 */

export type QcRecv = { at: string; wo_id: string | null; worker: string | null; inspector: string | null; sku: string | null; sku_name: string | null; good: number; bad: number };
export type QcDefect = { at: string; worker: string | null; sku: string | null; qty: number; reason: string | null };
export type QcRepair = { at: string; sub: "send" | "receive" | "cancel"; qty: number; good: number; scrap: number; repair_by: string | null };
export type QcShip = { at: string; wo_id: string | null; qty: number; mode: "sell" | "sales_wh" | string; worker: string | null; sku: string | null; mo_no: string | null; due: string | null };

export type QcMonthInput = {
  month: string;                       // YYYY-MM
  receives: QcRecv[];
  defects: QcDefect[];
  repairs: QcRepair[];
  ships: QcShip[];
  /** วันที่ตรวจรับครั้งแรกของใบจ่ายงาน (ทุกเดือน) — ใช้คิดวันค้างใน QC ของที่ส่งออกเดือนนี้ */
  firstRecvAt: Record<string, string>;
  /** เดือนก่อน: ตรวจ/เสีย รวม */
  prev: { inspected: number; bad: number };
  /** 6 เดือนย้อนหลัง (รวมเดือนนี้) ราย ช่าง: ตรวจ/เสีย */
  trend: { month: string; worker: string; inspected: number; bad: number }[];
  /** ของที่ค้างใน QC ตอนนี้เกิน 7 วัน (ใบ) */
  staleNow: number;
};

export type QcWorkerRow = { name: string; inspected: number; good: number; bad: number; pct: number };
export type QcReasonRow = { reason: string; qty: number; topWorker: string | null };
export type QcSkuRow = { sku: string; name: string; inspected: number; bad: number; pct: number };
export type QcInspectorRow = { name: string; pieces: number; days: number; perDay: number };
export type QcLateRow = { mo_no: string; sku: string | null; due: string; shipped: string; daysLate: number };

export type QcMonthSummary = {
  month: string;
  totals: { inspected: number; good: number; bad: number; pct: number; prevPct: number | null; prevInspected: number; changePct: number | null };
  workers: QcWorkerRow[];
  reasons: QcReasonRow[];
  skus: QcSkuRow[];
  repair: { sent: number; fixed: number; scrapped: number; cancelled: number; byRepairer: { name: string; sent: number }[] };
  speed: { avgWaitDays: number | null; staleNow: number; inspectors: QcInspectorRow[] };
  ship: { total: number; toSell: number; toSalesWh: number; withDue: number; onTime: number; late: number; onTimePct: number | null; lateList: QcLateRow[] };
  daily: { day: string; good: number; bad: number }[];
  trend: { months: string[]; workers: { name: string; pcts: (number | null)[] }[] };
  empty: boolean;
};

const NONE = "ไม่ระบุ";
const pct = (bad: number, total: number) => (total > 0 ? Math.round((bad / total) * 1000) / 10 : 0);
/** วันที่ตามเวลาไทย (YYYY-MM-DD) */
export function bkkDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  return d.toISOString().slice(0, 10);
}
/** ช่วงเดือนแบบ ISO (เวลาไทย) — [start, end) */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1) - 7 * 3600_000).toISOString();
  const end = new Date(Date.UTC(y, m, 1) - 7 * 3600_000).toISOString();
  return { start, end };
}
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function isMonthKey(v: unknown): v is string { return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v); }

export function summarizeQcMonth(inp: QcMonthInput, opts: { worker?: string | null } = {}): QcMonthSummary {
  const w = opts.worker || null;
  const recv = w ? inp.receives.filter((r) => (r.worker || NONE) === w) : inp.receives;
  const defects = w ? inp.defects.filter((d) => (d.worker || NONE) === w) : inp.defects;
  const ships = w ? inp.ships.filter((s) => (s.worker || NONE) === w) : inp.ships;

  // 1 · ตัวเลขรวม
  const good = recv.reduce((s, r) => s + r.good, 0);
  const bad = recv.reduce((s, r) => s + r.bad, 0);
  const inspected = good + bad;
  const p = pct(bad, inspected);
  const prevPct = inp.prev.inspected > 0 ? pct(inp.prev.bad, inp.prev.inspected) : null;

  // 2 · รายช่าง (เรียงคน % เสียมากสุดก่อน)
  const byW = new Map<string, QcWorkerRow>();
  for (const r of recv) {
    const k = r.worker || NONE;
    const row = byW.get(k) ?? { name: k, inspected: 0, good: 0, bad: 0, pct: 0 };
    row.good += r.good; row.bad += r.bad; row.inspected += r.good + r.bad; byW.set(k, row);
  }
  const workers = [...byW.values()].map((x) => ({ ...x, pct: pct(x.bad, x.inspected) }))
    .sort((a, b) => b.pct - a.pct || b.bad - a.bad || a.name.localeCompare(b.name, "th"));

  // 4 · สาเหตุของเสีย + ช่างที่เจอบ่อย
  const byR = new Map<string, { qty: number; ws: Map<string, number> }>();
  for (const d of defects) {
    const k = (d.reason || "").trim() || NONE;
    const row = byR.get(k) ?? { qty: 0, ws: new Map() };
    row.qty += d.qty; const wk = d.worker || NONE; row.ws.set(wk, (row.ws.get(wk) ?? 0) + d.qty); byR.set(k, row);
  }
  const reasons = [...byR.entries()].map(([reason, v]) => {
    const top = [...v.ws.entries()].sort((a, b) => b[1] - a[1])[0];
    return { reason, qty: v.qty, topWorker: top ? top[0] : null };
  }).sort((a, b) => b.qty - a.qty);

  // 5 · สินค้าที่เสียบ่อย
  const byS = new Map<string, QcSkuRow>();
  for (const r of recv) {
    const k = r.sku || NONE;
    const row = byS.get(k) ?? { sku: k, name: r.sku_name || k, inspected: 0, bad: 0, pct: 0 };
    row.inspected += r.good + r.bad; row.bad += r.bad; byS.set(k, row);
  }
  const skus = [...byS.values()].filter((x) => x.bad > 0).map((x) => ({ ...x, pct: pct(x.bad, x.inspected) }))
    .sort((a, b) => b.pct - a.pct || b.bad - a.bad);

  // 6 · ซ่อม
  const repair = { sent: 0, fixed: 0, scrapped: 0, cancelled: 0, byRepairer: [] as { name: string; sent: number }[] };
  const byRep = new Map<string, number>();
  for (const r of w ? [] : inp.repairs) {
    if (r.sub === "send") { repair.sent += r.qty; const k = r.repair_by || NONE; byRep.set(k, (byRep.get(k) ?? 0) + Math.max(1, r.qty)); }
    else if (r.sub === "receive") { repair.fixed += r.good; repair.scrapped += r.scrap; }
    else repair.cancelled += r.qty;
  }
  repair.byRepairer = [...byRep.entries()].map(([name, sent]) => ({ name, sent })).sort((a, b) => b.sent - a.sent);

  // 7 · ความเร็ว: วันที่ของอยู่ใน QC (ตรวจรับครั้งแรก → ส่งออก) · คนตรวจ วันละกี่ชิ้น
  const waits: number[] = [];
  for (const s of ships) {
    const first = s.wo_id ? inp.firstRecvAt[s.wo_id] : undefined;
    if (!first) continue;
    const d = (new Date(s.at).getTime() - new Date(first).getTime()) / 86400_000;
    if (d >= 0) waits.push(d);
  }
  const avgWaitDays = waits.length ? Math.round((waits.reduce((a, b) => a + b, 0) / waits.length) * 10) / 10 : null;
  const byI = new Map<string, { pieces: number; days: Set<string> }>();
  for (const r of recv) {
    const k = r.inspector || NONE;
    const row = byI.get(k) ?? { pieces: 0, days: new Set() };
    row.pieces += r.good + r.bad; row.days.add(bkkDay(r.at)); byI.set(k, row);
  }
  const inspectors = [...byI.entries()].map(([name, v]) => ({ name, pieces: v.pieces, days: v.days.size, perDay: v.days.size ? Math.round(v.pieces / v.days.size) : 0 }))
    .sort((a, b) => b.pieces - a.pieces);

  // 8 · ส่งออก + ทันนัด
  const ship = { total: 0, toSell: 0, toSalesWh: 0, withDue: 0, onTime: 0, late: 0, onTimePct: null as number | null, lateList: [] as QcLateRow[] };
  const lateByMo = new Map<string, QcLateRow>();
  for (const s of ships) {
    ship.total += s.qty;
    if (s.mode === "sell") ship.toSell += s.qty; else ship.toSalesWh += s.qty;
    if (!s.due) continue;
    ship.withDue += 1;
    const shipped = bkkDay(s.at);
    if (shipped <= s.due) ship.onTime += 1;
    else {
      ship.late += 1;
      const daysLate = Math.round((Date.parse(shipped) - Date.parse(s.due)) / 86400_000);
      const k = s.mo_no || s.sku || String(ship.late);
      const cur = lateByMo.get(k);
      if (!cur || daysLate > cur.daysLate) lateByMo.set(k, { mo_no: s.mo_no || "—", sku: s.sku, due: s.due, shipped, daysLate });
    }
  }
  ship.onTimePct = ship.withDue ? Math.round((ship.onTime / ship.withDue) * 100) : null;
  ship.lateList = [...lateByMo.values()].sort((a, b) => b.daysLate - a.daysLate).slice(0, 20);

  // 9 · รายวันทั้งเดือน
  const [y, m] = inp.month.split("-").map(Number);
  const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const daily = Array.from({ length: daysIn }, (_, i) => ({ day: `${inp.month}-${String(i + 1).padStart(2, "0")}`, good: 0, bad: 0 }));
  for (const r of recv) { const i = Number(bkkDay(r.at).slice(8, 10)) - 1; if (daily[i] && bkkDay(r.at).startsWith(inp.month)) { daily[i].good += r.good; daily[i].bad += r.bad; } }

  // 10 · แนวโน้ม 6 เดือน รายช่าง (% เสีย)
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(inp.month, i - 5));
  const tw = new Map<string, Map<string, { i: number; b: number }>>();
  for (const t of inp.trend) {
    const k = t.worker || NONE; if (w && k !== w) continue;
    const mm = tw.get(k) ?? new Map(); const c = mm.get(t.month) ?? { i: 0, b: 0 };
    c.i += t.inspected; c.b += t.bad; mm.set(t.month, c); tw.set(k, mm);
  }
  const trendWorkers = [...tw.entries()].map(([name, mm]) => ({ name, pcts: months.map((mo) => { const c = mm.get(mo); return c && c.i > 0 ? pct(c.b, c.i) : null; }) }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));

  return {
    month: inp.month,
    totals: {
      inspected, good, bad, pct: p, prevPct, prevInspected: inp.prev.inspected,
      changePct: prevPct === null ? null : Math.round((p - prevPct) * 10) / 10,
    },
    workers, reasons, skus, repair,
    speed: { avgWaitDays, staleNow: inp.staleNow, inspectors },
    ship, daily, trend: { months, workers: trendWorkers },
    empty: inspected === 0 && defects.length === 0 && ships.length === 0 && inp.repairs.length === 0,
  };
}
