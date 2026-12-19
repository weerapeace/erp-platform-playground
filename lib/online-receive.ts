/**
 * กติกาหน้า "รับสินค้าเข้า (ออนไลน์)" — /master/online-receive · API /api/online-stock/receive
 *   เจ้าของสั่ง 2026-12-19: เฉพาะแบรนด์ Louis Montini + Pixie Dustie (ฝั่ง IG ยังไม่ทำ)
 *   ทางหลัก = ตามใบสั่งงาน (ผ่าน QC → คลังสินค้าสำเร็จ WH-FG → โอนเข้าคลังออนไลน์) · ทางรอง = ตามใบสั่งซื้อ · โอนของค้างใน WH-FG
 *   ไม่มีระบบสต๊อกตัวที่ 2: โอน = transferStock (lib/stock-adjust-server) · รับใบสั่งซื้อ = /api/purchasing/receive
 */

/** ชื่อแบรนด์ตามตาราง brands (เจ้าของพูด "Pixie Tutty" = Pixie Dustie) */
export const ONLINE_RECEIVE_BRANDS = ["Louis Montini", "Pixie Dustie"] as const;

/** qc_pending = ช่างส่งคืนแล้วแต่ QC ยังไม่รับเข้า (รวมทุกใบจ่าย: received_qty − qc_pulled_qty) */
export type OnlineReceiveMoCounts = { ordered: number; qc_good: number; online_in: number; fg_available: number; qc_pending?: number };

/** รับเข้าออนไลน์ได้อีกกี่ชิ้นจากใบสั่งงานนี้ = ผ่าน QC แล้วแต่ยังไม่เข้าออนไลน์ และไม่เกินที่มีจริงใน WH-FG */
export function onlineReceiveMoReady(r: OnlineReceiveMoCounts): number {
  const pending = Math.max(0, Math.floor(r.qc_good) - Math.floor(r.online_in));
  return Math.max(0, Math.min(pending, Math.floor(r.fg_available)));
}

/**
 * กลุ่มบนหน้า (ใบเดียวอยู่ได้หลายกลุ่ม เช่น ส่วนหนึ่งพร้อมรับ อีกส่วนรอ QC):
 *   ready = ผ่าน QC แล้ว รอเข้าออนไลน์ · qc_pending = ช่างส่งคืนแล้ว รอ QC รับ (รับ + ผ่าน QC ที่หน้านี้ได้ · เจ้าของสั่ง 2026-12-19)
 *   with_worker = ยังอยู่กับช่าง/ยังไม่ผลิต · done = เข้าออนไลน์ครบแล้ว
 */
export type OnlineReceiveMoState = "ready" | "qc_pending" | "with_worker" | "done";
export function onlineReceiveMoInState(r: OnlineReceiveMoCounts, st: OnlineReceiveMoState): boolean {
  const ready = onlineReceiveMoReady(r) > 0, qc = Math.floor(r.qc_pending ?? 0) > 0, done = r.ordered > 0 && r.online_in >= r.ordered;
  if (st === "ready") return ready;
  if (st === "qc_pending") return qc;
  if (st === "done") return done && !ready && !qc;
  return !ready && !qc && !done;
}
/** กลุ่มหลักของใบ (ป้ายบนแถว) */
export function onlineReceiveMoState(r: OnlineReceiveMoCounts): OnlineReceiveMoState {
  return (["ready", "qc_pending", "done"] as const).find((s) => onlineReceiveMoInState(r, s)) ?? "with_worker";
}

export type QcSlip = { wo_id: string; remaining: number };
export type QcBad = { reason: string; qty: number };
/**
 * แบ่งของดี/ของเสียที่รับ ลงใบจ่ายงานของใบสั่งงาน (ใบเก่าก่อน · ไม่เกินที่ช่างส่งคืนแต่ละใบ)
 * คืน null ถ้ารวมเกินที่รอ QC ทั้งหมด
 */
export function allocateQcSlips(slips: QcSlip[], good: number, bad: QcBad[]): { wo_id: string; good: number; bad: QcBad[] }[] | null {
  const g0 = Math.max(0, Math.floor(good));
  const badQ = bad.map((b) => ({ reason: b.reason, qty: Math.max(0, Math.floor(b.qty)) })).filter((b) => b.qty > 0);
  const total = slips.reduce((s, x) => s + Math.max(0, Math.floor(x.remaining)), 0);
  if (g0 + badQ.reduce((s, b) => s + b.qty, 0) > total) return null;
  let g = g0; const out: { wo_id: string; good: number; bad: QcBad[] }[] = [];
  for (const sl of slips) {
    let room = Math.max(0, Math.floor(sl.remaining));
    const takeG = Math.min(g, room); g -= takeG; room -= takeG;
    const bs: QcBad[] = [];
    for (const b of badQ) { if (!room) break; const t = Math.min(b.qty, room); if (t) { bs.push({ reason: b.reason, qty: t }); b.qty -= t; room -= t; } }
    if (takeG || bs.length) out.push({ wo_id: sl.wo_id, good: takeG, bad: bs });
  }
  return out;
}

/** จับคู่ข้อความที่สแกน/พิมพ์ กับรหัสสินค้า หรือเลขใบ (ไม่สนตัวพิมพ์ · ตรงเป๊ะก่อน แล้วค่อยขึ้นต้นด้วย) */
export function matchScan<T>(rows: T[], text: string, keys: (r: T) => (string | null | undefined)[]): T | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  const exact = rows.find((r) => keys(r).some((k) => (k ?? "").toLowerCase() === q));
  if (exact) return exact;
  return rows.find((r) => keys(r).some((k) => !!k && k.toLowerCase().startsWith(q))) ?? null;
}

/** จำนวนในตะกร้า: ปัดเป็นจำนวนเต็ม 0..max */
export function clampQty(v: unknown, max: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, Math.max(0, Math.floor(max)));
}
