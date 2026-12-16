/**
 * โหมดทดลองนับ (ของกลาง · pure ไม่มี React/ฐานข้อมูล — ใช้ได้ทั้งหน้าจอ API และเทสต์)
 *   เจ้าของเลือก 2026-12-16 (ข้อ 1.1-1.3): "โหมดทดลองนับ จะได้รู้ว่าระบบทำงานได้ดีไหม"
 *
 *   ไม่ใช่ระบบนับที่สอง: รอบทดลอง = รอบนับเดิม (erp_stock_counts) ที่ติดธง is_trial
 *     - นับ/สแกน/บันทึกได้เหมือนรอบจริง (กติกา lib/stock-count-round ใช้ตามเดิม)
 *     - ปรับสต๊อกจริงไม่ได้ (ฐานข้อมูลกันที่ trigger erp_stock_counts_trial_guard) · ไม่สร้าง SKU จริงจากสินค้าใหม่
 *     - ไม่เข้ารายงาน/สถานะผังคลัง/แดชบอร์ด/เตือนรอบค้าง/ส่วนนับจากผัง
 *   trial_log (jsonb บนรอบ) = ตัวนับเหตุการณ์ที่หน้าจอส่งมา: สแกนติด/ไม่ติด · เลือกเอง · เข้าช่อง
 *   trialHealth() = รายงานสุขภาพระบบตอนจบรอบ
 * ใช้ที่: app/api/inventory/count/trial/route.ts · app/inventory/count/trial-bar.tsx · lib/stock-count-trial-server.ts
 */
import { lineCounted, type RoundLine, type SkippedBin } from "@/lib/stock-count-round";

export type TrialEventKind = "scan_ok" | "scan_miss" | "pick" | "bin";
export type TrialEvent = { k: TrialEventKind; code?: string | null; loc?: string | null; at?: string };
export type TrialHit = { code: string | null; loc: string | null; at: string };
export type TrialLog = {
  scan_ok?: number; scan_miss?: number; pick?: number;
  scan_miss_list?: TrialHit[]; pick_list?: TrialHit[];
  /** ลำดับการเข้าช่อง (เวลาเข้า) — ใช้คิดเวลาต่อช่อง */
  bins?: { loc: string | null; at: string }[];
  first_at?: string | null; last_at?: string | null;
};

/** ช่วงเงียบเกินนี้ = พัก ไม่คิดเป็นเวลานับช่อง */
export const TRIAL_IDLE_GAP_MS = 30 * 60_000;
/** เกณฑ์สแกนติด: ≥ ok = ดี · ≥ warn = พอใช้ · ต่ำกว่า = ต้องแก้ */
export const SCAN_RATE_OK = 95;
export const SCAN_RATE_WARN = 80;

export type TrialHealth = {
  scan: { ok: number; miss: number; total: number; rate: number | null; tone: "good" | "warn" | "bad" | null; misses: { code: string; times: number; bins: string[] }[] };
  picks: { total: number; items: { code: string; times: number }[] };
  /** นับแบบ "ยังไม่มีบนผัง" (ไม่มีรหัสช่อง) */
  offMap: { lines: number; skus: string[] };
  skipped: SkippedBin[];
  /** ช่องบนผังของคลังนี้ (ถ้ารู้) */
  bins: { total: number | null; counted: number; missing: string[] };
  /** สินค้าที่หาในระบบไม่เจอ = เพิ่มเป็นสินค้าใหม่ + รหัสที่สแกนไม่เจอ (ไม่ซ้ำ) */
  notFound: { newItems: number; codes: number };
  /** SKU ที่นับแล้วแต่ไม่มีบาร์โค้ดในระบบ */
  noBarcode: string[];
  time: { bins: number; avgSec: number | null; totalMin: number; slowest: { loc: string; sec: number }[] };
  counted: { lines: number; skus: number };
};

const ms = (s: string | null | undefined) => { const t = s ? Date.parse(s) : NaN; return isFinite(t) ? t : null; };
const up = (s: string | null | undefined) => (s ?? "").trim().toUpperCase();

/** เวลาต่อช่อง: เข้าช่อง → เข้าช่องถัดไป (เงียบเกิน 30 นาที = พัก ไม่คิด) · ช่องสุดท้าย = ถึงเหตุการณ์ล่าสุด */
export function binDurations(log: TrialLog): Map<string, number> {
  const seq = (log.bins ?? []).map((b) => ({ loc: b.loc ? up(b.loc) : "", t: ms(b.at) })).filter((b): b is { loc: string; t: number } => b.t != null).sort((a, b) => a.t - b.t);
  const last = ms(log.last_at);
  const out = new Map<string, number>();
  for (let i = 0; i < seq.length; i++) {
    const end = i + 1 < seq.length ? seq[i + 1].t : last;
    if (end == null || !seq[i].loc) continue;
    const d = end - seq[i].t;
    if (d <= 0 || d > TRIAL_IDLE_GAP_MS) continue;
    out.set(seq[i].loc, (out.get(seq[i].loc) ?? 0) + d);
  }
  return out;
}

