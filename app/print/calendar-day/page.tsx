"use client";

/**
 * 🖨 พิมพ์รายการของวันจากปฏิทิน (โกดัง QC / บอร์ดจ่ายงาน) — /print/calendar-day
 *   ข้อมูลมาจากป๊อปวัน (localStorage · lib/calendar-day-print) · ตั้งค่าหน้าพิมพ์ ListPrintPanel (ของกลาง)
 */
import { useEffect, useMemo, useState } from "react";
import { LoadingState } from "@/components/state-views";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { ListPrintPanel } from "@/components/report/list-print-panel";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { estimateListPages } from "@/lib/list-print";
import { shortcutKey } from "@/lib/shortcut-key";
import { buildCalendarDayPrint, cdPrintColumns, cdPrintDefaults, cdPrintGroups, cdPrintPresets, cdPrintSorts, readCalendarDayPrint, type CalendarDayPrint } from "@/lib/calendar-day-print";

export default function CalendarDayPrintPage() {
  const t = useT();
  const { can } = useAuth();
  const [data, setData] = useState<CalendarDayPrint | null | undefined>(undefined);
  useEffect(() => { setData(readCalendarDayPrint()); }, []);
  const available = useMemo(() => cdPrintColumns(), []);
  const defaults = useMemo(() => cdPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "calendar-day", family: "calendar-day", available, defaults });
  const s = print.settings;
  const result = useMemo(() => (data ? buildCalendarDayPrint({
    data, settings: s, origin: window.location.origin,
    printedAt: new Date().toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : null), [data, s, t]);
  const doPrint = () => { if (result) printReportHtmlInNewWindow(result.html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (data === undefined) return <LoadingState />;
  if (!data || !result) return <div className="p-8 text-center text-sm text-slate-500">{t("ยังไม่มีรายการให้พิมพ์ เปิดปฏิทิน กดวันที่ แล้วกด \"พิมพ์รายการ\"", "Nothing to print yet. Open the calendar, click a day, then \"Print list\".")}</div>;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <span className="min-w-0 truncate text-sm text-slate-600">{data.title} · {t(`${data.rows.length} ใบ`, `${data.rows.length} docs`)}</span>
        <div className="flex-1" />
        <button type="button" onClick={doPrint} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">{t("พิมพ์ / บันทึก PDF", "Print / Save PDF")}</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={s.orientation === "landscape" ? 1180 : 840} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label={t("ตั้งค่าหน้าพิมพ์", "Print settings")}>
          <ListPrintPanel state={print} available={available} companies={[]} sorts={cdPrintSorts()} groups={cdPrintGroups()} builtinPresets={cdPrintPresets()}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={data.title} canSaveTeam={can("admin.users")} />
        </aside>
      </div>
    </div>
  );
}
