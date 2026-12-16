/**
 * ย้ายระบบสต๊อก (ตั้งค่า › ย้ายระบบ · เจ้าของเลือก 2026-12-14 ข้อ 1, 2, 3, 4, 6) — กติกาล้วน (เทสต์ lib/__tests__/stock-migration.test.ts)
 *
 * ขั้นต่อแบรนด์: 1 จับคู่รหัส → 2 ตั้งสต๊อกกลาง (ดึงยอดจากร้านต้นทาง + ยอดรอส่ง) → 3 ใช้คู่กัน (โหมดเงา) → 4 ปิดแอปเก่า → ✂️ ตัดริบบิ้นทีละร้าน
 *   โหมดเงา = ระบบเราตัด/คืนคลังออนไลน์ตามออเดอร์ (ledger) แต่ร้านอยู่โหมด "ดูตัวอย่าง" ไม่ส่งยอด · Zort/BigSeller ยังส่งยอดขึ้นร้านเหมือนเดิม
 *   เทียบทุกเช้า = ยอดที่ระบบเราจะส่ง เทียบกับยอดบนร้านตอนนี้ (ที่ Zort/BigSeller ส่งไว้) → ไม่ต้องส่งออกไฟล์ทุกวัน (ข้อ 2)
 *   ตัดริบบิ้น = ร้านนั้นเปลี่ยนเป็น "ส่งจริง" ผ่านด่านเดิม (สวิตช์ใหญ่ ONLINE_STOCK_LIVE + ยืนยันปิดซิงก์โปรแกรมเดิม) · ย้อนเป็นโหมดเงาได้ภายใน 7 วัน (ข้อ 4)
 * ⚠️ ไม่มีอะไรในไฟล์นี้แตะร้าน — แค่คิดว่า "พร้อมหรือยัง"
 */
import { MIGRATION_MIN_PCT, type PlanLine } from "@/lib/online-stock-sync";
import type { StockShop } from "@/lib/online-stock";

export const MIGRATION_KEY = "stock_migration";
/** ต้องตรงกัน ≥ 95% ติดกันกี่วันถึงตัดริบบิ้นได้ */
export const MATCH_STREAK_DAYS = 3;
/** ระยะใช้คู่ที่แนะนำ (เจ้าของขอ ~2 สัปดาห์) — แนะนำ ไม่บังคับ */
export const SHADOW_RECOMMEND_DAYS = 14;
/** ย้อนกลับเป็นโหมดเงาได้ภายในกี่วันหลังตัดริบบิ้น */
export const RIBBON_UNDO_DAYS = 7;
/** เก็บประวัติเทียบรายวันกี่วัน */
export const MATCH_HISTORY_DAYS = 45;
export { MIGRATION_MIN_PCT };

export type RibbonState = { cut_at: string; cut_by: string | null; undo_until: string; undone_at: string | null; undone_by: string | null; prev_mode: string; prev_buffer?: number | null; brand_cut?: boolean };
export type OldAppTicks = { exported?: string | null; readonly?: string | null; cancelled?: string | null };
export type BrandMigration = {
  shadow_from: string | null; shadow_by: string | null;
  opening_batch: string | null; opening_at: string | null; opening_source: string | null;
  /** ชุดตั้งยอดก่อนหน้า (ตั้งซ้ำ/ตั้งใหม่ทั้งหมด) — ย้อนทีละชุดจากล่าสุด */
  opening_prev?: { batch: string; at: string | null; source: string | null }[];
  old_app: OldAppTicks;
  ribbons: Record<string, RibbonState>;
};
export type DayMatch = { date: string; ch: Record<string, { pct: number | null; same: number; total: number }> };
export type MigrationState = { brands: Record<string, BrandMigration>; match: Record<string, DayMatch[]> };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const iso = (v: unknown): string | null => { const s = str(v); return s && !Number.isNaN(Date.parse(s)) ? s : null; };

export const emptyBrand = (): BrandMigration => ({ shadow_from: null, shadow_by: null, opening_batch: null, opening_at: null, opening_source: null, old_app: {}, ribbons: {} });

