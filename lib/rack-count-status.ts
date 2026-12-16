/**
 * สถานะนับสต๊อก "ต่อชั้นวาง/ตู้" สำหรับผังคลัง 3D โหมดดูของ (เจ้าของเลือก 2026-12-16 · สถานะต่อชั้นวาง + ข้อเสนอ 1-4, 6, 7)
 *   pure — ใช้ทั้ง API (/api/inventory/count/racks) และเทสต์ · ไม่ใช่ระบบนับที่สอง: อ่านจากรอบนับเดิม (erp_stock_counts / _lines)
 *
 *   none     ยังไม่เคยนับ (หรือหัวหน้าเปิดให้นับใหม่แล้วยังไม่มีใครนับ)
 *   counting มีรอบที่กำลังนับอยู่ และชั้นวางนี้ยังนับไม่ครบทุกช่อง (รวม "มีส่วนนับจองไว้แต่ยังไม่เริ่ม")
 *   partial  รอบปิดไปแล้วแต่ชั้นวางนี้นับไม่ครบ (เช่น ยกเลิกส่วนนับ)
 *   done     นับครบทุกช่อง (นับ หรือ ข้ามพร้อมเหตุผล) · diff = มีช่องที่ต่างจากระบบมาก (เกณฑ์เดียวกับ binCountStatus)
 *
 *   ช่อง "ครบ" ใช้กติกาเดียวกับปิดรอบ (lineCounted + ช่องที่ข้าม) · ผลนับก่อน "เปิดให้นับใหม่" ไม่นับ
 */
import { binBusyBy, binCountStatus, type CountDiffRule, type WhCountLineLite } from "./warehouse-layout";
import { lineCounted, type SkippedBin } from "./stock-count-round";
import type { CountPart } from "./stock-count-parts";

export type RackCountState = "none" | "counting" | "partial" | "done";
export type RackCountSession = {
  id: string; count_no: string | null; status: string; warehouse_id: string | null; created_at: string;
  applied_at?: string | null; reverted_at?: string | null;
  skipped_locations?: SkippedBin[] | null; parts?: CountPart[] | null;
};
export type RackCountLine = WhCountLineLite & { count_id: string; damaged_qty?: number | null; sample_qty?: number | null };
export type RackCountReset = { id: string; holder_id: string; reopened_at: string; reopened_by: string | null; reason: string | null; undone_at: string | null; undone_by?: string | null };
/** ผลนับของชั้นวางนี้ในรอบหนึ่ง */
export type RackRound = {
  count_id: string; count_no: string | null; status: string; applied: boolean; reverted: boolean;
  counted: number; skipped: number; total: number; complete: boolean; diff: boolean;
  first_at: string | null; last_at: string | null; counters: string[];
};
export type RackCountInfo = {
  holder_id: string; state: RackCountState; diff: boolean;
  total: number; counted: number; skipped: number;
  /** นับครบเมื่อ (บันทึกช่องสุดท้าย) · null = ยังไม่ครบ */
  done_at: string | null;
  /** บันทึกล่าสุด */ last_at: string | null; counters: string[];
  round: RackRound | null;
  /** มีคนบันทึกในชั้นวางนี้ภายใน 10 นาที */ busy: { by: string; at: string } | null;
  /** ส่วนนับที่จองชั้นวางนี้ไว้ (รอบกำลังนับ) */ part: { count_id: string; count_no: string | null; by: string | null; label: string } | null;
  /** เปิดให้นับใหม่ (ยังไม่ย้อน) */ reset: RackCountReset | null;
  /** ช่องแรกที่ยังไม่นับ (ปุ่ม "เริ่มนับ" พาไปช่องนี้) */ next_bin: string | null;
  /** สถานะต่อช่องในรอบปัจจุบัน (รหัสช่องตัวใหญ่) · ไม่มี = ยังไม่นับ */ bin_state: Record<string, "ok" | "diff" | "busy" | "skip">;
  history: RackRound[];
};
export type RackHolderBins = { id: string; bins: string[] };

