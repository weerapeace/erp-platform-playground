/**
 * หลายรอบส่ง + โหมดเก็บเงิน ของใบสั่งขาย (so_orders) — กติกากลาง (สเปกข้อ 4-5 · เจ้าของเลือก 2026-12-09 รอบ 3)
 *   ใช้ทั้งฝั่ง API (/api/so-orders/[id]/rounds) และหน้าจอ (แผงรอบส่งในใบสั่งขาย) — คิดยอดคงเหลือที่เดียว
 *
 *   สถานะรอบ: ส่งแล้ว (shipped = เก็บจริง) · พร้อมส่ง / รอผลิต = คิดจากขั้นงานของรายการในรอบ (ทุกรายการ "ทำเสร็จ" ขึ้นไป = พร้อมส่ง)
 *             คนกดเปลี่ยนเองได้ (status_override) — ไม่ทับ "ส่งแล้ว"
 *   กันใส่เกิน: รวมทุกรอบ (ที่ยังไม่ลบ) ต่อรายการ ต้องไม่เกินจำนวนสั่ง
 *   สถานะรวม: ยังไม่ส่ง → ส่งบางส่วน → ส่งครบ (นับจากรอบที่ส่งแล้ว เทียบจำนวนสั่งทั้งใบ)
 *   กำหนดส่งใบ (ข้อเสนอ 4) = วันนัดของรอบที่ยังไม่ส่งที่ใกล้สุด
 *   โหมดเก็บเงิน: whole = สถานะชำระที่หัวใบ · per_round = ต่อรอบ
 */
export const ROUND_STATUS = {
  waiting: { label: "รอผลิต", tone: "neutral" },
  ready: { label: "พร้อมส่ง", tone: "warning" },
  shipped: { label: "ส่งแล้ว", tone: "success" },
} as const;
export type RoundStatus = keyof typeof ROUND_STATUS;

export const PAY_STATUS = {
  unbilled: { label: "ยังไม่วางบิล", tone: "danger" },
  billed: { label: "วางบิลแล้ว", tone: "accent" },
  paid: { label: "ชำระแล้ว", tone: "success" },
} as const;
export type PayStatus = keyof typeof PAY_STATUS;
export const isPayStatus = (v: unknown): v is PayStatus => typeof v === "string" && v in PAY_STATUS;

export const COLLECT_MODES = {
  whole: { label: "เก็บรวมทั้งใบ", hint: "วางบิล/เก็บเงินครั้งเดียวทั้งใบ" },
  per_round: { label: "เก็บแยกรอบ", hint: "แต่ละรอบมียอดและสถานะชำระของตัวเอง" },
} as const;
export type CollectMode = keyof typeof COLLECT_MODES;
export const isCollectMode = (v: unknown): v is CollectMode => v === "whole" || v === "per_round";

export type RoundLine = { so_line_id: string; qty: number };
export type Round = {
  id: string; round_no: number; due_date: string | null; note: string | null;
  shipped: boolean; shipped_at: string | null; invoice_so_id: string | null;
  status_override: "waiting" | "ready" | null; payment_status: PayStatus;
  lines: RoundLine[];
};
export type OrderLine = { id: string; sku: string | null; product_name: string; qty: number; unit_price: number;
  discount_type?: string | null; discount_value?: number | null; stage?: number | null };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** ยอดต่อรายการ: สั่ง / ลงรอบแล้ว (ไม่นับรอบ exceptRoundId) / ยังไม่ลงรอบ / ส่งแล้วตามรอบ */
export function lineAllocation(lines: OrderLine[], rounds: Round[], exceptRoundId?: string | null) {
  const planned = new Map<string, number>(), shipped = new Map<string, number>();
  for (const r of rounds) {
    if (r.id === exceptRoundId) continue;
    for (const l of r.lines) {
      planned.set(l.so_line_id, (planned.get(l.so_line_id) ?? 0) + l.qty);
      if (r.shipped) shipped.set(l.so_line_id, (shipped.get(l.so_line_id) ?? 0) + l.qty);
    }
  }
  return lines.map((l) => {
    const p = r2(planned.get(l.id) ?? 0);
    return { line: l, ordered: l.qty, planned: p, left: r2(Math.max(0, l.qty - p)), shipped: r2(shipped.get(l.id) ?? 0) };
  });
}

