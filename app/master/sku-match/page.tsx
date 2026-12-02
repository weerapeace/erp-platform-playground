"use client";

/**
 * 🔗 จับคู่สินค้า — /master/sku-match (แอป "ช่องทางขาย" › ตั้งค่า · เจ้าของสั่ง 2026-12-01 "ขอเมนูจับคู่ไว้ที่ตั้งค่า")
 *   ที่เดียวสำหรับงาน "รหัสนี้คือ SKU ไหน" · ทุกแท็บใช้ป๊อปกลาง SkuMatchDialog (components/sku-matcher)
 *   แท็บ: รหัสบนร้าน (OnlineStockMatchView — ตัวเดียวกับหน้าสต็อกขายออนไลน์) · รายการในออเดอร์ (OrderItemsMatchView)
 *         · ผลจับคู่อัตโนมัติ (AutoMatchResultsView · ?tab=auto&batch=… — ตรวจ/ย้อน/แก้รายตัว)
 *         · ออเดอร์จากเมล = ตัวจับคู่ของตัวเองที่ /admin/platform-email?tab=pending (จับคู่ด้วยชื่อ/นับเป็นรุ่นได้ — คนละงาน)
 *   คู่รหัสเก็บที่เดียว marketplace_sku_mappings · จับคู่แล้วเติม SKU ให้รายการออเดอร์ให้เอง
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { OnlineStockMatchView } from "@/components/online-stock/match-view";
import { OrderItemsMatchView } from "@/components/sku-matcher/orders-view";
import { AutoMatchResultsView } from "@/components/sku-matcher/auto-match-results";

type Tab = "shop" | "orders" | "auto";
const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "shop", label: "รหัสบนร้าน", hint: "ตัวเลือกสินค้าบนร้านที่ยังไม่รู้ SKU — ต้องครบก่อนส่งยอดสต็อกขึ้นร้าน" },
  { key: "orders", label: "รายการในออเดอร์", hint: "รายการในออเดอร์ที่ยังไม่รู้ SKU — ยอดขาย/สต็อก/แพ็กของตัวนั้นจะไม่แม่น" },
  { key: "auto", label: "ผลจับคู่อัตโนมัติ", hint: "ดูผลแต่ละชุดที่จับคู่อัตโนมัติ — ตรวจ / ย้อน / แก้ได้ทีละตัว" },
];

export default function SkuMatchPage() {
  const canView = usePermission("products.platforms.view");
  const [tab, setTabState] = useState<Tab>("shop");
  const [batch, setBatch] = useState<string | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search); const t = sp.get("tab");
    if (t === "orders" || t === "shop" || t === "auto") setTabState(t);
    setBatch(sp.get("batch"));
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    try { const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u.toString()); } catch { /* ไม่เป็นไร */ }
  };
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] space-y-3 p-3 sm:p-5">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">จับคู่สินค้า</h1>
          <p className="text-xs text-slate-500">บอกระบบว่ารหัสจากร้าน/ออเดอร์ คือ SKU ไหนในระบบ · ไม่มีในระบบ = กด &quot;สร้าง SKU ใหม่&quot; ได้ในป๊อปจับคู่ · ไม่แตะอะไรบนร้าน</p>
        </div>
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
          {TABS.map((t) => (
            <button key={t.key} type="button" title={t.hint} onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{t.label}</button>
          ))}
          <Link href="/admin/platform-email?tab=pending" className="-mb-px inline-flex items-center gap-1 border-b-2 border-transparent px-3 py-2 text-sm text-slate-500 hover:text-slate-700" title="ออเดอร์จากเมลจับคู่ด้วยชื่อสินค้า (นับเป็นรุ่นได้) — หน้าของตัวเอง">
            ออเดอร์จากเมล <Icon value="i:external-link" />
          </Link>
        </div>
        {tab === "shop" ? <OnlineStockMatchView onChanged={() => {}} /> : tab === "orders" ? <OrderItemsMatchView /> : <AutoMatchResultsView key={batch ?? "latest"} initialBatch={batch} />}
      </div>
    </PlaygroundShell>
  );
}
