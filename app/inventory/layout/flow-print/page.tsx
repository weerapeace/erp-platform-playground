"use client";

/** 🖨 พิมพ์ผัง Workflow — /inventory/layout/flow-print?site=<สาขา>&id=<เส้นทาง/ร่าง> (ปุ่ม "พิมพ์" ในโหมด Workflow) · ตัวสร้างใบ = lib/warehouse-flow-print */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { SaveImageButton } from "@/components/report/save-image-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { usePermission, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import type { WhLayoutResponse } from "@/lib/warehouse-layout";
import type { FlowResponse } from "@/lib/warehouse-flow";
import { buildFlowPrint } from "@/lib/warehouse-flow-print";

function PrintInner() {
  const t = useT(), sp = useSearchParams(), site = sp.get("site") ?? "", id = sp.get("id") ?? "";
  const [got, setGot] = useState<{ data: WhLayoutResponse; flows: FlowResponse } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    const get = (u: string) => apiFetch(u).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error ?? ""); return j; });
    Promise.all([get("/api/inventory/layout"), get(`/api/inventory/layout/flows?site=${encodeURIComponent(site)}`)]).then(([data, flows]) => setGot({ data, flows })).catch((e) => setError(e instanceof Error ? e.message : ""));
  }, [site]);
  useEffect(load, [load]);
  const flow = got?.flows.flows.find((f) => f.id === id) ?? null;
  const html = useMemo(() => (got && flow ? buildFlowPrint({
    data: got.data, flow, loads: got.flows.loads, t, deptName: (d) => { const x = got.flows.departments.find((v) => v.id === d); return x ? t(x.name, x.name_en || x.name) : ""; },
    personName: (p) => { const x = got.flows.people.find((v) => v.id === p); return x ? x.nickname || x.name : ""; },
    printedAt: new Date().toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }),
  }) : ""), [got, flow, t]);
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };
  // Ctrl/Cmd+P → หน้าต่างพิมพ์สะอาด
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); if (html) printReportHtmlInNewWindow(html); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [html]);
  if (error !== null) return <div className="p-6"><ErrorState title={t("โหลดผังไม่ได้", "Could not load the plan")} hint={error || undefined} onRetry={load} /></div>;
  if (!got) return <LoadingState label={t("กำลังเตรียมใบพิมพ์…", "Preparing print…")} />;
  if (!flow) return <div className="p-6"><EmptyState title={t("ไม่พบเส้นทางนี้ (อาจถูกลบไปแล้ว)", "Workflow not found (it may have been deleted)")} /></div>;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3">
        <a href={`/inventory/layout?site=${site}&mode=flow`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="arrow-left" />{t("กลับโหมด Workflow", "Back to Workflow")}</a>
        <div className="flex-1" />
        <SaveImageButton html={html} fileName={`Workflow ${flow.name}`} pageWidthPx={1123} />
        <button type="button" onClick={doPrint} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">{t("พิมพ์ / บันทึก PDF", "Print / save PDF")}</button>
      </div>
      <div className="px-4 py-6"><PrintFrame html={html} maxWidth={1180} onPrint={doPrint} fit /></div>
    </div>
  );
}

export default function FlowPrintPage() {
  const canView = usePermission("stock.view");
  if (!canView) return <AccessDenied />;
  return <Suspense fallback={<LoadingState />}><PrintInner /></Suspense>;
}
