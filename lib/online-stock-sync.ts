/**
 * แผนส่งยอดสต็อกขึ้นร้าน (ข้อ 4+5 รอบซิงก์ · เจ้าของเลือก 2026-11-30) — กติกาล้วน (เทสต์ lib/__tests__/online-stock-sync.test.ts)
 *
 * ยอดที่จะส่ง = คลังออนไลน์ในระบบ (WH-ONLINE) − รอส่ง − เผื่อ (ต่อร้าน) · ไม่ติดลบ
 *   รุ่นที่ตั้ง "ยอดลอย" (สินค้าสั่งผลิต) = ส่งยอดลอยนั้นแทน (ไม่ขึ้นหมด)
 * ⚠️ กันพัง:
 *   - SKU ที่ยังไม่มียอดในระบบ (ไม่เคยนับ) = ไม่ส่ง (ส่งไปจะกลายเป็น 0 ทั้งร้าน ขายไม่ได้)
 *   - รหัสที่ยังไม่จับคู่ / ตั้งไม่ต้องจับคู่ = ไม่ส่ง
 *   - หลายรหัสบนร้านชี้ SKU เดียว (เช่น ไซซ์ S/M/L ของสีเดียว) = "แชร์ยอด" — ตั้งต่อร้านได้ (SHARE_MODES):
 *       split (ค่าเริ่ม · กันขายเกิน) = แบ่งยอดเท่า ๆ กัน เศษให้รหัสแรกตามลำดับรหัส · full = ส่งยอดเต็มทุกรหัส (ขายรวมกันอาจเกิน)
 *       ยอดลอย (สินค้าสั่งผลิต) ไม่แบ่ง — ส่งเต็มทุกรหัส
 *   - โหมดของร้าน: off ไม่ทำอะไร · dry_run คิดแผนให้ดูอย่างเดียว · live ส่งจริง (เปิดได้เมื่อปิดซิงก์ใน BigSeller แล้ว + เจ้าของอนุญาต)
 */
import { ONLINE_STOCK_SHOPS, type StockShop } from "@/lib/online-stock";

export const SYNC_MODES = ["off", "dry_run", "live"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];
/** เจ้าของถาม "ทดลองคืออะไร" (2026-12-01) → เปลี่ยนเป็น "ดูตัวอย่าง" + คำอธิบายต่อโหมด */
export const SYNC_MODE_LABEL: Record<SyncMode, string> = { off: "ปิด", dry_run: "ดูตัวอย่าง", live: "ส่งจริง" };
export const SYNC_MODE_HINT: Record<SyncMode, string> = {
  off: "ไม่คิด ไม่ส่ง",
  dry_run: "ระบบคิดให้ดูว่าถ้าส่งตอนนี้ร้านจะเปลี่ยนเป็นเท่าไร แต่ไม่ส่งจริง (ไว้เทียบกับโปรแกรมเดิม)",
  live: "ส่งยอดขึ้นร้านจริงอัตโนมัติ",
};
export const isSyncMode = (m: unknown): m is SyncMode => (SYNC_MODES as readonly string[]).includes(String(m));

export const SHARE_MODES = ["split", "full"] as const;
export type ShareMode = (typeof SHARE_MODES)[number];
export const SHARE_MODE_LABEL: Record<ShareMode, string> = { split: "แบ่งเท่ากัน", full: "ส่งเต็มทุกรหัส" };
export const isShareMode = (m: unknown): m is ShareMode => (SHARE_MODES as readonly string[]).includes(String(m));
export const SHARE_MODE_KEY = "online_stock_share_mode";
/** ค่าที่เก็บ { channelId: mode } → mode ของร้านนี้ (ไม่ได้ตั้ง = split) */
export function shareModeOf(raw: unknown, channelId: string): ShareMode {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  return isShareMode(o[channelId]) ? o[channelId] as ShareMode : "split";
}

export type SyncChannel = { id: string; brand_id: string; shop: StockShop; label: string; mode: SyncMode; buffer_qty: number; share_mode?: ShareMode };

export type PlanStatus = "up" | "down" | "same" | "skip_no_erp" | "skip_unmatched" | "skip_ignored";
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  up: "เพิ่มขึ้น", down: "ลดลง", same: "เท่าเดิม",
  skip_no_erp: "ข้าม: ยังไม่ได้นับยอดในระบบ", skip_unmatched: "ข้าม: ยังไม่จับคู่รหัส", skip_ignored: "ข้าม: ตั้งไม่ต้องจับคู่",
};

export type PlanInputCode = { shop: StockShop; code: string; brand_id: string | null; stock: number | null; sku_id: string | null; via: "mapping" | "code" | "ignored" | "none"; listing_ids?: string[] };
export type PlanInputSku = { sku_id: string; code: string; parent_id: string | null; erp: number | null; pending: number };
export type FloatRules = { parents: Record<string, number> };

export type PlanLine = {
  shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; sku_code: string | null;
  shop_now: number | null; erp: number | null; pending: number; buffer: number;
  send: number | null; floating: boolean; shared: number; status: PlanStatus;
  /** รายการบนร้านที่มีรหัสนี้ (ตอนส่งจริงต้องส่งทุกรายการ) */
  listing_ids?: string[];
};

