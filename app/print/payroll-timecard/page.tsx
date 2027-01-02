"use client";

/**
 * 🖨 ใบเช็กเวลาทำงานและ OT (ปฏิทิน A4 คนละแผ่น) — /print/payroll-timecard?period_id=<งวด>
 *   เปิดจากปุ่ม "ใบเช็กเวลารายคน" หน้าตรวจสอบเงินเดือน · ไม่มีจำนวนเงิน (แจกพนักงาน)
 *   ไม่ติ๊กใคร = พิมพ์ทุกคน · ติ๊ก = พิมพ์เฉพาะที่ติ๊ก (useSelectMode ของกลาง) · ตัวสร้างใบ lib/payroll-timecard-print
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { SaveImageButton } from "@/components/report/save-image-button";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { ColorInput } from "@/components/color-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { useUserPref } from "@/lib/use-user-pref";
import type { TimecardData } from "@/lib/payroll-timecard";
import { TIMECARD_DEFAULTS, buildTimecardHtml, cleanTimecardOptions, groupWarnings, timecardTitle, timecardWarnText, type TimecardOptions } from "@/lib/payroll-timecard-print";

/** รูป JPG หลายคนต่อกันเป็นม้วนยาว — เกินนี้รูปใหญ่จนเครื่องทำไม่ไหว */
const JPG_MAX = 4;

