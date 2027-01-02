"use client";
/** ป้าย "ใช้ในหน้าร้านแล้ว" ที่แผนคอนเทนต์ (กันดึงซ้ำ) — กด = เปิดหน้าร้านเวอร์ชันนั้น · ยังไม่ถูกใช้/อ่านไม่ได้ = ไม่โชว์ */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import type { PlanUse } from "@/lib/storefront-plan";
import { storefrontName, storefrontsOfPlan } from "./api";

export function PlanUsedBadge({ contentId }: { contentId: string }) {
  const t = useT();
  const [used, setUsed] = useState<PlanUse[]>([]);
  useEffect(() => {
    let live = true;
    setUsed([]);
    storefrontsOfPlan(contentId).then((u) => { if (live) setUsed(u); }).catch(() => {});
    return () => { live = false; };
  }, [contentId]);
  return <>{used.slice(0, 3).map((u) => (
    <a key={u.design_id} href={`/tasks/content-calendar?cal=storefront&design=${u.design_id}`} target="_blank" rel="noreferrer"
      title={t("เปิดหน้าร้านเวอร์ชันนี้ (แท็บใหม่)", "Open this shop page version (new tab)")}
      className="inline-flex max-w-[260px] items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:underline">
      <Icon value="i:building-store" /><span className="truncate">{t("ใช้ในหน้าร้านแล้ว", "Used in shop page")}: {storefrontName(t, u)}</span> ↗
    </a>
  ))}</>;
}
