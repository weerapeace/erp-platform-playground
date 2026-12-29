/**
 * สินค้าน่าโปรโมท (แท็บในปฏิทินคอนเทนต์) — กติกาล้วน ๆ ไม่แตะฐานข้อมูล · เจ้าของเลือก 2026-12-29 แบบ A + ข้อเสนอ 1-4
 *   สรุปยอดต่อรุ่นย้อนหลัง 1/3/6 เดือน → ระบบแนะนำวิธีโปรโมท พร้อมเหตุผล (คนแก้ทับได้ · เก็บใน ui_config)
 *   ตัวโหลด: lib/marketing/promo-picks-server · API: /api/content-calendar/promo-picks · หน้าจอ: app/tasks/content-calendar/promo
 *   ใช้กับแผน Mass (วิธีโปรโมทต่อสินค้า → บอก AI) + ส่งเข้าร่างหน้าร้าน · คู่มือ docs/promo-picks.md · เทสต์ lib/__tests__/promo-picks.test.ts
 * ไม่มีเงิน/ต้นทุนในข้อมูลนี้ (คนที่มี tasks.view ดูได้)
 */
import { tr } from "@/lib/lang";

export const PROMO_ROLES = ["ads", "storefront", "post", "clearance", "hold"] as const;
export type PromoRole = (typeof PROMO_ROLES)[number];
export const isPromoRole = (v: unknown): v is PromoRole => typeof v === "string" && (PROMO_ROLES as readonly string[]).includes(v);
export const PROMO_ROLE_META: Record<PromoRole, { th: string; en: string; icon: string; cls: string; /** บอก AI ตอนวางแผน (ไทยเสมอ) */ ai: string }> = {
  ads: { th: "ยิงโฆษณา", en: "Run ads", icon: "i:speakerphone", cls: "border-violet-200 bg-violet-50 text-violet-800", ai: "เตรียมยิงโฆษณา — ทำโพสต์/คลิปขายชัด ๆ ให้ใช้เป็นโฆษณาได้" },
  storefront: { th: "โชว์หน้าร้าน", en: "Show on storefront", icon: "i:building-store", cls: "border-sky-200 bg-sky-50 text-sky-800", ai: "ตัวโชว์หน้าร้าน — เน้นภาพลักษณ์และจุดเด่น" },
  post: { th: "โพสต์ปกติ", en: "Regular post", icon: "i:photo", cls: "border-emerald-200 bg-emerald-50 text-emerald-800", ai: "โพสต์ปกติ แทรกได้เรื่อย ๆ" },
  clearance: { th: "ลดราคา/ระบาย", en: "Discount / clear", icon: "i:tag", cls: "border-amber-200 bg-amber-50 text-amber-900", ai: "ระบายของ — เน้นความคุ้ม ห้ามแต่งตัวเลขส่วนลดเอง" },
  hold: { th: "ยังไม่ต้องโปรโมท", en: "Hold for now", icon: "i:hourglass", cls: "border-slate-200 bg-slate-100 text-slate-600", ai: "" },
};

export type PromoPeriod = "m1" | "m3" | "m6";
export const PROMO_PERIOD_DAYS: Record<PromoPeriod, number> = { m1: 30, m3: 90, m6: 180 };
export const promoPeriods = (): { key: PromoPeriod; label: string }[] => [
  { key: "m1", label: tr("1 เดือน", "1 month") }, { key: "m3", label: tr("3 เดือน", "3 months") }, { key: "m6", label: tr("6 เดือน", "6 months") },
];

export const LOW_COVER_DAYS = 14;
const SLOW_COVER_DAYS = 180;
const SLOW_STOCK = 20;
const BEST_MIN = 10;

/** ผลหลังโปรโมท (ประมาณจากยอดก่อน/หลัง ไม่ได้แปลว่าโพสต์ทำให้ขายได้ทั้งหมด) */
export type PromoResult = { date: string; days: number; before: number; after: number };
export type PromoFacts = {
  id: string; code: string; name: string; image_key: string | null; brand_id: string | null; label: string | null;
  sold: Record<PromoPeriod, number>;
  /** ขายช่วง 30 วันก่อนหน้า (วันที่ 31-60) — ดูว่าเร่งขึ้นหรือชะลอ */
  prev30: number;
  /** ยอดบนร้าน · null = ไม่มีร้านไหนส่งตัวเลข */
  stock: number | null;
  last_promo: string | null; next_promo: string | null; result: PromoResult | null;
};
export type PromoSuggestion = { role: PromoRole; th: string; en: string };
export type PromoRow = PromoFacts & { cover: number | null; suggest: PromoSuggestion; override: PromoRole | null; override_by: string | null };
export type PromoData = {
  rows: PromoRow[];
  /** ยอดขายมีข้อมูลเต็มตั้งแต่วันไหน (ใช้เตือนว่าช่วงที่เลือกยังไม่ครบ) */
  full_since: string | null; today: string;
  unmatched: { qty: number; codes: number; share: number };
  generated_at: string;
};
export const roleOf = (r: Pick<PromoRow, "override" | "suggest">): PromoRole => r.override ?? r.suggest.role;

