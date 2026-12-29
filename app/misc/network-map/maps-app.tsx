"use client";
/**
 * แอป "ผัง" — รวมผังของบริษัทไว้ที่เดียว (เจ้าของสั่ง 2026-12-29) · แท็บ ?tab=net|files
 *   net = ผังอินเทอร์เน็ต (NetworkMapApp) · files = แผนผังการเก็บไฟล์ (StoragePlanView กระดานเดียวกับ /master/storage-plan)
 *   เปิดทีละผัง (อีกผังถูกถอดออก) กันปุ่มลัด Ctrl+Z / Ctrl+S ของสองกระดานชนกัน → ผังอินเทอร์เน็ตมีงานค้างจะถามก่อนสลับ
 */
import { useRef } from "react";
import dynamic from "next/dynamic";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { LoadingState } from "@/components/state-views";
import { askLeaveUnsaved } from "@/components/modal/ask-dialog";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import { NetworkMapApp } from "./network-map-app";

const StoragePlanView = dynamic(() => import("@/components/storage-plan").then((m) => m.StoragePlanView), { ssr: false, loading: () => <LoadingState /> });
const TABS = ["net", "files"] as const;
type MapTab = (typeof TABS)[number];

export function MapsApp() {
  const t = useT();
  const [tab, setTab] = useRememberedTab<MapTab>("misc_maps", TABS, "net");
  const netDirty = useRef(false);

  const change = async (k: string) => {
    if (k === tab) return;
    if (tab === "net" && netDirty.current && !(await askLeaveUnsaved())) return;
    netDirty.current = false;
    setTab(k as MapTab);
  };

  return (
    <div>
      <div className="space-y-2 px-3 pt-3 md:px-4">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-800"><Icon value="i:topology-star-3" size={22} />{t("ผัง", "Maps")}</h1>
        <ScrollTabs activeKey={tab} onChange={(k) => void change(k)} ariaLabel={t("เลือกผัง", "Choose a map")} items={[
          { key: "net", label: t("ผังอินเทอร์เน็ต", "Network map"), icon: "network" },
          { key: "files", label: t("ผังการเก็บไฟล์", "File storage plan"), icon: "database" },
        ]} />
      </div>
      {tab === "net"
        ? <NetworkMapApp onDirtyChange={(d) => { netDirty.current = d; }} />
        : <div className="p-3 md:p-4"><StoragePlanView embedded /></div>}
    </div>
  );
}
