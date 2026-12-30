"use client";

/**
 * 🖨 พิมพ์ชั่วโมง OT รายวันรายคน — /print/payroll-ot?period_id=<งวด>
 *   เปิดจากปุ่ม "พิมพ์ OT รายวัน" หน้าตรวจสอบเงินเดือน · ไม่มีจำนวนเงิน (พนักงานเช็กกันเอง)
 *   ตัวสร้างใบ lib/payroll-ot-print · ตั้งค่าหน้าพิมพ์ ListPrintPanel (ของกลาง)
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/state-views";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { ListPrintPanel } from "@/components/report/list-print-panel";
import { SaveImageButton } from "@/components/report/save-image-button";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth } from "@/components/auth";
import { ColorInput } from "@/components/color-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { estimateListPages } from "@/lib/list-print";
import { shortcutKey } from "@/lib/shortcut-key";
import { OT_SUNDAY_COLOR, buildOtPrint, otSundayColor, otPrintColumns, otPrintDefaults, otPrintGroups, otPrintPresets, otPrintSorts, otPrintTitle, type OtDailyData } from "@/lib/payroll-ot-print";

const sundaySwatches = (t: (th: string, en: string) => string) => [
  { color: OT_SUNDAY_COLOR, label: t("เทาอ่อน", "Light grey") }, { color: "#fde2e2", label: t("แดงอ่อน", "Light red") },
  { color: "#fef3c7", label: t("เหลืองอ่อน", "Light yellow") }, { color: "#dcfce7", label: t("เขียวอ่อน", "Light green") },
  { color: "#dbeafe", label: t("ฟ้าอ่อน", "Light blue") }, { color: "#fce7f3", label: t("ชมพูอ่อน", "Light pink") },
];

function Inner() {
  const t = useT();
  const { can } = useAuth();
  const periodId = useSearchParams().get("period_id") ?? "";
  const [data, setData] = useState<OtDailyData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    if (!periodId) { setErr(t("ยังไม่ได้เลือกงวด", "No period selected")); return; }
    apiFetch(`/api/payroll/ot-daily?period_id=${encodeURIComponent(periodId)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "load failed");
      setData(j as OtDailyData);
    }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [periodId, t]);
  useEffect(() => { load(); }, [load]);

  const available = useMemo(() => otPrintColumns(), [t]); // eslint-disable-line react-hooks/exhaustive-deps -- ป้ายเปลี่ยนตามภาษา
  const defaults = useMemo(() => otPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "payroll-ot", family: "payroll-ot", available, defaults });
  const s = print.settings;
  const sunday = otSundayColor(s);
  const setSunday = (c: string) => print.setSettings({ ...s, opts: { ...s.opts, sundayColor: c } });
  const result = useMemo(() => (data ? buildOtPrint({
    data, settings: s,
    printedAt: new Date().toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : null), [data, s, t]);
  const doPrint = () => { if (result?.lines) printReportHtmlInNewWindow(result.html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (err) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title={t("โหลดข้อมูล OT ไม่สำเร็จ", "Could not load OT data")} hint={err} onRetry={load} /></div>;
  if (!data || !result) return <LoadingState label={t("กำลังเตรียมใบพิมพ์…", "Preparing…")} />;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href={`/payroll/review?period_id=${encodeURIComponent(periodId)}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</a>
        <span className="min-w-0 truncate text-sm text-slate-600">{data.period.period_name} · {t(`${result.lines} คน`, `${result.lines} people`)}</span>
        <div className="flex-1" />
        <SaveImageButton html={result.html} fileName={`${result.title} ${data.period.period_name}`} pageWidthPx={s.orientation === "landscape" ? 1123 : 794} label={t("บันทึก JPG", "Save JPG")} />
        <button type="button" onClick={doPrint} disabled={!result.lines} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("พิมพ์ / บันทึก PDF", "Print / Save PDF")}</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={s.orientation === "landscape" ? 1180 : 840} onPrint={doPrint} /></div>
        <aside className="no-print w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label={t("ตั้งค่าหน้าพิมพ์", "Print settings")}>
          <ListPrintPanel state={print} available={available} companies={[]} sorts={otPrintSorts()} groups={otPrintGroups()} builtinPresets={otPrintPresets()}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={otPrintTitle()} canSaveTeam={can("admin.users")}
            signatureHint={t("ผู้จัดทำ / ผู้ตรวจสอบ", "Prepared by / Checked by")}
            extra={<div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <span className="flex-1">{t("สีช่องวันอาทิตย์", "Sunday colour")}{sunday ? "" : ` (${t("ไม่มีสี", "none")})`}</span>
                <span className="w-24"><ColorInput value={sunday || "#ffffff"} allowText={false} swatches={sundaySwatches(t)} onChange={setSunday} onNone={() => setSunday("")} /></span>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={s.opts.showAll === true} onChange={(e) => print.setSettings({ ...s, opts: { ...s.opts, showAll: e.target.checked } })} />
                {t("พิมพ์คนที่ไม่มี OT ด้วย", "Include people with no OT")}
              </label>
            </div>} />
        </aside>
      </div>
    </div>
  );
}

export default function PayrollOtPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
