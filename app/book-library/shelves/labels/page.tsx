"use client";
/**
 * 🖨 ป้าย QR ติดตู้/กล่องหนังสือ — /book-library/shelves/labels?ids=<ตู้,กล่อง>  (ไม่ส่ง ids = ทุกตู้/กล่อง)
 *   ป้าย = ชื่อตัวใหญ่ + ที่อยู่ + QR (สแกนแล้วเปิดชั้นหนังสือ 3D ที่ตู้/กล่องนั้น ?place=<id>) + รายการชุดที่อยู่ข้างใน
 *   QR = ของกลาง qrDataUrl · ลิงก์ = lib/app-url · พิมพ์ = ของกลาง PrintFrame / printReportHtmlInNewWindow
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
import { PLACE_LABEL, booksAt, placedAt, seriesLine, seriesOf, type BookPlace, type ShelfBook, isStorage } from "@/lib/book-places";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

function buildLabels(list: BookPlace[], places: BookPlace[], books: ShelfBook[], qr: Record<string, string>): string {
  const cards = list.map((p) => {
    const where = placedAt(p, places);
    const rows = p.kind === "case"
      ? Array.from({ length: p.levels }, (_, i) => { const s = seriesOf(booksAt(books, p.id, i + 1)); return `<tr><td class="lv">ชั้น ${i + 1}</td><td>${s.length ? s.map((x) => esc(seriesLine(x))).join(" · ") : "<span class=mu>ว่าง</span>"}</td></tr>`; }).join("")
      : `<tr><td colspan=2>${seriesOf(books.filter((b) => b.place_id === p.id)).map((x) => esc(seriesLine(x))).join(" · ") || "<span class=mu>ว่าง</span>"}</td></tr>`;
    return `<div class="card"><div class="top"><div><div class="k">${PLACE_LABEL[p.kind]}</div><div class="n">${esc(p.name)}</div><div class="mu">${esc(where)}</div></div>${qr[p.id] ? `<img src="${qr[p.id]}" />` : ""}</div><table>${rows}</table></div>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page{size:A4;margin:10mm} body{font-family:'Sarabun','Noto Sans Thai',sans-serif;margin:0;color:#222}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
    .card{border:1.5px solid #333;border-radius:4mm;padding:4mm;break-inside:avoid}
    .top{display:flex;justify-content:space-between;gap:3mm;align-items:flex-start}
    .k{font-size:11pt;color:#666}.n{font-size:30pt;font-weight:700;line-height:1.1}
    img{width:30mm;height:30mm} .mu{color:#888;font-size:10pt}
    table{width:100%;border-collapse:collapse;margin-top:2mm;font-size:10pt} td{border-top:.5px solid #ccc;padding:1mm 0;vertical-align:top} .lv{width:14mm;color:#666}
  </style></head><body><div class="grid">${cards}</div></body></html>`;
}

function Inner() {
  const canView = usePermission("books.view");
  const ids = (useSearchParams().get("ids") ?? "").split(",").filter(Boolean);
  const [data, setData] = useState<{ places: BookPlace[]; books: ShelfBook[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<Record<string, string>>({});
  const load = () => {
    setError(null);
    apiFetch("/api/book-library/places").then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error ?? "โหลดไม่ได้"); setData(j); })
      .catch((e) => setError(e instanceof Error ? e.message : "โหลดไม่ได้"));
  };
  useEffect(load, []);
  const list = useMemo(() => (data ? data.places.filter((p) => p.is_active && isStorage(p.kind) && (!ids.length || ids.includes(p.id))) : []), [data, ids.join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true;
    Promise.all(list.map(async (p) => [p.id, await qrDataUrl(absoluteUrl(`/book-library/shelves?place=${p.id}`) ?? p.name, { width: 260 })] as const))
      .then((pairs) => { if (alive) setQr(Object.fromEntries(pairs)); }).catch(() => { /* ไม่มี QR ก็ยังพิมพ์รายการได้ */ });
    return () => { alive = false; };
  }, [list]);
  const html = useMemo(() => (data && list.length ? buildLabels(list, data.places, data.books, qr) : ""), [data, list, qr]);

  if (!canView) return <AccessDenied />;
  if (error) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title="โหลดข้อมูลไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเตรียมป้าย…" />;
  if (!list.length) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500"><Icon name="alert-triangle" className="mr-1" />ไม่พบตู้/กล่องที่จะพิมพ์</div>;
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3">
        <a href="/book-library/shelves" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon name="arrow-left" /> กลับชั้นหนังสือ</a>
        <span className="text-sm text-slate-600"><Icon name="printer" className="mr-1.5" />ป้าย {list.length} ใบ</span>
        <div className="flex-1" />
        <button onClick={() => html && printReportHtmlInNewWindow(html)} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="px-4 py-6"><PrintFrame html={html} maxWidth={840} fit onPrint={() => html && printReportHtmlInNewWindow(html)} /></div>
    </div>
  );
}

export default function BookShelfLabelsPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}
