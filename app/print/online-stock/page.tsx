"use client";

/**
 * 🖨 พิมพ์รายการสต็อกขายออนไลน์ — /print/online-stock?view=<กลุ่ม>&brand=<id>&selected=1
 *   view = กลุ่มเดียวกับการ์ดตัวเลขในหน้า /master/online-stock (lib/online-stock STOCK_VIEWS)
 *   selected=1 = เฉพาะแถวที่ติ๊กไว้ (รหัสเก็บใน sessionStorage จากหน้าสต็อก)
 *   ตัวสร้างใบ lib/online-stock-print · ตั้งค่าหน้าพิมพ์ ListPrintPanel (ของกลาง)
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
import { STOCK_VIEWS, inView, type OnlineStockRow, type StockView } from "@/lib/online-stock";
import { osPrintGroups, osPrintPresets, osPrintSorts, osPrintTitle, buildOnlineStockPrint, osPrintColumns, osPrintDefaults } from "@/lib/online-stock-print";

const PRINT_IDS_KEY = "online-stock-print-ids";

function Inner() {
  const sp = useSearchParams();
  const t = useT();
  const { can } = useAuth();
  const canView = usePermission("products.platforms.view");
  const viewParam = sp.get("view") as StockView | null;
  const view: StockView = STOCK_VIEWS.some((v) => v.key === viewParam) ? viewParam! : "all";
  const brand = sp.get("brand") ?? "";
  const selectedOnly = sp.get("selected") === "1";
  const [all, setAll] = useState<{ rows: OnlineStockRow[]; window_days: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    apiFetch("/api/online-stock").then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setAll({ rows: j.rows as OnlineStockRow[], window_days: Number(j.window_days) || 30 });
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Load failed, please try again")));
  }, [canView, t]);

  const rows = useMemo(() => {
    if (!all) return [];
    let ids: Set<string> | null = null;
    if (selectedOnly) { try { const a = JSON.parse(sessionStorage.getItem(PRINT_IDS_KEY) ?? "[]"); if (Array.isArray(a) && a.length) ids = new Set(a.map(String)); } catch { /* ไม่มี = ทั้งกลุ่ม */ } }
    return all.rows.filter((r) => (!brand || r.brand_id === brand) && (ids ? ids.has(r.sku_id) : inView(view, r)));
  }, [all, view, brand, selectedOnly]);

  const available = useMemo(() => osPrintColumns(), []);
  const defaults = useMemo(() => osPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "online-stock", family: "online-stock", available, defaults });
  const s = print.settings;
  const viewMeta = STOCK_VIEWS.find((v) => v.key === view);
  const subtitle = selectedOnly ? t("เฉพาะที่เลือก", "Selected only") : viewMeta ? t(viewMeta.label, viewMeta.label_en) : "";
  const result = useMemo(() => buildOnlineStockPrint({
    rows, settings: s, subtitle, windowDays: all?.window_days, origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString(t("th-TH", "en-GB"), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }), [rows, s, subtitle, all, t]);
  const doPrint = () => { if (result.html) printReportHtmlInNewWindow(result.html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!canView) return <AccessDenied message={t("ต้องมีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)", "You need permission to view platform products (products.platforms.view)")} />;
  if (err) return <div className="min-h-screen bg-slate-100 p-6"><div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</div></div>;
  if (!all) return <LoadingState />;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href="/master/online-stock" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />{t("กลับ", "Back")}</a>
        <span className="min-w-0 truncate text-sm text-slate-600">{subtitle} · {t(`${result.lines} รายการ`, `${result.lines} items`)}</span>
        <div className="flex-1" />
        <button onClick={doPrint} disabled={!result.html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("พิมพ์ / บันทึก PDF", "Print / Save PDF")}</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={s.orientation === "landscape" ? 1180 : 840} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label={t("ตั้งค่าหน้าพิมพ์", "Print settings")}>
          <ListPrintPanel state={print} available={available} companies={[]} sorts={osPrintSorts()} groups={osPrintGroups()} builtinPresets={osPrintPresets()}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={osPrintTitle()} canSaveTeam={can("admin.users")} />
        </aside>
      </div>
    </div>
  );
}

export default function OnlineStockPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
