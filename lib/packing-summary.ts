/**
 * 📊 สรุปการทำงานของสถานีแพ็ค (สเปก 6 ธ.ค. ข้อ 6.2) — คำนวณล้วน ไม่มี UI ไม่ยิง DB · เทสต์ lib/__tests__/packing-summary.test.ts
 * ข้อมูลเข้า = บันทึกการแพ็ค (packing_sessions สถานะ done/problem) + เวลาสั่ง/ขนส่ง/กำหนดส่งของออเดอร์
 *   เวลาแพ็คนับเฉพาะ "แพ็คเสร็จ" · แต่ละใบนับไม่เกินเพดาน capSec (ข้อเสนอ 4: เกิน = เครื่องค้าง/พัก)
 *   ส่งด่วน 2 กลุ่ม (เจ้าของยืนยัน): Instant (ขนส่ง instant · ต้องแพ็คภายใน 2 ชม. นับจากเวลาสั่ง) · "ส่งวันนี้" (กำหนดส่งวันเดียวกับวันที่แพ็ค)
 *   กดมือ = มีรายการที่ติ๊กเอง (ไม่ได้ยิงบาร์โค้ด) อย่างน้อย 1 รายการ
 */
import { isAlarmCarrier } from "@/lib/packing-urgent";

export const INSTANT_LIMIT_SEC = 2 * 3600;
const BKK = 7 * 3600_000;

export type PackSummaryInput = {
  id: string; order_id: string; order_no: string | null; status: string;
  packer_id: string | null; packer_name: string | null; station: string | null; platform: string | null;
  started_at: string; finished_at: string | null; duration_sec: number;
  problem: string | null; has_clip: boolean;
  ordered_at: string | null; ship_by_at: string | null; carrier: string | null;
  /** รหัสสินค้าที่ติ๊กเอง (ไม่ได้ยิง) */ manual_codes: string[];
};

export type PackSummaryOrder = Pick<PackSummaryInput, "id" | "order_id" | "order_no" | "status" | "packer_name" | "station" | "platform" | "finished_at" | "duration_sec" | "has_clip"> & { reason?: string };
export type PackGroupStat = { count: number; avgSec: number };
export type PackSummary = {
  count: number; done: number; problem: number;
  totalSec: number; avgSec: number; medianSec: number;
  slowest: PackSummaryOrder | null; fastest: PackSummaryOrder | null;
  packers: { id: string | null; name: string; count: number; totalSec: number; avgSec: number }[];
  daily: { day: string; count: number; totalSec: number; avgSec: number }[];
  instant: PackGroupStat & { onTime: number; onTimePct: number | null; late: PackSummaryOrder[] };
  shipToday: PackGroupStat; normal: PackGroupStat;
  manual: { count: number; pct: number; topCodes: { code: string; count: number }[]; topPlatforms: { name: string; count: number }[]; orders: PackSummaryOrder[] };
  review: PackSummaryOrder[];
};

/** วันที่เวลาไทย YYYY-MM-DD */
export const bkkDay = (iso: string | null | undefined): string | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t + BKK).toISOString().slice(0, 10) : null;
};

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const avg = (xs: number[]): number => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const pick = (r: PackSummaryInput, reason?: string): PackSummaryOrder => ({
  id: r.id, order_id: r.order_id, order_no: r.order_no, status: r.status, packer_name: r.packer_name, station: r.station,
  platform: r.platform, finished_at: r.finished_at, duration_sec: r.duration_sec, has_clip: r.has_clip, ...(reason ? { reason } : {}),
});
const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

/** แพ็คทัน Instant ไหม (เสร็จภายใน 2 ชม. นับจากลูกค้าสั่ง) — ไม่รู้เวลาสั่ง = null */
export function instantOnTime(r: Pick<PackSummaryInput, "ordered_at" | "finished_at">): boolean | null {
  const o = r.ordered_at ? Date.parse(r.ordered_at) : NaN, f = r.finished_at ? Date.parse(r.finished_at) : NaN;
  if (!Number.isFinite(o) || !Number.isFinite(f)) return null;
  return f - o <= INSTANT_LIMIT_SEC * 1000;
}

