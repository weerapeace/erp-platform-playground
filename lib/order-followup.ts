/**
 * 📦 กติกากลาง "ส่งของเพิ่ม" (เดิมชื่อ "ส่งของตามไป" · อยู่ในแท็บซ่อม ตั้งแต่ 2026-12-25) — ออเดอร์ส่งไปแล้ว แต่ของแถม/สินค้าไม่ครบ ต้องส่งตามไปทีหลัง
 * (เจ้าของเลือกข้อเสนอ 1-5 · 2026-12-16 · docs/order-followup.md)
 *
 * เก็บในตารางงานหลังขายเดิม after_sales_cases kind "followup" (ไม่สร้างออเดอร์ใหม่ในร้าน · ไม่สร้างตารางใหม่)
 *   รายการที่ต้องส่ง = followup_items · สาเหตุ = topic · โน้ต = detail · ที่อยู่ = shipping_address · เลขพัสดุส่งตาม = reship_tracking_no
 *   งานที่เปิดเองตอนแพ็ค (กด "ข้าม (ของหมด)") = source "packing" + packing_session_id = บันทึกแพ็คเดิม
 * แพ็คงานส่งตามที่หน้า /packing = packing_sessions.followup_case_id (order_id = ออเดอร์เดิม · ไม่แตะ packed_at ของออเดอร์เดิม)
 * ไม่ตัดสต๊อก — ยกเว้นของแถม เมื่อเปิดสวิตช์ตัดสต๊อกของแถมเดิม (lib/gift-rules syncGiftStock)
 *
 * ไฟล์นี้ไม่แตะฐานข้อมูล — ใช้ได้ทั้งหน้าเว็บและ API (ทะเบียน workflow: lib/workflow-registry.ts key "after-sales")
 */
import type { GiftBasis, PackGiftRow } from "./gift-rules";

export const FOLLOWUP_KIND = "followup" as const;
/** เลขงาน FU-YYYYMM-0000 (erp_numbering_rules) */
export const FOLLOWUP_NUMBER_KEY = "order_followup";
/** ยิงใบงาน/พิมพ์เลขงานที่หน้าแพ็ค = เปิดงานส่งตาม · คิวใช้ id "fu:<id งาน>" */
export const FOLLOWUP_QUEUE_PREFIX = "fu:";
export const followupQueueId = (caseId: string) => `${FOLLOWUP_QUEUE_PREFIX}${caseId}`;
export const followupIdFromQueue = (v: string | null | undefined): string | null => {
  const s = String(v ?? "");
  if (!s.startsWith(FOLLOWUP_QUEUE_PREFIX)) return null;
  const id = s.slice(FOLLOWUP_QUEUE_PREFIX.length);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
};
/** รหัสที่ยิงหน้าแพ็คเป็นเลขงานส่งตามไหม (FU-202612-0001) */
export const isFollowupNo = (code: string | null | undefined) => /^FU-\d{6}-\d{3,}$/i.test(String(code ?? "").trim());

/* ───────────── สถานะ ───────────── */

export type FollowupStatus = "open" | "waiting_pack" | "packed" | "shipped" | "closed" | "cancelled";
type Tone = "neutral" | "accent" | "warning" | "success" | "danger";

export const FOLLOWUP_STATUS: Record<FollowupStatus, { label: string; label_en: string; tone: Tone }> = {
  open: { label: "เปิดงาน", label_en: "Open", tone: "warning" },
  waiting_pack: { label: "รอแพ็ค", label_en: "Waiting to pack", tone: "accent" },
  packed: { label: "แพ็คแล้ว รอเลขพัสดุ", label_en: "Packed — needs tracking no.", tone: "accent" },
  shipped: { label: "ส่งแล้ว", label_en: "Shipped", tone: "success" },
  closed: { label: "ปิดงาน", label_en: "Closed", tone: "neutral" },
  cancelled: { label: "ยกเลิก", label_en: "Cancelled", tone: "danger" },
};
export const FOLLOWUP_STATUSES = Object.keys(FOLLOWUP_STATUS) as FollowupStatus[];
export const isFollowupStatus = (v: unknown): v is FollowupStatus => typeof v === "string" && v in FOLLOWUP_STATUS;

