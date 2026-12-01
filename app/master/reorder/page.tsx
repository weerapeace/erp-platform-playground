"use client";

/**
 * 📦 แนะนำสั่งซื้อ / สั่งผลิต — /master/reorder (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 *   ขาย/วัน × ระยะรอของ เทียบของที่เหลือ + กำลังมา → ของจะหมดเมื่อไหร่ ควรสั่ง/ผลิตเท่าไร → สร้างใบขอซื้อ/ใบสั่งผลิตผ่านป๊อปกลาง
 *   หน้าตา components/reorder · กติกา lib/reorder · คู่มือ docs/reorder.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { ReorderView } from "@/components/reorder/reorder-view";

export default function ReorderPage() {
  const canView = usePermission("products.platforms.view");
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <ReorderView />
      </div>
    </PlaygroundShell>
  );
}
