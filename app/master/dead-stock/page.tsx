"use client";

/**
 * 💤 สินค้าจมทุน — /master/dead-stock (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 *   สินค้าที่มีของบนร้านแต่ไม่ขายเลย 7 วัน / 1 เดือน / 3 เดือน / 1 ปี + ขายดีประจำเดือน · ดูอย่างเดียว
 *   หน้าตา components/dead-stock · กติกา lib/dead-stock · คู่มือ docs/dead-stock.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { DeadStockView } from "@/components/dead-stock/dead-stock-view";

export default function DeadStockPage() {
  const canView = usePermission("products.platforms.view");
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <DeadStockView />
      </div>
    </PlaygroundShell>
  );
}
