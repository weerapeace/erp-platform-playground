"use client";

/**
 * /misc/shop-planner — 🛋️ จัดร้าน (ผัง 2D / 3D) · แอป "งานอื่นๆ"
 *   ทดลองจัดเฟอร์นิเจอร์แต่งร้านตามขนาดจริง (ซม.) · คลังเฟอร์นิเจอร์ร้านกระเป๋า/แฟชั่น · เช็กลิสต์ร้านต้องมี · สรุปราคาประมาณ
 *   สิทธิ์ shop_planner.view / shop_planner.edit · คู่มือ docs/shop-planner.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { ShopPlannerApp } from "./planner-app";

export default function ShopPlannerPage() {
  return (
    <PlaygroundShell>
      <ShopPlannerApp />
    </PlaygroundShell>
  );
}
