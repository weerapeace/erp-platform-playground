"use client";
/**
 * ⚙️ แผงตั้งค่ากล่องนาฬิกา (หน้าจัดจอ /admin/tv/editor › คลิกกล่องนาฬิกา › แท็บ ข้อมูล) — เจ้าของเลือก 2026-12-15
 *   แบบนาฬิกา · รูปแบบเวลา (วินาทีรายกล่อง) · วันที่ · ข้อความบน/ล่าง 2 ภาษา · ประเทศ · สี 4 จุด
 *   นาฬิกาทราย (นับถึงไหน · ป้าย · โชว์อะไร · แดง 5 นาทีท้าย · พลิกเริ่มช่วงใหม่) · นาฬิกาหรู (หน้าปัด · สี · เข็มลื่น · ช่องวันที่ · โลโก้ · ซ่อนดิจิทัล)
 *   "ใช้เป็นค่าเริ่มต้น" = เก็บใน TvSettings.clockDef (ค่าตั้งทีวี · ลง audit · ย้อนได้) → กล่องนาฬิกาใหม่ทุกจอเริ่มด้วยค่านี้
 *   ทุกการแก้ = onPatch ของหน้าจัดจอ (ย้อนกลับ Ctrl+Z ได้เหมือนกล่องอื่น)
 */
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ColorInput } from "@/components/color-picker";
import { ERPTime24 } from "@/components/form";
import { useT } from "@/components/i18n";
import {
  DEFAULT_TV_CLOCK, TV_CLOCK_DATES, TV_CLOCK_FORMATS, TV_CLOCK_STYLES, TV_HG_SHOW, TV_HG_TARGETS, TV_WATCH_DIALS, TV_WATCH_TONES, cleanClock,
  type TvClock, type TvClockDate, type TvClockFormat, type TvClockStyle, type TvClockZone, type TvHgShow, type TvHgTarget, type TvShift, type TvWatchDial, type TvWatchTone,
} from "@/lib/tv-clock";
import type { TvWidget } from "@/lib/tv-dashboard";

const inputCls = "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm";

function Seg({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <ScrollTabs items={options.map(([k, label]) => ({ key: k, label }))} activeKey={value} onChange={onChange} />;
}
function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
    </div>
  );
}
function Box({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5 border-t border-slate-100 pt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon value={icon} size={14} />{title}</div>
      {children}
    </div>
  );
}
/** ช่องข้อความไทย + อังกฤษ (บันทึกตอนออกจากช่อง) */
function TextPair({ th, en, onSave, placeholder, max }: { th?: string; en?: string; onSave: (th: string, en: string) => void; placeholder: string; max: number }) {
  const t = useT();
  const [a, setA] = useState(th ?? "");
  const [b, setB] = useState(en ?? "");
  const commit = () => { if (a !== (th ?? "") || b !== (en ?? "")) onSave(a, b); };
  return (
    <div className="space-y-1">
      <input className={inputCls} value={a} maxLength={max} placeholder={placeholder} onChange={(e) => setA(e.target.value)} onBlur={commit} />
      <input className={inputCls} value={b} maxLength={max} placeholder={t("อังกฤษ (ว่าง = ใช้ไทย)", "English (blank = use Thai)")} onChange={(e) => setB(e.target.value)} onBlur={commit} />
    </div>
  );
}
function ColorRow({ label, value, fallback, onChange }: { label: string; value?: string; fallback: string; onChange: (v: string | undefined) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-32 shrink-0 text-xs text-slate-600">{label}</span>
      <ColorInput value={value ?? fallback} onChange={(v) => onChange(v)} />
      {value ? <button type="button" onClick={() => onChange(undefined)} className="text-xs text-slate-500 underline">{t("ตามธีม", "Follow theme")}</button> : <span className="text-[11px] text-slate-400">{t("ตามธีม", "Theme")}</span>}
    </div>
  );
}
const Check = ({ on, onChange, children }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />{children}</label>
);

