"use client";
/**
 * ป๊อป "ลงแพลตฟอร์ม" จากงาน — ทีละร้าน (เจ้าของเลือก 2026-12-16 ข้อ ข1-ข4 · แทนตัวช่วยแบบติ๊กทุกร้านแล้วส่งรวด)
 *   ไม่สร้างหน้าร้านใหม่: ใช้แท็บแพลตฟอร์มของ Parent ตัวเดิม (ParentPlatformsTab · perShop)
 *     แถวละร้าน + สถานะ (ลงแล้ว / ร่าง / ยังไม่ลง) · "ลงร้านนี้" = ตัวช่วยลงสินค้าเฉพาะร้านนั้น (ดู/แก้ → ส่ง · กติกาเดิมครบ)
 *     ส่งเสร็จ → ปุ่ม/นับถอยหลัง "ไปร้านถัดไป" (ข3) · ป้าย "ต่างจากร้านที่ลงแล้ว" + คัดลอกไปร้านที่ยังไม่ลง (ข2)
 *     ร้านที่ลงแล้วแต่สินค้าถูกแก้ทีหลัง = "ไม่ตรง N เรื่อง" + "อัปเดตให้ตรง" (ตัวเทียบกลาง drift · ข4)
 *   งานมีหลาย Parent → แท็บเลือก Parent ด้านบน (ScrollTabs)
 */
import { useState } from "react";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";

const ParentPlatformsTab = dynamic(() => import("@/components/parent-platforms-tab").then((m) => m.ParentPlatformsTab), { ssr: false });

export type ListingShopsParent = { id: string; code: string | null; name: string | null };

export function TaskListingShopsModal({ parents, onClose }: { parents: ListingShopsParent[]; onClose: () => void }) {
  const t = useT();
  const [pid, setPid] = useState<string | null>(parents[0]?.id ?? null);
  const cur = parents.find((p) => p.id === pid) ?? parents[0] ?? null;
  return (
    <ERPModal open onClose={onClose} size="lg"
      title={t("ลงแพลตฟอร์ม · ทีละร้าน", "List on shops · one at a time")}
      description={t("กดแถวร้าน → ลงร้านนี้ (ดู/แก้ก่อนส่ง) · ส่งเสร็จไปร้านถัดไปให้ · เปิดขายต้องพิมพ์ยืนยันเหมือนเดิม", "Click a shop → list on this shop (review first) · moves on to the next shop · opening for sale still needs the typed confirmation")}>
      {parents.length > 1 && (
        <div className="mb-3">
          <ScrollTabs activeKey={cur?.id ?? null} onChange={setPid} ariaLabel={t("เลือกสินค้า", "Pick a product")}
            items={parents.map((p) => ({ key: p.id, label: p.code || p.name || "—", title: p.name ?? undefined }))} />
        </div>
      )}
      {cur ? <ParentPlatformsTab key={cur.id} parentId={cur.id} perShop />
        : <p className="text-sm text-slate-500">{t("งานนี้ยังไม่มีสินค้า", "This task has no product yet")}</p>}
    </ERPModal>
  );
}
