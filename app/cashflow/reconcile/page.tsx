"use client";
/**
 * /cashflow/reconcile — ตรวจตามสเตทเมนต์ (สเปกการเงินข้อ 6 · ดีไซน์ภาพ 13)
 * หน้าบาง: ตัวหน้าอยู่ใน components/reconcile · กติกา lib/reconcile.ts · คู่มือ docs/reconcile.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { ReconcilePage } from "@/components/reconcile";

export default function Page() {
  return (
    <PlaygroundShell>
      <ReconcilePage />
    </PlaygroundShell>
  );
}
