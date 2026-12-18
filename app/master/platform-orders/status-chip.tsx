"use client";

// ป้ายสถานะออเดอร์ — สี/ชื่อจากกติกากลาง lib/platform-order-status statusChipLabel (ใช้ในตารางและแผงรายละเอียด)
//   packedAt (2026-12-18): ส่งค่า packed_at มาด้วย → ใบที่ร้านนัดส่งแต่ยังไม่แพ็คจริงขึ้น "นัดส่งแล้ว" แทน "แพ็กแล้ว" · ไม่ส่ง = ชื่อเดิม
import { statusChipLabel, type StatusTone } from "@/lib/platform-order-status";
import { toneClass } from "@/lib/tone";
import { useT } from "@/components/i18n";

// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย) · accent (แพ็กแล้ว/สถานะสรุป) = ม่วง ตามสีสถานะ "Posted/Finalized" ของคู่มือ
const TONE: Record<StatusTone, string> = {
  info: toneClass("info"),
  accent: "bg-violet-50 text-violet-700 border-violet-200",
  warning: toneClass("warning"),
  success: toneClass("success"),
  muted: toneClass("neutral"),
};

/** small = ป้ายเล็ก (มุมมองกะทัดรัด 2026-12-17) */
export function StatusChip({ s, small, packedAt }: { s: string; small?: boolean; packedAt?: string | null }) {
  const t = useT();
  const m = statusChipLabel(s, packedAt);
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border font-medium ${small ? "px-1.5 text-[11px] leading-[18px]" : "px-2 py-0.5 text-xs"} ${TONE[m.tone]}`}>{t(m.short, m.short_en)}</span>;
}
