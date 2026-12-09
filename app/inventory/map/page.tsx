import { redirect } from "next/navigation";

/**
 * ผังคลัง (/inventory/map) — รวมเข้าหน้า "คลังสินค้า (ผัง)" แล้ว (เจ้าของเลือกแบบ A · 2026-12-09)
 * ลิงก์เก่าพาไปแท็บ "ภาพรวมคลัง" เสมอ (ไม่มีลิงก์เสีย) · ตัวหน้าจริงอยู่ที่ app/inventory/layout/stock-overview.tsx
 */
export default function InventoryMapRedirect() {
  redirect("/inventory/layout?tab=overview");
}