function Inner() {
  const t = useT();
  const periodId = useSearchParams().get("period_id") ?? "";
  const [data, setData] = useState<TimecardData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [opts, setOpts] = useUserPref<TimecardOptions>("print_settings:payroll-timecard", TIMECARD_DEFAULTS, cleanTimecardOptions);

  const load = useCallback(() => {
    setErr(null);
    if (!periodId) { setErr(t("ยังไม่ได้เลือกงวด", "No period selected")); return; }
    apiFetch(`/api/payroll/time-card?period_id=${encodeURIComponent(periodId)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "load failed");
      setData(j as TimecardData);
    }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [periodId, t]);
  useEffect(() => { load(); }, [load]);

  const all = useMemo(() => data?.people ?? [], [data]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? all.filter((p) => `${p.code} ${p.name} ${p.nickname}`.toLowerCase().includes(k)) : all;
  }, [all, q]);
  const sm = useSelectMode({ order: shown.map((p) => p.id), selected, onChange: setSelected });
  const printing = useMemo(() => (selected.size ? all.filter((p) => selected.has(p.id)) : all), [all, selected]);
  const warnings = useMemo(() => groupWarnings(printing), [printing]);
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short", timeZone: "UTC" });
  const html = useMemo(() => (data && printing.length ? buildTimecardHtml({
    data, people: printing, options: opts,
    printedAt: new Date().toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : ""), [data, printing, opts, t]);
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (err) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title={t("โหลดข้อมูลเวลาเข้างานไม่สำเร็จ", "Could not load attendance data")} hint={err} onRetry={load} /></div>;
  if (!data) return <LoadingState label={t("กำลังเตรียมใบพิมพ์…", "Preparing…")} />;

  const toggles: [Exclude<keyof TimecardOptions, "sundayColor">, string][] = [
    ["summary", t("กล่องสรุป OT / สาย / ขาด / ลา", "Summary of OT, late, absence, leave")],
    ["fixBox", t("ช่องให้พนักงานเขียนแจ้งแก้ไข", "Space for corrections")],
    ["noon", t("เวลาเข้าช่วงบ่าย", "Noon scan-in time")],
    ["star", t("ดอกจันหลังเวลาที่ฝ่ายบุคคลแก้", "Star on times corrected by HR")],
  ];
  const card = "rounded-xl border border-slate-200 bg-white p-4";
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href={`/payroll/review?period_id=${encodeURIComponent(periodId)}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</a>
        <span className="min-w-0 truncate text-sm text-slate-600">{timecardTitle()} · {data.period.period_name}</span>
        <div className="flex-1" />
        {printing.length > 0 && printing.length <= JPG_MAX && (
          <SaveImageButton html={html} fileName={`${timecardTitle()} ${printing.map((p) => p.code).join(" ")} ${data.period.period_name}`} pageWidthPx={794} label={t("บันทึก JPG", "Save JPG")} />
        )}
        <button type="button" onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t(`พิมพ์ ${printing.length} คน (${printing.length} แผ่น)`, `Print ${printing.length} (${printing.length} sheets)`)}</button>
      </div>

      <div className="flex flex-col gap-4 px-4 py-6 lg:flex-row lg:items-start">
        <aside className="no-print w-full shrink-0 space-y-3 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label={t("ตั้งค่าหน้าพิมพ์", "Print settings")}>
          {warnings.length > 0 && (
            <details open={warnings.length <= 8} className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <summary className="cursor-pointer font-semibold">{t(`ควรเช็ก ${warnings.length} เรื่องก่อนพิมพ์`, `${warnings.length} things to check before printing`)}</summary>
              <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                {warnings.map((w) => (
                  <li key={w.key}>
                    <b>{w.person.code} {w.person.nickname || w.person.name}</b> · {w.dates.length > 3 ? t(`${w.dates.length} วัน`, `${w.dates.length} days`) : w.dates.map(day).join(", ")}
                    <div className="text-xs">{timecardWarnText(w.kind)}</div>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className={card}>
            <div className="mb-2 text-sm font-semibold text-slate-800">{t("เลือกพนักงาน", "Employees")}</div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหารหัส / ชื่อ", "Search code / name")} className="mb-2 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" />
            {sm.mode ? <SelectModeBar count={selected.size} total={shown.length} onAll={sm.selectAll} onClear={sm.exit} className="mb-2" />
              : <p className="mb-2 text-xs text-slate-500">{t("ไม่ติ๊กใคร = พิมพ์ทุกคน", "Tick nobody = print everyone")}</p>}
            <ul className="max-h-60 overflow-y-auto lg:max-h-72">
              {shown.map((p) => (
                <li key={p.id} onClick={(e) => sm.pick(p.id, e)} {...sm.pressProps(p.id)} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                  <input type="checkbox" readOnly checked={selected.has(p.id)} aria-label={p.name} onClick={(e) => { e.stopPropagation(); sm.pick(p.id, e); }} />
                  <span className="min-w-0 flex-1 truncate">{p.code} {p.name}{p.nickname ? ` (${p.nickname})` : ""}</span>
                  {p.warnings.length > 0 && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800" title={t("จำนวนวันที่ควรเช็ก", "Days to check")}>{p.warnings.length}</span>}
                </li>
              ))}
              {!shown.length && <li className="py-3 text-center text-sm text-slate-500">{t("ไม่พบพนักงาน", "No employees found")}</li>}
            </ul>
          </div>
          <div className={`${card} space-y-2`}>
            <div className="text-sm font-semibold text-slate-800">{t("สิ่งที่แสดงในใบ", "Show on the sheet")}</div>
            {toggles.map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={opts[k]} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} />{label}
              </label>
            ))}
            <div className="flex items-center gap-2 text-sm text-slate-700">
              <span className="flex-1">{t("สีช่องวันอาทิตย์", "Sunday colour")}{opts.sundayColor ? "" : ` (${t("ไม่มีสี", "none")})`}</span>
              <span className="w-24"><ColorInput value={opts.sundayColor || "#ffffff"} allowText={false} onChange={(c) => setOpts({ ...opts, sundayColor: c })} onNone={() => setOpts({ ...opts, sundayColor: "" })} /></span>
            </div>
          </div>
        </aside>
        <div className="w-full min-w-0 flex-1">
          {html ? <PrintFrame html={html} fit maxWidth={820} onPrint={doPrint} />
            : <div className={`${card} py-12 text-center text-sm text-slate-500`}>{t("งวดนี้ยังไม่มีข้อมูลพนักงาน", "No employees in this period")}</div>}
        </div>
      </div>
    </div>
  );
}

export default function PayrollTimecardPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
