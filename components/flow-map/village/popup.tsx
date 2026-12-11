"use client";

/**
 * ปุ่ม "หมู่บ้านงาน" สำหรับฝังในหน้าอื่น (ตอนนี้: หน้า Design Dashboard) → กดแล้วเปิดหมู่บ้านเป็นป๊อป (./popup-body)
 *   โค้ดหมู่บ้านโหลดตอนกดครั้งแรกเท่านั้น · compact = ปุ่มไอคอนสำหรับหัวแบบมือถือ
 */
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

const VillagePopup = dynamic(() => import("./popup-body").then((m) => m.VillagePopup), { ssr: false });

export function VillageButton({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const label = t("หมู่บ้านงาน", "Work village");
  return (
    <>
      <button type="button" data-gg-action onClick={() => setOpen(true)} title={t("ดูเส้นทางงานตั้งแต่ใบงานออกแบบจนเก็บเงิน", "See how work flows from design sheet to payment")}
        aria-label={label}
        className={compact
          ? "inline-flex h-9 w-9 items-center justify-center rounded-md border border-violet-200 bg-violet-50 text-violet-700 shadow-sm hover:bg-violet-100"
          : "inline-flex h-9 items-center gap-1.5 rounded-md border border-violet-200 bg-violet-50/90 px-3 text-sm font-medium text-violet-700 shadow-sm hover:bg-violet-100"}>
        <Icon value="i:home" size={16} />{!compact && label}
      </button>
      {open && <VillagePopup onClose={() => setOpen(false)} />}
    </>
  );
}
