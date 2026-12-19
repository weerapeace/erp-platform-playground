"use client";

/**
 * 🖨 พิมพ์สรุปรายเดือน QC — /print/qc-monthly?month=YYYY-MM[&worker=][&mode=workers]
 *   เปิดจากแท็บ "สรุปรายเดือน" หน้าโกดัง QC · mode=workers = ใบรายช่าง 1 คน 1 หน้า (ไว้คุยกับพนักงาน)
 *   ข้อมูล = /api/qc-warehouse/summary?detail=1 · ตัวสร้างใบ = lib/qc-monthly-print (แม่แบบกลาง lib/template)
 *   ใช้ของกลาง: PrintFrame · printReportHtmlInNewWindow · SaveImageButton · state-views
 *   (ไม่ใช้ ListPrintPanel เพราะเป็นรายงานหลายหัวข้อ ไม่ใช่ตารางเดียว)
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { SaveImageButton } from "@/components/report/save-image-button";
import { ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { isMonthKey, type QcMonthSummary } from "@/lib/qc-monthly-summary";
import { buildQcMonthlyPrint, buildQcWorkerSheets, type QcPrintSheet } from "@/lib/qc-monthly-print";

function monthLabel(month: string, lang: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
}

function Inner() {
  const t = useT();
  const { lang } = useLang();
  const router = useRouter();
  const sp = useSearchParams();
  const month = isMonthKey(sp.get("month")) ? (sp.get("month") as string) : new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const worker = (sp.get("worker") ?? "").trim();
  const [mode, setMode] = useState<"all" | "workers">(sp.get("mode") === "workers" ? "workers" : "all");
  const [data, setData] = useState<{ summary: QcMonthSummary; sheets: QcPrintSheet[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    setErr(null);
    apiFetch(`/api/qc-warehouse/summary?month=${month}&detail=1${worker ? `&worker=${encodeURIComponent(worker)}` : ""}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok || !j.summary) throw new Error(j.error || "load failed"); setData({ summary: j.summary, sheets: j.sheets ?? [] }); })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  };
  useEffect(load, [month, worker]); // eslint-disable-line react-hooks/exhaustive-deps

  const ml = monthLabel(month, lang);
  const html = useMemo(() => {
    if (!data) return "";
    const printedAt = new Date().toLocaleDateString(lang === "en" ? "en-GB" : "th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" });
    return mode === "workers"
      ? buildQcWorkerSheets(data.sheets, { monthLabel: ml, printedAt, l: t })
      : buildQcMonthlyPrint(data.summary, { monthLabel: ml, worker: worker || null, printedAt, l: t });
  }, [data, mode, ml, worker, lang, t]);
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fileName = `${mode === "workers" ? t("ใบรายช่าง QC", "QC worker sheets") : t("สรุป QC", "QC summary")} ${month}${worker ? ` ${worker}` : ""}`;
  const tabCls = (on: boolean) => `h-9 px-3 text-sm ${on ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:px-6">
        <button onClick={() => router.back()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" /> {t("กลับ", "Back")}</button>
        <span className="min-w-0 truncate text-sm text-slate-600"><Icon value="i:printer" className="mr-1.5" />{t("สรุป QC", "QC summary")} · {ml}{worker ? ` · ${worker}` : ""}</span>
        <div className="flex overflow-hidden rounded-lg border border-slate-200">
          <button type="button" className={tabCls(mode === "all")} onClick={() => setMode("all")}>{t("สรุปทั้งเดือน", "Whole month")}</button>
          <button type="button" className={tabCls(mode === "workers")} onClick={() => setMode("workers")}>{t("ใบรายช่าง (1 คน 1 หน้า)", "Per worker (1 page each)")}</button>
        </div>
        <div className="flex-1" />
        <SaveImageButton html={html} fileName={fileName} pageWidthPx={794} label={t("บันทึก JPG", "Save JPG")} />
        <button onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("พิมพ์ / บันทึก PDF", "Print / save PDF")}</button>
      </div>
      <div className="px-4 py-6">
        {err ? <ErrorState title={t("โหลดข้อมูลไม่สำเร็จ", "Could not load data")} hint={err} onRetry={load} />
          : !data ? <LoadingState label={t("กำลังเตรียมใบพิมพ์…", "Preparing…")} />
          : <PrintFrame html={html} maxWidth={840} onPrint={doPrint} fileName={fileName} fit />}
      </div>
    </div>
  );
}

export default function QcMonthlyPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
