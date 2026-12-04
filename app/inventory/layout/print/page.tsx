"use client";

/**
 * 🖨 พิมพ์ผังชั้นคลัง — /inventory/layout/print?f=<ชั้น> (เปิดจากปุ่ม "พิมพ์ผัง" หน้าคลัง 3D)
 *   เจ้าของเลือกแบบ A (2026-12-02): หน้าแรก = ผัง A4 แนวนอนพร้อมรหัสชั้นวาง · หน้าถัดไป = ตารางรหัสช่อง
 *   ตัวสร้างใบ = lib/warehouse-layout-print (เทสต์ได้) · พรีวิว/พิมพ์/JPG = ของกลาง PrintFrame · printReportHtmlInNewWindow · SaveImageButton
 *   ตัวเลือก (จำในเครื่อง): ตารางรหัสช่อง · สีตามโซน/ขาวดำ · ขนาดชั้นวาง
 *   &draft=<id> = พิมพ์ร่างโหมดทดลอง (หัวกระดาษบอกว่าเป็นร่าง) · ชิ้นที่อยู่ที่พักไม่อยู่บนใบ
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PrintFrame, printReportHtmlInNewWindow } from "@/components/report";
import { SaveImageButton } from "@/components/report/save-image-button";
import { LoadingState, ErrorState } from "@/components/state-views";
import { usePermission, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { withFloorSnapshot, type WhLayoutResponse, type WhFloorVersion } from "@/lib/warehouse-layout";
import { buildFloorPlanPrint } from "@/lib/warehouse-layout-print";

const OPTS_KEY = "wh3d.print";
type Opts = { binTable: boolean; color: boolean; sizes: boolean };
const DEFAULT_OPTS: Opts = { binTable: true, color: true, sizes: true };

function PrintInner() {
  const sp = useSearchParams();
  const floorId = sp.get("f") ?? "";
  const draftId = sp.get("draft");
  const [data, setData] = useState<WhLayoutResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<WhFloorVersion | null>(null);
  const [opts, setOpts] = useState<Opts>(DEFAULT_OPTS);
  useEffect(() => {
    try { const v = JSON.parse(window.localStorage.getItem(OPTS_KEY) ?? "null"); if (v && typeof v === "object") setOpts({ ...DEFAULT_OPTS, ...v }); } catch { /* ไม่เป็นไร */ }
  }, []);
  const setOpt = (k: keyof Opts, v: boolean) => setOpts((o) => { const n = { ...o, [k]: v }; try { window.localStorage.setItem(OPTS_KEY, JSON.stringify(n)); } catch { /* ไม่เป็นไร */ } return n; });

  const load = () => {
    setError(null);
    const get = (u: string) => apiFetch(u).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error ?? "โหลดไม่ได้"); return j; });
    Promise.all([get("/api/inventory/layout"), draftId ? get(`/api/inventory/layout?draft=${draftId}`) : Promise.resolve(null)])
      .then(([j, d]) => {
        const dr = d ? (d.draft as WhFloorVersion) : null;
        setDraft(dr);
        setData(dr && dr.floor_id === floorId ? withFloorSnapshot(j as WhLayoutResponse, floorId, dr.snapshot) : j);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "โหลดผังไม่ได้"));
  };
  useEffect(load, []);

  const floor = data?.floors.find((f) => f.id === floorId) ?? null;
  const building = floor ? data?.buildings.find((b) => b.id === floor.building_id) ?? null : null;
  const site = building ? data?.sites.find((s) => s.id === building.site_id) ?? null : null;
  const html = useMemo(() => {
    if (!data || !floor || !building) return "";
    return buildFloorPlanPrint({
      siteName: site?.name ?? "", building, floor,
      racks: data.racks.filter((r) => r.floor_id === floor.id), zones: data.zones.filter((z) => z.floor_id === floor.id), parts: (data.parts ?? []).filter((p) => p.floor_id === floor.id), items: (data.items ?? []).filter((x) => x.floor_id === floor.id), boxes: (data.boxes ?? []).filter((b) => b.floor_id === floor.id),
      stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, ...opts, draftLabel: draft?.label || (draft ? "ร่าง" : null),
      printedAt: new Date().toLocaleString("th-TH", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }),
    });
  }, [data, floor, building, site, opts, draft]);
  const doPrint = () => { if (html) printReportHtmlInNewWindow(html); };

  // Ctrl/Cmd+P → หน้าต่างพิมพ์สะอาด (กันพิมพ์ทั้งหน้าเพจ)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "p") { e.preventDefault(); if (html) printReportHtmlInNewWindow(html); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [html]);

  if (error) return <div className="min-h-screen bg-slate-100 p-6"><ErrorState title="โหลดผังคลังไม่ได้" hint={error} onRetry={load} /></div>;
  if (!data) return <LoadingState label="กำลังเตรียมใบพิมพ์ผัง…" />;
  if (!floor || !building) return <div className="min-h-screen bg-slate-100 py-20 text-center text-slate-500"><Icon name="alert-triangle" className="mr-1" />ไม่พบชั้นนี้ (อาจถูกลบไปแล้ว) — กลับไปกด &quot;พิมพ์ผัง&quot; จากหน้าคลัง 3D อีกครั้ง</div>;

  const check = (k: keyof Opts, label: string) => (
    <label className="flex items-center gap-2 py-1 text-sm text-slate-700">
      <input type="checkbox" className="h-4 w-4" checked={opts[k]} onChange={(e) => setOpt(k, e.target.checked)} />{label}
    </label>
  );
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-100 px-4 py-3 sm:gap-3 sm:px-6">
        <a href={`/inventory/layout?site=${building.site_id}&b=${building.id}&f=${floor.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name="arrow-left" /> กลับคลัง 3D
        </a>
        <span className="min-w-0 truncate text-sm text-slate-600"><Icon name="printer" className="mr-1.5" />ผัง {building.name} ชั้น {floor.name}{draft ? ` · ${draft.label || "ร่าง"} (ร่าง)` : ""}</span>
        <div className="flex-1" />
        <SaveImageButton html={html} fileName={`ผังคลัง ${building.name} ชั้น ${floor.name}`} pageWidthPx={1123} />
        <button onClick={doPrint} disabled={!html} className="h-9 rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">พิมพ์ / บันทึก PDF</button>
      </div>
      <div className="flex flex-col items-start gap-4 px-4 py-6 lg:flex-row">
        <div className="w-full min-w-0 flex-1"><PrintFrame html={html} maxWidth={1180} onPrint={doPrint} fit /></div>
        <aside className="no-print order-first w-full shrink-0 rounded-xl border border-slate-200 bg-white p-4 lg:order-none lg:sticky lg:top-[68px] lg:w-[280px]" aria-label="ตั้งค่าใบพิมพ์">
          <div className="mb-1 text-sm font-semibold text-slate-800">ตั้งค่าใบพิมพ์</div>
          {check("binTable", "หน้าถัดไป: ตารางรหัสช่องทุกชั้นวาง")}
          {check("color", "สีตามโซนสต็อก (ปิด = ขาวดำ ประหยัดหมึก)")}
          {check("sizes", "โชว์ขนาด + ระดับ×ช่อง ใต้รหัสชั้นวาง")}
          <p className="mt-2 text-xs text-slate-500">กระดาษ A4 แนวนอน · ค่าที่เลือกจำไว้ในเครื่องนี้</p>
        </aside>
      </div>
    </div>
  );
}

export default function WarehouseLayoutPrintPage() {
  const canView = usePermission("stock.view");
  if (!canView) return <AccessDenied />;
  return <Suspense fallback={<LoadingState />}><PrintInner /></Suspense>;
}
