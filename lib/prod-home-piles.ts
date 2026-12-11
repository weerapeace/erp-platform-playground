/**
 * การ์ดแดชบอร์ดผลิต — จัด 2 หมวด (เจ้าของเลือก 2026-12-11 รอบ 4) · กติกาล้วน ไม่แตะ DB
 *   รวมกองจาก 2 ตัวคิดเดิม: เทียบใบสั่งผลิต↔ใบสั่งขาย (lib/mo-so-match · so:*) + กองไม่เรียบร้อย (lib/mo-issues · iss:*)
 *   "ต้องจัดการ" เรียงตามความด่วน แดง → ส้ม → เทา · ซ่อนกองที่เป็น 0
 *   "ไม่ต้องจัดการ" (พับไว้ค่าเริ่ม): ตรงกันแล้ว · ส่งครบแล้ว · ไม่ต้องเตือน · ส่งไปบางส่วน
 *   ยอดรายวัน (ลูกศรเทียบเมื่อวาน) เก็บที่ ui_config key PILE_DAILY_KEY ผ่าน /api/mo/pile-daily · คนรับผิดชอบ ui_config PILE_OWNERS_KEY (แอดมินตั้ง · audit)
 * ใช้ที่: app/master/production-home/page.tsx · app/api/mo/pile-daily/route.ts
 */
import type { MatchPile } from "@/lib/mo-so-match";
import type { IssuePile } from "@/lib/mo-issues";

export type PileKey = `so:${MatchPile}` | `iss:${IssuePile}` | "ignored";
export type PileTone = "danger" | "warning" | "neutral" | "success" | "info";
export type PileCard = { key: PileKey; tone: PileTone; count: number };

/** ต้องจัดการ — ลำดับ = ความด่วน */
export const ACTION_PILES: { key: PileKey; tone: PileTone }[] = [
  { key: "iss:overdue", tone: "danger" },
  { key: "so:nomo", tone: "danger" },
  { key: "so:broken", tone: "danger" },
  { key: "so:qty", tone: "warning" },
  { key: "so:noso", tone: "warning" },
  { key: "iss:nobom", tone: "warning" },
  { key: "iss:stale_full", tone: "warning" },
  { key: "so:nobrand", tone: "warning" },
  { key: "iss:dup", tone: "warning" },
  { key: "iss:stale_none", tone: "neutral" },
];
/** ไม่ต้องจัดการ (ติดตามเฉย ๆ) */
export const CALM_PILES: { key: PileKey; tone: PileTone }[] = [
  { key: "so:ok", tone: "success" },
  { key: "so:shipped", tone: "info" },
  { key: "ignored", tone: "neutral" },
  { key: "iss:stale_part", tone: "info" },
];
export const ALL_PILE_KEYS: PileKey[] = [...ACTION_PILES, ...CALM_PILES].map((p) => p.key);

export const PILE_DAILY_KEY = "prod_home_pile_daily";
export const PILE_OWNERS_KEY = "admin_prod_pile_owners";
export const PILE_DAILY_KEEP = 14;

export function prodPileLabel(k: PileKey, t: (th: string, en: string) => string): string {
  switch (k) {
    case "iss:overdue": return t("เลยกำหนดส่ง", "Past due");
    case "so:nomo": return t("ลูกค้าสั่งแล้ว ยังไม่เปิดผลิต", "Ordered, not in production");
    case "so:broken": return t("ผูกใบที่ถูกยกเลิก", "Linked to cancelled doc");
    case "so:qty": return t("จำนวนไม่ตรง", "Quantity mismatch");
    case "so:noso": return t("ไม่มีใบสั่งขาย", "No sales order");
    case "iss:nobom": return t("ไม่มีสูตรผลิต", "No BOM");
    case "iss:stale_full": return t("ส่งครบแต่ใบยังไม่ปิด", "Delivered, not closed");
    case "so:nobrand": return t("ไม่มีแบรนด์", "No brand");
    case "iss:dup": return t("เปิดซ้ำ", "Duplicate orders");
    case "iss:stale_none": return t("ค้างนาน ยังไม่ส่ง", "Old, nothing delivered");
    case "so:ok": return t("ตรงกันแล้ว", "Matched");
    case "so:shipped": return t("ส่งครบแล้ว (ใบเก่าไม่ผูก)", "Delivered (old, unlinked)");
    case "ignored": return t("ไม่ต้องเตือน", "Muted");
    case "iss:stale_part": return t("ส่งไปบางส่วน", "Partly delivered");
    default: return String(k);
  }
}

