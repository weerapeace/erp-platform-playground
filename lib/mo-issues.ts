/**
 * ของกลาง: "ใบสั่งผลิตไม่เรียบร้อย" — แบ่งกองปัญหา (pure · ไม่แตะ DB) · ใช้ที่ API /api/mo/issues-board + แผง "ไม่เรียบร้อย" บนแดชบอร์ดผลิต
 *   เจ้าของเลือกจาก widget 2026-12-10 (ข้อ 1,2,3,5,6,7,8 · ไม่เอา "ไม่มีวันกำหนดส่ง")
 *
 * ดูเฉพาะใบที่ยังเปิด (is_active ไม่ใช่ false · status ไม่ใช่ done/cancelled) — ใบที่ปิด/ยกเลิกแล้วไม่ใช่เรื่องไม่เรียบร้อย
 * 1 ใบอยู่ได้หลายกอง (เช่น ไม่มีสูตร + เลยกำหนด) · "ไม่ต้องเตือน" ทีละกอง (คีย์ iss:<กอง>:mo:<id>)
 *   nobom     ไม่มีสูตรผลิต (bom_code ว่าง)
 *   overdue   เลยกำหนดส่ง (due_date < วันนี้)
 *   dup       เปิดซ้ำ: SKU เดียวกันมีใบเปิดค้าง ≥ 2 ใบ
 *   stale_full / stale_part / stale_none  ค้างเกิน N เดือน (อายุจาก order_date ถ้ามี ไม่งั้น created_at) แยกตามยอดผูกใบขาย mo_sales_links
 * กองเทียบใบสั่งขาย (noso/nomo/qty/nobrand/broken) มาจาก lib/mo-so-match — ไม่คิดซ้ำที่นี่ (ข้อ 8 รวมเข้ากล่องเดียว)
 * ⚠️ ไม่ใช้ finished_received / good_qty ตัดสินว่าเสร็จ — ไม่มีใครกรอก (2026-12-10 ทุกใบ false/0)
 */
import { MO_CLOSED_STATUSES } from "@/lib/mo-workflow";
import { MO_QTY_EPS } from "@/lib/mo-status";
import type { MatchPile } from "@/lib/mo-so-match";

export type IssuePile = "nobom" | "overdue" | "dup" | "stale_full" | "stale_part" | "stale_none";
export const ISSUE_PILES: IssuePile[] = ["overdue", "nobom", "dup", "stale_full", "stale_part", "stale_none"];
/** กองเทียบใบสั่งขายที่นับเป็นไม่เรียบร้อย */
export const SO_ISSUE_PILES: MatchPile[] = ["noso", "nomo", "qty", "nobrand", "broken"];
export type AnyIssuePile = IssuePile | `so_${string}`;

export type IssueSettings = { months: number; off: string[] };
export const ISSUE_SETTINGS_KEY = "admin_mo_issues";
export const DEFAULT_ISSUE_SETTINGS: IssueSettings = { months: 4, off: [] };

export function parseIssueSettings(raw: unknown): IssueSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as { months?: unknown; off?: unknown };
  const m = Number(o.months);
  return {
    months: Number.isFinite(m) && m >= 1 && m <= 36 ? Math.round(m) : DEFAULT_ISSUE_SETTINGS.months,
    off: Array.isArray(o.off) ? o.off.filter((x): x is string => typeof x === "string").slice(0, 30) : [],
  };
}

export function issuePileLabel(p: string, t: (th: string, en: string) => string): string {
  switch (p) {
    case "overdue": return t("เลยกำหนดส่ง", "Past due date");
    case "nobom": return t("ไม่มีสูตรผลิต", "No BOM");
    case "dup": return t("เปิดซ้ำ (SKU เดียวกันหลายใบ)", "Duplicate open orders");
    case "stale_full": return t("ค้างนาน · ขายครบแล้วแต่ยังไม่ปิด", "Old · fully sold, not closed");
    case "stale_part": return t("ค้างนาน · ขายบางส่วน", "Old · partly sold");
    case "stale_none": return t("ค้างนาน · ยังไม่ผูกใบขายเลย", "Old · nothing sold");
    case "so_noso": return t("งานลูกค้าไม่มีใบสั่งขาย", "Customer job without sales order");
    case "so_nomo": return t("ใบสั่งขายไม่มีใบสั่งผลิต", "Sales order without production order");
    case "so_qty": return t("จำนวนไม่ตรงใบสั่งขาย", "Qty differs from sales order");
    case "so_nobrand": return t("ไม่มีแบรนด์", "No brand");
    case "so_broken": return t("ผูกใบสั่งขายผิด", "Broken sales link");
    default: return p;
  }
}

export const issueKey = (pile: IssuePile, moId: string) => `iss:${pile}:mo:${moId}`;

export type IssueMoIn = {
  id: string; mo_no: string | null; product_sku: string | null; product_name: string | null;
  qty: number | null; status: string | null; is_active?: boolean | null;
  bom_code: string | null; due_date: string | null; order_date: string | null; created_at: string | null;
};
export type IssueWoFacts = { dispatched: number; received: number; open: number };