/** ของพอขายอีกกี่วัน (จากยอด 30 วัน) · ไม่ขาย/ไม่รู้สต็อก = null */
export const coverDays = (stock: number | null, sold30: number): number | null => (stock == null || sold30 <= 0 ? null : Math.round(Math.max(0, stock) / (sold30 / 30)));

const NOT_FOR_SALE = /free|ของแถม|สำหรับแถม|ไม่ใช่สินค้าสำหรับขาย/i;
export const isPromotable = (label: string | null) => !(label && NOT_FOR_SALE.test(label));

/** เกณฑ์ "ขายดี" ของแบรนด์ = 20% แรกของตัวที่ขายได้ใน 30 วัน แต่ไม่ต่ำกว่า 10 ชิ้น */
export function bestLine(sold30: readonly number[]): number {
  const s = sold30.filter((n) => n > 0).sort((a, b) => b - a);
  return Math.max(BEST_MIN, s.length ? s[Math.max(0, Math.ceil(s.length * 0.2) - 1)] : 0);
}

export function suggestPromo(r: Pick<PromoFacts, "label" | "sold" | "prev30" | "stock">, best: number): PromoSuggestion {
  const { m1, m3 } = r.sold; const cover = coverDays(r.stock, m1); const label = r.label ?? "";
  const say = (role: PromoRole, th: string, en: string): PromoSuggestion => ({ role, th, en });
  if (/out\s*of\s*stock/i.test(label)) return say("hold", "ติดป้ายของหมด", "Labelled out of stock");
  if (r.stock != null && r.stock <= 0) return say("hold", "ของบนร้านหมด เติมของก่อน", "Out of stock on shops, restock first");
  const clearing = /clearance|รอหมด/i.test(label);
  if (clearing && cover != null && cover <= LOW_COVER_DAYS) return say("hold", `ใกล้หมดแล้ว (อีกราว ${cover} วัน) ไม่ต้องดันเพิ่ม`, `Nearly sold out (about ${cover} days), no push needed`);
  if (cover != null && cover <= LOW_COVER_DAYS) return say("hold", `ของพอขายอีกราว ${cover} วัน เติมของก่อน`, `About ${cover} days of stock left, restock first`);
  if (/new\s*in/i.test(label)) return say("storefront", "สินค้าใหม่ โชว์ให้คนเห็นก่อน", "New product, get it seen first");
  if (clearing) return say("clearance", "ติดป้ายระบาย/รอหมด", "Labelled for clearance");
  if (m1 >= best) {
    const up = m1 > r.prev30 * 1.2;
    if (r.stock == null) return say("storefront", `ขายดี ${m1} ชิ้นใน 30 วัน แต่ไม่รู้ของคงเหลือ`, `Sells well (${m1} in 30 days), stock unknown`);
    return say("ads", `ขายดี ${m1} ชิ้นใน 30 วัน${up ? " และขายเร็วขึ้น" : ""} ของยังพอ`, `Sells well (${m1} in 30 days)${up ? ", speeding up" : ""}, enough stock`);
  }
  if (/hero/i.test(label)) return say("storefront", "ติดป้าย Hero", "Labelled Hero");
  if (r.stock != null && r.stock >= SLOW_STOCK && (m3 === 0 || (cover != null && cover >= SLOW_COVER_DAYS)))
    return say("clearance", m3 === 0 ? `ไม่ขายเลย 3 เดือน เหลือ ${r.stock} ชิ้น` : `ขายช้า ของเหลือ ${r.stock} ชิ้น`, m3 === 0 ? `No sales in 3 months, ${r.stock} left` : `Slow seller, ${r.stock} left`);
  if (m1 > 0) return say("post", `ขายได้เรื่อย ๆ ${m1} ชิ้นใน 30 วัน`, `Steady: ${m1} in 30 days`);
  if (m3 > 0) return say("post", "เดือนนี้ยังไม่ขาย ลองโพสต์กระตุ้น", "No sales this month, try a post");
  if (r.stock == null) return say("hold", "ไม่มียอดขายและไม่พบบนร้าน", "No sales and not found on shops");
  return say("post", "ยังไม่ขาย ของเหลือน้อย ลองโพสต์ดูก่อน", "No sales yet, few left, try a post first");
}

