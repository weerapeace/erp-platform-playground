"use client";

/**
 * 🖨 พิมพ์ใบตัด — /print/bom-cut-sheet?bom=<bom_headers.id>&qty=<จำนวนผลิต>
 *   มาจากหน้า /master/bom/view แท็บ "ช่างตัด" · ไม่มีรหัส/ราคา · ช่องติ๊ก "ตัดแล้ว" + ลายเซ็นผู้ตัด/ผู้ตรวจ
 *   ตัวสร้างใบ lib/bom-cut-print · ข้อมูล /api/bom/role-view · ตั้งค่าหน้าพิมพ์ ListPrintPanel (ของกลาง)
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
import { apiFetch } from "@/lib/api";
import { estimateListPages } from "@/lib/list-print";
import { shortcutKey } from "@/lib/shortcut-key";
import { cutterRows, type RoleViewLine } from "@/lib/bom-role-view";
import { CUT_PRINT_GROUPS, CUT_PRINT_PRESETS, CUT_PRINT_SORTS, CUT_PRINT_TITLE, buildCutSheetPrint, cutPrintColumns, cutPrintDefaults } from "@/lib/bom-cut-print";

type Header = { id: string; bom_code: string; product_sku: string | null; product_name: string | null };

function Inner() {
  const sp = useSearchParams();
  const { can } = useAuth();
  const canView = usePermission("products.view");
  const bom = sp.get("bom") ?? "";
  const [qty, setQty] = useState<number>(() => Math.max(0, Number(sp.get("qty")) || 0));
  const [data, setData] = useState<{ header: Header; lines: RoleViewLine[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!canView || !bom) return;
    apiFetch(`/api/bom/role-view?bom=${encodeURIComponent(bom)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData({ header: j.header as Header, lines: j.lines as RoleViewLine[] });
    }).catch((e) => setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"));
  }, [canView, bom]);

  const available = useMemo(() => cutPrintColumns(), []);
  const defaults = useMemo(() => cutPrintDefaults(), []);
  const print = useListPrintSettings({ reportKey: "bom-cut-sheet", family: "bom-cut-sheet", available, defaults });
  const s = print.settings;
  const result = useMemo(() => data ? buildCutSheetPrint({
    rows: cutterRows(data.lines), settings: s, produceQty: qty, bomCode: data.header.bom_code,
    product: [data.header.product_sku, data.header.product_name].filter(Boolean).join(" "),
    origin: typeof window !== "undefined" ? window.location.origin : "",
    printedAt: new Date().toLocaleDateString("th-TH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Bangkok" }),
  }) : null, [data, s, qty]);
  const doPrint = () => { if (result?.html) printReportHtmlInNewWindow(result.html); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); doPrint(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!canView) return <AccessDenied message="ต้องมีสิทธิ์ดูสินค้า (products.view)" />;
  if (!bom) return <div className="min-h-screen bg-slate-100 p-6"><div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">ไม่ได้ระบุสูตร — เปิดจากหน้า "ดูสูตรตามบทบาท" แท็บช่างตัด</div></div>;
  if (err) return <div className="min-h-screen bg-slate-100 p-6"><div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</div></div>;
  if (!data || !result) return <LoadingState />;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href={`/master/bom/view?bom=${encodeURIComponent(bom)}&role=cut`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:arrow-left" />กลับ</a>
        <span className="min-w-0 truncate text-sm text-slate-600">{data.header.product_sku ?? data.header.bom_code} · {result.lines} รายการ</span>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">ผลิต
          <input type="number" min={0} step={1} value={qty || ""} placeholder="—" onChange={(e) => setQty(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="h-9 w-24 rounded-lg border border-slate-200 bg-white px-2 text-right tabular-nums" />ใบ</label>
        <div className="flex-1" />
        <button onClick={doPrint} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><ListPrintFrame html={result.html} state={print} maxWidth={s.orientation === "landscape" ? 1180 : 840} onPrint={doPrint} /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[330px] lg:overflow-y-auto" aria-label="ตั้งค่าหน้าพิมพ์">
          <ListPrintPanel state={print} available={available} companies={[]} sorts={CUT_PRINT_SORTS} groups={CUT_PRINT_GROUPS} builtinPresets={CUT_PRINT_PRESETS}
            estimatedPages={estimateListPages(result.groupCounts, s)} pageGroups={result.groupCounts} defaultTitle={CUT_PRINT_TITLE} canSaveTeam={can("admin.users")} />
        </aside>
      </div>
    </div>
  );
}

export default function BomCutSheetPrintPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
