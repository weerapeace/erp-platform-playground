"use client";

/**
 * ขั้นตอนรอบนับ (หน้านับสต๊อก · สเปกข้อ 2-6 + ภาคผนวก A · เจ้าของเลือก 2026-12-07)
 *   RoundResumeList  การ์ด "นับต่อจากช่องนี้" + เตือนรอบค้าง (หน้ารวมรอบ)
 *   RoundPanel       ในรอบ: ความคืบหน้าช่อง · พัก/นับต่อ · ข้ามช่อง · ผลต่าง (เกินเกณฑ์ = ป้ายเตือน + ปุ่มนับซ้ำ ไม่บังคับ) · ปิดรอบ · สรุป/ปรับกลับ
 *   2026-12-09 เจ้าของตัดสิน: เอาแถบ 6 ขั้นออก · นับซ้ำไม่บังคับ · ของเสีย → WH-SCRAP · ตัวอย่าง → ตัดจ่าย
 * ข้อมูล: /api/inventory/count/round · กติกา: lib/stock-count-round.ts (ตัวเดียวกับที่ API ใช้กันปรับยอดก่อนพร้อม)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import type { CountLine, CountSession } from "@/app/api/inventory/count/route";
import type { RoundInfo, RoundResume } from "@/app/api/inventory/count/round/route";
import {
  skuTotals, varianceOf, reviewOf, binProgress, nextBin, lastCountedBin, roundReadiness, applyPreview, staleInfo,
  TYPED_CONFIRM_OVER, TYPED_CONFIRM_WORD, type CountReview, type SkuTotal, type ReviewStatus,
} from "@/lib/stock-count-round";

const fmt = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : fmt(n));
const thDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const who = (email: string | null | undefined) => (email ? email.split("@")[0] : "—");
const post = async (body: Record<string, unknown>) => {
  const res = await apiFetch("/api/inventory/count/round", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json();
  if (j.error) throw Object.assign(new Error(j.error), { blockers: j.blockers as string[] | undefined });
  return j;
};
const errText = (e: unknown) => (e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");

/** ป้ายของแถวเกินเกณฑ์ · ยังไม่ได้ทำอะไร = ป้ายเตือน (ปิดรอบได้ ไม่บังคับนับซ้ำ) */
const WARN_PILL = { label: "ต่างเกินเกณฑ์", cls: "bg-amber-50 text-amber-700 border-amber-200" };
const REVIEW_PILL: Record<ReviewStatus, { label: string; cls: string }> = {
  recount: WARN_PILL,
  recounted: { label: "นับซ้ำแล้ว", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  approved: { label: "ยืนยันยอดแล้ว", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  excluded: { label: "ไม่ปรับ (คงยอดระบบ)", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};
/** ยอดนับแยกส่วน (ช่อง · เสีย · ตัวอย่าง) — แสดงเมื่อมีของเสีย/ตัวอย่าง */
const splitText = (t: Pick<SkuTotal, "shelf" | "damaged" | "sample">) =>
  t.damaged || t.sample ? [`ช่อง ${fmt(t.shelf)}`, t.damaged ? `เสีย ${fmt(t.damaged)}` : "", t.sample ? `ตัวอย่าง ${fmt(t.sample)}` : ""].filter(Boolean).join(" · ") : "";

// ───────────────────────── การ์ดนับต่อ + รอบค้าง ─────────────────────────

export function RoundResumeList({ onResume, onCancel, refreshKey = 0 }: {
  onResume: (id: string, loc: string | null) => void;
  onCancel: (id: string) => void;
  refreshKey?: number;
}) {
  const [rounds, setRounds] = useState<RoundResume[] | null>(null);
  const tx = useT();
  useEffect(() => {
    let alive = true;
    apiFetch("/api/inventory/count/round").then((r) => r.json()).then((j) => { if (alive) setRounds(j.error ? [] : (j.rounds as RoundResume[])); }).catch(() => { if (alive) setRounds([]); });
    return () => { alive = false; };
  }, [refreshKey]);
  if (!rounds?.length) return null;
  const stale = rounds.filter((r) => r.stale);
  return (
    <div className="mb-4 space-y-2">
      {stale.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon name="alert-triangle" />
          <span className="min-w-0 flex-1">รอบค้าง {stale.length} รอบ (เปิดเกิน 7 วัน) — นับต่อให้จบ หรือยกเลิกรอบ (ยกเลิกไม่กระทบยอดสต๊อก เปิดกลับได้)</span>
        </div>
      )}
      {rounds.map((r) => {
        const pct = r.bins_total ? Math.round((r.bins_done / r.bins_total) * 100) : 0;
        return (
          <div key={r.id} className={`rounded-xl border bg-white p-3 ${r.stale ? "border-amber-200" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono text-xs">{r.count_no}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{r.warehouse_name ?? "—"}</span>
              {r.is_trial && <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800"><Icon name="flask" />{tx("ทดลอง", "Trial")}</span>}
              {r.paused_at && <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">พักไว้</span>}
              {r.stale && <span className="rounded border border-amber-300 px-2 py-0.5 text-[11px] text-amber-700">ค้าง {r.stale_days} วัน</span>}
              <span className="text-xs text-slate-500">{r.bins_total ? `นับแล้ว ${fmt(r.bins_done)} / ${fmt(r.bins_total)} ช่อง` : `นับแล้ว ${fmt(r.skus_counted)} / ${fmt(r.skus_total)} SKU`}</span>
            </div>
            {r.bins_total > 0 && <div className="my-2 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${pct}%` }} /></div>}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="min-w-0 flex-1">
                {r.paused_at ? <>พักเมื่อ {thDate(r.paused_at)} โดย {who(r.paused_by)}</> : r.last_at ? <>นับล่าสุด {thDate(r.last_at)} โดย {who(r.last_by)}</> : <>ยังไม่ได้เริ่มนับ</>}
                {r.last_location && <> · ช่องล่าสุด <b className="font-mono text-slate-700">{r.last_location}</b></>}
                {r.next_bin && <> · ถัดไป <b className="font-mono text-slate-700">{r.next_bin}</b></>}
              </span>
              {r.stale && <button onClick={() => onCancel(r.id)} className="h-8 rounded-lg border border-red-200 px-2.5 text-red-600 hover:bg-red-50">ยกเลิกรอบ</button>}
              <button onClick={() => onResume(r.id, r.next_bin ?? r.last_location)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 font-medium text-white hover:bg-blue-700">
                <Icon name="player-play" />{r.next_bin ? "นับต่อจากช่องนี้" : "นับต่อ"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────── ในรอบนับ ─────────────────────────

type Info = { round: RoundInfo; bins: string[]; reviews: CountReview[]; canApprove: boolean; canAdjust: boolean };
type Tab = "over" | "minor" | "match" | "uncounted";

export function RoundPanel({ session, lines, reload, onGoBin, extraActions, onStatusChange }: {
  session: CountSession;
  lines: CountLine[];
  reload: () => Promise<void>;
  /** เปิดหน้านับที่ช่องนี้ */
  onGoBin: (code: string) => void;
  /** ปุ่มเดิมของหน้า (เช่น เติมวัตถุดิบที่ใบสั่งผลิตใช้) */
  extraActions?: React.ReactNode;
  /** รอบเปลี่ยนสถานะ (ปรับยอดแล้ว) → หน้ารีโหลดรายการรอบ */
  onStatusChange?: () => void;
}) {
  const toast = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("over");
  const [recountText, setRecountText] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [skipFor, setSkipFor] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState("");
  const [showAllBins, setShowAllBins] = useState(false);
  const [thEdit, setThEdit] = useState<{ pct: string; abs: string } | null>(null);
  const [confirmApply, setConfirmApply] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState(false);
  const [blockers, setBlockers] = useState<string[]>([]);
  const [recountOpen, setRecountOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/inventory/count/round?id=${encodeURIComponent(session.id)}`);
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      setInfo(j as Info); setLoadErr(null);
    } catch (e) { setLoadErr(errText(e)); }
  }, [session.id]);
  useEffect(() => { void load(); }, [load, session.status]);

  const th = info?.round.thresholds ?? { pct: 10, abs: 5 };
  const totals = useMemo(() => skuTotals(lines), [lines]);
  const reviews = info?.reviews ?? [];
  const rmap = useMemo(() => new Map(reviews.map((r) => [r.product_id, r])), [reviews]);
  const progress = useMemo(() => binProgress(info?.bins ?? [], lines, info?.round.skipped ?? []), [info, lines]);
  const state = { status: session.status, totals, reviews, th, bins: progress };
  const ready = roundReadiness(state);
  const preview = useMemo(() => applyPreview(totals, reviews), [totals, reviews]);
  const byTab: Record<Tab, SkuTotal[]> = useMemo(() => {
    const out: Record<Tab, SkuTotal[]> = { over: [], minor: [], match: [], uncounted: [] };
    for (const t of totals) out[varianceOf(t, th)].push(t);
    return out;
  }, [totals, th]);
  const rows = byTab[tab];
  const sm = useSelectMode({ order: rows.map((r) => r.product_id), selected, onChange: setSelected, enabled: tab === "over" && !!info?.canApprove });

  const locked = session.status !== "counting";
  const tx = useT();
  const round = info?.round;
  const last = lastCountedBin(lines);
  const lastLoc = round?.paused_at && round.last_location ? round.last_location : last?.code ?? round?.last_location ?? null;
  const next = nextBin(info?.bins ?? [], progress.remaining, lastLoc);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(errText(e)); const b = (e as { blockers?: string[] }).blockers; if (b) setBlockers(b); }
    finally { setBusy(false); }
  };

  const pause = () => run(async () => {
    let loc: string | null = null;
    try { loc = localStorage.getItem(`stock_count_bin_${session.id}`) || null; } catch { /* */ }
    await post({ action: "pause", count_id: session.id, location: loc ?? lastLoc });
    await load();
    toast.action("พักการนับแล้ว — ระบบจำช่องล่าสุดไว้ กลับมานับต่อจากเครื่องไหนก็ได้", "นับต่อเลย", () => resume());
  });
  const resume = () => run(async () => { await post({ action: "resume", count_id: session.id }); await load(); toast.success("นับต่อแล้ว"); });

  const skip = (code: string) => run(async () => {
    await post({ action: "skip_bin", count_id: session.id, code, reason: skipReason });
    setSkipFor(null); setSkipReason(""); await load();
    toast.undo(`ข้ามช่อง ${code} แล้ว`, () => run(async () => { await post({ action: "unskip_bin", count_id: session.id, code }); await load(); }));
  });
  const unskip = (code: string) => run(async () => { await post({ action: "unskip_bin", count_id: session.id, code }); await load(); toast.success(`เอาช่อง ${code} กลับมานับแล้ว`); });

  const saveThresholds = () => run(async () => {
    if (!thEdit) return;
    const before = th;
    await post({ action: "set_thresholds", count_id: session.id, pct: thEdit.pct, abs: thEdit.abs });
    setThEdit(null); await load();
    toast.undo("บันทึกเกณฑ์แล้ว", () => run(async () => { await post({ action: "set_thresholds", count_id: session.id, ...before }); await load(); }));
  });

  const saveRecount = (t: SkuTotal) => run(async () => {
    const raw = (recountText[t.product_id] ?? "").trim().replace(/,/g, "");
    if (raw === "" || !isFinite(Number(raw)) || Number(raw) < 0) throw new Error("กรอกยอดนับซ้ำเป็นตัวเลข 0 ขึ้นไป");
    const j = await post({ action: "recount", count_id: session.id, product_id: t.product_id, qty: Number(raw) });
    setRecountText((m) => ({ ...m, [t.product_id]: "" })); setRecountOpen(null);
    await load();
    if (j.same_counter) toast.warning(`บันทึกยอดนับซ้ำ ${t.sku} แล้ว — แนะนำให้คนอื่นนับซ้ำ (คนเดิมมักนับพลาดจุดเดิม)`);
    else toast.success(`บันทึกยอดนับซ้ำ ${t.sku} แล้ว`);
  });

  const decide = (ids: string[], decision: "approved" | "excluded") => run(async () => {
    const j = await post({ action: "decide", count_id: session.id, product_ids: ids, decision });
    setSelected(new Set()); await load();
    const label = decision === "approved" ? "ยืนยันยอด" : "ไม่ปรับ";
    const msg = `${label} ${j.done} รายการ${j.skipped?.length ? ` · ข้าม ${j.skipped.length}` : ""}`;
    if (j.done) toast.undo(msg, () => run(async () => { for (const id of ids) await post({ action: "undo_decision", count_id: session.id, product_id: id }).catch(() => {}); await load(); }));
    else toast.warning(msg);
  });
  const undoDecision = (id: string) => run(async () => { await post({ action: "undo_decision", count_id: session.id, product_id: id }); await load(); });

  const apply = () => run(async () => {
    const j = await post({ action: "apply", count_id: session.id, confirm: TYPED_CONFIRM_WORD });
    setConfirmApply(false); setBlockers([]);
    const bins = Number(j.bin_sync?.bins ?? 0);
    toast.success(tx(`ปิดรอบแล้ว — ขยับสต๊อก ${j.adjusted} SKU${bins ? ` · อัปเดตตำแหน่ง ${bins} ช่อง` : ""}`, `Round closed — ${j.adjusted} SKUs adjusted${bins ? ` · ${bins} bins updated on the map` : ""}`));
    await reload(); onStatusChange?.();
  });
  const revert = () => run(async () => {
    const j = await post({ action: "revert", count_id: session.id, confirm: TYPED_CONFIRM_WORD });
    setConfirmRevert(false);
    toast.success(`ปรับกลับแล้ว ${j.reverted} รายการ`);
    await load();
  });

  if (loadErr) return <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">โหลดขั้นตอนรอบนับไม่ได้: {loadErr} <button onClick={() => void load()} className="underline">ลองใหม่</button></div>;
  if (!info || !round) return <div className="mt-3 rounded-xl border border-slate-200 bg-white"><LoadingState rows={2} /></div>;

  const inc = preview.filter((x) => x.delta > 0).reduce((s, x) => s + x.delta, 0);
  const dec = preview.filter((x) => x.delta < 0).reduce((s, x) => s + x.delta, 0);
  const toScrap = preview.reduce((s, x) => s + x.damaged, 0);
  const samplesOut = preview.reduce((s, x) => s + x.sample, 0);
  const moveText = [toScrap ? `ของเสียเข้า WH-SCRAP ${fmt(toScrap)}` : "", samplesOut ? `ตัดจ่ายตัวอย่าง ${fmt(samplesOut)}` : ""].filter(Boolean).join(" · ");
  const bins = info.bins;
  const remainingShown = showAllBins ? progress.remaining : progress.remaining.slice(0, 24);
  const pct = progress.total ? Math.round(((progress.counted + progress.skipped) / progress.total) * 100) : 0;

  return (
    <div className="mt-3 space-y-3">
      {/* หัว: ความคืบหน้า · พัก/นับต่อ · เกณฑ์ */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">ขั้นตอนรอบนับ</span>
          {round.paused_at && !locked && <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">พักไว้ · {thDate(round.paused_at)} โดย {who(round.paused_by)}</span>}
          {(() => { const s = staleInfo(round.created_at); return !locked && s.stale ? <span className="rounded border border-amber-300 px-2 py-0.5 text-[11px] text-amber-700">เปิดค้าง {s.days} วัน</span> : null; })()}
          <span className="flex-1" />
          <span className="text-xs text-slate-500">
            {bins.length ? <>ช่อง {fmt(progress.counted)} นับแล้ว{progress.skipped ? ` · ข้าม ${fmt(progress.skipped)}` : ""} / {fmt(progress.total)}</> : <>นับแล้ว {fmt(totals.filter((t) => t.counted != null).length)} / {fmt(totals.length)} SKU</>}
          </span>
          {!locked && (round.paused_at
            ? <button onClick={() => void resume()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"><Icon name="player-play" />นับต่อ</button>
            : <button onClick={() => void pause()} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="player-pause" />พักการนับ</button>)}
        </div>
        {!locked && (lastLoc || next) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {lastLoc && <span>ช่องล่าสุด <b className="font-mono text-slate-700">{lastLoc}</b></span>}
            {next && <button onClick={() => onGoBin(next)} className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2 py-0.5 text-blue-700 hover:bg-blue-50">ไปช่องถัดไปที่ยังไม่นับ <b className="font-mono">{next}</b></button>}
          </div>
        )}
      </div>

      {/* ช่องที่ยังไม่นับ / ข้าม */}
      {!locked && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">ตรวจครบทุกช่อง</span>
            <span className="text-xs text-slate-500">{bins.length ? (progress.remaining.length ? `เหลือ ${fmt(progress.remaining.length)} ช่อง` : "ครบทุกช่องแล้ว") : "คลังนี้ยังไม่มีช่องบนผังคลัง 3D — ตรวจความครบจากรายการ SKU ด้านล่างแทน"}</span>
          </div>
          {progress.remaining.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {remainingShown.map((code) => (
                <span key={code} className="inline-flex items-center overflow-hidden rounded-md border border-slate-200 text-xs">
                  <button onClick={() => onGoBin(code)} className="px-2 py-1 font-mono text-slate-700 hover:bg-blue-50" title="ไปนับช่องนี้">{code}</button>
                  <button onClick={() => { setSkipFor(code); setSkipReason(""); }} className="border-l border-slate-200 px-1.5 py-1 text-slate-400 hover:bg-amber-50 hover:text-amber-700" title="ข้ามช่องนี้ (ต้องใส่เหตุผล)">ข้าม</button>
                </span>
              ))}
              {progress.remaining.length > 24 && <button onClick={() => setShowAllBins((v) => !v)} className="text-xs text-blue-700 underline">{showAllBins ? "ย่อ" : `ดูทั้งหมด ${fmt(progress.remaining.length)} ช่อง`}</button>}
            </div>
          )}
          {skipFor && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs">
              <span>ข้ามช่อง <b className="font-mono">{skipFor}</b> เพราะ</span>
              <input autoFocus value={skipReason} onChange={(e) => setSkipReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && skipReason.trim()) void skip(skipFor); }}
                placeholder="ช่องว่าง · เข้าไม่ถึง · ของยังไม่เข้า" className="h-8 min-w-0 flex-1 rounded-md border border-amber-200 bg-white px-2" />
              <button onClick={() => void skip(skipFor)} disabled={busy || !skipReason.trim()} className="h-8 rounded-md bg-amber-600 px-3 font-medium text-white disabled:opacity-40">ข้ามช่อง</button>
              <button onClick={() => setSkipFor(null)} className="h-8 rounded-md px-2 text-slate-500">ยกเลิก</button>
            </div>
          )}
          {round.skipped.length > 0 && (
            <div className="mt-2 space-y-1 text-xs text-slate-500">
              {round.skipped.map((s) => (
                <div key={s.code} className="flex flex-wrap items-center gap-2">
                  <span>ข้าม <b className="font-mono text-slate-700">{s.code}</b>: {s.reason} <span className="text-slate-400">({who(s.by)})</span></span>
                  <button onClick={() => void unskip(s.code)} disabled={busy} className="text-blue-700 underline">เอากลับมานับ</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ผลต่างยอดนับ (เกินเกณฑ์ = ป้ายเตือน + นับซ้ำไม่บังคับ) */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 px-3 pt-3 text-sm">
          <span className="font-medium text-slate-700">ผลต่างยอดนับ</span>
          {thEdit ? (
            <span className="flex flex-wrap items-center gap-1 text-xs">
              เกินเกณฑ์เมื่อต่าง ≥ <input value={thEdit.pct} onChange={(e) => setThEdit({ ...thEdit, pct: e.target.value })} inputMode="decimal" className="h-7 w-14 rounded border border-slate-200 px-1 text-right" />%
              หรือ ≥ <input value={thEdit.abs} onChange={(e) => setThEdit({ ...thEdit, abs: e.target.value })} inputMode="decimal" className="h-7 w-14 rounded border border-slate-200 px-1 text-right" />ชิ้น
              <button onClick={() => void saveThresholds()} disabled={busy} className="h-7 rounded bg-blue-600 px-2 text-white">บันทึก</button>
              <button onClick={() => setThEdit(null)} className="h-7 px-1 text-slate-500">ยกเลิก</button>
            </span>
          ) : (
            <span className="text-xs text-slate-500">
              เกินเกณฑ์ = ต่าง ≥ {fmt(th.pct)}% หรือ ≥ {fmt(th.abs)} ชิ้น
              {info.canApprove && !locked && <button onClick={() => setThEdit({ pct: String(th.pct), abs: String(th.abs) })} className="ml-1 text-blue-700 underline">แก้เกณฑ์</button>}
            </span>
          )}
          <span className="flex-1" />
          {extraActions}
        </div>
        {/* แถบความคืบหน้าเล็ก (แทนแถบ 6 ขั้นเดิม) */}
        <div className="flex items-center gap-2 px-3 pt-2 text-[11px] text-slate-500">
          <div className="h-1.5 flex-1 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${bins.length ? pct : totals.length ? Math.round((totals.filter((t) => t.counted != null).length / totals.length) * 100) : 0}%` }} /></div>
          <span className="shrink-0 tabular-nums">{bins.length ? `${fmt(progress.counted + progress.skipped)}/${fmt(progress.total)} ช่อง` : `${fmt(totals.filter((t) => t.counted != null).length)}/${fmt(totals.length)} SKU`}</span>
        </div>
        <div className="px-3 pt-2">
          <ScrollTabs activeKey={tab} onChange={(k) => { setTab(k as Tab); setSelected(new Set()); }} items={[
            { key: "over", label: "เกินเกณฑ์", count: byTab.over.length },
            { key: "minor", label: "ต่างเล็กน้อย", count: byTab.minor.length },
            { key: "match", label: "ตรง", count: byTab.match.length },
            { key: "uncounted", label: "ยังไม่นับ", count: byTab.uncounted.length },
          ]} />
        </div>
        {sm.mode && (
          <div className="px-3 pt-2">
            <SelectModeBar count={selected.size} total={rows.length} onAll={() => setSelected(new Set(rows.map((r) => r.product_id)))} onClear={() => setSelected(new Set())} unit="รายการ"
              note={<span className="inline-flex flex-wrap justify-center gap-2">
                <button onClick={() => void decide([...selected], "approved")} disabled={busy} className="h-7 rounded-md bg-emerald-600 px-3 text-white">ยืนยันยอดที่เลือก</button>
                <button onClick={() => void decide([...selected], "excluded")} disabled={busy} className="h-7 rounded-md border border-slate-300 bg-white px-3 text-slate-700">ไม่ปรับที่เลือก</button>
              </span>} />
          </div>
        )}
        <div className="mt-2 overflow-x-auto border-t border-slate-100">
          {rows.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-slate-400">
              {tab === "over" ? "ไม่มีรายการที่ต่างเกินเกณฑ์" : tab === "uncounted" ? "นับครบทุก SKU แล้ว" : "ไม่มีรายการ"}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50/50 text-[11px] text-slate-400">
                {tab === "over" && info.canApprove && !locked && <th className="w-8 px-2" />}
                <th className="px-3 py-2 text-left font-medium">SKU</th>
                <th className="hidden px-3 py-2 text-left font-medium sm:table-cell">สินค้า</th>
                <th className="px-2 py-2 text-right font-medium">ระบบ</th>
                <th className="px-2 py-2 text-right font-medium">นับ</th>
                <th className="px-2 py-2 text-right font-medium">ต่าง</th>
                {tab === "over" && <th className="px-3 py-2 text-left font-medium">เตือน / นับซ้ำ (ไม่บังคับ)</th>}
              </tr></thead>
              <tbody>
                {rows.slice(0, 500).map((t) => {
                  const d = t.counted == null ? null : t.counted - t.system;
                  const rv = reviewOf(t, rmap.get(t.product_id));
                  const r = rmap.get(t.product_id);
                  return (
                    <tr key={t.product_id} className={`border-t border-slate-50 align-top ${selected.has(t.product_id) ? "bg-blue-50/50" : ""}`} {...(tab === "over" ? sm.pressProps(t.product_id) : {})}>
                      {tab === "over" && info.canApprove && !locked && (
                        <td className="px-2 py-2"><input type="checkbox" checked={selected.has(t.product_id)} onChange={() => {}} onClick={(e) => { e.stopPropagation(); sm.pick(t.product_id, e); }} aria-label={`เลือก ${t.sku}`} /></td>
                      )}
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{t.sku}<div className="font-sans text-[11px] text-slate-400 sm:hidden">{t.name}</div></td>
                      <td className="hidden px-3 py-2 sm:table-cell">{t.name}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-600">{fmt(t.system)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{t.counted == null ? <span className="text-slate-300">—</span> : <>{fmt(t.counted)}{t.bins > 1 && <span className="text-[11px] text-slate-400"> ({t.bins} ช่อง)</span>}{splitText(t) && <div className="text-[10px] text-slate-400">{splitText(t)}</div>}</>}</td>
                      <td className={`px-2 py-2 text-right font-mono text-xs tabular-nums ${d == null || d === 0 ? "text-slate-400" : d > 0 ? "text-emerald-600" : "text-red-600"}`}>{d == null ? "—" : signed(d)}</td>
                      {tab === "over" && (
                        <td className="min-w-[15rem] px-3 py-2">
                          {(() => {
                            const pill = rv.status ? REVIEW_PILL[rv.status] : WARN_PILL;
                            const open = !locked && rv.status !== "excluded" && rv.status !== "approved";
                            return (<>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${pill.cls}`}>{pill === WARN_PILL && <Icon name="alert-triangle" />}{pill.label}</span>
                                {rv.stale && <span className="text-[11px] text-amber-700">นับเพิ่มหลังนับซ้ำ — ใช้ยอดนับล่าสุด</span>}
                                {r?.recount_qty != null && !rv.stale && <span className="text-[11px] text-slate-500">นับซ้ำในช่อง {fmt(r.recount_qty)} โดย {who(r.recount_by)} → ใช้ยอด {fmt(rv.finalQty)}</span>}
                                {r?.decided_by && !rv.stale && (rv.status === "approved" || rv.status === "excluded") && <span className="text-[11px] text-slate-400">โดย {who(r.decided_by)}</span>}
                                {open && recountOpen !== t.product_id && (
                                  <button onClick={(e) => { e.stopPropagation(); setRecountOpen(t.product_id); }} className="h-7 rounded-md border border-blue-200 px-2 text-xs text-blue-700 hover:bg-blue-50">{rv.status === "recounted" ? "นับซ้ำอีกครั้ง" : "นับซ้ำ"}</button>
                                )}
                              </div>
                              {open && recountOpen === t.product_id && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                  <input autoFocus value={recountText[t.product_id] ?? ""} onChange={(e) => setRecountText((m) => ({ ...m, [t.product_id]: e.target.value }))}
                                    onKeyDown={(e) => { if (e.key === "Enter") void saveRecount(t); if (e.key === "Escape") setRecountOpen(null); }} inputMode="decimal" placeholder="ยอดในช่อง"
                                    className="h-8 w-24 rounded-md border border-slate-200 px-2 text-right text-sm" />
                                  <button onClick={() => void saveRecount(t)} disabled={busy} className="h-8 rounded-md bg-blue-600 px-2 text-xs text-white disabled:opacity-50">บันทึก</button>
                                  <button onClick={() => setRecountOpen(null)} className="h-8 px-1 text-xs text-slate-500">ยกเลิก</button>
                                  {(t.damaged > 0 || t.sample > 0) && <span className="text-[11px] text-slate-400">ของเสีย/ตัวอย่างคงเดิม</span>}
                                </div>
                              )}
                              {!locked && info.canApprove && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                  {open && <button onClick={() => void decide([t.product_id], "approved")} disabled={busy} className="h-7 rounded-md border border-emerald-200 px-2 text-xs text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">ยืนยันยอด {fmt(rv.finalQty)}</button>}
                                  {open && <button onClick={() => void decide([t.product_id], "excluded")} disabled={busy} className="h-7 rounded-md border border-slate-300 px-2 text-xs text-slate-600 disabled:opacity-50">ไม่ปรับ</button>}
                                  {(rv.status === "approved" || rv.status === "excluded") && <button onClick={() => void undoDecision(t.product_id)} disabled={busy} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-xs text-slate-600"><Icon name="arrow-back-up" />ย้อน</button>}
                                </div>
                              )}
                            </>);
                          })()}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {rows.length > 500 && <p className="px-3 py-2 text-[11px] text-slate-400">แสดง 500 รายการแรก จาก {fmt(rows.length)}</p>}
          {tab === "uncounted" && rows.length > 0 && <p className="px-3 py-2 text-[11px] text-slate-400">SKU ที่ยังไม่นับสักช่อง จะไม่ถูกปรับยอด (คงยอดระบบไว้) — ถ้าของไม่มีจริง ให้นับเป็น 0 ในช่องที่ควรอยู่</p>}
          {tab === "over" && byTab.over.length > 0 && <p className="px-3 py-2 text-[11px] text-slate-400">ต่างเกินเกณฑ์ = แค่เตือน ปิดรอบได้เลย · กด &quot;นับซ้ำ&quot; ถ้าอยากเช็กอีกรอบ (ยอดนับซ้ำ = ยอดในช่อง ใช้แทนยอดนับแรก){info.canApprove ? " · \"ไม่ปรับ\" = คงยอดระบบไว้" : ""}</p>}
        </div>
      </div>

      {/* ปรับยอด / สรุป */}
      {!locked ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-700">ปิดรอบ · ปรับยอดเข้าสต๊อก</span>
            <span className="text-xs text-slate-500">ขยับ {fmt(preview.length)} SKU · เพิ่ม {signed(inc)} · ลด {fmt(dec)} ชิ้น{moveText ? ` · ${moveText}` : ""}</span>
            <span className="flex-1" />
            {session.is_trial ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800"><Icon name="flask" />{tx("รอบทดลอง — ปรับยอดจริงไม่ได้ · ดูรายงาน / เปลี่ยนเป็นรอบจริง ที่แถบเหลืองด้านบน", "Trial round — stock is not adjusted · see the report / switch to a real round in the yellow bar above")}</span>
            ) : info.canAdjust ? (
              <button onClick={() => { setBlockers(ready.blockers); if (ready.ready) setConfirmApply(true); }} disabled={busy || preview.length === 0}
                className="h-9 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40">
                ปิดรอบ ปรับยอดตามนับ{preview.length ? ` (${fmt(preview.length)})` : ""}
              </button>
            ) : <span className="text-xs text-slate-400">ปรับยอดได้เฉพาะคนที่มีสิทธิ์ปรับสต๊อก</span>}
          </div>
          {(blockers.length > 0 || !ready.ready) && (
            <ul className="mt-2 space-y-0.5 text-xs text-amber-700">
              {(blockers.length ? blockers : ready.blockers).map((b) => <li key={b} className="flex items-start gap-1"><Icon name="alert-triangle" className="mt-0.5" />{b}</li>)}
            </ul>
          )}
          {ready.ready && ready.overUnchecked > 0 && <p className="mt-2 flex items-start gap-1 text-xs text-amber-700"><Icon name="alert-triangle" className="mt-0.5" />มี {fmt(ready.overUnchecked)} รายการต่างเกินเกณฑ์ที่ยังไม่ได้นับซ้ำ — ปิดรอบได้ แต่แนะนำให้เช็กก่อน</p>}
          <p className="mt-2 text-[11px] text-slate-400">ของเสีย → โอนเข้าคลัง WH-SCRAP · ตัวอย่าง → ตัดจ่ายออก (ประวัติเขียนว่า &quot;ตัวอย่าง&quot;) · ปรับแล้ว = ยอดสต๊อกจริงเปลี่ยนทันที · ย้อนได้ด้วยปุ่ม &quot;ปรับกลับ&quot; ในหน้าสรุป (สร้างรายการปรับสวนทาง ไม่ลบประวัติ) · สินค้าใหม่ที่ยังไม่มี SKU ไม่ถูกปรับ</p>
        </div>
      ) : session.status === "applied" && (
        <div className="rounded-xl border border-emerald-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Icon name="circle-check" className="text-emerald-600" />
            <span className="font-medium text-slate-700">สรุปผลรอบนับ</span>
            <span className="text-xs text-slate-500">ปรับเมื่อ {thDate(round.applied_at)} โดย {who(round.applied_by)}</span>
            {round.reverted_at && <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">ปรับกลับแล้ว {thDate(round.reverted_at)} โดย {who(round.reverted_by)}</span>}
            <span className="flex-1" />
            {round.apply_summary && !round.reverted_at && info.canAdjust && info.canApprove && (
              <button onClick={() => setConfirmRevert(true)} disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-3 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"><Icon name="arrow-back-up" />ปรับกลับทั้งรอบ</button>
            )}
          </div>
          {round.apply_summary ? (
            <>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">ปรับ</div><div className="text-lg font-medium">{fmt(round.apply_summary.length)} SKU</div></div>
                <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">เพิ่ม</div><div className="text-lg font-medium text-emerald-600">{signed(round.apply_summary.reduce((s, x) => s + Math.max(0, x.after - x.before), 0))}</div></div>
                <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">ลด</div><div className="text-lg font-medium text-red-600">{fmt(round.apply_summary.reduce((s, x) => s + Math.min(0, x.after - x.before), 0))}</div></div>
              </div>
              {round.apply_summary.length > 0 && (
                <div className="mt-2 max-h-80 overflow-auto rounded-lg border border-slate-100">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-slate-50 text-[11px] text-slate-400"><th className="px-3 py-1.5 text-left font-medium">SKU</th><th className="px-2 py-1.5 text-right font-medium">ก่อน</th><th className="px-2 py-1.5 text-right font-medium">หลัง</th><th className="px-2 py-1.5 text-right font-medium">ต่าง</th><th className="px-2 py-1.5 text-right font-medium" title={tx("ขาย/รับ/โอน หลังนับสินค้านั้น — ระบบนับรวมให้ ไม่เด้งกลับ", "Sold/received/moved after the item was counted — kept, not undone")}>{tx("ระหว่างนับ", "During count")}</th><th className="px-2 py-1.5 text-right font-medium">เสีย/ตัวอย่าง</th></tr></thead>
                    <tbody>{round.apply_summary.map((x) => (
                      <tr key={x.product_id} className="border-t border-slate-50"><td className="px-3 py-1 font-mono text-[11px]">{x.sku}</td><td className="px-2 py-1 text-right tabular-nums text-slate-500">{fmt(x.before)}</td><td className="px-2 py-1 text-right tabular-nums">{fmt(x.after)}</td><td className={`px-2 py-1 text-right font-mono text-xs ${x.after - x.before >= 0 ? "text-emerald-600" : "text-red-600"}`}>{signed(x.after - x.before)}</td><td className="px-2 py-1 text-right font-mono text-xs text-slate-500">{x.moved ? signed(x.moved) : "—"}{x.clamped ? " *" : ""}</td><td className="px-2 py-1 text-right text-[11px] text-slate-500">{[x.damaged ? `เสีย ${fmt(x.damaged)}` : "", x.sample ? `ตัวอย่าง ${fmt(x.sample)}` : ""].filter(Boolean).join(" · ") || "—"}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {(() => {
                const mv = round.apply_summary.filter((x) => x.moved);
                if (!mv.length) return null;
                const net = mv.reduce((s, x) => s + (x.moved ?? 0), 0);
                return <p className="mt-2 text-[11px] text-slate-500">{tx(`${mv.length} SKU มีขาย/รับ/โอน ระหว่างนับ (รวม ${signed(net)}) — ระบบนับรวมให้แล้ว ไม่เด้งกลับ`, `${mv.length} SKUs moved during the count (net ${signed(net)}) — kept in stock, not undone`)}{mv.some((x) => x.clamped) ? tx(" · * ยอดติดลบ ตั้งเป็น 0", " · * would go negative, set to 0") : ""}</p>;
              })()}
              {round.bin_sync && round.bin_sync.bins > 0 && (
                <p className="mt-2 text-[11px] text-slate-500">
                  <Icon name="map-pin" /> {tx(`อัปเดตตำแหน่งของในช่อง ${round.bin_sync.bins} ช่อง (เพิ่ม ${round.bin_sync.inserted} · แก้จำนวน ${round.bin_sync.updated} · เอาออก ${round.bin_sync.removed})`, `Updated ${round.bin_sync.bins} bins on the map (added ${round.bin_sync.inserted} · qty changed ${round.bin_sync.updated} · removed ${round.bin_sync.removed})`)}
                  {round.bin_sync.reverted_at ? tx(" · คืนเป็นแบบเดิมแล้ว", " · restored") : ""}
                </p>
              )}
              {round.skipped.length > 0 && <p className="mt-2 text-[11px] text-slate-500">ข้าม {round.skipped.length} ช่อง: {round.skipped.map((s) => `${s.code} (${s.reason})`).join(" · ")}</p>}
            </>
          ) : <p className="mt-2 text-xs text-slate-500">รอบนี้ปรับก่อนมีหน้าสรุป — ดูประวัติการปรับได้ที่หน้าความเคลื่อนไหวสต๊อก</p>}
        </div>
      )}

      <ConfirmDialog open={confirmApply} onClose={() => { if (!busy) setConfirmApply(false); }} onConfirm={() => void apply()} loading={busy}
        title="ยืนยันปิดรอบ ปรับยอดเข้าสต๊อกจริง?"
        message={<div className="space-y-1 text-sm">
          <p>รอบ {session.count_no} · คลัง {session.warehouse_name ?? session.warehouse_code ?? "—"}</p>
          <p>ขยับ <b>{fmt(preview.length)}</b> SKU · เพิ่ม <b className="text-emerald-600">{signed(inc)}</b> · ลด <b className="text-red-600">{fmt(dec)}</b> ชิ้น</p>
          {moveText && <p>{moveText}</p>}
          {ready.overUnchecked > 0 && <p className="text-amber-700">ต่างเกินเกณฑ์ยังไม่ได้นับซ้ำ {fmt(ready.overUnchecked)} รายการ</p>}
          {round.skipped.length > 0 && <p>ข้าม {round.skipped.length} ช่อง (ตามเหตุผลที่ใส่ไว้)</p>}
          <p className="text-xs text-slate-500">{tx("ของที่ขาย/รับ/โอน หลังนับสินค้านั้น ระบบนับรวมให้ (ปรับแค่ส่วนต่างที่นับได้ ไม่ทับยอด)", "Anything sold/received/moved after an item was counted is kept (only the counted difference is applied, stock isn't overwritten)")}</p>
          <p className="text-xs text-slate-500">{tx("ของในช่องบนผังคลัง 3D อัปเดตตามที่นับ (ช่องที่นับในรอบนี้ · ของในกล่องไม่แตะ)", "Bin contents on the 3D map are updated to match the count (bins counted in this round · boxes untouched)")}</p>
          <p className="text-xs text-slate-500">ยอดสต๊อกจริงเปลี่ยนทันที · ย้อนได้ด้วย &quot;ปรับกลับทั้งรอบ&quot; (สร้างรายการปรับสวนทาง ประวัติยังอยู่ครบ)</p>
        </div>}
        requireTyped={preview.length > TYPED_CONFIRM_OVER ? TYPED_CONFIRM_WORD : undefined}
        confirmText="ปรับยอด" variant="default" />

      <ConfirmDialog open={confirmRevert} onClose={() => { if (!busy) setConfirmRevert(false); }} onConfirm={() => void revert()} loading={busy}
        title="ปรับกลับทั้งรอบ?"
        message={`ระบบจะสร้างรายการปรับสวนทาง ${round.apply_summary?.length ?? 0} SKU ให้ยอดกลับไปเท่าก่อนปรับ — รับตัวอย่างคืน · โอนของเสียกลับจาก WH-SCRAP · ปรับยอดสวนทาง (การรับ/จ่ายของที่เกิดหลังปรับยังนับอยู่ครบ)${round.bin_sync?.bins ? ` · คืนของในช่อง ${round.bin_sync.bins} ช่องเป็นแบบก่อนปิดรอบ` : ""} · ทำได้ครั้งเดียวต่อรอบ`}
        requireTyped={TYPED_CONFIRM_WORD} confirmText="ปรับกลับ" variant="danger" />
    </div>
  );
}