const up = (s: string) => s.trim().toUpperCase();
const short = (who?: string | null) => (who ? who.split("@")[0] : "");
const after = (at: string | null | undefined, cut: string | null) => !cut || (!!at && Date.parse(at) > Date.parse(cut));

/** ส่วนนับ (รอบกำลังนับ ยังไม่ยกเลิก) ที่มีชั้นวางนี้ */
function partOf(sessions: RackCountSession[], holderId: string): RackCountInfo["part"] {
  for (const s of sessions) {
    if (s.status !== "counting") continue;
    const p = (s.parts ?? []).find((x) => !x.cancelled_at && x.holders.includes(holderId));
    if (p) return { count_id: s.id, count_no: s.count_no, by: p.by_name || short(p.by) || null, label: p.label };
  }
  return null;
}

export function rackCountStatus(input: {
  holders: RackHolderBins[]; sessions: RackCountSession[]; lines: RackCountLine[]; resets: RackCountReset[];
  rule?: CountDiffRule; now?: number;
}): Map<string, RackCountInfo> {
  const now = input.now ?? Date.now();
  const sessions = input.sessions.filter((s) => s.status !== "cancelled").sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const linesBy = new Map<string, RackCountLine[]>();
  for (const l of input.lines) { const a = linesBy.get(l.count_id) ?? []; a.push(l); linesBy.set(l.count_id, a); }
  // สถานะต่อช่องของแต่ละรอบ (ผลต่างคิดระดับ SKU ทั้งรอบ — ใช้บรรทัดทั้งหมดที่ส่งมาของรอบนั้น)
  const binSt = new Map<string, ReturnType<typeof binCountStatus>>();
  for (const s of sessions) binSt.set(s.id, binCountStatus(linesBy.get(s.id) ?? [], { rule: input.rule, now }));

  const out = new Map<string, RackCountInfo>();
  for (const h of input.holders) {
    const bins = h.bins.map(up), binSet = new Set(bins);
    const reset = input.resets.filter((r) => r.holder_id === h.id && !r.undone_at).sort((a, b) => Date.parse(b.reopened_at) - Date.parse(a.reopened_at))[0] ?? null;
    const cut = reset?.reopened_at ?? null;
    const history: RackRound[] = [];
    let current: { s: RackCountSession; r: RackRound; lines: RackCountLine[]; done: Set<string>; skip: Set<string> } | null = null;
    for (const s of sessions) {
      const mine = (linesBy.get(s.id) ?? []).filter((l) => l.location_code && binSet.has(up(l.location_code)) && lineCounted(l));
      const skippedAll = (s.skipped_locations ?? []).filter((x) => binSet.has(up(x.code)));
      if (!mine.length && !skippedAll.length) continue;
      const done = new Set(mine.map((l) => up(l.location_code!)));
      const skip = new Set(skippedAll.map((x) => up(x.code)).filter((c) => !done.has(c)));
      const times = mine.map((l) => l.counted_at).filter((t): t is string => !!t).sort();
      const st = binSt.get(s.id);
      const r: RackRound = {
        count_id: s.id, count_no: s.count_no, status: s.status, applied: s.status === "applied", reverted: !!s.reverted_at,
        counted: done.size, skipped: skip.size, total: bins.length, complete: bins.length > 0 && bins.every((b) => done.has(b) || skip.has(b)),
        diff: [...done].some((b) => st?.get(b) === "diff"),
        first_at: times[0] ?? null, last_at: times[times.length - 1] ?? null,
        counters: [...new Set(mine.map((l) => short(l.counted_by)).filter(Boolean))],
      };
      history.push(r);
      // รอบปัจจุบัน = รอบล่าสุดที่มีผลหลัง "เปิดให้นับใหม่" (นับเฉพาะบรรทัด/ช่องข้ามหลังเวลานั้น)
      if (!current) {
        const fresh = mine.filter((l) => after(l.counted_at, cut));
        const freshSkip = skippedAll.filter((x) => after(x.at, cut));
        if (fresh.length || freshSkip.length) {
          const d2 = new Set(fresh.map((l) => up(l.location_code!)));
          const k2 = new Set(freshSkip.map((x) => up(x.code)).filter((c) => !d2.has(c)));
          const t2 = fresh.map((l) => l.counted_at).filter((t): t is string => !!t).sort();
          current = {
            s, lines: fresh, done: d2, skip: k2,
            r: { ...r, counted: d2.size, skipped: k2.size, complete: bins.length > 0 && bins.every((b) => d2.has(b) || k2.has(b)),
              diff: [...d2].some((b) => st?.get(b) === "diff"), first_at: t2[0] ?? null, last_at: t2[t2.length - 1] ?? null,
              counters: [...new Set(fresh.map((l) => short(l.counted_by)).filter(Boolean))] },
          };
        }
      }
    }
    const part = partOf(sessions, h.id);
    let cur = current;
    // ส่วนนับในรอบที่ "ใหม่กว่า" ผลล่าสุด (หรือยังไม่มีผลเลย) = จองไว้แล้ว ยังไม่เริ่มนับ → นับเป็นรอบปัจจุบัน 0 ช่อง
    if (part && (!cur || cur.s.id !== part.count_id)) {
      const ps = sessions.find((s) => s.id === part.count_id);
      if (ps && (!cur || Date.parse(ps.created_at) >= Date.parse(cur.s.created_at))) {
        cur = { s: ps, lines: [], done: new Set(), skip: new Set(), r: { count_id: ps.id, count_no: ps.count_no, status: ps.status, applied: false, reverted: false, counted: 0, skipped: 0, total: bins.length, complete: false, diff: false, first_at: null, last_at: null, counters: [] } };
      }
    }
    const r = cur?.r ?? null;
    const state: RackCountState = !r ? "none" : r.complete ? "done" : cur!.s.status === "counting" ? "counting" : "partial";
    let busy: RackCountInfo["busy"] = null;
    if (cur && cur.s.status === "counting") for (const v of binBusyBy(cur.lines, { now }).values()) if (!busy || Date.parse(v.at) > Date.parse(busy.at)) busy = v;
    const next = state === "counting" ? bins.find((b) => !cur!.done.has(b) && !cur!.skip.has(b)) ?? null : bins[0] ?? null;
    out.set(h.id, {
      holder_id: h.id, state, diff: state === "done" && !!r?.diff,
      total: bins.length, counted: r?.counted ?? 0, skipped: r?.skipped ?? 0,
      done_at: state === "done" ? r?.last_at ?? null : null, last_at: r?.last_at ?? null, counters: r?.counters ?? [],
      round: r, busy, part, reset, next_bin: next, history: history.slice(0, 12), bin_state: binStateOf(cur, binSt.get(cur?.s.id ?? "")),
    });
  }
  return out;
}

function binStateOf(cur: { done: Set<string>; skip: Set<string> } | null, st: ReturnType<typeof binCountStatus> | undefined): RackCountInfo["bin_state"] {
  const out: RackCountInfo["bin_state"] = {};
  if (!cur) return out;
  for (const b of cur.skip) out[b] = "skip";
  for (const b of cur.done) out[b] = st?.get(b) ?? "ok";
  return out;
}

/** สรุปทั้งชั้น (แถบบนผัง · ข้อเสนอ 3) */
export function rackCountSummary(list: RackCountInfo[]) {
  const n = (s: RackCountState) => list.filter((x) => x.state === s).length;
  return { total: list.length, done: n("done"), counting: n("counting"), partial: n("partial"), none: n("none"), diff: list.filter((x) => x.diff).length };
}

/** สีระบายทุกช่องของชั้นวางตามสถานะชั้นวาง (ใช้ COUNT_TINT เดิมของภาพ 3D) · none = ไม่ใส่ (ภาพ 3D ระบายเทา "ยังไม่นับ" เอง) */
export function rackTintOf(info: RackCountInfo): "ok" | "diff" | "busy" | null {
  if (info.state === "done") return info.diff ? "diff" : "ok";
  if (info.state === "counting") return "busy";
  return null;
}