const toInt = (n: number) => Math.max(0, Math.floor(n));

export function buildSyncPlan(
  codes: PlanInputCode[], skus: Map<string, PlanInputSku>, channel: Pick<SyncChannel, "brand_id" | "shop" | "buffer_qty" | "share_mode">, floats: FloatRules,
): PlanLine[] {
  const mine = codes.filter((c) => c.shop === channel.shop && c.brand_id === channel.brand_id);
  const sharedCount = new Map<string, number>();
  for (const c of mine) if (c.sku_id) sharedCount.set(c.sku_id, (sharedCount.get(c.sku_id) ?? 0) + 1);
  // ลำดับของรหัสใน SKU เดียวกัน (เรียงตามรหัส) — ใช้แบ่งเศษ
  const rankOf = new Map<string, number>();
  const bySku = new Map<string, string[]>();
  for (const c of mine) if (c.sku_id) (bySku.get(c.sku_id) ?? bySku.set(c.sku_id, []).get(c.sku_id)!).push(c.code);
  for (const list of bySku.values()) [...list].sort((a, b) => a.localeCompare(b)).forEach((code, i) => rankOf.set(code, i));
  const split = (channel.share_mode ?? "split") === "split";
  const buffer = toInt(channel.buffer_qty || 0);
  return mine.map((c): PlanLine => {
    const sku = c.sku_id ? skus.get(c.sku_id) : undefined;
    const base = { listing_ids: c.listing_ids ?? [], shop: c.shop, code: c.code, brand_id: c.brand_id, sku_id: c.sku_id, sku_code: sku?.code ?? null, shop_now: c.stock, erp: sku?.erp ?? null, pending: sku?.pending ?? 0, buffer, floating: false, shared: c.sku_id ? sharedCount.get(c.sku_id) ?? 1 : 0 };
    if (c.via === "ignored") return { ...base, send: null, status: "skip_ignored" };
    if (!c.sku_id || !sku) return { ...base, send: null, status: "skip_unmatched" };
    const fl = sku.parent_id != null ? floats.parents[sku.parent_id] : undefined;
    let send: number;
    if (fl != null) send = toInt(fl);
    else if (sku.erp == null) return { ...base, send: null, status: "skip_no_erp" };
    else {
      send = toInt(sku.erp - sku.pending - buffer);
      const k = sharedCount.get(c.sku_id) ?? 1;
      if (split && k > 1) { const r = rankOf.get(c.code) ?? 0; send = Math.floor(send / k) + (r < send % k ? 1 : 0); }
    }
    const now = c.stock;
    const status: PlanStatus = now == null || send > now ? "up" : send < now ? "down" : "same";
    return { ...base, send, floating: fl != null, status };
  });
}

export type PlanSummary = { total: number; up: number; down: number; same: number; to_zero: number; skip_no_erp: number; skip_unmatched: number; skip_ignored: number; shared: number; floating: number };
export function summarizePlan(lines: PlanLine[]): PlanSummary {
  const s: PlanSummary = { total: lines.length, up: 0, down: 0, same: 0, to_zero: 0, skip_no_erp: 0, skip_unmatched: 0, skip_ignored: 0, shared: 0, floating: 0 };
  for (const l of lines) {
    s[l.status]++;
    if (l.send === 0 && (l.shop_now ?? 0) > 0) s.to_zero++;
    if (l.shared > 1) s.shared++;
    if (l.floating) s.floating++;
  }
  return s;
}

/** รายการที่จะส่งจริง (เปลี่ยน + ส่งได้) */
export const linesToSend = (lines: PlanLine[]) => lines.filter((l) => l.send != null && (l.status === "up" || l.status === "down"));

// ───────── ยอดลอยรายรุ่น (ui_config) ─────────
export const FLOAT_RULES_KEY = "online_stock_float_rules";
export const FLOAT_MAX = 9999;
export function normalizeFloatRules(raw: unknown): FloatRules {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const p = o.parents && typeof o.parents === "object" && !Array.isArray(o.parents) ? o.parents as Record<string, unknown> : {};
  const parents: Record<string, number> = {};
  for (const [k, v] of Object.entries(p)) { const n = Math.floor(Number(v)); if (k && Number.isFinite(n) && n >= 0 && n <= FLOAT_MAX) parents[k] = n; }
  return { parents };
}
export function setParentFloat(rules: FloatRules, parentId: string, qty: number | null): FloatRules {
  const parents = { ...rules.parents };
  if (qty == null || !Number.isFinite(qty) || qty < 0) delete parents[parentId]; else parents[parentId] = Math.min(FLOAT_MAX, Math.floor(qty));
  return { parents };
}

