/**
 * ปฏิทินงานผลิต (แดชบอร์ดผลิต) — กติกาล้วน ไม่แตะ DB · เจ้าของเลือก 2026-12-10 (รอบ 3)
 *   4 ชนิด: so ส่งลูกค้า · mo ใบผลิตต้องเสร็จ · wo ช่างต้องส่งงานคืน · overdue เลยกำหนด (งานที่วันผ่านไปแล้วและยังไม่เสร็จ — แทนชนิดเดิม)
 *   so  = บรรทัดใบสั่งขายที่ยืนยันแล้ว ยังส่งไม่ครบ · วัน = วันของบรรทัด → วันหัวใบ (lib/so-due effectiveLineDue)
 *   mo  = ใบสั่งผลิตที่ยังเปิด · วัน = internal_due_date (ต้องเสร็จภายใน) → due_date (นัดลูกค้า)
 *   wo  = ใบจ่ายงานสถานะ dispatched · วัน = due_date
 *   ไม่มีวัน = ถาด "ยังไม่มีวัน" (ลากลงวัน = ตั้งวัน)
 * ใช้ที่: /api/mo/prod-calendar · app/master/production-home/prod-calendar.tsx · lib/prod-calendar-print.ts
 */
import { effectiveLineDue } from "@/lib/so-due";
import { MO_CLOSED_STATUSES } from "@/lib/mo-workflow";

export type CalKind = "so" | "mo" | "wo" | "overdue";
export const CAL_KINDS: CalKind[] = ["so", "mo", "wo", "overdue"];
export const CAL_KIND_COLOR: Record<CalKind, string> = { so: "#0891b2", mo: "#7c3aed", wo: "#d97706", overdue: "#dc2626" };
export function calKindLabel(k: CalKind, t: (th: string, en: string) => string): string {
  return k === "so" ? t("ส่งลูกค้า", "Customer delivery")
    : k === "mo" ? t("ใบผลิตต้องเสร็จ", "Production due")
    : k === "wo" ? t("ช่างต้องส่งงานคืน", "Worker return due")
    : t("เลยกำหนด", "Overdue");
}

export type ProdEvent = {
  /** ไม่ซ้ำ: so:<line id> / mo:<id> / wo:<id> */
  key: string;
  base: Exclude<CalKind, "overdue">;
  /** id ที่ใช้ตั้งวัน/เปิดใบ: so = order id · mo = mo id · wo = work order id */
  ref_id: string;
  /** so: line id (ตั้งวันรายบรรทัด) */
  line_id?: string;
  no: string; sku: string; name: string; qty: number;
  /** ลูกค้า (so) · ช่าง/แผนก (wo) · แบรนด์/ใบขาย (mo) */
  who: string;
  status: string;
  date: string | null;
  /** ค่าวันในช่องที่ตั้งได้จริง (so = วันของบรรทัด · mo = internal_due_date · wo = due_date) — ไว้ย้อนกลับ */
  own_date: string | null;
  overdue: boolean;
  /** so = ส่งแล้ว · wo = ส่งคืนแล้ว · mo = null */
  done?: number | null;
  /** เลขใบสั่งผลิต (wo/mo) */
  mo_no?: string | null;
  mo_id?: string | null;
  image_url?: string | null;
};
export const eventKind = (e: Pick<ProdEvent, "base" | "overdue">): CalKind => (e.overdue ? "overdue" : e.base);

type Row = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "");
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const ymd = (v: unknown) => (v ? s(v).slice(0, 10) : null);

export function buildProdEvents(input: {
  orders: Row[]; lines: Row[];
  /** ส่งแล้วต่อบรรทัด (line id → qty) */
  shippedByLine?: Map<string, number>;
  mos: Row[]; wos: Row[]; today: string;
}): ProdEvent[] {
  const { today } = input;
  const out: ProdEvent[] = [];
  const orderById = new Map(input.orders.map((o) => [s(o.id), o]));
  for (const l of input.lines) {
    const o = orderById.get(s(l.order_id));
    if (!o || s(o.status) !== "confirmed") continue;
    const qty = n(l.qty);
    if (qty > 0 && (input.shippedByLine?.get(s(l.id)) ?? 0) >= qty - 1e-4) continue;
    const date = effectiveLineDue(ymd(l.due_date), ymd(o.due_date));
    out.push({
      key: `so:${s(l.id)}`, base: "so", ref_id: s(o.id), line_id: s(l.id), no: s(o.order_no), sku: s(l.sku), name: s(l.product_name),
      qty, who: s(o.customer_name), status: s(o.status), date, own_date: ymd(l.due_date), done: input.shippedByLine?.get(s(l.id)) ?? 0, overdue: !!date && date < today, mo_no: (l.mo_no as string) ?? null, mo_id: (l.mo_id as string) ?? null,
    });
  }
  for (const m of input.mos) {
    if (m.is_active === false || MO_CLOSED_STATUSES.includes(s(m.status) as (typeof MO_CLOSED_STATUSES)[number])) continue;
    const date = ymd(m.internal_due_date) ?? ymd(m.due_date);
    out.push({
      key: `mo:${s(m.id)}`, base: "mo", ref_id: s(m.id), no: s(m.mo_no), sku: s(m.product_sku), name: s(m.product_name), qty: n(m.qty),
      who: s(m.brand_name ?? ""), status: s(m.status), date, own_date: ymd(m.internal_due_date), overdue: !!date && date < today, mo_no: s(m.mo_no), mo_id: s(m.id),
    });
  }
  for (const w of input.wos) {
    if (w.is_active === false || s(w.status) !== "dispatched") continue;
    const date = ymd(w.due_date);
    out.push({
      key: `wo:${s(w.id)}`, base: "wo", ref_id: s(w.id), no: s(w.wo_no) || s(w.mo_no), sku: s(w.product_sku), name: s(w.product_name), qty: n(w.qty),
      who: s(w.assignee_name) || s(w.department_name), status: s(w.status), date, own_date: date, done: n(w.received_qty), overdue: !!date && date < today, mo_no: s(w.mo_no), mo_id: null,
    });
  }
  return out;
}

/** นับงานต่อวัน (เฉพาะชนิดที่เลือก) + วันนั้นมีเลยกำหนดไหม — ใช้ทั้งปฏิทิน JPEG และหน้า PDF */
export function countByDay(events: ProdEvent[], kinds: Set<CalKind>): Map<string, { n: number; overdue: boolean; byKind: Record<CalKind, number> }> {
  const m = new Map<string, { n: number; overdue: boolean; byKind: Record<CalKind, number> }>();
  for (const e of events) {
    if (!e.date || !kinds.has(eventKind(e))) continue;
    const c = m.get(e.date) ?? { n: 0, overdue: false, byKind: { so: 0, mo: 0, wo: 0, overdue: 0 } };
    c.n += 1; c.byKind[eventKind(e)] += 1; if (e.overdue) c.overdue = true;
    m.set(e.date, c);
  }
  return m;
}

/** 42 ช่องของเดือน (เริ่มวันจันทร์) — YYYY-MM-DD · ใช้วาดตารางเดือนในใบพิมพ์/รูป */
export function monthCells(ym: string, weekStart: 0 | 1 = 1): string[] {
  const [y, m] = [+ym.slice(0, 4), +ym.slice(5, 7)];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(Date.UTC(y, m - 1, 1 - lead + i)).toISOString().slice(0, 10));
}

export const PROD_CAL_DRAG = "application/x-prod-cal";
