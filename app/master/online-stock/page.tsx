"use client";

/**
 * 📦 สต็อกขายออนไลน์ — /master/online-stock (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 *   ยอดที่แต่ละร้านแสดง × ขาย 30 วัน × รอส่ง × คลังออนไลน์ในระบบ · ดูอย่างเดียว (BigSeller ยังคุมยอดบนร้าน)
 *   หน้าตา components/online-stock · กติกา lib/online-stock · คู่มือ docs/online-stock.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { OnlineStockView } from "@/components/online-stock/stock-view";

export default function OnlineStockPage() {
  const canView = usePermission("products.platforms.view");
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <OnlineStockView />
      </div>
    </PlaygroundShell>
  );
}
