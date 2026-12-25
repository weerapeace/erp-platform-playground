"use client";

/**
 * 🎁 ชุดสินค้า (Bundle) — /master/sku-sets (เมนูในแอป "ช่องทางขาย" + "แพ็กกิ้ง" · เจ้าของเลือก 2026-12-25)
 *   หน้าเดียวใช้ทั้ง 2 แอป · ข้อมูล/หน้าตาชุดเดียวกับแท็บ Bundle ใน /master/skus (components/sku-set-browser)
 *   ดู = products.view · สร้าง/แก้/ลบ = sku_sets.edit · คู่มือ docs/sku-sets.md
 */
import nextDynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";

const SetBrowser = nextDynamic(() => import("@/components/sku-set-browser").then((m) => m.SetBrowser), { ssr: false, loading: () => <LoadingState /> });

export default function SkuSetsPage() {
  const t = useT();
  const { permsReady } = useAuth();
  const canView = usePermission("products.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-[1400px] p-3 sm:p-5">
        <h1 className="text-xl font-bold text-slate-900">{t("ชุดสินค้า (Bundle)", "Product sets (Bundle)")}</h1>
        <p className="mb-3 text-sm text-slate-500">{t("ขายหลายชิ้นเป็น 1 ชุด · ยอดชุดนับจากชิ้นในชุด · หน้าแพ็กแตกเป็นชิ้นให้เอง", "Sell several items as one set · set stock is counted from its pieces · the packing page splits it into pieces")}</p>
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canView ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้า (products.view)", "This page needs permission to view products (products.view)")} />
          : <SetBrowser />}
      </div>
    </PlaygroundShell>
  );
}
