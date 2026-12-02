"use client";

/**
 * 🖨 พิมพ์ป้ายกล่อง — /inventory/layout/box-labels?ids=<กล่อง,กล่อง> (เปิดจากแผงกล่อง/กองกล่องในคลัง 3D)
 *   ป้าย = รหัสกล่องตัวใหญ่ + QR (สแกนแล้วเปิดคลัง 3D ตรงตำแหน่งกล่อง ?box=BX-0001) + ของข้างใน + ขนาด + ที่อยู่
 *   ตัวสร้างใบ = lib/warehouse-layout-print buildBoxLabels · QR = ของกลาง qrDataUrl (components/qr-code) · ลิงก์ = lib/app-url
 *   ตัวเลือก (จำในเครื่อง): A4 8 ป้าย / ป้ายสติกเกอร์ 100×75 มม.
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
import type { WhLayoutResponse, WhBox } from "@/lib/warehouse-layout";
import { buildBoxLabels } from "@/lib/warehouse-layout-print";

const KEY = "wh3d.boxLabelLayout";

function where(b: WhBox, d: WhLayoutResponse): string {
  const fl = d.floors.find((f) => f.id === b.floor_id), bd = fl ? d.buildings.find((x) => x.id === fl.building_id) : undefined;
  const head = fl && bd ? `${bd.code}-${fl.name} · ` : "";
  if (b.stack_id) return `${head}กอง ${(d.items ?? []).find((x) => x.id === b.stack_id)?.label || "?"} ชั้นที่ ${b.layer}`;
  return `${head}ชั้นวาง ${d.racks.find((x) => x.id === b.rack_id)?.code ?? "?"} ระดับ ${b.level} ช่อง ${b.bin}`;
}

function Inner() {
  const ids = (useSearchParams().get("ids") ?? "").split(",").filter(Boolean);
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<"a4" | "sticker">("a4");
  const [qr, setQr] = useState<Record<string, string>>({});
  useEffect(() => { try { const v = window.localStorage.getItem(KEY); if (v === "a4" || v === "sticker") setLayout(v); } catch { /* ไม่เป็นไร */ } }, []);
  const pickLayout = (v: "a4" | "sticker") => { setLayout(v); try { window.localStorage.setItem(KEY, v); } catch { /* ไม่เป็นไร */ } };
  const load = () => {
    setError(null);
    apiFetch("/api/inventory/layout").then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error ?? "โหลดไม่ได้"); setData(j); })
      .catch((e) => setError(e instanceof Error ? e.message : "โหลดไม่ได้"));
  };
  useEffect(load, []);
  const boxes = useMemo(() => (data?.boxes ?? []).filter((b) => ids.includes(b.id)), [data, ids.join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    Promise.all(boxes.map(async (b) => [b.id, await qrDataUrl(absoluteUrl(`/inventory/layout?box=${encodeURIComponent(b.code)}`) ?? b.code, { width: 240 })] as const))
      .then((pairs) => { if (alive) setQr(Object.fromEntries(pairs)); }).catch(() => { /* ไม่มี QR ก็ยังพิมพ์รหัสได้ */ });
    return () => { alive = false; };
  }, [boxes]);
  const html = useMemo(() => (data && boxes.length ? buildBoxLabels({
    boxes, where: (b) => where(b, data), qr, layout,
    printedAt: new Date().toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok" }),
  }) : ""), [data, boxes, qr, layout]);

  if (error) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title="โหลดข้อมูลกล่องไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเตรียมป้ายกล่อง…" />;
  if (!boxes.length) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500"><Icon name="alert-triangle" className="mr-1" />ไม่พบกล่องที่จะพิมพ์ (อาจถูกลบไปแล้ว) — กลับไปกดพิมพ์ป้ายจากคลัง 3D อีกครั้ง</div>;
  const seg = (on: boolean) => `h-9 px-3 text-sm ${on ? "bg-blue-50 text-blue-700" : "bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href="/inventory/layout" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="arrow-left" /> กลับคลัง 3D</a>
        <span className="text-sm text-slate-600"><Icon name="printer" className="mr-1.5" />ป้ายกล่อง {boxes.length} ใบ</span>
        <div className="flex-1" />
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
          <button type="button" className={seg(layout === "a4")} onClick={() => pickLayout("a4")}>A4 · 8 ป้าย</button>
          <button type="button" className={seg(layout === "sticker")} onClick={() => pickLayout("sticker")}>สติกเกอร์ 100×75</button>
        </div>
        <button onClick={() => html && printReportHtmlInNewWindow(html)} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="px-4 py-6"><PrintFrame html={html} maxWidth={layout === "a4" ? 840 : 420} fit onPrint={() => html && printReportHtmlInNewWindow(html)} /></div>
    </div>
  );
}

export default function BoxLabelsPage() {
  const canView = usePermission("stock.view");
  if (!canView) return <AccessDenied />;
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
