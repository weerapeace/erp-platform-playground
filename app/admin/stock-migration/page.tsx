"use client";

/**
 * ✂️ ตั้งค่า › ย้ายระบบสต๊อก — /admin/stock-migration (เจ้าของเลือก 2026-12-14)
 *   เลิกใช้ Zort (Louis Montini) / BigSeller (IG International) ทีละร้าน: ตั้งสต๊อกกลาง → ใช้คู่กัน → ตัดริบบิ้น
 *   หน้าตา components/stock-migration · กติกา lib/stock-migration · คู่มือ docs/stock-migration-day.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useT } from "@/components/i18n";
import { StockMigrationView } from "@/components/stock-migration/migration-view";

export default function StockMigrationPage() {
  const t = useT();
  const canView = usePermission("stock.view");
  if (!canView) return <PlaygroundShell><AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูสต๊อก (stock.view)", "This page needs stock view rights (stock.view)")} /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        <StockMigrationView />
      </div>
    </PlaygroundShell>
  );
}
