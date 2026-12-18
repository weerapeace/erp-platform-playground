"use client";

/**
 * 📦 คลังสินค้าออนไลน์ — /master/online-stock (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 *   เปิดมาเจอหน้าทางเข้า (เลือกรูปแบบ · แบรนด์ · กดคลัง) — components/online-stock/entry-view (เจ้าของเลือก 2026-12-18)
 *   แบบรายการ (ใหม่ · แบบ Zort) = list-view · แบบละเอียด (เดิม) = stock-view ยอดที่แต่ละร้านแสดง × ขาย 30 วัน × รอส่ง × คลังออนไลน์
 *   ดูอย่างเดียว (Zort/BigSeller ยังคุมยอดบนร้าน) · กติกา lib/online-stock · lib/online-stock-entry · คู่มือ docs/online-stock.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { OnlineStockEntry } from "@/components/online-stock/entry-view";

export default function OnlineStockPage() {
  const canView = usePermission("products.platforms.view");
  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้าบนแพลตฟอร์ม (products.platforms.view)" /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1400px] p-3 sm:p-5">
        <OnlineStockEntry />
      </div>
    </PlaygroundShell>
  );
}
