"use client";
/**
 * ⏰ เวลางานของโรงงาน (ชุดเดียว · TvSettings.shift) — /admin/tv แท็บ ตัวเลือก (ค่ากลางเท่านั้น) — เจ้าของเลือก 2026-12-15
 *   นาฬิกาทรายในกล่องนาฬิกา (นับถึงพัก/เลิกงาน/ช่วงถัดไป) + ข้อความล่างที่เปลี่ยนตามเวลา ใช้ค่านี้ทุกจอ — ไม่ต้องพิมพ์เวลาในทุกกล่อง
 *   แก้ · ลบช่วงพัก · เพิ่ม (≤6) → กดบันทึกของหน้า (SaveBar) = ลง audit + ปุ่มย้อนกลับในแจ้งผล · ยังไม่บันทึก = ทิ้งร่างได้
 */
import { ERPTime24 } from "@/components/form";
import { useT } from "@/components/i18n";
import { TV_SHIFT_MAX_BREAKS, type TvShift, type TvShiftBreak } from "@/lib/tv-clock";

const inputCls = "w-full rounded-lg border border-slate-300 px-2 py-1 text-sm";
const toMin = (s: string) => (/^\d\d:\d\d$/.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : NaN);

export function TvShiftSettings({ value, onChange }: { value: TvShift; onChange: (s: TvShift) => void }) {
  const t = useT();
  const set = (p: Partial<TvShift>) => onChange({ ...value, ...p });
  const setBreak = (i: number, p: Partial<TvShiftBreak>) => set({ breaks: value.breaks.map((b, k) => (k === i ? { ...b, ...p } : p.lunch ? { ...b, lunch: undefined } : b)) });
  const badShift = !(toMin(value.end) > toMin(value.start));
  const bad = (b: TvShiftBreak) => !(toMin(b.to) > toMin(b.from)) || !(toMin(b.from) > toMin(value.start)) || !(toMin(b.to) < toMin(value.end));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{t("เริ่มงาน", "Start")}</span>
        <div className="w-24"><ERPTime24 value={value.start} onChange={(v) => set({ start: v })} /></div>
        <span>{t("เลิกงาน", "End")}</span>
        <div className="w-24"><ERPTime24 value={value.end} onChange={(v) => set({ end: v })} /></div>
      </div>
      {badShift && <p className="text-xs text-red-600">{t("เวลาเลิกงานต้องหลังเวลาเริ่ม — ถ้าบันทึกจะกลับเป็นค่าเริ่มต้น 08:00–17:30", "End must be after start — saving will reset to 08:00–17:30")}</p>}
      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-600">{t("ช่วงพัก", "Breaks")}</div>
        {!value.breaks.length && <p className="text-xs text-slate-400">{t("ยังไม่มีช่วงพัก", "No breaks yet")}</p>}
        {value.breaks.map((b, i) => (
          <div key={i} className={`grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_88px_88px_auto_auto] sm:items-center ${bad(b) ? "border-red-300 bg-red-50" : "border-slate-200"}`}>
            <input className={inputCls} value={b.label} maxLength={30} placeholder={t("ชื่อ เช่น พักเที่ยง", "Name e.g. พักเที่ยง")} onChange={(e) => setBreak(i, { label: e.target.value })} />
            <input className={inputCls} value={b.labelEn ?? ""} maxLength={30} placeholder={t("ชื่ออังกฤษ", "English name")} onChange={(e) => setBreak(i, { labelEn: e.target.value || undefined })} />
            <ERPTime24 value={b.from} onChange={(v) => setBreak(i, { from: v })} />
            <ERPTime24 value={b.to} onChange={(v) => setBreak(i, { to: v })} />
            <label className="flex items-center gap-1 whitespace-nowrap text-xs"><input type="radio" name="tv-lunch" checked={!!b.lunch} onChange={() => setBreak(i, { lunch: true })} />{t("พักเที่ยง", "Lunch")}</label>
            <button type="button" onClick={() => set({ breaks: value.breaks.filter((_, k) => k !== i) })} className="justify-self-end text-xs text-red-600 underline">{t("ลบ", "Delete")}</button>
            {bad(b) && <span className="col-span-2 text-[11px] text-red-600 sm:col-span-6">{t("ช่วงนี้ไม่ถูกต้อง (จบก่อนเริ่ม หรืออยู่นอกเวลางาน) — จะไม่ถูกบันทึก", "Invalid (ends before it starts or outside work hours) — will not be saved")}</span>}
          </div>
        ))}
        {value.breaks.length < TV_SHIFT_MAX_BREAKS && (
          <button type="button" onClick={() => set({ breaks: [...value.breaks, { label: t("พัก", "Break"), from: "15:00", to: "15:15" }] })} className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50">+ {t("เพิ่มช่วงพัก", "Add break")}</button>
        )}
      </div>
      <p className="text-xs text-slate-500">{t("ใช้กับกล่องนาฬิกาแบบนาฬิกาทราย (นับถึงพัก / เลิกงาน / ช่วงถัดไป) และข้อความล่างที่เปลี่ยนตามเวลา ทุกจอ · ติ๊ก \"พักเที่ยง\" ได้ 1 ช่วง", "Used by hourglass clocks (count to break / end / next period) and time-based bottom text on every screen · mark one break as lunch")}</p>
    </div>
  );
}