// ── มุมมอง ──
export type PromoView = "best" | "slow" | "low" | "all" | PromoRole;
/** ของใกล้หมด: หมดแล้วแต่ช่วง 3 เดือนยังขายได้ หรือพอขายไม่เกิน 14 วัน */
export const isLow = (r: Pick<PromoRow, "stock" | "cover" | "sold">) => (r.stock != null && r.stock <= 0 && r.sold.m3 > 0) || (r.cover != null && r.cover <= LOW_COVER_DAYS);
export function viewRows(rows: readonly PromoRow[], view: PromoView, period: PromoPeriod): PromoRow[] {
  const s = (r: PromoRow) => r.sold[period];
  const line = view === "best" ? bestLine(rows.map(s)) : 0;
  const pick = view === "best" ? rows.filter((r) => s(r) >= line)
    : view === "slow" ? rows.filter((r) => s(r) === 0 && (r.stock ?? 0) > 0)
    : view === "low" ? rows.filter(isLow)
    : view === "all" ? [...rows] : rows.filter((r) => roleOf(r) === view);
  return pick.sort((a, b) => (view === "slow" ? (b.stock ?? 0) - (a.stock ?? 0) : s(b) - s(a)) || a.code.localeCompare(b.code, "th", { numeric: true }));
}

/** วันแรกที่ยอดขายมีข้อมูลเต็ม: ไล่เดือน (เก่า→ใหม่) เดือนแรกที่ออเดอร์ ≥ ครึ่งของเดือนกลาง ๆ */
export function fullSince(days: readonly string[]): string | null {
  const by = new Map<string, { n: number; first: string }>();
  for (const d of days) { const k = d.slice(0, 7); const c = by.get(k); if (!c) by.set(k, { n: 1, first: d }); else { c.n++; if (d < c.first) c.first = d; } }
  const ms = [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  if (!ms.length) return null;
  const ns = ms.map(([, v]) => v.n).sort((a, b) => a - b); const mid = ns[Math.floor(ns.length / 2)];
  return ms.find(([, v]) => v.n >= mid / 2)![1].first;
}

const DAY = 86_400_000;
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY);
/** ยอดก่อน/หลังวันโปรโมท ช่วงยาวเท่ากัน (ไม่เกิน 14 วัน · ผ่านมาอย่างน้อย 3 วันเต็ม) — วันโปรโมทนับเป็น "หลัง" */
export function promoResult(byDay: ReadonlyMap<string, number> | undefined, promo: string, today: string): PromoResult | null {
  const days = Math.min(14, dayDiff(today, promo));   // วันนี้ยังไม่จบ ไม่นับ
  if (days < 3) return null;
  let before = 0, after = 0;
  for (const [d, n] of byDay ?? []) { const k = dayDiff(d, promo); if (k >= 0 && k < days) after += n; else if (k < 0 && k >= -days) before += n; }
  return { date: promo, days, before, after };
}

// ── วิธีโปรโมทที่คนเลือกเอง (ui_config) ──
export const PROMO_ROLES_KEY = "content_promo_roles";
export type PromoOverride = { role: PromoRole; by: string | null; at: string };
export type PromoOverrides = Record<string, PromoOverride>;
export const PROMO_BATCH_MAX = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function readOverrides(raw: unknown): PromoOverrides {
  const src = (raw as { roles?: unknown } | null)?.roles;
  if (!src || typeof src !== "object" || Array.isArray(src)) return {};
  const out: PromoOverrides = {};
  for (const [id, v] of Object.entries(src as Record<string, Partial<PromoOverride> | null>)) if (UUID.test(id) && isPromoRole(v?.role)) out[id] = { role: v.role, by: v.by ?? null, at: String(v.at ?? "") };
  return out;
}
/** items: role = null → กลับไปใช้ที่ระบบแนะนำ · ids = รุ่นที่ถูกแก้ (ลงประวัติ) */
export function applyOverrides(cur: PromoOverrides, items: unknown, by: string | null, at: string): { next: PromoOverrides; ids: string[] } | { error: string } {
  if (!Array.isArray(items) || !items.length) return { error: "ยังไม่ได้เลือกสินค้า" };
  if (items.length > PROMO_BATCH_MAX) return { error: `แก้ได้ครั้งละไม่เกิน ${PROMO_BATCH_MAX} รุ่น` };
  const next = { ...cur }; const ids: string[] = [];
  for (const x of items as { id?: unknown; role?: unknown }[]) {
    if (typeof x?.id !== "string" || !UUID.test(x.id) || !(x.role === null || isPromoRole(x.role))) return { error: "ข้อมูลไม่ถูกต้อง" };
    ids.push(x.id);
    if (x.role === null) delete next[x.id]; else next[x.id] = { role: x.role, by, at };
  }
  return { next, ids };
}
