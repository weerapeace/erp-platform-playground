"use client";
/** ชิ้นเล็กของช่องงานที่ย่อไว้ — ปุ่ม "+N ดูทั้งหมด" + หน้าตาการ์ดย่อ (ใช้ร่วม: บอร์ดการ์ด / WIP / มือถือ · ป๊อป = lane-all-modal) */
import { useT } from "@/components/i18n";
import type { KanbanTheme } from "./overview-customizer";

/** การ์ดย่อ: รูปเล็กด้านซ้าย เห็นทั้งรูป */
export const smallCardCfg = (cfg: KanbanTheme): KanbanTheme => ({ ...cfg, cardLook: "std", sku: false, cover: true, coverPos: "side", coverSize: "sm", coverFit: "contain", progress: false, brand: false, taskNo: false, taskType: false, compact: true });

export function MoreBtn({ hidden, onClick }: { hidden: number; onClick: () => void }) {
  const t = useT();
  if (hidden <= 0) return null;
  return (
    <button type="button" onClick={onClick}
      className="mt-2 w-full rounded-lg border border-dashed border-slate-300 bg-white/70 py-2 text-xs font-medium text-violet-600 hover:border-violet-300 hover:bg-violet-50">
      +{hidden} {t("ดูทั้งหมด", "View all")}
    </button>
  );
}
