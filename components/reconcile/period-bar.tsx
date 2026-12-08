"use client";
/**
 * แถบช่วงเวลา (ตรวจตามสเตทเมนต์ · ภาพ 13) — ปุ่มสลับสี่เหลี่ยมมุมเล็กต่อเป็นชุดเดียว วันนี้ / 7 วัน / 30 วัน / เลือกเดือน / กำหนดเอง
 *   + ไอคอนปฏิทินนำหน้า + "กำลังตรวจ: …" · ตัวคิดช่วงวันใช้ mailRange (lib/payconfirm-mail · ตัวเดียวกับป๊อปดึงเมล)
 *   ทำแยกจากป๊อปดึงเมลของ PayConfirm เพราะของเดิมฝังอยู่ในป๊อป (ไม่ได้แยกเป็นของกลาง) และรอบนี้ห้ามแตะไฟล์ PayConfirm
 */
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { formatDate } from "@/lib/date";
import { mailRange, type MailRangePreset } from "@/lib/payconfirm-mail";

export type PeriodValue = { preset: MailRangePreset; month: string; from: string; to: string };
export const PERIOD_PRESETS: { key: MailRangePreset; label: string }[] = [
  { key: "today", label: "วันนี้" }, { key: "7d", label: "7 วัน" }, { key: "30d", label: "30 วัน" }, { key: "month", label: "เลือกเดือน" }, { key: "custom", label: "กำหนดเอง" },
];
export const bkkToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** ช่วงวันจริง {from,to} หรือข้อความผิด */
export function periodRange(v: PeriodValue): { from: string; to: string } | { error: string } {
  if (v.preset === "custom") {
    if (!v.from || !v.to) return { error: "เลือกวันเริ่มและวันสิ้นสุด" };
    if (v.from > v.to) return { error: "วันเริ่มต้องไม่หลังวันสิ้นสุด" };
    return { from: v.from, to: v.to };   // สเตทเมนต์ย้อนหลังได้ยาวกว่าเมล — ไม่จำกัด 3 เดือน
  }
  return mailRange(v.preset, bkkToday(), { month: v.month });
}

export function periodLabel(v: PeriodValue): string {
  const r = periodRange(v);
  if ("error" in r) return r.error;
  if (v.preset === "today") return "วันนี้";
  if (v.preset === "7d") return "7 วันล่าสุด";
  if (v.preset === "30d") return "30 วันล่าสุด";
  if (v.preset === "month") return `เดือน ${v.month.slice(5, 7)}/${v.month.slice(0, 4)}`;
  return `${formatDate(r.from)} – ${formatDate(r.to)}`;
}

export function PeriodBar({ value, onChange }: { value: PeriodValue; onChange: (v: PeriodValue) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-600"><Icon value="i:calendar" size={16} />ช่วงเวลา</span>
      <div className="inline-flex overflow-hidden rounded-md border border-slate-300">
        {PERIOD_PRESETS.map((p) => (
          <button key={p.key} type="button" onClick={() => onChange({ ...value, preset: p.key })}
            className={`min-h-[36px] border-r border-slate-300 px-3 text-[13px] font-medium last:border-r-0 ${value.preset === p.key ? "bg-slate-900 text-white" : "bg-white text-slate-800 hover:bg-slate-50"}`}>
            {p.label}
          </button>
        ))}
      </div>
      {value.preset === "month" && (
        <input type="month" value={value.month} onChange={(e) => onChange({ ...value, month: e.target.value })} className="min-h-[36px] rounded-md border border-slate-300 px-2 text-sm" />
      )}
      {value.preset === "custom" && (
        <span className="inline-flex flex-wrap items-center gap-1.5 text-sm">
          <span className="w-36"><DateInput value={value.from} onChange={(from) => onChange({ ...value, from })} /></span>
          <span className="text-slate-500">ถึง</span>
          <span className="w-36"><DateInput value={value.to} onChange={(to) => onChange({ ...value, to })} /></span>
        </span>
      )}
      <span className="text-[13px] text-slate-500">กำลังตรวจ: <b className="font-semibold text-slate-800">{periodLabel(value)}</b></span>
    </div>
  );
}
