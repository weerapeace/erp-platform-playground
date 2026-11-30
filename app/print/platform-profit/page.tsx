"use client";

/**
 * 🖨 พิมพ์รายงานกำไร-ขาดทุนร้านออนไลน์ — /print/platform-profit?k=<รหัส> (เจ้าของเลือก 2026-11-30 ข้อเสนอ 5)
 *   เปิดจากปุ่ม "พิมพ์" หน้า /master/platform-profit · ข้อมูล = แท็บ + ตัวกรองที่เลือกอยู่ ส่งมาทาง localStorage (PROFIT_PRINT_STORE)
 *   ตัวสร้างใบ = lib/platform-profit-print · ตั้งค่าหน้าพิมพ์ = ของกลาง ListPrintPanel · JPG = SaveImageButton
 *   ตัวเลขต้นทุน/กำไรมาจาก API ที่ตัดตามสิทธิ์แล้ว (ไม่มีสิทธิ์ = ไม่มีคอลัมน์ให้เลือก)
 */
import { LoadingState } from "@/components/state-views";
import { shortcutKey } from "@/lib/shortcut-key";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { ListPrintPanel } from "@/components/report/list-print-panel";
import { SaveImageButton } from "@/components/report/save-image-button";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { estimateListPages } from "@/lib/list-print";
import {
  PROFIT_PRINT_MODE_LABEL, PROFIT_PRINT_PRESETS, PROFIT_PRINT_SORTS, PROFIT_PRINT_STORE, PROFIT_PRINT_TITLE,
  buildProfitPrint, profitPrintColumns, profitPrintDefaults, type ProfitPrintPayload,
} from "@/lib/platform-profit-print";

const PANEL_KEY = "print:panel-open";
type Company = { id: string; name: string; logo_key: string | null };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Inner() {
  const k = useSearchParams().get("k") ?? "";
  const [payload, setPayload] = useState<ProfitPrintPayload | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    try {
      const raw = k ? localStorage.getItem(PROFIT_PRINT_STORE + k) : null;
      const p = raw ? (JSON.parse(raw) as ProfitPrintPayload) : null;
      if (p && Array.isArray(p.rows)) setPayload(p); else setMissing(true);
    } catch { setMissing(true); }
  }, [k]);
  if (missing) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500"><Icon value="i:alert-triangle" className="mr-1" />ไม่พบรายการที่จะพิมพ์ — กลับไปกด “พิมพ์” จากหน้า กำไร-ขาดทุนร้านออนไลน์ อีกครั้ง</div>;
  if (!payload) return <LoadingState />;
  return <View payload={payload} />;
}

function View({ payload }: { payload: ProfitPrintPayload }) {
  const router = useRouter();
  const { can } = useAuth();
  const available = useMemo(() => profitPrintColumns(payload.mode, payload.restricted), [payload]);
  const defaults = useMemo(() => profitPrintDefaults(payload.mode, payload.restricted), [payload]);
  const print = useListPrintSettings({ reportKey: `platform-profit-${payload.mode}`, family: "platform-profit", available, defaults });
  const s = print.settings;
  const [panelOpen, setPanelOpen] = useState(true);
  useEffect(() => { try { if (localStorage.getItem(PANEL_KEY) === "0") setPanelOpen(false); } catch { /* ignore */ } }, []);
  const togglePanel = () => setPanelOpen((v) => { try { localStorage.setItem(PANEL_KEY, v ? "0" : "1"); } catch { /* ignore */ } return !v; });
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => {
    apiFetch("/api/admin/companies").then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] }))
      .then((co: { data?: Company[] }) => setCompanies((co.data ?? []).map((c) => ({ id: c.id, name: c.name, logo_key: c.logo_key ?? null }))));
  }, []);
  const company = companies.find((c) => c.id === s.companyId) ?? null;
  const result = useMemo(() => buildProfitPrint({
    payload, settings: s, company, origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }), [payload, s, company]);
  const html = result.html;
  const pages = estimateListPages(result.groupCounts, s);
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); if (html) printReportHtmlInNewWindow(html); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [html]);
  const frameWidth = s.orientation === "landscape" ? (s.paper === "A5" ? 840 : 1180) : s.paper === "A5" ? 600 : 840;
  const paperPx = s.orientation === "landscape" ? (s.paper === "A5" ? 794 : 1123) : s.paper === "A5" ? 559 : 794;
  const name = `${s.title.trim() || PROFIT_PRINT_TITLE} ${PROFIT_PRINT_MODE_LABEL[payload.mode]}`;

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <button onClick={() => router.back()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" /> กลับ</button>
        <span className="min-w-0 truncate text-sm text-slate-600"><Icon value="i:printer" className="mr-1.5" />{name} · {payload.scope}</span>
        <div className="flex-1" />
        <button onClick={togglePanel} aria-pressed={panelOpen}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${panelOpen ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="i:layout-sidebar-right" /> ตั้งค่าหน้าพิมพ์</button>
        <SaveImageButton html={html} fileName={`${name} ${todayLocal()}`} pageWidthPx={paperPx} />
        <button onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={html} state={print} maxWidth={frameWidth} onPrint={doPrint} /></div>
        {panelOpen && (
          <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label="ตั้งค่าหน้าพิมพ์">
            <ListPrintPanel state={print} available={available} sorts={PROFIT_PRINT_SORTS} groups={[{ value: "", label: "ไม่จัดกลุ่ม" }]} builtinPresets={PROFIT_PRINT_PRESETS}
              companies={companies} estimatedPages={pages} pageGroups={result.groupCounts} defaultTitle={PROFIT_PRINT_TITLE} canSaveTeam={can("admin.users")} signatureHint="ผู้จัดทำ / ผู้ตรวจ" />
          </aside>
        )}
      </div>
    </div>
  );
}

export default function PlatformProfitPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
