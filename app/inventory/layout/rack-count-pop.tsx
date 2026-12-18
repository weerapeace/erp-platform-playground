"use client";

/**
 * คลัง 3D โหมดดูของ × นับสต๊อก "ต่อชั้นวาง" (เจ้าของเลือก 2026-12-16 · สถานะต่อชั้นวาง + ข้อเสนอ 1, 2, 3, 4, 6, 7)
 *   useRackCount   โหลดสถานะนับทุกชั้นวาง/ตู้ของชั้นที่ดูอยู่ (/api/inventory/count/racks · โหลดใหม่ทุก 1 นาที + ตอนกลับมาที่แท็บ)
 *   RackCountBar   แถบสรุปบนผัง: นับเสร็จ x/y · กำลังนับ · ยังไม่นับ + ปุ่มเปิด/ปิดสีสถานะนับ (ข้อ 1, 3)
 *   RackCountModal ป๊อปเมื่อแตะชั้นวาง: สถานะ + นับเสร็จเมื่อไหร่/ใคร · ช่องรายระดับ · เริ่มนับ/นับต่อ (เข้ารอบนับของโซน ไม่ใช่ระบบใหม่ · ข้อ 2)
 *                  เตือนเมื่อมีคนกำลังนับ (ข้อ 4) · หัวหน้าเปิดให้นับใหม่/ย้อน + ประวัติ (ข้อ 6) · พิมพ์ใบนับมี QR (ข้อ 7)
 *   ของกลางที่ใช้: ERPModal · ConfirmDialog · toast.undo · COUNT_TINT · holderBinCode · open_scope ของ /api/inventory/count
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { COUNT_TINT } from "@/components/warehouse-3d";
import { holderBinCode, holderBinLabel, holderBinsAt, countBinHref, type WhHolder } from "@/lib/warehouse-layout";
import { rackCountSummary, type RackCountInfo, type RackRound } from "@/lib/rack-count-status";
import { FloorZoneFix, type ZoneFixOption } from "./floor-zone-fix";

type T = (th: string, en: string) => string;

export function useRackCount(floorId: string | null, enabled: boolean) {
  const [list, setList] = useState<RackCountInfo[]>([]);
  const [canReopen, setCanReopen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!floorId) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/inventory/count/racks?floor=${encodeURIComponent(floorId)}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "load failed");
      setList((j.racks ?? []) as RackCountInfo[]); setCanReopen(!!j.canReopen); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "load failed"); }
    finally { setLoading(false); }
  }, [floorId]);
  useEffect(() => { setList([]); if (enabled && floorId) void reload(); }, [enabled, floorId, reload]);
  useEffect(() => {
    if (!enabled || !floorId) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 60_000);
    const onVis = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [enabled, floorId, reload]);
  const map = useMemo(() => new Map(list.map((x) => [x.holder_id, x])), [list]);
  return { list, map, canReopen, loading, error, reload, summary: rackCountSummary(list) };
}
export type RackCountApi = ReturnType<typeof useRackCount>;

const fmtAt = (at: string | null | undefined, lang: string) =>
  at ? new Date(at).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "";
const agoMin = (at: string) => Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));

function stateText(i: RackCountInfo, t: T): string {
  if (i.state === "done") return i.diff ? t("นับเสร็จ · มีช่องต่างจากระบบมาก", "Counted · big difference") : t("นับเสร็จ", "Counted");
  if (i.state === "counting") return i.counted || i.skipped ? t("กำลังนับ", "Counting") : t("จองนับแล้ว ยังไม่เริ่ม", "Booked, not started");
  if (i.state === "partial") return t("นับไม่ครบ (รอบปิดแล้ว)", "Incomplete (round closed)");
  return i.reset ? t("เปิดให้นับใหม่แล้ว", "Reopened for recount") : t("ยังไม่นับ", "Not counted");
}
const TONE = {
  done: "border-green-200 bg-green-50 text-green-800", diff: "border-amber-200 bg-amber-50 text-amber-800",
  counting: "border-blue-200 bg-blue-50 text-blue-800", none: "border-slate-200 bg-slate-50 text-slate-700",
};
const toneOf = (i: RackCountInfo) => (i.state === "done" ? (i.diff ? TONE.diff : TONE.done) : i.state === "counting" ? TONE.counting : TONE.none);
const roundStatus = (r: RackRound, t: T) => (r.reverted ? t("ปรับกลับแล้ว", "Reverted") : r.applied ? t("ปรับยอดแล้ว", "Stock adjusted") : r.status === "counting" ? t("รอปิดรอบ", "Round open") : r.status);

/** แถบสรุปบนผัง (ข้อ 3) + เปิด/ปิดสีสถานะนับ (ข้อ 1) */
export function RackCountBar({ api, tintOn, onTint, tintLocked, extra }: { api: RackCountApi; tintOn: boolean; onTint: (v: boolean) => void; /** มีรอบนับชั้นเปิดอยู่ = สีเปิดเสมอ */ tintLocked?: boolean; /** ปุ่มรอบนับชั้น (floor-count-pop) */ extra?: ReactNode }) {
  const t = useT();
  const s = api.summary;
  if (!s.total && !api.loading && !api.error && !extra) return null;
  const chip = "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs";
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs" role="status">
      <span className="inline-flex items-center gap-1 font-medium text-slate-700"><Icon name="clipboard-check" className="text-slate-500" />{t("นับสต๊อกชั้นนี้", "Stock count, this floor")}</span>
      <span className={`${chip} border-green-200 bg-green-50 text-green-800`}><span className="h-2 w-2 rounded-full" style={{ background: COUNT_TINT.ok }} />{t("นับเสร็จ", "Counted")} {s.done}/{s.total}</span>
      {s.counting > 0 && <span className={`${chip} border-blue-200 bg-blue-50 text-blue-800`}><span className="h-2 w-2 rounded-full" style={{ background: COUNT_TINT.busy }} />{t("กำลังนับ", "Counting")} {s.counting}</span>}
      {s.diff > 0 && <span className={`${chip} border-amber-200 bg-amber-50 text-amber-800`}><span className="h-2 w-2 rounded-full" style={{ background: COUNT_TINT.diff }} />{t("ต่างมาก", "Big diff")} {s.diff}</span>}
      <span className={`${chip} border-slate-200 bg-white text-slate-600`}><span className="h-2 w-2 rounded-full" style={{ background: COUNT_TINT.no }} />{t("ยังไม่นับ", "Not counted")} {s.none + s.partial}</span>
      <button type="button" onClick={() => onTint(!tintOn)} aria-pressed={tintOn || !!tintLocked} disabled={tintLocked} title={tintLocked ? t("มีรอบนับชั้นเปิดอยู่ — แสดงสีสถานะนับตลอด", "A floor count is open — colours stay on") : t("ระบายสีชั้นวางตามสถานะนับ", "Colour racks by count status")}
        className={`${chip} ${tintOn || tintLocked ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
        <Icon name={tintOn || tintLocked ? "eye" : "eye-off"} />{t("สีสถานะนับ", "Count colours")}
      </button>
      <button type="button" onClick={() => void api.reload()} title={t("โหลดสถานะนับล่าสุด", "Reload count status")} aria-label={t("โหลดสถานะนับล่าสุด", "Reload count status")}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="refresh" className={api.loading ? "animate-spin" : ""} /></button>
      {extra}
      {api.error && <span className="text-red-600">{t("โหลดสถานะนับไม่ได้", "Couldn't load count status")}</span>}
    </div>
  );
}

/** ป๊อปชั้นวาง (แตะชั้นวางในโหมดดูของ) */
/** เริ่ม/นับต่อ ชั้นวางหรือตู้ 1 ที่ (ของกลางในโฟลเดอร์นี้ · ป๊อปนับชั้นวาง + แผงของในชั้น ใช้ตัวเดียวกัน 2026-12-18)
 *   มีรอบกำลังนับที่รวมที่นี้ → ไปหน้านับที่ช่องนั้น · ไม่มี → open_scope เปิดรอบเฉพาะที่นี้ (มีรอบของโซนอยู่ = เพิ่มส่วนนับ) แล้วไปหน้านับ
 *   มีคนเพิ่งบันทึกที่นี้ / ชนส่วนนับของคนอื่น = ถามก่อน (element = ป๊อปถาม ต้อง render)
 *   back = ลิงก์ "← กลับผัง 3D" บนหน้านับ */
export function useRackCountStart(holderIn: WhHolder | null, info: RackCountInfo | null, prefix: string, api: RackCountApi, opts: { beforeGo?: () => void; back?: string } = {}) {
  const t = useT(); const toast = useToast(); const router = useRouter();
  const [busyAsk, setBusyAsk] = useState<{ text: string; go: () => void } | null>(null);
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const holder = holderIn as WhHolder;
  const i = info;
  const go = (countId: string | null, code: string | null) => { if (!holderIn) return; opts.beforeGo?.(); router.push(countBinHref(code ?? holderBinCode(prefix, holder, 1, 1), countId, holder.warehouse_id, opts.back)); };

  /** เริ่มนับ: เข้ารอบนับของโซน (open_scope = มีรอบอยู่ → เพิ่มส่วนนับ · ไม่มี → เปิดรอบใหม่) แล้วไปหน้านับที่ช่องแรกที่ยังไม่นับ */
  const openScope = async (allowOverlap: boolean, code: string | null = null) => {
    if (!holderIn) return;
    setStarting(true); setErr(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open_scope", holders: [holder.id], allow_overlap: allowOverlap }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 && Array.isArray(j.overlaps)) {
        const o = j.overlaps[0] as { count_id: string; count_no: string | null; by: string | null };
        setBusyAsk({ text: t(`ชั้นวางนี้อยู่ในส่วนนับของ ${o.by ?? "คนอื่น"} (รอบ ${o.count_no ?? ""}) — เข้าไปนับร่วมกันไหม?`, `This rack is already booked by ${o.by ?? "someone"} (round ${o.count_no ?? ""}). Count together?`), go: () => void openScope(true, code) });
        return;
      }
      if (!res.ok || j.error) throw new Error(j.error || t("เริ่มนับไม่ได้", "Couldn't start counting"));
      const r = (j.rounds ?? [])[0] as { id: string; count_no: string | null; opened: boolean } | undefined;
      if (!r) throw new Error(t("เริ่มนับไม่ได้", "Couldn't start counting"));
      if (Array.isArray(j.other_kind_overlaps) && j.other_kind_overlaps.length) toast.warning(t("ระวัง: ชั้นวางนี้อยู่ในรอบทดลองนับด้วย — ผลรอบทดลองไม่ปรับสต๊อก นับในรอบจริงนี้ให้ครบ", "Heads-up: this rack is also in a trial count round — trial results never change stock, count it fully in this real round"));
      toast.success(r.opened ? t(`เปิดรอบนับ ${r.count_no ?? ""} แล้ว`, `Opened count round ${r.count_no ?? ""}`) : t(`เพิ่มชั้นวางนี้ในรอบ ${r.count_no ?? ""} แล้ว`, `Added to round ${r.count_no ?? ""}`));
      void api.reload();
      go(r.id, code ?? i?.next_bin ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : t("เริ่มนับไม่ได้", "Couldn't start counting")); }
    finally { setStarting(false); }
  };
  /** code = ช่องที่จะไปนับ (ไม่ใส่ = ช่องแรกที่ยังไม่นับ) */
  const start = (code: string | null = null) => {
    if (!holderIn) return;
    if (!i) { void openScope(false, code); return; }
    const countId = i.state === "counting" ? (i.part?.count_id ?? i.round?.count_id ?? null) : null;
    const cont = () => (countId ? go(countId, code ?? i.next_bin) : void openScope(false, code));
    // ข้อ 4: มีคนบันทึกในชั้นวางนี้ไม่กี่นาทีก่อน = เตือนก่อนเข้าไปนับซ้ำ
    if (i.busy) { setBusyAsk({ text: t(`${i.busy.by} กำลังนับชั้นวางนี้ (บันทึกล่าสุด ${agoMin(i.busy.at)} นาทีก่อน) — ถ้าเป็นคุณเองหรือจะนับร่วม กดต่อได้เลย`, `${i.busy.by} is counting this rack (last saved ${agoMin(i.busy.at)} min ago). Continue if it's you or you're counting together.`), go: cont }); return; }
    cont();
  };

  const element = (
    <ConfirmDialog open={!!busyAsk} onClose={() => setBusyAsk(null)} title={t("มีคนกำลังนับอยู่", "Someone is counting")} message={busyAsk?.text ?? ""} confirmText={t("นับต่อ", "Continue")} onConfirm={() => { const g = busyAsk?.go; setBusyAsk(null); g?.(); }} />
  );
  return { start, starting, err, setErr, element };
}

export function RackCountModal({ open, onClose, holder, info, prefix, where, zoneName, api, onShowContents, stockZones, canEditLayout, onLayoutChanged }: {
  open: boolean; onClose: () => void; holder: WhHolder | null; info: RackCountInfo | null;
  /** prefix รหัสช่องของชั้นนี้ เช่น "A-2F-" */ prefix: string;
  /** "ตึก NCM ชั้น 2F" */ where: string; zoneName: string | null;
  api: RackCountApi; onShowContents: () => void;
  /** ชั้นวางยังไม่มีโซน → เลือกโซนในป๊อปได้เลย (ตัวเดียวกับป๊อปเปิดรอบนับชั้น) */
  stockZones?: ZoneFixOption[]; canEditLayout?: boolean; onLayoutChanged?: () => void;
}) {
  const t = useT(); const { lang } = useLang(); const toast = useToast(); const router = useRouter();
  const { start, starting, err, setErr, element: busyEl } = useRackCountStart(holder, info, prefix, api, { beforeGo: onClose });
  const [showHist, setShowHist] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setErr(null); setShowHist(false); setReopenOpen(false); setReason(""); } }, [open, holder?.id, setErr]);
  if (!holder) return null;

  const levels = Array.from({ length: holder.levels }, (_, i) => holder.levels - i);
  const binsPer = holder.bins * holder.units.length;
  // ราวตะขอ: ตะขอแต่ละชั้นไม่เท่ากัน → นับช่องรวมจากทุกชั้น
  const binsTxt = holder.perLevel ? t(`${holder.levels} ชั้น · ตะขอ ${holder.perLevel.reduce((a, b) => a + b, 0)} ตัว`, `${holder.levels} tiers · ${holder.perLevel.reduce((a, b) => a + b, 0)} hooks`) : t(`${holder.levels} ระดับ × ${binsPer} ช่อง`, `${holder.levels} levels × ${binsPer} bins`);
  const i = info;

  const reopen = async () => {
    setSaving(true);
    try {
      const res = await apiFetch("/api/inventory/count/racks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reopen", holder_id: holder.id, reason }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "failed");
      setReopenOpen(false); setReason("");
      await api.reload();
      const id = j.reset?.id as string | undefined;
      toast.undo(t(`เปิดให้นับ ${holder.code} ใหม่แล้ว`, `${holder.code} reopened for recount`), async () => { if (id) await undoReset(id); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เปิดให้นับใหม่ไม่ได้", "Couldn't reopen")); }
    finally { setSaving(false); }
  };
  const undoReset = async (id: string) => {
    const res = await apiFetch("/api/inventory/count/racks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "undo", reset_id: id }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) { toast.error(j.error || t("ย้อนไม่ได้", "Couldn't undo")); return; }
    toast.success(t("ย้อนแล้ว — กลับไปใช้ผลนับเดิม", "Undone, previous count restored"));
    await api.reload();
  };

  const startLabel = !i || i.state === "none" || i.state === "partial" ? t("เริ่มนับชั้นวางนี้", "Start counting this rack")
    : i.state === "counting" ? t(`นับต่อ (${i.counted + i.skipped}/${i.total} ช่อง)`, `Continue (${i.counted + i.skipped}/${i.total} bins)`)
    : t("เปิดหน้านับ (ดู/แก้ผลนับ)", "Open count page");
  const doneLine = i && i.state === "done" ? t(`นับเสร็จ ${fmtAt(i.done_at, lang)}${i.counters.length ? ` · โดย ${i.counters.join(", ")}` : ""}`, `Counted ${fmtAt(i.done_at, lang)}${i.counters.length ? ` · by ${i.counters.join(", ")}` : ""}`)
    : i && i.state === "counting" ? (i.busy ? t(`กำลังนับโดย ${i.busy.by} · ${agoMin(i.busy.at)} นาทีก่อน`, `Being counted by ${i.busy.by} · ${agoMin(i.busy.at)} min ago`)
      : i.part?.by ? t(`คนนับ: ${i.part.by}${i.last_at ? ` · ล่าสุด ${fmtAt(i.last_at, lang)}` : ""}`, `Counter: ${i.part.by}${i.last_at ? ` · last ${fmtAt(i.last_at, lang)}` : ""}`)
      : i.last_at ? t(`บันทึกล่าสุด ${fmtAt(i.last_at, lang)}`, `Last saved ${fmtAt(i.last_at, lang)}`) : "")
    : i?.reset ? t(`หัวหน้าเปิดให้นับใหม่ ${fmtAt(i.reset.reopened_at, lang)}${i.reset.reason ? ` · ${i.reset.reason}` : ""}`, `Reopened ${fmtAt(i.reset.reopened_at, lang)}${i.reset.reason ? ` · ${i.reset.reason}` : ""}`)
    : i?.history[0] ? t(`นับล่าสุด ${fmtAt(i.history[0].last_at, lang)}`, `Last counted ${fmtAt(i.history[0].last_at, lang)}`) : "";
  const btn = "inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50";

  return (
    <>
      <ERPModal open={open} onClose={onClose} size="md" defaultExpanded={false} storageKey="wh3d-rack-count"
        title={holder.title} description={[zoneName, where, binsTxt].filter(Boolean).join(" · ")}>
        {!i && api.loading ? <p className="text-sm text-slate-500">{t("กำลังโหลดสถานะนับ…", "Loading count status…")}</p> : (
          <div className="space-y-3">
            <div className={`rounded-lg border px-3 py-2 text-sm ${i ? toneOf(i) : TONE.none}`}>
              <div className="font-medium">{i ? stateText(i, t) : t("ยังไม่นับ", "Not counted")} · {(i?.counted ?? 0) + (i?.skipped ?? 0)}/{i?.total ?? 0} {t("ช่อง", "bins")}</div>
              {doneLine && <div className="text-xs opacity-90">{doneLine}</div>}
              {i?.round && i.state === "done" && <div className="text-xs opacity-80">{t("รอบ", "Round")} {i.round.count_no ?? ""} · {roundStatus(i.round, t)}</div>}
            </div>

            <div className="rounded-lg border border-slate-100">
              {levels.map((lv) => (
                <div key={lv} className="flex min-w-0 items-center gap-2 border-b border-slate-100 px-2 py-1.5 last:border-b-0">
                  <span className="w-16 shrink-0 text-xs text-slate-500">{t("ระดับ", "Level")} {lv}</span>
                  <div className="flex min-w-0 flex-wrap gap-1">
                    {Array.from({ length: holderBinsAt(holder, lv) }, (_, k) => k + 1).map((b) => {
                      const code = holderBinCode(prefix, holder, lv, b).toUpperCase();
                      const st = i?.bin_state[code];
                      const color = st === "skip" ? "#D3D1C7" : st ? COUNT_TINT[st] : COUNT_TINT.no;
                      return <span key={b} title={`${code} · ${holderBinLabel(holder, b)} · ${st === "skip" ? t("ข้าม", "Skipped") : st === "diff" ? t("ต่างมาก", "Big diff") : st === "busy" ? t("กำลังนับ", "Counting") : st ? t("นับแล้ว", "Counted") : t("ยังไม่นับ", "Not counted")}`}
                        className={`inline-block h-3.5 w-5 rounded-sm border border-black/10 ${st ? "" : "opacity-50"}`} style={{ background: color }} />;
                    })}
                  </div>
                </div>
              ))}
            </div>

            {!holder.warehouse_id && <FloorZoneFix holders={[holder]} zones={stockZones ?? []} canEdit={!!canEditLayout} onChanged={() => { setErr(null); void api.reload(); onLayoutChanged?.(); }} />}
            {err && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
            <button type="button" onClick={() => start()} disabled={starting || !holder.warehouse_id}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              <Icon name="clipboard-check" />{starting ? t("กำลังเปิด…", "Opening…") : startLabel}
            </button>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => { onClose(); onShowContents(); }}><Icon name="package" />{t("ดูของในชั้นวาง", "Rack contents")}</button>
              <a className={btn} href={`/inventory/layout/rack-labels?mode=count&ids=${holder.id}`} target="_blank" rel="noopener"><Icon name="printer" />{t("พิมพ์ใบนับ", "Print count sheet")}</a>
              <button type="button" className={btn} onClick={() => setShowHist((v) => !v)} aria-expanded={showHist}><Icon name="history" />{t("ประวัติการนับ", "Count history")}</button>
            </div>

            {showHist && (
              <div className="rounded-lg border border-slate-100 text-xs">
                {i?.reset && (
                  <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-2 py-1.5">
                    <Icon name="repeat" className="text-slate-500" />
                    <span className="min-w-0 flex-1">{t("เปิดให้นับใหม่", "Reopened")} {fmtAt(i.reset.reopened_at, lang)} · {(i.reset.reopened_by ?? "").split("@")[0]}{i.reset.reason ? ` · ${i.reset.reason}` : ""}</span>
                    {api.canReopen && <button type="button" onClick={() => void undoReset(i.reset!.id)} className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 hover:bg-slate-50">{t("ย้อน", "Undo")}</button>}
                  </div>
                )}
                {(i?.history ?? []).length ? i!.history.map((r) => (
                  <div key={r.count_id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-slate-100 px-2 py-1.5 last:border-b-0">
                    <span className="font-mono text-slate-700">{r.count_no ?? r.count_id.slice(0, 8)}</span>
                    <span className="text-slate-500">{fmtAt(r.last_at, lang)}</span>
                    <span className="text-slate-700">{r.counted + r.skipped}/{r.total} {t("ช่อง", "bins")}</span>
                    {r.diff && <span className="rounded bg-amber-50 px-1.5 text-amber-800">{t("ต่างมาก", "Big diff")}</span>}
                    <span className="text-slate-500">{roundStatus(r, t)}</span>
                    {r.counters.length > 0 && <span className="text-slate-400">{r.counters.join(", ")}</span>}
                    <a href={countBinHref(holderBinCode(prefix, holder, 1, 1), r.count_id)} className="ml-auto text-blue-700 underline">{t("ดูรอบนี้", "Open")}</a>
                  </div>
                )) : <p className="px-2 py-2 text-slate-500">{t("ยังไม่เคยนับชั้นวางนี้", "This rack has never been counted")}</p>}
              </div>
            )}

            {api.canReopen && i && (i.state === "done" || i.state === "partial") && (
              reopenOpen ? (
                <div className="rounded-lg border border-slate-200 p-2">
                  <p className="mb-1 text-xs text-slate-600">{t("ผลนับเดิมยังอยู่ในประวัติ · ชั้นวางนี้จะกลับเป็น \"ยังไม่นับ\" จนกว่าจะนับใหม่ · ย้อนได้", "The old count stays in history. The rack shows \"not counted\" until recounted. You can undo.")}</p>
                  <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder={t("เหตุผล (ไม่บังคับ) เช่น ของถูกย้ายมาเพิ่ม", "Reason (optional), e.g. stock was moved in")}
                    className="mb-2 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setReopenOpen(false)} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
                    <button type="button" onClick={() => void reopen()} disabled={saving} className="h-8 rounded-lg bg-slate-800 px-3 text-sm text-white hover:bg-slate-900 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("เปิดให้นับใหม่", "Reopen")}</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setReopenOpen(true)} className="inline-flex items-center gap-1 text-xs text-slate-500 underline hover:text-slate-700">
                  <Icon name="repeat" />{t("เปิดให้นับใหม่ (หัวหน้า)", "Reopen for recount (supervisor)")}
                </button>
              )
            )}
          </div>
        )}
      </ERPModal>
      {busyEl}
    </>
  );
}
