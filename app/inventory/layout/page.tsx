"use client";

/**
 * คลังสินค้า (ผัง) (/inventory/layout) — 2 แท็บ (เจ้าของเลือกแบบ A · 2026-12-09 · สลับให้ 3D อยู่แท็บแรก/ค่าเริ่ม)
 * - "ผังโกดัง 3D" = ผังหลายสาขา/ตึก/ชั้น (./warehouse-view) · คู่มือ docs/warehouse-layout-3d.md
 * - "ภาพรวมคลัง" = ผังการไหลตามโซนเดิมของ /inventory/map (./stock-overview) — /inventory/map พามาแท็บนี้
 * แท็บที่ยังไม่เปิดไม่โหลด (dynamic) · ผัง 3D เปิดแล้วค้างไว้ (สลับไปมาไม่โหลดใหม่) · จำแท็บล่าสุดต่อคน
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import type { ZoneSummary, ZonesResponse } from "@/app/api/inventory/zones/route";
import type { WhViewRequest } from "./warehouse-view";
import { loadThree } from "@/lib/three-loader";

const loadView = () => import("./warehouse-view");
const WarehouseView = dynamic(() => loadView().then((m) => m.WarehouseView), { ssr: false, loading: () => <LoadingState label="กำลังเตรียมผัง 3D…" boxClassName="py-16 text-center text-slate-400" /> });
const StockOverview = dynamic(() => import("./stock-overview").then((m) => m.StockOverview), { ssr: false, loading: () => <LoadingState label="กำลังโหลดภาพรวมคลัง…" boxClassName="py-16 text-center text-slate-400" /> });

type Tab = "overview" | "3d";
const isTab = (v: unknown): v is Tab => v === "overview" || v === "3d";
/** ลิงก์ที่ชี้เข้าผัง 3D อยู่แล้ว (ป้าย QR / หน้านับ / ส่งลิงก์ตำแหน่ง) = เปิดแท็บ 3D เสมอ */
const DEEP_KEYS = ["loc", "box", "rack", "count", "site", "b", "f"];

/** จะเปิดมาเจอแท็บผัง 3D ไหม — กติกาเดียวกับ tab ในหน้า (ลิงก์ก่อน แล้วค่อยค่าที่จำไว้ในเครื่อง) */
function opens3d(): boolean {
  try {
    const q = new URLSearchParams(window.location.search); const t = q.get("tab");
    if (isTab(t)) return t === "3d";
    return DEEP_KEYS.some((k) => q.has(k)) || localStorage.getItem("userpref:inventory_layout_tab_v2") !== '"overview"';
  } catch { return true; }
}
// ⚡ โหลดโค้ดผัง + ตัววาด 3D พร้อมกันตั้งแต่โค้ดหน้ามาถึง (เดิมต่อคิว: หน้า → ผัง → ข้อมูล → ตัววาด · 2026-12-29)
if (typeof window !== "undefined" && opens3d()) {
  void loadView().catch(() => { /* ตัวจริงลองใหม่ตอนวาด */ });
  void loadThree().catch(() => { /* ตัวจริงลองใหม่ตอนวาด */ });
}

function setUrl(mut: (q: URLSearchParams) => void) {
  const q = new URLSearchParams(window.location.search); mut(q);
  window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
}

export default function WarehouseLayoutPage() {
  const t = useT();
  const canView = usePermission("stock.view");
  const canCost = usePermission("products.cost.view");
  const [pref, setPref] = useUserPref<Tab>("inventory_layout_tab_v2", "3d", (v) => (isTab(v) ? v : null));
  const [urlTab, setUrlTab] = useState<Tab | null | undefined>(undefined);   // undefined = ยังไม่อ่านลิงก์
  useEffect(() => {
    const q = new URLSearchParams(window.location.search); const t = q.get("tab");
    setUrlTab(isTab(t) ? t : DEEP_KEYS.some((k) => q.has(k)) ? "3d" : null);
  }, []);
  const tab: Tab | null = urlTab === undefined ? null : urlTab ?? pref;
  const [seen3d, setSeen3d] = useState(false);
  useEffect(() => { if (tab === "3d") setSeen3d(true); }, [tab]);
  const pick = useCallback((t: Tab) => { setUrlTab(t); setPref(t); setUrl((q) => q.set("tab", t)); }, [setPref]);

  // ยอดต่อโซน: ใช้ทั้งการ์ดภาพรวม และแถบโซนบนผัง 3D
  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const [zLoading, setZLoading] = useState(true);
  const [zError, setZError] = useState<string | null>(null);
  const loadZones = useCallback(async () => {
    setZLoading(true); setZError(null);
    try {
      const json: ZonesResponse = await (await apiFetch("/api/inventory/zones")).json();
      if (json.error) throw new Error(json.error);
      setZones(json.data);
    } catch (e) { setZError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setZLoading(false); }
  }, []);
  useEffect(() => { if (canView) void loadZones(); }, [canView, loadZones]);
  const zoneTotals = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z.total_qty])), [zones]);

  // ปุ่มจากภาพรวม → ผัง 3D (กรองโซน / ไปช่อง)
  const [req, setReq] = useState<WhViewRequest | null>(null);
  const showIn3D = useCallback((zone: string) => { setReq({ zone, n: Date.now() }); pick("3d"); }, [pick]);
  const goBin = useCallback((code: string) => {
    // ผัง 3D ยังไม่เคยเปิด = ใส่ ?loc= ในลิงก์ให้ผังอ่านตอนโหลดครั้งแรก · เปิดแล้ว = สั่งผ่าน req
    if (!seen3d) setUrl((q) => q.set("loc", code)); else setReq({ loc: code, n: Date.now() });
    pick("3d");
  }, [seen3d, pick]);

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1500px] px-3 pt-3 sm:px-5 sm:pt-4">
        {/* หัวข้อ + แท็บ แถวเดียวกัน (เจ้าของขอ 2026-12-18 ให้ดูไม่รก) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon name="building-warehouse" />{t("คลังสินค้า (ผัง)", "Warehouse (layout)")}</h1>
          <ScrollTabs className="min-w-0" activeKey={tab} onChange={(k) => isTab(k) && pick(k)}
            items={[{ key: "3d", label: t("ผังโกดัง 3D", "3D layout"), icon: "cube" }, { key: "overview", label: t("ภาพรวมคลัง", "Stock overview"), icon: "map" }]} />
        </div>
      </div>
      {tab === "overview" && (
        <StockOverview zones={zones} loading={zLoading} error={zError} onReload={() => void loadZones()} canCost={canCost} onShowIn3D={showIn3D} onGoBin={goBin} />
      )}
      {(seen3d || tab === "3d") && <div className={tab === "3d" ? "" : "hidden"}><WarehouseView embedded shown={tab === "3d"} zoneTotals={zoneTotals} request={req} /></div>}
    </PlaygroundShell>
  );
}