// ───────── โปรแกรมซิงก์สต็อกภายนอกรายแบรนด์ (เจ้าของบอก 2026-12-01: Louis Montini = Zort · IG International = BigSeller) ─────────
// ส่งจริงของแบรนด์ไหน = ต้องยืนยันว่า "ปิดซิงก์สต็อกในโปรแกรมนั้นแล้ว" ก่อน (กันสองระบบส่งยอดทับกัน) + สวิตช์ใหญ่ ONLINE_STOCK_LIVE=1
export const EXTERNAL_SYNC_KEY = "online_stock_external_sync";
export const EXTERNAL_TOOLS = ["zort", "bigseller", "none"] as const;
export type ExternalTool = (typeof EXTERNAL_TOOLS)[number];
export const EXTERNAL_TOOL_LABEL: Record<ExternalTool, string> = { zort: "Zort", bigseller: "BigSeller", none: "ไม่มี" };
export type ExternalSync = { tool: ExternalTool; off_at: string | null; off_by: string | null };
const isTool = (t: unknown): t is ExternalTool => (EXTERNAL_TOOLS as readonly string[]).includes(String(t));

/** ค่าที่เก็บ { brandId: { tool, off_at, off_by } } → ตารางที่ใช้ได้ (ผิดรูป = ทิ้ง) */
export function normalizeExternalSync(raw: unknown): Record<string, ExternalSync> {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const out: Record<string, ExternalSync> = {};
  for (const [k, v] of Object.entries(o)) {
    const x = v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
    if (!k || !x || !isTool(x.tool)) continue;
    const off = typeof x.off_at === "string" && !Number.isNaN(Date.parse(x.off_at)) ? x.off_at : null;
    out[k] = { tool: x.tool, off_at: x.tool === "none" ? null : off, off_by: typeof x.off_by === "string" ? x.off_by : null };
  }
  return out;
}
/** แบรนด์นี้ยังมีโปรแกรมภายนอกซิงก์อยู่ไหม (ไม่รู้ = ถือว่ายังซิงก์อยู่ ปลอดภัยไว้ก่อน) */
export function externalStillSyncing(ext: Record<string, ExternalSync>, brandId: string): boolean {
  const e = ext[brandId];
  if (!e) return true;
  return e.tool !== "none" && !e.off_at;
}
/** ส่งจริงของแบรนด์นี้เปิดได้ไหม: สวิตช์ใหญ่เปิด + ไม่มีโปรแกรมภายนอกซิงก์อยู่ */
export const liveAllowedFor = (masterOn: boolean, ext: Record<string, ExternalSync>, brandId: string) => masterOn && !externalStillSyncing(ext, brandId);
/** ข้อความสั้น "ซิงก์ด้วยอะไร" ของแบรนด์ */
export function externalLabel(ext: Record<string, ExternalSync>, brandId: string): string {
  const e = ext[brandId];
  if (!e) return "ยังไม่ระบุโปรแกรมซิงก์";
  if (e.tool === "none") return "ไม่มีโปรแกรมอื่นซิงก์";
  return e.off_at ? `ปิดซิงก์ใน ${EXTERNAL_TOOL_LABEL[e.tool]} แล้ว` : `${EXTERNAL_TOOL_LABEL[e.tool]} ยังซิงก์อยู่`;
}

export const isSyncShop = (s: string): s is StockShop => (ONLINE_STOCK_SHOPS as readonly string[]).includes(s);

// ───────── เช็กลิสต์ก่อนย้ายระบบรายร้าน (สต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 5) ─────────
export const MIGRATION_MIN_PCT = 95;
export type ChecklistItem = { key: "matched" | "counted" | "compare" | "external_off"; label: string; ok: boolean; detail: string };
/** ครบทุกข้อ = พร้อมย้าย (การส่งจริงยังต้องผ่านล็อก 3 ชั้นเดิม: สวิตช์ใหญ่ · ยืนยันปิดโปรแกรมเดิม · โหมดส่งจริง) */
export function migrationChecklist(s: PlanSummary, comparePct: number | null, externalOff: boolean, toolLabel: string): { items: ChecklistItem[]; ready: boolean } {
  const live = Math.max(0, s.total - s.skip_ignored);
  const matchedPct = live ? Math.round((1 - s.skip_unmatched / live) * 1000) / 10 : 0;
  const matchedLive = Math.max(0, live - s.skip_unmatched);
  const countedPct = matchedLive ? Math.round((1 - s.skip_no_erp / matchedLive) * 1000) / 10 : 0;
  const items: ChecklistItem[] = [
    { key: "matched", label: "จับคู่รหัสร้านครบ", ok: matchedPct >= MIGRATION_MIN_PCT, detail: `${matchedPct}%` },
    { key: "counted", label: "มียอดในคลังออนไลน์", ok: countedPct >= MIGRATION_MIN_PCT, detail: `${countedPct}%` },
    { key: "compare", label: `ยอดตรงกับ ${toolLabel}`, ok: comparePct != null && comparePct >= MIGRATION_MIN_PCT, detail: comparePct == null ? "ยังไม่เคยเทียบ" : `${comparePct}%` },
    { key: "external_off", label: `ปิดซิงก์ใน ${toolLabel} แล้ว`, ok: externalOff, detail: externalOff ? "ยืนยันแล้ว" : "ยังไม่ยืนยัน" },
  ];
  return { items, ready: items.every((i) => i.ok) };
}
