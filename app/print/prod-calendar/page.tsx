"use client";

/**
 * 🖨 ปฏิทินงานผลิต — PDF ละเอียด /print/prod-calendar?ym=YYYY-MM&k=so,mo,wo,overdue (เจ้าของเลือก 2026-12-10 รอบ 3)
 *   หน้าแรกตารางเดือน · หน้าถัดไปรายการรายวัน + ช่อง ☐ เช็ก · รูปสินค้าเปิด/ปิดได้ (ขนาดรูปในแผง)
 *   ข้อมูล = GET /api/mo/prod-calendar · ตัวสร้างใบ lib/prod-calendar-print · ตั้งค่า ListPrintPanel · JPG = SaveImageButton · ประวัติพิมพ์ usePrintLog("mo")
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/state-views";
import { printReportHtmlInNewWindow } from "@/components/report";
import { ListPrintFrame } from "@/components/report/list-print-frame";
import { Check, ListPrintPanel, Section } from "@/components/report/list-print-panel";
import { SaveImageButton } from "@/components/report/save-image-button";
import { useListPrintSettings } from "@/components/report/use-list-print-settings";
import { usePrintLog } from "@/components/report/use-print-log";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { estimateListPages } from "@/lib/list-print";
import { CAL_KINDS, calKindLabel, type CalKind, type ProdEvent } from "@/lib/prod-calendar";
import { PROD_CAL_PRESETS, PROD_CAL_TITLE, buildProdCalendarPrint, monthTitle, prodCalColumns, prodCalDefaults } from "@/lib/prod-calendar-print";

type Company = { id: string; name: string; logo_key: string | null };
const thisYm = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

function Inner() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const { can } = useAuth();
  const ym = /^\d{4}-\d{2}$/.test(sp.get("ym") ?? "") ? sp.get("ym")! : thisYm();
  const [kinds, setKinds] = useState<Set<CalKind>>(() => {
    const k = (sp.get("k") ?? "").split(",").filter((x): x is CalKind => (CAL_KINDS as string[]).includes(x));
    return new Set(k.length ? k : CAL_KINDS);
  });
  const [data, setData] = useState<{ events: ProdEvent[]; today: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    apiFetch("/api/mo/prod-calendar").then((r) => r.json()).then((j) => { if (j.error) setErr(j.error); else setData({ events: j.events ?? [], today: j.today }); })
      .catch(() => setErr(t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load")));
  }, [t]);

  const available = useMemo(() => prodCalColumns(), []);
  const defaults = useMemo(() => prodCalDefaults(), []);
  const print = useListPrintSettings({ reportKey: "prod-calendar", family: "prod-calendar", available, defaults });
  const s = print.settings;
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => {
    apiFetch("/api/admin/companies").then((r) => (r.ok ? r.json() : { data: [] })).catch(() => ({ data: [] }))
      .then((co: { data?: Company[] }) => setCompanies((co.data ?? []).map((c) => ({ id: c.id, name: c.name, logo_key: c.logo_key ?? null }))));
  }, []);
  const company = companies.find((c) => c.id === s.companyId) ?? null;

  const result = useMemo(() => data ? buildProdCalendarPrint({
    ym, events: data.events, kinds, today: data.today, settings: s, company,
    origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : null, [data, ym, kinds, s, company]);
  const html = result?.html ?? null;
  usePrintLog("mo", useMemo(() => (result?.moIds ?? []).map((id) => ({ doc_id: id })), [result]));
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); if (html) printReportHtmlInNewWindow(html); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [html]);

  if (err) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500">{err}</div>;
  if (!data || !result) return <LoadingState />;
  const frameWidth = s.orientation === "landscape" ? 1180 : 840;
  const paperPx = s.orientation === "landscape" ? 1123 : 794;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3">
        <button onClick={() => router.back()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">
          <Icon value="i:arrow-left" /> {t("กลับ", "Back")}
        </button>
        <span className="min-w-0 truncate text-sm text-slate-600"><Icon value="i:printer" className="mr-1.5" />{s.title.trim() || PROD_CAL_TITLE} · {monthTitle(ym)} · {result.rows.toLocaleString("th-TH")} {t("งาน", "jobs")}</span>
        <div className="flex-1" />
        <SaveImageButton html={html} fileName={`${PROD_CAL_TITLE} ${ym}`} pageWidthPx={paperPx} label={t("บันทึก JPG", "Save JPG")} />
        <button onClick={doPrint} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">{t("พิมพ์ / บันทึก PDF", "Print / Save PDF")}</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={frameWidth} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto">
          <ListPrintPanel state={print} available={available} sorts={[]} groups={[]} builtinPresets={PROD_CAL_PRESETS} companies={companies}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={PROD_CAL_TITLE}
            canSaveTeam={can("admin.users")} signatureHint={t("ผู้ตรวจ / หัวหน้าผลิต", "Checker / Supervisor")}
            extra={
              <Section title={t("ชนิดงานที่พิมพ์", "Job types")} hint={t("ขนาดรูปในแผงนี้ = เปิด/ปิดรูปสินค้า", "Image size above = show/hide product photos")}>
                <div className="space-y-1">
                  {CAL_KINDS.map((k) => (
                    <Check key={k} checked={kinds.has(k)} onChange={(v) => setKinds((cur) => { const n = new Set(cur); if (v) n.add(k); else n.delete(k); return n; })}>{calKindLabel(k, t)}</Check>
                  ))}
                </div>
              </Section>
            } />
        </aside>
      </div>
    </div>
  );
}

export default function ProdCalendarPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
