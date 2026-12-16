"use client";

/**
 * โหมดทดลองนับ — แถบเหลือง "ทดลอง" + รายงานสุขภาพระบบ + เปลี่ยนเป็นรอบจริง / ล้างรอบทดลอง (เจ้าของเลือก 2026-12-16 ข้อ 1.1-1.3)
 *   แถบ: ติดบนตลอดเวลาในรอบทดลอง (sticky) · รอบที่เพิ่งเปลี่ยนเป็นจริง = แถบฟ้าเล็ก + ปุ่ม "กลับเป็นทดลอง" (ย้อนได้ตราบใดที่ยังไม่ปิดรอบ)
 *   รายงาน: GET /api/inventory/count/trial?id= (lib/stock-count-trial.trialHealth) — สแกนติด % · รหัสที่สแกนไม่เจอ · เลือกเอง · ไม่มีรหัสช่อง ·
 *           ข้ามช่อง · ช่องบนผังที่ยังไม่นับ · สินค้าหาไม่เจอ · ไม่มีบาร์โค้ด · เวลาเฉลี่ยต่อช่อง
 *   ล้างรอบทดลอง = ยกเลิกรอบ (ไม่ลบ · เปิดกลับได้) ผ่าน action "cancel" เดิม
 * ใช้ของกลาง: ERPModal · ConfirmDialog · useToast · Icon · LoadingState · useT
 */