/** ค่าที่เก็บใน ui_config → รูปที่ใช้ได้ (ผิดรูป = ทิ้ง) */
export function normalizeMigration(raw: unknown): MigrationState {
  const o = obj(raw);
  const brands: Record<string, BrandMigration> = {};
  for (const [id, v] of Object.entries(obj(o.brands))) {
    const b = obj(v);
    const ribbons: Record<string, RibbonState> = {};
    for (const [ch, r0] of Object.entries(obj(b.ribbons))) {
      const r = obj(r0); const cut = iso(r.cut_at); const until = iso(r.undo_until);
      if (cut && until) ribbons[ch] = { cut_at: cut, cut_by: str(r.cut_by), undo_until: until, undone_at: iso(r.undone_at), undone_by: str(r.undone_by), prev_mode: str(r.prev_mode) ?? "dry_run", prev_buffer: typeof r.prev_buffer === "number" ? r.prev_buffer : null, brand_cut: r.brand_cut === true };
    }
    const oa = obj(b.old_app);
    brands[id] = {
      shadow_from: iso(b.shadow_from), shadow_by: str(b.shadow_by),
      opening_batch: str(b.opening_batch), opening_at: iso(b.opening_at), opening_source: str(b.opening_source),
      opening_prev: (Array.isArray(b.opening_prev) ? b.opening_prev : []).map((p) => obj(p)).filter((p) => str(p.batch)).map((p) => ({ batch: str(p.batch) as string, at: iso(p.at), source: str(p.source) })).slice(-10),
      old_app: { exported: iso(oa.exported), readonly: iso(oa.readonly), cancelled: iso(oa.cancelled) },
      ribbons,
    };
  }
  const match: Record<string, DayMatch[]> = {};
  for (const [id, v] of Object.entries(obj(o.match))) {
    if (!Array.isArray(v)) continue;
    match[id] = v.map((d) => obj(d)).filter((d) => typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date as string)).map((d) => {
      const ch: DayMatch["ch"] = {};
      for (const [k, x0] of Object.entries(obj(d.ch))) { const x = obj(x0); ch[k] = { pct: typeof x.pct === "number" ? x.pct : null, same: Number(x.same) || 0, total: Number(x.total) || 0 }; }
      return { date: d.date as string, ch };
    }).sort((a, b) => a.date.localeCompare(b.date)).slice(-MATCH_HISTORY_DAYS);
  }
  return { brands, match };
}

/** วันที่ไทย (UTC+7) แบบ YYYY-MM-DD — ใช้เป็นกุญแจรายวัน */
export const bkkDate = (d: Date = new Date()) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** ยอดตรงกับร้าน: ในรหัสที่ระบบเราส่งได้ (มียอดในระบบ + รู้ยอดบนร้าน) กี่ % ที่เท่ากันพอดี */
export type ShopMatch = { pct: number | null; same: number; total: number; diffs: { code: string; sku_code: string | null; ours: number; shop: number }[] };
export function shopMatch(lines: PlanLine[], maxDiffs = 200): ShopMatch {
  let same = 0; let total = 0; const diffs: ShopMatch["diffs"] = [];
  for (const l of lines) {
    if (l.send == null || l.shop_now == null || l.floating) continue;
    total++;
    if (l.send === l.shop_now) same++;
    else if (diffs.length < maxDiffs) diffs.push({ code: l.code, sku_code: l.sku_code, ours: l.send, shop: l.shop_now });
  }
  return { pct: total ? Math.round((same / total) * 1000) / 10 : null, same, total, diffs };
}

/** วันล่าสุดที่ตรง ≥ เกณฑ์ ติดกันกี่วัน (นับจากวันล่าสุดย้อนหลัง · ข้ามวันไม่มีข้อมูล = ขาดช่วง) */
export function matchStreak(history: DayMatch[], channelId: string, minPct = MIGRATION_MIN_PCT): number {
  let n = 0; let prev: string | null = null;
  for (let i = history.length - 1; i >= 0; i--) {
    const d = history[i]; const m = d.ch[channelId];
    if (prev) { const gap = (Date.parse(prev) - Date.parse(d.date)) / 86400_000; if (gap > 1.5) break; }
    if (!m || m.pct == null || m.pct < minPct) break;
    n++; prev = d.date;
  }
  return n;
}

export const daysSince = (isoStr: string | null, now = Date.now()) => (isoStr ? Math.max(0, Math.floor((now - Date.parse(isoStr)) / 86400_000)) : 0);

/** ย้อนกลับได้ไหม (ตัดแล้ว · ยังไม่ย้อน · ยังไม่พ้นกำหนด) */
export const canUndoRibbon = (r: RibbonState | undefined, now = Date.now()) => !!r && !r.undone_at && Date.parse(r.undo_until) > now;
/** ร้านนี้ตัดริบบิ้นแล้ว (และยังไม่ย้อน) */
export const ribbonCut = (r: RibbonState | undefined) => !!r && !r.undone_at;
/** ร้านที่ระบบยังส่งยอดขึ้นร้านไม่ได้ (lib/online-stock-push-server: LINE ยังไม่มีตัวส่ง) → ไม่มีปุ่มตัดริบบิ้น */
export const RIBBON_UNSUPPORTED_SHOPS: StockShop[] = ["line_shopping"];

