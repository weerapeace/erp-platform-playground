"use client";
/**
 * ⚙️ ตั้งค่าหัวจอกลางของทีวี (ใช้ 2 ที่: /admin/tv แท็บ หน้าตาจอ + แผงแอนิเมชันในหน้าจัดจอ) — ค่าชุดเดียวกัน TvSettings.head
 *   ติ๊กทีละชิ้น · ประกาศขึ้นบนหัวจอหรือแถบล่างเดิม · ปิดหัวจอกลาง = กลับไปหัวจอเดิมในแต่ละจอแผนก
 */
import { TV_HEAD_TOGGLES, type TvHead } from "@/lib/tv-dashboard";
import { TV_CLOCK_FORMATS, type TvClockFormat } from "@/lib/tv-clock";
import { ColorInput } from "@/components/color-picker";
import { useT } from "@/components/i18n";

/** นาฬิกาบนหัวจอ: รูปแบบเวลา (มีวินาทีไหม) + สีตัวเลข — ชุดเดียวกับกล่องนาฬิกา (lib/tv-clock) · ใช้ที่นี่ + look-settings.tsx */
export function TvHeadClockControls({ head, onChange, compact, disabled }: { head: TvHead; onChange: (h: TvHead) => void; compact?: boolean; disabled?: boolean }) {
  const t = useT();
  const set = (patch: Partial<TvHead>) => onChange({ ...head, ...patch });
  const pill = (on: boolean) => `rounded-lg border px-2.5 py-1 ${compact ? "text-xs" : "text-sm"} disabled:opacity-40 ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`;
  return (
    <div>
      <div className={`mb-1 ${compact ? "text-xs" : "text-sm"} text-slate-500`}>{t("นาฬิกาบนหัวจอ — รูปแบบเวลา", "Header clock — time format")}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={disabled} className={pill(!head.fmt)} onClick={() => set({ fmt: undefined })}>{t("ตามสวิตช์วินาที", "Follow seconds switch")}</button>
        {TV_CLOCK_FORMATS().map(([f, label]) => (
          <button key={f} type="button" disabled={disabled} className={pill(head.fmt === f)} onClick={() => set({ fmt: f as TvClockFormat })}>{label}</button>
        ))}
      </div>
      <div className={`mt-1.5 flex items-center gap-2 ${compact ? "text-xs" : "text-sm"}`}>
        <span className="text-slate-500">{t("สีตัวเลข", "Number colour")}</span>
        <ColorInput value={head.clockColor ?? "#ffffff"} onChange={(v) => set({ clockColor: v })} />
        {head.clockColor ? <button type="button" onClick={() => set({ clockColor: undefined })} className="text-xs text-slate-500 underline">{t("ตามธีม", "Follow theme")}</button> : <span className="text-xs text-slate-400">{t("ตามธีม", "Theme")}</span>}
      </div>
    </div>
  );
}

/** scopeLabel = หัวข้อแบบย่อ (compact) — หน้าจัดจอส่ง "เฉพาะจอนี้" มาเมื่อตั้งหัวจอแยกจอ */
export function TvHeadControls({ head, onChange, compact, scopeLabel }: { head: TvHead; onChange: (h: TvHead) => void; compact?: boolean; scopeLabel?: string }) {
  const t = useT();
  const set = (patch: Partial<TvHead>) => onChange({ ...head, ...patch });
  const pill = (on: boolean) => `rounded-lg border px-2.5 py-1 ${compact ? "text-xs" : "text-sm"} ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`;
  const text = compact ? "text-xs" : "text-sm";
  return (
    <div className="space-y-2">
      {compact && <div className="text-xs text-slate-500">{scopeLabel ?? t("หัวจอกลาง (ทุกจอ)", "Shared header (all screens)")}</div>}
      <label className={`flex items-center gap-2 ${text} font-medium`}>
        <input type="checkbox" checked={head.on} onChange={(e) => set({ on: e.target.checked })} />
        {t("ใช้หัวจอกลาง — แถบบนค้างทุกจอ ไม่กระพริบตอนวนแผนก", "Use the header bar — stays put across screens, no flicker when rotating")}
      </label>
      {head.on ? (
        <>
          <div className={`grid gap-1 ${compact ? "" : "sm:grid-cols-2"}`}>
            {TV_HEAD_TOGGLES.map(([k, label]) => (
              <label key={k} className={`flex items-center gap-2 ${text}`}>
                <input type="checkbox" checked={head[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<TvHead>)} />
                <span className={compact ? "truncate" : ""} title={label}>{compact ? label.split(" (")[0] : label}</span>
              </label>
            ))}
          </div>
          {head.clock && <TvHeadClockControls head={head} onChange={onChange} compact={compact} />}
          <div>
            <div className={`mb-1 ${compact ? "text-xs" : "text-sm"} text-slate-500`}>{t("ประกาศจากหัวหน้าขึ้นที่", "Supervisor announcements show")}</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={pill(head.announce === "top")} onClick={() => set({ announce: "top" })}>{t("บนหัวจอ (วิ่งแทนแถบงานเลยกำหนด)", "In the header (replaces the overdue ticker)")}</button>
              <button type="button" className={pill(head.announce === "bottom")} onClick={() => set({ announce: "bottom" })}>{t("แถบล่างจอ (แบบเดิม)", "Bottom bar (classic)")}</button>
            </div>
          </div>
          {!compact && <p className="text-xs text-slate-500">แถบงานเลยกำหนด · QR · นาฬิกามีวินาที ยังตั้งที่ «เลือกทีละอย่าง» ด้านบนเหมือนเดิม · โลโก้ใช้บริษัทตั้งต้นที่หน้า <a href="/admin/companies" className="text-blue-600 underline">ตั้งค่า › บริษัท</a></p>}
        </>
      ) : (
        <p className="text-xs text-slate-500">{t("ปิดอยู่ = ใช้หัวจอเดิม (ชื่อแผนก + นาฬิกา ในแต่ละจอ) · ประกาศอยู่แถบล่าง", "Off = classic header (department name + clock on each screen) · announcements at the bottom")}</p>
      )}
    </div>
  );
}