/** เส้นทางที่กดเองได้ (ย้อนได้ทุกขั้นที่ยังไม่ปิด · ปิด/ยกเลิก เปิดกลับได้) — "แพ็คแล้ว" มาจากหน้าแพ็คเท่านั้น แต่ย้อนจากแพ็คแล้วได้ */
const FLOW: Record<FollowupStatus, FollowupStatus[]> = {
  open: ["waiting_pack", "shipped", "cancelled"],
  waiting_pack: ["open", "shipped", "cancelled"],
  packed: ["waiting_pack", "shipped", "cancelled"],
  shipped: ["packed", "waiting_pack", "open", "closed"],
  closed: ["shipped"],
  cancelled: ["open"],
};
export function canMoveFollowup(from: string, to: string): boolean {
  if (from === to) return true;
  return isFollowupStatus(from) && (FLOW[from] as string[]).includes(to);
}
export const nextFollowupStatuses = (from: string): FollowupStatus[] => (isFollowupStatus(from) ? FLOW[from] : []);
export const isFollowupOpen = (s: string) => s !== "closed" && s !== "cancelled";
/** ส่งแล้วต้องมีเลขพัสดุ หรือวิธีส่งที่ไม่มีเลข (มารับเอง/แมสเซนเจอร์ — ชุดเดียวกับงานซ่อม lib/order-ops) */
export function followupMoveError(from: string, to: string, tracking: string | null | undefined, method?: string | null): { th: string; en: string } | null {
  if (!isFollowupStatus(to)) return { th: "สถานะไม่ถูกต้อง", en: "Invalid status" };
  if (!canMoveFollowup(from, to)) return { th: "เปลี่ยนจากสถานะเดิมไปสถานะนี้ตรง ๆ ไม่ได้", en: "Can't move straight from the current status to this one" };
  if (to === "shipped" && !String(tracking ?? "").trim() && !method) return { th: "ใส่เลขพัสดุก่อน (หรือเลือก ลูกค้ามารับเอง / แมสเซนเจอร์)", en: "Enter the tracking number first (or choose customer pickup / messenger)" };
  return null;
}

/* ───────────── สาเหตุ ───────────── */

export type FollowupReason = "forgot_gift" | "gift_out_of_stock" | "missing_item" | "other";
export const FOLLOWUP_REASONS: { key: FollowupReason; label: string; label_en: string; icon: string }[] = [
  { key: "forgot_gift", label: "ลืมใส่ของแถม", label_en: "Forgot the free gift", icon: "gift" },
  { key: "gift_out_of_stock", label: "ของหมดตอนแพ็ค", label_en: "Out of stock when packing", icon: "warning" },
  { key: "missing_item", label: "ใส่สินค้าไม่ครบ", label_en: "Item missing from the parcel", icon: "package" },
  { key: "other", label: "อื่น ๆ", label_en: "Other", icon: "note" },
];
export const isFollowupReason = (v: unknown): v is FollowupReason => FOLLOWUP_REASONS.some((r) => r.key === v);
export const followupReasonLabel = (v: string | null | undefined, lang: "th" | "en" = "th") => {
  const r = FOLLOWUP_REASONS.find((x) => x.key === v);
  return r ? (lang === "en" ? r.label_en : r.label) : (v || "-");
};

/* ───────────── รายการที่ต้องส่ง ───────────── */

export type FollowupItemSource = "gift" | "item" | "manual";
export type FollowupItem = {
  sku_id: string | null; code: string; name: string; qty: number; source: FollowupItemSource;
  image_key?: string | null;
  /** มาจากของแถม → กติกาเดิม (ใช้ตัดสต๊อกของแถมตอนแพ็คงานส่งตาม เมื่อเปิดสวิตช์) */
  rule_id?: string | null; rule_name?: string | null; tier_min?: number | null; basis?: GiftBasis | null;
};
const uuidRe = /^[0-9a-f-]{36}$/i;
const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : v == null ? "" : String(v).trim().slice(0, max));
const BASES: GiftBasis[] = ["items", "shop", "buyer", "payout"];