export function scanTone(rate: number | null): "good" | "warn" | "bad" | null {
  if (rate == null) return null;
  return rate >= SCAN_RATE_OK ? "good" : rate >= SCAN_RATE_WARN ? "warn" : "bad";
}

function groupHits(list: TrialHit[] | undefined) {
  const m = new Map<string, { code: string; times: number; bins: Set<string> }>();
  for (const h of list ?? []) {
    const code = (h.code ?? "").trim();
    if (!code) continue;
    const k = code.toUpperCase();
    const cur = m.get(k) ?? { code, times: 0, bins: new Set<string>() };
    cur.times += 1; if (h.loc) cur.bins.add(h.loc);
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.times - a.times || a.code.localeCompare(b.code));
}

export function trialHealth(input: {
  log: TrialLog | null | undefined;
  lines: RoundLine[];
  newItems: number;
  skipped?: SkippedBin[] | null;
  /** ช่องบนผังของคลังนี้ (null = ไม่รู้ / ยังไม่วาดผัง) */
  layoutBins?: string[] | null;
  /** product_id → บาร์โค้ด (ว่าง = ไม่มี) */
  barcodes?: Map<string, string | null>;
}): TrialHealth {
  const log = input.log ?? {};
  const ok = Number(log.scan_ok ?? 0) || 0, miss = Number(log.scan_miss ?? 0) || 0, total = ok + miss;
  const rate = total ? Math.round((ok / total) * 1000) / 10 : null;
  const counted = input.lines.filter(lineCounted);
  const offMapLines = counted.filter((l) => !(l.location_code ?? "").trim());
  const countedBins = new Set(counted.map((l) => up(l.location_code)).filter(Boolean));
  const skipped = (input.skipped ?? []).filter((s) => s && s.code);
  const skippedSet = new Set(skipped.map((s) => up(s.code)));
  const layout = input.layoutBins ?? null;
  const missing = layout ? layout.filter((c) => !countedBins.has(up(c)) && !skippedSet.has(up(c))) : [];
  const durs = binDurations(log);
  const durList = [...durs].map(([loc, d]) => ({ loc, sec: Math.round(d / 1000) }));
  const totalMs = [...durs.values()].reduce((s, d) => s + d, 0);
  const missGroups = groupHits(log.scan_miss_list);
  const skuIds = [...new Set(counted.filter((l) => l.product_id).map((l) => l.product_id as string))];
  const noBarcode = input.barcodes
    ? [...new Set(counted.filter((l) => l.product_id && !(input.barcodes!.get(l.product_id) ?? "").trim()).map((l) => l.product_sku ?? "—"))].sort()
    : [];
  return {
    scan: { ok, miss, total, rate, tone: scanTone(rate), misses: missGroups.slice(0, 50).map((g) => ({ code: g.code, times: g.times, bins: [...g.bins].slice(0, 5) })) },
    picks: { total: Number(log.pick ?? 0) || 0, items: groupHits(log.pick_list).slice(0, 50).map((g) => ({ code: g.code, times: g.times })) },
    offMap: { lines: offMapLines.length, skus: [...new Set(offMapLines.map((l) => l.product_sku ?? "—"))].sort().slice(0, 50) },
    skipped,
    bins: { total: layout ? layout.length : null, counted: countedBins.size, missing: missing.slice(0, 100) },
    notFound: { newItems: input.newItems, codes: missGroups.length },
    noBarcode: noBarcode.slice(0, 100),
    time: {
      bins: durs.size,
      avgSec: durs.size ? Math.round(totalMs / durs.size / 1000) : null,
      totalMin: Math.round(totalMs / 60_000),
      slowest: durList.sort((a, b) => b.sec - a.sec).slice(0, 5),
    },
    counted: { lines: counted.length, skus: skuIds.length },
  };
}

/** วินาที → "1 นาที 5 วินาที" / "1 min 5 s" */
export function fmtDuration(sec: number | null, en = false): string {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60), s = sec % 60;
  if (en) return m ? `${m} min ${s} s` : `${s} s`;
  return m ? `${m} นาที ${s} วินาที` : `${s} วินาที`;
}

/** ตรวจ/ทำความสะอาดเหตุการณ์จากหน้าจอ (สูงสุด 200 ต่อครั้ง) */
export function cleanTrialEvents(raw: unknown): TrialEvent[] {
  if (!Array.isArray(raw)) return [];
  const kinds = new Set<TrialEventKind>(["scan_ok", "scan_miss", "pick", "bin"]);
  const s = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  return raw.slice(0, 200).flatMap((e) => {
    if (!e || typeof e !== "object") return [];
    const r = e as Record<string, unknown>;
    if (!kinds.has(r.k as TrialEventKind)) return [];
    const at = s(r.at, 40);
    return [{ k: r.k as TrialEventKind, code: s(r.code, 80), loc: s(r.loc, 80), ...(at && isFinite(Date.parse(at)) ? { at } : {}) }];
  });
}
