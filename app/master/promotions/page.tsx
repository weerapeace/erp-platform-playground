"use client";

/**
 * 🏷 ศูนย์โปรโมชันทุกร้าน — /master/promotions (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 *   ปฏิทินโปร + ชุดปกโปรรวมทุกร้าน · รายการโปร · เตือนโปรทับกัน/ต่ำกว่าทุน · ดูอย่างเดียว (รอบ 1)
 *   หน้าตา components/promo-center · กติกา lib/promo-center · คู่มือ docs/promo-center.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { PromoCenterView } from "@/components/promo-center";

export default function PromotionsPage() {
  const canView = usePermission("products.platforms.view");
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <PromoCenterView />
      </div>
    </PlaygroundShell>
  );
}
