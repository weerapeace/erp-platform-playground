"use client";

// ป้ายสถานะออเดอร์ — สี/ชื่อจากกติกากลาง lib/platform-order-status (ใช้ในตารางและแผงรายละเอียด)
import { PLATFORM_ORDER_STATUS_META, isPlatformOrderStatus, type StatusTone } from "@/lib/platform-order-status";
import { toneClass } from "@/lib/tone";

// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย) · accent (แพ็กแล้ว/สถานะสรุป) = ม่วง ตามสีสถานะ "Posted/Finalized" ของคู่มือ
const TONE: Record<StatusTone, string> = {
  info: toneClass("info"),
  accent: "bg-violet-50 text-violet-700 border-violet-200",
  warning: toneClass("warning"),
  success: toneClass("success"),
  muted: toneClass("neutral"),
};

export function StatusChip({ s }: { s: string }) {
  const m = isPlatformOrderStatus(s) ? PLATFORM_ORDER_STATUS_META[s] : { short: s, tone: "muted" as StatusTone };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${TONE[m.tone]}`}>{m.short}</span>;
}