export type IssueItem = {
  key: string; pile: IssuePile; mo_id: string; mo_no: string; sku: string; name: string;
  status: string; qty: number; sold: number; due_date: string | null; age_days: number;
  dispatched: number; received: number; open_wo: number;
  /** รูปปก SKU (lib/sku-cover · API เติมให้) */
  image_url?: string | null;
  /** กอง dup: เลขใบอื่นที่ SKU เดียวกัน */
  dup_with?: string[];
  ignored?: { reason: string | null; by: string | null; at: string | null };
};

const ymd = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : null);
const dayNo = (s: string) => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
/** วันก่อน today ไป N เดือน (YYYY-MM-DD) — วันที่เกินสิ้นเดือนปัดลงวันสุดท้าย */
export function monthsAgoYmd(today: string, months: number): string {
  let y = +today.slice(0, 4), m = +today.slice(5, 7) - months;
  while (m < 1) { m += 12; y -= 1; }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const d = Math.min(+today.slice(8, 10), last);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
const normSku = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();

export function isOpenMo(m: Pick<IssueMoIn, "status" | "is_active">): boolean {
  return m.is_active !== false && !MO_CLOSED_STATUSES.includes(String(m.status ?? "") as (typeof MO_CLOSED_STATUSES)[number]);
}

export function classifyMoIssues(input: {
  mos: IssueMoIn[];
  /** ยอดผูกใบขาย (mo_sales_links ไม่นับที่ถอด) ต่อ mo id */
  soldByMo: Map<string, number>;
  woByMoNo: Map<string, IssueWoFacts>;
  ignores: Map<string, { reason: string | null; by: string | null; at: string | null }>;
  settings: IssueSettings;
  today: string; // YYYY-MM-DD เวลาไทย
}): { items: IssueItem[]; counts: Record<IssuePile, number>; ignoredCounts: Record<IssuePile, number> } {
  const { mos, soldByMo, woByMoNo, ignores, settings, today } = input;
  const open = mos.filter(isOpenMo);
  const cutoff = monthsAgoYmd(today, settings.months);
  const bySku = new Map<string, IssueMoIn[]>();
  for (const m of open) { const k = normSku(m.product_sku); if (k) bySku.set(k, [...(bySku.get(k) ?? []), m]); }

  const items: IssueItem[] = [];
  const counts = Object.fromEntries(ISSUE_PILES.map((p) => [p, 0])) as Record<IssuePile, number>;
  const ignoredCounts = { ...counts };
  const push = (pile: IssuePile, m: IssueMoIn, extra?: Partial<IssueItem>) => {
    if (settings.off.includes(pile)) return;
    const key = issueKey(pile, m.id);
    const w = woByMoNo.get(String(m.mo_no ?? "")) ?? { dispatched: 0, received: 0, open: 0 };
    const start = ymd(m.order_date) ?? ymd(m.created_at);
    const ig = ignores.get(key);
    items.push({
      key, pile, mo_id: m.id, mo_no: String(m.mo_no ?? ""), sku: String(m.product_sku ?? ""), name: String(m.product_name ?? ""),
      status: String(m.status ?? "draft"), qty: Number(m.qty) || 0, sold: soldByMo.get(m.id) ?? 0, due_date: ymd(m.due_date), age_days: start ? dayNo(today) - dayNo(start) : 0,
      dispatched: w.dispatched, received: w.received, open_wo: w.open, ...extra, ...(ig ? { ignored: ig } : {}),
    });
    if (ig) ignoredCounts[pile] += 1; else counts[pile] += 1;
  };

  for (const m of open) {
    if (!String(m.bom_code ?? "").trim()) push("nobom", m);
    const due = ymd(m.due_date);
    if (due && due < today) push("overdue", m);
    const same = bySku.get(normSku(m.product_sku)) ?? [];
    if (same.length >= 2) push("dup", m, { dup_with: same.filter((x) => x.id !== m.id).map((x) => String(x.mo_no ?? "")) });
    const start = ymd(m.order_date) ?? ymd(m.created_at);
    if (start && start < cutoff) {
      const qty = Number(m.qty) || 0, sold = soldByMo.get(m.id) ?? 0;
      push(qty > 0 && sold >= qty - MO_QTY_EPS ? "stale_full" : sold > MO_QTY_EPS ? "stale_part" : "stale_none", m);
    }
  }
  // ใบเก่าสุดก่อน
  items.sort((a, b) => b.age_days - a.age_days || a.mo_no.localeCompare(b.mo_no));
  return { items, counts, ignoredCounts };
}

/** สาเหตุที่ "ระบบปิดเอง" ไม่ปิดใบที่ขายครบแล้ว (lib/mo-auto-close ต้องช่างส่งคืนครบ + ไม่มีใบจ่ายงานค้าง) */
export function whyNotAutoClosed(i: Pick<IssueItem, "qty" | "dispatched" | "received" | "open_wo">, t: (th: string, en: string) => string): string {
  if (i.open_wo > 0) return t(`ยังมีใบจ่ายงานค้าง ${i.open_wo} ใบ`, `${i.open_wo} work orders still open`);
  if (i.received < i.qty - MO_QTY_EPS) return t(`ช่างส่งคืน ${i.received}/${i.qty}`, `Returned ${i.received}/${i.qty}`);
  return t("ผ่านเงื่อนไขแล้ว — ระบบจะปิดเมื่อมีการบันทึกครั้งถัดไป", "Ready — closes on next update");
}