export function summarizePacking(rows: PackSummaryInput[], opts: { capSec: number; problemLabel?: (k: string | null) => string | null; lang?: "th" | "en" }): PackSummary {
  const t = (th: string, en: string) => (opts.lang === "en" ? en : th);
  const cap = Math.max(60, opts.capSec);
  const live = rows.filter((r) => r.status === "done" || r.status === "problem");
  const done = live.filter((r) => r.status === "done" && r.duration_sec > 0);
  const secOf = (r: PackSummaryInput) => Math.min(cap, Math.max(0, r.duration_sec));
  const secs = done.map(secOf);
  const med = median(secs);
  const sorted = [...done].sort((a, b) => a.duration_sec - b.duration_sec);

  const pk = new Map<string, { id: string | null; name: string; secs: number[] }>();
  const dy = new Map<string, number[]>();
  for (const r of done) {
    const k = r.packer_id ?? `name:${r.packer_name ?? "-"}`;
    const p = pk.get(k) ?? pk.set(k, { id: r.packer_id, name: r.packer_name ?? t("ไม่ทราบชื่อ", "Unknown"), secs: [] }).get(k)!;
    p.secs.push(secOf(r));
    const d = bkkDay(r.finished_at ?? r.started_at);
    if (d) (dy.get(d) ?? dy.set(d, []).get(d)!).push(secOf(r));
  }

  const isInstant = (r: PackSummaryInput) => isAlarmCarrier(r.carrier);
  const isToday = (r: PackSummaryInput) => !isInstant(r) && !!r.ship_by_at && bkkDay(r.ship_by_at) === bkkDay(r.finished_at ?? r.started_at);
  const inst = done.filter(isInstant), today = done.filter(isToday), normal = done.filter((r) => !isInstant(r) && !isToday(r));
  const instJudged = live.filter(isInstant).map((r) => ({ r, ok: instantOnTime(r) })).filter((x) => x.ok !== null);
  const onTime = instJudged.filter((x) => x.ok).length;

  const manualRows = live.filter((r) => r.manual_codes.length > 0);
  const codeCount = new Map<string, number>(), platCount = new Map<string, number>();
  for (const r of manualRows) {
    for (const c of new Set(r.manual_codes)) codeCount.set(c, (codeCount.get(c) ?? 0) + 1);
    const p = r.platform ?? t("ไม่ระบุร้าน", "No shop");
    platCount.set(p, (platCount.get(p) ?? 0) + 1);
  }

  // ควรตรวจ: มีปัญหา · นานเกินเพดาน (เครื่องค้าง/พัก?) · ช้ากว่าปกติ 3 เท่า (และเกิน 2 นาที) · ไม่มีคลิป
  const review: PackSummaryOrder[] = [];
  for (const r of live) {
    const why: string[] = [];
    const noClip = t("ไม่มีคลิป", "No clip");
    if (r.status === "problem") why.push(`${t("มีปัญหา", "Problem")}${opts.problemLabel?.(r.problem) ? `: ${opts.problemLabel(r.problem)}` : ""}`);
    if (r.duration_sec > cap) why.push(t("นานเกินเพดาน (เครื่องค้าง/พัก?)", "Over the time cap (device stuck / break?)"));
    else if (r.status === "done" && med > 0 && r.duration_sec > med * 3 && r.duration_sec > 120) why.push(t("ช้ากว่าปกติมาก", "Much slower than usual"));
    if (!r.has_clip) why.push(noClip);
    if (why.length && (why.length > 1 || why[0] !== noClip)) review.push(pick(r, why.join(" · ")));
  }
  review.sort((a, b) => b.duration_sec - a.duration_sec);

  return {
    count: live.length, done: live.filter((r) => r.status === "done").length, problem: live.filter((r) => r.status === "problem").length,
    totalSec: secs.reduce((a, b) => a + b, 0), avgSec: avg(secs), medianSec: med,
    slowest: sorted.length ? pick(sorted[sorted.length - 1]) : null, fastest: sorted.length ? pick(sorted[0]) : null,
    packers: [...pk.values()].map((p) => ({ id: p.id, name: p.name, count: p.secs.length, totalSec: p.secs.reduce((a, b) => a + b, 0), avgSec: avg(p.secs) })).sort((a, b) => b.count - a.count),
    daily: [...dy.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, xs]) => ({ day, count: xs.length, totalSec: xs.reduce((a, b) => a + b, 0), avgSec: avg(xs) })),
    instant: { count: inst.length, avgSec: avg(inst.map(secOf)), onTime, onTimePct: instJudged.length ? Math.round((onTime / instJudged.length) * 100) : null, late: instJudged.filter((x) => !x.ok).map((x) => pick(x.r, t("แพ็คเกิน 2 ชม.", "Packed after 2 h"))) },
    shipToday: { count: today.length, avgSec: avg(today.map(secOf)) },
    normal: { count: normal.length, avgSec: avg(normal.map(secOf)) },
    manual: { count: manualRows.length, pct: live.length ? Math.round((manualRows.length / live.length) * 1000) / 10 : 0, topCodes: top(codeCount, 8).map(([code, count]) => ({ code, count })), topPlatforms: top(platCount, 5).map(([name, count]) => ({ name, count })), orders: manualRows.map((r) => pick(r)) },
    review: review.slice(0, 50),
  };
}