import { useCallback, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { fmtDuration, SCAN_RATE_OK, SCAN_RATE_WARN, type TrialHealth } from "@/lib/stock-count-trial";
import type { CountSession } from "@/app/api/inventory/count/route";

const post = async (url: string, body: Record<string, unknown>) => {
  const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
  return j;
};
const TONE: Record<string, string> = { good: "text-emerald-700 bg-emerald-50 border-emerald-200", warn: "text-amber-800 bg-amber-50 border-amber-200", bad: "text-red-700 bg-red-50 border-red-200" };

export function TrialBar({ session, canAdjust, onChanged, onDiscarded }: {
  session: CountSession; canAdjust: boolean;
  onChanged: () => Promise<void> | void;
  /** ล้างรอบทดลองแล้ว → กลับหน้ารายการ */
  onDiscarded: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<TrialHealth | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | "real" | "trial" | "discard">(null);
  const [busy, setBusy] = useState(false);
  const counting = session.status === "counting";

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const res = await apiFetch(`/api/inventory/count/trial?id=${encodeURIComponent(session.id)}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "โหลดรายงานไม่ได้");
      setHealth(j.health as TrialHealth);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดรายงานไม่ได้"); }
    finally { setLoading(false); }
  }, [session.id]);
  const openReport = () => { setOpen(true); void load(); };

  const convert = async (toReal: boolean) => {
    setBusy(true);
    try {
      const j = await post("/api/inventory/count/trial", { action: "convert", count_id: session.id, to_real: toReal });
      setAsk(null); setOpen(false);
      await onChanged();
      if (toReal) toast.undo(t(`เปลี่ยนเป็นรอบจริงแล้ว · ถ่ายยอดระบบใหม่ ${j.refreshed ?? 0} รายการ`, `Switched to a real round · ${j.refreshed ?? 0} system qty refreshed`), async () => {
        try { await post("/api/inventory/count/trial", { action: "convert", count_id: session.id, to_real: false }); await onChanged(); toast.success(t("กลับเป็นรอบทดลองแล้ว", "Back to trial")); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")); }
      }, { ms: 10000 });
      else toast.success(t("กลับเป็นรอบทดลองแล้ว", "Back to trial"));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Failed")); }
    finally { setBusy(false); }
  };
  const discard = async () => {
    setBusy(true);
    try {
      await post("/api/inventory/count", { action: "cancel", count_id: session.id, reason: "ล้างรอบทดลอง (โหมดทดลองนับ)" });
      setAsk(null); setOpen(false);
      toast.undo(t(`ล้างรอบทดลอง ${session.count_no ?? ""} แล้ว`, `Trial round ${session.count_no ?? ""} discarded`), async () => {
        try { await post("/api/inventory/count", { action: "reopen", count_id: session.id }); toast.success(t("เปิดรอบทดลองกลับมาแล้ว", "Trial round restored")); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")); }
      }, { ms: 10000 });
      onDiscarded();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Failed")); }
    finally { setBusy(false); }
  };

  // รอบจริงที่เปลี่ยนมาจากทดลอง (ยังนับอยู่) → แถบเล็ก + ย้อนกลับได้
  if (!session.is_trial) {
    if (!session.trial_converted_at || !counting) return null;
    return (
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
        <Icon name="circle-check" />
        <span className="min-w-0 flex-1">{t("รอบนี้เปลี่ยนจากรอบทดลองเป็นรอบจริงแล้ว — ปิดรอบได้ตามปกติ", "This round was switched from trial to real — it can be closed as usual")}</span>
        {canAdjust && <button type="button" onClick={() => setAsk("trial")} disabled={busy} className="rounded-md border border-blue-300 bg-white px-2 py-0.5 hover:bg-blue-100 disabled:opacity-50">{t("กลับเป็นทดลอง", "Back to trial")}</button>}
        <ConfirmDialog open={ask === "trial"} onClose={() => { if (!busy) setAsk(null); }} loading={busy} onConfirm={() => void convert(false)}
          title={t("กลับเป็นรอบทดลอง?", "Back to trial?")} confirmText={t("กลับเป็นทดลอง", "Back to trial")}
          message={t("ยอดที่นับไว้คงเดิม · ปิดรอบ/ปรับสต๊อกไม่ได้จนกว่าจะเปลี่ยนเป็นรอบจริงอีกครั้ง", "Counts are kept · stock can't be adjusted until it is switched to real again")} />
      </div>
    );
  }

  const h = health;
  const rateTone = h?.scan.tone ? TONE[h.scan.tone] : "text-slate-600 bg-slate-50 border-slate-200";
  return (
    <>
      <div className="sticky top-0 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-100 px-3 py-2 text-sm text-amber-900 shadow-sm">
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-xs font-bold text-amber-950"><Icon name="flask" />{t("ทดลอง", "TRIAL")}</span>
        <span className="min-w-0 flex-1 text-xs sm:text-sm">{t("โหมดทดลองนับ — นับ/สแกนได้จริง แต่ไม่แตะสต๊อกจริง ไม่สร้างสินค้าจริง และไม่เข้ารายงาน", "Trial count — scan and count for real, but stock, products and reports are never touched")}</span>
        {counting && <button type="button" onClick={openReport} className="h-8 rounded-lg bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700">{t("จบรอบ · ดูรายงาน", "Finish · view report")}</button>}
        {counting && <button type="button" onClick={() => setAsk("discard")} disabled={busy} className="h-8 rounded-lg border border-amber-400 bg-white px-3 text-xs text-amber-800 hover:bg-amber-50 disabled:opacity-50">{t("ล้างรอบทดลอง", "Discard")}</button>}
      </div>

      <ERPModal open={open} onClose={() => { if (!busy) setOpen(false); }} size="lg" closeOnBackdrop={!busy}
        title={t(`รายงานสุขภาพระบบ · ${session.count_no ?? ""}`, `System health report · ${session.count_no ?? ""}`)}
        description={t("ผลจากรอบทดลอง — ดูว่าการสแกน/ผังคลัง/ข้อมูลสินค้าพร้อมนับจริงหรือยัง", "From this trial round — is scanning, the warehouse map and product data ready for a real count?")}
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => void load()} disabled={loading} className="mr-auto inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon name="refresh" />{t("โหลดใหม่", "Refresh")}</button>
            <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("นับต่อ", "Keep counting")}</button>
            <button type="button" onClick={() => setAsk("discard")} disabled={busy} className="h-9 rounded-lg border border-red-200 px-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">{t("ล้างรอบทดลอง", "Discard trial")}</button>
            {canAdjust
              ? <button type="button" onClick={() => setAsk("real")} disabled={busy} className="h-9 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{t("ผลถูกแล้ว · เปลี่ยนเป็นรอบจริง", "Looks right · make it real")}</button>
              : <span className="text-xs text-slate-400">{t("เปลี่ยนเป็นรอบจริงได้เฉพาะคนที่มีสิทธิ์ปรับสต๊อก", "Only people who can adjust stock can make it real")}</span>}
          </div>
        }>
        {loading && !h ? <LoadingState rows={4} /> : err ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>
        ) : h && (
          <div className="space-y-3 text-sm">
            {/* ตัวเลขหลัก */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className={`rounded-xl border p-3 ${rateTone}`}>
                <div className="text-xs">{t("สแกนติด", "Scan success")}</div>
                <div className="text-2xl font-semibold tabular-nums">{h.scan.rate == null ? "—" : `${h.scan.rate}%`}</div>
                <div className="text-[11px] opacity-80">{t(`ติด ${h.scan.ok} · ไม่ติด ${h.scan.miss} ครั้ง`, `${h.scan.ok} ok · ${h.scan.miss} missed`)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">{t("เวลาเฉลี่ยต่อช่อง", "Avg time per bin")}</div>
                <div className="text-2xl font-semibold tabular-nums text-slate-800">{fmtDuration(h.time.avgSec, t("", "en") === "en")}</div>
                <div className="text-[11px] text-slate-500">{t(`${h.time.bins} ช่อง · รวม ${h.time.totalMin} นาที`, `${h.time.bins} bins · ${h.time.totalMin} min total`)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">{t("สินค้าหาในระบบไม่เจอ", "Not found in system")}</div>
                <div className="text-2xl font-semibold tabular-nums text-slate-800">{h.notFound.newItems + h.notFound.codes}</div>
                <div className="text-[11px] text-slate-500">{t(`เพิ่มเป็นสินค้าใหม่ ${h.notFound.newItems} · รหัสสแกนไม่เจอ ${h.notFound.codes}`, `${h.notFound.newItems} new items · ${h.notFound.codes} unknown codes`)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-xs text-slate-500">{t("ช่องบนผัง", "Map bins")}</div>
                <div className="text-2xl font-semibold tabular-nums text-slate-800">{h.bins.total == null ? h.bins.counted : `${h.bins.counted}/${h.bins.total}`}</div>
                <div className="text-[11px] text-slate-500">{t(`นับแล้ว · ข้าม ${h.skipped.length} · ไม่มีรหัสช่อง ${h.offMap.lines}`, `counted · ${h.skipped.length} skipped · ${h.offMap.lines} without bin`)}</div>
              </div>
            </div>
            <p className="text-[11px] text-slate-400">{t(`เกณฑ์สแกนติด: ${SCAN_RATE_OK}% ขึ้นไป = ดี · ${SCAN_RATE_WARN}-${SCAN_RATE_OK - 1}% = พอใช้ · ต่ำกว่า = ต้องแก้ฉลาก/บาร์โค้ด · เวลาต่อช่องตัดช่วงพักเกิน 30 นาทีออก`, `Scan rule: ${SCAN_RATE_OK}%+ good · ${SCAN_RATE_WARN}-${SCAN_RATE_OK - 1}% fair · lower = fix labels · breaks over 30 min are excluded`)} · {t(`นับแล้ว ${h.counted.lines} บรรทัด / ${h.counted.skus} SKU`, `${h.counted.lines} lines / ${h.counted.skus} SKUs counted`)}</p>

            <Section icon="barcode" title={t("รหัสที่สแกนไม่เจอ", "Codes not found")} n={h.scan.misses.length} empty={t("ไม่มี — สแกนเจอทุกครั้ง", "None")}>
              {h.scan.misses.map((m) => <Row key={m.code} a={<span className="font-mono">{m.code}</span>} b={t(`${m.times} ครั้ง${m.bins.length ? ` · ช่อง ${m.bins.join(", ")}` : ""}`, `${m.times}×${m.bins.length ? ` · bins ${m.bins.join(", ")}` : ""}`)} />)}
            </Section>
            <Section icon="hand-click" title={t("สินค้าที่ต้องเลือกเอง (ไม่ได้สแกน)", "Picked by hand (not scanned)")} n={h.picks.items.length} empty={t("ไม่มี", "None")}
              hint={t("มักเป็นของที่ไม่มีฉลาก หรือฉลากสแกนไม่ติด", "Usually items without a label, or a label that won't scan")}>
              {h.picks.items.map((p) => <Row key={p.code} a={<span className="font-mono">{p.code}</span>} b={t(`${p.times} ครั้ง`, `${p.times}×`)} />)}
            </Section>
            <Section icon="map-pin" title={t("นับแบบไม่มีรหัสช่อง (ยังไม่มีบนผัง)", "Counted without a bin code")} n={h.offMap.skus.length} empty={t("ไม่มี — ทุกรายการมีช่อง", "None")}>
              {h.offMap.skus.map((s) => <Row key={s} a={<span className="font-mono">{s}</span>} />)}
            </Section>
            <Section icon="arrow-forward-up" title={t("ช่องที่ข้าม", "Skipped bins")} n={h.skipped.length} empty={t("ไม่มี", "None")}>
              {h.skipped.map((s) => <Row key={s.code} a={<span className="font-mono">{s.code}</span>} b={s.reason} />)}
            </Section>
            <Section icon="layout-grid" title={t("ช่องบนผังที่ยังไม่นับ", "Map bins not counted yet")} n={h.bins.missing.length} empty={h.bins.total == null ? t("คลังนี้ยังไม่มีผัง", "No map for this warehouse") : t("ครบทุกช่อง", "All bins done")}
              hint={t("รอบทดลองที่นับแค่บางส่วน ช่องที่เหลือจะขึ้นตรงนี้ (ไม่ใช่ปัญหา)", "If you only trialled part of the zone, the rest shows here (not a problem)")}>
              <div className="flex flex-wrap gap-1 px-3 py-2">{h.bins.missing.map((c) => <span key={c} className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{c}</span>)}</div>
            </Section>
            <Section icon="barcode-off" title={t("SKU ที่นับแล้วแต่ไม่มีบาร์โค้ดในระบบ", "Counted SKUs without a barcode")} n={h.noBarcode.length} empty={t("ไม่มี", "None")}
              hint={t("ไม่ผิดถ้าฉลากใช้รหัส SKU — ถ้าจะใช้บาร์โค้ดสินค้า ให้เติมในหน้าสินค้า", "Fine if labels use the SKU code — add barcodes on the product page if you use them")}>
              <div className="flex flex-wrap gap-1 px-3 py-2">{h.noBarcode.map((c) => <span key={c} className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">{c}</span>)}</div>
            </Section>
            {h.time.slowest.length > 0 && (
              <Section icon="clock" title={t("ช่องที่ใช้เวลานานสุด", "Slowest bins")} n={h.time.slowest.length} empty="">
                {h.time.slowest.map((s) => <Row key={s.loc} a={<span className="font-mono">{s.loc}</span>} b={fmtDuration(s.sec, t("", "en") === "en")} />)}
              </Section>
            )}
          </div>
        )}
      </ERPModal>

      <ConfirmDialog open={ask === "real"} onClose={() => { if (!busy) setAsk(null); }} loading={busy} onConfirm={() => void convert(true)}
        title={t("เปลี่ยนเป็นรอบจริง?", "Make this a real round?")} confirmText={t("เปลี่ยนเป็นรอบจริง", "Make it real")}
        message={t("ยอดที่นับไว้คงเดิม · ยอดระบบจะถ่ายใหม่ ณ ตอนนี้ · จากนั้นปิดรอบแล้วสต๊อกจริงจะเปลี่ยน และสินค้าใหม่อนุมัติสร้าง SKU ได้ — ย้อนกลับเป็นทดลองได้ตราบใดที่ยังไม่ปิดรอบ",
          "Counts are kept · system qty is re-taken now · after this, closing the round changes real stock and new items can become SKUs — you can switch back to trial until the round is closed")} />
      <ConfirmDialog open={ask === "discard"} onClose={() => { if (!busy) setAsk(null); }} loading={busy} onConfirm={() => void discard()} variant="danger"
        title={t("ล้างรอบทดลองทิ้ง?", "Discard this trial round?")} confirmText={t("ล้างรอบทดลอง", "Discard")}
        message={t("รอบนี้จะถูกยกเลิก (ไม่ลบ) — ไม่กระทบสต๊อก · กู้คืนได้ด้วยปุ่มย้อนกลับ หรือ \"เปิดกลับ\" ในรายการรอบ", "The round is cancelled (not deleted) — stock is untouched · restore with Undo or \"Reopen\" in the round list")} />
    </>
  );
}

function Section({ icon, title, n, empty, hint, children }: { icon: string; title: string; n: number; empty: string; hint?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(n > 0 && n <= 8);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <button type="button" onClick={() => n > 0 && setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
        <Icon name={icon} className="text-slate-500" />
        <span className="min-w-0 flex-1 font-medium text-slate-700">{title}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${n ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{n}</span>
        {n > 0 && <Icon name={open ? "chevron-down" : "chevron-right"} className="text-slate-400" />}
      </button>
      {hint && n > 0 && <p className="px-3 pb-1 text-[11px] text-slate-400">{hint}</p>}
      {n === 0 ? (empty ? <p className="px-3 pb-2 text-xs text-slate-400">{empty}</p> : null) : open && <div className="divide-y divide-slate-50 border-t border-slate-100">{children}</div>}
    </div>
  );
}

function Row({ a, b }: { a: React.ReactNode; b?: React.ReactNode }) {
  return <div className="flex items-center gap-2 px-3 py-1.5 text-xs"><span className="min-w-0 flex-1 truncate text-slate-700">{a}</span>{b && <span className="shrink-0 text-slate-500">{b}</span>}</div>;
}