export function TvClockSettings({ w, onPatch, shift, clockDef, onSaveDefault }: {
  w: TvWidget; onPatch: (p: Partial<TvWidget>) => void;
  /** เวลางานชุดกลาง (โชว์ให้รู้ว่านาฬิกาทรายนับถึงเวลาไหน) */
  shift: TvShift | null;
  /** ค่าเริ่มต้นของกล่องนาฬิกาใหม่ (TvSettings.clockDef) · null = ยังไม่ตั้ง */
  clockDef: TvClock | null;
  /** บันทึก/ล้างค่าเริ่มต้น (ลงค่าตั้งทีวี + audit + ปุ่มย้อนกลับในแจ้งผล) — ไม่ส่ง = ซ่อนปุ่ม */
  onSaveDefault?: (c: TvClock | null) => Promise<boolean>;
}) {
  const t = useT();
  const c = w.clk ?? DEFAULT_TV_CLOCK;
  const set = (p: Partial<TvClock>) => onPatch({ clk: cleanClock({ ...c, ...p }) });
  const zoneKey = c.zones.join("+");
  const lunch = shift?.breaks.find((b) => b.lunch);
  const [busy, setBusy] = useState(false);
  const saveDef = async (v: TvClock | null) => { if (!onSaveDefault) return; setBusy(true); try { await onSaveDefault(v); } finally { setBusy(false); } };
  const sameAsDef = !!clockDef && JSON.stringify(clockDef) === JSON.stringify(cleanClock(c));

  return (
    <div className="space-y-3">
      <Box title={t("นาฬิกา", "Clock")} icon="i:clock">
        <Row label={t("แบบนาฬิกา", "Clock style")}>
          <Seg options={TV_CLOCK_STYLES()} value={c.style} onChange={(v) => set({ style: v as TvClockStyle })} />
        </Row>
        {!w.clk && <p className="rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] text-slate-500">{t("กล่องนี้ยังเป็นนาฬิกาแบบเดิม — แก้ค่าไหนก็ได้ด้านล่างเพื่อเริ่มใช้แบบใหม่", "This box is still the old clock — change any setting below to switch to the new one")}</p>}
        <Row label={t("รูปแบบเวลา", "Time format")} hint={t("ตั้งที่นี่ = มีวินาทีเฉพาะกล่องนี้ · \"ตามจอ\" = ตามสวิตช์ นาฬิกามีวินาที แบบเดิม", "Set here = seconds for this box only · \"Screen\" = follow the old seconds switch")}>
          <Seg options={[["", t("ตามจอ", "Screen")], ...TV_CLOCK_FORMATS()]} value={c.format ?? ""} onChange={(v) => set({ format: (v || undefined) as TvClockFormat | undefined })} />
        </Row>
        <Row label={t("วันที่", "Date")}>
          <Seg options={TV_CLOCK_DATES()} value={c.date} onChange={(v) => set({ date: v as TvClockDate })} />
        </Row>
        {c.style !== "hourglass" && (
          <Row label={t("เวลาประเทศ", "Country time")} hint={t("2 ประเทศ = โชว์คู่กันในกล่องเดียว (จีนเร็วกว่าไทย 1 ชม.)", "2 countries = side by side in one box (China is 1h ahead)")}>
            <Seg options={[["th", t("ไทย", "Thailand")], ["cn", t("จีน (+1 ชม.)", "China (+1h)")], ["th+cn", t("ไทย + จีน", "Thailand + China")]]} value={zoneKey}
              onChange={(v) => set({ zones: v.split("+") as TvClockZone[] })} />
          </Row>
        )}
      </Box>

      {c.style === "hourglass" && (
        <Box title={t("นาฬิกาทราย", "Hourglass")} icon="i:hourglass">
          <Row label={t("นับถอยหลังถึง", "Count down to")}
            hint={shift ? t(`เวลางาน: เริ่ม ${shift.start} · ${shift.breaks.map((b) => `${b.label} ${b.from}–${b.to}`).join(" · ") || "ไม่มีพัก"} · เลิก ${shift.end} (แก้ที่ ตั้งค่าทีวี › ตัวเลือก)`, `Work times: start ${shift.start} · ${shift.breaks.map((b) => `${b.labelEn || b.label} ${b.from}–${b.to}`).join(" · ") || "no breaks"} · end ${shift.end} (edit in TV settings › Options)`) : undefined}>
            <Seg options={TV_HG_TARGETS()} value={c.hgTarget ?? "next"} onChange={(v) => set({ hgTarget: v as TvHgTarget })} />
          </Row>
          {(c.hgTarget ?? "next") === "lunch" && !lunch && <p className="text-[11px] text-amber-700">{t("ยังไม่ได้ติ๊กช่วงไหนเป็น \"พักเที่ยง\" ในเวลางาน", "No break is marked as lunch in the work times")}</p>}
          {c.hgTarget === "custom" && (
            <Row label={t("เวลา (ทุกวัน · เวลาไทย)", "Time (daily · Thai time)")}>
              <ERPTime24 value={c.hgAt ?? ""} onChange={(v) => set({ hgAt: v || undefined })} />
            </Row>
          )}
          <Row label={t("ป้ายข้อความ", "Label")} hint={t("ว่าง = ชื่อช่วง + เวลา เช่น \"พักเที่ยง 12:00\"", "Blank = period name + time, e.g. \"Lunch 12:00\"")}>
            <TextPair key={`${c.hgLabel}|${c.hgLabelEn}`} th={c.hgLabel} en={c.hgLabelEn} max={40} placeholder={t("เช่น ใกล้พักแล้ว", "e.g. Break soon")} onSave={(a, b) => set({ hgLabel: a, hgLabelEn: b })} />
          </Row>
          <Row label={t("ข้างป้ายโชว์", "Beside the label show")}>
            <Seg options={TV_HG_SHOW()} value={c.hgShow ?? "left"} onChange={(v) => set({ hgShow: v as TvHgShow })} />
          </Row>
          <Check on={c.hgRed !== false} onChange={(v) => set({ hgRed: v ? undefined : false })}>{t("5 นาทีสุดท้าย ทรายกับตัวเลขเป็นสีแดง", "Sand and number turn red in the last 5 minutes")}</Check>
          <Check on={c.hgFlip !== false} onChange={(v) => set({ hgFlip: v ? undefined : false })}>{t("ครบเวลาแล้วพลิกนาฬิกา เริ่มช่วงถัดไป", "Flip when time is up and start the next period")}</Check>
        </Box>
      )}

      {c.style === "watch" && (
        <Box title={t("นาฬิกาหรู", "Luxury watch")} icon="i:clock">
          <Row label={t("หน้าปัด", "Dial")}>
            <Seg options={TV_WATCH_DIALS()} value={c.dial ?? "classic"} onChange={(v) => set({ dial: v as TvWatchDial })} />
          </Row>
          <Row label={t("สีหน้าปัด", "Dial colour")}>
            <Seg options={[["", t("ตามหน้าปัด", "Dial default")], ...TV_WATCH_TONES()]} value={c.tone ?? ""} onChange={(v) => set({ tone: (v || undefined) as TvWatchTone | undefined })} />
          </Row>
          <Check on={c.dateWindow !== false} onChange={(v) => set({ dateWindow: v ? undefined : false })}>{t("ช่องวันที่บนหน้าปัด", "Date window on the dial")}</Check>
          <Check on={!!c.logo} onChange={(v) => set({ logo: v || undefined })}>{t("โลโก้บริษัทบนหน้าปัด (บริษัทตั้งต้นที่ ตั้งค่า › บริษัท)", "Company logo on the dial (default company in Settings › Companies)")}</Check>
          <Check on={!!c.hideDigital} onChange={(v) => set({ hideDigital: v || undefined })}>{t("ซ่อนเวลาดิจิทัล ให้หน้าปัดเต็มกล่อง", "Hide the digital time so the dial fills the box")}</Check>
        </Box>
      )}
      {(c.style === "watch" || c.style === "analog" || c.style === "both") && (
        <Check on={c.sweep !== false} onChange={(v) => set({ sweep: v ? undefined : false })}>{t("เข็มวินาทีเดินลื่น (ทีวีเก่าช้า → ปิด = เดินทีละวินาที)", "Smooth sweeping second hand (old TV slow → off = ticks each second)")}</Check>
      )}

      <Box title={t("ข้อความ", "Text")} icon="i:note">
        <Row label={t("ข้อความบน", "Top text")}>
          <TextPair key={`${c.top}|${c.topEn}`} th={c.top} en={c.topEn} max={60} placeholder={t("เช่น เวลาโรงงาน", "e.g. Factory time")} onSave={(a, b) => set({ top: a, topEn: b })} />
        </Row>
        <Row label={t("ข้อความล่าง", "Bottom text")}>
          <TextPair key={`${c.bottom}|${c.bottomEn}`} th={c.bottom} en={c.bottomEn} max={120} placeholder={t("เช่น พักเที่ยง 12:00 · เลิกงาน 17:30", "e.g. Lunch 12:00 · Off 17:30")} onSave={(a, b) => set({ bottom: a, bottomEn: b })} />
        </Row>
        <Check on={!!c.bottomAuto} onChange={(v) => set({ bottomAuto: v || undefined })}>{t("ข้อความล่างเปลี่ยนตามเวลา (เช่น \"อีก 25 นาทีพักเที่ยง\")", "Bottom text changes with time (e.g. \"Lunch in 25 min\")")}</Check>
        {c.bottomAuto && <span className="block text-[11px] text-slate-400">{t("ใช้เวลางานกลาง · ไม่มีอะไรใกล้ใน 60 นาที = โชว์ข้อความล่างที่พิมพ์ไว้", "Uses the shared work times · nothing within 60 min = shows the typed bottom text")}</span>}
      </Box>

      <Box title={t("สี", "Colours")} icon="i:palette">
        <ColorRow label={t("ตัวเลข / เข็ม", "Numbers / hands")} value={c.numColor} fallback="#111827" onChange={(v) => set({ numColor: v })} />
        <ColorRow label={t("วันที่ + ข้อความบน", "Date + top text")} value={c.dateColor} fallback="#64748b" onChange={(v) => set({ dateColor: v })} />
        <ColorRow label={t("ข้อความล่าง", "Bottom text")} value={c.bottomColor} fallback="#64748b" onChange={(v) => set({ bottomColor: v })} />
        <ColorRow label={t("พื้นกล่อง", "Box background")} value={w.bg} fallback="#ffffff" onChange={(v) => onPatch({ bg: v })} />
        <span className="block text-[11px] text-slate-400">{t("สีที่ตั้งเองชนะสีธีมเสมอ (รวมธีมดิจิทัลมืด) · นาฬิกาหรูใช้สีตามหน้าปัด", "Your colours always win over the theme (incl. dark digital) · luxury watch uses dial colours")}</span>
      </Box>

      {onSaveDefault && (
        <Box title={t("ค่าเริ่มต้นกล่องนาฬิกาใหม่", "Default for new clock boxes")} icon="i:star">
          <p className="text-[11px] text-slate-500">{clockDef ? t("ตั้งไว้แล้ว — กล่องนาฬิกาใหม่ทุกจอเริ่มด้วยค่านี้", "Set — new clock boxes on every screen start with it") : t("ยังไม่ตั้ง — กล่องนาฬิกาใหม่เป็นแบบเดิม", "Not set — new clock boxes use the old look")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" disabled={busy || sameAsDef} onClick={() => void saveDef(cleanClock(c) ?? null)} className="rounded-lg border border-blue-600 bg-blue-600 px-2.5 py-1 text-xs text-white disabled:opacity-40">
              {sameAsDef ? t("กล่องนี้ = ค่าเริ่มต้นแล้ว", "This box = default") : t("ใช้ค่าของกล่องนี้เป็นค่าเริ่มต้น", "Use this box as default")}
            </button>
            {clockDef && !sameAsDef && <button type="button" onClick={() => onPatch({ clk: clockDef })} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs">{t("ใช้ค่าเริ่มต้นกับกล่องนี้", "Apply default to this box")}</button>}
            {clockDef && <button type="button" disabled={busy} onClick={() => void saveDef(null)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600">{t("ล้างค่าเริ่มต้น", "Clear default")}</button>}
          </div>
        </Box>
      )}
    </div>
  );
}