/** ข้อความเวลารวม เช่น 67230 → "18 ชม. 40 น." · 300 → "5 น." */
export function hoursText(sec: number, lang: "th" | "en" = "th"): string {
  const m = Math.round(Math.max(0, sec) / 60), h = Math.floor(m / 60);
  if (lang === "en") return h ? `${h} h ${m % 60} min` : `${m} min`;
  return h ? `${h} ชม. ${m % 60} น.` : `${m} น.`;
}
/** ข้อความต่อออเดอร์ เช่น 52 → "52 วิ" · 370 → "6:10 นาที" */
export const perOrderText = (sec: number, lang: "th" | "en" = "th"): string => (sec >= 60 ? `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, "0")} ${lang === "en" ? "min" : "นาที"}` : `${Math.round(sec)} ${lang === "en" ? "s" : "วิ"}`);

/** % เปลี่ยนจากช่วงก่อน (null = ช่วงก่อนไม่มีข้อมูล) */
export const pctChange = (now: number, prev: number): number | null => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);

/** คิวรอแพ็ค: อายุออเดอร์ "รอ 3 ชม." (ข้อ 6.3) — tone: warn ≥ 12 ชม. · late ≥ 24 ชม. */
export function queueAge(orderedIso: string | null | undefined, now = Date.now(), lang: "th" | "en" = "th"): { text: string; tone: "ok" | "warn" | "late" } | null {
  const t = orderedIso ? Date.parse(orderedIso) : NaN;
  if (!Number.isFinite(t)) return null;
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  const h = Math.floor(min / 60);
  const text = lang === "en"
    ? (min < 60 ? `Waiting ${min} min` : h < 48 ? `Waiting ${h} h` : `Waiting ${Math.floor(h / 24)} days`)
    : (min < 60 ? `รอ ${min} น.` : h < 48 ? `รอ ${h} ชม.` : `รอ ${Math.floor(h / 24)} วัน`);
  return { text, tone: h >= 24 ? "late" : h >= 12 ? "warn" : "ok" };
}

/** Instant: เหลือเวลาเท่าไหร่ก่อนครบ 2 ชม. นับจากลูกค้าสั่ง — tone: late = เลยแล้ว · warn = เหลือ < 30 นาที */
export function instantLeft(orderedIso: string | null | undefined, now = Date.now(), lang: "th" | "en" = "th"): { text: string; tone: "ok" | "warn" | "late" } | null {
  const t = orderedIso ? Date.parse(orderedIso) : NaN;
  if (!Number.isFinite(t)) return null;
  const left = Math.floor((t + INSTANT_LIMIT_SEC * 1000 - now) / 60_000);
  if (left <= 0) return { text: lang === "en" ? "Instant over 2 h" : "Instant เลย 2 ชม.", tone: "late" };
  return { text: `Instant ${lang === "en" ? "left" : "เหลือ"} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, tone: left < 30 ? "warn" : "ok" };
}
