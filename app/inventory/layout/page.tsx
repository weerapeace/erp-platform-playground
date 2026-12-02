"use client";

/** 🏭 คลัง 3D (/inventory/layout) — ผังคลังหลายสาขา/ตึก/ชั้น · ตัวหน้าจริงอยู่ที่ ./warehouse-view · คู่มือ docs/warehouse-layout-3d.md */
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { WarehouseView } from "./warehouse-view";

export default function WarehouseLayoutPage() {
  const canView = usePermission("stock.view");
  return <PlaygroundShell>{canView ? <WarehouseView /> : <AccessDenied />}</PlaygroundShell>;
}