/** ตรวจรอบใหม่/ที่แก้: จำนวน > 0 · รายการมีอยู่จริง · รวมทุกรอบไม่เกินจำนวนสั่ง → ข้อความภาษาคน หรือ null */
export function roundLinesError(lines: OrderLine[], rounds: Round[], roundId: string | null, next: RoundLine[]): string | null {
  if (!next.length) return "ใส่อย่างน้อย 1 รายการในรอบ";
  const alloc = new Map(lineAllocation(lines, rounds, roundId).map((a) => [a.line.id, a]));
  const seen = new Set<string>();
  for (const l of next) {
    const a = alloc.get(l.so_line_id);
    if (!a) return "มีรายการที่ไม่อยู่ในใบสั่งขายนี้แล้ว — ปิดแล้วเปิดใบใหม่";
    if (seen.has(l.so_line_id)) return `${a.line.sku ?? a.line.product_name} ใส่ซ้ำในรอบเดียวกัน`;
    seen.add(l.so_line_id);
    if (!(l.qty > 0)) return `${a.line.sku ?? a.line.product_name}: จำนวนต้องมากกว่า 0`;
    if (l.qty > a.left + 1e-9) return `${a.line.sku ?? a.line.product_name}: ใส่ได้อีกไม่เกิน ${a.left.toLocaleString("th-TH")} (สั่ง ${a.ordered.toLocaleString("th-TH")} · อยู่รอบอื่นแล้ว ${a.planned.toLocaleString("th-TH")})`;
  }
  return null;
}

/** สถานะรอบที่โชว์: ส่งแล้ว > คนกดเอง > คิดจากขั้นงาน (ทุกรายการขั้น ≥ 3 "ทำเสร็จ รอส่ง" = พร้อมส่ง) */
export function roundStatus(r: Round, lines: OrderLine[]): RoundStatus {
  if (r.shipped) return "shipped";
  if (r.status_override) return r.status_override;
  const byId = new Map(lines.map((l) => [l.id, l]));
  const stages = r.lines.map((l) => byId.get(l.so_line_id)?.stage ?? 0);
  return stages.length && stages.every((s) => (s ?? 0) >= 3) ? "ready" : "waiting";
}

/** สถานะรวมจากรอบที่ส่งแล้ว: none / partial / full */
export function orderShipState(lines: OrderLine[], rounds: Round[]): "none" | "partial" | "full" {
  const ordered = lines.reduce((s, l) => s + l.qty, 0);
  const shipped = rounds.filter((r) => r.shipped).reduce((s, r) => s + r.lines.reduce((t, l) => t + l.qty, 0), 0);
  if (shipped <= 0) return "none";
  return shipped + 1e-9 >= ordered ? "full" : "partial";
}

/** วันนัดของรอบที่ยังไม่ส่งที่ใกล้สุด (null = ไม่มี) */
export function nearestDue(rounds: Round[]): string | null {
  const d = rounds.filter((r) => !r.shipped && r.due_date).map((r) => r.due_date as string).sort();
  return d[0] ?? null;
}

/** ยอดเงินของรอบ (ก่อน VAT · ส่วนลดบรรทัดคิดตามสัดส่วน) — ใช้โชว์ตอนเก็บแยกรอบ */
export function roundAmount(r: Round, lines: OrderLine[]): number {
  const byId = new Map(lines.map((l) => [l.id, l]));
  let sum = 0;
  for (const rl of r.lines) {
    const l = byId.get(rl.so_line_id); if (!l || !l.qty) continue;
    const gross = l.qty * (Number(l.unit_price) || 0);
    const v = Number(l.discount_value) || 0;
    const net = gross - (l.discount_type === "percent" ? gross * v / 100 : v);
    sum += net * (rl.qty / l.qty);
  }
  return r2(sum);
}

/** ข้อเสนอ 3: แบ่งที่ยังไม่ลงรอบออกเป็น n รอบเท่า ๆ กัน (เศษไปรอบท้าย) · ห่างกัน gapDays วัน เริ่ม startDate */
export function splitEvenly(lines: OrderLine[], rounds: Round[], n: number, startDate: string | null, gapDays: number) {
  const count = Math.max(1, Math.min(20, Math.floor(n)));
  const alloc = lineAllocation(lines, rounds).filter((a) => a.left > 0);
  const out: { due_date: string | null; lines: RoundLine[] }[] = [];
  for (let i = 0; i < count; i++) {
    const due = startDate ? addDays(startDate, i * gapDays) : null;
    const ls: RoundLine[] = [];
    for (const a of alloc) {
      const base = Math.floor(a.left / count);
      const qty = i === count - 1 ? r2(a.left - base * (count - 1)) : base;
      if (qty > 0) ls.push({ so_line_id: a.line.id, qty });
    }
    if (ls.length) out.push({ due_date: due, lines: ls });
  }
  return out;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}