/** ทำความสะอาดรายการที่หน้าจอส่งมา — ต้องมีรหัสหรือชื่อ · จำนวน 1-999 · สูงสุด 50 รายการ */
export function cleanFollowupItems(v: unknown): FollowupItem[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : null)).filter((x): x is Record<string, unknown> => !!x)
    .map((x) => ({
      sku_id: typeof x.sku_id === "string" && uuidRe.test(x.sku_id) ? x.sku_id : null,
      code: s(x.code, 80), name: s(x.name, 200),
      qty: Math.min(999, Math.max(1, Math.round(Number(x.qty) || 1))),
      source: (x.source === "gift" || x.source === "item" ? x.source : "manual") as FollowupItemSource,
      image_key: typeof x.image_key === "string" && x.image_key ? x.image_key.slice(0, 300) : null,
      rule_id: typeof x.rule_id === "string" && uuidRe.test(x.rule_id) ? x.rule_id : null,
      rule_name: s(x.rule_name, 120) || null,
      tier_min: x.tier_min == null || x.tier_min === "" || !Number.isFinite(Number(x.tier_min)) ? null : Number(x.tier_min),
      basis: BASES.includes(x.basis as GiftBasis) ? (x.basis as GiftBasis) : null,
    }))
    .filter((x) => x.code || x.name);
}

/** ตรวจก่อนบันทึก */
export function followupSaveError(input: { order_no?: string | null; platform_order_id?: string | null; items: FollowupItem[]; topic?: string | null }): { th: string; en: string } | null {
  if (!input.platform_order_id && !String(input.order_no ?? "").trim()) return { th: "เลือกออเดอร์เดิมก่อน", en: "Pick the original order first" };
  if (!input.items.length) return { th: "ยังไม่มีสินค้าที่ต้องส่งตาม — เพิ่มอย่างน้อย 1 รายการ", en: "No items to send yet — add at least one" };
  if (input.topic && !isFollowupReason(input.topic)) return { th: "สาเหตุไม่ถูกต้อง", en: "Invalid reason" };
  return null;
}

type SessionGift = Pick<PackGiftRow, "rule_id" | "rule_name" | "tier_min" | "basis" | "sku_id" | "code" | "name" | "qty" | "given" | "reason">;
type SessionCheckLine = { id: string | null; qty: number; scanned: number; manual: number };
type OrderLine = { id: string; sku_id: string | null; code: string | null; name: string | null };

/**
 * ของที่ขาดจากบันทึกแพ็คเดิม → รายการส่งตาม (ดึงให้อัตโนมัติ)
 *   ของแถมที่ไม่ได้ใส่ (given = false · รวม "ข้าม (ของหมด)") + สินค้าที่ยิง/ติ๊กไม่ครบ (ถ้ารู้)
 */
export function missingFromSession(session: { gifts?: SessionGift[] | null; checks?: { lines?: SessionCheckLine[] } | null }, orderLines: OrderLine[] = []): FollowupItem[] {
  const out: FollowupItem[] = [];
  for (const g of session.gifts ?? []) {
    if (g.given) continue;
    out.push({ sku_id: g.sku_id ?? null, code: g.code ?? "", name: g.name ?? "", qty: Math.max(1, Number(g.qty) || 1), source: "gift", rule_id: g.rule_id ?? null, rule_name: g.rule_name ?? null, tier_min: g.tier_min ?? null, basis: g.basis ?? null });
  }
  const byId = new Map(orderLines.map((l) => [l.id, l]));
  for (const l of session.checks?.lines ?? []) {
    const short = (Number(l.qty) || 0) - (Number(l.scanned) || 0) - (Number(l.manual) || 0);
    if (short <= 0 || !l.id) continue;
    const it = byId.get(l.id) ?? byId.get(String(l.id).split(":")[0]);
    if (!it) continue;
    out.push({ sku_id: it.sku_id, code: it.code ?? "", name: it.name ?? "", qty: short, source: "item" });
  }
  return mergeFollowupItems(out);
}
/** รวมแถวซ้ำ (รหัส/SKU + ที่มาเดียวกัน) */
export function mergeFollowupItems(items: FollowupItem[]): FollowupItem[] {
  const m = new Map<string, FollowupItem>();
  for (const it of items) {
    const k = `${it.source}|${it.sku_id ?? it.code.toUpperCase()}|${it.rule_id ?? ""}`;
    const p = m.get(k);
    m.set(k, p ? { ...p, qty: p.qty + it.qty } : { ...it });
  }
  return [...m.values()];
}
/** สาเหตุที่เดาจากบันทึกแพ็คเดิม: ข้ามของแถมเพราะของหมด → ของหมดตอนแพ็ค · ของแถมไม่ได้ใส่ → ลืมใส่ของแถม · สินค้าไม่ครบ → ใส่สินค้าไม่ครบ */
export function guessFollowupReason(session: { gifts?: SessionGift[] | null }, items: FollowupItem[]): FollowupReason {
  const skipped = (session.gifts ?? []).filter((g) => !g.given);
  if (skipped.some((g) => g.reason === "out_of_stock")) return "gift_out_of_stock";
  if (skipped.length) return "forgot_gift";
  if (items.some((i) => i.source === "item")) return "missing_item";
  return "other";
}
/** ควรเปิดงานส่งตามเองตอนจบแพ็คไหม (ข้อเสนอ 5) — แพ็คเสร็จ + มีของแถมที่กด "ข้าม" */
export const shouldAutoFollowup = (status: string, gifts: SessionGift[] | null | undefined) => status === "done" && (gifts ?? []).some((g) => !g.given);

