"use client";

/**
 * การ์ด "ของเข้า–ออก QC" บนแดชบอร์ดโกดัง QC (เจ้าของเลือก 2026-12-19 แบบ A + ข้อเสนอ 1-6)
 *   ซ้าย = 6 ทางเข้า · กลาง = ยอดตอนนี้ · ขวา = 6 ทางออก · มือถือเรียงบนลงล่าง
 *   1) ตัวเลขต่อทางจากประวัติจริง · ทางที่ไม่มีใครใช้ = สีเทา
 *   2) แตะทาง = ป๊อปรายการล่าสุด (ERPModal)
 *   3) ค้างเกิน 7 วัน = ป้ายแดง
 *   5) ช่วงเวลา วันนี้ / 7 วัน / 30 วัน / เดือนนี้ (Choice กลาง · จำต่อคน)
 *   6) ปุ่มลัดในป๊อปของแต่ละทาง
 * ข้อมูล: GET /api/qc-warehouse/flow · ทางทั้งหมด = lib/qc-flow.ts (ผังกลางคู่กัน: lib/flow-map.ts)
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { QC_FLOW_PATHS, QC_FLOW_RANGES, QC_STALE_DAYS, qcPathLabel, type QcFlowKey, type QcFlowPath, type QcFlowRange, type QcFlowStat } from "@/lib/qc-flow";
import type { QcFlowRow } from "@/app/api/qc-warehouse/flow/route";

// ป๊อปตั้งกฎบอทไลน์รับของ (ของกลางเดิมของหน้ารับสินค้าออนไลน์) — โหลดเฉพาะตอนกด
const OrlBotSettings = dynamic(() => import("@/components/online-receive/bot-settings").then((m) => m.OrlBotSettings), { ssr: false });
type BotStatus = { connected: boolean; today: number; canEdit: boolean };

export type QcFlowGo = QcFlowPath["go"]["to"];
const fmt = (n: number) => Math.round(n).toLocaleString("th-TH");

export function QcFlowCard({ now, onGo }: {
  /** ยอดตอนนี้ (กล่องกลาง) */
  now: { queue: number; good: number; defect: number; repairing: number };
  /** ปุ่มลัด (ข้อเสนอ 6) — หน้าแม่สลับมุมมอง/เปิดป๊อป */
  onGo: (to: QcFlowGo) => void;
}) {
  const t = useT();
  const [open, setOpen] = useUserPref<boolean>("qc_flow_open", true, (v) => (typeof v === "boolean" ? v : null));
  const [range, setRange] = useUserPref<QcFlowRange>("qc_flow_range", "30d", (v) => ((QC_FLOW_RANGES as unknown[]).includes(v) ? (v as QcFlowRange) : null));
  const [stats, setStats] = useState<Record<string, QcFlowStat> | null>(null);
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [botOpen, setBotOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [path, setPath] = useState<QcFlowPath | null>(null);
  const [rows, setRows] = useState<QcFlowRow[] | null>(null);
  const [rowsErr, setRowsErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null); setStats(null);
    try {
      const r = await apiFetch(`/api/qc-warehouse/flow?range=${range}`); const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดผังเข้า–ออกไม่ได้", "Couldn't load the in/out flow"));
      setStats(Object.fromEntries((j.stats as QcFlowStat[]).map((s) => [s.key, s])));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [range, t]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  // ป้ายบอทไลน์บนการ์ด — โหลดตอนเปิดผัง + หลังปิดป๊อปตั้งกฎ (เงียบถ้าพลาด ไม่บังผัง)
  const loadBot = useCallback(async () => {
    try { const r = await apiFetch("/api/online-stock/receive?bot_status=1"); const j = await r.json(); if (r.ok && !j.error) setBot({ connected: !!j.connected, today: Number(j.today) || 0, canEdit: !!j.canEdit }); } catch { /* ป้ายไม่ขึ้นก็ไม่เป็นไร */ }
  }, []);
  useEffect(() => { if (open) void loadBot(); }, [open, loadBot]);

  const openPath = async (p: QcFlowPath) => {
    setPath(p); setRows(null); setRowsErr(null);
    try {
      const r = await apiFetch(`/api/qc-warehouse/flow?range=${range}&path=${p.key}`); const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดรายการไม่ได้", "Couldn't load the list"));
      setRows(j.rows as QcFlowRow[]);
    } catch (e) { setRowsErr(e instanceof Error ? e.message : String(e)); }
  };

  const rangeLabel: Record<QcFlowRange, string> = { today: t("วันนี้", "Today"), "7d": t("7 วัน", "7 days"), "30d": t("30 วัน", "30 days"), month: t("เดือนนี้", "This month") };
  const pathBox = (p: QcFlowPath) => {
    const s = stats?.[p.key as QcFlowKey];
    const L = qcPathLabel(p);
    const idle = !s || s.events === 0;
    const main = (
      <button key={p.key} type="button" onClick={() => void openPath(p)}
        className={`mb-1.5 flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left hover:border-slate-400 ${idle ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}>
        <span className="min-w-0">
          <span className={`block truncate text-[12px] font-medium ${idle ? "text-slate-400" : "text-slate-800"}`}>{t(L.th, L.en)}</span>
          <span className="block truncate text-[11px] text-slate-400">{t(L.sub, L.sub_en)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className={`text-[12px] font-semibold tabular-nums ${idle ? "text-slate-300" : "text-slate-700"}`}>{s ? fmt(s.qty || s.events) : "…"}</span>
          {s && s.stale > 0 && <span className="rounded-full bg-rose-100 px-1.5 text-[10px] text-rose-700">{t(`ค้าง >${QC_STALE_DAYS} วัน ${s.stale}`, `${s.stale} > ${QC_STALE_DAYS}d`)}</span>}
        </span>
      </button>
    );
    if (p.go.to !== "online") return main;
    // ทางรับเข้าผ่านไลน์: ปุ่ม ⚙ ตั้งกฎ บนการ์ดเลย (แบบ ก · เจ้าของเลือก 2026-12-20) + ป้ายสถานะบอท
    return (
      <div key={p.key} className="flex items-start gap-1.5">
        <div className="min-w-0 flex-1">{main}</div>
        <button type="button" onClick={() => setBotOpen(true)}
          title={bot?.canEdit === false ? t("ดูกฎบอทไลน์รับของ (ดูอย่างเดียว)", "View LINE bot rules (view only)") : t("ตั้งกฎบอทไลน์รับของ", "Set LINE receiving bot rules")}
          className="mb-1.5 flex shrink-0 flex-col items-center justify-center gap-0.5 self-stretch rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100">
          <span className="inline-flex items-center gap-1"><Icon value="i:settings" size={13} />{bot?.canEdit === false ? t("ดูกฎ", "Rules") : t("ตั้งกฎ", "Rules")}</span>
          {bot && <span className="inline-flex items-center gap-1 text-[10px] font-normal text-slate-500" title={bot.connected ? t("ผูกกลุ่มไลน์แล้ว", "LINE group linked") : t("ยังไม่ผูกกลุ่มไลน์", "No LINE group linked")}>
            <span className={`h-1.5 w-1.5 rounded-full ${bot.connected ? "bg-emerald-500" : "bg-slate-300"}`} />{t(`วันนี้ ${bot.today}`, `${bot.today} today`)}
          </span>}
        </button>
      </div>
    );
  };

  const lastAny = stats ? Object.values(stats).map((s) => s.last).filter(Boolean).sort().pop() ?? null : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Icon name="route" className="text-slate-500" />
          <span className="text-sm font-semibold text-slate-800">{t("ของเข้า–ออก QC", "QC in / out")}</span>
          <span className="hidden text-xs text-slate-500 sm:inline">{t("ทุกทางที่ของเข้าและออกจาก QC · แตะทาง = ดูรายการ", "Every way goods enter and leave QC · tap a path for the list")}</span></div>
        <div className="flex items-center gap-2">
          {open && <Choice use="one" options={QC_FLOW_RANGES.map((k) => ({ key: k, label: rangeLabel[k] }))} value={range} onChange={setRange} collapseAt={false} collapseAtMobile={false} />}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50">
            <Icon name={open ? "chevron-up" : "chevron-down"} />{open ? t("ย่อ", "Collapse") : t("ดูผัง", "Show flow")}
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-2">
          {err ? <ErrorState title={err} onRetry={() => void load()} /> : (
            <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_170px_minmax(0,1fr)]">
              <div><div className="mb-1.5 flex items-center gap-1 text-[12px] text-slate-500"><Icon name="arrow-big-right" />{t("ของเข้า QC", "Into QC")}</div>
                {QC_FLOW_PATHS.filter((p) => p.dir === "in").map(pathBox)}</div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-center md:mt-6">
                <div className="text-sm font-semibold text-indigo-800">{t("โกดัง QC", "QC warehouse")}</div>
                <div className="mb-2 text-[11px] text-indigo-600">{t("ตอนนี้ (ตามระบบ)", "Now (per system)")}</div>
                {([[t("รอ QC", "Waiting QC"), now.queue], [t("ของดีบนชั้น", "Good on shelf"), now.good], [t("ของเสีย", "Defects"), now.defect], [t("กำลังซ่อม", "In repair"), now.repairing]] as const).map(([l, v]) => (
                  <div key={l} className="flex justify-between text-[12px] text-indigo-900"><span>{l}</span><b className="font-semibold tabular-nums">{fmt(v)}</b></div>
                ))}
                {stats && <div className={`mt-2 text-[11px] ${lastAny ? "text-indigo-600" : "text-rose-600"}`}>{lastAny
                  ? t(`บันทึกล่าสุด ${new Date(lastAny).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`, `Last record ${new Date(lastAny).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`)
                  : t(`ไม่มีการบันทึกในช่วง${rangeLabel[range]}`, `No records in ${rangeLabel[range].toLowerCase()}`)}</div>}
              </div>
              <div><div className="mb-1.5 flex items-center gap-1 text-[12px] text-slate-500"><Icon name="arrow-big-right" />{t("ของออกจาก QC", "Out of QC")}</div>
                {QC_FLOW_PATHS.filter((p) => p.dir === "out").map(pathBox)}</div>
            </div>
          )}
          {!err && !stats && <LoadingState label={t("กำลังนับ…", "Counting…")} boxClassName="py-2 text-center text-xs text-slate-400" />}
          <div className="mt-1 text-[11px] text-slate-400">{t("ตัวเลข = จำนวนชิ้น (ทางที่ไม่มีจำนวนชิ้นนับเป็นครั้ง) · รับเข้าออนไลน์นับรวมอยู่ใน \"QC กดรับเข้าชั้น\" ด้วย", "Numbers = pieces (paths without a quantity count times) · online receives are also inside \"QC receives\"")}
            {" · "}<Link href="/master/flow-map" className="text-indigo-600 hover:underline">{t("แผนผังการทำงานทั้งระบบ", "Whole-system flow map")}</Link></div>
        </div>
      )}

      <ERPModal open={path !== null} onClose={() => setPath(null)} size="md" title={path ? t(qcPathLabel(path).th, qcPathLabel(path).en) : ""}
        footer={path ? <>
          <button type="button" onClick={() => setPath(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("ปิด", "Close")}</button>
          {path.go.to === "online"
            ? <Link href="/master/online-receive" className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-4 text-sm text-white hover:bg-indigo-700">{t(path.go.th, path.go.en)}</Link>
            : path.go.to !== "history" && <button type="button" onClick={() => { onGo(path.go.to); setPath(null); }} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm text-white hover:bg-indigo-700">{t(path.go.th, path.go.en)}</button>}
        </> : undefined}>
        {path && <p className="mb-2 text-xs text-slate-500">{t(qcPathLabel(path).sub, qcPathLabel(path).sub_en)} · {rangeLabel[range]}</p>}
        {rowsErr ? <ErrorState title={rowsErr} onRetry={() => path && void openPath(path)} />
          : !rows ? <LoadingState label={t("กำลังโหลด…", "Loading…")} />
          : rows.length === 0 ? <EmptyState title={t("ไม่มีรายการในช่วงนี้", "Nothing in this period")} hint={t("ลองเลือกช่วงเวลาที่ยาวขึ้น", "Try a longer period")} />
          : <div className="divide-y divide-slate-100">
              {rows.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-[12px]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-700">{r.sku ?? "—"}{r.mo_no ? <span className="ml-1 font-normal text-slate-400">{r.mo_no}</span> : null}</span>
                    <span className="block text-[11px] text-slate-400">{new Date(r.at).toLocaleString(t("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{r.actor ? ` · ${r.actor}` : ""}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-700">{r.qty ? `${fmt(r.qty)} ${t("ชิ้น", "pcs")}` : ""}</span>
                </div>
              ))}
            </div>}
      </ERPModal>
      {botOpen && <OrlBotSettings initialTab={bot?.canEdit === false ? "words" : "test"} onClose={() => { setBotOpen(false); void loadBot(); }} />}
    </section>
  );
}