export type GateKey = "matched" | "counted" | "shadow" | "streak" | "exported" | "master";
export type Gate = { key: GateKey; ok: boolean; detail: string; detail_en: string };

/** ด่านก่อนตัดริบบิ้นของร้านหนึ่ง — ครบทุกข้อถึงกดได้ (ยืนยันปิดซิงก์โปรแกรมเดิมถามในหน้ายืนยันตอนกด) */
export function ribbonGates(input: {
  matchedPct: number; countedPct: number; shadowFrom: string | null; streak: number; exported: boolean; masterLive: boolean;
}): { gates: Gate[]; ready: boolean } {
  const gates: Gate[] = [
    { key: "matched", ok: input.matchedPct >= MIGRATION_MIN_PCT, detail: `จับคู่รหัส ${input.matchedPct}%`, detail_en: `Codes matched ${input.matchedPct}%` },
    { key: "counted", ok: input.countedPct >= MIGRATION_MIN_PCT, detail: `ตั้งสต๊อกกลางแล้ว ${input.countedPct}%`, detail_en: `Opening stock set ${input.countedPct}%` },
    { key: "shadow", ok: !!input.shadowFrom, detail: input.shadowFrom ? "เริ่มใช้คู่แล้ว" : "ยังไม่เริ่มใช้คู่", detail_en: input.shadowFrom ? "Side-by-side running" : "Side-by-side not started" },
    { key: "streak", ok: input.streak >= MATCH_STREAK_DAYS, detail: `ยอดตรงกับร้าน ≥ ${MIGRATION_MIN_PCT}% ติดกัน ${input.streak}/${MATCH_STREAK_DAYS} วัน`, detail_en: `Match ≥ ${MIGRATION_MIN_PCT}% for ${input.streak}/${MATCH_STREAK_DAYS} days in a row` },
    { key: "exported", ok: input.exported, detail: input.exported ? "ส่งออกข้อมูลแอปเก่าเก็บไว้แล้ว" : "ยังไม่ได้ส่งออกข้อมูลแอปเก่า", detail_en: input.exported ? "Old app data exported" : "Old app data not exported yet" },
    { key: "master", ok: input.masterLive, detail: input.masterLive ? "สวิตช์ใหญ่ส่งยอดเปิดแล้ว" : "สวิตช์ใหญ่ส่งยอดยังปิด (ให้ทีมเปิดให้)", detail_en: input.masterLive ? "Main send switch is on" : "Main send switch is off (ask the team)" },
  ];
  return { gates, ready: gates.every((g) => g.ok) };
}

/** % จับคู่ / % มียอดในระบบ ของแผนร้านหนึ่ง (สูตรเดียวกับ migrationChecklist) */
export function planPcts(lines: PlanLine[]): { matchedPct: number; countedPct: number } {
  let ignored = 0; let unmatched = 0; let noErp = 0;
  for (const l of lines) { if (l.status === "skip_ignored") ignored++; else if (l.status === "skip_unmatched") unmatched++; else if (l.status === "skip_no_erp") noErp++; }
  const live = Math.max(0, lines.length - ignored);
  const matchedLive = Math.max(0, live - unmatched);
  return {
    matchedPct: live ? Math.round((1 - unmatched / live) * 1000) / 10 : 0,
    countedPct: matchedLive ? Math.round((1 - noErp / matchedLive) * 1000) / 10 : 0,
  };
}