/** ของแถมในงานส่งตาม → บันทึกแพ็คงานส่งตาม (ใส่แล้ว) — ให้ตัดสต๊อกของแถมตามสวิตช์เดิม · ของอื่นไม่ตัดสต๊อก */
export function followupGiftRows(items: FollowupItem[]): PackGiftRow[] | null {
  const rows = items.filter((i) => i.source === "gift" && i.rule_id).map((i) => ({
    rule_id: i.rule_id as string, rule_name: i.rule_name ?? "", tier_min: i.tier_min ?? 0, basis: (i.basis ?? "shop") as GiftBasis,
    amount: null, estimated: false, sku_id: i.sku_id, code: i.code, name: i.name, qty: i.qty, given: true, reason: "followup",
  }));
  return rows.length ? rows : null;
}

/* ───────────── สรุปรายเดือน (ข้อเสนอ 4) ───────────── */

export type FollowupReportCase = { status: string; topic: string | null; source: string | null; items: FollowupItem[]; packer: string | null; created_at: string };
export type FollowupReport = {
  total: number; auto: number; open: number; shipped: number; cancelled: number;
  reasons: { key: string; n: number }[];
  items: { code: string; name: string; qty: number; n: number }[];
  packers: { name: string; n: number }[];
};
/** นับงาน (ไม่นับยกเลิกใน สาเหตุ/ของ/คนแพ็ค) — packer = คนแพ็คออเดอร์เดิม */
export function buildFollowupReport(cases: readonly FollowupReportCase[]): FollowupReport {
  const reasons = new Map<string, number>(), items = new Map<string, { code: string; name: string; qty: number; n: number }>(), packers = new Map<string, number>();
  let auto = 0, open = 0, shipped = 0, cancelled = 0;
  for (const c of cases) {
    if (c.status === "cancelled") { cancelled++; continue; }
    if (c.source === "packing") auto++;
    if (c.status === "shipped" || c.status === "closed") shipped++; else open++;
    const r = c.topic || "other";
    reasons.set(r, (reasons.get(r) ?? 0) + 1);
    const seen = new Set<string>();
    for (const it of c.items) {
      const k = (it.code || it.name).toUpperCase();
      const p = items.get(k) ?? { code: it.code, name: it.name, qty: 0, n: 0 };
      p.qty += it.qty;
      if (!seen.has(k)) { p.n++; seen.add(k); }
      items.set(k, p);
    }
    const who = c.packer || "-";
    packers.set(who, (packers.get(who) ?? 0) + 1);
  }
  const desc = <T extends { n: number }>(a: T, b: T) => b.n - a.n;
  return {
    total: cases.length - cancelled, auto, open, shipped, cancelled,
    reasons: [...reasons.entries()].map(([key, n]) => ({ key, n })).sort(desc),
    items: [...items.values()].sort((a, b) => b.n - a.n || b.qty - a.qty).slice(0, 30),
    packers: [...packers.entries()].map(([name, n]) => ({ name, n })).sort(desc),
  };
}
/** "YYYY-MM" → ช่วงเวลาไทยของเดือนนั้น (ISO) — ใช้ Date.UTC กันวันสุดท้ายหาย */
export function monthRangeBkk(month: string | null | undefined, now = Date.now()): { month: string; from: string; to: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month ?? ""));
  const bkk = new Date(now + 7 * 3600_000);
  const y = m ? Number(m[1]) : bkk.getUTCFullYear();
  const mo = m ? Number(m[2]) - 1 : bkk.getUTCMonth();
  const from = new Date(Date.UTC(y, mo, 1) - 7 * 3600_000).toISOString();
  const to = new Date(Date.UTC(y, mo + 1, 1) - 7 * 3600_000).toISOString();
  return { month: `${y}-${String(mo + 1).padStart(2, "0")}`, from, to };
}
