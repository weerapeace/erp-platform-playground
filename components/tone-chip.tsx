/**
 * ToneChip — ป้ายสีตามความหมาย 5 สี (ของกลาง) · สี/ความหมายอยู่ที่ lib/tone (TONE_STYLE)
 *   <ToneChip tone="danger">เลยกำหนด</ToneChip>
 *   <ToneChip tone="warning" dot>ใกล้หมด</ToneChip>
 *   <ToneChip tone="success" size="md">ส่งแล้ว</ToneChip>
 *   ไม่ใส่ children = ใช้ชื่อเรียกของโทน (ด่วน / เตือน / เรียบร้อย / ข้อมูล / ทั่วไป)
 * ใช้เมื่อ: ป้ายเตือน/ชิปในตาราง/ป้ายบนการ์ดงาน ที่ไม่ได้มาจากรหัสสถานะเอกสาร
 * ห้ามใช้เมื่อ: ป้ายสถานะเอกสารที่มีรหัส (draft/approved/…) → ใช้ StatusBadge (components/data-table)
 * คู่มือ docs/tone-chip.md · ดูทุกสีที่ <ToneLegend />
 */
import type { ReactNode } from "react";
import { tr } from "@/lib/lang";
import { TONES, TONE_STYLE, toneClass, type Tone } from "@/lib/tone";

export function ToneChip({ tone, children, dot = false, size = "sm", title, className = "" }: {
  tone: Tone;
  children?: ReactNode;
  dot?: boolean;
  size?: "xs" | "sm" | "md";
  title?: string;
  className?: string;
}) {
  const sz = size === "xs" ? "px-1.5 text-[10px]" : size === "md" ? "px-2.5 py-0.5 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span title={title} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border leading-tight ${sz} ${toneClass(tone, "chip")} ${className}`}>
      {dot && <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${toneClass(tone, "dot")}`} />}
      {children ?? tr(TONE_STYLE[tone].label, TONE_STYLE[tone].label_en)}
    </span>
  );
}

/** แถบอธิบายสีทั้ง 5 (ใส่ในคู่มือ/ทัวร์/หน้าตั้งค่า) */
export function ToneLegend({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {TONES.map((t) => <ToneChip key={t} tone={t} title={tr(TONE_STYLE[t].meaning, TONE_STYLE[t].meaning_en)}>{tr(TONE_STYLE[t].meaning, TONE_STYLE[t].meaning_en)}</ToneChip>)}
    </div>
  );
}