// ───────── ตั้งสต๊อกกลางจากร้านต้นทาง (ข้อ 3: IG ใช้ Lazada / ไฟล์ BigSeller เพราะ Shopee IG ยังไม่ต่อระบบ) ─────────
export type OpeningSourceShop = { shop: StockShop; lines: PlanLine[] };
export type OpeningRow = {
  sku_id: string; sku_code: string | null; pending: number; current: number | null;
  /** ยอดบนร้านแต่ละร้าน (เอาค่ามากสุดของรหัสที่ชี้ SKU เดียวกันในร้านนั้น) */
  shops: Partial<Record<StockShop, number>>;
  /** ยอดที่เสนอ = ยอดบนร้านต้นทาง + รอส่ง (ร้านโชว์แค่ยอดพร้อมขาย) · null = ร้านต้นทางไม่มีรหัสนี้ */
  proposed: number | null;
  /** ร้านอื่นบอกยอด (บวกรอส่งแล้ว) ไม่ตรงกับที่เสนอ → ให้เจ้าของเลือกเอง ห้ามใช้ค่ามากสุดอัตโนมัติ */
  conflict: boolean;
  /** ต่างจากร้านอื่นมากสุดกี่ชิ้น (เรียงรายการที่ต่างมากขึ้นก่อน) */
  gap: number;
  /** ยอดร้านต้นทางดูเป็น "ยอดลอย" (90–100 · ข้อมูลจริง IG Lazada 442 SKU = 100 พอดี) → ค่าเริ่มไม่ตั้ง ให้เจ้าของเลือกเอง */
  suspect: boolean;
  /** ยอดที่เสนอมาจากไหน: ร้านต้นทาง · ไฟล์โปรแกรมเดิม (เติมตัวที่ต้นทางไม่มี · 2026-12-16) · null = ไม่มียอด */
  from?: "source" | "file" | null;
  /** ยอดจากไฟล์ Zort/BigSeller (พร้อมขาย) ถ้าอัปมา */
  file_qty?: number | null;
};

/** SKU นี้มียอดในคลังออนไลน์แล้ว (ตั้งไว้แล้ว / ขายตัดไปแล้ว) — ค่าเริ่มไม่ทับ (เจ้าของเลือก 2026-12-16 ข้อ 3) */
export const openingAlreadySet = (r: Pick<OpeningRow, "current">) => r.current != null && Number.isFinite(r.current) && r.current >= 0;

/** ค่าเริ่มในช่อง "ตั้งเป็น" — ยอดลอย = ไม่ตั้ง · ตั้งไว้แล้ว = ไม่ทับ (เว้นเปิด "ตั้งใหม่ทั้งหมด" ข้อ 5) */
export function openingDefault(r: OpeningRow, overwrite: boolean): number | null {
  if (r.suspect && r.from !== "file") return null;
  if (!overwrite && openingAlreadySet(r)) return null;
  return r.proposed;
}

/** ยอดจากไฟล์โปรแกรมเดิมที่จับคู่ SKU แล้ว (server หาให้ · current = ยอดคลังออนไลน์ตอนนี้) */
export type OpeningFileLine = { sku_id: string; sku_code: string | null; qty: number; current: number | null };

/**
 * เติมจากไฟล์ Zort/BigSeller (เจ้าของเลือก 2026-12-16 ข้อ 2) — เฉพาะ SKU ที่ร้านต้นทางไม่มียอด
 *   แถวที่ต้นทางมียอดแล้ว = ไม่แตะ (จดยอดไฟล์ไว้ดูเทียบ) · SKU ที่ไม่มีในร้านไหนเลย = เพิ่มแถวใหม่
 *   ยอดในไฟล์ = ยอดพร้อมขาย → บวกรอส่ง (เหมือนยอดร้าน) · ติดลบ = 0
 */
export function mergeOpeningFile(rows: OpeningRow[], file: OpeningFileLine[]): OpeningRow[] {
  const byId = new Map(rows.map((r) => [r.sku_id, { ...r }]));
  for (const f of file) {
    const qty = Math.max(0, Math.floor(Number(f.qty) || 0));
    const r = byId.get(f.sku_id);
    if (r) {
      r.file_qty = qty;
      if (r.proposed == null) { r.proposed = qty + Math.max(0, r.pending); r.from = "file"; }
      continue;
    }
    byId.set(f.sku_id, { sku_id: f.sku_id, sku_code: f.sku_code, pending: 0, current: f.current, shops: {}, proposed: qty, conflict: false, gap: 0, suspect: false, from: "file", file_qty: qty });
  }
  return [...byId.values()];
}

// ───────── ✂️ ตัดริบบิ้นทั้งแบรนด์ปุ่มเดียว (เจ้าของเลือก 2026-12-16 แบบ A) ─────────
export type RibbonChannelInput = { id: string; label: string; supported: boolean; ready: boolean; cut: boolean; gates: { ok: boolean; detail: string; detail_en: string }[] };
/** ร้านที่จะตัด / ร้านที่ยังไม่พร้อม (ต้องพร้อมครบทุกร้านถึงกดได้ — ไม่ตัดครึ่ง ๆ กลาง ๆ) / ตัดไปแล้ว / ระบบส่งไม่ได้ (LINE) */
export function brandRibbonPlan<T extends RibbonChannelInput>(channels: T[]) {
  const live = channels.filter((c) => c.supported);
  const targets = live.filter((c) => !c.cut);
  const blocked = targets.filter((c) => !c.ready);
  return {
    targets, blocked,
    already: live.filter((c) => c.cut),
    unsupported: channels.filter((c) => !c.supported),
    ready: targets.length > 0 && blocked.length === 0,
  };
}
/** เผื่อ (กันของไว้ไม่โชว์บนร้าน) ที่แนะนำตอนตัดริบบิ้น — เหลือ 3 โชว์ 2 (ข้อ 7) */
export const RIBBON_BUFFER_DEFAULT = 1;
export const RIBBON_BUFFER_MAX = 20;