export type PileCounts = Partial<Record<PileKey, number>>;
/** รวมตัวเลขจาก 2 API เป็นตัวเลขต่อการ์ด (null = ยังโหลดไม่ครบ) */
export function mergePileCounts(
  so: Partial<Record<MatchPile, number>> | null | undefined,
  iss: Partial<Record<IssuePile, number>> | null | undefined,
  issIgnored?: Partial<Record<IssuePile, number>> | null,
): PileCounts | null {
  if (!so || !iss) return null;
  const out: PileCounts = {};
  for (const [k, v] of Object.entries(so)) out[`so:${k}` as PileKey] = v ?? 0;
  for (const [k, v] of Object.entries(iss)) out[`iss:${k}` as PileKey] = v ?? 0;
  const ignoredIss = Object.values(issIgnored ?? {}).reduce<number>((s, v) => s + (v ?? 0), 0);
  out.ignored = (so.ignored ?? 0) + ignoredIss;
  delete out["so:ignored" as PileKey];
  return out;
}

/** การ์ด 2 หมวด — ต้องจัดการซ่อนกอง 0 · mine = เฉพาะกองที่ฉันรับผิดชอบ */
export function buildPileCards(counts: PileCounts | null, opts: { owners?: PileOwners; mineId?: string | null } = {}): { action: PileCard[]; calm: PileCard[] } {
  const mine = (k: PileKey) => !opts.mineId || opts.owners?.[k]?.id === opts.mineId;
  const action = ACTION_PILES.map((p) => ({ ...p, count: counts?.[p.key] ?? 0 })).filter((p) => (counts ? p.count > 0 : true) && mine(p.key));
  const calm = CALM_PILES.map((p) => ({ ...p, count: counts?.[p.key] ?? 0 }));
  return { action, calm };
}

export type PileOwner = { id: string; name: string };
export type PileOwners = Partial<Record<PileKey, PileOwner>>;
export function parsePileOwners(raw: unknown): PileOwners {
  const out: PileOwners = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(ALL_PILE_KEYS as string[]).includes(k) || !v || typeof v !== "object") continue;
    const o = v as { id?: unknown; name?: unknown };
    if (typeof o.id === "string" && o.id) out[k as PileKey] = { id: o.id, name: typeof o.name === "string" ? o.name : "" };
  }
  return out;
}

/** ยอดรายวัน: { days: { "YYYY-MM-DD": PileCounts } } — เก็บค่าล่าสุดของแต่ละวัน ย้อน PILE_DAILY_KEEP วัน */
export type PileDaily = { days: Record<string, PileCounts> };
export function parsePileDaily(raw: unknown): PileDaily {
  const days: Record<string, PileCounts> = {};
  const d = (raw as { days?: unknown } | null)?.days;
  if (d && typeof d === "object") {
    for (const [day, c] of Object.entries(d as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !c || typeof c !== "object") continue;
      const row: PileCounts = {};
      for (const [k, v] of Object.entries(c as Record<string, unknown>)) if ((ALL_PILE_KEYS as string[]).includes(k) && Number.isFinite(Number(v))) row[k as PileKey] = Number(v);
      days[day] = row;
    }
  }
  return { days };
}
export function recordPileDay(cur: PileDaily, day: string, counts: PileCounts): PileDaily {
  const days = { ...cur.days, [day]: counts };
  const keep = Object.keys(days).sort().slice(-PILE_DAILY_KEEP);
  return { days: Object.fromEntries(keep.map((k) => [k, days[k]])) };
}
/** วันก่อนหน้าที่มีบันทึก (ไม่จำเป็นต้องเป็นเมื่อวานพอดี — เช่น ข้ามวันหยุด) */
export function previousPileDay(d: PileDaily, today: string): { day: string; counts: PileCounts } | null {
  const prev = Object.keys(d.days).filter((k) => k < today).sort().pop();
  return prev ? { day: prev, counts: d.days[prev] } : null;
}
/** ลูกศรเทียบ: + = เพิ่ม (แย่ลงสำหรับกองต้องจัดการ) */
export function pileDelta(now: number, prev: number | undefined): number | null {
  return prev == null ? null : now - prev;
}
