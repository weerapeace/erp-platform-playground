"use client";

/**
 * 🖨 พิมพ์ป้ายติดชั้นวาง — /inventory/layout/rack-labels?ids=<ชั้นวาง,ชั้นวาง> (เปิดจากแผง "ของในชั้นวาง" ในคลัง 3D)
 *   ป้าย = รหัสชั้นวางตัวใหญ่ + QR (สแกนแล้วเปิดคลัง 3D ที่ชั้นวางนั้น ?rack=<id>) + ของแยกตามระดับ (วางตรงในช่อง + ในกล่อง)
 *   ตัวสร้างใบ = lib/warehouse-layout-print buildRackLabels · QR = ของกลาง qrDataUrl · ลิงก์ = lib/app-url
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { LoadingState, ErrorState } from "@/components/state-views";
import { usePermission, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { qrDataUrl } from "@/components/qr-code";
import { apiFetch } from "@/lib/api";
import { absoluteUrl } from "@/lib/app-url";
import { holderOf, holderBinCode, countBinHref, type WhLayoutResponse, type WhHolder } from "@/lib/warehouse-layout";
import { buildRackLabels } from "@/lib/warehouse-layout-print";
import { tr } from "@/lib/lang";

function Inner() {
  const sp = useSearchParams();
  const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
  /** mode=count = ใบนับ (ป๊อปชั้นวางในคลัง 3D · QR เปิดหน้านับที่ชั้นวางนี้) */
  const countSheet = sp.get("mode") === "count";
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<Record<string, string>>({});
  const load = () => {
    setError(null);
    apiFetch("/api/inventory/layout").then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error ?? "โหลดไม่ได้"); setData(j); })
      .catch((e) => setError(e instanceof Error ? e.message : "โหลดไม่ได้"));
  };
  useEffect(load, []);
  const racks = useMemo(() => (data ? ids.map((id) => holderOf({ racks: data.racks, items: data.items ?? [] }, id)).filter((h): h is WhHolder => !!h).map((rack) => {
    const fl = data.floors.find((f) => f.id === rack.floor_id), bd = fl ? data.buildings.find((b) => b.id === fl.building_id) : undefined;
    return { rack, where: fl && bd ? `${bd.name} ชั้น ${fl.name} (${bd.code}-${fl.name})` : "", prefix: fl && bd ? `${bd.code}-${fl.name}-` : "" };
  }) : []), [data, ids.join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    Promise.all(racks.map(async ({ rack, prefix }) => {
      const path = countSheet && prefix ? countBinHref(holderBinCode(prefix, rack, 1, 1), null, rack.warehouse_id) : `/inventory/layout?rack=${rack.id}`;
      return [rack.id, await qrDataUrl(absoluteUrl(path) ?? rack.code, { width: 260 })] as const;
    }))
      .then((pairs) => { if (alive) setQr(Object.fromEntries(pairs)); }).catch(() => { /* ไม่มี QR ก็ยังพิมพ์รายการได้ */ });
    return () => { alive = false; };
  }, [racks, countSheet]);
  const html = useMemo(() => (data && racks.length ? buildRackLabels({
    racks, items: data.binItems ?? [], boxes: data.boxes ?? [], qr, countSheet,
    printedAt: new Date().toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
  }) : ""), [data, racks, qr, countSheet]);

  if (error) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title="โหลดข้อมูลชั้นวางไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเตรียมป้ายชั้นวาง…" />;
  if (!racks.length) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500"><Icon name="alert-triangle" className="mr-1" />ไม่พบชั้นวางที่จะพิมพ์ (อาจถูกลบไปแล้ว) — กลับไปกดพิมพ์จากคลัง 3D อีกครั้ง</div>;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href="/inventory/layout" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="arrow-left" /> กลับคลัง 3D</a>
        <span className="text-sm text-slate-600"><Icon name="printer" className="mr-1.5" />{countSheet ? tr("ใบนับ", "Count sheet") : tr("ป้าย", "Labels")} {racks.map((r) => r.rack.code).join(", ")}</span>
        <div className="flex-1" />
        <button onClick={() => html && printReportHtmlInNewWindow(html)} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="px-4 py-6"><PrintFrame html={html} maxWidth={840} fit onPrint={() => html && printReportHtmlInNewWindow(html)} /></div>
    </div>
  );
}

export default function RackLabelsPage() {
  const canView = usePermission("stock.view");
  if (!canView) return <AccessDenied />;
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
