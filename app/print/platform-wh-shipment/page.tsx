"use client";

/**
 * 🖨 ใบแพ็คส่งของไปคลังแพลตฟอร์ม — /print/platform-wh-shipment?id=<ใบส่งของ>
 *   เปิดจากป๊อปใบส่งของ (แท็บคลัง Shopee ในหน้าสต๊อกรวม) · ตัวสร้างใบ lib/platform-warehouse-print · ตั้งค่าหน้าพิมพ์ ListPrintPanel (ของกลาง)
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/state-views";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { ListPrintPanel } from "@/components/report/list-print-panel";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { estimateListPages } from "@/lib/list-print";
import { shortcutKey } from "@/lib/shortcut-key";
import type { Shipment } from "@/lib/platform-warehouse-server";
import { buildPlatformWhPrint, pwPrintColumns, pwPrintDefaults, pwPrintGroups, pwPrintPresets, pwPrintSorts, pwPrintTitle } from "@/lib/platform-warehouse-print";

function Inner() {
  const sp = useSearchParams();
  const t = useT();
  const { can } = useAuth();
  const canView = usePermission("stock.view");
  const id = sp.get("id") ?? "";
  const [sh, setSh] = useState<Shipment | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canView || !id) return;
    apiFetch(`/api/online-stock/platform-wh?id=${encodeURIComponent(id)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setSh(j.shipment as Shipment);
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Load failed, please try again")));
  }, [canView, id, t]);

  const available = useMemo(() => pwPrintColumns(), []);
  const defaults = useMemo(() => pwPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "platform-wh-shipment", family: "platform-wh-shipment", available, defaults });
  const s = print.settings;
  const result = useMemo(() => sh ? buildPlatformWhPrint({
    shipment: sh, settings: s, origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : null, [sh, s, t]);
  const doPrint = () => { if (result?.html) printReportHtmlInNewWindow(result.html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!canView) return <AccessDenied message={t("ต้องมีสิทธิ์ดูสต๊อก (stock.view)", "You need permission to view stock (stock.view)")} />;
  if (!id) return <div className="min-h-screen bg-slate-100 p-6"><div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("ไม่ได้ระบุใบส่งของ", "No shipment given")}</div></div>;
  if (err) return <div className="min-h-screen bg-slate-100 p-6"><div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</div></div>;
  if (!sh || !result) return <LoadingState />;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href="/master/online-stock?tab=platform" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</a>
        <span className="min-w-0 truncate text-sm text-slate-600">{sh.doc_no} · {t(`${result.lines} รายการ`, `${result.lines} items`)}</span>
        <div className="flex-1" />
        <button onClick={doPrint} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">{t("พิมพ์ / บันทึก PDF", "Print / Save PDF")}</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={s.orientation === "landscape" ? 1180 : 840} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label={t("ตั้งค่าหน้าพิมพ์", "Print settings")}>
          <ListPrintPanel state={print} available={available} companies={[]} sorts={pwPrintSorts()} groups={pwPrintGroups()} builtinPresets={pwPrintPresets()}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={pwPrintTitle()} canSaveTeam={can("admin.users")} />
        </aside>
      </div>
    </div>
  );
}

export default function PlatformWhShipmentPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
