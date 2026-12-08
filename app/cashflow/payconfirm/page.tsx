"use client";
/**
 * /cashflow/payconfirm — ยืนยันการจ่ายเงินจากสลิป (สเปกการเงินข้อ 5 · PayConfirm เฟส 1)
 * หน้าบาง: ตัวหน้าอยู่ใน components/payconfirm · กติกา lib/payconfirm.ts · คู่มือ docs/payconfirm.md
 */
import { PlaygroundShell } from "@/components/playground-shell";
import { PayConfirmPage } from "@/components/payconfirm";

export default function Page() {
  return (
    <PlaygroundShell>
      <PayConfirmPage />
    </PlaygroundShell>
  );
}