// ───────── โหมดโปร: ดึงออเดอร์ Shopee/Lazada ถี่ขึ้นชั่วคราว (ข้อ 8) ─────────
export const PROMO_KEY = "order_pull_promo";
/** ดึงทุกกี่นาทีตอนเปิดโหมดโปร (ปกติ 15 นาที) */
export const PROMO_EVERY_MIN = 5;
/** ระยะที่เลือกได้ (ชั่วโมง) — หมดเวลาแล้วปิดเอง กันลืมเปิดค้าง */
export const PROMO_HOURS = [6, 24, 72] as const;
export type PromoState = { until: string | null; by: string | null; last_pull: string | null };
export function normalizePromo(raw: unknown): PromoState {
  const o = obj(raw);
  return { until: iso(o.until), by: str(o.by), last_pull: iso(o.last_pull) };
}
export const promoActive = (p: PromoState, now = Date.now()) => !!p.until && Date.parse(p.until) > now;
/** ถึงรอบดึงหรือยัง (ตัวตั้งเวลาวิ่งทุก 2 นาที · ดึงจริงทุก PROMO_EVERY_MIN) */
export const promoDue = (p: PromoState, now = Date.now()) => promoActive(p, now) && (!p.last_pull || now - Date.parse(p.last_pull) >= PROMO_EVERY_MIN * 60_000 - 30_000);
/** ช่วงยอดที่สงสัยว่าเป็นยอดลอย/ยอดสมมติ (ห้ามเอาไปเป็นยอดจริงเงียบ ๆ) */
export const PLACEHOLDER_MIN = 90;
export const PLACEHOLDER_MAX = 100;
/**
 * ร้านที่โชว์ให้ดูแต่ไม่นับว่า "ไม่ตรงกัน" — LINE: ข้อมูลจริง 2026-12-14 ยอดบน LINE ไม่ตรง Shopee 2,578/5,136 SKU
 * (โปรแกรมเดิมไม่ได้ซิงก์ยอด LINE จริง) ถ้านับจะท่วมรายการที่ต้องตรวจ
 */
export const OPENING_IGNORE_SHOPS: StockShop[] = ["line_shopping"];
/** ต่างกันเกินกี่ชิ้นถึงเรียกว่า "ต่างมาก" (ตัวกรองแรกในตาราง) */
export const OPENING_BIG_GAP = 2;

export function buildOpening(source: StockShop, shops: OpeningSourceShop[]): OpeningRow[] {
  const by = new Map<string, OpeningRow>();
  for (const s of shops) for (const l of s.lines) {
    if (!l.sku_id || l.shop_now == null || l.status === "skip_ignored") continue;
    const r = by.get(l.sku_id) ?? { sku_id: l.sku_id, sku_code: l.sku_code, pending: l.pending, current: l.erp, shops: {}, proposed: null, conflict: false, gap: 0, suspect: false };
    r.shops[s.shop] = Math.max(r.shops[s.shop] ?? 0, l.shop_now);
    if (!r.sku_code && l.sku_code) r.sku_code = l.sku_code;
    by.set(l.sku_id, r);
  }
  const out = [...by.values()].map((r) => {
    const src = r.shops[source];
    const proposed = src == null ? null : Math.max(0, src) + Math.max(0, r.pending);
    const others = (Object.entries(r.shops) as [StockShop, number][]).filter(([k]) => k !== source && !OPENING_IGNORE_SHOPS.includes(k)).map(([, v]) => Math.max(0, v) + Math.max(0, r.pending));
    const gap = proposed == null ? 0 : Math.max(0, ...others.map((v) => Math.abs(v - proposed)));
    const suspect = src != null && src >= PLACEHOLDER_MIN && src <= PLACEHOLDER_MAX;
    return { ...r, proposed, gap, suspect, conflict: proposed != null && gap > 0 };
  });
  return out.sort((a, b) => b.gap - a.gap || (a.sku_code ?? "").localeCompare(b.sku_code ?? ""));
}
